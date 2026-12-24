"use client";
import { useState } from "react";

/** The one line a restaurant pastes into its own site to show this menu. */
export function EmbedSnippet({ restaurantId, origin }: { restaurantId: string; origin: string }) {
  const code = `<iframe src="${origin}/embed/${restaurantId}" title="Our menu on dabba" width="100%" height="560" style="border:0" loading="lazy"></iframe>`;
  const [copied, setCopied] = useState(false);
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer font-bold">Embed this menu on your website</summary>
      <code className="mt-2 block break-all rounded-lg bg-ink/5 p-2 font-mono text-xs">{code}</code>
      <button
        type="button"
        className="btn btn-ghost btn-sm mt-2"
        onClick={async () => {
          await navigator.clipboard?.writeText(code).catch(() => {});
          setCopied(true);
        }}
      >
        {copied ? "Copied ✓" : "Copy code"}
      </button>{" "}
      <a className="text-xs font-bold underline" href={`/embed/${restaurantId}`} target="_blank" rel="noopener">
        Preview
      </a>
    </details>
  );
}
