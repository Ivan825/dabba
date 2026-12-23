/**
 * Signed tokens never appear in Genie's reply. A model that read a tool result can repeat a
 * checkout or receipt JWT, or an API token, back to the person; these are replaced with a short
 * note. Works on a stream: text that could be the start of a token is held back until it is
 * complete, so a token split across chunks is still caught.
 */
const TOKEN = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)?|\btwg_[A-Za-z0-9_-]{8,}/g;
const MAYBE_START = /(\beyJ[A-Za-z0-9_.-]*|\btwg_[A-Za-z0-9_-]*|\be(y(J)?)?|\btw(g_?)?)$/;
export const HIDDEN = "[signed token hidden]";

export const redactTokens = (text: string) => text.replace(TOKEN, HIDDEN);

/** push(delta) returns what can be shown now; end() returns the rest. */
export function tokenRedactor() {
  let held = "";
  return {
    push(delta: string): string {
      const text = held + delta;
      const tail = text.match(MAYBE_START)?.[0] ?? "";
      held = tail;
      return redactTokens(text.slice(0, text.length - tail.length));
    },
    end(): string {
      const out = redactTokens(held);
      held = "";
      return out;
    },
  };
}
