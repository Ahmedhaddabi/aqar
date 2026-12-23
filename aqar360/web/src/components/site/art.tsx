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

const LOGO_PATH = "M865.7 474.7 840.4 475.9 811.1 480.5 791.0 485.6 762.9 496.0 737.7 508.6 715.3 523.0 696.3 537.9 673.9 559.7 673.4 489.7 591.3 487.9 544.8 530.4 544.8 857.1 673.4 858.8 673.4 802.0 571.8 801.4 571.8 536.7 639.5 536.7 639.5 608.5 626.3 634.9 616.0 664.8 609.1 698.0 607.3 714.1 606.8 733.6 676.8 734.2 679.7 699.8 683.7 682.5 688.9 667.0 692.9 657.3 702.6 638.3 714.1 621.1 724.5 608.5 740.5 592.4 753.2 582.1 774.4 568.3 789.3 560.8 807.1 554.0 828.9 548.2 849.0 545.4 865.7 544.8ZM37.9 532.7 27.6 548.8 18.4 566.6 11.5 583.8 5.2 606.2 2.3 621.7 0.6 639.5 0.6 661.9 2.9 683.1 7.5 704.4 12.6 720.4 20.1 738.2 30.4 757.2 41.9 773.8 54.0 788.2 66.0 800.2 82.7 814.0 101.0 826.1 120.0 835.8 130.9 840.4 150.4 846.7 165.3 850.2 186.6 853.0 210.7 853.6 226.2 852.5 238.2 850.7 260.6 845.6 283.0 837.5 300.8 828.9 318.6 818.0 333.0 807.1 342.7 798.5 359.9 780.1 360.5 857.1 489.1 858.8 489.1 489.7 407.0 487.9 366.2 525.3 363.9 526.4 354.2 514.4 339.8 500.0 326.1 488.5 305.4 474.7 283.6 463.8 259.5 455.2 236.5 450.1 215.8 447.8 183.7 448.3 167.0 450.6 143.5 456.4 124.6 463.3 101.6 474.7 85.5 485.1 68.3 498.9 51.7 515.5ZM471.9 593.6 473.6 622.3 473.0 665.9 468.4 690.0 462.7 706.1 457.5 715.8 452.4 723.3 438.6 737.1 425.4 745.7 404.7 754.3 380.6 760.0 362.2 762.3 356.5 764.1 300.2 772.7 218.7 783.6 200.9 783.6 194.6 781.9 183.7 776.7 172.2 769.2 158.4 757.7 140.6 737.7 121.7 709.0 122.3 707.2 253.2 702.6 326.1 698.6 358.8 695.2 384.0 690.0 394.4 686.0 399.0 682.0 401.8 676.8 404.1 668.8 405.9 659.0 405.9 619.4 404.7 597.6 412.2 596.4 466.7 593.0ZM38.5 323.2 48.8 337.0 66.0 354.8 77.5 364.5 93.6 376.0 106.2 383.5 132.6 395.5 152.7 401.8 168.8 405.3 196.3 408.2 220.4 407.6 247.4 403.6 273.2 396.1 300.2 384.0 323.2 369.7 342.7 353.6 359.9 335.2 360.5 407.0 489.1 408.7 489.1 323.2 214.1 323.2 210.1 327.2 200.9 323.2ZM204.9 175.7 191.7 176.8 184.8 179.1 176.8 183.7 169.9 190.0 165.9 195.2 160.2 207.8 200.9 244.5 242.8 208.4 241.1 202.6 237.1 195.2 227.9 184.8 218.7 179.1ZM3.4 164.8 0.0 192.3 0.0 215.8 2.3 237.1 6.9 256.6 115.4 256.6 100.5 242.3 97.0 237.7 93.0 229.6 91.8 224.5 92.4 208.4 95.9 191.2 102.8 172.8 114.2 153.8 118.8 148.1 134.9 132.6 147.5 124.0 161.3 117.1 180.3 111.4 191.7 109.6 211.8 109.6 220.4 110.8 232.5 113.7 247.4 119.4 257.7 125.1 269.8 133.8 281.3 144.7 287.6 152.1 296.8 165.9 302.5 177.4 307.7 191.7 310.6 203.8 312.3 216.4 311.7 226.8 310.6 230.8 305.4 240.0 296.2 249.7 288.2 256.6 489.1 256.6 489.1 55.7 406.4 54.0 370.3 86.7 355.9 68.3 339.8 52.2 328.9 43.1 306.0 27.6 280.1 14.9 251.4 5.7 237.1 2.9 217.0 0.6 190.0 0.6 173.9 2.3 158.4 5.2 130.3 13.8 104.5 25.8 79.2 42.5 55.7 63.7 38.5 84.4 24.7 106.2 17.8 120.0 10.9 137.2ZM234.8 32.7 246.3 33.9 256.6 39.6 262.9 47.1 266.9 58.0 266.4 68.9 264.6 74.1 260.6 80.4 253.7 86.7 248.0 89.6 241.1 91.3 234.2 91.3 227.3 89.6 217.6 83.2 210.7 73.5 208.4 63.7 209.5 54.0 214.1 44.8 223.9 36.2ZM167.0 32.7 178.5 33.9 183.7 36.2 190.0 40.8 195.8 48.2 198.0 53.4 199.2 59.1 198.0 70.6 192.3 80.9 184.8 87.3 180.3 89.6 173.4 91.3 166.5 91.3 161.3 90.1 151.0 84.4 144.7 76.9 142.4 72.3 140.6 65.4 140.6 58.6 141.8 53.4 144.7 47.1 148.1 42.5 155.0 36.7 161.3 33.9ZM687.1 8.6 668.2 15.5 649.3 24.7 634.9 33.3 616.5 47.1 591.3 72.3 579.8 87.3 570.0 102.8 563.1 116.0 555.7 133.8 548.2 159.6 545.4 175.7 543.6 194.6 543.6 212.4 545.9 235.4 550.5 256.6 644.1 256.6 640.1 246.8 636.1 226.2 636.1 206.1 638.3 191.7 641.2 181.4 645.8 169.9 651.0 160.2 663.0 143.5 676.8 130.3 693.5 119.4 703.8 114.8 715.3 111.4 730.2 109.1 742.8 109.1 771.0 113.7 794.5 118.8 798.5 120.6 783.6 183.7 780.7 184.3 762.3 179.7 741.1 175.7 731.9 175.7 726.2 177.4 717.6 182.5 712.4 187.7 708.4 193.5 703.8 203.8 702.1 213.5 702.1 218.7 704.9 231.3 710.1 240.5 715.3 246.3 720.4 250.3 730.2 254.9 738.2 256.6 840.4 256.6 841.0 258.9 839.8 262.3 833.5 275.0 825.5 285.9 815.7 295.6 800.8 306.5 787.6 313.4 771.5 319.2 754.9 322.6 582.7 323.8 600.5 345.0 617.1 360.5 638.3 376.0 659.0 387.5 679.7 396.1 706.7 403.6 731.3 407.0 753.2 407.6 778.4 405.3 802.5 400.1 824.3 392.7 843.9 383.5 862.8 372.0 880.6 358.2 897.2 342.1 907.6 330.1 913.9 321.5 914.5 322.0 914.5 861.7 948.3 862.2 992.5 781.3 999.4 70.6 968.4 68.9 924.2 101.6 916.8 89.6 904.7 73.5 895.5 63.1 881.7 49.9 856.5 31.0 846.7 25.3 822.6 13.8 806.0 8.0 781.3 2.3 761.8 0.0 733.1 0.0 721.6 1.1 702.1 4.6Z";
const RIAL_PATH = "M1000 281 438 281 409 248 394 222 390 209 392 186 397 177 412 163 429 154 460 147 484 149 511 157 539 171 567 190 599 217 636 254 640 233 675 108 677 87 672 79 638 51 601 26 579 15 544 3 527 0 489 2 464 12 440 30 418 55 392 96 376 129 359 178 350 223 347 279 345 281 136 281 83 376 380 377 431 427 54 428 0 526 865 526 919 428 679 426 643 418 593 402 546 381 544 377 546 374 947 377Z";

/** The AQAR logo (brand file aqar-logo-*.svg); takes the text colour, blue in the menu. */
export function AqarLogo({ label }: { label?: string }) {
  return <svg className="lg" viewBox="0 0 1000 863" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <path fill="currentColor" fillRule="evenodd" d={LOGO_PATH} /></svg>;
}

/** The Omani rial sign (brand file omani-rial-symbol.svg), the size of the text around it. */
export function RialSign({ label = "OMR" }: { label?: string }) {
  return <svg className="rs" viewBox="0 0 1001 527" role="img" aria-label={label}><path fillRule="evenodd" d={RIAL_PATH} /></svg>;
}

/** "﷼ 1,500": the sign then the amount, kept together in either language. */
export function Money({ amount, label }: { amount: string; label?: string }) {
  return <span className="cur" dir="ltr"><RialSign label={label} /><span>{amount}</span></span>;
}
