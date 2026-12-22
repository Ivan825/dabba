"use client";
import { useRouter } from "next/navigation";

export function StartGroupButton({ restaurantId }: { restaurantId: string }) {
  const router = useRouter();
  return (
    <button
      className="btn btn-sm btn-ghost mt-3"
      onClick={async () => {
        const r = await fetch("/api/groups", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ restaurant_id: restaurantId }) });
        const j = await r.json();
        if (r.ok) router.push(`/g/${j.id}`);
      }}
    >
      👥 Start a group order here
    </button>
  );
}
