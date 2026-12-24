import { withRole } from "@/lib/api";
import { recentAudit, verifyAudit } from "@/lib/audit";
import { json } from "@/lib/http";
import { isSandboxed } from "@/lib/sandbox";

/** The audit log (latest 100) and whether its hash chain is intact. Staff only. */
export const GET = withRole("staff", async (_req, actor) => json({ chain: await verifyAudit(), entries: await recentAudit(100, isSandboxed(actor)) }));
