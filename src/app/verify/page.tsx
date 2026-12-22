import { SiteFooter, SiteNav } from "@/components/site-nav";
import { VerifyForm } from "@/components/verify-form";

export const metadata = { title: "Verify a receipt" };

export default function Verify() {
  return (
    <>
      <SiteNav />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
        <span className="chip bg-lime">ES256 · JWKS</span>
        <h1 className="display mt-3 text-5xl font-extrabold">The order you got is the order you saw.</h1>
        <p className="mt-3 text-ink-2">
          Every preview comes with a signed <b>checkout</b>: the restaurant, the dishes, the total, the address, and which of your rules it passed. Every order
          comes with a signed <b>receipt</b> bound to that checkout&apos;s hash. Paste either one to check it against our public keys at{" "}
          <a className="underline" href="/.well-known/jwks.json">/.well-known/jwks.json</a>. Change one character and it fails.
        </p>
        <div className="sticker mt-6 bg-white p-5">
          <VerifyForm />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
