import { type Dictionary, optionLabel } from "@/i18n/dictionaries";
import type { Locale } from "@/lib/config";
import { GOVERNORATES } from "@/lib/governorates";

import { Icon } from "../Icon";

export type SearchValues = { purpose?: string; property_type?: string; gov?: string };

/** The three-choice search (buy or rent, type, governorate). A plain GET form to the results page, so it works without JavaScript. */
export function SearchBox({ lang, dict, types, values = {}, compact }: {
  lang: Locale; dict: Dictionary; types: string[]; values?: SearchValues; compact?: boolean;
}) {
  const t = dict.site.search;
  const purpose = values.purpose === "Rent" ? "Rent" : "Buy";
  return (
    <form className={compact ? "sbox compact" : "sbox"} action={`/${lang}/find-me-a-property`} method="get" aria-label={t.title}>
      {!compact && <h2>{t.title}</h2>}
      <div className="sbrow">
        <div className="seg" role="radiogroup" aria-label={t.purpose}>
          {(["Buy", "Rent"] as const).map((v) => (
            <label key={v}><input type="radio" name="purpose" value={v} defaultChecked={v === purpose} />
              <span>{v === "Buy" ? t.buy : t.rent}</span></label>
          ))}
        </div>
        <label className="sf"><span className="sr-only">{t.type}</span>
          <select name="property_type" defaultValue={values.property_type ?? ""} aria-label={t.type}>
            <option value="">{t.anyType}</option>
            {types.filter((v) => v !== "Project").map((v) => <option key={v} value={v}>{optionLabel(dict, v)}</option>)}
          </select>
        </label>
        <label className="sf"><span className="sr-only">{t.governorate}</span>
          <select name="gov" defaultValue={values.gov ?? ""} aria-label={t.governorate}>
            <option value="">{t.anyGovernorate}</option>
            {GOVERNORATES.map((g) => <option key={g.slug} value={g.slug}>{g[lang]}</option>)}
          </select>
        </label>
        <button className="btn primary sbtn" type="submit"><Icon name="search" size={18} /><span>{t.go}</span></button>
      </div>
    </form>
  );
}
