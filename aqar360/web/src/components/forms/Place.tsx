"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";

import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";
import type { FormConfig } from "@/lib/content";
import { listNames } from "@/lib/plan-locations";

import { Field, TextInput } from "./fields";

type Area = { id: string; name: string };
/** One way of writing for the search: without "al"/"ال", hamzas and marks. */
const plain = (t: string) => t.toLowerCase().normalize("NFKD").replace(/[\u064B-\u065F\u0670\u0300-\u036f]/g, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ـ/g, "")
  .replace(/(^|\s)(ال|al[ -]|as[ -]|ar[ -])/g, "$1").replace(/[^\p{L}\d]+/gu, " ").trim();
/** The areas these letters may mean: names that start with them first. "Other" stays at the end, for a place that is not in the list. */
export function findAreas(areas: Area[], typed: string): Area[] {
  const q = plain(typed), also = plain(listNames(typed)), other = areas.filter((a) => /^(أخرى|Other)$/.test(a.name)), named = areas.filter((a) => !other.includes(a));
  // ("Muscat" names all of them: the whole list opens, to say where in Muscat.)
  if (!q || /^(?:(?:في|in|all of) )?(?:محافظه )?(?:مسقط|muscat|عمان|oman)(?: governorate)?$/.test(q)) return [...named, ...other];
  const hit = (a: Area) => { const n = plain(a.name); return n.startsWith(q) || n.startsWith(also) ? 0 : n.includes(q) || n.includes(also) ? 1 : 2; };
  return [...named.filter((a) => hit(a) === 0), ...named.filter((a) => hit(a) === 1), ...other];
}

/** Where the property is: one field to search in, on the agreed list of areas (the same as in the search and the CRM). */
export function Place({ lang, dict, config, errors, name = "area" }: { lang: Locale; dict: Dictionary; config: FormConfig; errors: Record<string, string> | undefined; name?: "area" | "areas" }) {
  const t = dict.site.search, areas = config.areas;
  const [typed, setTyped] = useState("");
  const [id, setId] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const found = findAreas(areas, id ? "" : typed);
  const other = /^(أخرى|Other)$/.test(typed) && !!id;
  const pick = (a: Area) => { setId(a.id); setTyped(a.name); setOpen(false); };

  // A link can bring the area along (from the home page or a listing).
  useEffect(() => { const a = areas.find((x) => x.id === new URLSearchParams(window.location.search).get(name)); if (a) { setId(a.id); setTyped(a.name); } }, [areas, name]);
  useEffect(() => { input.current?.setCustomValidity(typed && !id ? t.pickArea : ""); }, [typed, id, t.pickArea]);
  useEffect(() => { if (open) list.current?.children[at]?.scrollIntoView({ block: "nearest" }); }, [at, open]);

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); setAt((n) => (open ? (n + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length : 0)); }
    else if (e.key === "Enter" && open && found[at]) { e.preventDefault(); pick(found[at]); }
    else if (e.key === "Escape") setOpen(false);
  }
  /** Left after typing a full name: that is the choice, without a tap on the list. */
  function onBlur() {
    setOpen(false);
    const same = id ? undefined : areas.find((a) => plain(a.name) === plain(typed) || (typed && plain(a.name) === plain(listNames(typed))));
    if (same) pick(same);
  }
  return (<>
    <Field name={name} label={t.area} errors={errors}>
      <div className="pick">
        <input ref={input} id={name} type="text" role="combobox" autoComplete="off" required maxLength={60} placeholder={t.findArea} value={typed} dir={typed ? "auto" : lang === "ar" ? "rtl" : "ltr"}
          aria-expanded={open} aria-controls={`${name}-list`} aria-autocomplete="list" aria-activedescendant={open && found[at] ? `${name}-${found[at].id}` : undefined}
          aria-invalid={!!errors?.[name]} aria-describedby={errors?.[name] ? `${name}-error` : undefined}
          onChange={(e) => { setTyped(e.target.value); setId(""); setAt(0); setOpen(true); }} onFocus={(e) => { setOpen(true); setAt(0); e.currentTarget.select(); }} onClick={() => setOpen(true)} onBlur={onBlur} onKeyDown={onKey} />
        <input type="hidden" name={name} value={id} />
        {open && <ul id={`${name}-list`} role="listbox" ref={list} aria-label={t.area}>
          {/* Pressing keeps the field focused, so the choice is made before it is left. */}
          {found.map((a, i) => <li key={a.id} id={`${name}-${a.id}`} role="option" aria-selected={a.id === id} className={i === at ? "at" : undefined} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(a)}>{a.name}</li>)}
        </ul>}
      </div>
    </Field>
    {other && <TextInput name="location_details" label={t.otherArea} errors={errors} required />}
  </>);
}
