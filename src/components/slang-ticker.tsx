/** Same dark band in both themes (fixed colors, not theme variables). A tilted, scrolling band of food and slang across the homepage (decorative; still for reduced motion). */
const WORDS = ["no cap 🧢", "biryani rent free 🍛", "allergies? handled 🛡️", "it's giving dabbawala 🍱", "bussin' fr 🔥", "main character meal ✨", "W order 🏆", "chef's kiss 🤌", "spice level: unhinged 🌶️", "zero sus menus 🕵️"];

export function SlangTicker() {
  const row = [...WORDS, ...WORDS];
  return (
    // The clip stops the tilted band's corners from making the page scroll sideways.
    <div aria-hidden="true" className="overflow-x-clip py-3">
    <div className="relative -mx-2 my-3 -rotate-2 overflow-hidden border-y-[3px] border-[#16120f] bg-[#16120f] py-2.5 shadow-[0_5px_0_0_var(--color-lime)]">
      <div className="ticker-track flex w-max gap-8 whitespace-nowrap">
        {row.map((w, i) => (
          <span key={i} className={`display text-lg font-extrabold ${i % 3 === 0 ? "text-[#c6ff3d]" : i % 3 === 1 ? "text-[#ffc83d]" : "text-[#fff7e8]"}`}>
            {w} <span className="text-[#fff7e8]/60">✦</span>
          </span>
        ))}
      </div>
    </div>
    </div>
  );
}
