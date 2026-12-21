// Fact checks of the WhatsApp agent's replies (no database or AI): run with npx tsx scripts/test-wa-facts.mts
import { madeUpFact, toolCallInText } from "../src/lib/wa-agent";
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
const L = [{ code: "AQ-1005", area: "بوشر (البيضاء)", areaNames: ["بوشر (البيضاء)", "Bawshar (Al Bayda)"], priceOMR: 1500, bedrooms: 4, bathrooms: 6, sizeSqm: 550, about: "Villa for rent" },
  { code: "AQ-1006", area: "Madinat Al Sultan Qaboos", areaNames: ["Madinat Al Sultan Qaboos"], priceOMR: 220000, bedrooms: 5, bathrooms: 6, sizeSqm: 300, about: "Price: OMR 220,000 (strictly non-negotiable)." }];
const f = madeUpFact("The villa in Bawshar (Al Bayda) is OMR 1,500 per month, and the price is non-negotiable.", { tools: "1500 220000 1000", said: "", customer: "Bawshar villa for 1000?", rules: "", listings: L });
check("one listing's 'non-negotiable' moved to another is caught", f === "price policy", String(f));
const g = madeUpFact("The villa in Madinat Al Sultan Qaboos is OMR 220,000 and the price is non-negotiable.", { tools: "1500 220000", said: "", customer: "MSQ villa cheaper?", rules: "", listings: L });
check("'non-negotiable' for the listing that says so is fine", g === null, String(g));
const tc = toolCallInText('لابfunction<｜tool▁sep｜>viewing_times\njson\n{"code":"AQ-1005"}', 2);
check("DeepSeek tool markup in the text becomes a real call", tc?.function.name === "viewing_times" && tc.function.arguments.includes("AQ-1005"), JSON.stringify(tc));
const h = madeUpFact("ما شي فيلات للبيع بميزانية 150,000 ر.ع. الحين.", { tools: "220000", said: "", customer: "ابي فيلا للبيع ميزانيتي 150 الف", rules: "" });
check("the customer's own budget (150 الف) may be repeated", h === null, String(h));
console.log(failed ? `\n${failed} check(s) failed` : "\nAll fact checks passed");
process.exit(failed ? 1 : 0);
