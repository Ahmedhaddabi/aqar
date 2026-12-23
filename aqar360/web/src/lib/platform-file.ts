// Reads the totals out of a platform's own export (CSV from Meta, Snapchat, Google…), in the browser. Staff check the numbers before saving.
export type PlatformNumbers = { reach?: number; views?: number; clicks?: number; messages?: number };

/** Header words per number, best match first. "Views" is what the owner is told, so impressions count when there is no views column. */
const WORDS: Record<keyof PlatformNumbers, RegExp[]> = {
  reach: [/^reach$/, /^accounts? reached/, /^unique (users|reach|impressions)/, /الوصول/],
  views: [/^(video |paid )?views$/, /^impressions$/, /^impr\.?$/, /^paid impressions$/, /^(ad|listing|page) views$/, /المشاهدات|مرات الظهور/],
  clicks: [/^link clicks$/, /^clicks( \(all\))?$/, /^swipe[- ]?ups?$/, /النقرات/],
  messages: [/^messaging conversations started$/, /^(results|leads|conversions|enquiries|inquiries|messages|chats|contacts|calls)$/, /الرسائل|الاستفسارات|النتائج/],
};
function cells(line: string, sep: string) {
  const out: string[] = []; let cur = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { if (quoted && line[i + 1] === '"') { cur += c; i++; } else quoted = !quoted; }
    else if (c === sep && !quoted) { out.push(cur); cur = ""; } else cur += c;
  }
  return [...out, cur].map((x) => x.trim());
}
const amount = (v: string | undefined) => { const n = Number((v ?? "").replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c))).replace(/[,٬\s]/g, "")); return v?.trim() && Number.isFinite(n) && n >= 0 ? n : null; };

export function readPlatformFile(text: string): PlatformNumbers {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  // The header is the first line that names at least one number we know (some exports start with a title and dates).
  for (let h = 0; h < Math.min(lines.length, 15); h++) {
    const sep = [",", "\t", ";"].map((s) => [s, lines[h].split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
    const head = cells(lines[h], sep).map((x) => x.toLowerCase());
    const col: Partial<Record<keyof PlatformNumbers, number>> = {};
    for (const key of Object.keys(WORDS) as (keyof PlatformNumbers)[]) for (const re of WORDS[key]) { const i = head.findIndex((x) => re.test(x)); if (i >= 0) { col[key] = i; break; } }
    if (!Object.keys(col).length) continue;
    const body = lines.slice(h + 1).map((l) => cells(l, sep));
    // A total line is used as it is; adding it to the rows would count everything twice.
    const total = body.find((r) => /^(total|totals|grand total|الإجمالي|المجموع)\b/i.test(r.find((x) => x) ?? ""));
    const out: PlatformNumbers = {};
    for (const [key, i] of Object.entries(col) as [keyof PlatformNumbers, number][]) {
      const got = (total ? [total] : body).map((r) => amount(r[i])).filter((n): n is number => n != null);
      if (got.length) out[key] = Math.round(got.reduce((a, b) => a + b, 0));
    }
    // People reached on several days or ads are partly the same people: only a total line says how many.
    if (!total && body.length > 1) delete out.reach;
    return out;
  }
  return {};
}
