"use client";

import { useEffect, useRef, useState } from "react";

import { ICONS } from "./icons";
import { PhotoStrip } from "./PhotoStrip";

const svg = (k: keyof typeof ICONS) => <span className="ic" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[k] }} />;

/** The property page's photos (final design): a tall swipe strip; a tap opens them full screen (Esc or ✕ closes). */
export function PropertyPhotos({ images, captions, fallback, title, illustration, instagram, t }: {
  images: string[]; captions?: Record<string, string>; fallback: string; title: string; illustration: string; instagram: string | null;
  t: { prev: string; next: string; close: string; swipe: string; instagram: string };
}) {
  const [open, setOpen] = useState<number | null>(null);
  const big = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open === null) return;
    document.documentElement.style.overflow = "hidden";
    const strip = big.current?.querySelector<HTMLDivElement>(".swt");
    if (strip) strip.scrollLeft = open * strip.clientWidth * (getComputedStyle(strip).direction === "rtl" ? -1 : 1);
    big.current?.querySelector<HTMLButtonElement>(".lbx")?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    addEventListener("keydown", key);
    return () => { document.documentElement.style.overflow = ""; removeEventListener("keydown", key); };
  }, [open]);
  return (
    <>
      <div className="gal abphoto" id="photos">
        <PhotoStrip images={images} captions={captions} fallback={fallback} alt={title} prevLabel={t.prev} nextLabel={t.next} onOpen={images.length ? setOpen : undefined} />
        {images.length > 0 && <span className="xpand" aria-hidden="true">{svg("expand")}</span>}
        {!images.length && <span className="demo">{illustration}</span>}
        {instagram && <a className="igbtn" href={instagram} target="_blank" rel="noopener noreferrer">{svg("cam")}<span>{t.instagram}</span></a>}
      </div>
      {open !== null && (
        <div className="lb on ph" role="dialog" aria-modal="true" aria-label={title} ref={big}>
          <div className="lbc">
            <PhotoStrip images={images} captions={captions} fallback={fallback} alt={title} prevLabel={t.prev} nextLabel={t.next} />
            <div className="lbn">{t.swipe}</div>
          </div>
          <button type="button" className="lbx" aria-label={t.close} onClick={() => setOpen(null)}>{svg("close")}</button>
        </div>
      )}
    </>
  );
}
