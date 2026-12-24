import { body, withPerson } from "@/lib/api";
import { addAddress, listAddresses, removeAddress, useAddress } from "@/lib/addresses";
import { json } from "@/lib/http";

/**
 * The address book. GET lists it; POST {label, city, locality} adds one; PUT {label} delivers to
 * it from now on; DELETE {label} removes one. The person only, never an assistant's token.
 */
export const GET = withPerson(async (_req, actor) => json(await listAddresses(actor.id)));

export const POST = withPerson(async (req, actor) => {
  const b = await body<{ label?: string; city?: string; locality?: string }>(req);
  return json({ added: await addAddress(actor.id, { label: b.label ?? "", city: b.city ?? "", locality: b.locality ?? "" }), ...(await listAddresses(actor.id)) });
});

export const PUT = withPerson(async (req, actor) => {
  const b = await body<{ label?: string }>(req);
  return json(await useAddress(actor.id, b.label ?? ""));
});

export const DELETE = withPerson(async (req, actor) => {
  const b = await body<{ label?: string }>(req);
  await removeAddress(actor.id, b.label ?? "");
  return json(await listAddresses(actor.id));
});
