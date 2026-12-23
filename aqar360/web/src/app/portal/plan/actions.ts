"use server";

import { and, count, eq } from "drizzle-orm";
import { redirect } from "next/navigation";

import { db } from "@/db";
import { documents } from "@/db/schema";
import { docLink, planLink, validPlanLink } from "@/lib/doc-link";
import { acceptOffer, addOrderEvent, changeAskingPrice, choosePrice, confirmAvailable, DETAIL_FIELDS, orderById, renewOrder, saveDetails } from "@/lib/plan-orders";
import { notify } from "@/lib/notify";
import { uploadImage } from "@/lib/storage";

const path = (url: string) => url.replace(/^https?:\/\/[^/]+/, "");
/** Every action checks the signed link again: the order id alone opens nothing. */
function orderId(f: FormData) {
  const id = Number(f.get("id"));
  if (!Number.isInteger(id) || !validPlanLink(id, String(f.get("s") ?? ""))) redirect("/portal");
  return id;
}
const back = (id: number, state: string): never => redirect(`${path(planLink(id))}&done=${state}`);

export async function acceptAction(f: FormData) {
  const id = orderId(f);
  if (f.get("terms") !== "on") back(id, "terms");
  const r = await acceptOffer(id, Number(f.get("terms_id")), Number(f.get("total")), f.get("declare") === "on");
  if (!r.ok) back(id, r.error);
  const order = await orderById(id);
  redirect(path(docLink(order!.invoiceId!)));
}
export async function detailsAction(f: FormData) {
  const id = orderId(f);
  const r = await saveDetails(id, Object.fromEntries(DETAIL_FIELDS.map((k) => [k, String(f.get(k) ?? "").trim()]).filter(([, v]) => v !== "")));
  back(id, r.ok ? "details" : r.error);
}
export async function fileAction(f: FormData) {
  const id = orderId(f);
  const order = await orderById(id);
  if (!order?.requestId || ["new", "awaiting_payment", "done", "cancelled"].includes(order.stage)) return back(id, "not_open");
  const file = f.get("file");
  const kind = ["ownership", "permission", "photo"].includes(String(f.get("kind"))) ? String(f.get("kind")) : "photo";
  if (!(file instanceof File) || !file.size) return back(id, "file");
  const [{ n }] = await db.select({ n: count() }).from(documents).where(and(eq(documents.ownerType, "request"), eq(documents.ownerId, order.requestId)));
  if (n >= 30) return back(id, "file");
  const up = await uploadImage(file, "docs");
  if (!up.ok) return back(id, "file");
  await db.insert(documents).values({ ownerType: "request", ownerId: order.requestId, title: `${order.number} · ${kind}`, category: kind === "photo" ? "other" : "contract", url: up.url, mime: file.type.slice(0, 80), size: file.size });
  await addOrderEvent(id, "file", kind, { public: true });
  await notify({ app: "crm", roles: ["admin", "manager"] }, { kind: "plan_file", title: `${order.number} · file: ${kind}`, href: `/admin/plans/orders/${id}` });
  back(id, "uploaded");
}
export async function priceAction(f: FormData) {
  const id = orderId(f);
  const choice = f.get("choice") === "suggested" ? "suggested" : "keep";
  const r = await choosePrice(id, choice, Number(f.get("price")) || undefined);
  back(id, r.ok ? "price" : r.error);
}
export async function availableAction(f: FormData) {
  const id = orderId(f);
  const said = String(f.get("available"));
  const r = await confirmAvailable(id, said === "yes", said === "sold" || said === "rented" ? said : undefined);
  back(id, r.ok ? "available" : "not_open");
}
export async function askingPriceAction(f: FormData) {
  const id = orderId(f);
  const r = await changeAskingPrice(id, Number(f.get("price")));
  back(id, r.ok ? "price" : r.error);
}
export async function renewAction(f: FormData) {
  const id = orderId(f);
  const r = await renewOrder(id, Number(f.get("days")));
  if (!r.ok) return back(id, r.error);
  redirect(path(planLink(r.order.id)));
}
