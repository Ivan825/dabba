/**
 * What Genie's chat says when the network, not Genie, is the problem. Plain words, and honest about what
 * may already have happened: a reply cut off mid-way may have run tools (each shown above it).
 */
export const OFFLINE_NOT_SENT = "You're offline, so nothing was sent. Your message is still in the box: send it when you're back online.";
export const WENT_OFFLINE = "You're offline. Nothing can be searched or ordered until the connection is back; your chat stays here.";
export const BACK_ONLINE = "Back online.";

/** A fetch that failed for want of a network ("Failed to fetch", "Load failed", "NetworkError…"), not an answer. */
export function isNetworkFailure(err: unknown): boolean {
  if (!(err instanceof Error) || err.name === "AbortError") return false;
  return err.name === "TypeError" && /fetch|network|load failed|connection/i.test(err.message);
}

/** The notice for a request the network broke. `partial`: some of the reply had already arrived. */
export function connectionLostNotice(partial: boolean): string {
  return partial
    ? "The connection dropped before Genie finished. Anything shown above already happened; nothing else ran. Your message is back in the box if you want to send it again."
    : "The connection dropped, so Genie didn't get your message and nothing ran. It's back in the box: send it again when you're online.";
}
