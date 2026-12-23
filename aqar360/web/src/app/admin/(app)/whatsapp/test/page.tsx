import Link from "next/link";

import { Back } from "@/admin/ui";
import { RunTestsButton } from "@/admin/RunTestsButton";
import { requireApp } from "@/lib/auth";
import { lastTestRun } from "@/lib/wa-agent-test";

import { runAgentTestsAction } from "../../../wa-actions";

// The scenarios call the real AI (in parallel); give them time.
export const maxDuration = 300;

/** Runs pretend customers through the WhatsApp agent with the real AI and live listings; nothing is sent on WhatsApp. */
export default async function AgentTest() {
  await requireApp("crm", ["admin", "manager"]);
  const run = await lastTestRun();
  return (
    <>
      <header className="a-head"><h1>Test the WhatsApp agent</h1>
        <p className="a-muted">Pretend customers ask the agent common questions (Arabic, English, Hindi, photos, viewing, cheques, owner number, unknown questions…). It uses the real AI and your live listings, but sends nothing on WhatsApp and tells no one. Takes about a minute.</p>
        <p><Back href="/admin/whatsapp">WhatsApp</Back></p></header>
      <section className="a-panel">
        <form action={runAgentTestsAction}><RunTestsButton /></form>
      </section>
      {run && (
        <section className="a-panel">
          <h2>{run.passed} / {run.total} passed</h2>
          <p className="a-muted">{new Date(run.at).toLocaleString("en-GB", { timeZone: "Asia/Muscat" })} · model {run.model}</p>
          {run.scenarios.map((sc) => (
            <details key={sc.id} open={!sc.ok} style={{ marginBottom: 12 }}>
              <summary><strong>{sc.ok ? "✓" : "✕"} {sc.title}</strong></summary>
              {sc.error && <p className="a-alert">{sc.error}</p>}
              {sc.turns.map((t, i) => (
                <div key={i} style={{ margin: "8px 0" }}>
                  <p dir="auto">{t.customer}</p>
                  <p dir="auto" style={{ whiteSpace: "pre-wrap" }}>{t.reply}</p>
                  <p className="a-muted"><small>tools: {t.tools.join(", ") || "none"}{t.photos ? ` · ${t.photos} photos` : ""}</small></p>
                </div>
              ))}
              <ul>{sc.checks.map((c) => <li key={c.name}>{c.ok ? "✓" : "✕"} {c.name}</li>)}</ul>
            </details>
          ))}
        </section>
      )}
    </>
  );
}
