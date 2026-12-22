"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function AddButton({ dishId }: { dishId: string }) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");
  async function add(replace = false) {
    setState("busy");
    const r = await fetch("/api/cart", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dish_id: dishId, replace_cart: replace }) });
    const j = await r.json();
    if (r.ok) {
      setState("done");
      router.refresh();
      setTimeout(() => setState("idle"), 1200);
    } else if (j.error === "CART_OTHER_RESTAURANT" && confirm(`${j.message} Start a new cart?`)) {
      return add(true);
    } else {
      setState("error");
      setMsg(j.message);
    }
  }
  return (
    <div className="flex flex-col items-end">
      <button className={`btn btn-sm ${state === "done" ? "bg-lime" : "btn-haldi"}`} disabled={state === "busy"} onClick={() => add()}>
        {state === "done" ? "Added ✓" : state === "busy" ? "…" : "+ Add"}
      </button>
      {state === "error" && <span className="mt-1 max-w-[12rem] text-right text-[11px] font-semibold text-chilli">{msg}</span>}
    </div>
  );
}
