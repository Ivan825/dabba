export const metadata = { title: "Offline" };

/** Shown by the service worker when there's no network. Nothing here needs the server. */
export default function Offline() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="text-6xl" aria-hidden>
        🍱
      </p>
      <h1 className="display text-4xl font-extrabold">You&apos;re offline</h1>
      <p className="text-ink-2">dabba needs the internet to show menus and place orders. Nothing was ordered. Try again when you&apos;re back online.</p>
      <a href="/app" className="btn btn-primary">
        Try again
      </a>
    </main>
  );
}
