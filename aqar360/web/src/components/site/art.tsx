// Pieces of the approved design that several pages share: the WhatsApp logo and the drawn pictures shown
// until a listing or project has real photos (ported from the design mock-up).

const WA_PATH = "M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.3 0 .5l-.3.5-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.5.3.1.2.1.7-.1 1.3z";

export function WaLogo({ size = 22 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={WA_PATH} /></svg>;
}

const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

/** A simple drawing of the property type, warm for rent and blue for sale. */
export function houseArt(kind: string, rent: boolean, seed: string) {
  const s = rent ? ["#ffe3cf", "#fff6ee"] : ["#d6defd", "#f3f5ff"];
  const g = `a${hash(seed + kind + rent)}`;
  const n = hash(seed);
  let b: string;
  if (kind === "Villa") b = '<rect x="70" y="150" width="190" height="80" rx="4" fill="#fff"/><rect x="120" y="105" width="170" height="55" rx="4" fill="#fbfbfd"/><rect x="112" y="98" width="186" height="9" rx="3" fill="#d9d4cc"/><rect x="132" y="116" width="62" height="32" rx="3" fill="#9fb3cf"/><rect x="204" y="116" width="74" height="32" rx="3" fill="#9fb3cf"/><rect x="88" y="168" width="70" height="62" rx="3" fill="#8aa0c2"/><rect x="176" y="176" width="66" height="54" rx="3" fill="#c9a27e"/><path d="M40 244h260l-20 14H60z" fill="#7fd0e0"/>';
  else if (kind === "Apartment" || kind === "Building") b = `<rect x="110" y="60" width="120" height="175" rx="5" fill="#fff"/>${[0, 1, 2, 3, 4, 5].map((r) => [0, 1, 2].map((c) => `<rect x="${124 + c * 34}" y="${74 + r * 26}" width="24" height="16" rx="2" fill="${(r + c + n) % 4 ? "#9fb3cf" : "#f2c66d"}"/>`).join("")).join("")}<rect x="155" y="212" width="30" height="23" rx="2" fill="#c9a27e"/>`;
  else if (kind === "Office" || kind === "Commercial" || kind === "Showroom") b = `<path d="M120 235V50l100-20v205z" fill="#bcd0ee"/><path d="M220 30l40 22v183h-40z" fill="#8fa8d4"/>${[0, 1, 2, 3, 4, 5, 6, 7].map((r) => `<path d="M120 ${70 + r * 20}l100-8" stroke="#fff" stroke-opacity=".7" stroke-width="2"/>`).join("")}`;
  else if (kind === "Land") b = '<path d="M60 230l70-40h150l-60 40z" fill="#e9dcc3" stroke="#bfa77d" stroke-width="2" stroke-dasharray="6 5"/><path d="M250 195c0-40 4-70 10-90" stroke="#8b6b4a" stroke-width="5" fill="none"/><g fill="#6fae7a"><path d="M260 105c-20-8-40-2-50 10 18-4 32-4 50-10z"/><path d="M260 105c18-10 38-8 50 2-18-2-32 0-50-2z"/><path d="M260 105c-6-16-20-26-36-26 14 8 24 16 36 26z"/><path d="M260 105c8-16 24-24 40-22-16 6-28 12-40 22z"/></g>';
  else b = '<rect x="120" y="110" width="100" height="125" rx="4" fill="#fff"/><rect x="140" y="130" width="60" height="34" rx="3" fill="#9fb3cf"/><rect x="155" y="200" width="30" height="35" rx="2" fill="#c9a27e"/>';
  return `<svg viewBox="0 0 340 255" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s[0]}"/><stop offset="1" stop-color="${s[1]}"/></linearGradient></defs><rect width="340" height="255" fill="url(#${g})"/><circle cx="${rent ? 270 : 70}" cy="58" r="26" fill="#fff" opacity=".7"/><rect y="232" width="340" height="23" fill="#ece6da"/>${b}</svg>`;
}

const SKIES = [["#9bb7d6", "#e3ebf3"], ["#e9a984", "#f7e1cf"], ["#a9c7b8", "#eaf2ee"], ["#b7a9d6", "#eeeaf6"]];

/** A drawn skyline for a project without photos. */
export function skyArt(seed: string, k = 0) {
  const c = SKIES[hash(seed) % SKIES.length];
  let b = "";
  [[30, 96, 170], [140, 76, 130], [230, 100, 205], [346, 84, 120], [444, 70, 150]].forEach(([x, w, h], i) => {
    const hh = h - ((k * i * 7) % 40);
    b += `<rect x="${x}" y="${300 - hh}" width="${w}" height="${hh}" rx="3" fill="#fbfbfd"/>`;
    for (let yy = 300 - hh + 16; yy < 288; yy += 22) for (let xx = x + 12; xx < x + w - 12; xx += 18)
      b += `<rect x="${xx}" y="${yy}" width="9" height="12" rx="1.5" fill="${(xx * 7 + yy * 3 + k) % 5 < 2 ? "#f2c66d" : "#c9d3e2"}"/>`;
  });
  const id = `g${hash(seed)}${k}`;
  return `<svg viewBox="0 0 540 340" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c[0]}"/><stop offset="1" stop-color="${c[1]}"/></linearGradient></defs><rect width="540" height="340" fill="url(#${id})"/>${b}<rect y="298" width="540" height="42" fill="#e4ddd0"/></svg>`;
}

/** Renders one of the drawings above. */
export function Art({ svg }: { svg: string }) {
  return <span style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: svg }} />;
}
