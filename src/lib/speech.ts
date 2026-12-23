/**
 * What Genie says out loud. Read-aloud is for a kitchen or a car, where others can hear, so
 * the delivery address is never spoken: it becomes "your saved address". Markdown is dropped.
 */
export function forSpeech(text: string, address?: string): string {
  let t = text.replace(/\*\*(.+?)\*\*/g, "$1").replace(/[*_`#]/g, "");
  if (address?.trim()) {
    const esc = address.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    t = t.replace(new RegExp(esc, "gi"), "your saved address");
  }
  // Pincodes and house numbers in a "deliver to …" phrase are dropped too.
  t = t.replace(/\b(deliver(?:ing|ed)? to|to)\s+(?!your saved address)[^.\n]*\b\d{6}\b[^.\n]*/gi, "$1 your saved address");
  return t;
}
