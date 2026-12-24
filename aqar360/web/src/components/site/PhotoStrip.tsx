"use client";

import { type MouseEvent, useRef, useState } from "react";

import { Art } from "./art";

const CHEV = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 6l6 6-6 6" /></svg>;

/** Swipeable photos (final design 2026-12-12): swipe or use the arrows; dots show where you are. Without photos, a drawing.
 *  Works inside a card link: the arrows don't open the listing. */
export function PhotoStrip({ images, captions, fallback, alt = "", prevLabel, nextLabel, onOpen }: {
  images: string[]; /** what a photo shows ("المطبخ"), by its address */ captions?: Record<string, string>; fallback: string; alt?: string; prevLabel: string; nextLabel: string; onOpen?: (i: number) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const n = images.length || 1;
  const go = (e: MouseEvent, step: number) => {
    e.preventDefault();
    e.stopPropagation();
    const s = strip.current;
    if (!s) return;
    const rtl = getComputedStyle(s).direction === "rtl" ? -1 : 1;
    s.scrollBy({ left: s.clientWidth * step * rtl, behavior: "smooth" });
  };
  return (
    <div className={`sw${i === 0 ? " at0" : ""}${i === n - 1 ? " atN" : ""}`}>
      <div className="swt" ref={strip} onClick={onOpen ? () => onOpen(i) : undefined}
        onScroll={(e) => setI(Math.min(n - 1, Math.round(Math.abs(e.currentTarget.scrollLeft) / (e.currentTarget.clientWidth || 1))))}>
        {images.length ? images.map((src, k) => (
          <div className="swi" key={src}><img src={src} alt={captions?.[src] || (k === 0 ? alt : "")} loading={k ? "lazy" : undefined} draggable={false} />{captions?.[src] && <span className="swcap">{captions[src]}</span>}</div>
        )) : <div className="swi"><Art svg={fallback} /></div>}
      </div>
      {n > 1 && (
        <>
          <button type="button" className="swb prev" aria-label={prevLabel} onClick={(e) => go(e, -1)}>{CHEV}</button>
          <button type="button" className="swb next" aria-label={nextLabel} onClick={(e) => go(e, 1)}>{CHEV}</button>
          <div className="swd" aria-hidden="true">{Array.from({ length: n }, (_, k) => <i key={k} className={k === i ? "on" : undefined} />)}</div>
        </>
      )}
    </div>
  );
}
