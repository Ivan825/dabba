"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

const DEMO = [
  { email: "asha@twiggy.test", who: "Asha", tag: "veg · no peanuts · Bengaluru" },
  { email: "rohan@twiggy.test", who: "Rohan", tag: "non-veg · no shellfish · Mumbai" },
  { email: "meera@twiggy.test", who: "Meera", tag: "Jain · gluten-free · Delhi" },
  { email: "kabir@twiggy.test", who: "Kabir", tag: "eggetarian · Pune" },
];
export const DEMO_PASSWORD = "twiggy-demo-2026";

async function post(url: string, body: unknown) {
  return authResponse(() => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
}

/**
 * Says which side failed: no connection, dabba's server, or what was typed. A server error never
 * reads like a wrong password, so nobody resets a password that was fine.
 */
export async function authResponse(send: () => Promise<Response>) {
  let res: Response;
  try {
    res = await send();
  } catch {
    throw new Error("Couldn't reach dabba. Check your connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  if (res.status >= 500) throw new Error(`dabba's sign-in is having trouble right now (error ${res.status}). Your details weren't the problem; try again in a minute.`);
  throw new Error(data.message ?? "That didn't work. Check what you typed and try again.");
}

function nextPath() {
  const n = new URLSearchParams(window.location.search).get("next");
  return n && n.startsWith("/") && !n.startsWith("//") ? n : "/app";
}

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function login(e?: string, p?: string) {
    setBusy(true);
    setError("");
    try {
      await post("/api/auth/login", { email: e ?? email, password: p ?? password });
      router.push(nextPath());
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          login();
        }}
      >
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        {error && <p className="sticker bg-chilli/10 px-3 py-2 text-sm font-semibold text-chilli">{error}</p>}
        <button className="btn btn-primary w-full text-lg" disabled={busy}>
          {busy ? "Signing in…" : "Sign in →"}
        </button>
      </form>
      <div>
        <p className="label">Or try a demo account</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {DEMO.map((d) => (
            <button key={d.email} type="button" className="sticker p-3 text-left transition hover:-translate-y-0.5 hover:bg-lime/40" onClick={() => login(d.email, DEMO_PASSWORD)} disabled={busy}>
              <p className="font-bold">{d.who}</p>
              <p className="text-xs text-ink-2">{d.tag}</p>
            </button>
          ))}
        </div>
      </div>
      <button
        type="button"
        className="btn btn-haldi w-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await post("/api/auth/guest", { diet: "veg", allergens: ["peanut"], city: "Bengaluru" });
          router.push(nextPath());
          router.refresh();
        }}
      >
        Just try it, no account →
      </button>
      <p className="text-sm">
        New here?{" "}
        <Link href="/signup" className="font-bold underline">
          Make an account
        </Link>
      </p>
    </div>
  );
}

const DIETS = [
  { v: "veg", l: "Veg", e: "🌿" },
  { v: "jain", l: "Jain", e: "🙏" },
  { v: "eggetarian", l: "Eggetarian", e: "🥚" },
  { v: "nonveg", l: "Non-veg", e: "🍗" },
];
const ALLERGENS = [
  { v: "peanut", l: "Peanut" },
  { v: "tree_nut", l: "Tree nuts" },
  { v: "dairy", l: "Dairy" },
  { v: "gluten", l: "Gluten" },
  { v: "egg", l: "Egg" },
  { v: "soy", l: "Soy" },
  { v: "shellfish", l: "Shellfish" },
];
const CITIES: Record<string, string[]> = {
  Bengaluru: ["City Centre", "Koramangala", "Indiranagar", "HSR Layout", "Malleshwaram"],
  Mumbai: ["City Centre", "Bandra West", "Andheri West", "Powai", "Lower Parel"],
  Delhi: ["City Centre", "Connaught Place", "Hauz Khas", "Karol Bagh", "Lajpat Nagar"],
  Hyderabad: ["City Centre", "Banjara Hills", "Jubilee Hills", "Secunderabad", "Charminar"],
  Chennai: ["City Centre", "T. Nagar", "Adyar", "Anna Nagar", "Mylapore"],
  Pune: ["City Centre", "Koregaon Park", "Kothrud", "Viman Nagar", "Shivajinagar"],
};

export function ProfileFields({
  value,
  onChange,
}: {
  value: { diet: string; allergens: string[]; budget: number; city: string; locality: string };
  onChange: (v: { diet: string; allergens: string[]; budget: number; city: string; locality: string }) => void;
}) {
  const set = (patch: Partial<typeof value>) => onChange({ ...value, ...patch });
  return (
    <div className="space-y-5">
      <div>
        <p className="label">Diet</p>
        <div className="flex flex-wrap gap-2">
          {DIETS.map((d) => (
            <button
              key={d.v}
              type="button"
              onClick={() => set({ diet: d.v })}
              className={`chip px-3 py-1.5 text-sm ${value.diet === d.v ? "bg-lime shadow-[2px_2px_0_0_#16120f]" : "bg-white"}`}
              aria-pressed={value.diet === d.v}
            >
              {d.e} {d.l}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="label">Allergies (we never show you these)</p>
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map((a) => {
            const on = value.allergens.includes(a.v);
            return (
              <button
                key={a.v}
                type="button"
                onClick={() => set({ allergens: on ? value.allergens.filter((x) => x !== a.v) : [...value.allergens, a.v] })}
                className={`chip px-3 py-1.5 text-sm ${on ? "bg-chilli text-white shadow-[2px_2px_0_0_#16120f]" : "bg-white"}`}
                aria-pressed={on}
              >
                {on ? "✕ " : ""}
                {a.l}
              </button>
            );
          })}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="city">City</label>
          <select id="city" className="input" value={value.city} onChange={(e) => set({ city: e.target.value, locality: "City Centre" })}>
            {Object.keys(CITIES).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="locality">Area</label>
          <select id="locality" className="input" value={value.locality} onChange={(e) => set({ locality: e.target.value })}>
            {CITIES[value.city].map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="budget">
          Default budget per order: <span className="text-chilli">₹{value.budget}</span>
        </label>
        <input id="budget" type="range" min={100} max={3000} step={50} value={value.budget} onChange={(e) => set({ budget: Number(e.target.value) })} className="w-full accent-[#e8412c]" />
      </div>
    </div>
  );
}

export function SignupForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profile, setProfile] = useState({ diet: "veg", allergens: [] as string[], budget: 500, city: "Bengaluru", locality: "City Centre" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          await post("/api/auth/signup", { name, email, password, ...profile });
          router.push("/app");
          router.refresh();
        } catch (err) {
          setError((err as Error).message);
          setBusy(false);
        }
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="name">Name</label>
          <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
        </div>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="password">Password (8+ characters)</label>
        <input id="password" className="input" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
      </div>
      <ProfileFields value={profile} onChange={setProfile} />
      {error && <p className="sticker bg-chilli/10 px-3 py-2 text-sm font-semibold text-chilli">{error}</p>}
      <button className="btn btn-primary w-full text-lg" disabled={busy}>
        {busy ? "Packing your dabba…" : "Create account →"}
      </button>
      <p className="text-sm">
        Have an account?{" "}
        <Link href="/login" className="font-bold underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
