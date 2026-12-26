// Replies whose every fact has a source. The agent still thinks, looks things up and writes the message in its own words, but
// it hands the message over line by line, each line with the ids of the source lines it rests on (a listing's price, a line of
// its text, a company rule, a free time). Code then does what a model can't be trusted with:
// - prices, links, times and phone numbers are written as {id} and filled in from the database;
// - a number that is in none of the line's own sources never goes out;
// - "it isn't mentioned" always reaches the team, and "booked / registered / asked" needs the tool that really did it;
// - each line is read next to its own sources only (a far easier question than "is this reply right?").
// A line that fails is written again by the agent, knowing why; one that keeps failing is left out and the team is asked.
// Off unless the setting waAgentSourced is true (or the lab asks for it).
import type { ChatMessage, ChatRequest, ChatResponse } from "./wa-agent";
import { MANNER_RULES, unbackedService } from "./wa-agent-truth";

export type Source = { id: string; text: string; /** what {id} becomes in the message */ value?: string; /** the listing it belongs to */ code?: string; /** what a tool wants instead of the id (a time in ISO) */ arg?: string; /** known to us, not shown to the writer */ quiet?: boolean };
export type Line = { t: string; s: string[]; k: "fact" | "talk" | "unknown" | "done" | "team"; topic?: string; calc?: string };
export type Listing = Record<string, unknown> & { code: string };
export type SourcedDeps = {
  ask: (body: ChatRequest) => Promise<ChatResponse>;
  model: string;
  tools: ChatRequest["tools"];
  run: (name: string, input: Record<string, unknown>) => Promise<unknown>;
  /** A tool call the model wrote as text. */
  callInText: (text: string) => { id: string; type: "function"; function: { name: string; arguments: string } } | null;
  /** true: the writer thinks silently before it writes (slower; off for customers: the sources and the reader do that work). */
  think?: boolean;
  /** A line without what can simply go (an Arabic greeting on top of an English reply); an empty text: the whole line goes. */
  trim?: (text: string) => string;
  /** Faults only the caller can see (photos asked for and not sent, rent mixed with sale…), told to the writer. */
  extra: (text: string, lines: Line[]) => string[];
};
export type SourcedInput = {
  lang: "ar" | "en";
  /** Our rules, one source per line. */
  rules: string;
  /** What management taught the agent by WhatsApp, one rule each: checked before the reply goes out. */
  taught?: string[];
  /** How to treat this chat and the listings (our guidance, website answers, packages), one source per line. */
  guide: string;
  listings: Listing[];
  /** Every listing we have is in `listings`. */
  complete: boolean;
  /** Each listing's own text, one line per source. */
  texts: Record<string, string>;
  nearby: string;
  /** The second time this reply is written. */
  again?: boolean;
  /** The customer's viewings in our calendar. */
  viewings: { code: string; say: string }[];
  /** Looked up already because their message plainly asks for it (the free times of the one they want to see). */
  ready?: { name: string; asked: Record<string, unknown>; out: unknown }[];
  /** What a colleague wrote or confirmed in this chat. */
  team: string[];
  turns: { role: "user" | "assistant"; content: string }[];
  latest: string;
};
export type SourcedReply = { text: string; lines: Line[]; guard: string[] };

const LATIN_DIGITS = (t: string) => t.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/٫/g, ".").replace(/(\d)[,٬](?=\d{3})/g, "$1");
export const numbersIn = (t: string) => (LATIN_DIGITS(t).match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
const ONES = ["واحد", "اثنين|اثنان|ثاني|two|second", "ثلاث[ةه]?|ثالث|three|third", "[أا]ربع[ةه]?|رابع|four(?:th)?", "خمس[ةه]?|خامس|five|fifth", "ست[ةه]?|سادس|six(?:th)?", "سبع[ةه]?|سابع|seven(?:th)?", "ثماني?[ةه]?|ثامن|eight(?:h)?", "تسع[ةه]?|تاسع|nine|ninth", "عشر[ةه]?|عاشر|ten(?:th)?"];
const TEENS = ["(?:حادي|[أا]حد|[إا]حدى) عشر[ةه]?|eleven(?:th)?", "(?:ثاني|اثنا|اثني|اثنتا) عشر[ةه]?|twel(?:ve|fth)", "(?:ثالث|ثلاث[ةه]?) عشر[ةه]?|thirteen(?:th)?", "(?:رابع|[أا]ربع[ةه]?) عشر[ةه]?|fourteen(?:th)?", "(?:خامس|خمس[ةه]?) عشر[ةه]?|fifteen(?:th)?"];
const WORDS: [number, RegExp][] = [...ONES.map((w, i) => [i + 1, w] as const), ...TEENS.map((w, i) => [i + 11, w] as const)].map(([n, w]) => [n, new RegExp(`(?<![\\p{L}])(?:ال|و|وال|لل|بال)?(?:${w})(?![\\p{L}])`, "iu")]);
/** Numbers a source writes in words: "the thirteenth month" is month 13. */
const HUNDREDS: [number, RegExp][] = ([["مي[ةه]|مئ[ةه]|مائ[ةه]|(?:one |a )?hundred", 100], ["ميتين|مئتين|مائتين|two hundred", 200], ["ثلاث ?م[يئ][ةه]|ثلاثمائ[ةه]|three hundred", 300], ["[أا]ربع ?م[يئ][ةه]|[أا]ربعمائ[ةه]|four hundred", 400], ["خمس ?م[يئ][ةه]|خمسمائ[ةه]|five hundred", 500], ["ست ?م[يئ][ةه]|ستمائ[ةه]|six hundred", 600],
  ["سبع ?م[يئ][ةه]|سبعمائ[ةه]|seven hundred", 700], ["ثمان ?م[يئ][ةه]|ثمانمائ[ةه]|eight hundred", 800], ["تسع ?م[يئ][ةه]|تسعمائ[ةه]|nine hundred", 900], ["[أا]لف|(?:one |a )?thousand", 1000], ["[أا]لفين|two thousand", 2000]] as [string, number][]).map(([w, n]) => [n, new RegExp(`(?<![\\p{L}])(?:ال|و|ب)?(?:${w})(?![\\p{L}])`, "iu")]);
const TENS: [string, number][] = [["عشرين|twenty", 20], ["ثلاثين|thirty", 30], ["[أا]ربعين|forty", 40], ["خمسين|fifty", 50], ["ستين|sixty", 60], ["سبعين|seventy", 70], ["ثمانين|eighty", 80], ["تسعين|ninety", 90]];
/** Money said in words, as voice notes come: "بحدود أربعمية ريال" is 400, "مية وخمسين ألف" 150 ألف. ("مية" alone may be water.) */
export function spokenMoney(text: string): string {
  let t = text;
  for (const [n, re] of HUNDREDS) {
    if (n === 1000) { t = t.replace(/(?<![\p{L}\d])(?<!\d\s)(?:[أا]لف|(?:one |a )thousand)(?=\s*(?:ريال|omr|rial))/giu, "1000"); continue; }
    t = t.replace(new RegExp(`${re.source}(?:\\s+(?:و|and )\\s*(${TENS.map(([w]) => w).join("|")})(?![\\p{L}]))?${n === 100 ? "(?=\\s*(?:ريال|[أا]لف|omr|rial|thousand))" : ""}`, "giu"), (all, ten?: string) =>
      `${/^و/.test(all) && !/^و(?:احد)/.test(all) ? "و" : ""}${n + (ten ? TENS.find(([w]) => new RegExp(`^(?:${w})$`, "iu").test(ten))?.[1] ?? 0 : 0)}`);
  }
  return t;
}
const numbersInWords = (t: string) => [...WORDS, ...HUNDREDS].filter(([, re]) => re.test(t)).map(([n]) => n);
const KIND: Record<string, string> = { apartment: "شقة", villa: "فيلا", room: "غرفة", shop: "محل", office: "مكتب", land: "أرض", commercial: "مساحة تجارية", building: "بناية", house: "بيت", townhouse: "تاون هاوس", warehouse: "مخزن", showroom: "معرض", farm: "مزرعة" };
/** A listing that is not for everyone: families, or women who study or work. */
const FAMILIES = /(للعوائل|للعائلات|عوائل فقط|عائلات فقط|families only|for families)/i, WOMEN = /(طالبات|موظفات|للبنات|للنساء|سيدات|\b(women|female|ladies|girls)\b)/i;
/** ("16 bathrooms, 8 for men and 8 for women" says nothing about who may rent it.) */
const BATHS = /[^\n]*(دور[ةه] مياه|دورات مياه|حمام|bathroom|toilet|washroom)[^\n]*/gi;
const FOR_WHOM = new RegExp(`${FAMILIES.source}|${WOMEN.source}`, "i");
const money = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 3 });

/** One listing as numbered lines. A field the database leaves empty is said to be empty, so "not mentioned" has a source too. */
export function listingSources(l: Listing, text: string, lang: "ar" | "en"): Source[] {
  const c = l.code, out: Source[] = [], rent = String(l.purpose ?? "").startsWith("rent"), num = (v: unknown) => (typeof v === "number" ? v : null);
  const put = (id: string, t: string, value?: string) => out.push({ id: `${c}.${id}`, text: t, ...(value ? { value } : {}), code: c });
  const omr = (n: number, monthly: boolean) => (lang === "ar" ? `${money(n)} ريال${monthly ? " بالشهر" : ""}` : `OMR ${money(n)}${monthly ? " per month" : ""}`);
  const kind = String(l.type ?? "");
  put("what", `${kind}${KIND[kind.toLowerCase()] ? ` (${KIND[kind.toLowerCase()]})` : ""} ${l.forSaleAndRent ? "for sale and for rent" : rent ? "for rent" : "for sale"}, area: ${[l.area, ...((l.areaNames as string[]) ?? [])].filter((x, i, a) => x && a.indexOf(x) === i).join(" / ") || "not stated"}${l.wilayat ? `, wilayat: ${l.wilayat}` : ""}. Available now; when someone can move in is not known unless its text says so.`);
  const price = num(l.priceOMR);
  put("price", price == null ? "price: not stated" : `price: OMR ${price}${rent ? " per month (rent)" : " (sale)"}`, price == null ? undefined : omr(price, rent));
  if (num(l.alsoForRentOMR) != null) put("rent", `also for rent: OMR ${l.alsoForRentOMR} per month`, omr(l.alsoForRentOMR as number, true));
  put("rooms", `bedrooms: ${l.bedrooms ?? "not stated"}; bathrooms: ${l.bathrooms ?? "not stated"}`);
  put("size", num(l.sizeSqm) == null ? "size: not stated" : `built-up size: ${l.sizeSqm} m² (never the land size)`, num(l.sizeSqm) == null ? undefined : `${l.sizeSqm} ${lang === "ar" ? "م²" : "m²"}`);
  if (num(l.pricePerSqm) != null) put("perm2", `price per m²: OMR ${l.pricePerSqm}`, omr(num(l.pricePerSqm)!, false));
  put("furnished", `furnished: ${l.furnished || "not stated"}`);
  const only = String(text || (l.about ?? "")).split(/\n| • /).map((x) => x.trim()).find((x) => FOR_WHOM.test(x.replace(BATHS, "")));
  if (only) put("who", `only for: ${only.slice(0, 200)}`);
  put("photos", `photos: ${String(l.photos ?? "").startsWith("yes") ? "yes, sent with send_photos" : l.photos === "none" ? "none yet" : "see property_details"}`);
  const map = String(l.exactLocation ?? "");
  put("map", /^https?:/.test(map) ? "exact spot: shared, the link is the value" : "exact spot: not shared, only the area. The pin on its page is the middle of the area (approximate), NOT the property: never say the property is there. The team sends the exact place once a viewing is booked", /^https?:/.test(map) ? map : undefined);
  if (l.link) put("link", "its page on our website", String(l.link));
  ((l.videoLinks as string[]) ?? []).forEach((u, i) => put(`video${i + 1}`, "a video of it: for whoever asks for a video. It is no 3D or virtual tour: who asks for one is told that none is mentioned, and the team is asked", u));
  ((l.photoLinks as string[]) ?? []).forEach((u, i) => put(`photo${i + 1}`, "a link with photos of it (photos only ever go as links)", u));
  if (l.viewing) put("viewing", `when it can be seen: ${String(l.viewing).replace(/\n/g, "; ")}. Its own rule, before anything said about viewings in general`);
  if (l.contract) put("contract", `its contract terms: ${l.contract}. Its own rule, before anything said about contracts in general`);
  const lines = [...new Set((text || String(l.about ?? "")).split(/\n| • /).map((x) => x.replace(/\s+/g, " ").trim()).filter((x) => /[\p{L}\d]/u.test(x)))].slice(0, 80);
  lines.forEach((x, i) => put(`t${i + 1}`, `its text says: ${x}${TWELFTH_REPAIR.test(x) ? " (our policy decides here: cheque 12 is for damage from misuse when they leave, not for maintenance, and comes back if there is none)" : ""}`));
  ((l.teamAnswers as { question: string; answer: string }[]) ?? []).forEach((a, i) => put(`a${i + 1}`, `our team answered "${a.question}": ${a.answer}`));
  return out;
}

/** Every line of a text as a source: R1, R2, … */
const linesOf = (prefix: string, text: string): { sources: Source[]; shown: string } => {
  const sources: Source[] = [];
  const shown = text.split("\n").map((x) => { if (!/[\p{L}\d]/u.test(x)) return x; const id = `${prefix}${sources.length + 1}`; const urls = x.match(/https?:\/\/[^\s،,)»"]+/g); sources.push({ id, text: x.trim(), ...(urls?.length === 1 && !/@|(?<!\d)(?:\+?968\s?)?[279]\d{3}\s?\d{4}(?!\d)/.test(x.replace(urls[0], "")) ? { value: urls[0].replace(/\.$/, "") } : {}) }); return `[${id}] ${x}`; }).join("\n");
  return { sources, shown };
};
const show = (list: Source[]) => list.filter((s) => !s.quiet).map((s) => `[${s.id}] ${s.text}${s.value ? ` {value: ${s.value}}` : ""}${s.arg ? ` {to book it: time "${s.arg}"}` : ""}`).join("\n");

/** What a tool answered, as sources: free times and places one by one, listings like the ones we already show. */
export function toolSources(name: string, out: unknown, n: number, lang: "ar" | "en", known: (code: string) => boolean, /** what the tool was asked */ asked?: Record<string, unknown>): Source[] {
  const o = (out ?? {}) as Record<string, unknown>, list: Source[] = [];
  const code = typeof o.code === "string" ? o.code : undefined;
  if (Array.isArray(o.times)) (o.times as { say: string; time?: string }[]).forEach((t, i) => list.push({ id: `V${n}.${i + 1}`, text: `free for a viewing of ${code}: ${t.say}`, value: t.say, code, ...(t.time ? { arg: t.time } : {}) }));
  if (Array.isArray(o.free_by_day)) (o.free_by_day as string[]).forEach((t, i) => list.push({ id: `D${n}.${i + 1}`, text: `every free hour for ${code} on ${t}`, value: t, code }));
  if (typeof o.booked_time === "string") list.push({ id: `BOOKED`, text: `the viewing${code ? ` of ${code}` : ""} is booked for ${o.booked_time}`, value: o.booked_time });
  if (typeof o.see_or_change === "string") list.push({ id: `MYPAGE`, text: "where the customer sees or changes the viewing", value: o.see_or_change });
  if (typeof o.request_number === "string" || typeof o.request_number === "number") list.push({ id: `REQUEST`, text: `their request is registered, number ${o.request_number}`, value: String(o.request_number) });
  if (code && Array.isArray(o.nearby)) (o.nearby as Record<string, unknown>[]).forEach((p, i) => list.push({ id: `${code}.n${i + 1}`, text: `near it: ${JSON.stringify(p)}`, code }));
  for (const l of [...(Array.isArray(o.listings) ? o.listings : []), ...(Array.isArray(o.nearestElsewhere) ? o.nearestElsewhere : []), ...(Array.isArray(o.recommendations) ? o.recommendations : []),
    ...(Array.isArray(o.a_little_over_budget) ? o.a_little_over_budget : []), ...(name === "property_details" && code ? [o] : [])] as Listing[]) {
    if (!l?.code || known(l.code)) continue;
    list.push(...listingSources(l, String(l.description ?? ""), lang));
  }
  const { times: _t, free_by_day: _d, nearby: _n, ...rest } = o;
  const gave = Object.entries(asked ?? {}).filter(([, v]) => v !== "" && v != null && v !== true && v !== false);
  list.push({ id: `X${n}`, ...(code && name === "property_details" ? { code } : {}), text: `${name}${gave.length ? ` (asked with ${JSON.stringify(Object.fromEntries(gave)).slice(0, 600)})` : ""} answered: ${JSON.stringify(Array.isArray(out) ? out : rest).slice(0, 6_000)}` });
  // (A field of the answer named by itself, {X2.request_number}: understood, though we never ask for it.)
  if (!Array.isArray(out)) for (const [k, v] of Object.entries(rest)) if (["string", "number"].includes(typeof v) && String(v).length < 200) list.push({ id: `X${n}.${k}`, text: `${name}: ${k} ${v}`, value: String(v), quiet: true });
  return list;
}

const RULES = `HOW YOU SPEAK
${MANNER_RULES}

HOW TO HAND OVER YOUR REPLY
Think about what the customer really wants, use the tools you need, then write the reply as you always do: warm, natural, short, like a person on WhatsApp. Hand it over as JSON only:
{"lines":[{"t":"<one line of the message>","k":"fact","s":["<source id>", …]}, …]}
The customer sees only the lines, one under the other ("t":"" leaves an empty line between two listings or subjects). They must read as one friendly message, not as a form.
Every line of our data above has an id in [brackets]. For each line of the message give:
- "s": the ids of the source lines it rests on. All of them, and only ones that really say it.
- "k": "fact" when it says anything about a property, a price, a place, our company, our rules, a time. "talk" for greetings, thanks, sympathy, questions to the customer and offers of help: no fact in it. "unknown" when the customer asked something no source answers: say it isn't mentioned and that you've asked the team; add "topic":"<what is unknown, 2 to 6 words>" and the property's ids in "s" (the system asks the team for you); no guess, reason or softer rule of your own beside it, also when an earlier message of ours said something no source says: then say sorry, that this isn't confirmed, and that the team is asked. "team" when the team must hear or decide something that is not a question of ours (their price offer, a complaint, a change they want): say you've passed it on, with "topic":"<what the team should know, one short sentence>". "done" for something you did in this turn (booked, moved, registered, photos sent, passed to a colleague): "s" is the tool result's id.
Prices, links, viewing times, phone numbers and request numbers are never typed: write the id in curly braces, e.g. "الإيجار {AQ-1001.price}" or "{V1.2}" or a line with only {AQ-1001.link}, and the system fills in the value. The value of a price already says "ريال بالشهر" / "per month": do not repeat it.
Other numbers (rooms, size, cheques) you may write, exactly as the source has them. A sum of your own: add "calc":"220000/(1450*12)" with the numbers from the sources, and write its result.
A place the customer names means the property whose own area it is. One that only lies in the same wilayat is another property somewhere else: speak of it only when they ask about the whole wilayat or nothing fits in the place itself, and say where it really is.
They want to see one: look up its free times now and offer them (when our team arranges its viewings: ask warmly which day and time suit them), never "I'll check and come back". They offer a price: name the listed price, say you've passed their figure to the team ("team"), and don't ask for a figure they gave.
The first line answers what they asked. A property's details only when they ask about it or they are the answer; never open with a property before the answer.
What we don't have ([ALL]) is not offered to be looked for ("shall I find you flats for sale?"): offer to register their wish instead, once.
Asked in general what we have: name every listing that fits what they said, none left out, each with its price and link.
A place to live ("سكن", "بيت", a home, accommodation) is a flat, a villa or a room: shops and commercial spaces are not an answer to it, and a home is none to a shop.
A property they name that is for sale only when they speak of rent (or the reverse): say which of the two it is, with its price, before offering anything else.
A property that is only for some people (its "who" line) is named with that condition the first time you offer it, and is not offered at all to someone who told you they are not of them (the women's room to a man or a family, the families' flat to a bachelor): say plainly that it isn't for them, and offer to register their wish.
An advert they saw somewhere else: you can't see it, so never say it is ours, or another one. Name what we have that fits and ask if that is the one.
A shoot, a drone or a marketing order is not a wish for a property: the team fixes it. Pass it on at once ("team") and give our form's link; never save_request, and never ask them to say "register".
The price is too high for them, or "what is the solution?": name a cheaper property we really have for the same purpose, with its price, and say honestly what is different (a flat instead of a villa) and for whom it is; nothing cheaper: say so. Then offer once to register their wish. Never only ask for their budget again.
They ask to change a rule of ours (a shorter lease, no cheques): say kindly how it is for this property ("السموحة منك، العقد لهذي الشقة سنة كاملة"), then a real way forward: another listing that fits, passing their wish to the team ("team"), or keeping their request. Never a bare no, never "our policy" as the whole answer.
Something else than property or our company (write code, homework, a recipe): say kindly that you only help with property here, and ask what they look for; never do it.
They only ask to be registered: do it and say in one or two lines that it is done and for what (kind, area, budget). No properties again.
Angry, or calling us names: stay kind, never ask why they say so; show what we really have.
A day for a viewing is only named after viewing_times gave it.
property_details is only for what lies near a property; everything else about it stands above.
Not mentioned is not "no". A source for one property says nothing about another. What seems likely, what is usual elsewhere, a reason nobody gave: leave it out. They heard another figure somewhere: say what ours is, never where theirs may come from.
"We have nothing like that" rests on [ALL] or on a search result, and is only for the kind, place, budget or rooms you really checked.
What the customer told you themselves may be repeated with "s":["YOU"].
Be quick: what stands above needs no tool, whatever our rules say about searching first (searching, asking the team and saving their wishes are done by the system). Every tool call makes them wait. When their latest message tells what they look for, put it beside the lines and the system keeps it: "save":{"purpose":"rent" or "buy","property_type":"…","budget_max":…,"bedrooms":…,"notes":"…"} (only what they said).`;

/** The message's lines out of the model's JSON; null when there is none. */
export function readLines(raw: string): Line[] | null {
  const from = raw.indexOf("{"), to = raw.lastIndexOf("}");
  if (from < 0 || to < from) return null;
  try {
    const o = JSON.parse(raw.slice(from, to + 1)) as { lines?: unknown };
    if (!Array.isArray(o.lines) || !o.lines.length) return null;
    return o.lines.map((x) => {
      const l = (typeof x === "string" ? { t: x } : x ?? {}) as Record<string, unknown>;
      const s = (Array.isArray(l.s) ? l.s : typeof l.s === "string" ? [l.s] : []).map((y) => String(y).replace(/^[[{]|[\]}]$/g, "").trim()).filter(Boolean);
      const k = ["fact", "talk", "unknown", "done", "team"].includes(String(l.k)) ? l.k as Line["k"] : s.length ? "fact" : "talk";
      // ("a whole year comes to {calc:"1500*12"}": the sum is worked out here and stands in its place.)
      const inside = /\{\s*"?calc"?(?:\s*[:=]\s*["']?([^"'{}]+?)["']?)?\s*\}/iu.exec(String(l.t ?? "")), expr = inside?.[1] ?? l.calc, total = inside && expr ? sum(String(expr)) : NaN;
      if (inside && !Number.isNaN(total)) { l.t = String(l.t).replace(inside[0], () => (total >= 1000 ? Math.round(total) : Math.round(total * 10) / 10).toLocaleString("en-US")); l.calc = expr; }
      return { t: String(l.t ?? ""), s, k, ...(l.topic ? { topic: String(l.topic).slice(0, 120) } : {}), ...(l.calc ? { calc: String(l.calc).slice(0, 120) } : {}) };
    });
  } catch { return null; }
}

/** A result written without its sum (12.6 years, 18,000 a year): the sum is found again from the line's own sources, or it stays unproven. */
export function withSum(l: Line, by: Map<string, Source>): Line {
  if (l.calc || l.k !== "fact" || !l.s.length) return l;
  const own = l.s.flatMap((id) => { const s = by.get(id); return s ? numbersIn(`${s.text} ${s.value ?? ""}`) : []; }), nums = [...new Set(own)].filter((n) => n >= 100).slice(0, 12);
  for (const n of numbersIn(l.t.replace(HOLE, " ").replace(/https?:\S+/g, " ").replace(/\b[A-Z]{2,6}-[A-Z]?\d[\w-]*/g, " "))) {
    if (own.includes(n) || (Number.isInteger(n) && n < 1000)) continue;
    for (const a of nums) {
      if (Number.isInteger(n) && a * 12 === n) return { ...l, calc: `${a}*12` };
      for (const b of nums) if (a > b && !Number.isInteger(n)) for (const x of [`${a}/${b}`, `${a}/(${b}*12)`]) if (Math.abs(sum(x) - n) <= 0.051) return { ...l, calc: x };
    }
  }
  return l;
}
/** The result of a small sum ("220000/(1450*12)"), worked out here; NaN when it is anything else. */
export function sum(expr: string): number {
  const toks = LATIN_DIGITS(expr).replace(/[×x]/gi, "*").replace(/÷/g, "/").replace(/−/g, "-").match(/\d+(?:\.\d+)?|[-+*/()]|\S/g) ?? [];
  let i = 0;
  const atom = (): number => { const t = toks[i++]; if (t === "(") { const v = add(); if (toks[i++] !== ")") return NaN; return v; } if (t === "-") return -atom(); return t && /^\d/.test(t) ? Number(t) : NaN; };
  const mul = (): number => { let v = atom(); while (toks[i] === "*" || toks[i] === "/") { const op = toks[i++], w = atom(); v = op === "*" ? v * w : v / w; } return v; };
  const add = (): number => { let v = mul(); while (toks[i] === "+" || toks[i] === "-") { const op = toks[i++], w = mul(); v = op === "+" ? v + w : v - w; } return v; };
  const v = add();
  return i === toks.length && Number.isFinite(v) ? v : NaN;
}

const HOLE_ONE = /\{\s*[A-Za-z][\w.-]*\s*\}/;
const HOLE = /\{\s*([A-Za-z][\w.-]*)\s*\}/g;
/** What {id} becomes: its value, or what stands after the colon of a short line of a listing's text ("Monthly income: 1,450"). */
const valueOf = (s?: Source) => s?.value ?? (/\.t\d+$/.test(s?.id ?? "") ? /^its text says: [^:：]{2,60}[:：]\s*([^:：]{1,40})$/.exec(s!.text)?.[1].replace(/[.،]\s*$/, "") : undefined);
/** The women's room named to a man or a family who never asked for a room: the listing's code. */
export const notForThem = (said: string, lines: Line[], by: Map<string, Source>): string | undefined => {
  if (!/(?<![\p{L}])(?:[أا]نا\s+(?:رجال|رجل|شاب|ولد)|عزوبي|[أا]عزب|عا?[ئي]ل(?:[ةه]|تي|تنا)|زوجتي|حرمتي|[أا]طفالي|عيالي)(?![\p{L}])|\b(?:i'?m a (?:man|bachelor|guy)|bachelor|my (?:wife|family|kids)|family of)\b/iu.test(said)
    || /غرف[ةه](?!\s*نوم)|(?<![\p{L}])(?:[أا]خت|بنت|طالب|موظف|سكن طالبات)[\p{L}]*|[أا]ي\s+شي|\b(?:rooms?(?!s)|sister|daughter|student|anything)\b/iu.test(said)) return undefined;
  return [...new Set(lines.filter((l) => l.k === "fact").flatMap((l) => sourcesOf(l, by).map((s) => s.code)))].find((c): c is string => !!c && WOMEN.test(by.get(`${c}.who`)?.text ?? ""));
};
/** The line with its values filled in. */
export const filled = (l: Line, by: Map<string, Source>) => l.t.replace(HOLE, (all, id: string) => valueOf(by.get(id)) ?? all)
  // ("Saturday 26 December at" + the time's own "Saturday, 26 December at 9:00": the day once.)
  .replace(/((?:ال)?(?:سبت|[أا]حد|[إا]ثنين|ثلاثاء|[أا]ربعاء|خميس|جمعة)|\b(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day)[،,]?\s+[\d٠-٩]{1,2}\s+(\p{L}+)[،,]?\s*(?:(?:الساعة|في|at|on)\s+)*(?=\1[،,]?\s+[\d٠-٩]{1,2}\s+\2)/gu, "")
  // (The same day and hour twice in a row: said once.)
  .replace(/(\S[^\n]{11,60}?)[ ،,]+\1(?![\p{L}\d])/gu, "$1")
  // ("Shall you arrange a viewing for you?": we do. "Sorry, I mean the flat": the customer meant it.)
  .replace(/(?<![\p{L}])(تبا|تبي|تحب|ولا|أو|او) ترتب (?=لك)/gu, "$1 نرتب ").replace(/(معذرة|آسف|العفو)([^\n\p{L}]{1,4})[أا]قصد(?= ال)/gu, "$1$2تقصد")
  .replace(/(?<![\p{L}])(تفضل[ي]?|[أا]كيد|حياك الله|حيّاك الله)([،,]?\s+)[أا]سولف(?![\p{L}])/gu, "$1$2سولف")
  .replace(/لل(سبت|أحد|اثنين|ثلاثاء|أربعاء|خميس|جمعة)[،,]?\s+(?=ال\1)/gu, "إلى ")
  // ("About 8% about 8%": the writer's words and the value filled in.)
  .replace(/(?<!\S)((?:\p{L}+ )?[^\s]*\d[^\s]*) \1(?![^\s.,،؟!])/gu, "$1")
  // ("2000 ريال بالشهر 2,000 ريال بالشهر": typed and filled in: once, as the system writes it.)
  .replace(/(?<![\d.,])(\d[\d,]*)\s*(?:ريال|ر\.ع\.?)(?:\s+(?:بالشهر|شهري[\p{L}\p{M}]*|في الشهر))?\s+(\d[\d,]*)(?=\s*(?:ريال|ر\.ع))/gu, (all, a: string, b: string) => (a.replace(/,/g, "") === b.replace(/,/g, "") ? b : all))
  .replace(/\bOMR\s*(\d[\d,]*)(?:\s*(?:per month|a month|monthly))?\s+OMR\s*(\d[\d,]*)/gi, (all, a: string, b: string) => (a.replace(/,/g, "") === b.replace(/,/g, "") ? `OMR ${b}` : all))
  .replace(/(?<![\p{L}])وتبلغك(?= [أا]ول ما)/gu, "ونبلغك")
  // ("1.8 km (about 1.8 km)": once.)
  .replace(/(?<![\d.,])(\d[\d.,]*)\s*(\p{L}+)\s*\((?:(?:حوالي|تقريب[\p{L}\p{M}]*|about|approx\p{L}*\.?)\s*)?\1\s*\2(?:\s*تقريب[\p{L}\p{M}]*)?\)/gu, "$1 $2").replace(/والمسافة مستقيمة/g, "بخط مستقيم")
  // (Nobody says "it is 1789 metres away".)
  .replace(/^(?=[^\n]*(?:[يت]بعد|بعيد|مسافة|away|from|distance))([^\n]*?)(?<![\d,.])(\d{4,5})\s*(متر|م|metres?|meters?|m)(?![\p{L}²\d])(?!\s*(?:²|2|مربع))/gimu, (_, a: string, n: string, u: string) => `${a}${Math.round(Number(n) / 100) / 10} ${/^m/i.test(u) ? "km" : "كم"}`)
  // (The value of a price says its currency and month itself.)
  .replace(/^(\s*)(نعم|أكيد|yes)[\s،,]+\2(?![\p{L}])/iu, "$1$2").replace(/\bOMR\s+(?=OMR\b)/g, "").replace(/(?<![\p{L}])((?:ال|يوم ال)?(?:السبت|الأحد|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة)|Saturday|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday)[،,]?\s+\1(?![\p{L}])/gu, "$1").replace(/((?:ريال|ر\.ع\.?)(?: عماني)? (?:بالشهر|شهري[اًا]*|في الشهر))(?:\s+(?:ريال|ر\.ع\.?)(?: عماني)?)?(?:\s+(?:بالشهر|شهري[اًا]*|في الشهر))?/g, "$1").replace(/ريال ريال/g, "ريال").replace(/(per month)(\s*(per month|a month|\/ ?month|monthly))+/gi, "$1");
/** Ids as the writer meant them: a bare listing code is that listing, a value written in braces or named as the source is the one that has it. */
export const tidy = (lines: Line[], by: Map<string, Source>): Line[] => lines.map((l) => {
  const named = l.s.map((id) => (by.has(id) ? id : by.has(`${id}.what`) ? `${id}.what` : /^[A-Z]+-\w+\.[a-z]+$/i.test(id) && by.has(`${id.split(".")[0]}.what`) ? `${id.split(".")[0]}.what` : [...by.values()].find((x) => x.value === id)?.id ?? id));
  const t = l.t.replace(/\{\s*([^{}\s][^{}]*?)\s*\}/g, (all, x: string) => (by.has(x) ? all : [...by.values()].some((s) => s.value === x) ? x : all));
  // A figure of the very listing the line is about, with only its source left out ("the 160 m² shop" + its map): the source is
  // added, and the reader then sees the line next to it.
  const own = sourcesOf({ ...l, t, s: named }, by), codes = [...new Set(own.map((x) => x.code).filter(Boolean))];
  const has = (x: Source, n: number) => numbersIn(`${x.text} ${x.value ?? ""}`).includes(n);
  const more = codes.length === 1 ? numbersIn(`${l.calc ?? ""} ${l.calc ? "" : t}`.replace(/^\s*[\d٠-٩]{1,2}\s*[.)-]\s+/gm, " ").replace(HOLE, " ").replace(/https?:\S+/g, " ").replace(/\b[A-Z]{2,6}-[A-Z]?\d[\w-]*/g, " ")).filter((n) => !own.some((x) => has(x, n))).map((n) => [...by.values()].find((x) => x.code === codes[0] && x.id.startsWith(`${codes[0]}.`) && has(x, n))?.id).filter((x): x is string => !!x) : [];
  // ("No, it isn't mentioned": the "no" goes, or it reads as an answer.)
  // ("The Mawaleh flat:", its link named as the source but not written: the link goes there.)
  const link = /[:：👇]\s*$/u.test(t) && !/https?:|\{/.test(t) ? named.filter((id) => /\.(?:link|map)$/.test(id) && by.get(id)?.value && !lines.some((x) => x.t.includes(`{${id}}`) || x.t.includes(by.get(id)!.value!))) : [];
  if (link.length === 1) return { ...l, t: `${t.trimEnd()}${/👇\s*$/u.test(t) ? "\n" : " "}{${link[0]}}`, s: named };
  return { ...l, t: NO_WORD.test(t) ? t.replace(/^\s*(?:لا|كلا|no)\s*[،,]\s*/iu, "") : t, s: [...new Set([...named, ...more])] };
});
const sourcesOf = (l: Line, by: Map<string, Source>) => [...new Set([...l.s, ...[...l.t.matchAll(HOLE)].map((m) => m[1])])].map((id) => by.get(id)).filter((x): x is Source => !!x);

const DONE_WORDS = /(?<![\p{L}])(تم|حجزت|سجلت|سجّلت|غيرت|لغيت|ألغيت)(?![\p{L}])[^؟?]*$|\b(is|has been|have|i'?ve) (now )?(booked|registered|moved|cancelled|reserved)\b/iu;

const NO_WORD = /(?<![\p{L}])ما عند(?:ي|نا)\s+(?:\S+\s+)?(?:مسافة|معلوم|تفاصيل|علم|فكرة|خبر)|(?<!(?:مثل|زي|حسب|كل|على)\s)(?:ما|مو|غير|مب)\s*(?:هو\s+|هي\s+|كان\s+)?(?:مذكور[ةه]?|يذكر|تذكر|ذاكر|ذكر)(?![\p{L}])|\b(?:not mentioned|isn'?t mentioned|aren'?t mentioned|doesn'?t (?:mention|say|state)|does not (?:mention|say|state))\b/iu;
const OFFERS_ASK = /(?<![\p{L}])(?:أقدر|اقدر|تبا(?:ني)?|تبي(?:ني)?|تحب(?:ني)?|إذا تبا|اذا تبا)[،,]?\s+(?:أ|ا)س[أا]ل(?:\s+لك)?\s+(?:ال)?فريق|\b(?:shall|should|can|could|would you like me to|want me to|I can)\s+(?:I\s+)?ask (?:the|our) team\b/iu;
/** A department or specialist of ours that nobody told of ("my colleague in financing"): all we have is the team. */
const DEPARTMENT = /(?<![\p{L}])(?:(?:ال|لل|ل|ب)?قسم|(?:ال|لل|ل|ب)?زميل[\p{L}]*)\s+(?:(?:في|مال|من|مسؤول|حق)\s+)?(?:قسم\s+)?(?:ال|لل)(?!فريق|مختص|مسؤول|شرك|عقار|بشري|حين|خوض|موالح)[\p{L}]{3,}|\b(?:financ\w+|legal|mortgage|maintenance|accounting) (?:department|colleague|team|specialist)\b/iu;
/** "Your message reached the team": true only when something really goes to them. */
const TOLD_TEAM = /(?:رسالت|طلب|سؤال|استفسار|كلام)ك\s+(?:وصل|راح|انرفع)[\p{L}]*\s+(?:له|لهم|إليهم|اليهم)(?![\p{L}])|(?:رسالت|طلب|سؤال|استفسار|كلام|ملاحظ)[\p{L}]*\s+(?:وصل|راح|انرفع|تحول)[\p{L}]*\s+(?:لل|إلى ال|الى ال|ل)\s*(?:فريق|زميل)|(?<![\p{L}])و?(?:وص[ّ]?لت|بل[ّ]?غت|خب[ّ]?رت|رفعت|حو[ّ]?لت|مر[ّ]?رت)[\p{L}]*\s+[^\n؟?]{0,30}(?:فريق|زميل)|(?<![\p{L}])تم\s+(?:تحويل|رفع|[إا]بلاغ|توصيل)[\p{L}]*\s+[^\n؟?]{0,30}(?:فريق|زميل)|\b(?:passed|forwarded|told|sent|reached|transferred)\b[^\n.?]{0,40}\b(?:team|colleague)\b/iu;
/** So it does: such a line, handed over as mere talk, is made a word to the team, who then really get it. */
export function reallyTold(lines: Line[], by: Map<string, Source>, okTools: Set<string>, latest: string, before: string[]): Line[] {
  if (!by.has("ALL") || lines.some((l) => l.k === "unknown" || l.k === "team") || [...okTools].some((id) => /^(ask_team|handover)/.test(by.get(id)?.text ?? "")) || before.slice(-3).some((t) => TOLD_TEAM.test(t) || TELLS_ASK.test(t))) return lines;
  const at = lines.findIndex((l) => (l.k === "talk" || l.k === "fact") && TOLD_TEAM.test(l.t) && !/[؟?]|(?<![\p{L}])(?:إذا|اذا|لو)(?![\p{L}])|\bif\b/iu.test(l.t));
  return at < 0 ? lines : lines.map((l, i) => (i === at ? { ...l, k: "team" as const, topic: latest.slice(0, 120) } : l));
}
/** "Let me look and I'll come back to you", and nothing that runs later. */
const LATER = /(?<![\p{L}])(?:خلني|خليني|دقيق[ةه]|لحظ[ةه]|ب|أ|ا)?\s*(?:[أا]?شوف|[أا]?تأكد|[أا]?بحث|[أا]?دور|[أا]?راجع|[أا]?شيك|[أا]?طلع)[^\n؟?]{0,70}(?:و|وب|وبـ)(?:[أا]رد|رد|[أا]رجع|رجع|[أا]خبر|خبر)[\p{L}]*(?![\p{L}])|\b(?:let me|i'?ll|i will) (?:check|look|see|find)\b[^\n?]{0,60}\b(?:get back|come back|let you know|tell you)\b/iu;
const PROGRAMME = /```|\b(?:print|input|console\.log|printf|alert)\s*\(|^\s*(?:def|function)\s+\w+\s*\(|^\s*(?:const|let|var)\s+\w+\s*=|^\s*(?:import\s+\w+\s*;?\s*$|#include)|^\s*\w+\s*=\s*\S+\(/iu;
const SHORT_LEASE = /(?:مد[ةه]|عقد|[إا]يجار)\s+(?:[أا]قصر|[أا]قل|قصير[ةه]?)|[أا]قل\s+من\s+سن[ةه]|\b(?:shorter|short)[- ](?:term|lease|period|stay|contract)|less than a year/iu;
/** What an "unknown" line has to say one way or another: that we don't have it, or that it is being asked. */
const UNSURE = /(?:مذكور|يذكر|تذكر|معلوم|تفاصيل|علم|فكرة|خبر|واضح|موضح|محدد|مكتوب|متأكد|مت[أا]كد|جواب|سؤال|رد|موجود)[\p{L}]*|(?<![\p{L}])(?:ب|ن|و|ت|أ|ا|س)*(?:س[أا]ل|ت?[أا]كد|ستفسر|استفسر|شيك|تحقق|راجع|رجع|رفع|وصل|حول|خبر|بلغ|شوف)[\p{L}]*(?![\p{L}])|\b(?:not?|n't|ask(?:ed)?|check(?:ing)?|confirm|team|get back|come back|find out|unsure|unclear)\b|n't/iu;
const TELLS_ASK = /(?<![\p{L}])(?:ب?[أا]?س[أا]ل|بتأكد|[أا]تأكد|س[أا]لت|بستفسر|سأستفسر|بشيك)\s+(?:لك\s+)?(?:من\s+|مع\s+)?(?:ال)?فريق|\b(?:I'?ll|I will|let me|I'?ve|we'?ll) (?:check|ask|asked|checked|confirm)(?: this| that| it)? ?(?:with )?(?:the|our) (?:AQAR )?team\b/iu;
const MOMENT = /(?<![\p{L}])(?:[أا]عطني|عطني|انتظر(?:ني)?|ثواني|دقيق[ةه]|لحظ[ةه])\s+(?:\S+\s+)?(?:[أا]شوف|[أا]تأكد|[أا]شيك|و[أا]شوف|و[أا]رد)|\b(?:give me a (?:moment|minute|second)|one moment|let me check and)\b/iu;
const DENIES = /(?<![\p{L}])(?:ما|لم)\s*(?:قد\s+)?(?:ذكرت|قلت|أذكر|اذكر|أقل|كتبت|ذكرنا|قلنا)\s*(?:لك|لكم)(?![\p{L}])|\b(?:I|we) (?:didn'?t|did not|never) (?:say|mention|tell|write)\b/iu;
const VIEW_DAY = /(?:معاين|موعد|مواعيد|[أن]حجز|زيار|\bviewing|\bvisit)[^\n؟?]{0,40}(?<![\p{L}])(?:باكر|بكر[ةه]|بكرا|اليوم|الليل[ةه]|غد[اًا]?|today|tonight|tomorrow)(?![\p{L}])/iu;
/** A source that denies that very thing ("no parking", "الماء غير مشمول"), not just any "no" in a long text. */
const saysNone = (typed: string, own: Source[]) => {
  const at = HAS_NOT.exec(typed), what = (at ? typed.slice(at.index + at[0].length) : "").match(/[\p{L}]{3,}/gu)?.slice(0, 2).map((w) => w.replace(/^(?:وال|بال|ال)/, "").slice(0, 5)) ?? [];
  const no = /(?:بدون|بلا|(?<![\p{L}])لا(?![\p{L}])|(?<![\p{L}])لم(?![\p{L}])|ليس|غير|(?<![\p{L}])ما(?![\p{L}])|(?<![\p{L}])مو(?![\p{L}])|\b(?:no|not|without|none)\b|n't)/iu;
  return own.some((s) => s.text.split(/\n|\\n|•|[.،,]/).some((x) => no.test(x) && what.some((w) => x.toLowerCase().includes(w.toLowerCase()))));
};
const HAS_NOT = /(?<![\p{L}])(?:ما فيها|ما فيه|ما بها|ما به|ما تحتوي)(?!\s*(?:شي\s+)?(?:مشكل|تلف|داعي|مانع))(?![\p{L}])|\b(?:doesn'?t|does not) have\b|\bhas no\b/iu;
/** "No, that isn't required": a rule about them that somebody must have written ("no ID needed" with nothing about IDs in its sources). */
const NOT_NEEDED = /(?<![\p{L}])(?:ما|مش)\s+(?:(?:هو|هي)\s+)?شرط(?![\p{L}])|(?<![\p{L}])(?:ما شي|ماشي|ما في|مافي|لا يوجد)\s+شرط\s+|(?<![\p{L}])(?:مو|مب|غير|ما هو|ما هي|ليست|ليس)\s*(?:شرط|لازم|ضروري|مطلوب|إلزامي|الزامي)(?:[ةه])?\s*|\b(?:not|isn'?t|aren'?t) (?:required|necessary|needed|mandatory)\b|\bno need for\b/iu;
/** "The owner's team sometimes asks for it", "usually quiet": what is usual is a guess unless a source says so itself. */
const USUAL = /(?<![\p{L}])(?:[أا]حيان[اًا]*|عاد[ةه]ً?|بالعاد[ةه]|في العاد[ةه]|غالب[اًا]*|في الغالب|يمكن يطلب[\p{L}]*)(?![\p{L}])|\b(?:usually|sometimes|normally|typically|generally|often)\b/iu;
/** "A colleague will write to you here": true only when somebody was told. */
const WILL_CONTACT = /(?<![\p{L}])(?:ال|لل|ل)?(?:زميل[\p{L}]*|فريق[\p{L}]*|موظف[\p{L}]*|حد|[أا]حد|شخص)\s+(?:\S+\s+){0,2}?(?:ب|س|راح\s+|بي)?ي?(?:وصل|رد|تواصل|كلم|راسل|تصل|جاوب|خبر|رجع)[\p{L}]*|\b(?:colleague|team|someone|agent)\b[^\n.?]{0,20}\b(?:will|'ll|is going to)\s+(?:\w+\s+)?(?:contact|reply|reach|call|message|write|get back|be in touch|answer)\b/iu;
/** "We have no instalments", "there is no commission": a no about a service or a fee that somebody must have written. */
const SERVICE = "جول[ةه]|تقسيط|[أا]قساط|تمويل|قر[وض]ض?|ضمان|خصم|خصومات|تخفيض|فر[وع]ع?|تنظيف|ت[أا]مين|رسوم|عمول|ضريب|instal|financ|mortgage|loan|tour|discount|branch|cleaning|insurance|warrant|fee|commission|deposit|tax";
const NO_SERVICE = new RegExp(`(?<![\\p{L}])[وف]?(?:ما شي|ماشي|ما عندنا|ما عندي|ما في|مافي|ما فيه|لا يوجد|لا توجد|ما نوفر|ما نقدم|بدون)(?:\\s+[\\p{L}]+){0,3}?\\s+(?:ال|أو |و)?(${SERVICE})|\\b(?:don'?t (?:have|offer|provide|charge)|do not (?:have|offer|provide|charge)|there(?:'s| is| are) no|no)\\s+(?:\\w+\\s+){0,2}?(${SERVICE})`, "iu");
/** What a home has or is like, in both languages: said of a property only when its own data has the word ("it is a shared room" was in none). */
const FEATURES: RegExp[] = [/مشترك|\bshared\b/iu, /خصوصي[ةه]|\bprivacy\b/iu, /هاد(?:ي|ئ)|هدوء|\b(?:quiet|calm|peaceful)\b/iu, /[إا]طلال|تطل(?![\p{L}])|\b(?:sea|mountain|city) views?\b/iu, /بناء جديد|بناي[ةه] جديد|جديد[ةه] البناء|\b(?:brand[- ]new|newly built)\b/iu,
  /مشمس|\b(?:sunny|bright)\b/iu, /بلكون|شرف[ةه]|\bbalcon/iu, /حديق|\bgardens?\b/iu, /مسبح|برك[ةه]|بركة|\bpool\b/iu, /مصعد|لفت(?![\p{L}])|\b(?:lift|elevator)\b/iu, /مواقف|موقف|كراج|\b(?:parking|garage)\b/iu, /(?<![\p{L}])(?:ال)?جيم(?![\p{L}])|نادي رياضي|\bgym\b/iu,
  /تكييف|مكيف|\bair[- ]condition|\bA\/?C\b/iu, /مخزن|مخازن|مستودع|\bstor(?:e ?room|age)/iu, /غرف[ةه] (?:خادم|عامل|سائق)|\b(?:maid|driver)'?s? room/iu, /ماستر|\bmaster\b/iu, /مجلس|\bmajlis\b/iu, /حراس[ةه]|حارس|كاميرات|\b(?:guard|cameras?)\b/iu, /عزباء|عزباوات|\bsingle (?:wom[ae]n|lad(?:y|ies)|girls?|females?)\b/iu];
/** "300 m² of land" where its source calls the 300 built-up: each size keeps the name its source gives it. */
/** (الطابق الأرضي is the ground floor, no land.) */
const LAND = /[أا]رض(?!ي)|قطع[ةه]|\b(?:land|plot)\b/iu, BUILT = /بناء|مبني|\bbuilt/iu;
const wrongSize = (typed: string, own: Source[]) => {
  for (const part of typed.split(/[،,؛;.\n]|\s(?=و\p{L})|\band\b/u)) {
    const n = /(\d[\d,]*)\s*(?:م²|م2|متر|m²|m2|sq)/iu.exec(LATIN_DIGITS(part)), land = LAND.test(part), built = BUILT.test(part);
    if (!n || land === built) continue;
    const named = own.flatMap((s) => s.text.split(/\||•|\n/)).filter((x) => numbersIn(x).includes(Number(n[1].replace(/,/g, ""))) && (LAND.test(x) || BUILT.test(x)));
    if (named.length && !named.some((x) => (land ? LAND : BUILT).test(x.replace(/\(never the land size\)/, "")))) return n[1];
  }
  return null;
};
/** The twelfth cheque is against damage; a listing's own text may still say maintenance. */
/** "I can't record a booking from here": this chat does book viewings. */
const CANT_BOOK = /(?<![\p{L}])ما\s+(?:[أا]?قدر|نقدر|يصير)\s+(?:[أا]سجل|[أا]حجز|نحجز|نسجل|[أا]رتب|نرتب)[^\n،.]{0,25}?(?:من هن[اي]|من نفسي|بنفسي)|\bcan(?:'t|not) (?:book|arrange|make)[^\n,.]{0,30}(?:viewing|appointment|booking)s?\s+(?:from )?(?:here|myself)/iu;
const TWELFTH_DAMAGE = /(?:شيك[^\n]{0,20}12|12[^\n]{0,12}شيك)[^\n]{0,40}تلف|cheque[^\n]{0,12}12[^\n]{0,40}damage/iu, TWELFTH_REPAIR = /شيك[^\n،,.]{0,12}(?:12|١٢)[^\n،,.]{0,45}صيان|\bcheque[^\n,.]{0,12}12[^\n,.]{0,30}(?:maintenance|repairs?)/iu;
/** An advert on another site: we can't see it, so never "yes, that's ours". */
const OTHER_SITE = /السوق المفتوح|دوبيزل|\b(?:open ?sooq|dubizzle)\b/iu, OURS = /\b(?:that|this|it)(?:'?s| is| was)\s+(?:one of )?(?:our|ours)\b|(?<![\p{L}])(?:هذ[يا]ك?|هي|هو)\s+(?:هي\s+|هو\s+)?(?:شقتنا|[إا]علاننا|عقارنا|غرفتنا|فيلتنا|مالنا|حقنا|من عندنا)(?![\p{L}])/iu;
/** "The cheapest we have" beside a cheaper one; "bigger", "cheaper per m²" where one of the two has no stated size. */
const CHEAPEST = /(?<!ثاني\s)(?<![\p{L}])(?:و|ف)?[أا]رخص\s+(شي|شيء|واحد[ةه]?|خيار|عقار|[إا]يجار|سعر|سكن|بيت|غرف[ةه]|شق[ةه]|فيلا|محل|مكتب|[أا]رض)(?![\p{L}])((?:\s+\S+){0,2})|\b(?<!second[- ])cheapest(?:\s+(room|flat|apartment|villa|shop|office|land|\w+))?((?:\s+\S+){0,2})/iu;
const BIGGER = /(?<![\p{L}])(?:و|ف)?[أا](?:كبر|صغر|وسع)(?![\p{L}])|\b(?:bigger|larger|smaller|more spacious)\b/iu, PER_METRE = /\bper (?:m²|m2|sqm|square met)|(?:لل|بال|سعر ال)متر(?![\p{L}])/iu;
const falseCompare = (typed: string, own: Source[], by: Map<string, Source>): string | null => {
  const codes = [...new Set(own.map((s) => s.code).filter((c): c is string => !!c))], sized = (c: string) => !by.has(`${c}.size`) || !!by.get(`${c}.size`)!.value;
  const without = (PER_METRE.test(typed) && codes.length) || (BIGGER.test(typed) && codes.length > 1) ? codes.find((c) => !sized(c)) : undefined;
  if (without) return `compares sizes, but the size of ${without} is not stated: leave the comparison out`;
  const m = CHEAPEST.exec(typed), word = (m?.[1] ?? m?.[3] ?? "").toLowerCase().replace("flat", "apartment").replace(/ه$/, "ة"), after = `${m?.[3] ?? ""} ${m?.[2] ?? m?.[4] ?? ""}`;
  if (!m || codes.length !== 1 || /(?<![\p{L}])(?:في|بـ?ال|لل(?:عوائل|عائل|شراء)|لك(?:م)?|يناسب[\p{L}]*|بعد[\p{L}]*)(?![\p{L}])|\b(?:in|for (?:a )?(?:famil|you|m[ae]n)|that|after)/iu.test(after)) return null;
  const price = (c: string) => { const t = by.get(`${c}.price`)?.text ?? "", n = /OMR ([\d.]+)/.exec(t); return n ? { n: Number(n[1]), rent: /\(rent\)/.test(t) } : null; };
  const head = (c: string) => (by.get(`${c}.what`)?.text ?? "").split(", area")[0].toLowerCase(), mine = price(codes[0]);
  const all = [...new Set([...by.values()].filter((s) => /\.price$/.test(s.id)).map((s) => s.code!))], ofKind = word ? all.filter((c) => head(c).includes(word)) : [];
  const less = mine && (ofKind.length ? ofKind : all).find((c) => { const p = price(c); return !!p && p.rent === mine.rent && p.n < mine.n; });
  return less ? `calls it the cheapest, but ${less} costs less: say the cheapest of what (the cheapest flat, the cheapest for families), or leave it out` : null;
};
/** "All of them are empty and ready": available is all we know, not that somebody can sleep there tonight. */
const READY = /(?<![\p{L}])(?:فاضي[ةه]|شاغر[ةه]?)(?![\p{L}])|(?<![\p{L}])جاهز[ةه]?\s+(?:لل(?:سكن|تسليم|انتقال)|تسكن|من الحين)|(?<![\p{L}])(?:و?كلها|و?هي|الشق[ةه]|الغرف[ةه]|الفيلا)\s+(?:\S+\s+){0,2}?و?جاهز[ةه]|\b(?:vacant|move-in ready|ready to move|ready for (?:you|tonight|moving))\b/iu;
/** "Maybe they mean another property": what somebody else meant, thought up. (That a code may be wrong is a question back.) */
const MAYBE = /(?<![\p{L}])(?:يمكن|ربما|لعل[\p{L}]*|[أا]حتمال|شكل[\p{L}]*)\s+(?:[أا]ن[\p{L}]*\s+)?(?:[يت]?قصد|[يت]كون|كان)[\p{L}]*|\b(?:they|he|she|that|it) (?:may|might|could|must) (?:have )?(?:mean|meant|be|been|refer)[a-z]*\b|\b(?:maybe|perhaps|probably) (?:they|he|she|it|that)\b/iu;
/** "Photos aren't sent as photos": how management wants it done, told to the customer. */
const OUR_WAY = /(?<![\p{L}])(?:ما|لا)\s+(?:ن|ت|ي|ب|أ|ا)[\p{L}]*\s+(?:لك\s+)?(?:ال)?(?:صور[\p{L}]*\s+|فيديو[\p{L}]*\s+)?ك\s?(?:صور|صورة|ملفات?)(?![\p{L}])|\b(?:can'?t|cannot|don'?t|do not|aren'?t|not)\s+(?:be\s+)?(?:send|sent)\b[^.\n]{0,25}\bas (?:images?|pictures?|photos?|files?)\b/iu;
const DENIED = /(?<![\p{L}])(?:ما|مو|مب|غير|بدون|لا|ليس|بلا)(?![\p{L}])|\b(?:not?|without|none)\b|n't/iu;
/** "Yes, it can be fitted": there is none now, so it is no yes. */
const YES_LATER = /^\s*(?:[^\n،,]{0,40}[،,]\s*(?:and\s+)?)?(?:نعم|[أا]يو[اه]|إيوا|[أا]كيد|yes)(?![\p{L}])[^\n]*(?:يمكن\s+(?:تركيب|إضافة|اضافة)|(?:can|could) (?:be|have (?:an? |the )?\w+) (?:added|installed|fitted|put in))/iu;
/** What code alone can see is wrong with a line; null when nothing is. */
export function lineFault(l: Line, by: Map<string, Source>, /** tool results that succeeded in this turn */ okTools: Set<string>, customer: string): string | null {
  if (!l.t.trim()) return null;
  const holes = [...l.t.matchAll(HOLE)].map((m) => m[1]);
  for (const id of holes) if (!by.get(id)) return `{${id}} is not an id we have`; else if (!valueOf(by.get(id))) return `{${id}} has no value: use its text`;
  const bad = l.s.filter((id) => !by.has(id));
  if (bad.length) return `source ${bad.join(", ")} does not exist`;
  const own = sourcesOf(l, by), typed = l.t.replace(HOLE, " ");
  const url = typed.match(/(https?:|www\.)\S+/)?.[0];
  if (url && !own.some((s) => `${s.text} ${s.value ?? ""}`.includes(url.replace(/[.,،)]+$/, "")))) return "a link is typed by hand: use {id}";
  if (/[{}]/.test(typed)) return "a { } that names no id";
  // ("with a budget up to REQ-2026-00169": the request's number is no amount.)
  if (/(?:ميزاني[\p{L}]*|حتى|بحدود|حدود|بسعر|سعر[\p{L}]*|[إا]يجار[\p{L}]*|مبلغ|budget|up to|price|rent)\s*(?:of|is|هو|هي|:)?\s*(?:\{\s*REQUEST\s*\}|REQ-)/iu.test(l.t)) return "the request's number stands where an amount belongs: write the amount they said, and the number only after \"رقم الطلب\"";
  if (own.some((s) => /\.map$/.test(s.id) && s.value) && /تقريب|\bapproximate/iu.test(typed)) return "calls it approximate, but the exact spot is shared: say this is its place";
  if (l.k === "fact" && !own.length) return "states something but names no source";
  if (l.k === "done" && !own.some((s) => okTools.has(s.id))) return "says something was done, but no tool did it in this turn: call the tool, or don't say it";
  if (l.k !== "done" && l.k !== "unknown" && l.k !== "team" && DONE_WORDS.test(typed) && !own.some((s) => okTools.has(s.id) || /^(B\d|T\d|R\d|YOU|TEAM|BOOKED|REQUEST|[A-Z]+-[^.]+\.(t|a)\d)/.test(s.id))) return "says something was booked, registered or changed: that is \"done\", with the tool result as its source";
  if (l.k !== "unknown" && l.k !== "team" && USUAL.test(typed) && !/[؟?]/.test(typed) && !own.some((s) => USUAL.test(s.text) || s.id === "YOU")) return "says what is usual or happens sometimes, and no source says that: it is a guess, leave it out";
  const none = l.k === "unknown" || l.k === "team" || /[؟?]/.test(typed) ? null : NO_SERVICE.exec(typed), service = none && (none[1] ?? none[2]).replace(/^[أا]/, "").slice(0, 4).toLowerCase();
  if (service && !own.some((s) => `${s.text} ${s.value ?? ""}`.toLowerCase().includes(service))) return "says we have none of it, but no source speaks of it: \"not mentioned\" is not \"no\"; make it \"unknown\" with its topic if they asked, else leave it out";
  if (l.k !== "unknown" && l.k !== "team" && MAYBE.test(typed) && !/[؟?]/.test(typed) && !/(كود|رمز|رابط|\b(?:code|link|typo)\b)/iu.test(typed) && !own.some((s) => MAYBE.test(s.text))) return "guesses what somebody meant or what may be: say only what is known";
  if (l.k !== "unknown" && l.k !== "team" && READY.test(typed) && !/[؟?]|موعد|مواعيد|وقت|[أا]وقات|\b(?:time|slot|viewing)s?\b/iu.test(typed) && !own.some((s) => READY.test(s.text))) return "says it is empty or ready to move into: all we know is that it is available, say that";
  if (l.k !== "team" && OTHER_SITE.test(customer) && OURS.test(typed)) return "says the advert they saw on another site is ours: we can't see it. Name what we have that fits and ask if that is the one";
  const compared = l.k === "unknown" || l.k === "team" || /[؟?]/.test(typed) ? null : falseCompare(typed, own, by);
  if (compared) return compared;
  if (by.has("ALL") && CANT_BOOK.test(typed) && !/تصوير|درون|\b(?:shoot|drone|photo)/iu.test(typed)) return "says we can't book a viewing here, but we do: ask which property, or look up its free times with viewing_times and offer them";
  if (TWELFTH_REPAIR.test(typed) && !/(?:مو|مب|ما هو|مش|ليس|وليس|غير)\s+(?:لل|ل)?\s*صيان|\bnot\b[^.\n]{0,20}(?:maint|repair)/iu.test(typed) && [...by.values()].some((s) => TWELFTH_DAMAGE.test(s.text))) return "says cheque 12 is for maintenance: our policy is that it covers damage from misuse when they leave, not maintenance, and comes back if there is none";
  if (OUR_WAY.test(typed)) return "tells them how we do things inside (photos not sent as images): just give the page with the photos, warmly";
  const claim = l.k === "unknown" || l.k === "team" ? null : unbackedService(typed, own.map((s) => `${s.text} ${s.value ?? ""}`).join("\n"), "en");
  if (claim) return `speaks of ${claim}, and no source does, whatever an earlier message of ours said: make it "unknown" with its topic if they asked, else leave it out`;
  const size = wrongSize(typed, own);
  if (size) return `calls ${size} m² ${LAND.test(typed) ? "land, but its source says built-up" : "built-up, but its source says land"}`;
  // (Every source of the listings the line is about counts, also one it forgot to name.)
  if ((l.k === "fact" || l.k === "talk") && !/[؟?]/.test(typed) && !DENIED.test(typed)) {
    const about = new Set(own.map((s) => s.code).filter(Boolean)), all = about.size ? [...by.values()].filter((s) => (own.includes(s) || about.has(s.code)) && !/\.(?:map|link|photos|post\d)$/.test(s.id)).map((s) => s.text).join("\n") : "";
    const extra = all ? FEATURES.map((f) => (f.test(all) ? null : f.exec(typed)?.[0])).find(Boolean) : null;
    if (extra) return `says "${extra}" of it, which is nowhere in its data: leave it out`;
  }
  if (YES_LATER.test(typed)) return "says yes to something that is not there now and can only be added: say it has none now, but one can be added";
  if (OFFERS_ASK.test(typed)) return "offers to ask the team: don't offer, ask. Say it isn't mentioned and that you've asked them (kind \"unknown\" with its topic)";
  if (MOMENT.test(typed)) return "tells them to wait while you look: look it up now with the tool, or leave the line out";
  if (/[؟?]\s*(?:لا|نعم|إيوا|ايوا|ايو[هاةى]|no|yes)\s*[،,.]/iu.test(typed)) return "asks itself a question and answers it: just say what is known";
  if (holes.some((id, i) => holes.indexOf(id) !== i && /^https?:/.test(valueOf(by.get(id)) ?? "")) || new Set(l.t.match(/https?:\S+/g) ?? []).size < (l.t.match(/https?:\S+/g) ?? []).length) return "the same link twice in one line: once is enough";
  if (l.k === "talk" && by.has("ALL") && VIEW_DAY.test(typed) && ![...by.keys()].some((id) => /^(V\d|D\d|B[1-9]|BOOKED)/.test(id))) return "names a day for a viewing nobody looked up: call viewing_times, or offer a viewing without a day";
  if (DENIES.test(typed)) return "denies what we wrote before: if it was wrong, say sorry for the mistake; else leave it out";
  if ((l.k === "unknown" || l.k === "team") && !l.topic) return `"${l.k}" needs its topic`;
  // Numbers: only what its own sources (or the customer) wrote, or a sum of those.
  // ("220 ألف" is 220,000, and the other way round.)
  const thousands = (t: string) => [...LATIN_DIGITS(t).matchAll(/(\d+(?:\.\d+)?)\s*(?:ألف|الف|آلاف|k\b|thousand)/giu)].map((m) => Number(m[1]));
  const have = new Set([...own.flatMap((s) => [...numbersIn(`${s.text} ${s.value ?? ""}`), ...numbersInWords(s.text)]), ...numbersIn(customer), ...numbersInWords(customer)]);
  const said = numbersIn(typed.replace(url ?? "\u0000", " ").replace(/\b[A-Z]{2,6}-[A-Z]?\d[\w-]*/g, " ").replace(/^\s*[\d٠-٩]{1,2}\s*[.)-]\s+/gm, " "));
  const worked = l.calc ? sum(l.calc) : NaN;
  if (l.calc && (Number.isNaN(worked) || numbersIn(l.calc).some((n) => !have.has(n) && ![1, 2, 12, 100].includes(n)))) return `the sum ${l.calc} uses numbers that are not in its sources`;
  const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.051, Math.abs(b) * 0.02);
  for (const n of thousands(typed)) if (have.has(n * 1000)) have.add(n);
  // ("12 years and 7 months" is 12.6 years.)
  const ym = /(\d+)\s*(?:سن[ةه]|سنوات|سنين|years?)\s*(?:و\s*|and\s+)(\d{1,2})\s*(?:[أا]?شهر|شهور|شهرًا|months?)/iu.exec(LATIN_DIGITS(typed)), whole = ym && !Number.isNaN(worked) && Math.abs(Number(ym[1]) + Number(ym[2]) / 12 - worked) < 0.15 ? [Number(ym[1]), Number(ym[2])] : [];
  const loose = said.filter((n) => !have.has(n) && !whole.includes(n) && !(!Number.isNaN(worked) && near(n, worked)) && ![...have].some((h) => !Number.isInteger(h) && near(n, h)));
  if (l.k === "fact" && HAS_NOT.test(typed) && own.some((s) => s.code) && !saysNone(typed, own)) return "says it does not have something, but no source says so: \"not mentioned\" is not \"no\"";
  // (An "unknown" line that states something instead: "the card is no condition, we only want it to confirm the visit".)
  if (l.k !== "fact" && PROGRAMME.test(l.t)) return "is programme code: we only help with property; say that kindly in a few words and ask what property they look for";
  if (by.has("ALL") && l.k !== "fact" && DEPARTMENT.test(typed) && !NO_WORD.test(typed) && !/(?<![\p{L}])(?:ما\s+(?:عندنا|شي|في)|مافي)|\b(?:no|don'?t have)\b/iu.test(typed) && !own.some((s) => s.id !== "YOU" && DEPARTMENT.test(s.text))) return "names a department or specialist we don't have, whatever an earlier message of ours said: we only have the team";
  if (by.has("ALL") && REGISTERS.test(typed) && /(?<![\p{L}])(?:لل|ال)?(?:تمويل|قرض|تقسيط|[أا]قساط)(?![\p{L}])|\b(?:financing|loan|mortgage|instal?lments?)\b/iu.test(typed)) return "offers to register them for financing, which we don't do: leave it out";
  if (by.has("ALL") && REGISTERS.test(typed) && SHORT_LEASE.test(typed)) return "offers to register a wish our rules don't allow (a lease of less than a year): leave it out";
  if (l.k === "unknown" && by.has("ALL") && !UNSURE.test(typed)) return "is \"unknown\" but states something itself: say only that it isn't mentioned and that you've asked the team";
  if ((l.k === "fact" || l.k === "talk" || ((l.k === "unknown" || l.k === "team") && !NO_WORD.test(typed) && !/(?<![\p{L}])(?:إذا|اذا|لو|هل)(?![\p{L}])|\b(?:if|whether)\b/iu.test(typed))) && NOT_NEEDED.test(typed) && !/[؟?]/.test(typed) && !own.some((s) => NOT_NEEDED.test(s.text) || /(?:بدون|بلا|(?<![\p{L}])(?:ما|لا|مو|غير|ليس)(?![\p{L}]))|\b(?:no|not|without|optional|free)\b|اختياري/iu.test(s.text))) return "says something is not required, but no source says so: \"not mentioned\" is not \"not needed\"; make it \"unknown\" with its topic";
  return loose.length ? `the number ${loose.join(", ")} is in none of its sources${l.calc ? "" : " (a sum of your own needs its \"calc\")"}` : null;
}

const NOTHING = /(?<![\p{L}])(?:ما شي|ماشي|ما عندنا|ما في|مافي|ما لقيت|لا يوجد|ما توفر|ما متوفر)(?![\p{L}])|\b(?:don'?t have|do not have|have no|there(?:'s| is| are) no|nothing)\b/iu;
/** "We have one villa", "the only one", "these are all": right only against the list of everything we have. */
export const COUNTS = /(?<![\p{L}])(?:ال)?وحيد(?:[ةه])?(?![\p{L}])|(?<![\p{L}])(?:عندنا|معنا|شي)\s+(?:حاليًا\s+|الحين\s+|بس\s+)?(?:شق[ةه]|فيلا|غرف[ةه]|محل|مكتب|[أا]رض)\s+(?:واحد[ةه]?|وحد[ةه])|(?<![\p{L}])(?:هذ[يا]|هذولا|هذيلا)\s+(?:هي\s+)?كل(?![\p{L}])|\b(?:we (?:only )?have (?:only |just )?(?:one|two|three|four|five|a single)\b|the only\b|that(?:'s| is) all|these are all)/iu;
const CHECK = `You check a WhatsApp message a real-estate company in Oman is about to send (to a customer, or to its own manager). The message is numbered line by line. Under each line stand the only sources it may rest on.
For each line decide "ok":
- true when everything it says about a property, price, place, person, rule, time or service is said by ITS OWN sources, in any wording or language (a translation, a synonym, a plain consequence, a sum of their numbers).
- false when it says something its sources do not say or that they contradict; when it compares two things (cheaper per metre, bigger, closer) and a figure of either is not in its sources; when it adds a reason, a judgement ("it suits you", "a good price", "quiet") or a promise nobody gave; when it turns "not mentioned" into "no", or "for women who study or work" into "for anyone"; when it mixes up two properties; when it says there is nothing of a kind or in a place (its area OR its wilayat) while the list of all our listings has one; when it says how many we have of a kind, or that this is the only one or all of them, and the list of all our listings shows another (a villa for sale AND one for rent are two villas; "one villa for sale" is then right); when it hides a condition that changes the answer; when a word in it makes no sense there (a slip of the pen, a word of another dialect that says something else).
- A yes or a no ("نعم", "لا", "you can", "you must") to their question needs a source that says that very yes or no. "No other flat than this one" is right when the one we have is already in the chat.
- Work that has nothing to do with property or our company (programme code, homework, a recipe, a poem) done for the customer in the message: false.
- An advert the customer saw on another site: false when the line says it is our property, or that it is a different one. We can't see it.
- A line of kind "talk" (greeting, thanks, a question, an offer of photos, a viewing or registering a request) is true unless it slips in a fact. A question may name what was just talked about.
- A line of kind "team" (passed on to the team) is true; the system passes it on. False only when it also states something made up (a department, an amount, a deadline, what the team will decide); then "quote" is those words of the line.
- A line of kind "unknown" (we don't have it, not mentioned, I'll check with the team, they or we come back to you) is true as it stands: the system asks the team and answers later. It is false in two cases only, and then "quote" gives the proof, copied word for word: the PROPERTY'S FULL DATA or OUR RULES below answer that very point (quote: the words there that answer it), or the line itself also states a rule, condition or reason that they don't say, like "the card is no condition, we only want it to confirm the visit" (quote: those words of the line).
Then "missed": the parts of the customer's LATEST MESSAGE that the message leaves without an answer, each in a few words. Saying it isn't mentioned and the team was asked is an answer; so is one short question that is needed first. Nothing they did not ask belongs here. An empty list when all is dealt with.
Then "wrong_subject": true when the message talks about another property or an older question than the one the customer means now.
Lines marked "(checked)" are only there to be read with the others: don't judge them.
JSON only, as short as this: {"ok":[1,3],"bad":[{"n":2,"why":"<up to 12 words>","quote":"<only for a line of kind unknown or team, or one that says we have none: the code of the listing that shows it wrong>"}],"missed":[],"wrong_subject":false}. Every line you judge stands in "ok" or in "bad".`;
type Verdict = { bad: Map<number, string>; missed: string[]; wrong: boolean };

const parse = (raw: string) => { try { return JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as Record<string, unknown>; } catch { return null; } };

/** The first answer of two: the second try starts only when the first is slow (one bad minute at a provider) or failed. */
const quicker = <T,>(one: () => Promise<T>, after: number, two: () => Promise<T>) => new Promise<T>((done, fail) => {
  let failed = 0, second = false;
  const lost = (e: unknown) => { if (++failed === 2) fail(e); else if (!second) next(); };
  const next = () => { if (second) return; second = true; clearTimeout(t); two().then(done, lost); };
  const t = setTimeout(next, after);
  one().then((x) => { clearTimeout(t); done(x); }, lost);
});

/** An honest "not mentioned" is refused only with proof: the words that do answer it, or the claim the line makes beside it. */
export function proven(quote: string, line: string, data: string): boolean {
  const flat = (t: string) => t.toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim(), q = flat(quote);
  // ("...ask the team" in a rule is what the line does, not an answer to them.)
  if (q.length < 6 || (/فريق|\bteam\b/iu.test(quote) && !flat(line).includes(q))) return false;
  return flat(data).includes(q) || (flat(line).includes(q) && !UNSURE.test(quote));
}
/** "We have no land there, all we have is in Muscat", resting on the list of everything alone: only a listing of ours can show it wrong. */
const noneOnly = (l: Line) => l.k === "fact" && NOTHING.test(l.t) && l.s.includes("ALL") && l.s.every((id) => id === "ALL" || id === "YOU") && !/\d/.test(l.t);
const DENIED_KINDS: [RegExp, RegExp][] = [[/شق[ةه]|شقق|\b(?:flat|apartment)s?\b/iu, /apartment|flat/i], [/فيل[اه]|فلل|فيلات|\bvillas?\b/iu, /villa/i], [/محل|\bshops?\b/iu, /shop|commercial|showroom/i], [/مكتب|مكاتب|\boffices?\b/iu, /office/i], [/(?<![\p{L}])(?:ال)?(?:[أا]رض|[أا]راضي)(?![\p{L}])|\b(?:land|plot)s?\b/iu, /land|plot/i],
  [/مزرع[ةه]|مزارع|\bfarms?\b/iu, /farm/i], [/بناي[ةه]|بنايات|عمار[ةه]|\bbuildings?\b/iu, /building/i], [/مخزن|مخازن|مستودع|\bwarehouses?\b/iu, /warehouse/i], [/بيت|بيوت|منزل|منازل|\bhouses?\b/iu, /house|villa/i], [/تجاري|\bcommercial\b/iu, /shop|commercial|showroom|office/i], [/(?<![\p{L}])(?:ال)?غرف[ةه]?(?![\p{L}])|\brooms?\b/iu, /room/i]];
const WILAYAT: [RegExp, RegExp][] = [[/بوشر/u, /baw?shar|bausher|bousher/i], [/سيب/u, /seeb/i], [/مطرح/u, /mu?ttrah|mutrah/i], [/عامرات/u, /am[ei]rat/i], [/قريات/u, /quri?y+at/i]];
/** "بثلاث غرف", "3 bedrooms", "غرفتين": how many bedrooms are spoken of. */
export function bedsIn(t: string): { n: number; more: boolean } | null {
  const m = /([\p{L}\d]+)[\s-]*(?:غرف[ةه]?|bed ?rooms?|br\b|beds?\b)/iu.exec(LATIN_DIGITS(t)), word = m?.[1].replace(/^(?:ب|ال)(?=[\p{L}]{3})/u, "") ?? "";
  const n = /غرفتين|غرفتان/u.test(t) ? 2 : /^\d+$/.test(word) ? Number(word) : word ? numbersInWords(word)[0] : undefined;
  return n ? { n, more: /أو أكثر|او اكثر|وأكثر|وفوق|or more|\+/iu.test(t) } : null;
}
/** Does this listing of ours show "we have no land for sale in Barka" wrong? A villa in Bawshar doesn't: kind, sale or rent, and place all have to fit. */
export function showsWrong(line: string, what: string, /** its "bedrooms: 2; …" */ rooms = ""): boolean {
  const flat = (t: string) => t.toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/[^\p{L}\d]+/gu, " ");
  const at = NOTHING.exec(line); if (!at) return true;
  const after = line.slice(at.index), end = after.search(/[،,.؛;\n]|\s(?:بس|لكن|but)\s/u), denied = end < 0 ? after : after.slice(0, end), rest = `${line.slice(0, at.index)} ${end < 0 ? "" : after.slice(end)}`.replace(/(?<![\p{L}])بس(?=\s+(?:عندنا|في(?:ه|ها)?|متوفر|موجود|أقدر|اقدر))|(?<![\p{L}])لل[\p{L}]+(?:\s+(?:و|أو\s+)(?:ال|لل)?[\p{L}]+)?\s+(?:فقط|بس)|\b(?:women|men|famil(?:y|ies)|students?)(?: \w+){0,3} only\b|\bonly for (?:\w+ ){0,4}(?:women|famil(?:y|ies)|students?)\b/giu, " ").replace(/(?<![\p{L}])ولا(?![\p{L}])[^،,.\n]*|\bnor\b[^,.\n]*/giu, " ").replace(/كل\s+(?:ال)?(?:شقق|فلل|غرف|محلات|مكاتب|[أا]راضي)|\ball (?:the|our) (?:flats|apartments|villas|rooms|shops|offices)\b/giu, " ");
  const kind = /^[^,(]*/.exec(what)![0].replace(/\bfor (?:sale|rent).*/i, ""), named = (t: string) => { const k = DENIED_KINDS.filter(([re]) => re.test(t)); return k.length > 1 ? k.filter(([, en]) => !en.test("room")) : k; };
  const kinds = /(?<![\p{L}])غير(?:ها|هم|ه)?(?![\p{L}])|\b(?:other|else)\b/iu.test(denied) && !named(denied).length ? named(line) : named(denied), sale = /للبيع|شراء|\b(?:for sale|to buy)\b/iu.test(denied), rent = /لل?[إا]يجار|\b(?:for rent|to rent)\b/iu.test(denied);
  // ("...all we have are flats": wrong when this one is no flat.)
  const others = named(rest), wrongRest = /كل(?:ها|هم)?(?![\p{L}])|(?<![\p{L}])(?:فقط|بس)(?![\p{L}])|\b(?:all|only)\b/iu.test(rest) && others.length > 0 && !others.some(([, en]) => en.test(kind));
  if (kinds.length && !kinds.some(([, en]) => en.test(kind))) return wrongRest;
  // ("No flat with three bedrooms": one with two doesn't show it wrong.)
  const beds = bedsIn(denied), has = Number(/bedrooms: (\d+)/.exec(rooms)?.[1] ?? NaN);
  if (beds && !Number.isNaN(has) && (beds.more ? has < beds.n : has !== beds.n)) return wrongRest;
  if (sale !== rent && !new RegExp(sale ? "for sale" : "for rent", "i").test(what)) return wrongRest;
  const place = /(?:(?<![\p{L}])في\s+|\bin\s+)(?!(?:أي|اي|ال?قائم|موقع|الوقت|هذا|ميزاني|حدود|any\b|our\b|the list|stock)|(?:محافظة\s+)?(?:مسقط|عمان)|muscat|oman)([^\n]+)/iu.exec(denied)?.[1];
  if (!place) return true;
  const here = flat(place), names = flat(/area: ([^]*?)(?:\. |$)/.exec(what)?.[1] ?? "").split(" ").map((w) => w.replace(/^ال/, "")).filter((w) => w.length >= 3 && !/^(?:مدينه|city|area|wilayat|not|stated|the)$/.test(w));
  return names.some((w) => here.includes(/[a-z]/.test(w) ? w.slice(0, 5) : w)) || WILAYAT.some(([ar, en]) => (ar.test(place) || en.test(place)) && (ar.test(what) || en.test(what))) || wrongRest;
}
/** The reader refuses "none in Ghubra, but there is a room in Khoudh, for women only" for what the list and the listing do say: it is right, so it stays. */
export function rightAfterAll(l: Line, why: string, by: Map<string, Source>): boolean {
  if (l.k !== "fact" || !l.s.length || l.s.some((id) => !by.has(id))) return false;
  const whats = [...by.values()].filter((s) => /^[A-Z]{2,6}-\d+\.what$/.test(s.id)), who = l.s.filter((id) => id.endsWith(".who")).map((id) => by.get(id)!.text).join(" ");
  const about = why.replace(/\b(?:line|says?|said|adds?|also|but|while|the|that|a|an|and|in|is|are|not|there|has|have|which|source|sources|its|for|to|of|stated|given|supported|mentioned|customer|claims?|all|we|our)\b/giu, " ").split(/[,;.،؛]|\bbut\b|\bwhile\b|\bwhich\b/iu).map((c) => c.trim()).filter((c) => /\p{L}{3}/u.test(c));
  const at = NOTHING.exec(l.t), denied = at ? /^[^،,.؛;\n]*/.exec(l.t.slice(at.index))![0] : "", none = !!at && whats.length > 0 && !/ميزاني|بحدود|[أا]قل|تحت|\b(?:under|below|budget)\b/iu.test(denied) && !whats.some((s) => showsWrong(l.t, s.text, by.get(s.id.replace(/what$/, "rooms"))?.text));
  const audience = !!who && /(?:طالبات|موظفات|عوائل|عوايل|بنات|نساء)/u.test(l.t) && [...l.t.matchAll(/(?:طالبات|موظفات|عوائل|بنات|نساء|طلاب|عزاب)/gu)].every((m) => who.includes(m[0]));
  // (A sum the system itself worked out, called "not in its sources".)
  const total = l.calc ? sum(l.calc) : NaN, summed = !Number.isNaN(total) && numbersIn(l.calc!).every((n) => [1, 2, 12, 100].includes(n) || l.s.some((id) => numbersIn(`${by.get(id)!.text} ${by.get(id)!.value ?? ""}`).includes(n)));
  if (summed && /\b(?:not|no|un\w+)\b[^.]{0,30}\b(?:sources?|stated|supported|given|listed)\b|\bunsupported\b|calculat|arithmetic/iu.test(why) && numbersIn(why).some((n) => Math.abs(n - total) <= Math.max(0.51, total * 0.02)) && !/wrong|incorrect|should be/iu.test(why)) return true;
  return about.length > 0 && (none || audience) && about.every((c) => (audience && /only|condition|restrict|women|female|student|employee|famil|audience|فقط|طالب|موظف|عوائل/iu.test(c)) || (none && /\b(?:no|none|nothing|without)\b|ما عندنا|ما شي|لا يوجد/iu.test(why) && !/\d{2}|price|omr|cost|furnish|distance|\bkm\b|size|link|floor|pool|parking|wom[ae]n|female|student|employee|famil|سعر|مؤثث|مساف|طالب|موظف|عوائل/iu.test(c.replace(/\b[A-Z]{2,6}-\d+\b/g, ""))));
}
/** "تم حجز موعدك" about a viewing that stands in the calendar already: that is a fact of the calendar, not work of this turn. */
export function alreadyBooked(lines: Line[], by: Map<string, Source>, okTools: Set<string>): Line[] {
  const theirs = [...by.keys()].filter((id) => /^B[1-9]\d*$/.test(id));
  if (!theirs.length || [...okTools].some((id) => /^(?:book|move|cancel|request)_viewing/.test(by.get(id)?.text ?? ""))) return lines;
  return lines.map((l) => (l.k === "done" && !l.s.some((id) => okTools.has(id)) && /حجز|محجوز|موعد|\b(?:booked|viewing|appointment)\b/iu.test(l.t) && !/[إا]لغ|نقل|غير|\b(?:cancel|move|chang)/iu.test(l.t) ? { ...l, k: "fact" as const, s: [...new Set([...l.s.filter((id) => by.has(id)), ...theirs])] } : l));
}
/** The form for owners is with them already, and this message asks nothing about it. */
export function formAgain(latest: string, lines: Line[], by: Map<string, Source>, before: string[]): string[] {
  const form = /\/market-my-property(?!\/agreement)/;
  return before.some((t) => form.test(t)) && lines.some((l) => form.test(filled(l, by))) && !/رابط|لينك|الموقع|نموذج|استمار|طلب|شترك|سج[ّ]?ل|تصوير|درون|سو[ّ]?ق|باق|بيع|[أا][أؤاو]?جر|عقاري|\b(?:link|form|page|website|order|apply|shoot|drone|market|package|sell|list)\b/iu.test(latest) ? ["the form's link is with them already and they don't ask about it: leave it out, answer just what they say now"] : [];
}
/** Our own account is asked for: a property's reel or post is not it. */
export function notOurAccount(latest: string, lines: Line[], by: Map<string, Source>): string[] {
  if (!/(?:حساب|صفح[ةه]|\b(?:account|profile|page|handle)\b)/iu.test(latest) || !/[إا]نست|instagram|\binsta\b|تيك|tiktok|فيس|facebook|سناب|snap/iu.test(latest)) return [];
  return lines.some((l) => /instagram\.com\/(?:p|reel|tv)\/|youtu/iu.test(filled(l, by))) ? ["they ask for our own account: posts and videos of properties are not it, leave them out; if our rules give no account, that is \"unknown\" with the topic \"our Instagram account\""] : [];
}
/** They named what they can pay, and a dearer property is offered without a word on it. */
export function dearer(latest: string, lines: Line[], by: Map<string, Source>): string[] {
  const m = /(?:ميزاني[\p{L}]*|حدود|[أا]قصى|لين|لحد|[أا]قل من|عندي|budget|under|up to|around|about|max(?:imum)?|below)[^\d\n؟?.]{0,18}(\d[\d,]*(?:\.\d+)?)\s*(ألف|الف|آلاف|k\b|thousand)?/iu.exec(LATIN_DIGITS(latest));
  const pay = m ? Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1) : 0;
  if (pay < 50) return [];
  const text = lines.map((l) => filled(l, by)).join("\n");
  if (/[أا]على|[أا]غلى|فوق|[أا]كثر من|[أا]زيد|يزيد|زياد[ةه]|يتجاوز|ما عندنا|ما شي|مافي|ما في|\b(?:above|over|more than|higher|exceeds?|beyond|don'?t have|nothing|no)\b/iu.test(text)) return [];
  return [...new Set(lines.filter((l) => l.k === "fact").flatMap((l) => sourcesOf(l, by).filter((s) => /\.(?:price|link)$/.test(s.id)).map((s) => s.code!)))].filter((c) => Number(/OMR (\d+(?:\.\d+)?)/.exec(by.get(`${c}.price`)?.text ?? "")?.[1] ?? 0) > pay * 1.02 && !by.has(`${c}.rent`)).map((c) => `${c} costs more than the ${pay} they named: say plainly that it is above their budget and that nothing is within it, if that is so`).slice(0, 1);
}
/** They look for somewhere to live: a shop is nothing for them. */
export function notAHome(latest: string, lines: Line[], by: Map<string, Source>): string[] {
  if (!/(?<![\p{L}])(?:ال|لل|ل)?(?:سكن|[أا]سكن|نسكن|يسكن|[أا]عيش|نعيش)(?![\p{L}])|\b(?:to live|living in|accommodation|a home|place to stay)\b/iu.test(latest) || /محل|مكتب|تجاري|مشروع|مستودع|\b(?:shop|office|commercial|business)\b/iu.test(latest)) return [];
  if (lines.some((l) => (l.k === "talk" || l.k === "fact") && !l.s.some((id) => /^(?:ALL|X\d)/.test(id)) && /(?<![\p{L}])(?:ال|و)?محل(?:ات|ين)?(?![\p{L}])|مساح[ةه] تجاري|\b(?:shops?|commercial space)\b/iu.test(l.t))) return ["they look for a place to live: say nothing of shops or commercial space"];
  return [...new Set(lines.filter((l) => l.k === "fact").flatMap((l) => sourcesOf(l, by).filter((s) => s.code && /\.(?:price|link|size)$/.test(s.id)).map((s) => s.code!)))].filter((c) => /^(?:shop|commercial|office|showroom|warehouse|land|farm)/i.test(by.get(`${c}.what`)?.text ?? "")).map((c) => `they look for a place to live: ${c} is none, leave it out`);
}
/** Their link doesn't open, and the reply holds neither the link nor a word to the team. */
export function linkDead(latest: string, lines: Line[], by: Map<string, Source>): string[] {
  if (!/(?:رابط|روابط|لينك|صفح[ةه]|\b(?:link|page|url)\b)/iu.test(latest) || !/(?<![\p{L}])(?:ما|مو|مب|مش)\s*(?:ي|ت|راضي\s+ي)?(?:فتح|شتغل|شغال|طلع|ضبط)|خرب|(?:\bnot|n't)\s+(?:\w+\s+)?(?:open|work|load)|\bbroken\b|\bdead\b/iu.test(latest)) return [];
  return lines.some((l) => l.k === "team" || l.k === "unknown" || /https?:/.test(filled(l, by))) ? [] : ["the link they say doesn't open: say sorry, send it once more in the message ({…link}), and tell them its main facts here in words"];
}
/** Reads each line next to its own sources. Null when the check could not run. */
async function readBy(lines: Line[], by: Map<string, Source>, input: Pick<SourcedInput, "rules" | "turns" | "latest" | "taught">, deps: Pick<SourcedDeps, "ask" | "model">, only?: Set<number>): Promise<Verdict | null> {
  const codes = [...new Set(lines.flatMap((l) => sourcesOf(l, by).map((s) => s.code)).filter((c): c is string => !!c))];
  const unknown = lines.some((l) => l.k === "unknown");
  const body = lines.map((l, i) => !l.t.trim() ? "" : only && !only.has(i) ? `[${i + 1}] (checked) ${filled(l, by)}` : `[${i + 1}] (${l.k}) ${filled(l, by)}\n${[...sourcesOf(l, by), ...((NOTHING.test(l.t) || COUNTS.test(l.t)) && !l.s.includes("ALL") && by.has("ALL") ? [by.get("ALL")!] : [])].map((s) => `    · ${s.code ? `${s.code}: ` : ""}${s.text}${s.value ? ` = ${s.value}` : ""}`).join("\n") || "    · (no source)"}${l.calc ? `\n    · worked out: ${l.calc} = ${sum(l.calc)}` : ""}`).filter(Boolean).join("\n");
  const data = unknown ? `\n\nPROPERTY'S FULL DATA:\n${[...by.values()].filter((s) => s.code && codes.includes(s.code)).map((s) => `${s.code}: ${s.text}`).join("\n").slice(0, 14_000)}\n\nOUR RULES:\n${input.rules.slice(0, 14_000)}` : "";
  const chat = input.turns.slice(-7).map((t) => `${t.role === "user" ? "Customer" : "We"}: ${t.content.slice(0, 700)}`).join("\n");
  const read = () => deps.ask({ model: deps.model, messages: [{ role: "system", content: CHECK }, { role: "user", content: `CHAT:\n${chat}\n\nLATEST MESSAGE: ${input.latest}${data}\n\nMESSAGE LINES:\n${body}` }], max_tokens: 1_200, temperature: 0,
    reasoning: { enabled: false }, response_format: { type: "json_object" }, provider: { require_parameters: false } });
  for (let n = 0; n < 2; n++) {
    const res = await Promise.race([quicker(read, 2_500, read).catch(() => undefined), new Promise<undefined>((r) => setTimeout(() => r(undefined), 10_000))]);
    const o = parse(res?.choices?.[0]?.message?.content ?? "");
    if (!Array.isArray(o?.lines) && !Array.isArray(o?.bad)) continue;
    const bad = new Map<number, string>();
    for (const x of [...(Array.isArray(o!.lines) ? o!.lines : []), ...(Array.isArray(o!.bad) ? o!.bad.map((b) => ({ ...(typeof b === "object" ? b : { n: b }), ok: false })) : [])] as { n?: unknown; ok?: unknown; why?: unknown; quote?: unknown }[]) { const i = Number(x.n) - 1; if (x.ok === false && lines[i]?.t.trim() && (!only || only.has(i)) && ((lines[i].k !== "unknown" && lines[i].k !== "team") || proven(String(x.quote ?? ""), filled(lines[i], by), data)) && !(noneOnly(lines[i]) && !(`${x.quote ?? ""} ${x.why ?? ""}`.match(/[A-Z]{2,6}-\d+/g) ?? []).some((c) => by.has(`${c}.what`) && showsWrong(lines[i].t, by.get(`${c}.what`)!.text))) && !rightAfterAll(lines[i], String(x.why ?? ""), by)) bad.set(i, String(x.why ?? "not in its sources").slice(0, 160)); }
    return { bad, missed: (Array.isArray(o!.missed) ? o!.missed : []).map((x) => String(x).slice(0, 120)).filter(Boolean).slice(0, 5), wrong: o!.wrong_subject === true };
  }
  return null;
}

const RULES_CHECK = `A real-estate company's management wrote rules for how its WhatsApp assistant answers customers. You get the rules, the chat, the reply about to be sent and all we know about the properties in it.
For each rule ask: does it clearly apply to the customer's LATEST message? If so, does the reply do what it says? Report only rules that clearly apply and are clearly not followed.
- "Ask X first": the reply is that question; not reported when the customer already told X.
- "All the details in one message": the reply about the property holds every fact of its data a customer would want (price, rooms or size, furnishing, what is included or not, contract and payment, for whom, place). Not for a reply that offers several properties at once, for one narrow question ("how much is it?"), or when the chat gave those details already.
- "Send the videos (or another link) with it": the links are in the reply, if the data has them and the chat has not had them yet.
- How it should look (points, emoji, one thing per line): judge the reply as it stands, and only when it describes a property.
- Kindness, tone, greeting, language, and what to do with photos: never reported.
- A rule that needs something the data doesn't have: not reported.
JSON only: {"broken":[{"rule":<number>,"do":"<what to add or change, up to 40 words, naming the facts or links left out>"}]}, with an empty list when all is well.`;
/** What management taught, held against the reply on its own: beside the reading of the facts it was often overlooked. */
async function rulesBroken(lines: Line[], by: Map<string, Source>, input: Pick<SourcedInput, "turns" | "latest" | "taught">, deps: Pick<SourcedDeps, "ask" | "model">): Promise<string[]> {
  const rules = (input.taught ?? []).filter((r) => !MANNERS.test(r) || TELLS_WHAT.test(r));
  if (!rules.length) return [];
  const codes = [...new Set(lines.flatMap((l) => sourcesOf(l, by).map((s) => s.code)).filter((c): c is string => !!c))].slice(0, 6);
  const chat = input.turns.slice(-7).map((t) => `${t.role === "user" ? "Customer" : "We"}: ${t.content.slice(0, 900)}`).join("\n");
  const data = codes.map((c) => [...by.values()].filter((s) => s.code === c && !s.quiet).map((s) => `${c}: ${s.text}${s.value ? ` = ${s.value}` : ""}`).join("\n").slice(0, 5_000)).join("\n").slice(0, 12_000);
  const res = await Promise.race([deps.ask({ model: deps.model, messages: [{ role: "system", content: RULES_CHECK }, { role: "user", content: `RULES:\n${rules.map((r, i) => `${i + 1}. ${r}`).join("\n")}\n\nCHAT:\n${chat}\n\nLATEST MESSAGE: ${input.latest}\n\nWHAT WE KNOW:\n${data || "(no property in the reply)"}\n\nREPLY:\n${lines.map((l) => filled(l, by)).join("\n")}` }], max_tokens: 400, temperature: 0,
    reasoning: { enabled: false }, response_format: { type: "json_object" }, provider: { require_parameters: false } }).catch(() => undefined), new Promise<undefined>((r) => setTimeout(() => r(undefined), 5_000))]);
  const broken = parse(res?.choices?.[0]?.message?.content ?? "")?.broken;
  return (Array.isArray(broken) ? broken as { rule?: unknown; do?: unknown }[] : []).filter((x) => rules[Number(x?.rule) - 1]).slice(0, 3).map((x) => `management's rule "${rules[Number(x.rule) - 1].slice(0, 160)}" is not followed: ${String(x.do ?? "").slice(0, 300)}`);
}
/** Rules on kindness, greeting and language are not checked: they colour every reply. */
const MANNERS = /لطيف|لطف|ودي[ةه]?|راقي|سلام|بالعربي|بالإنجليزي|بالانجليزي|هجومي|أدب|احترام|كصور|\b(?:kind|polite|friendly|greet|arabic|english)\b/iu;
const TELLS_WHAT = /تفاصيل|فيديو[^\n]*(?:مع|أيض|ايض)|روابط[^\n]*(?:مع|أيض|ايض)|اسأله|اسأل|نقاط|يموجي|رتب|\b(?:details|ask them|points|emoji)\b/iu;
/** Two properties are being talked about and the message gives viewing times without a word on which one they are for. */
export function whichVisit(lines: Line[], by: Map<string, Source>, turns: { content: string }[]) {
  const text = lines.map((l) => filled(l, by)).join("\n"), talked = new Set(turns.slice(-5).flatMap((t) => [...t.content.matchAll(/\/properties\/([A-Za-z0-9-]+)/g)].map((m) => m[1].toUpperCase())));
  if (talked.size < 2 || !/(?<!\d)\d{1,2}:\d{2}|(?<!\d)\d{1,2}\s*(?:ال)?(?:ظهر|عصر|صبح|صباح|مسا|مغرب|عشا|ليل)|(?<![\p{L}])(?:ال)?ساع[ةه]\s*\d|(?<!\d)\d{1,2}\s?(?:am|pm)\b/iu.test(LATIN_DIGITS(text)) || !lines.some((l) => sourcesOf(l, by).some((s) => /^(V\d|D\d|X\d|BOOKED)/.test(s.id)))) return [];
  if (/[A-Z]{2,6}-\d{3,}/.test(text) || /(?<![\p{L}])(?:و|ل|ب|ال|لل|بال)*(?:شق[ةه]|فيلا|محل|غرف[ةه]|أرض|ارض|مكتب|مساح[ةه]|عمار[ةه]|بناي[ةه])(?![\p{L}])|\b(?:flat|apartment|villa|shop|room|land|office|space|building)\b/iu.test(text)) return [];
  return ["which property the viewing times are for: two are being talked about, so name it"];
}
/** A short answer to our own question ("for rent", "Al Khoudh") brings no reason to send the very same listings once more. */
export function sameAgain(lines: Line[], by: Map<string, Source>, turns: { role: string; content: string }[], latest: string) {
  const last = turns.filter((t) => t.role === "assistant").slice(-2).map((t) => t.content).join("\n"), had = new Set([...last.matchAll(/\/properties\/([A-Za-z0-9-]+)/g)].map((m) => m[1].toUpperCase()));
  if (had.size < 2 || latest.trim().split(/\s+/).length > 3 || /[؟?]/.test(latest) || /(?<![\p{L}])(?:كل|كلها|كلهم|[أا]?عرض\S*|عطني\S*|عطيني|[أا]?رسل\S*|رابط|روابط|صور\S*|تفاصيل|مر[ةه]|ثاني[ةه]?|ايش|ويش|شو|وش)(?![\p{L}])|\b(?:all|list|show|send|links?|photos?|again|details|which|what)\b/iu.test(latest)) return [];
  const now = new Set(lines.filter((l) => l.k === "fact").flatMap((l) => sourcesOf(l, by).filter((s) => /\.(price|link)$/.test(s.id)).map((s) => s.code!.toUpperCase())));
  return now.size >= 2 && [...now].every((c) => had.has(c)) ? ["your last messages already showed these very listings: don't send them again; say in one line what their answer means for them, then the next step"] : [];
}
/** "What will you open there?", asked in our last message and not answered: asking it once more reads as if nobody listens. */
export function askedBefore(text: string, turns: { role: string; content: string }[], latest: string) {
  if (/[؟?]/.test(latest)) return [];
  const words = (t: string) => new Set(t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 2));
  const asks = (t: string) => (t.replace(/https?:\S+/g, " ").match(/[^\n؟?.!]+[؟?]|(?<![\p{L}])(?:قول لي|خبرني|tell me)(?![\p{L}])[^\n؟?.!]+/giu) ?? []).filter((q) => /(?<![\p{L}])(?:قول لي|خبرني|tell me)(?![\p{L}])|(?<![\p{L}])(?:[اإ]يش|ويش|شو|كم|[أا]ي|وين|متى|كيف)(?![\p{L}])|\b(?:what|which|where|how|when)\b/iu.test(q) && !/(موعد|وقت|واحد يناسب|معاين|viewing|time|suits)/iu.test(q));
  const last = turns.filter((t) => t.role === "assistant").slice(-2), had = last.map((t) => asks(t.content));
  const again = asks(text).find((q) => { const a = words(q); return a.size >= 3 && had.length === 2 && had.every((qs) => qs.some((h) => { const b = words(h), both = [...a].filter((w) => b.has(w)).length; return both / Math.min(a.size, b.size) >= 0.7; })); });
  return again ? [`"${again.trim().slice(0, 80)}" was asked in our last two messages and they did not answer it: don't ask it again, take the next step without it (offer photos or a viewing)`] : [];
}
/** A draft judged: what code sees, then what the reader sees. One reading can be wrong as well: a line it refuses is read once more
 * on its own, and only two refusals count. */
export async function judge(lines: Line[], by: Map<string, Source>, okTools: Set<string>, input: Pick<SourcedInput, "rules" | "turns" | "latest" | "taught">, deps: Pick<SourcedDeps, "ask" | "model">, guard: string[] = [], /** the lines that are new; the others were judged before */ only?: Set<number>) {
  const theirs = input.turns.filter((t) => t.role === "user").map((t) => t.content).join("\n");
  const bad = new Map<number, string>();
  lines.forEach((l, i) => { const f = lineFault(l, by, okTools, theirs); if (f) bad.set(i, f); });
  // "It isn't mentioned" as a passing remark, or "shall I ask?": the customer is told it is asked, and it really is.
  if (!lines.some((l) => l.k === "unknown" || l.k === "team")) lines.forEach((l, i) => { if (!bad.has(i) && NO_WORD.test(l.t) && !HOLE_ONE.test(l.t) && !/[؟?]/.test(l.t) && sourcesOf(l, by).some((s) => s.code)) bad.set(i, "says it isn't mentioned: that is \"unknown\" with its topic: say it isn't mentioned and that you've asked the team (it is asked for you); don't offer to ask"); });
  // ...and "I'll check with the team" is only said when the team is really asked.
  if (!lines.some((l) => l.k === "unknown" || l.k === "team") && ![...okTools].some((id) => /^(ask_team|handover)/.test(by.get(id)?.text ?? ""))) lines.forEach((l, i) => { if (!bad.has(i) && TELLS_ASK.test(l.t) && !/[؟?]|(?<![\p{L}])(?:إذا|اذا|لو)(?![\p{L}])|\bif\b/iu.test(l.t)) bad.set(i, "says the team is asked, but nothing goes to them: make it \"unknown\" (or \"team\") with its topic if they must be asked, else leave it out"); });
  // ...nor "let me look, I'll come back to you": nothing runs after this message.
  if (by.has("ALL") && !lines.some((l) => l.k === "unknown" || l.k === "team")) lines.forEach((l, i) => { if (!bad.has(i) && LATER.test(l.t)) bad.set(i, "promises to look and come back, but nothing runs after this message: look it up now with the tool (viewing_times for a viewing) and write what you found, ask which property if it isn't clear, or make it \"unknown\" with its topic"); });
  // ...nor is it said that somebody will write or call when nobody was told.
  if (by.has("ALL") && !lines.some((l) => l.k === "unknown" || l.k === "team") && ![...okTools].some((id) => /^(?:ask_team|handover|book_viewing|request_viewing|cancel_viewing|move_viewing|save_request)/.test(by.get(id)?.text ?? ""))) lines.forEach((l, i) => { if (!bad.has(i) && WILL_CONTACT.test(l.t.replace(/(?:[يت]ر(?:جع|د)(?:ون|وا)?|[يت]عيد(?:ون|وا)?)\s+(?:لكم?|عليك)\s+(?:ال)?(?:شيك|مبلغ|فلوس)[\p{L}]*/gu, " ")) && !/[؟?]|(?<![\p{L}])(?:إذا|اذا|لو|لما)(?![\p{L}])|\b(?:if|when|once)\b/iu.test(l.t) && !sourcesOf(l, by).some((s) => WILL_CONTACT.test(s.text))) bad.set(i, "says somebody will write to them, but nobody was told: make it \"team\" with what the team should know (it is passed on for you)"); });
  const [v, rules] = await Promise.all([readBy(lines, by, input, deps, only), rulesBroken(lines, by, input, deps)]), which = whichVisit(lines, by, input.turns);
  if (!v) { guard.push("line check did not run"); return { bad, missed: [...which, ...rules] }; }
  const doubt = new Set([...v.bad.keys()].filter((i) => !bad.has(i)));
  if (doubt.size) { const again = await readBy(lines, by, input, deps, doubt); for (const i of doubt) if (!again || again.bad.has(i)) bad.set(i, again?.bad.get(i) ?? v.bad.get(i)!); }
  return { bad, missed: [...v.missed, ...which, ...rules, ...sameAgain(lines, by, input.turns, input.latest), ...askedBefore(lines.map((l) => filled(l, by)).join("\n"), input.turns, input.latest), ...(v.wrong ? ["they mean something else now: read their latest message again"] : [])] };
}
/** The lines after a repair ({"fix":[{"n":2,…}]}): line n written again, n + 0.5 a new line after it, an empty text takes it away. */
export function fixLines(raw: string, base: Line[]): { lines: Line[]; changed: Set<number> } | null {
  const o = parse(raw) as { fix?: unknown } | null;
  if (!Array.isArray(o?.fix)) return null;
  const at = new Map<number, Line | null>(base.map((l, i) => [i + 1, l])), fresh = new Set<Line>();
  for (const x of o.fix as Record<string, unknown>[]) {
    const n = Number(x?.n);
    if (!Number.isFinite(n) || n < 0) return null;
    if (!String(x.t ?? "").trim()) { at.set(n, null); continue; }
    const l = readLines(JSON.stringify({ lines: [x] }))![0];
    let k = Number.isInteger(n) && fresh.has(at.get(n) as Line) ? n + 0.5 : n;
    while (fresh.has(at.get(k) as Line)) k += 0.01;
    at.set(k, l); fresh.add(l);
  }
  const lines = [...at].sort((a, b) => a[0] - b[0]).map((x) => x[1]).filter((x): x is Line => !!x);
  return lines.some((l) => l.t.trim()) ? { lines, changed: new Set(lines.flatMap((l, i) => (fresh.has(l) ? [i] : []))) } : null;
}
const FIX = `(system) Not sent yet; they have not seen it. Correct only what is wrong and leave the rest: {"fix":[{"n":<line number>,"t":"…","k":"…","s":[…]}]} with just the lines that change ("t":"" takes a line away, n 3.5 is a new line after line 3), in the same natural tone, never mentioning a correction. Use a tool first only when one is needed.`;
/** What the writer is told about a draft that can't go out. */
export const refusal = (lines: Line[], bad: Map<number, string>, missed: string[], /** only the wrong lines again */ short = false) => `${short ? `${FIX}\nYour lines: ${lines.map((l, i) => (l.t.trim() ? `${i + 1}) ${l.t.slice(0, 60)}` : "")).filter(Boolean).join(" | ")}` : "(system) Not sent yet; they have not seen it. Write the whole message again in the same JSON, as natural as before, and never mention a correction."}${bad.size ? `\nThese lines can't go out:\n${[...bad].map(([i, why]) => `- "${lines[i].t}": ${why}`).join("\n")}\nSay it with the source that does say it, look it up, or make it "unknown" if they asked for it; otherwise leave it out.` : ""}${missed.length ? `\nStill to deal with: ${missed.join("; ")}.` : ""}`;

// ---- The admin's control chat -----------------------------------------------------------------------------------------
/** How the control assistant hands over its answer. */
export const ADMIN_LINES = `HOW TO HAND OVER YOUR ANSWER
Do the work with the tools first. Then hand the answer over as JSON only: {"lines":[{"t":"<one line of the message>","k":"fact","s":["<source id>", …]}, …]}. The admin sees only the lines, one under the other, and they must read like a colleague's text message.
Every line above and every tool result has an id in [brackets]. For each line of the message give "s": the ids it rests on, and "k": "fact" (a figure, a name, a listing, a time, how something works), "talk" (greeting, thanks, a question to the admin, an offer to do something), "done" (something you changed, sent, booked or saved in this turn; "s" is that tool's result) or "unknown" (the system has no answer to what they asked; add "topic").
A figure, name, price, time or link is written exactly as its source has it. A count of a list is the "how many" of that result. A sum of your own: add "calc":"200+175" and write its result. Nothing changed is never "done". What the admin wrote themselves rests on ["YOU"].`;
/** A tool's answer as sources: its own fields, then each entry of its lists. They stay JSON, so nothing the tool said is lost. */
export function resultSources(name: string, out: unknown, n: number): Source[] {
  const list: Source[] = [], plain: Record<string, unknown> = {}, many: Record<string, number> = {};
  const o = Array.isArray(out) ? { list: out } : out && typeof out === "object" ? out as Record<string, unknown> : { answer: out };
  for (const [k, v] of Object.entries(o)) {
    // (A long text is cut into its own lines: one of them can be named, and none is lost.)
    if (typeof v === "string" && v.length > 600) { v.split("\n").filter((x) => /[\p{L}\d]/u.test(x)).slice(0, 120).forEach((x) => list.push({ id: `T${n}.${list.length + 1}`, text: `${k}: ${x.trim()}`.slice(0, 2_500) })); continue; }
    if (!Array.isArray(v)) { plain[k] = v; continue; }
    many[k] = v.length;
    v.slice(0, 60).forEach((x) => list.push({ id: `T${n}.${list.length + 1}`, text: `${k}: ${typeof x === "string" ? x : JSON.stringify(x)}`.slice(0, 2_500) }));
  }
  return [{ id: `T${n}`, text: `${name}: ${JSON.stringify(plain).slice(0, 5_000)}${Object.keys(many).length ? ` how many: ${JSON.stringify(many)}` : ""}` }, ...list];
}
export { linesOf, show };

/** What is asked, short and without our own codes. */
const named = (t: string) => t.replace(/\s*[([]?\b[A-Z]{2,6}-\d+\b[)\]]?/g, "").replace(/[؟?.:]+\s*$/, "").trim();
const ASKED: Record<"ar" | "en", (topic: string) => string> = {
  ar: (t) => `ما عندي معلومة مؤكدة${named(t) ? ` عن ${named(t)}` : ""}، فسألت الفريق وبرد عليك هني إن شاء الله.`,
  en: (t) => `I don't have confirmed information${named(t) ? ` about ${named(t)}` : " on that"}, so I've asked the team and will reply to you here.`,
};

/** A line that is only a greeting. */
const HELLO = /^\s*(?:هلا(?: والله)?|أهلا(?: وسهلا)?|مرحبا|حيّ?اك(?: الله)?)(?:[\s،,!.🙏👋🌿🌟]*(?:وسهلا|(?:و?حيّ?اك|يا هلا|الله|فيك|أخوي|بك)))*[\s،,!.🙏👋🌿🌟]*$/u;
/** ...also before other words ("هلا والله، هذي عقاراتنا"): said once in a chat, or it reads like a machine. */
const HELLO_FIRST = /^\s*(?:(?:هلا(?: والله)?|أهلا(?: وسهلا)?|مرحبا)\s*[،,!.]\s*(?:حيّ?اك الله\s*(?:[،,!.🙏🌿🌟👋]+\s*|$))?|(?:hi|hello)(?: there)?\s*[,!.]\s*(?:welcome\s*(?:[,!.🙏👋]+\s*|$))?)/iu;
const HELLO_THEIRS = /(سلام|مرحبا|هلا|صباح|مساء|كيف (?:الحال|حال|يوم)|علوم|شخبار|[أا]خبارك|\b(?:hi|hello|hey|salam)\b)/i;
/** The lines as one message: a listing's page goes with it the first time it is spoken of, and not again under every reply. */
const HOLE_ONLY = /^\s*\{[^{}]+\}\s*$/;
/** Two links under one property's line: the second is another property nobody named. It gets its own few words. */
const labelled = (lines: Line[], by: Map<string, Source>): Line[] => {
  const only = (l: Line) => /^\{([A-Z]+-\d+)\.link\}$/.exec(l.t.trim())?.[1], ar = lines.some((l) => /[\u0600-\u06FF]{3}/.test(l.t));
  return lines.map((l, i) => {
    // (Standing alone after a blank line, and only a "we have two shops" above names it with others: nobody said which it is.)
    const alone = i > 1 && !lines[i - 1].t.trim() && !(lines[i + 1]?.t.trim() && !only(lines[i + 1]));
    const c = only(l), what = c && by.get(`${c}.what`)?.text, price = c && valueOf(by.get(`${c}.price`));
    if (!c || !what || !price || lines.filter((x) => only(x)).length < 2 || lines.some((x) => x !== l && !only(x) && (x.t.includes(c) || (sourcesOf(x, by).some((s) => s.code === c) && !(alone && new Set(sourcesOf(x, by).map((s) => s.code).filter(Boolean)).size > 1))))) return l;
    const kind = /^([^(]+?)(?: \(([^)]*)\))? for /.exec(what), names = (/area: ([^,.]+)/.exec(what)?.[1] ?? "").split(" / "), area = names.find((n) => /[\u0600-\u06FF]/.test(n) === ar) ?? names[0], k = ar ? /[\u0600-\u06FF][\u0600-\u06FF ]+/.exec(kind?.[2] ?? "")?.[0].trim() ?? "عقار" : kind?.[1];
    const w = by.get(`${c}.who`)?.text, women = !!w && WOMEN.test(w), whom = !w ? "" : women ? (/طالبات/.test(w) && /موظفات/.test(w) ? (ar ? "للطالبات والموظفات فقط" : "female students and working women only") : ar ? "للنساء فقط" : "women only") : ar ? "للعوائل فقط" : "families only";
    return { ...l, t: `${k} ${ar ? "في" : "in"} ${area}${ar ? "، " : ", "}${price}${whom ? ` (${whom})` : ""}\n{${c}.link}`, s: [...new Set([...l.s, `${c}.what`, `${c}.price`])] };
  });
};
export function asMessage(given: Line[], by: Map<string, Source>, before: string[], ask: string): string {
  const lines = labelled(given, by);
  const out: string[] = [], sent = before.join("\n"), last = before.at(-1) ?? "", wantsLink = /(رابط|لينك|الموقع|تفاصيل|link|url|website|details)/i.test(ask);
  const linkOf = (c: string) => by.get(`${c}.link`)?.value;
  // (Named by its code is spoken of too, whatever the line rests on: its viewing times, our rule on offers.)
  const codes = lines.map((l) => (l.k === "unknown" || l.k === "team") ? [...new Set([...filled(l, by).matchAll(/\b[A-Z]{2,6}-\d+\b/g)].map((m) => m[0]).filter((c) => by.has(`${c}.link`)))] : [...new Set([...(l.s.some((x) => /^R\d/.test(x)) ? [] : sourcesOf(l, by).filter((s) => /\.(what|who|price|rent|rooms|size|link|t\d+)$/.test(s.id)).map((s) => s.code!)), ...[...filled(l, by).matchAll(/\b[A-Z]{2,6}-\d+\b/g)].map((m) => m[0]).filter((c) => by.has(`${c}.link`))])]);
  const all = lines.map((l) => filled(l, by)).join("\n"), many = new Set(codes.flat()).size > 1;
  const added = new Set<string>();
  // A page's link that comes before anything was said of the property: it goes under the line that speaks of it.
  const first = lines.findIndex((l) => l.t.trim() && l.k !== "talk"), bare = first < 0 ? undefined : /^\{([A-Z]+-\d+)\.link\}$/.exec(lines[first].t.trim())?.[1];
  if (bare && !codes.slice(0, first).some((x) => x.includes(bare))) {
    const at = codes.findIndex((x, i) => i > first && x.includes(bare) && !HOLE_ONLY.test(lines[i].t));
    if (at > 0) return asMessage([...lines.slice(0, first), ...lines.slice(first + 1, at + 1), lines[first], ...lines.slice(at + 1)], by, before, ask);
  }
  lines.forEach((l, i) => {
    let t = filled(l, by).replace(/[ \t]+/g, " ").replace(/(?<![\p{L}])(حوالي|تقريبًا|تقريبا|about|around|approximately) \1(?![\p{L}])/giu, "$1").trim();
    // (Sent in our last message already, and nobody asks for it: once is enough. A list of several keeps its links.)
    for (const c of codes[i]) { const u = linkOf(c); if (u && !many && !wantsLink && last.includes(u) && t.includes(u)) t = t.replace(u, "").replace(/[^\n]{0,25}[:：]\s*$/, (x) => (/(رابط|تفاصيل|link|here|details)/i.test(x) ? "" : x)).trim(); }
    if (t || !l.t.trim()) out.push(t);
    for (const c of codes[i]) {
      const u = linkOf(c), later = codes.slice(i + 1).some((x) => x.includes(c));
      if (u && !added.has(c) && !later && codes[i].length === 1 && !all.includes(u) && !sent.includes(u) && ((l.k !== "unknown" && l.k !== "team") || filled(l, by).includes(c))) { out.push(u); added.add(c); }
    }
    // "This is its place on the map" goes with the map link, also when the writer forgot it.
    for (const s of sourcesOf(l, by)) if (/\.map$/.test(s.id) && s.value && !all.includes(s.value) && !out.includes(s.value) && (!sent.includes(s.value) || /موقع|مكان|وين|خريط|لوكيشن|\b(?:map|location|where)\b/iu.test(ask))) out.push(s.value);
  });
  // Its viewing times are told, but the page of the property they are for was never sent: under the line that names them.
  if (!codes.flat().length) {
    const at = lines.findIndex((l) => sourcesOf(l, by).some((s) => /^[VD]\d/.test(s.id) && s.code)), c = at < 0 ? undefined : sourcesOf(lines[at], by).find((s) => s.code)!.code, u = c && linkOf(c);
    const line = u ? out.findIndex((t) => t && t === filled(lines[at], by).replace(/[ \t]+/g, " ").trim()) : -1;
    if (u && line >= 0 && !all.includes(u) && !sent.includes(u)) out.splice(/^\s*(?:\d{1,2}[.)]\s*)?\{/.test(lines[at].t) ? line : line + 1, 0, u);
  }
  // "Here it is on the map:" with nothing under it says nothing: it goes. A list that lost a line is counted again.
  // ("… and cheque no. 12." and nothing on what it is for: the policy's own words finish it.)
  if ([...by.values()].some((s) => TWELFTH_DAMAGE.test(s.text)) && !/تلف|damage/iu.test(out.join("\n"))) out.forEach((t, i) => { out[i] = t.replace(/(شيك (?:إضافي )?رقم (?:12|١٢))(?=\s*(?:[.،]|$))/gmu, "$1 للتلف عند الخروج").replace(/(\bcheque (?:no\.?|number|#)? ?12)(?=\s*(?:[.,]|$))/gimu, "$1 against damage"); });
  const kept = out.filter((t, i) => !(/(?:موقع|خريط|لوكيشن|رابط|\bmap\b|\blink\b|location)[^\n]*[:：👇]\s*$/iu.test(t) && !/https?:/.test(t) && !/https?:/.test(out.slice(i + 1).find((x) => x.trim()) ?? "")));
  // A line of a list standing alone that comes again in the list itself; a greeting they already had.
  // (After a correction half of a line can come twice: what the line above says word for word is not said again.)
  const words = (t: string) => t.replace(/https?:\S+/g, "").replace(/[^\p{L}\d]+/gu, " ").trim();
  for (let i = kept.length - 1; i > 0; i--) if (words(kept[i]).length >= 25 && !/https?:/.test(kept[i]) && kept.slice(0, i).some((t) => words(t).includes(words(kept[i])))) kept.splice(i, 1);
  const item = (t?: string) => /^\s*\d{1,2}[.)]\s/.test(t ?? "");
  for (let i = kept.length - 1; i >= 0; i--) if (item(kept[i]) && !item(kept[i - 1]) && !item(kept[i + 1]) && kept.filter((t) => t.trim() === kept[i].trim()).length > 1) kept.splice(i, 1);
  if (before.length && kept.length && !HELLO_THEIRS.test(ask)) {
    if (kept.length > 1 && HELLO.test(kept[0])) kept.splice(0, 1);
    else { const t = kept[0].replace(HELLO_FIRST, ""); if (t !== kept[0] && /[\p{L}]{2}/u.test(t)) kept[0] = t.replace(/^[a-z]/, (x) => x.toUpperCase()); else if (!t.trim() && kept.length > 1) kept.splice(0, 1); }
  }
  // "They are all on this page 👇", some words, and only then the page: the page comes first.
  for (let i = 0; i < kept.length - 1; i++) if (/👇\s*$/u.test(kept[i]) && /(?:صفح|رابط|صور|فيديو|\b(?:page|link|photos?|videos?)\b)/iu.test(kept[i]) && !/https?:/.test(kept[i]) && !/https?:/.test(kept[i + 1])) { const at = kept.findIndex((t, j) => j > i + 1 && /^\s*https?:\S+\s*$/.test(t)); if (at > 0 && at - i <= 3 && !item(kept[i + 1]) && !kept.slice(i + 1, at).some((t) => !t.trim())) kept.splice(i + 1, 0, ...kept.splice(at, 1)); }
  // ("…, the nearest free times:" and under it "The nearest free times for the villa:": introduced once.)
  for (let i = 0; i < kept.length - 1; i++) { const m = /^(.*\S)\s*[،,.]\s*([^،,.\n]{8,60})[:：]\s*$/u.exec(kept[i]), w = m?.[2].match(/[\p{L}]{4,}/gu) ?? []; if (m && w.length > 1 && /[:：]\s*$/.test(kept[i + 1]) && w.filter((x) => kept[i + 1].includes(x)).length >= 2) kept[i] = `${m[1]}.`; }
  let n = 0;
  const counted = noEcho(kept, before).map((t) => { const m = /^(\s*)(\d{1,2})([.)]\s)/.exec(t); if (!m) return t; n = m[2] === "1" ? 1 : n + 1; return `${m[1]}${n}${t.slice(m[1].length + m[2].length)}`; });
  return counted.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const REGISTERS = /(?<![\p{L}])(?:و?[أاني]*سج[ّ]?ل[\p{L}]*)\s+(?:لك\s+)?(?:ال)?طلب[\p{L}]*|\bregister (?:your|the|a) (?:request|wish)/iu;
/** Said once is enough: the offer to register twice in one message, and the closing offer of our last messages word for word again. */
export function noEcho(list: string[], before: string[]): string[] {
  const plain = (t: string) => t.replace(/[^\p{L}\d]+/gu, " ").trim(), had = new Set(before.slice(-2).flatMap((t) => t.split("\n")).map(plain)), out = [...list];
  const offers = out.map((t, i) => (REGISTERS.test(t) && !/https?:/.test(t) ? i : -1)).filter((i) => i >= 0);
  if (offers.length > 1) for (const i of offers.slice(0, -1)) out[i] = out[i].replace(/(?:^|[،,.]\s*)(?:و|بس\s+)?(?:[إا]ذا|لو|if)(?![\p{L}])(?:(?!(?:^|[،,.]\s*)(?:و|بس\s+)?(?:[إا]ذا|لو|if)(?![\p{L}]))[^\n])*$/iu, (x) => (REGISTERS.test(x) ? "" : x)).trim();
  // (The same offer twice in nearly the same words: the one that asks stays.)
  if (offers.length > 1) { const w = (t: string) => new Set(plain(t).split(" ").filter((x) => x.length > 2)), z = w(out[offers.at(-1)!]); for (const i of offers.slice(0, -1)) { const a = w(out[i]); if (a.size > 3 && [...a].filter((x) => z.has(x)).length >= a.size * 0.75) out[i] = ""; } }
  const said = out.filter((t, i) => t || !list[i].trim());
  for (let i = said.length - 1; i > 0; i--) if (/[؟?]\s*$|^\s*(?:قول لي|خبرني|tell me)(?![\p{L}])/iu.test(said[i]) && /^\s*(?:و?[إا]ذا\s+)?(?:تبا|تبغى|تحب|تريد|حاب|would you like|shall i|do you want|want me)|^\s*(?:قول لي|خبرني|tell me)(?![\p{L}])/iu.test(said[i]) && had.has(plain(said[i])) && said.some((t, j) => j !== i && t.trim())) said.splice(i, 1);
  return said;
}
/** "Not mentioned", and yet its own text has a line with that very word ("a lift can be installed"): that line, to be read again once. */
export function overlooked(lines: Line[], by: Map<string, Source>): string[] {
  const root = (w: string) => w.toLowerCase().replace(/^(?:و|ب|ل)?ال|^لل/u, "").replace(/[ةه]$/u, "").replace(/s$/, "");
  const GENERIC = /^(?:bawshar|bousher|mawaleh|khoudh?|muscat|qurum|seeb|qaboo|madinat|sultan|oman|viewing|visit|appointment|معاين|زيار|موعد|مواعيد|villa|flat|apartment|property|room|shop|space|rent|sale|price|house|place|area|listing|advert|information|available|there|about|فيل|شق|غرف|محل|عقار|[إا]يجار|بيع|سعر|مساح|موقع|منطق|[إا]علان|معلوم|تفاصيل|متوفر|موجود|داخل|بوشر|خوض|موالح|مدين|سلطان|قابوس|مسقط|نوم)/iu;
  const codes = new Set(lines.flatMap((l) => sourcesOf(l, by).map((s) => s.code)).filter(Boolean)), used = new Set(lines.flatMap((l) => l.s));
  return [...new Set(lines.filter((l) => l.k === "unknown").flatMap((l) => (l.topic ?? "").match(/[\p{L}]+/gu) ?? []).map(root).filter((w) => w.length >= 4 && !GENERIC.test(w)))].flatMap((w) => {
    const hits = [...by.values()].filter((s) => s.code && codes.has(s.code) && /\.t\d+$/.test(s.id) && (s.text.match(/[\p{L}]+/gu) ?? []).some((x) => root(x) === w));
    return hits.length && hits.length <= 2 && !hits.some((s) => used.has(s.id)) ? [`you say it isn't mentioned, but {source ${hits[0].id}: ${hits[0].text.slice(0, 160)}} speaks of it: answer from it if it answers them; if it doesn't, hand the line over as it is`] : [];
  }).slice(0, 2);
}

/** The whole reply. Throws when the AI can't be reached (the caller then answers the way it did before). */
export async function sourcedReply(input: SourcedInput, deps: SourcedDeps): Promise<SourcedReply | null> {
  const guard: string[] = [], by = new Map<string, Source>(), add = (list: Source[]) => { for (const s of list) by.set(s.id, s); return list; };
  const rules = linesOf("R", input.rules), guide = linesOf("G", input.guide), near = linesOf("N", input.nearby);
  add(rules.sources); add(guide.sources); add(near.sources);
  const listings = input.listings.map((l) => add(listingSources(l, input.texts[l.code] ?? "", input.lang)));
  const everything = add([{ id: "ALL", text: input.complete ? `These ${input.listings.length} are all the listings we have right now, nothing else: ${input.listings.map((l) => `${l.code} ${l.type} ${String(l.purpose ?? "").split(" ")[0]} in ${((l.areaNames as string[]) ?? [l.area]).join(" / ")}${l.wilayat ? ` (${l.wilayat})` : ""}, OMR ${l.priceOMR}, ${l.bedrooms ?? "?"} bedrooms, ${l.furnished || "furnishing not stated"}`).join("; ")}` : "Only the newest listings are shown here: search before saying we have nothing." }]);
  const mine = add(input.viewings.length ? input.viewings.map((v, i) => ({ id: `B${i + 1}`, text: `the customer's viewing in our calendar: ${v.code}, ${v.say}`, value: v.say })) : [{ id: "B0", text: "the customer has no viewing booked in our calendar" }]);
  const team = add(input.team.map((t, i) => ({ id: `TEAM${i + 1}`, text: `a colleague wrote in this chat: ${t}` })));
  const customer = input.turns.filter((t) => t.role === "user").map((t) => t.content).join("\n");
  add([{ id: "YOU", text: `the customer wrote: ${customer.slice(-3_000)}` }]);
  // A code they name that is none of ours: that is known, not a question for the team.
  const strange = input.complete ? [...new Set(input.latest.toUpperCase().match(/\b[A-Z]{2,6}(?:-[A-Z])?-\d[\w-]*/g) ?? [])].filter((c) => !by.has(`${c}.what`)).slice(0, 3) : [];
  const none = add(strange.map((c, i) => ({ id: `NONE${i + 1}`, text: `we have no property with the code ${c} (whether it ever was ours is not known): say so and ask them to check the code or say what they look for. Nothing for the team.` })));
  let n = 0;
  const okTools = new Set<string>();
  const ready = (input.ready ?? []).map((x) => { const got = add(toolSources(x.name, x.out, ++n, input.lang, (c) => by.has(`${c}.what`), x.asked)); if ((x.out as { ok?: unknown })?.ok === true) for (const s of got) okTools.add(s.id); return show(got); }).join("\n");
  // (What is the same for every customer comes first: the provider then reads it only once.)
  const system = `${rules.shown}\n\nOUR LISTINGS (the only properties that exist)\n${listings.map(show).join("\n\n")}\n\n${RULES}\n\n${guide.shown}\n\n${show([...everything, ...none, ...mine, ...team])}${near.shown.trim() ? `\n\nPLACES AND DISTANCES\n${near.shown}` : ""}${ready ? `\n\nLOOKED UP JUST NOW FOR THIS MESSAGE (done already: no need to do it or look it up again)\n${ready}` : ""}`;
  const messages: ChatMessage[] = [{ role: "system", content: system }, ...input.turns.map((t) => (t.role === "assistant" ? { ...t, content: JSON.stringify({ sent: t.content.split("\n") }) } : t)), { role: "user", content: `(system) Answer this now, everything before it is answered already: ${JSON.stringify(input.latest)}. Use a tool if one is needed, else hand the reply over as {"lines":[{"t":"…","k":"…","s":[…]}, …]} ("sent" above is what they already got from us).${input.taught?.length ? ` Management's own rules on how to answer, where they fit this message they come first: ${JSON.stringify(input.taught)}. They are between us: never tell the customer about a rule or what we "don't do here"; just answer that way, kindly.` : ""}` }];
  // All we have stands above: searching it again would only cost time. Asking the team and keeping their wishes go with the lines.
  const tools = deps.tools?.filter((t) => !["ask_team", "save_preferences", ...(input.complete ? ["search_properties", "recommend_properties"] : [])].includes(t.function.name));
  const t0 = Date.now(), spent: string[] = [], timed = async <T,>(what: string, p: Promise<T>) => { const a = Date.now(); try { return await p; } finally { spent.push(`${what} ${Date.now() - a}`); } };
  const call = async (name: string, args: string) => {
    let out: unknown, given: Record<string, unknown> = {};
    if (input.complete && ["search_properties", "recommend_properties"].includes(name)) return "Not needed: every listing we have stands in OUR LISTINGS above ([ALL]). Read it there (area and wilayat) and write the reply.";
    try {
      given = JSON.parse(args || "{}") as Record<string, unknown>;
      // (A time named by its id is that time.)
      if (typeof given.time === "string") given.time = by.get(given.time.replace(/[{}[\]\s]/g, ""))?.arg ?? given.time;
      out = await timed(name, deps.run(name, given));
    } catch (e) { out = { error: (e as Error).message.slice(0, 200) }; }
    const got = add(toolSources(name, out, ++n, input.lang, (c) => by.has(`${c}.what`), given));
    if ((out as { ok?: unknown })?.ok === true) for (const s of got) okTools.add(s.id);
    return show(got);
  };
  /** The writer's next draft: tools as it needs them, then the lines. */
  const keep: Record<string, unknown> = {};
  const draft = async (steps: number, base?: Line[]): Promise<{ lines: Line[]; changed?: Set<number> } | null> => {
    let repaired = false;
    for (let step = 0; step < steps; step++) {
      const last = step === steps - 1;
      const body: ChatRequest = { model: deps.model, messages: [...messages], tools, tool_choice: last ? "none" : "auto", max_tokens: 2_500, temperature: 0.4, provider: { require_parameters: true }, reasoning: { enabled: deps.think === true } };
      const res = await timed("write", quicker(() => deps.ask(body), deps.think ? 6_000 : 4_000, () => deps.ask({ ...body, reasoning: { enabled: false } })));
      if (res.usage) spent[spent.length - 1] += ` (${res.usage.completion_tokens ?? "?"} tokens, ${res.usage.completion_tokens_details?.reasoning_tokens ?? 0} thinking)`;
      const m = res.choices?.[0]?.message, text = m?.content ?? "", fixed = base && !m?.tool_calls?.length ? fixLines(text, base) : null, lines = m?.tool_calls?.length ? null : fixed?.lines ?? readLines(text);
      const asText = m?.tool_calls?.length || lines ? null : deps.callInText(text), calls = asText ? [asText] : m?.tool_calls ?? [];
      if (calls.length) {
        messages.push({ role: "assistant", content: asText ? null : m?.content ?? null, tool_calls: calls });
        for (const c of calls) messages.push({ role: "tool", tool_call_id: c.id, content: await call(c.function.name, c.function.arguments) });
        continue;
      }
      if (lines) {
        messages.push({ role: "assistant", content: text });
        const save = (parse(text) as { save?: unknown } | null)?.save;
        if (save && typeof save === "object" && !Array.isArray(save)) Object.assign(keep, save);
        const kept = tidy(lines, by), out = deps.trim ? kept.map((l) => ({ ...l, t: l.k === "talk" || l.k === "fact" ? deps.trim!(l.t) : l.t })).filter((l, i) => l.t.trim() || !kept[i].t.trim()) : kept;
        return { lines: withWhom(out.some((l) => l.t.trim()) ? out : kept), changed: out.length === kept.length ? fixed?.changed : undefined };
      }
      if (repaired) return null;
      repaired = true;
      guard.push("not handed over as lines, asked again");
      messages.push({ role: "assistant", content: text || "(empty)" }, { role: "user", content: "(system) Hand that over as the JSON described above, {\"lines\":[…]}, each line with its kind and sources. Nothing else." });
      if (last) steps++;
    }
    return null;
  };
  /** Listings offered for the first time without saying that they are only for families, or for women. */
  const before = input.turns.filter((t) => t.role === "assistant").map((t) => t.content).join("\n");
  const unsaidWhom = (list: Line[]) => {
    const all = `${before}\n${list.map((l) => filled(l, by)).join("\n")}\n${customer}`;
    return [...new Set(list.filter((l) => l.k === "fact" && !l.s.some((x) => /^R\d/.test(x)) && !(/شيك|\bcheques?\b/iu.test(l.t) && l.s.every((x) => /\.t\d+$/.test(x))) && sourcesOf(l, by).some((s) => s.code)).flatMap((l) => sourcesOf(l, by).filter((s) => /\.(price|link|rooms|size|rent|what|t\d+)$/.test(s.id) && !list.some((x) => sourcesOf(x, by).some((y) => y.id === `${s.code}.who`))).map((s) => s.code)))].filter((c): c is string => !!c && by.has(`${c}.who`) && !before.includes(by.get(`${c}.link`)?.value ?? "\u0000"))
      .filter((c) => { const w = by.get(`${c}.who`)!.text; return WOMEN.test(w) ? !WOMEN.test(all) && !/(طالب[ةه]|موظف[ةه]|بنات|نساء|student)/i.test(all) : !/(عوائل|عائل|عوايل|عايل|famil)/i.test(all)
        // ("How much is the flat in Mawaleh?" asks about one they know: the price is the answer.)
        && !((WOMEN.test(w) ? [] : input.listings.find((l) => l.code === c)?.areaNames as string[] | undefined) ?? []).some((a) => input.latest.toLowerCase().includes(a.toLowerCase())); })
  };
  /** ...is added by the system, in the listing's own words, where its price or rooms are told: no second round for it. */
  const withWhom = (list: Line[]): Line[] => {
    const out = [...list], ar = /[\u0600-\u06FF]{3}/.test(list.map((l) => l.t).join(" ")), en = !ar && /[a-z]{3}/i.test(list.map((l) => l.t.replace(HOLE, "")).join(" ")) && !/[\u0900-\u0DFF\u0400-\u04FF\u0E00-\u0E7F]/.test(list.map((l) => l.t).join(" "));
    for (const c of ar || en ? unsaidWhom(list) : []) {
      const w = by.get(`${c}.who`)!.text, women = WOMEN.test(w), phrase = ar ? /\(([^()]*فقط[^()]*)\)/.exec(w)?.[1] ?? (women ? null : "للعوائل فقط") : women ? (/طالبات/.test(w) && /موظفات/.test(w) ? "for female students and working women only" : null) : "families only";
      const i = out.findIndex((l) => l.k === "fact" && sourcesOf(l, by).some((s) => s.code === c && /\.(price|rooms|size|rent|what|t\d+)$/.test(s.id)) && l.t.replace(HOLE, "").replace(/https?:\S+/g, "").trim().length > 3 && new Set(sourcesOf(l, by).map((s) => s.code).filter(Boolean)).size === 1);
      if (!phrase) continue;
      // (Told together with others in one line: named in a line under it.)
      const many = i < 0 ? out.findLastIndex((l) => l.k === "fact" && new Set(sourcesOf(l, by).map((s) => s.code).filter(Boolean)).size > 1 && sourcesOf(l, by).some((s) => s.code === c)) : -1;
      if (many >= 0) {
        const p = input.listings.find((l) => l.code === c)!, kind = String(p.type ?? "").toLowerCase(), names = (p.areaNames as string[] | undefined) ?? [];
        const place = names.find((x) => /[\u0600-\u06FF]/.test(x) === ar) ?? (ar ? String(p.area ?? "") : ""), what = ar ? `${(KIND[kind] ?? "العقار")} ${place}`.trim() : `the ${kind || "property"}${place ? ` in ${place}` : ""}`;
        const note = out[many + 1]?.s.some((x) => x.endsWith(".who")) && /^(وللعلم|Please note)/.test(out[many + 1].t) ? out[many + 1] : null;
        if (note) out[many + 1] = { ...note, t: `${note.t.replace(/\.$/, "")}${ar ? "، و" : ", and "}${what} ${phrase}.`, s: [...note.s, `${c}.who`] };
        else out.splice(many + 1, 0, { t: ar ? `وللعلم، ${what} ${phrase}.` : `Please note, ${what} is ${phrase}.`, k: "fact", s: [`${c}.who`] });
        continue;
      }
      // (No price or rooms told: a short line of its own.)
      if (i < 0) { const at = out.findLastIndex((l) => l.k === "fact" && sourcesOf(l, by).some((s) => s.code === c)); if (at >= 0) out.splice(at + 1, 0, { t: ar ? `وللعلم، هي ${phrase}.` : `Just so you know, it's ${phrase}.`, k: "fact", s: [`${c}.who`] }); continue; }
      out[i] = { ...out[i], t: out[i].t.replace(/\s*([.،,:：👇]*)((?:\s*(?:\{[A-Z]+-\w+\.link\}|https?:\/\/\S+))?)\s*$/u, (_m, end: string, page: string) => ` (${phrase})${end}${page}`), s: [...new Set([...out[i].s, `${c}.who`])] };
    }
    return out;
  };
  type Best = { lines: Line[]; bad: Map<number, string>; missed: string[] };
  const first = await draft(6);
  let lines = first?.lines ?? null, only: Set<number> | undefined, best: Best | null = null;
  // (Their wishes are kept while the lines are read.)
  const kept = Object.keys(keep).length ? deps.run("save_preferences", keep).catch(() => undefined) : undefined;
  for (let round = 0; lines && round < 3; round++) {
    const text = lines.map((l) => filled(l, by)).join("\n"), extra = deps.extra(text, lines);
    // (A greeting back, a thank you: nothing in it to check, nothing asked.)
    const idle = lines.every((l) => l.k === "talk" && !l.s.length && !/\d/.test(l.t) && !lineFault(l, by, okTools, customer)) && input.latest.trim().length < 25 && !/[؟?]/.test(input.latest);
    lines = reallyTold(lines, by, okTools, input.latest, input.turns.filter((t) => t.role === "assistant").map((t) => t.content));
    lines = alreadyBooked(lines, by, okTools).map((l) => withSum(l, by));
    const hint = round === 0 && input.complete ? [...overlooked(lines, by), ...linkDead(input.latest, lines, by)] : [];
    const { bad, missed: left } = idle ? { bad: new Map<number, string>(), missed: [] as string[] } : await timed("read", judge(lines, by, okTools, input, deps, guard, only)), missed = [...left, ...hint, ...extra, ...notAHome(input.latest, lines, by), ...dearer(input.latest, lines, by), ...notOurAccount(input.latest, lines, by), ...formAgain(input.latest, lines, by, input.turns.filter((t) => t.role === "assistant").slice(-6).map((t) => t.content)), ...[notForThem(input.turns.filter((t) => t.role === "user").slice(-4).map((t) => t.content).join("\n"), lines, by)].filter(Boolean).map((c) => `${c} is for women only and they are not: leave it out`), ...unsaidWhom(lines).map((c) => `${c} is not for everyone: say who it is for {source ${c}.who: ${by.get(`${c}.who`)!.text.slice(0, 120)}}`)];
    if (!best || bad.size * 2 + missed.length < best.bad.size * 2 + best.missed.length) best = { lines, bad, missed };
    if (!bad.size && !missed.length) break;
    // (After a quarter of a minute the customer has waited enough: what is right goes, what is not stays out.)
    const says = lines.some((l, i) => !bad.has(i) && (l.k !== "talk" && l.t.replace(HOLE, "").trim().length > 3));
    if (round === 2 || (Date.now() - t0 > 15_000 && says)) break;
    guard.push(...[...bad].map(([i, why]) => `line refused: ${why} ← ${filled(lines![i], by).slice(0, 120)}`), ...missed.map((x) => `missing: ${x}`));
    messages.push({ role: "user", content: refusal(lines, bad, missed, true) });
    const next = await draft(4, lines);
    if (!next) break;
    lines = next.lines; only = next.changed;
  }
  await kept;
  if (!best) return null;
  // Still in another language than theirs after all that: the same lines are put into theirs, sources and all.
  const tongue = best.missed.find((x) => /^they wr[io]te in /.test(x));
  if (tongue) {
    const from = best.lines, res = await timed("language", deps.ask({ model: deps.model, messages: [{ role: "system", content: `You put a WhatsApp message into the customer's language: ${tongue}. Same number of lines, same meaning, nothing added; everything in {curly braces}, numbers, links and codes stay exactly as they are. JSON only: {"lines":["…", …]}` }, { role: "user", content: JSON.stringify({ customer: input.latest.slice(0, 300), lines: from.map((l) => l.t) }) }], max_tokens: 1_500, temperature: 0, reasoning: { enabled: false }, response_format: { type: "json_object" }, provider: { require_parameters: false } })).catch(() => null);
    const got = (parse(res?.choices?.[0]?.message?.content ?? "") as { lines?: unknown } | null)?.lines;
    const holesOf = (t: string) => [...t.matchAll(HOLE)].map((m) => m[1]).sort().join();
    if (Array.isArray(got) && got.length === from.length && got.every((t, i) => typeof t === "string" && !!t.trim() === !!from[i].t.trim() && holesOf(t) === holesOf(from[i].t) && (best!.bad.has(i) || !lineFault({ ...from[i], t }, by, okTools, customer)))) {
      best = { ...best, lines: from.map((l, i) => ({ ...l, t: String(got[i]) })) };
      guard.push("put into their language");
    }
  }
  // "Its advert doesn't mention it", still not handed over as unknown: it is the answer, so it stays and the team is really asked.
  best.lines = best.lines.map((l, i) => {
    if (!best!.bad.get(i)?.startsWith("says it isn't mentioned")) return l;
    best!.bad.delete(i);
    return { ...l, k: "unknown" as const, topic: input.latest.slice(0, 100), t: TELLS_ASK.test(l.t) ? l.t : `${l.t.trimEnd()}\n${input.lang === "ar" ? "سألت الفريق وبرد عليك هني" : "I've asked the team and will come back to you here"}` };
  });
  // What still fails is left out; if it was an answer, the customer hears that we are asking, and the team is asked.
  const out = best.lines.filter((_, i) => !best!.bad.has(i)), dropped = [...best.bad].filter(([i]) => best!.lines[i].k !== "talk");
  for (const [i, why] of best.bad) guard.push(`line left out: ${why} ← ${filled(best.lines[i], by).slice(0, 140)}`);
  // (A listing whose every word went doesn't leave its bare link behind.)
  for (let i = out.length - 1; i >= 0; i--) {
    const c = /^\{([A-Z]+-\d+)\.link\}$/.exec(out[i].t.trim())?.[1], of = (l: Line) => sourcesOf(l, by).some((s) => s.code === c), alone = (l: Line) => of(l) && sourcesOf(l, by).every((s) => !s.code || s.code === c), above = best.lines.indexOf(out[i]) - 1;
    if (c && ((!out.some((l, j) => j !== i && of(l)) && [...best.bad.keys()].some((j) => of(best!.lines[j]))) || (best.bad.has(above) && of(best.lines[above]) && !out.some((l, j) => j !== i && alone(l))))) out.splice(i, 1);
  }
  const unknown = out.filter((l) => l.k === "unknown" || l.k === "team");
  // A dropped line that nobody asked for just goes; only when the question stays open does the customer hear that we are asking.
  if (dropped.length && !unknown.length && out.some((l) => l.k !== "talk" && l.t.replace(HOLE, "").trim().length > 3)) { const v = await readBy(out, by, input, deps); if (v && !v.missed.length) dropped.length = 0; }
  // (We ask back which property they mean: that is the open point, nothing for the team yet.)
  if (dropped.length && !unknown.length && out.some((l) => /(?:قول|خبر)(?:ي|ني)?\s*(?:لي\s+)?(?:أي|اي)\s+(?:عقار|وحد|شق|فيل|محل|غرف)|\bwhich (?:property|one|listing|flat|villa)\b/iu.test(l.t))) dropped.length = 0;
  const code = [...unknown, ...dropped.map(([i]) => best!.lines[i]), ...out].flatMap((l) => sourcesOf(l, by).map((s) => s.code)).find(Boolean);
  // (Nothing of the answer is left and nothing was done yet: "I'll ask the team" to a plain question is a poor reply, so it is written once more from the start.)
  if (dropped.length && !unknown.length && !input.again && Date.now() - t0 < 14_000 && !out.some((l) => l.k !== "talk" && l.t.replace(HOLE, "").trim().length > 3) && ![...okTools].some((id) => /^(?:book|move|cancel|request)_viewing|^(?:save_request|ask_team|handover)/.test(by.get(id)?.text ?? ""))) {
    const again = await sourcedReply({ ...input, again: true }, deps).catch(() => null);
    if (again?.text) return { ...again, guard: [...guard, "written once more", ...again.guard] };
  }
  if (unknown.length || dropped.length) {
    const topics = [...new Set([...unknown.map((l) => l.topic!), ...dropped.map(([i]) => best!.lines[i].topic ?? "").filter(Boolean)])];
    if (dropped.length && !unknown.length) out.splice(out.length && /[؟?]\s*$/.test(out.at(-1)!.t) ? out.length - 1 : out.length, 0, { t: ASKED[input.lang](topics[0] ?? ""), s: [], k: "unknown", topic: topics[0] ?? "" });
    await call("ask_team", JSON.stringify({ question: input.latest.slice(0, 500), property_code: code, summary: topics.join("، ").slice(0, 500) || (input.lang === "ar" ? "ما عندنا جواب مؤكد في البيانات" : "Not in our data") }));
  }
  guard.push(`ms: ${spent.join(", ")} = ${Date.now() - t0}`);
  const ours = input.turns.filter((t) => t.role === "assistant").map((t) => t.content), bare2 = (t: string) => t.replace(/https?:\S+/g, "").replace(/[^\p{L}\d]+/gu, " ").trim();
  let text = asMessage(out, by, ours, input.latest);
  // ("OK, book it", and it stands in the calendar already: not the whole confirmation once more.)
  const theirs = by.get("B1")?.value;
  if (theirs && text && ours.length && /احجز|حجز|تمام|زين|طيب|[أا]وكي|\b(?:ok(?:ay)?|book|yes)\b/iu.test(input.latest) && (bare2(ours.at(-1)!).includes(bare2(text)) || (input.latest.trim().length < 40 && !/[؟?]/.test(input.latest) && ours.at(-1)!.includes(theirs) && !by.has("B2") && !okTools.size && !/[؟?]/.test(text)
    && out.some((l) => l.s.includes("B1")) && out.every((l) => l.k === "talk" || (l.k === "fact" && l.s.every((id) => /^(?:B1|R\d)/.test(id))))))) text = input.lang === "ar" ? `موعدك محجوز عندنا خلاص، ${theirs} 👍\nنشوفك على خير إن شاء الله` : `It's already booked for you: ${theirs} 👍\nSee you then!`;
  return text ? { text, lines: out, guard } : null;
}
