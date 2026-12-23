"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { adminDict, adminLang } from "@/admin/i18n";
import { db } from "@/db";
import { agentSources, agentSuggestions } from "@/db/schema";
import { decideSuggestion, runAgent } from "@/lib/agent";
import { publicAddress } from "@/lib/agent-web";
import { guessSourceKind, socialKind, sourceNameFrom } from "@/lib/radar";
import { audit, requireApp } from "@/lib/auth";

/** The form says which of the two source screens it was sent from. */
const back = (form: FormData) => `/admin/agents/${form.get("from") === "social" ? "social" : "sources"}`;
const office = () => requireApp("crm", ["admin", "manager"]);

export async function runAgentForm() {
  const user = await office();
  const stats = await runAgent("manual");
  await audit("agent_run", "agent", null, stats, user.id);
  redirect(`/admin/agents?ran=1`);
}

/** A person pressed a button on a suggestion; the action list is fixed in lib/agent.ts. */
export async function decideForm(form: FormData) {
  const user = await office();
  const parsed = z.object({ id: z.coerce.number().int(), action: z.enum(["followup", "rematch", "done", "dismiss"]) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return;
  const { id, action } = parsed.data;
  const [s] = await db.select().from(agentSuggestions).where(eq(agentSuggestions.id, id));
  if (!s) return;
  const t = adminDict(await adminLang(user.language)).agent;
  const note = [t.kinds[s.kind]?.follow ?? t.followText, s.data.title, s.data.url].filter(Boolean).join("\n");
  if (await decideSuggestion(id, action, user.id, note)) await audit("agent_suggestion_decided", "agent_suggestion", id, { kind: s.kind, action }, user.id);
  revalidatePath("/admin/agents");
  revalidatePath("/admin");
}

/** Sources are added by an admin only, who confirms the site allows reading it automatically. */
/** Adding a source needs only its link: the name comes from the site and the kind is guessed (the admin can change it). */
export async function addSourceForm(form: FormData) {
  const user = await requireApp("crm", ["admin"]);
  const parsed = z.object({ name: z.string().trim().max(80).default(""), url: z.string().trim().url().max(500), confirmed: z.literal("on"),
    kind: z.enum(["auto", "listings", "projects"]).catch("auto") }).safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect(`${back(form)}?error=invalid`);
  if (!(await publicAddress(parsed.data.url))) redirect(`${back(form)}?error=address`);
  const kind = parsed.data.kind === "auto" ? guessSourceKind(parsed.data.url) : parsed.data.kind;
  const name = parsed.data.name.length >= 2 ? parsed.data.name : sourceNameFrom(parsed.data.url);
  const [row] = await db.insert(agentSources).values({ name, url: parsed.data.url, kind, confirmedBy: user.id }).onConflictDoNothing().returning();
  if (row) await audit("agent_source_added", "agent_source", row.id, { url: row.url, kind }, user.id);
  redirect(`/admin/agents/${socialKind(parsed.data.url) ? "social" : "sources"}?saved=${row ? 1 : "dup"}`);
}

/** Read the sources now (from the Market Radar page). */
export async function runRadarForm(form: FormData) {
  const user = await office();
  const stats = await runAgent("manual");
  await audit("agent_run", "agent", null, stats, user.id);
  redirect(`${back(form)}?ran=1`);
}

export async function toggleSourceForm(form: FormData) {
  const user = await requireApp("crm", ["admin"]);
  const id = Number(form.get("id"));
  if (!Number.isInteger(id)) return;
  const on = form.get("active") === "1";
  // Turning a source on is the admin's confirmation that the site allows automatic reading.
  await db.update(agentSources).set({ active: on, ...(on ? { confirmedBy: user.id } : {}) }).where(eq(agentSources.id, id));
  await audit("agent_source_changed", "agent_source", id, { active: form.get("active") === "1" }, user.id);
  revalidatePath("/admin/agents", "layout");
}

/** Removing a source also removes the ads collected from it. */
export async function removeSourceForm(form: FormData) {
  const user = await requireApp("crm", ["admin"]);
  const id = Number(form.get("id"));
  if (!Number.isInteger(id)) return;
  await db.delete(agentSources).where(eq(agentSources.id, id));
  await audit("agent_source_removed", "agent_source", id, {}, user.id);
  revalidatePath("/admin/agents", "layout");
}
