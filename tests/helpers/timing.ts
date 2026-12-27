/**
 * Milliseconds to read `input`, timed twice if the first run is slow, keeping the quicker. A real
 * blow-up (2^n, n^3) is slow both times; a busy machine usually isn't. The retry adds a leading space,
 * which every reader trims, so the per-message cache can't answer it for free.
 */
export function quickest(input: string, read: (s: string) => unknown, limitMs: number): number {
  const time = (s: string) => {
    const t0 = performance.now();
    read(s);
    return performance.now() - t0;
  };
  const first = time(input);
  return first < limitMs ? first : Math.min(first, time(" " + input));
}
