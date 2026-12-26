// Server-rendered building blocks shared by the project and property editors.
import type { ReactNode } from "react";

import { labelPhoto, makeCover, movePhoto, removePhoto } from "@/app/admin/listing-actions";
import type { images } from "@/db/schema";

import type { AdminDict } from "./i18n";
import { PhotoUploader } from "./listing-ui";

type T = AdminDict["listings"];

/** A listing's area: every area we have, or a new one typed right here. */
export function AreaField({ label, areas, value, lang }: { label: string; areas: { id: number; name: string }[]; value: number | null | undefined; lang: "ar" | "en" }) {
  const L = (ar: string, en: string) => (lang === "ar" ? ar : en);
  return (
    <>
      <Field label={label}>
        <select name="areaId" defaultValue={value ?? ""}><option value="">—</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
      </Field>
      <details className="a-more wide"><summary>{L("المنطقة غير موجودة في القائمة؟ اكتبها هنا", "Area not in the list? Type it here")}</summary>
        <div className="a-grid-fields">
          <Field label={L("المنطقة (عربي)", "Area (Arabic)")}><input name="newAreaAr" maxLength={80} dir="rtl" /></Field>
          <Field label={L("المنطقة (إنجليزي)", "Area (English)")}><input name="newAreaEn" maxLength={80} dir="ltr" /></Field>
        </div>
      </details>
    </>
  );
}

export function Field({ label, help, children, wide }: { label: string; help?: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`a-field${wide ? " wide" : ""}`}>
      <span>{label}</span>
      {children}
      {help && <small>{help}</small>}
    </label>
  );
}

export function Toggle({ name, label, help, checked }: { name: string; label: string; help?: string; checked: boolean }) {
  return (
    <label className="a-toggle">
      <input type="checkbox" name={name} defaultChecked={checked} />
      <span><strong>{label}</strong>{help && <small>{help}</small>}</span>
    </label>
  );
}

export function Section({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <section className="a-panel" id={id}>
      <h2>{title}</h2>
      <div className="a-grid-fields">{children}</div>
    </section>
  );
}

export function Photos({ ownerType, ownerId, photos, cover, t, photoError }: {
  ownerType: "project" | "property"; ownerId: number; photos: (typeof images.$inferSelect)[]; cover: string | null; t: T;
  photoError?: string;
}) {
  return (
    <section className="a-panel" id="photos">
      <h2>{t.sections.photos}</h2>
      {photoError && <p className="a-alert">{photoError === "storage" ? t.storageMissing : t.photoError}</p>}
      <PhotoUploader ownerType={ownerType} ownerId={ownerId} t={t} />
      <ul className="a-photos">
        {[...photos].sort((a, b) => Number(b.url === cover) - Number(a.url === cover)).map((p, i) => (
          <li key={p.id} className={p.url === cover ? "cover" : ""}>
            <img src={p.url} alt="" loading="lazy" />
            <form action={labelPhoto} className="a-photo-label">
              <input type="hidden" name="id" value={p.id} />
              <input name="captionAr" maxLength={80} defaultValue={p.captionAr ?? ""} placeholder={t.photoLabel} aria-label={t.photoLabel} dir="rtl" />
              <input name="captionEn" maxLength={80} defaultValue={p.captionEn ?? ""} placeholder={t.photoLabelEn} aria-label={t.photoLabelEn} dir="ltr" />
              <button className="a-btn small">{t.save}</button>
            </form>
            <div className="a-inline">
              {([["-1", t.earlier, i > 0], ["1", t.later, i < photos.length - 1]] as const).map(([step, label, can]) => can && (
                <form key={step} action={movePhoto}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="step" value={step} /><button className="a-btn small">{label}</button></form>))}
              {p.url !== cover && (
                <form action={makeCover}><input type="hidden" name="id" value={p.id} /><button className="a-btn small">{t.makeCover}</button></form>
              )}
              <form action={removePhoto}><input type="hidden" name="id" value={p.id} /><button className="a-btn small danger">{t.remove}</button></form>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
