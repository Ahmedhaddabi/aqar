"use client";

import { useRef, useState } from "react";

import { Art } from "./art";

/** Full-width photo strip of the approved design: swipe between photos, dots below. Without photos it shows a drawing,
 *  marked as an illustration. */
export function Gallery({ images, title, fallback, illustration, photoLabel }: {
  images: string[]; title: string; fallback: string[]; illustration: string; photoLabel: string;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const slides = images.length ? images : fallback;
  const go = (n: number) => {
    const s = strip.current;
    if (!s) return;
    const rtl = getComputedStyle(s).direction === "rtl" ? -1 : 1;
    s.scrollTo({ left: n * s.clientWidth * rtl, behavior: "smooth" });
  };
  return (
    <>
      <div className="gal" role="region" aria-roledescription="carousel" aria-label={title}>
        <div className="sl" ref={strip} onScroll={(e) => setI(Math.round(Math.abs(e.currentTarget.scrollLeft) / e.currentTarget.clientWidth))}>
          {images.length ? images.map((src, n) => <img key={src} src={src} alt={n === 0 ? title : ""} loading={n ? "lazy" : "eager"} />)
            : fallback.map((svg, n) => <div key={n}><Art svg={svg} /></div>)}
        </div>
        {!images.length && <span className="demo">{illustration}</span>}
      </div>
      {slides.length > 1 && (
        <div className="gdots">
          {slides.map((_, n) => <button key={n} type="button" className={n === i ? "on" : undefined} aria-label={`${photoLabel} ${n + 1}`} onClick={() => go(n)} />)}
        </div>
      )}
    </>
  );
}
