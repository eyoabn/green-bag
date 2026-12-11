export const isAdmissionConfirmed = (status: string) => ["approved", "confirmed", "attended"].includes(status);

export function canJoinClass(status: string, session: { type: string; status: string; starts_at: string; ends_at: string } | undefined, now: number) {
  if (!session || session.type !== "live" || !isAdmissionConfirmed(status)) return false;
  if (session.status === "live") return true;
  return session.status === "scheduled" && Date.parse(session.starts_at) <= now + 10 * 60_000 && (!session.ends_at || Date.parse(session.ends_at) > now);
}
