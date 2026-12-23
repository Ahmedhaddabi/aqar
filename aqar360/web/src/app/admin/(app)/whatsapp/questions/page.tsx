import { desc, eq, inArray } from "drizzle-orm";
import Link from "next/link";

import { db } from "@/db";
import { agentKnowledge, agentQuestions, contacts } from "@/db/schema";
import { Back } from "@/admin/ui";
import { ago } from "@/admin/format";
import { adminDict, adminLang } from "@/admin/i18n";
import { requireApp } from "@/lib/auth";

import { answerQuestion, closeQuestion, switchOffKnowledge } from "../../../wa-actions";

/** Questions the WhatsApp agent could not answer: the team answers here (or from the admin's WhatsApp), and chooses what the agent keeps. */
export default async function AgentQuestions({ searchParams }: { searchParams: Promise<{ sent?: string; failed?: string; already?: string; unclear?: string; error?: string }> }) {
  const user = await requireApp("crm", ["admin", "manager"]);
  const lang = await adminLang(user.language);
  const d = adminDict(lang);
  const t = d.wa;
  const q = await searchParams;
  const [waiting, done, kept] = await Promise.all([
    db.select({ q: agentQuestions, c: contacts }).from(agentQuestions).innerJoin(contacts, eq(agentQuestions.contactId, contacts.id))
      .where(inArray(agentQuestions.status, ["open", "failed"])).orderBy(desc(agentQuestions.id)).limit(50),
    db.select({ q: agentQuestions, c: contacts }).from(agentQuestions).innerJoin(contacts, eq(agentQuestions.contactId, contacts.id))
      .where(inArray(agentQuestions.status, ["sent", "answered"])).orderBy(desc(agentQuestions.answeredAt)).limit(20),
    db.select().from(agentKnowledge).where(eq(agentKnowledge.active, true)).orderBy(desc(agentKnowledge.id)).limit(200),
  ]);
  return (
    <>
      <header className="a-head"><h1>{t.questions}</h1><p className="a-muted">{t.questionsIntro}</p>
        <p><Back href="/admin/whatsapp">{t.title}</Back></p></header>
      {q.sent && <p className="a-ok" role="status">{t.sentOk}</p>}
      {q.already && <p className="a-alert" role="alert">{t.alreadyAnswered}</p>}
      {q.unclear && <p className="a-alert" role="alert">{t.unclearAnswer}</p>}
      {q.failed && <p className="a-alert" role="alert">{t.sendFailed}</p>}
      {q.error && <p className="a-alert" role="alert">{d.site.invalid}</p>}
      <section className="a-panel">
        {waiting.length === 0 ? <p className="a-muted">{t.noQuestions}</p> : waiting.map(({ q: item, c }) => (
          <article key={item.id} className="a-card" style={{ marginBottom: 16 }}>
            <p><strong>#{item.id}</strong> · <Link href={`/admin/whatsapp/${c.id}`}>{c.name}</Link> <span className="a-muted" dir="ltr">{c.phone}</span>
              {item.propertyCode && <> · <span className="a-tag">{item.propertyCode}</span></>} · <span className="a-muted">{ago(item.createdAt, lang)}</span>
              {item.status === "failed" && <> · <span className="a-tag a-saved">{t.qStatus.failed}</span></>}</p>
            <p dir="auto"><strong>{item.question}</strong></p>
            {item.summary && <p className="a-muted" dir="auto">{item.summary}</p>}
            <form action={answerQuestion} className="a-form">
              <input type="hidden" name="id" value={item.id} />
              <label className="wide">{t.answer}<textarea name="answer" rows={3} maxLength={2000} required dir="auto" defaultValue={item.answer ?? ""} /></label>
              <fieldset className="wide"><legend>{t.keep}</legend>
                <label><input type="radio" name="scope" value="auto" defaultChecked /> {item.propertyCode ? t.keepProperty : t.keepAuto}</label>{" "}
                <label><input type="radio" name="scope" value="all" /> {t.keepAll}</label>{" "}
                <label><input type="radio" name="scope" value="none" /> {t.keepNone}</label>
              </fieldset>
              <div className="a-actions"><button className="a-btn primary" type="submit">{t.sendAnswer}</button>
                <button className="a-btn" type="submit" formAction={closeQuestion} formNoValidate>{t.close}</button></div>
            </form>
          </article>
        ))}
      </section>
      {done.length > 0 && (
        <section className="a-panel">
          <h2>{t.answered}</h2>
          <ul className="a-list">
            {done.map(({ q: item, c }) => (
              <li key={item.id}><span dir="auto"><strong>#{item.id}</strong> {c.name}: {item.question}</span>
                <span className="a-muted" dir="auto">→ {item.replyText ?? item.answer} · {t.qStatus[item.status]}{item.answeredAt ? ` · ${ago(item.answeredAt, lang)}` : ""}</span></li>
            ))}
          </ul>
        </section>
      )}
      <section className="a-panel">
        <h2>{t.knowledge}</h2>
        <p className="a-muted">{t.knowledgeIntro}</p>
        {kept.length === 0 ? <p className="a-muted">{t.noKnowledge}</p> : (
          <ul className="a-list">
            {kept.map((k) => (
              <li key={k.id}><span dir="auto"><span className="a-tag">{k.scope === "all" ? t.forAll : k.propertyCode}</span> <strong>{k.question}</strong></span>
                <span className="a-muted" dir="auto">{k.answer}</span>
                <form action={switchOffKnowledge}><input type="hidden" name="id" value={k.id} /><button className="a-btn" type="submit">{t.off}</button></form></li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
