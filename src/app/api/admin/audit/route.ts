import { withRole } from "@/lib/api";
import { recentAudit, verifyAudit } from "@/lib/audit";
import { json } from "@/lib/http";

/** The audit log (latest 100) and whether its hash chain is intact. Staff only. */
export const GET = withRole("staff", async () => json({ chain: await verifyAudit(), entries: await recentAudit(100) }));
