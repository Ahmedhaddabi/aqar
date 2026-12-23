// The choices of the "Market my property" form, shared by the page and the server. `days` = the periods our packages are priced for.
export const MARKET_DURATIONS = [
  { key: "2w", ar: "أسبوعان", days: null }, { key: "1m", ar: "شهر", days: 30 }, { key: "2m", ar: "شهران", days: 60 },
  { key: "3m", ar: "3 أشهر", days: 90 }, { key: "open", ar: "حتى البيع أو التأجير", days: null },
] as const;
export const MARKET_PLATFORMS = [
  { key: "AQAR website", ar: "موقع عقار" }, { key: "Instagram", ar: "إنستغرام" }, { key: "Snapchat", ar: "سناب شات" }, { key: "TikTok", ar: "تيك توك" },
  { key: "X", ar: "X" }, { key: "Facebook", ar: "فيسبوك" }, { key: "WhatsApp", ar: "واتساب" }, { key: "OpenSooq", ar: "السوق المفتوح" },
] as const;
