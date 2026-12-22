import { GenieAvatar, GenieMascot, type Mood } from "@/components/genie-mascot";

export default function MascotSheet() {
  const moods: Mood[] = ["happy", "thinking", "stop", "party", "sleepy"];
  return (
    <main className="p-10 flex flex-wrap gap-8 items-end">
      {moods.map((m) => (
        <div key={m} className="sticker p-4 flex flex-col items-center gap-2">
          <GenieMascot mood={m} size={220} animated={false} />
          <span className="chip">{m}</span>
        </div>
      ))}
      <GenieAvatar size={56} />
    </main>
  );
}
