import { AuthShell } from "@/components/auth-shell";
import { LoginForm } from "@/components/auth-forms";

export const metadata = { title: "Sign in" };

export default function Login() {
  return (
    <AuthShell title="Welcome back." subtitle="Your dabba is waiting.">
      <LoginForm />
    </AuthShell>
  );
}
