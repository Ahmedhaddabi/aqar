// Who is acting when it is not passed along: the person writing from the admin's WhatsApp, or a staff member using the same tools in the CRM. Set around the whole message, so every
// change made inside it (whatever the tool) is logged under that person's name with the words that asked for it.
import { AsyncLocalStorage } from "node:async_hooks";

export type Actor = { via: "whatsapp" | "admin"; name: string; said: string; /** the staff member, when it is done in the CRM */ userId?: number; /** changes looked at by the log while this person was acting */ logged: number };
const store = new AsyncLocalStorage<Actor>();
export const actor = () => store.getStore();
export const asActor = <T>(who: Omit<Actor, "logged">, run: () => Promise<T>) => store.run({ ...who, logged: 0 }, run);

type Json = Record<string, unknown>;
/** Kept out of the log: only the fact that it changed is recorded. */
const HIDDEN = /password|secret|token|apikey|idnumber|basicsalary|allowances|deductions|bankaccountnumber|iban/i;
const SKIP = new Set(["id", "updatedAt", "createdAt", "createdBy", "updatedBy"]);
const plain = (v: unknown): unknown => {
  if (v === undefined || v === "") return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v !== "string") return v;
  const t = v.replace(/<br\s*\/?>|<\/p>/gi, "\n").replace(/<[^>]+>/g, "").trim();
  return t || null;
};
/** The same content whatever the order of the keys (Postgres keeps jsonb keys in its own order). */
export const stable = (v: unknown): string => JSON.stringify(v, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).filter(([, y]) => y !== undefined).sort(([p], [q]) => (p < q ? -1 : 1))) : x)) ?? "null";
const same = (a: unknown, b: unknown) => a === b || stable(a) === stable(b)
  || (a != null && b != null && typeof a !== "object" && typeof b !== "object" && typeof a !== "boolean" && String(a).trim() !== "" && Number(a) === Number(b));
const cut = (v: unknown) => (typeof v === "string" && v.length > 400 ? `${v.slice(0, 400)}…` : v && typeof v === "object" && JSON.stringify(v).length > 1500 ? "…" : v);

/** Only the fields that really changed, old and new. null when nothing did. */
export function changes(before: Json | null | undefined, after: Json): { before: Json; after: Json } | null {
  const was: Json = {}, now: Json = {};
  for (const [k, value] of Object.entries(after)) {
    if (SKIP.has(k) || value === undefined) continue;
    const a = plain(before?.[k]), b = plain(value);
    if (same(a, b)) continue;
    // A long text changed near its end would look the same when cut: start both a little before the first difference.
    if (typeof a === "string" && typeof b === "string" && (a.length > 400 || b.length > 400)) {
      let i = 0;
      while (i < a.length && a[i] === b[i]) i++;
      const from = Math.max(0, i - 60);
      was[k] = cut(`${from ? "…" : ""}${a.slice(from)}`); now[k] = cut(`${from ? "…" : ""}${b.slice(from)}`);
    } else { was[k] = cut(a); now[k] = cut(b); }
    if (HIDDEN.test(k)) { was[k] = a == null ? null : "•••"; now[k] = b == null ? null : "•••"; }
  }
  return Object.keys(now).length ? { before: was, after: now } : null;
}
