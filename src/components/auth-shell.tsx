import { GenieMascot, type Mood } from "./genie-mascot";
import { SiteNav } from "./site-nav";

export function AuthShell({ title, subtitle, mood = "happy", children }: { title: string; subtitle: string; mood?: Mood; children: React.ReactNode }) {
  return (
    <>
      <SiteNav />
      <main className="mx-auto grid w-full max-w-6xl flex-1 items-start gap-10 px-5 py-12 md:grid-cols-[1fr_1.1fr]">
        <div className="hidden md:flex flex-col items-center sticky top-28">
          <div className="relative">
            <div className="absolute inset-0 -z-10 m-auto h-[85%] w-[85%] -rotate-6 rounded-[40%] border-[2.5px] border-ink bg-lime" />
            <GenieMascot mood={mood} size={300} />
          </div>
          <p className="mt-4 max-w-xs text-center text-sm font-semibold text-ink-2">
            Your diet and allergies are enforced by the server, not just remembered by a chatbot.
          </p>
        </div>
        <div className="sticker min-w-0 bg-white p-6 sm:p-8">
          <h1 className="display text-4xl font-extrabold">{title}</h1>
          <p className="mt-1 mb-6 text-ink-2">{subtitle}</p>
          {children}
        </div>
      </main>
    </>
  );
}
