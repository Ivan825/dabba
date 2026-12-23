/**
 * Passwords people pick first. Min length alone lets "password1" and "12345678" through; these are
 * the ones any attacker tries first, so they are refused at signup (with a reason, not a rule list).
 */
const COMMON = new Set(
  (
    "password password1 password12 password123 passw0rd p@ssw0rd 12345678 123456789 1234567890 11111111 00000000 87654321 " +
    "qwerty123 qwertyuiop 1q2w3e4r asdfghjkl iloveyou iloveyou1 abc12345 abcd1234 letmein1 welcome1 welcome123 admin123 " +
    "india123 india@123 bharat123 mumbai123 delhi123 sachin10 cricket1 cricket123 football1 sunshine monkey123 dragon123 " +
    "zomato123 swiggy123 twiggy123 dabba123 food1234 biryani1 biryani123 paneer123 changeme trustno1 baseball1 superman1"
  ).split(" "),
);

/** Why a password is too easy to guess, or null if it's fine. */
export function weakPassword(password: string, email: string): string | null {
  const p = password.trim().toLowerCase();
  if (COMMON.has(p)) return "That password is one of the first ones people try. Pick something less common.";
  if (/^(.)\1+$/.test(p) || /^(0123456789|1234567890|abcdefghij)/.test(p)) return "That password is a simple sequence. Pick something less predictable.";
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  if (local.length >= 4 && p.includes(local)) return "That password contains your email name. Pick something else.";
  return null;
}
