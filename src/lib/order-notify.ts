/**
 * Order-status notifications in the browser, while dabba is open in a tab (even in the
 * background). There is no push server: nothing is sent when every dabba tab is closed.
 */
export const NOTIFY_KEY = "dabba:notify";

const WORDS: Record<string, string> = {
  ACCEPTED: "The kitchen accepted your order.",
  PREPARING: "Your food is being cooked.",
  OUT_FOR_DELIVERY: "Your dabba is on the way.",
  DELIVERED: "Delivered. Enjoy your meal!",
  CANCELLED: "Your order was cancelled.",
};

export function statusMessage(status: string): string | null {
  return WORDS[status] ?? null;
}

export function notificationsWanted(): boolean {
  return typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted" && localStorage.getItem(NOTIFY_KEY) === "on";
}

export async function notifyStatus(orderId: string, restaurant: string, status: string) {
  const body = statusMessage(status);
  if (!body || !notificationsWanted()) return;
  const opts = { body, tag: `order-${orderId}`, icon: "/favicon.svg", data: { url: `/orders/${orderId}` } };
  const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
  if (reg) await reg.showNotification(restaurant, opts);
  else new Notification(restaurant, opts);
}
