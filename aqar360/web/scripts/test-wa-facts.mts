// Fact checks of the WhatsApp agent's replies (no database or AI): run with npx tsx scripts/test-wa-facts.mts
import { madeUpFact } from "../src/lib/wa-agent";
let failed = 0;
const check = (name: string, ok: boolean, extra = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${extra}`}`); if (!ok) failed++; };
const src = { tools: '{"code":"AQ-1003","type":"Room","priceOMR":175,"area":"الخوض"}', said: "", customer: "كم الإيجار وهل يشمل الكهرباء؟", rules: "" };
const a = madeUpFact("الإيجار 175 ريال بالشهر. الكهرباء ما تشمل في الإيجار، تحتسب لحالها.", src);
check("invented 'electricity not included' is caught", !!a?.startsWith("amenity"), String(a));
const b = madeUpFact("الإيجار 175 ريال بالشهر. الكهرباء مو مذكورة في الإعلان، سألت الفريق.", src);
check("'not in the listing, asked the team' is fine", b === null, String(b));
const c = madeUpFact("The asking price is fixed.", { ...src, customer: "can I get it for 100?" });
check("invented 'price is fixed' is caught", c === "price policy", String(c));
const d = madeUpFact("ما عندنا فلل في الموالح الحين", { ...src, customer: "villas in Al Mouj", placeNames: [["الموالح", "Al Mawaleh"], ["الموج", "Al Mouj"]] });
check("'nothing in Mawaleh' for an Al Mouj question is caught", !!d?.startsWith("nothing-in"), String(d));
const e = madeUpFact("ما عندنا فلل في الموج الحين", { ...src, customer: "villas in Al Mouj", placeNames: [["الموالح", "Al Mawaleh"], ["الموج", "Al Mouj"]] });
check("'nothing in Al Mouj' for an Al Mouj question is fine", e === null, String(e));
console.log(failed ? `\n${failed} check(s) failed` : "\nAll fact checks passed");
process.exit(failed ? 1 : 0);
