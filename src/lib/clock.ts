/**
 * The time Genie and search reason with. Real time, unless DABBA_CLOCK_IST pins the time of day
 * (e.g. "19:30"): the eval scripts set it so results don't depend on when they run (a kitchen
 * whose hours end at 23:00 changes what a good answer is at 23:52). Production never sets it.
 */
export function clockNow(): Date {
  const pinned = process.env.DABBA_CLOCK_IST?.match(/^(\d{1,2}):(\d{2})$/);
  const now = new Date();
  if (!pinned) return now;
  const ist = new Date(now.getTime() + 5.5 * 3600_000);
  ist.setUTCHours(Number(pinned[1]), Number(pinned[2]), 0, 0);
  return new Date(ist.getTime() - 5.5 * 3600_000);
}
