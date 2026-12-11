import test from "node:test";
import assert from "node:assert/strict";
import {
  buildStageHistoryEntry,
  mapLegacyDesignState,
  validateDesignPaymentPayload,
  validateDesignTransition,
  validateOrderTransition,
} from "../../src/utils/orderWorkflowRules.ts";
import { validateDesignByProductType } from "../../src/utils/productTypes.ts";

// ---------------------------------------------------------------------------
// Order Transition Tests
// ---------------------------------------------------------------------------

test("Order: customer can upload proof on pending_payment or rejected", () => {
  for (const fromStatus of ["pending_payment", "pending_verification", "rejected"]) {
    const res = validateOrderTransition({
      fromStatus,
      toStatus: "pending_verification",
      role: "customer",
      action: "upload_proof",
      paymentProofPath: "user-1/receipt.png",
    });
    assert.equal(res.ok, true);
    if (res.ok) assert.equal(res.data.toStatus, "pending_verification");
  }
});

test("Order: customer cannot approve, start production, or upload proof after approval", () => {
  const approveRes = validateOrderTransition({
    fromStatus: "pending_verification",
    toStatus: "approved",
    role: "customer",
    action: "approve",
  });
  assert.equal(approveRes.ok, false);
  if (!approveRes.ok) assert.equal(approveRes.status, 403);

  const prodRes = validateOrderTransition({
    fromStatus: "approved",
    toStatus: "in_production",
    role: "customer",
  });
  assert.equal(prodRes.ok, false);
  if (!prodRes.ok) assert.equal(prodRes.status, 403);

  const reuploadAfterApprove = validateOrderTransition({
    fromStatus: "approved",
    toStatus: "pending_verification",
    role: "customer",
    action: "upload_proof",
    paymentProofPath: "user-1/receipt2.png",
  });
  assert.equal(reuploadAfterApprove.ok, false);
  if (!reuploadAfterApprove.ok) assert.equal(reuploadAfterApprove.status, 400);
});

test("Order: admin cannot start production before payment verification", () => {
  const res = validateOrderTransition({
    fromStatus: "pending_payment",
    toStatus: "in_production",
    role: "admin",
  });
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.status, 400);
});

test("Order: admin reject requires a non-empty reason", () => {
  const missingReason = validateOrderTransition({
    fromStatus: "pending_verification",
    toStatus: "rejected",
    role: "admin",
    action: "reject",
    rejectionReason: "   ",
  });
  assert.equal(missingReason.ok, false);
  if (!missingReason.ok) assert.equal(missingReason.status, 400);

  const withReason = validateOrderTransition({
    fromStatus: "pending_verification",
    toStatus: "rejected",
    role: "admin",
    action: "reject",
    rejectionReason: "Blurry receipt image",
  });
  assert.equal(withReason.ok, true);
});

test("Order: duplicate transition (double click) returns 409 conflict", () => {
  const res = validateOrderTransition({
    fromStatus: "approved",
    toStatus: "approved",
    role: "admin",
    action: "approve",
  });
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.status, 409);
});

test("Order: teacher role is forbidden from order transitions", () => {
  const res = validateOrderTransition({
    fromStatus: "pending_verification",
    toStatus: "approved",
    role: "teacher",
    action: "approve",
  });
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.status, 403);
});

// ---------------------------------------------------------------------------
// Design Transition Tests
// ---------------------------------------------------------------------------

test("Design: full happy path from new -> quoted -> accepted -> payment -> production -> delivered", () => {
  // 1. Admin quotes (requires price, deposit_amount, expected_production_time)
  const q = validateDesignTransition({
    design: { status: "new", quoted_price: null, specs_json: {} },
    action: "accept_and_quote",
    role: "admin",
    payload: {
      quoted_price: 25000,
      deposit_amount: 12500,
      bank_account_id: "cb954347-a019-43dd-94f9-ccfda9fbaedf",
      expected_production_time: "7-10 business days",
      location: "Adama prepress",
      expected_date: "2027-01-12",
    },
  });
  assert.equal(q.ok, true);

  // 2. Customer accepts
  const a = validateDesignTransition({
    design: { status: "quoted", quoted_price: 25000, specs_json: {} },
    action: "accept",
    role: "customer",
  });
  assert.equal(a.ok, true);

  // 3. Customer submits payment
  const p = validateDesignTransition({
    design: { status: "accepted", quoted_price: 25000, specs_json: {} },
    linkedOrderStatus: "pending_payment",
    action: "submit_payment",
    role: "customer",
  });
  assert.equal(p.ok, true);

  // 4. Admin verifies payment
  const v = validateDesignTransition({
    design: {
      status: "accepted",
      quoted_price: 25000,
      specs_json: { payment_submitted: true },
    },
    linkedOrderStatus: "pending_verification",
    action: "verify_payment",
    role: "admin",
  });
  assert.equal(v.ok, true);

  // 5. Admin advances stages sequentially (printing_and_cutting -> assembly_and_qc)
  const adv = validateDesignTransition({
    design: {
      status: "accepted",
      quoted_price: 25000,
      specs_json: { payment_submitted: true, payment_verified: true, production_stage: "printing_and_cutting" },
    },
    linkedOrderStatus: "in_production",
    action: "advance_stage",
    role: "admin",
    payload: { stage: "assembly_and_qc", location: "Bole Plant QC", expected_date: "2026-12-15" },
  });
  assert.equal(adv.ok, true);
});

test("Design: stages must advance one step at a time and cannot skip", () => {
  const skipRes = validateDesignTransition({
    design: {
      status: "accepted",
      quoted_price: 25000,
      specs_json: { payment_submitted: true, payment_verified: true, production_stage: "plate_engraving" },
    },
    action: "advance_stage",
    role: "admin",
    payload: { stage: "ready_for_delivery" },
  });
  assert.equal(skipRes.ok, false);
  if (!skipRes.ok) assert.equal(skipRes.status, 400);
});

test("Design: correct_stage requires a reason and records correction flag", () => {
  const missingReason = validateDesignTransition({
    design: {
      status: "accepted",
      quoted_price: 25000,
      specs_json: { payment_submitted: true, payment_verified: true, production_stage: "assembly_and_qc" },
    },
    action: "correct_stage",
    role: "admin",
    payload: { stage: "printing_and_cutting", reason: "  " },
  });
  assert.equal(missingReason.ok, false);
  if (!missingReason.ok) assert.equal(missingReason.status, 400);

  const validCorrection = validateDesignTransition({
    design: {
      status: "accepted",
      quoted_price: 25000,
      specs_json: { payment_submitted: true, payment_verified: true, production_stage: "assembly_and_qc" },
    },
    action: "correct_stage",
    role: "admin",
    payload: { stage: "printing_and_cutting", reason: "Batch still on press 2" },
  });
  assert.equal(validCorrection.ok, true);

  const histEntry = buildStageHistoryEntry({
    stage: "printing_and_cutting",
    fromStatus: "assembly_and_qc",
    toStatus: "printing_and_cutting",
    changedBy: "admin-1",
    note: "Correction: Batch still on press 2",
    location: "Press 2",
    expectedDate: "2026-12-16",
    isCorrection: true,
  });
  assert.equal(histEntry.is_correction, true);
  assert.equal(histEntry.location, "Press 2");
  assert.equal(histEntry.expected_date, "2026-12-16");
});

test("Design: production cannot start or finish without admin-approved payment", () => {
  const advBeforePay = validateDesignTransition({
    design: {
      status: "accepted",
      quoted_price: 15000,
      specs_json: { payment_submitted: true, payment_verified: false },
    },
    linkedOrderStatus: "pending_verification",
    action: "advance_stage",
    role: "admin",
    payload: { stage: "plate_engraving" },
  });
  assert.equal(advBeforePay.ok, false);
  if (!advBeforePay.ok) assert.equal(advBeforePay.status, 400);

  const finishBeforePay = validateDesignTransition({
    design: { status: "accepted", quoted_price: 15000, specs_json: {} },
    action: "mark_finished",
    role: "admin",
  });
  assert.equal(finishBeforePay.ok, false);
  if (!finishBeforePay.ok) assert.equal(finishBeforePay.status, 400);
});

test("Design: accept_and_quote requires deposit_amount and expected_production_time", () => {
  const missingDeposit = validateDesignTransition({
    design: { status: "new", specs_json: {} },
    action: "accept_and_quote",
    role: "admin",
    payload: { quoted_price: 20000, expected_production_time: "7 days" },
  });
  assert.equal(missingDeposit.ok, false);
  if (!missingDeposit.ok) assert.equal(missingDeposit.status, 400);

  const depositExceedsTotal = validateDesignTransition({
    design: { status: "new", specs_json: {} },
    action: "accept_and_quote",
    role: "admin",
    payload: { quoted_price: 20000, deposit_amount: 25000, expected_production_time: "7 days" },
  });
  assert.equal(depositExceedsTotal.ok, false);
  if (!depositExceedsTotal.ok) assert.equal(depositExceedsTotal.status, 400);

  const missingLeadTime = validateDesignTransition({
    design: { status: "new", specs_json: {} },
    action: "accept_and_quote",
    role: "admin",
    payload: { quoted_price: 20000, deposit_amount: 10000, expected_production_time: "  " },
  });
  assert.equal(missingLeadTime.ok, false);
  if (!missingLeadTime.ok) assert.equal(missingLeadTime.status, 400);
});

test("Design: decline_design and reject_payment require a non-empty reason", () => {
  const declineNoReason = validateDesignTransition({
    design: { status: "new", specs_json: {} },
    action: "decline_design",
    role: "admin",
    payload: { admin_reply: "  " },
  });
  assert.equal(declineNoReason.ok, false);
  if (!declineNoReason.ok) assert.equal(declineNoReason.status, 400);

  const rejectNoReason = validateDesignTransition({
    design: { status: "accepted", specs_json: { payment_submitted: true } },
    action: "reject_payment",
    role: "admin",
    payload: { reason: "" },
  });
  assert.equal(rejectNoReason.ok, false);
  if (!rejectNoReason.ok) assert.equal(rejectNoReason.status, 400);
});

test("Design: declined design can be resubmitted by customer, but non-declined cannot", () => {
  const resubmitDeclined = validateDesignTransition({
    design: { status: "declined", specs_json: {} },
    action: "resubmit",
    role: "customer",
  });
  assert.equal(resubmitDeclined.ok, true);

  const resubmitAccepted = validateDesignTransition({
    design: { status: "accepted", specs_json: {} },
    action: "resubmit",
    role: "customer",
  });
  assert.equal(resubmitAccepted.ok, false);
  if (!resubmitAccepted.ok) assert.equal(resubmitAccepted.status, 409);
});

test("Design: wrong roles are rejected with 403", () => {
  const custQuote = validateDesignTransition({
    design: { status: "new", specs_json: {} },
    action: "accept_and_quote",
    role: "customer",
    payload: { quoted_price: 1000 },
  });
  assert.equal(custQuote.ok, false);
  if (!custQuote.ok) assert.equal(custQuote.status, 403);

  const custVerify = validateDesignTransition({
    design: { status: "accepted", specs_json: { payment_submitted: true } },
    action: "verify_payment",
    role: "customer",
  });
  assert.equal(custVerify.ok, false);
  if (!custVerify.ok) assert.equal(custVerify.status, 403);
});

test("Design: double-click / duplicate transitions return 409", () => {
  const doubleVerify = validateDesignTransition({
    design: {
      status: "accepted",
      specs_json: { payment_submitted: true, payment_verified: true },
    },
    action: "verify_payment",
    role: "admin",
  });
  assert.equal(doubleVerify.ok, false);
  if (!doubleVerify.ok) assert.equal(doubleVerify.status, 409);

  const doubleStage = validateDesignTransition({
    design: {
      status: "accepted",
      specs_json: { payment_verified: true, production_stage: "plate_engraving" },
    },
    action: "advance_stage",
    role: "admin",
    payload: { stage: "plate_engraving" },
  });
  assert.equal(doubleStage.ok, false);
  if (!doubleStage.ok) assert.equal(doubleStage.status, 409);
});

test("Legacy mapping & stage history entry: safely maps old records", () => {
  const legacyCompleted = mapLegacyDesignState(
    { status: "accepted", specs_json: null, submitted_by: "u1", created_at: "2026-01-01T00:00:00Z" },
    "completed"
  );
  assert.equal(legacyCompleted.paymentVerified, true);
  assert.equal(legacyCompleted.productionStage, "delivered");
  assert.equal(legacyCompleted.workflowStage, "delivered");

  const legacyRejected = mapLegacyDesignState(
    { status: "accepted", specs_json: JSON.stringify({ payment_submitted: true }) },
    "rejected"
  );
  assert.equal(legacyRejected.paymentRejected, true);
  assert.equal(legacyRejected.paymentVerified, false);

  const entry = buildStageHistoryEntry({
    stage: "printing_and_cutting",
    fromStatus: "payment_submitted",
    toStatus: "printing_and_cutting",
    changedBy: "admin-1",
    note: "Started run",
  });
  assert.equal(entry.from_status, "payment_submitted");
  assert.equal(entry.to_status, "printing_and_cutting");
  assert.equal(entry.changed_by, "admin-1");
  assert.ok(entry.changed_at);
  assert.equal(entry.note, "Started run");
});

test("Design payment: requires both uploaded screenshot file and non-empty transaction reference", () => {
  const missingScreenshot = validateDesignPaymentPayload({
    payment_proof_url: "qr-ref://FT25001",
    payment_ref: "FT25001",
  });
  assert.equal(missingScreenshot.ok, false);
  if (!missingScreenshot.ok) assert.equal(missingScreenshot.status, 400);

  const missingRef = validateDesignPaymentPayload({
    payment_proof_url: "user-1/receipt.png",
    payment_ref: "   ",
  });
  assert.equal(missingRef.ok, false);
  if (!missingRef.ok) assert.equal(missingRef.status, 400);

  const valid = validateDesignPaymentPayload({
    payment_proof_url: "user-1/receipt.png",
    payment_ref: "FT25001",
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.data.proofPath, "user-1/receipt.png");
    assert.equal(valid.data.paymentRef, "FT25001");
  }
});

// ---------------------------------------------------------------------------
// Product Type Validation Tests (Phase 6)
// ---------------------------------------------------------------------------

test("ProductTypes: corrugated_box validates flute_grade and closure_type", () => {
  const invalidFlute = validateDesignByProductType({
    productType: "corrugated_box",
    quantity: "500",
    specs: { flute_grade: "Z", closure_type: "Self-locking" },
  });
  assert.equal(invalidFlute.ok, false);

  const validBox = validateDesignByProductType({
    productType: "corrugated_box",
    quantity: "500",
    specs: { flute_grade: "BC", closure_type: "Tape seal", length_mm: 320, width_mm: 240, height_mm: 120 },
  });
  assert.equal(validBox.ok, true);
});

test("ProductTypes: safety_box enforces fixed capacity, fixed quantity, no free artwork, and docs for certification", () => {
  const badCap = validateDesignByProductType({
    productType: "safety_box",
    quantity: 500,
    specs: { capacity: "7L" },
  });
  assert.equal(badCap.ok, false);

  const badQty = validateDesignByProductType({
    productType: "safety_box",
    quantity: 333,
    specs: { capacity: "5L" },
  });
  assert.equal(badQty.ok, false);

  const freeArtwork = validateDesignByProductType({
    productType: "safety_box",
    quantity: 500,
    filePath: "user-1/custom-logo.png",
    specs: { capacity: "5L" },
  });
  assert.equal(freeArtwork.ok, false);

  const unverifiedCert = validateDesignByProductType({
    productType: "safety_box",
    quantity: 500,
    specs: { capacity: "10L", certification_claim: "WHO PQS Certified" },
  });
  assert.equal(unverifiedCert.ok, false);

  const validSafety = validateDesignByProductType({
    productType: "safety_box",
    quantity: "500 pcs",
    filePath: "spec-draft-pending-artwork",
    specs: {
      capacity: "10L",
      certification_claim: "WHO PQS Certified",
      certification_docs: ["admin-1/who-pqs-cert.pdf"],
    },
  });
  assert.equal(validSafety.ok, true);
});
