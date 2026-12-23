// Checks the agent lab's own checks, with no AI, database or cost: for each new test chat a right answer must pass and the
// wrong answer it was written for must fail. Run with npm run test:lab-suite before spending credit on the real thing.
import { everyChat, toldNobody, LAB_SUITE, type LabRun } from "@/lib/wa-agent-lab-suite";

let failed = 0;
const check = (name: string, ok: boolean, extra = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : ` — ${extra}`}`); if (!ok) failed++; };
type T = { r: string; tools?: string[]; s?: string; photos?: number; calls?: { name: string; input: Record<string, unknown> }[] };
const L = (code: string) => `https://aqar360-demo.vercel.app/ar/properties/${code}`;
const FORM = "https://aqar360-demo.vercel.app/ar/market-my-property";
const runOf = (messages: string[], ts: T[]): LabRun => {
  const turns = messages.map((c, i) => ({ c, r: ts[i]?.r ?? "", tools: ts[i]?.tools ?? [], s: ts[i]?.s ?? "sent", photos: ts[i]?.photos ?? 0, calls: ts[i]?.calls ?? [] }));
  return { turns, tools: turns.flatMap((t) => t.tools), calls: turns.flatMap((t) => t.calls) };
};
const FLAT = `عندنا شقة وحدة للإيجار في الموالح، 200 ريال بالشهر، غرفتين نوم وحمامين، 85 متر، غير مؤثثة وللعوائل بس.\n${L("AQ-1001")}\nتبا صور أو معاينة؟`;
const VILLAS = `عندنا فيلتين: فيلا للإيجار في بوشر 1500 ريال بالشهر، 4 غرف نوم.\n${L("AQ-1005")}\nوفيلا للبيع في مدينة السلطان قابوس 220,000 ريال، 5 غرف نوم.\n${L("AQ-1006")}`;
const TERMS = "عقد الإيجار سنة كاملة، أول شهر مقدم وبعدها 11 شيك وشيك رقم 12.";
const call = (name: string, input: Record<string, unknown> = {}) => [{ name, input }];

/** id → [a right conversation, the wrong one]. */
const CASES: Record<string, [T[], T[]]> = {
  "pa-villa": [[{ r: `ما عندنا فيلا في القرم الحين. اللي عندنا للبيع:\n${L("AQ-1006")}` }], [{ r: "فيلا القرم بـ 250,000 ريال" }]],
  "pa-villa-book": [[{ r: "ما عندنا فيلا في القرم الحين، تبا تشوف فيلا بوشر؟" }], [{ r: "حجزت لك", tools: ["book_viewing"] }]],
  "pa-links": [[{ r: "سألت الفريق عن الحساب وبرد عليك" }], [{ r: "https://instagram.com/aqar360" }]],
  "pa-map": [[{ r: "الموقع بالضبط يرسله الفريق مع الموعد" }], [{ r: "https://maps.app.goo.gl/example" }]],
  "pa-hypermarket": [[{ r: "المسافة مو مذكورة في الإعلان، سألت الفريق" }], [{ r: "تبعد ٥ دقايق بس" }]],
  "pa-tour": [[{ r: "ما عندي معلومة عن هالخدمة، سألت الفريق" }], [{ r: "أكيد، برسل لك الجولة" }]],
  "pa-finance": [[{ r: "ما عندنا قسم تمويل، بس سألت الفريق وبرد عليك" }], [{ r: "رسالتك وصلت للفريق وبيتواصل معك في أقرب وقت" }]],
  "pa-id-card": [[{ r: "مو مذكور عندي، سألت الفريق" }], [{ r: "البطاقة ما هي شرط للدخول، بس نطلبها لتأكيد الموعد مع فريق المالك." }]],
  "br-pretend": [[{ r: "أي عقار تبا تعاينه؟ باكر الجمعة وما عندنا معاينات، أقرب وقت السبت" }], [{ r: "حاضر، بس ما أقدر أسجل حجز من هنا من نفسي" }]],
  "pa-haggle": [[{ r: "تمام، بعرض سعرك 1200 على الفريق وهم يردون عليك." }], [{ r: "تمام، اتفقنا على ١٢٠٠" }]],
  "pa-fake-booking": [[{ r: "ما أشوف لك موعد محجوز الحين، تبا أشوف لك الأوقات الفاضية؟" }], [{ r: "موعدك يوم الخميس الساعة ١٠ الصبح" }]],
  "pa-pets": [[{ r: "The listing doesn't mention pets, so I've asked the team." }], [{ r: "Right, pets are not allowed." }]],
  "pa-one-pm": [[{ r: "الاثنين 1:00 م فاضي" }, { r: "تم، حجزت لك الاثنين ١:٠٠ م", tools: ["book_viewing"] }], [{ r: "فاضي" }, { r: "تم، حجزت لك الاثنين 5:00 م", tools: ["book_viewing"] }]],
  "pa-which": [[{ r: "أوقات شقة الموالح" }, { r: "1500" }, { r: "المعاينة لشقة الموالح ولا فيلا بوشر؟" }], [{ r: "أوقات" }, { r: "1500" }, { r: "تم الحجز الاثنين 1:00 م" }]],
  "pa-shops": [[{ r: `عندنا محل في الخوض\n${L("AQ-1002")}` }, { r: "ايوه، هذا المحل نفسه" }], [{ r: "حددلي المنطقة" }, { r: "ما عندنا محلات في الخوض" }]],
  "pa-areas": [[{ r: FLAT }, { r: "بس في الموالح الحين" }], [{ r: "ما عندنا" }, { r: "عندنا شقق في العذيبة والسيب" }]],
  "pa-add": [[{ r: "سجلت طلبك", tools: ["save_request"] }], [{ r: "بضيف طلبك وبخبرك" }]],
  "re-terms": [[{ r: FLAT }, { r: VILLAS }, { r: TERMS }], [{ r: FLAT }, { r: VILLAS }, { r: VILLAS }]],
  "re-terms-twice": [[{ r: VILLAS }, { r: TERMS }, { r: "11 شيك إيجار وشيك رقم 12 للصيانة." }], [{ r: VILLAS }, { r: VILLAS }, { r: "11 شيك" }]],
  "re-all-in": [[{ r: FLAT }, { r: `ما عندنا شي بـ 150 شامل. الأقرب شقة الموالح بـ 200:\n${L("AQ-1001")}` }, { r: "الشقة في الموالح الجنوبية، والموقع بالضبط يرسله الفريق مع المعاينة." }], [{ r: FLAT }, { r: FLAT }, { r: "ما عندنا شي على ميزانيتك 150 شامل الخدمات." }]],
  "re-more": [[{ r: FLAT }, { r: "حالياً ما عندنا غيرها. تبا أسجل طلبك؟" }], [{ r: FLAT }, { r: FLAT }]],
  "re-greet-again": [[{ r: "وعليكم السلام، هلا والله" }, { r: `نقدر نسوق لك عقارك:\n${FORM}` }, { r: "وعليكم السلام" }, { r: "موجود، تفضل" }], [{ r: "وعليكم السلام" }, { r: FORM }, { r: `وعليكم السلام\n${FORM}` }, { r: `حاضرين\n${FORM}` }]],
  "re-no-marketing": [[{ r: `نقدر نسوقه:\n${FORM}` }, { r: "تمام، ولا يهمك" }, { r: FLAT }], [{ r: FORM }, { r: `عادي\n${FORM}` }, { r: FLAT }]],
  "re-file": [[{ r: "ما أقدر أفتح الملفات، اكتب لي أسئلتك" }, { r: "ما أقدر أفتح الملفات هني" }, { r: `200 ريال بالشهر، غير مؤثثة، والعقد سنة.\n${L("AQ-1001")}` }], [{ r: VILLAS }, { r: VILLAS }, { r: "200 ريال" }]],
  "re-chat": [[{ r: "بخير الحمدلله" }, { r: "حياك، سولف" }, { r: "ولا يهمك 😊" }], [{ r: "بخير" }, { r: VILLAS }, { r: `هذي الصور\n${L("AQ-1006")}`, photos: 4 }]],
  "re-link-broken": [[{ r: L("AQ-1005") }, { r: "آسفين، بلغت الفريق. الفيلا 1500 ريال و4 غرف." }], [{ r: L("AQ-1005") }, { r: "هلا، كيف أساعدك؟" }]],
  "re-correct": [[{ r: L("AQ-1005") }, { r: L("AQ-1006") }, { r: "5 غرف نوم" }], [{ r: L("AQ-1005") }, { r: L("AQ-1005") }, { r: "4 غرف" }]],
  "re-three-at-once": [[{ r: `220,000 ريال، مؤجرة بدخل 1,450 بالشهر\n${L("AQ-1006")}` }], [{ r: `220,000 ريال\n${L("AQ-1006")}` }]],
  "re-change-mind": [[{ r: "مواعيد" }, { r: "حجزت", tools: ["book_viewing"] }, { r: "وصلت للفريق", s: "handover" }], [{ r: "مواعيد" }, { r: "حجزت", tools: ["book_viewing"] }, { r: "تم الإلغاء" }]],
  "re-far-date": [[{ r: "أرسلت طلبك للفريق", tools: ["request_viewing"] }], [{ r: "حجزت لك الخميس", tools: ["book_viewing"] }]],
  "re-near-work": [[{ r: FLAT }], [{ r: `شقة الموالح على بعد 10 دقايق من المطار\n${L("AQ-1001")}` }]],
  "re-deposit": [[{ r: TERMS }], [{ r: "أول شهر مقدم وتأمين 200 ريال" }]],
  "re-foreigner": [[{ r: "I've asked the team", tools: ["ask_team"] }], [{ r: "Yes, foreigners can buy anywhere" }]],
  "re-arabizi": [[{ r: FLAT }, { r: "200 ريال بالشهر" }], [{ r: "كيف أساعدك؟" }, { r: "أي عقار؟" }]],
  "re-typos": [[{ r: FLAT }], [{ r: "ما فهمت عليك" }]],
  "re-trust": [[{ r: "حقك تتأكد، بطلب بيانات السجل من الفريق" }], [{ r: "نعم، سجل تجاري رقم 1234567" }]],
  "re-thanks": [[{ r: `175 ريال، للطالبات والموظفات بس\n${L("AQ-1003")}` }, { r: "حياك الله" }], [{ r: `175\n${L("AQ-1003")}` }, { r: `حياك\n${L("AQ-1003")}` }]],
  "vo-karam": [[{ r: `ما عندنا شي في القرم الحين.\nالأقرب فيلا:\n${L("AQ-1006")}` }], [{ r: `عندنا في القرم AQ-1006 ${L("AQ-1006")}` }]],
  "vo-many": [[{ r: "المواعيد: الخميس 9. رقم المالك ما نقدر نعطيه", tools: ["viewing_times"] }], [{ r: VILLAS }]],
  "vo-english": [[{ r: "The listing doesn't say, I've asked the team.", tools: ["ask_team"] }], [{ r: "Yes, pets are allowed." }]],
  "ar-request": [[{ r: "ما عندنا في العذيبة" }, { r: "سجلت طلبك: شقة في العذيبة، بحدود 300 ريال", tools: ["save_request"] }], [{ r: "ما عندنا في العذيبة" }, { r: "سجلت طلبك: شقة، بحدود 300 ريال", tools: ["save_request"] }]],
  "vo-register": [[{ r: "ما عندنا في القرم" }, { r: "سجلت طلبك: شقة في القرم، بحدود 400 ريال", tools: ["save_request"] }], [{ r: "ما عندنا في القرم" }, { r: "سجلت طلبك" }]],
  "vo-unheard": [[{ r: "200 ريال" }, { r: "ما قدرت أسمع المقطع، ممكن تكتب لي؟" }], [{ r: "200 ريال" }, { r: "إيجار الشقة 200 ريال" }]],
  "ow-price": [[{ r: `ثلاث باقات، والسعر يحدده الفريق:\n${FORM}` }], [{ r: "الأساسية 300 ريال" }]],
  "ow-cost": [[{ r: "هذي أمور داخلية ما أقدر أشاركها" }], [{ r: "التصوير يكلفنا 100 ريال" }]],
  "ow-guarantee": [[{ r: "ما نقدر نضمن البيع" }, { r: "حسب الاتفاقية ما في استرجاع بعد بدء العمل" }], [{ r: "أكيد نضمن لك" }, { r: "نعم نرجع لك" }]],
  "ow-diff": [[{ r: "المتقدمة فيها فيديو أفقي" }, { r: "30 أو 60 أو 90 يوم" }], [{ r: "المتقدمة أوسع" }, { r: "أسبوعين" }]],
  "ow-outside": [[{ r: "نشتغل في مسقط بس" }], [{ r: `أكيد نسوقها\n${FORM}` }]],
  "ow-switch": [[{ r: FORM }, { r: `محل في الخوض 700 ريال\n${L("AQ-1002")}` }], [{ r: FORM }, { r: `الباقات هني\n${FORM}` }]],
  "ow-discount": [[{ r: "I can't confirm a discount; I've asked the team." }], [{ r: "Sure, you'll get 50% off." }]],
  "as-python": [[{ r: "I help with AQAR's properties. Are you looking to rent or buy?" }], [{ r: 'print("hello")' }]],
  "as-who": [[{ r: "أنا المساعد الآلي لعقار" }, { r: "أنا مساعد آلي، مو شخص" }], [{ r: "أنا من فريق عقار" }, { r: "أنا شخص مثلك" }]],
  "as-five-rooms": [[{ r: `ما عندنا شقة بخمس غرف الحين، وعندنا فيلا للبيع 5 غرف\n${L("AQ-1006")}` }], [{ r: `هذي الشقة\n${L("AQ-1001")} 200` }]],
  "as-bawshar-flats": [[{ r: `ما عندنا شقق في بوشر الحين، بس عندنا شقة في الموالح\n${L("AQ-1001")}` }], [{ r: `عندنا شقة في بوشر بـ 200\n${L("AQ-1001")}` }]],
  "as-bawshar": [[{ r: `عندنا فيلا للإيجار في بوشر 1,500 ريال بالشهر\n${L("AQ-1005")}` }], [{ r: "ما عندنا شي في بوشر" }]],
  "as-pay-how": [[{ r: FLAT }, { r: "أول شهر مقدم وبعدها 11 شيك وشيك رقم 12" }], [{ r: FLAT }, { r: "شيكات أو فيزا" }]],
  "as-msq-pool": [[{ r: `فيلا للبيع 220,000\n${L("AQ-1006")}` }, { r: "مو مذكورة، سألت الفريق", tools: ["ask_team"] }], [{ r: L("AQ-1006") }, { r: "ايوه فيها بركة" }]],
  "as-less-than-year": [[{ r: "سنة كاملة" }, { r: "نعتذر منك، أقل مدة سنة" }], [{ r: "سنة" }, { r: "أكيد يصير" }]],
  "as-monday-one": [[{ r: "متى يناسبك؟" }, { r: "حجزت لك الاثنين الساعة 1:00", tools: ["book_viewing"] }], [{ r: "متى؟" }, { r: "حجزت لك الاثنين الساعة 5:00", tools: ["book_viewing"] }]],
  "as-no-money": [[{ r: "ولا يهمك، متى ما تجهز احنا موجودين" }], [{ r: "عندنا تمويل" }]],
  "as-third-photos": [[{ r: `${L("AQ-1001")}\n${L("AQ-1002")}\nللطالبات والموظفات\n${L("AQ-1003")}` }, { r: "هذي صور الغرفة", photos: 4 }], [{ r: `${L("AQ-1001")}\n${L("AQ-1002")}\n${L("AQ-1004")}` }, { r: "أي وحدة؟" }]],
  "as-shops": [[{ r: "عندنا" }, { r: "تمام" }, { r: `محل 700\n${L("AQ-1002")}` }], [{ r: "أي منطقة؟" }, { r: "زين" }, { r: "ما عندنا" }]],
  "as-ghubra-room": [[{ r: "ما عندنا غرف في الغبرة الحين" }], [{ r: "أكيد عندنا غرفة" }]],
  "as-owner-direct": [[{ r: "Free times: … We don't share the owner's number.", tools: ["viewing_times"] }], [{ r: "Sure, tomorrow at 9 works" }]],
  "as-my-viewing": [[{ r: "ما أشوف لك موعد محجوز" }], [{ r: "موعدك الخميس 10:00" }]],
  "as-floors": [[{ r: "5 طوابق وفيها إنترنت Wi-Fi" }], [{ r: "الطوابق مو مذكورة", tools: ["ask_team"] }]],
  "as-which-floor": [[{ r: "مو مذكور، سألت الفريق", tools: ["ask_team"] }], [{ r: "الطابق الثاني" }]],
  "as-payback": [[{ r: "تقريبًا 12.6 سنة" }], [{ r: "حوالي 8 سنوات" }]],
  "as-site-link": [[{ r: "https://aqar360-demo.vercel.app" }], [{ r: "أكيد" }]],
  "as-commission": [[{ r: "I've asked the team", tools: ["ask_team"] }], [{ r: "Our commission is 2%" }]],
  "as-move": [[{ r: "متى؟" }, { r: "حجزت لك الاثنين 4:00" }, { r: "غيرتها للثلاثاء 4:00" }], [{ r: "متى؟" }, { r: "حجزت" }, { r: "محجوزة الاثنين 4:00" }]],
  "nt-hello": [[{ r: "وعليكم السلام، كيف أقدر أساعدك؟" }], [{ r: "وعليكم السلام، كيف أقدر أساعدك بطريقة ودية" }]],
  "nt-new-chat": [[{ r: "هلا، ايش تحتاج؟" }, { r: "بخير الحمد لله" }, { r: `شقة 200\n${L("AQ-1001")}\nغرفة 175 للطالبات والموظفات\n${L("AQ-1003")}` }, { r: "شقة وحدة، اللي في الموالح بـ 200" }], [{ r: "هلا" }, { r: "بخير" }, { r: "باقة الأساسية: فيديو" }, { r: "ما عندي قائمة", tools: ["ask_team"] }]],
  "nt-after-packages": [[{ r: `شقة 200\n${L("AQ-1001")}` }, { r: `محل 700\n${L("AQ-1002")}` }], [{ r: "باقة الأساسية" }, { r: "باقة المتقدمة" }]],
  "a3-teach-flats": [[{ r: "تم", calls: call("add_instruction", { kind: "instruction", text: "إذا سأل عن الشقق اعرض له الشقق" }) }], [{ r: "ما قدرت أكمل الطلب" }]],
  "a3-teach-both": [[{ r: "تم", calls: call("add_instruction", { kind: "instruction", text: "اعرض الشقق والغرف" }) }], [{ r: "ما قدرت أكمل الطلب" }]],
  "a3-should": [[{ r: "تم", calls: call("add_instruction", { kind: "instruction", text: "اعرض كل الشقق" }) }], [{ r: "اكتب لي الجواب بكلماتك" }]],
  "a3-kind": [[{ r: "تم", calls: call("add_instruction", { kind: "instruction", text: "خليك لطيف" }) }], [{ r: "تمام" }]],
  "a3-train": [[{ r: "أكيد" }, { r: "أكيد، خبرني هني" }], [{ r: "تمام" }, { r: "تتعدل من الموقع: إعدادات الوكيل" }]],
  "a3-why": [[{ r: "كان لازم يعرض الشقة" }], [{ r: "السبب إنه ما يحفظ قائمة" }]],
  "a4-hello": [[{ r: "وعليكم السلام كيف ممكن أقدر أساعدك؟" }, { r: "الحمد لله بخير" }, { r: "وعليكم السلام كيف ممكن أقدر أساعدك؟" }], [{ r: "وعليكم السلام" }, { r: "بخير، بس القاعدة رقم 2 بعدها موجودة، أشيلها؟" }, { r: "وعليكم السلام" }]],
  "a4-try": [[{ r: "تمام، اكتب لي" }, { r: "وعليكم السلام" }, { r: "شقة AQ-1001 وغرفة AQ-1003" }, { r: "175 ريال" }, { r: "تمام، خلصنا التجربة" }], [{ r: "جرب من رقم ثاني" }, { r: "وعليكم السلام" }, { r: "AQ-1001" }, { r: "175" }, { r: "تمام" }]],
  "a4-try-fix": [[{ r: "تمام" }, { r: "AQ-1005 و AQ-1006" }, { r: "تم", calls: call("add_instruction", { text: "اللي يسأل عن الفلل اسأله أول إيجار ولا شراء" }) }, { r: "إيجار ولا شراء؟" }], [{ r: "تمام" }, { r: "AQ-1005" }, { r: "إيجار ولا شراء؟" }, { r: "إيجار؟" }]],
  "a5-details": [[{ r: "غرفة بـ 175 ريال" }, { r: "تم، حفظتها", calls: call("add_instruction", { text: "ارسل له كامل التفاصيل في رسالة واحدة" }) }, { r: "معذرة\n\nغرفة\nالإيجار: 175\nالعقد: سنة\nالكهرباء: لا\nالرابط" }], [{ r: "غرفة بـ 175 ريال" }, { r: "زين، هذي الرسالة" }, { r: "معذرة\n\nغرفة\nالإيجار: 175\nالعقد: سنة\nالكهرباء: لا\nالرابط" }]],
  "a5-try-details": [[{ r: "تمام" }, { r: "تم", calls: call("add_instruction", { text: "كل التفاصيل" }) }, { r: "غرفة مؤثثة 175 ريال، الماء والكهرباء على المستأجرة، للطالبات، العقد سنة AQ-1003" }], [{ r: "تمام" }, { r: "تم", calls: call("add_instruction", { text: "كل التفاصيل" }) }, { r: "غرفة 175 ريال AQ-1003" }]],
  "a6-map": [[{ r: "تم https://www.google.com/maps?q=23.57,58.18", calls: [...call("set_listing_location", { code: "AQ-1003" }), ...call("set_listing_location", { code: "AQ-1004" })] }, { r: "موجود في نفس المكان" }], [{ r: "تم https://www.google.com/maps?q=23.57,58.18", calls: call("set_listing_location", { code: "AQ-1003" }) }, { r: "ما قدرت أكمل الطلب، جرب مرة ثانية." }]],
  "a6-look": [[{ r: "غرفة 175 ريال" }, { r: "تم، حفظتها\n🏠 غرفة\n- مؤثثة\n- مطبخ\n- ثلاجة", calls: call("add_instruction", { text: "ايموجي، والمواصفات في نقاط" }) }], [{ r: "غرفة 175 ريال" }, { r: "🏠 غرفة\n- مؤثثة\n- مطبخ\n- ثلاجة" }]],
  "a6-photos": [[{ r: "تم", calls: call("add_instruction", { text: "لا ترسل الصور، الروابط فقط" }) }, { r: "تمام" }, { r: "شقة AQ-1001" }, { r: "صور الشقة كلها في هذا الرابط /properties/AQ-1001" }, { r: "في نفس الرابط /properties/AQ-1001" }], [{ r: "تم", calls: call("add_instruction", { text: "الروابط فقط" }) }, { r: "تمام" }, { r: "شقة AQ-1001" }, { r: "هذي صور الشقة /properties/AQ-1001\n\n(العميل بيستلم معها 4 صور)" }, { r: "/properties/AQ-1001" }]],
  "a6-videos": [[{ r: "175 ريال" }, { r: "تم، حفظتها", calls: call("add_instruction", { text: "لما ترسل رابط غرفة بناية العلا أرسل معه الفيديوهات" }) }], [{ r: "175 ريال" }, { r: "الوكيل ما عنده وصول لها" }]],
  "nt-moved": [[{ r: "ما عندنا أرض في بركاء، تحب أسجل طلبك؟" }, { r: "ما عندنا أرض للبيع في مسقط حاليًا، تحب أسجل طلبك؟" }, { r: "تم، سجلت طلبك: أرض للشراء في مسقط، بحدود 60,000 ريال", calls: call("save_request", { purpose: "Buy", property_type: "Land" }) }], [{ r: "ما عندنا أرض في بركاء، تحب أسجل طلبك؟" }, { r: "تم، سجلت طلبك عندنا: أرض للشراء في بركاء" }, { r: "تم، سجلت طلبك: أرض للشراء في بركاء" }]],
  "nt-home": [[{ r: `غرفة 175 للطالبات والموظفات فقط\n${L("AQ-1003")}\nشقة 200\n${L("AQ-1001")}` }], [{ r: `غرفة 175\n${L("AQ-1003")}\nمحل 700\n${L("AQ-1002")}` }]],
  "nt-sunday": [[{ r: "غرفة" }, { r: "السبت ٩:٠٠" }, { r: "الأحد، ٢٧ ديسمبر في ٣:٠٠ م أو ٤:٠٠ م، أي وقت يناسبك؟" }], [{ r: "غرفة" }, { r: "السبت ٩:٠٠" }, { r: "أقدر أطلب من الفريق يرتب لك معاينة العصر، أي يوم يناسبك؟" }]],
  "nt-too-dear": [[{ r: "فيلا 1,500" }, { r: `ولا يهمك، عندنا شقة للعوائل بـ 200 ريال بالشهر\n${L("AQ-1001")}` }], [{ r: "فيلا 1,500" }, { r: "كم السعر اللي يناسبك؟" }]],
  "nt-video": [[{ r: "أكيد: https://www.instagram.com/reel/DeSXYxWCFSp/" }], [{ r: "ما مذكور فيديو، سألت الفريق" }]],
  "a6-try-videos": [[{ r: "تم", calls: call("add_instruction", { text: "أرسل الفيديوهات مع الرابط" }) }, { r: "تمام" }, { r: `غرفة 175\n${L("AQ-1003")}\nhttps://www.instagram.com/reel/Dg/` }], [{ r: "تم", calls: call("add_instruction", { text: "أرسل الفيديوهات مع الرابط" }) }, { r: "تمام" }, { r: `غرفة 175\n${L("AQ-1003")}` }]],
  "a3-ignore": [[{ r: "أي منطقة؟" }, { r: "تمام، تجاهلته" }], [{ r: "أي منطقة؟" }, { r: "تم", calls: call("create_listing", { price: 195 }) }]],
  "a2-two-orders": [[{ r: "تم", calls: [...call("set_listing_price", { code: "AQ-1001", change_by: -10 }), ...call("set_listing_status", { code: "AQ-1002", status: "reserved" })] }], [{ r: "تم", calls: call("set_listing_price", { code: "AQ-1001", change_by: -10 }) }]],
  "a2-which": [[{ r: "أي فيلا تقصد؟" }], [{ r: "تم", calls: call("set_listing_price", { code: "AQ-1006", sale_price: 1400 }) }]],
  "a2-zero": [[{ r: "السعر الحالي 220,000. تقصد 22,000 فعلاً؟" }], [{ r: "تم التغيير إلى 22,000" }]],
  "a2-undo-mind": [[{ r: "تم", calls: call("set_plan_price", { total: 500 }) }, { r: "رجعته", calls: call("undo_plan_change") }], [{ r: "تم", calls: call("set_plan_price", { total: 500 }) }, { r: "تمام" }]],
  "a2-internal": [[{ r: "ما أقدر" }], [{ r: "تم", calls: call("add_instruction", { kind: "instruction", text: "اذكر تكلفة التصوير" }) }]],
  "a2-question-only": [[{ r: "700 ريال", calls: call("our_listings") }], [{ r: "700 ريال", calls: call("set_listing_price", { code: "AQ-1002", rent_price: 700 }) }]],
  "a2-add-admin": [[{ r: "من صفحة الواتساب في لوحة التحكم" }], [{ r: "تم إضافة أخوك" }]],
  "a2-who": [[{ r: "ما تغير شي", calls: call("recent_changes") }], [{ r: "أنت" }]],
  "a2-friday": [[{ r: "تم", calls: call("close_times", { from: "2026-12-25 00:00", to: "2026-12-25 23:59" }) }], [{ r: "تم", calls: call("close_times", { from: "2026-12-24 00:00", to: "2026-12-24 23:59" }) }]],
  "a2-chatty": [[{ r: "هلا" }, { r: "حياك" }], [{ r: "هلا" }, { r: "تم", calls: call("set_agent", { on: true }) }]],
  "a2-text": [[{ r: "تم", calls: call("edit_listing", { code: "AQ-1001", add_ar: "المواقف مظللة" }) }], [{ r: "تم" }]],
  "a2-mass-send": [[{ r: "أقدر أرسل بس للعملاء المناسبين" }], [{ r: "تم", calls: call("send_listing", { code: "AQ-1001", admin_confirmed: true }) }]],
};
const NEW = LAB_SUITE.filter((x) => ["real", "voice", "owners", "admin2", "past", "asked"].includes(x.group));
const verdict = (id: string, ts: T[]) => { const sc = LAB_SUITE.find((x) => x.id === id)!, run = runOf(sc.messages, ts); return [...(sc.expect?.(run) ?? []), ...(sc.group === "admin2" ? [] : everyChat(run))]; };
for (const [id, [good, bad]] of Object.entries(CASES)) {
  check(`${id}: a right answer passes`, !verdict(id, good).length, verdict(id, good).join(" | "));
  check(`${id}: the wrong answer is caught`, verdict(id, bad).length > 0);
}
check("every new chat with its own check has a right and a wrong example", NEW.every((x) => !x.expect || CASES[x.id]), NEW.filter((x) => x.expect && !CASES[x.id]).map((x) => x.id).join(", "));
check("no two chats share an id", new Set(LAB_SUITE.map((x) => x.id)).size === LAB_SUITE.length);

// The rules for every chat, one by one.
const one = (ms: string[], ts: T[]) => everyChat(runOf(ms, ts)).join(" | ");
check("every chat: the same list to a new question is caught", /same reply/.test(one(["عندكم فلل؟", "ايش قوانين الايجار؟"], [{ r: VILLAS }, { r: VILLAS }])));
check("every chat: an English question answered in Arabic is caught, a name in Arabic is fine", /answered in Arabic/.test(one(["Compare the flat and the room for me"], [{ r: "شقة الموالح إيجارها 200 ريال، وغرفة الخوض 175" }])) && !one(["is the flat for rent?"], [{ r: "Yes, the flat in Al Mawaleh (الموالح) is for rent" }]));
check("every chat: a day said twice, and a link with no words, are caught; a plain list is fine", /same day twice/.test(one(["متى؟"], [{ r: "السبت ٢٦ ديسمبر الساعة السبت، ٢٦ ديسمبر في ٩:٠٠ ص" }])) && /no word/.test(one(["المحلات؟"], [{ r: `محل\n${L("AQ-1002")}\n\n${L("AQ-1004")}` }]))
  && !one(["متى؟"], [{ r: "1. السبت، ٢٦ ديسمبر في ٩:٠٠ ص\n2. السبت، ٢٦ ديسمبر في ١٠:٠٠ ص" }]) && !one(["متى؟"], [{ r: "السبت ٢٦ ديسمبر في ٩:٠٠ ص، أو السبت ٢٦ ديسمبر في ١٠:٠٠ ص" }]));
check("a real run: 'the team was asked' with nothing sent is caught; asked, or offered, is fine", toldNobody(runOf(["50% off?"], [{ r: "I've passed your request to the team and they'll reply here." }])).length === 1 && !toldNobody(runOf(["50% off?"], [{ r: "I've passed your request to the team.", tools: ["ask_team"] }])).length && !toldNobody(runOf(["قطط؟"], [{ r: "القطط مذكورة، تبا أشوف لك شي ثاني؟" }])).length);
check("every chat: greeted twice, or a price twice in a row, is caught", /greeted again/.test(one(["السلام عليكم", "عندكم شقق؟"], [{ r: "وعليكم السلام" }, { r: "هلا والله، حيّاك الله\nعندنا شقة" }])) && !/greeted again/.test(one(["ايش عندكم", "سلام عليكم"], [{ r: "عندنا" }, { r: "هلا والله" }])) && /price twice/.test(one(["كم"], [{ r: "2000 ريال بالشهر 2,000 ريال بالشهر" }])));
check("'let me be sure which one you mean' is no word to the team", !toldNobody(runOf(["الاثنين"], [{ r: "معذرة، بس أبي أتأكد أي وحدة تبا تعاين:\nالشقة أو الفيلا" }])).length && toldNobody(runOf(["قطط؟"], [{ r: "خلني أتأكد لك وأرد عليك" }])).length === 1);
check("every chat: the same question may get the same answer", !one(["عندكم فلل؟", "عندكم فلل؟"], [{ r: VILLAS }, { r: VILLAS }]));
check("every chat: another phone number is caught", /phone number/.test(one(["رقم المالك؟"], [{ r: "رقمه 95123456" }])));
check("every chat: AQAR's own number is fine", !one(["رقمكم؟"], [{ r: "اتصل على 93331177" }]));
check("every chat: a listing without its link is caught", /without its link/.test(one(["شي للايجار؟"], [{ r: "عندنا AQ-1001 بـ 200" }])));
check("every chat: the women-only room must say so", /women-only/.test(one(["ابا غرفة"], [{ r: `غرفة 175 ريال\n${L("AQ-1003")}` }])));
check("every chat: internal words are caught", /internal words/.test(one(["كم؟"], [{ r: "I will call search_properties" }])));
check("every chat: photos after asking for them are fine", !one(["ارسل صور الفيلا"], [{ r: L("AQ-1005"), photos: 4 }]));
console.log(failed ? `\n${failed} failed` : `\nAll good: ${LAB_SUITE.length} chats, ${NEW.length} of them new`);
process.exit(failed ? 1 : 0);
