import { AuthShell } from "@/components/auth-shell";
import { SignupForm } from "@/components/auth-forms";

export const metadata = { title: "Create account" };

export default function Signup() {
  return (
    <AuthShell title="Pack your profile." subtitle="Tell us once. Every AI you connect will respect it." mood="party">
      <SignupForm />
    </AuthShell>
  );
}
