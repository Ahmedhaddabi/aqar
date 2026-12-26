"use client";
// "Add a property by photos" (admin design, 2026-12-23): photos in, details out, staff check everything, then it is saved.
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { uploadDocument } from "@/app/admin/doc-actions";
import { uploadPhoto } from "@/app/admin/listing-actions";
import { intakePrices, readPhoto, saveIntake, writeIntakeText } from "@/app/admin/photo-actions";
import { FURNISHING, furnishingName } from "@/lib/furnishing";
import { INTAKE_KEYS, INTAKE_TYPES, type IntakeType, keysFor, mergePhotos, type PhotoRead, PRIVATE_SHOTS, type Shot, SHOTS, SURE } from "@/lib/photo-intake";

import { Ic } from "./icons";
import { shrink } from "./listing-ui";

type Lang = "ar" | "en";
type Photo = { id: number; url: string; file: File; state: "wait" | "reading" | "read" | "failed"; read: PhotoRead | null; areaId: number | null; sent?: boolean };
const MAX = 20;
const DOCS: Partial<Record<Shot, { category: string; title: string }>> = { croquis: { category: "croquis", title: "Croquis · كروكي" }, title_deed: { category: "title_deed", title: "Title deed · سند الملكية" } };

export function PhotoIntake({ lang, areas, ai, storage }: { lang: Lang; areas: { id: number; name: string }[]; ai: boolean; storage: boolean }) {
  const L = (ar: string, en: string) => (lang === "ar" ? ar : en);
  const router = useRouter();
  const [photos, setPhotos] = useState<Photo[]>([]), [error, setError] = useState(""), [drag, setDrag] = useState(false), [light, setLight] = useState<number | null>(null);
  const [typed, setTyped] = useState<Record<string, string>>({}); // what a person typed always wins over what was read
  const [kindPick, setKind] = useState<IntakeType | null>(null), [areaPick, setArea] = useState<string | null>(null), [purpose, setPurpose] = useState<"rent" | "sale">("rent"), [price, setPrice] = useState(""), [phone, setPhone] = useState("");
  const [ar, setAr] = useState(""), [en, setEn] = useState(""), [writing, setWriting] = useState(false), [offFeatures, setOff] = useState<string[]>([]);
  const [range, setRange] = useState<Awaited<ReturnType<typeof intakePrices>>>(null), [verified, setVerified] = useState(false), [show, setShow] = useState(false);
  const [saving, setSaving] = useState<string | null>(null), [bad, setBad] = useState("");
  const nextId = useRef(1), queue = useRef<Photo[]>([]), running = useRef(0), saved = useRef<{ id: number } | null>(null);
  const names: Record<IntakeType, string> = { Land: L("أرض", "Land"), Villa: L("فيلا", "Villa"), Apartment: L("شقة", "Apartment"), Shop: L("محل", "Shop"), Office: L("مكتب", "Office"), Building: L("بناية", "Building"), Warehouse: L("مخزن", "Warehouse") };
  const shot: Record<Shot, string> = { croquis: L("الكروكي", "Croquis"), title_deed: L("سند الملكية", "Title deed"), id_card: L("بطاقة", "ID card"), floor_plan: L("المخطط", "Floor plan"), sign: L("لوحة", "Sign"), exterior: L("الواجهة", "Exterior"),
    living: L("الصالة", "Living room"), kitchen: L("المطبخ", "Kitchen"), bedroom: L("غرفة نوم", "Bedroom"), bathroom: L("دورة المياه", "Bathroom"), land: L("الأرض", "Land"), other_room: L("غرفة", "Room"), other: L("صورة", "Photo") };
  const problem = (e: string) => (e === "off" ? L("الذكاء الاصطناعي غير مربوط. يمكنك كتابة التفاصيل بنفسك.", "AI is not connected. You can type the details yourself.")
    : e === "limit" ? L("وصلت حد القراءة لهذه الساعة. أكمل الباقي بنفسك أو أعد المحاولة لاحقا.", "This hour's reading limit is reached. Fill in the rest yourself or try again later.") : L("تعذّرت قراءة صورة. يمكنك إعادة قراءتها أو كتابة التفاصيل.", "A photo could not be read. Read it again or type the details."));

  const { found, type, features } = useMemo(() => mergePhotos(photos), [photos]);
  const kind: IntakeType = kindPick ?? type?.value ?? "Apartment";
  const keys = keysFor(kind).filter((k) => k !== "area");
  const readArea = photos.find((p) => p.id === found.area?.photo)?.areaId ?? null;
  const area = areaPick ?? (readArea ? String(readArea) : "");
  const value = (k: string) => typed[k] ?? found[k]?.value ?? "";
  const busy = photos.some((p) => p.state === "wait" || p.state === "reading");
  const readKeys = keysFor(kind).filter((k) => found[k]);
  const chosen = features.filter((f) => !offFeatures.includes(f.en));
  const beds = Number(value("bedrooms")) || null;

  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => intakePrices(kind, purpose, Number(area) || null, beds).then((r) => live && setRange(r)).catch(() => live && setRange(null)), 400);
    return () => { live = false; clearTimeout(timer); };
  }, [kind, purpose, area, beds]);

  const update = (id: number, change: Partial<Photo>) => setPhotos((list) => list.map((p) => (p.id === id ? { ...p, ...change } : p)));
  // Three photos at a time: quick, without a rush of requests.
  const work = async () => {
    if (running.current >= 3) return;
    const p = queue.current.shift();
    if (!p) return;
    running.current++;
    update(p.id, { state: "reading" });
    try {
      const form = new FormData();
      form.set("photo", p.file);
      const r = await readPhoto(form);
      if (r.ok) update(p.id, { state: "read", read: r.read, areaId: r.areaId });
      else { update(p.id, { state: "failed" }); setError(r.error); if (r.error !== "failed") { queue.current.forEach((x) => update(x.id, { state: "failed" })); queue.current = []; } }
    } catch { update(p.id, { state: "failed" }); setError("failed"); }
    running.current--;
    void work();
  };
  const start = (list: Photo[]) => { queue.current.push(...list); for (let i = 0; i < 3; i++) void work(); };
  const add = async (files: FileList | null) => {
    const list = [...(files ?? [])].filter((f) => /^image\//.test(f.type)).slice(0, MAX - photos.length);
    const fresh: Photo[] = [];
    for (const f of list) {
      try { const file = await shrink(f); fresh.push({ id: nextId.current++, url: URL.createObjectURL(file), file, state: ai ? "wait" : "failed", read: null, areaId: null }); }
      catch { setError("failed"); }
    }
    setPhotos((now) => [...now, ...fresh]);
    if (ai) start(fresh); else setError("off");
  };
  const again = (p: Photo) => { setError(""); update(p.id, { state: "wait" }); start([p]); };
  const remove = (p: Photo) => { queue.current = queue.current.filter((x) => x.id !== p.id); URL.revokeObjectURL(p.url); setPhotos((now) => now.filter((x) => x.id !== p.id)); };
  const from = (id: number) => { setLight(id); document.getElementById(`shot-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); setTimeout(() => setLight(null), 1800); };

  const all = () => Object.fromEntries(keysFor(kind).map((k) => [k, value(k)]).filter(([, v]) => v));
  const write = async () => {
    setWriting(true); setBad("");
    const r = await writeIntakeText({ kind, purpose, areaId: Number(area) || null, fields: all(), features: chosen.map((f) => f.en) }).catch(() => ({ ok: false as const, error: "failed" as const }));
    if (r.ok) { setAr(r.ar); setEn(r.en); } else setBad(r.error === "failed" ? L("تعذّرت الكتابة. أعد المحاولة.", "The text could not be written. Try again.") : problem(r.error));
    setWriting(false);
  };
  const save = async (publish: boolean) => {
    if (saving) return;
    setBad(""); setSaving(L("يُحفظ العقار", "Saving the property"));
    let failed = 0;
    try {
      if (!saved.current) {
        const r = await saveIntake({ kind, purpose, price: Number(price) > 0 ? Number(price) : null, areaId: Number(area) || null, fields: all(), read: readKeys, photos: photos.length, ownerPhone: phone,
          descriptionAr: ar, descriptionEn: en, public: publish && show && verified, verified: verified });
        if (!r.ok) { setBad(r.field ? `${L("راجع هذا الحقل", "Check this field")}: ${INTAKE_KEYS[r.field]?.[lang] ?? r.field}` : L("تعذّر الحفظ. أعد المحاولة.", "It could not be saved. Try again.")); setSaving(null); return; }
        saved.current = { id: r.id };
      }
      const id = saved.current.id;
      const send = photos.filter((p) => p.read?.shot !== "id_card" && !p.sent);
      for (const [i, p] of send.entries()) {
        setSaving(`${L("تُرفع الصور", "Uploading photos")} ${i + 1} / ${send.length}`);
        const doc = p.read ? DOCS[p.read.shot] : undefined;
        const form = new FormData();
        for (const [k, v] of Object.entries(doc ? { ownerType: "property", ownerId: String(id), ...doc } : { ownerType: "property", ownerId: String(id) })) form.set(k, v);
        form.set(doc ? "file" : "photo", p.file);
        const ok = await (doc ? uploadDocument(form) : uploadPhoto(form)).then((r) => r.ok).catch(() => false);
        if (ok) update(p.id, { sent: true }); else failed++;
      }
      if (failed) { setBad(`${L("حُفظ العقار، ولم تُرفع بعض الصور", "The property is saved, but some photos were not uploaded")}: ${failed}. ${L("اضغط مرة أخرى لإعادة رفعها.", "Press again to retry them.")}`); setSaving(null); return; }
      router.push(`/admin/properties/${id}?saved=1`);
    } catch { setBad(L("انقطع الاتصال. اضغط مرة أخرى.", "The connection dropped. Press again.")); setSaving(null); }
  };
  // Photos nobody could classify might be an ID card or a deed: they are never put on the website unseen.
  const unread = photos.filter((p) => !p.read).length;
  const step = !photos.length ? 0 : busy ? 1 : 2;
  const field = (k: string, label: string, control: ReactNode) => {
    const f = found[k], edited = typed[k] !== undefined && typed[k] !== f?.value, low = !!f && !edited && f.confidence < SURE;
    return (
      <label key={k} className={`a-field${low ? " check" : ""}${!f && !typed[k] ? " miss" : ""}`}><span>{label}{INTAKE_KEYS[k]?.inside && <Ic name="lock" size={12} />}</span>{control}
        <small>{edited ? L("كتبته أنت", "Typed by you") : f ? <><span className={`a-conf ${low ? "mid" : "hi"}`}>{f.confidence}%</span> {f.differs ? `${L("صورتان مختلفتان، تحقق", "Two photos differ, check it")} · ` : low ? `${L("تحقق منه", "Please check")} · ` : ""}
          <button type="button" className="a-link" onClick={(e) => { e.preventDefault(); from(f.photo); }}>{L("من", "From")}: {shot[photos.find((p) => p.id === f.photo)?.read?.shot ?? "other"]}</button></> : photos.length ? L("لم يُعثر عليه في الصور", "Not found in the photos") : ""}</small></label>);
  };
  return (
    <>
      <ol className="a-steps">{[L("الصور", "Photos"), L("القراءة", "Reading"), L("المراجعة", "Review"), L("الحفظ", "Save")].map((x, i) => <li key={x} className={saving ? (i < 3 ? "done" : "on") : i < step ? "done" : i === step ? "on" : undefined}><b>{(saving ? i < 3 : i < step) ? "✓" : i + 1}</b><span>{x}</span></li>)}</ol>
      <div className="a-duo wide">
        <div className="a-stack">
          <section className="a-panel"><h2>{L("نوع العقار", "Property type")}{type && !kindPick && <span className={`a-conf ${type.confidence >= SURE ? "hi" : "mid"}`}> {type.confidence}%</span>}</h2>
            <div className="a-tabs a-segs" role="group">{INTAKE_TYPES.map((k) => <label key={k} data-on={k === kind || undefined}><input type="radio" name="kind" checked={k === kind} onChange={() => setKind(k)} />{names[k]}</label>)}</div>
            <p className="a-muted">{type ? (kindPick && kindPick !== type.value ? L(`الصور تقول: ${names[type.value]}. النوع الذي اخترته هو المستخدم.`, `The photos say: ${names[type.value]}. Your choice is used.`) : L("قُرئ من الصور. غيّره إن كان خطأ.", "Read from the photos. Change it if it is wrong.")) : L("اختر النوع لتظهر الحقول الخاصة به.", "Choose the type to see its own fields.")}</p></section>
          <section className="a-panel"><h2>{L("التفاصيل", "Details")} {photos.length > 0 && <small className="a-muted">{L(`${readKeys.length} من ${keysFor(kind).length} قُرئت`, `${readKeys.length} of ${keysFor(kind).length} read`)}</small>}</h2>
            <div className="a-grid-fields">
              {field("area", INTAKE_KEYS.area[lang], <select value={area} onChange={(e) => { setArea(e.target.value); setTyped((x) => ({ ...x, area: areas.find((a) => String(a.id) === e.target.value)?.name ?? "" })); }}><option value="">–</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>)}
              {keys.map((k) => field(k, INTAKE_KEYS[k][lang], k === "furnished"
                ? <select value={value(k)} onChange={(e) => setTyped((x) => ({ ...x, [k]: e.target.value }))}><option value="">–</option>{FURNISHING.map((v) => <option key={v} value={v}>{furnishingName(v, lang, true)}</option>)}</select>
                : <input value={value(k)} maxLength={160} inputMode={INTAKE_KEYS[k].num ? "decimal" : undefined} dir={INTAKE_KEYS[k].num ? "ltr" : "auto"} onChange={(e) => setTyped((x) => ({ ...x, [k]: e.target.value }))} />))}
              <label className="a-field"><span>{L("رقم المالك", "Owner's phone")} <Ic name="lock" size={12} /></span><input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" dir="ltr" maxLength={30} /></label>
            </div>
            {found.area && !readArea && !areaPick && <p className="a-alert">{L(`كُتب في الصور «${found.area.value}» وليست ضمن مناطقنا. اختر المنطقة بنفسك.`, `The photos say “${found.area.value}”, which is not one of our areas. Choose the area yourself.`)}</p>}
            <p className="a-privacy"><Ic name="shield" size={16} /> {L("الحقول ذات القفل للسجل الداخلي فقط: اسم المالك وبطاقته وأرقام السند والقطعة لا تظهر في الموقع ولا يعرفها الوكيل.", "Fields with a lock are for our own records only: the owner's name and ID, the deed and plot numbers never appear on the website and the agent does not know them.")}</p></section>
          <section className="a-panel a-form"><h2>{L("نص الموقع", "Website text")}</h2>
            {features.length > 0 && <fieldset className="a-field"><legend>{L("مزايا ظاهرة في الصور (أزل ما ليس صحيحا)", "Seen in the photos (remove what is not right)")}</legend>
              <div className="a-chips">{features.map((f) => { const on = !offFeatures.includes(f.en); return <button type="button" key={f.en} className="a-chip-btn" aria-pressed={on} onClick={() => setOff((x) => (on ? [...x, f.en] : x.filter((y) => y !== f.en)))}>{on && "✓ "}{f[lang]}</button>; })}</div></fieldset>}
            <label className="a-field"><span>العربية</span><textarea value={ar} onChange={(e) => setAr(e.target.value)} rows={6} dir="rtl" maxLength={5000} /></label>
            <label className="a-field"><span>English</span><textarea value={en} onChange={(e) => setEn(e.target.value)} rows={6} dir="ltr" maxLength={5000} /></label>
            <div className="a-quick"><button type="button" className="a-btn" disabled={!ai || writing || busy} onClick={write}><Ic name="spark" size={16} />{writing ? L("يكتب…", "Writing…") : ar || en ? L("إعادة الكتابة", "Rewrite") : L("اكتب النص من التفاصيل", "Write it from the details")}</button></div>
            <p className="a-muted">{L("يُكتب من التفاصيل أعلاه فقط. راجعه قبل الحفظ.", "Written only from the details above. Read it before you save.")}</p></section>
        </div>
        <div className="a-stack">
          <section className="a-panel"><h2>{L("الصور", "Photos")} {photos.length > 0 && <small className="a-muted">{photos.length} / {MAX}</small>}</h2>
            <div className={`a-capture${drag ? " drag" : ""}`} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); void add(e.dataTransfer.files); }}>
              <span className="a-ico"><Ic name="camera" size={20} /></span><b>{L("التقط صورة أو ارفع صورا", "Take a photo or upload")}</b><span className="a-muted">{L("الكروكي، سند الملكية، الواجهة، الغرف، المخطط. حتى 20 صورة.", "Croquis, title deed, exterior, rooms, floor plan. Up to 20 photos.")}</span>
              <div className="a-quick"><label className="a-btn small primary"><Ic name="camera" size={14} />{L("الكاميرا", "Camera")}<input type="file" accept="image/*" capture="environment" hidden disabled={photos.length >= MAX} onChange={(e) => { void add(e.target.files); e.target.value = ""; }} /></label>
                <label className="a-btn small"><Ic name="upload" size={14} />{L("رفع", "Upload")}<input id="intake-files" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden disabled={photos.length >= MAX} onChange={(e) => { const f = e.target.files; void add(f).then(() => { const i = document.getElementById("intake-files") as HTMLInputElement | null; if (i) i.value = ""; }); }} /></label></div></div>
            {error && <p className="a-alert" role="alert">{problem(error)}</p>}
            {!storage && <p className="a-alert">{L("تخزين الصور غير مفعّل، فلن تُحفظ الصور مع العقار.", "Photo storage is not set up, so photos will not be saved with the property.")}</p>}
            <div className="a-shots">{photos.map((p) => (
              <figure key={p.id} id={`shot-${p.id}`} className={light === p.id ? "hl" : undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" />
                <figcaption>{p.state === "wait" ? L("بالانتظار", "Queued") : p.state === "reading" ? L("تُقرأ…", "Reading…") : <>
                  {p.read && PRIVATE_SHOTS.includes(p.read.shot) && <Ic name="lock" size={11} />}
                  <select aria-label={L("ما هذه الصورة؟", "What is this photo?")} value={p.read?.shot ?? ""} disabled={!!saving} onChange={(e) => update(p.id, { state: "read", read: { ...(p.read ?? { propertyType: null, typeConfidence: 0, fields: [], features: [] }), shot: e.target.value as Shot } })}>
                    {!p.read && <option value="">{L("لم تُقرأ: ما هي؟", "Not read: what is it?")}</option>}{SHOTS.map((k) => <option key={k} value={k}>{shot[k]}</option>)}</select></>}</figcaption>
                <button type="button" aria-label={L("إزالة الصورة", "Remove photo")} disabled={!!saving} onClick={() => remove(p)}><Ic name="x" size={14} /></button>
                {p.state === "failed" && ai && <button type="button" className="again" aria-label={L("إعادة القراءة", "Read again")} onClick={() => again(p)}><Ic name="refresh" size={14} /></button>}
              </figure>))}</div>
            {photos.some((p) => p.read && PRIVATE_SHOTS.includes(p.read.shot)) && <p className="a-muted">{L("الكروكي والسند يُحفظان في مستندات العقار الداخلية، وصورة البطاقة لا تُحفظ إطلاقا.", "The croquis and the deed go to the property's private documents, and an ID card photo is not kept at all.")}</p>}</section>
          <section className="a-panel"><h2>{L("السعر", "Price")}</h2>
            <div className="a-tabs a-segs" role="group">{([["rent", L("إيجار", "Rent")], ["sale", L("بيع", "Sale")]] as const).map(([k, x]) => <label key={k} data-on={k === purpose || undefined}><input type="radio" name="purpose" checked={k === purpose} onChange={() => setPurpose(k)} />{x}</label>)}</div>
            <label className="a-field"><span>{purpose === "rent" ? L("الإيجار الشهري (ر.ع)", "Monthly rent (OMR)") : L("سعر البيع (ر.ع)", "Sale price (OMR)")}</span><input value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" dir="ltr" /></label>
            <div className="a-range">{range ? <><b>{L("أسعار معروضة مشابهة", "Similar asking prices")}</b><span>{L(`من ${range.low.toLocaleString("en")} إلى ${range.high.toLocaleString("en")} ر.ع، والوسط ${range.mid.toLocaleString("en")}`, `${range.low.toLocaleString("en")} to ${range.high.toLocaleString("en")} OMR, middle ${range.mid.toLocaleString("en")}`)}</span><small className="a-muted">{L(`من ${range.n} عرضا بنفس النوع والمنطقة آخر 90 يوما. ليس تقييما.`, `From ${range.n} listings of the same kind and area in the last 90 days. Not a valuation.`)}</small></>
              : <span className="a-muted">{area ? L("لا توجد عروض مشابهة كافية لإظهار نطاق السوق.", "Not enough similar listings to show a market range.") : L("اختر المنطقة لترى أسعار العروض المشابهة.", "Choose the area to see similar asking prices.")}</span>}</div></section>
          <section className="a-panel a-form"><h2>{L("عند الحفظ", "When you save")}</h2>
            <label className="a-toggle"><input type="checkbox" checked={verified} onChange={(e) => { setVerified(e.target.checked); if (!e.target.checked) setShow(false); }} /><span><strong>{L("تم التحقق من المالك والمستندات", "Owner and documents checked")}</strong></span></label>
            <label className="a-toggle"><input type="checkbox" checked={show} disabled={!verified || unread > 0} onChange={(e) => setShow(e.target.checked)} /><span><strong>{L("عرض على الموقع", "Show on website")}</strong><small>{unread > 0 ? L("اختر أولا ما هي كل صورة لم تُقرأ، حتى لا يُنشر سند أو بطاقة بالخطأ.", "First say what each unread photo is, so a deed or an ID is never published by mistake.") : L("يحتاج التحقق أولا.", "Needs the check above first.")}</small></span></label>
            <p className="a-muted"><Ic name="match" size={14} /> {L("يُقارن العقار تلقائيا بالطلبات المفتوحة، ولا يُرسل لأي عميل بدون موافقتك.", "The property is compared with open requests automatically. Nothing is sent to a customer without your approval.")}</p>
            {bad && <p className="a-alert" role="alert">{bad}</p>}
            <button type="button" className="a-btn primary" disabled={!!saving || busy || unread > 0} onClick={() => save(show)}>{saving ?? (busy ? L("تُقرأ الصور…", "Reading photos…") : unread ? L("حدد الصور غير المقروءة أولا", "Label the unread photos first") : show ? L("اعتماد ونشر", "Approve & publish") : L("حفظ العقار", "Save the property"))}</button></section>
        </div>
      </div>
    </>
  );
}
