"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

async function send(url: string, method: string, payload: unknown) {
  const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, message: (j.message as string) ?? "" };
}

/** Guests: keep this account (orders, chats, saved dabbas) instead of losing it after 3 days. */
export function KeepGuest() {
  const router = useRouter();
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [msg, setMsg] = useState("");
  return (
    <form
      className="grid gap-2 sm:grid-cols-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await send("/api/auth/keep", "POST", f);
        setMsg(r.ok ? "Kept. Sign in with that email from now on." : r.message);
        if (r.ok) router.refresh();
      }}
    >
      <label className="text-sm font-bold">
        Name
        <input className="input mt-1 w-full" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" />
      </label>
      <label className="text-sm font-bold">
        Email
        <input className="input mt-1 w-full" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" />
      </label>
      <label className="text-sm font-bold">
        Password
        <input className="input mt-1 w-full" type="password" required minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="new-password" />
      </label>
      <button className="btn btn-primary self-end">Keep my account</button>
      {msg && (
        <p role="status" className="text-sm font-bold sm:col-span-4">
          {msg}
        </p>
      )}
    </form>
  );
}

export function ChangePassword() {
  const [f, setF] = useState({ current: "", next: "" });
  const [msg, setMsg] = useState("");
  return (
    <form
      className="grid gap-2 sm:grid-cols-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await send("/api/me/password", "PUT", f);
        setMsg(r.ok ? "Password changed. Other devices were signed out." : r.message);
        if (r.ok) setF({ current: "", next: "" });
      }}
    >
      <label className="text-sm font-bold">
        Current password
        <input className="input mt-1 w-full" type="password" required value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" />
      </label>
      <label className="text-sm font-bold">
        New password
        <input className="input mt-1 w-full" type="password" required minLength={8} value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} autoComplete="new-password" />
      </label>
      <button className="btn btn-primary self-end">Change password</button>
      {msg && (
        <p role="status" className="text-sm font-bold sm:col-span-3">
          {msg}
        </p>
      )}
    </form>
  );
}
