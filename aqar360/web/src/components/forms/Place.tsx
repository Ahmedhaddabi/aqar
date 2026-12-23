"use client";

import { useState } from "react";

import type { Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";
import { GOVERNORATES, WILAYATS } from "@/lib/governorates";

import { Field } from "./fields";

/** Governorate, then its wilayats (closed until a governorate is chosen). */
export function Place({ lang, dict, errors }: { lang: Locale; dict: Dictionary; errors: Record<string, string> | undefined }) {
  const [gov, setGov] = useState("");
  const f = dict.form;
  return (
    <>
      <Field name="governorate" label={dict.site.search.governorate} errors={errors}>
        <select id="governorate" name="governorate" required defaultValue="" onChange={(e) => setGov(e.target.value)}>
          <option value="">{f.select}</option>
          {GOVERNORATES.map((g) => <option key={g.slug} value={g.slug}>{g[lang]}</option>)}
        </select>
      </Field>
      <Field name="wilayat" label={dict.site.mk.wilayat} errors={errors}>
        <select id="wilayat" name="wilayat" disabled={!gov} defaultValue="" key={gov}>
          <option value="">{f.select}</option>
          {(WILAYATS[gov] ?? []).map((w) => <option key={w.en} value={w.en}>{w[lang]}</option>)}
        </select>
      </Field>
    </>
  );
}

export const wilayatOf = (form: HTMLFormElement) => String(new FormData(form).get("wilayat") ?? "");
