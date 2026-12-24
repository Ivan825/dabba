import { SiteFooter, SiteNav } from "@/components/site-nav";

export const metadata = { title: "Privacy" };

const KEPT: [string, string][] = [
  ["Your account", "Name, email and your password as a bcrypt hash (never the password itself)."],
  ["Your rules", "Diet, allergies, budget, delivery locality, and the household members you add, so every order is checked against them."],
  ["Your orders", "Cart, previews, orders and their signed receipts, and meal plans you schedule."],
  ["Your chats with Genie", "The messages, the tool calls Genie made and its replies, so a conversation can continue and you can see what happened."],
  ["Connected assistants", "Which assistants you connected and their limits. Their access tokens are stored only as hashes."],
  ["Safety logs", "When a guardrail refused something (an unsafe dish, a missing yes), kept 30 days. Tool-call activity is kept 7 days."],
];

export default function Privacy() {
  return (
    <>
      <SiteNav />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
        <h1 className="display text-5xl font-extrabold">Privacy</h1>
        <p className="mt-2 text-ink-2">
          dabba is a demo for India AI Open 2026: restaurants and dishes come from the challenge dataset, orders are simulated and nothing is charged. Please don&apos;t put
          anything in it you&apos;d mind losing, and use the shared demo accounts only for trying things out.
        </p>

        <h2 className="display mt-8 text-3xl font-extrabold">What dabba keeps</h2>
        <dl className="sticker mt-4 divide-y-2 divide-ink bg-white">
          {KEPT.map(([what, detail]) => (
            <div key={what} className="grid gap-1 p-4 sm:grid-cols-[12rem_1fr]">
              <dt className="font-bold">{what}</dt>
              <dd className="text-ink-2">{detail}</dd>
            </div>
          ))}
        </dl>

        <h2 className="display mt-8 text-3xl font-extrabold">Where it goes</h2>
        <ul className="mt-3 list-disc space-y-2 pl-6 text-ink-2">
          <li>The app runs on Vercel and the database on Neon Postgres, both in Singapore.</li>
          <li>
            When you chat with Genie, your message, your rules and the tool results are sent to the AI model that writes the reply (Google Gemini on the live site now;
            Anthropic Claude when that is configured). Code, not the model, decides what can be added and ordered.
          </li>
          <li>To show the website in your language, page text (not your messages or profile) is sent to an AI model to translate, and kept as translations.</li>
          <li>No ads, no analytics trackers, nothing sold or shared for marketing. Payments aren&apos;t taken at all.</li>
        </ul>

        <h2 className="display mt-8 text-3xl font-extrabold">Your choices</h2>
        <ul className="mt-3 list-disc space-y-2 pl-6 text-ink-2">
          <li>Change your rules, household and locality on your profile, and clear what Genie has learned about your tastes there too.</li>
          <li>Revoke any assistant&apos;s access on Connect AI: its token stops working at once.</li>
          <li>
            Delete your account on your <a className="font-bold underline" href="/profile">profile</a>. Everything above that belongs to you goes with it, at once. Test accounts made by
            the evaluation endpoint are removed after 3 days on their own.
          </li>
        </ul>
      </main>
      <SiteFooter />
    </>
  );
}
