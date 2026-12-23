/** Time left on a preview, as "9:05"; expired once it reaches zero. */
export function timeLeft(expiresAt: string, now: number): { expired: boolean; label: string; urgent: boolean } {
  const ms = new Date(expiresAt).getTime() - now;
  if (!(ms > 0)) return { expired: true, label: "0:00", urgent: true };
  const s = Math.ceil(ms / 1000);
  return { expired: false, label: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`, urgent: s <= 60 };
}
