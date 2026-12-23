"use client";
import { useRouter } from "next/navigation";
import { useT } from "./i18n";

export function SignOutButton() {
  const router = useRouter();
  const t = useT();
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
      {t("signOut")}
    </button>
  );
}
