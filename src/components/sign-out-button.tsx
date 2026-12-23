"use client";
import { useRouter } from "next/navigation";

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      className="btn btn-ghost btn-sm"
      onClick={async () => {
        await fetch("/api/auth/logout", { method: "POST" });
        // Nothing of this person's session stays in the tab for the next one: a pending craving, speech.
        sessionStorage.clear();
        if ("speechSynthesis" in window) window.speechSynthesis.cancel();
        router.push("/");
        router.refresh();
      }}
    >
      Sign out
    </button>
  );
}
