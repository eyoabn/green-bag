import type { PoolClient } from "pg";
import { pool } from "@/utils/db";
import type { AuthenticatedUser } from "@/utils/roles";
import { persistMessages } from "@/utils/workflowMessages";

export class EnrollmentError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function transaction<T>(work: (client: PoolClient) => Promise<T>) {
  const c = await pool.connect();
  try { await c.query("BEGIN"); const result = await work(c); await c.query("COMMIT"); return result; }
  catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
}

async function requireUploadedReceipt(c: PoolClient, path: string | null) {
  if (!path || !(await c.query("SELECT 1 FROM storage.objects WHERE bucket_id='payment-proofs' AND name=$1", [path])).rowCount) {
    throw new EnrollmentError(409, "An uploaded payment receipt is required before this payment can be verified.");
  }
}

export function decideEnrollmentPayment(id: string, actor: Pick<AuthenticatedUser, "id" | "role">, approve: boolean, reason: string, expectedProof: unknown) {
  if (actor.role !== "admin" && !(actor.role === "teacher" && approve)) throw new EnrollmentError(403, "You cannot review this registration.");
  return transaction(async c => {
    const { rows: [e] } = await c.query(`SELECT e.*, s.title,s.teacher_id,s.status AS session_status FROM public.enrollments e
      JOIN public.class_sessions s ON s.id=e.session_id WHERE e.id=$1 FOR UPDATE OF e`, [id]);
    if (!e) throw new EnrollmentError(404, "Registration not found.");
    if (actor.role !== "admin" && !(actor.role === "teacher" && e.teacher_id === actor.id && approve)) throw new EnrollmentError(403, "You cannot review this registration.");
    if (e.status !== "pending_verification") throw new EnrollmentError(409, "This registration has already been reviewed. Refresh the queue.");
    if (expectedProof !== undefined && (expectedProof || null) !== (e.payment_proof_path || null)) throw new EnrollmentError(409, "The customer replaced this receipt. Review the new file.");
    if (approve) {
      if (e.session_status === "cancelled" || e.tuition_amount == null) throw new EnrollmentError(409, "Check the class status and booked tuition before approving.");
      if (Number(e.tuition_amount) > 0) await requireUploadedReceipt(c, e.payment_proof_path);
    } else if (!reason.trim()) throw new EnrollmentError(400, "Give the customer a reason for the rejection.");
    const status = approve ? "approved" : "rejected";
    const { rows: [updated] } = await c.query(`UPDATE public.enrollments SET status=$2, rejection_reason=$3, verified_by=$4, verified_at=now(), updated_at=now() WHERE id=$1 RETURNING *`, [id, status, approve ? null : reason, actor.id]);
    await persistMessages(c, [{ target: "user", userId: e.student_id, title: approve ? "Class registration approved" : "Class receipt needs a correction",
      body: approve ? `Your seat for “${e.title}” is confirmed.` : `Your payment for “${e.title}” was rejected: ${reason}. Upload a replacement from My Classes.`, link: "/dashboard/classes" }]);
    await c.query(`INSERT INTO public.audit_log(actor_id,action,entity,entity_id,metadata) VALUES ($1,$2,'enrollments',$3,$4)`,
      [actor.id, approve ? "ENROLLMENT_APPROVED" : "ENROLLMENT_REJECTED", id, JSON.stringify({ status, tuition: e.tuition_amount, ...(approve ? {} : { reason }) })]);
    return updated;
  });
}

export function replaceEnrollmentReceipt(id: string, student: string, path: string) {
  return transaction(async c => {
    // Registration takes the same session lock before counting reserved seats.
    const { rows: [s] } = await c.query(`SELECT s.* FROM public.class_sessions s JOIN public.enrollments e ON e.session_id=s.id WHERE e.id=$1 AND e.student_id=$2 FOR UPDATE OF s`, [id,student]);
    if (!s) throw new EnrollmentError(404, "Registration not found.");
    const { rows: [e] } = await c.query("SELECT status FROM public.enrollments WHERE id=$1 AND student_id=$2 FOR UPDATE", [id,student]);
    if (!e || !["rejected","pending_verification"].includes(e.status)) throw new EnrollmentError(409,"This registration no longer accepts receipts.");
    if (s.status !== "scheduled" || (s.starts_at && Date.parse(s.starts_at) <= Date.now())) throw new EnrollmentError(409,"This class is no longer open for payment.");
    if (e.status === "rejected") {
      const {rows:[seats]} = await c.query("SELECT count(*)::int AS used FROM public.enrollments WHERE session_id=$1 AND status::text IN ('approved','confirmed','pending_verification')",[s.id]);
      if (seats.used >= s.capacity) throw new EnrollmentError(409, "The class is now full. Please choose another session.");
    }
    await requireUploadedReceipt(c, path);
    const used = await c.query(`SELECT 1 FROM public.enrollments WHERE payment_proof_path=$1 AND id<>$2
      UNION ALL SELECT 1 FROM public.orders WHERE payment_proof_path=$1
      UNION ALL SELECT 1 FROM public.product_payments WHERE proof_path=$1
      UNION ALL SELECT 1 FROM public.designs WHERE specs_json->>'payment_proof_url'=$1 OR specs_json->'balance_receipt'->>'path'=$1 LIMIT 1`,[path,id]);
    if (used.rowCount) throw new EnrollmentError(409,"This receipt is already attached to another payment.");
    const {rows:[updated]} = await c.query(`UPDATE public.enrollments SET payment_proof_path=$2,status='pending_verification',rejection_reason=NULL,verified_by=NULL,verified_at=NULL,updated_at=now() WHERE id=$1 RETURNING *`,[id,path]);
    await persistMessages(c,[{target:"admins",title:"Replacement tuition receipt",body:`A new payment receipt for “${s.title}” is ready to review.`,link:"/admin/payments?tab=enrollments"}]);
    return updated;
  });
}
