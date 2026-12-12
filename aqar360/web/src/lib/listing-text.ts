// Splits a listing's description (as the team writes it: short paragraphs and "•" lists) into the parts of the
// final property page: the feature lists, the contract terms, the viewing note and the rest.

export type ListingText = {
  intro: string[];
  offers: { heading: string | null; items: string[] }[];
  contract: string[];
  viewing: string | null;
  location: string | null;
  more: string[];
};

const BULLET = /^\s*[•\-*·▪●]\s*/;
const CONTRACT = /^(contract|payment|terms|العقد|الدفع|طريقة الدفع|شروط)\b|cheque|شيك/i;
const VIEWING = /^(viewings?|المعاينة)\b|viewings? by|بموعد مسبق/i;
const LOCATION = /^(location|الموقع)\s*[:：]/i;

export function splitListingText(text: string): ListingText {
  const out: ListingText = { intro: [], offers: [], contract: [], viewing: null, location: null, more: [] };
  const paras = text.replace(/\r/g, "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  paras.forEach((para, n) => {
    const lines = para.split("\n").map((l) => l.trim()).filter(Boolean);
    const bullets = lines.filter((l) => BULLET.test(l));
    if (bullets.length) {
      const head = lines[0] && !BULLET.test(lines[0]) ? lines[0].replace(/[:：]\s*$/, "") : null;
      out.offers.push({ heading: head, items: bullets.map((l) => l.replace(BULLET, "")) });
      return;
    }
    // A heading paragraph ("The villa:") followed by a list joins that list.
    if (lines.length === 1 && /[:：]$/.test(lines[0]) && paras[n + 1] && BULLET.test(paras[n + 1].split("\n")[0])) {
      paras[n + 1] = `${lines[0]}\n${paras[n + 1]}`;
      return;
    }
    if (CONTRACT.test(para)) { out.contract.push(...lines.map((l) => l.replace(/^(contract|payment|العقد|الدفع)\s*[:：]\s*/i, "")).map((l) => l.charAt(0).toUpperCase() + l.slice(1))); return; }
    if (VIEWING.test(para) && para.length < 160) { out.viewing = para; return; }
    if (LOCATION.test(para)) { out.location = para.replace(LOCATION, "").trim(); return; }
    (n === 0 ? out.intro : out.more).push(para);
  });
  return out;
}
