import { createHash, randomBytes } from "node:crypto";

/** A short, unguessable id with a readable prefix, e.g. cnf_3kq9…, ord_x81…. */
export function newId(prefix: string, bytes = 12): string {
  return `${prefix}_${randomBytes(bytes).toString("base64url")}`;
}

/** A secret shown once (session cookie, MCP token). Only its hash is stored. */
export function newSecret(prefix: string): string {
  return `${prefix}_${randomBytes(32).toString("base64url")}`;
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
