"use client";

import { Children, type ReactNode, useCallback, useEffect, useRef, useState } from "react";

/** Swipe row of the approved design: the middle card centred, cards outside the column dimmed, dots below,
 *  mouse drag on desktop, arrow keys. */
export function Carousel({ children, label, itemLabel }: { children: ReactNode; label: string; itemLabel: string }) {
  const row = useRef<HTMLDivElement>(null);
  const items = Children.toArray(children);
  const [active, setActive] = useState(0);
  const [scrolls, setScrolls] = useState(false);

  const centre = useCallback((i: number, smooth = true) => {
    const c = row.current;
    const el = c?.children[i] as HTMLElement | undefined;
    if (!c || !el) return;
    const a = el.getBoundingClientRect(), b = c.getBoundingClientRect();
    c.scrollBy({ left: a.left + a.width / 2 - (b.left + b.width / 2), behavior: smooth ? "smooth" : "auto" });
  }, []);

  const update = useCallback(() => {
    const c = row.current;
    if (!c) return;
    const b = c.getBoundingClientRect(), mid = b.left + b.width / 2;
    const col = Math.min(window.innerWidth - 40, 980), edge = (window.innerWidth - col) / 2;
    let best = 0, bd = Infinity;
    [...c.children].forEach((el, i) => {
      const a = el.getBoundingClientRect();
      const d = Math.abs(a.left + a.width / 2 - mid);
      if (d < bd) { bd = d; best = i; }
      el.classList.toggle("dim", a.left < edge - 4 || a.right > window.innerWidth - edge + 4);
    });
    setActive(best);
    setScrolls(c.scrollWidth > c.clientWidth + 4);
  }, []);

  useEffect(() => {
    const c = row.current;
    if (!c) return;
    requestAnimationFrame(() => { centre(Math.floor((c.children.length - 1) / 2), false); update(); });
    const ro = new ResizeObserver(update);
    ro.observe(c);
    // Mouse drag (touch scrolls natively).
    let sx = 0, sl = 0, down = false, moved = false;
    const onDown = (e: PointerEvent) => { if (e.pointerType !== "mouse") return; down = true; moved = false; sx = e.clientX; sl = c.scrollLeft; };
    const onMove = (e: PointerEvent) => {
      if (!down) return;
      const dx = e.clientX - sx;
      if (Math.abs(dx) > 5) { moved = true; c.classList.add("drag"); }
      if (moved) c.scrollLeft = sl - dx;
    };
    const onUp = () => {
      if (!down) return;
      down = false;
      if (moved) {
        c.classList.remove("drag");
        const w = (c.firstElementChild as HTMLElement).offsetWidth + 20;
        c.scrollTo({ left: Math.round(c.scrollLeft / w) * w, behavior: "smooth" });
      }
    };
    const onClick = (e: MouseEvent) => { if (moved) { e.preventDefault(); moved = false; } };
    c.addEventListener("pointerdown", onDown);
    addEventListener("pointermove", onMove);
    addEventListener("pointerup", onUp);
    c.addEventListener("click", onClick, true);
    return () => {
      ro.disconnect();
      c.removeEventListener("pointerdown", onDown);
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerup", onUp);
      c.removeEventListener("click", onClick, true);
    };
  }, [centre, update]);

  const step = (dir: number) => {
    const c = row.current;
    if (!c?.firstElementChild) return;
    const rtl = getComputedStyle(c).direction === "rtl" ? -1 : 1;
    c.scrollBy({ left: ((c.firstElementChild as HTMLElement).offsetWidth + 20) * dir * rtl, behavior: "smooth" });
  };

  return (
    <div className="cwrap">
      <div className="car" ref={row} onScroll={update} tabIndex={0} aria-label={label}
        onKeyDown={(e) => { if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); step(e.key === "ArrowRight" ? 1 : -1); } }}>
        {items}
      </div>
      <div className="cdots" role="tablist" aria-label={label} style={{ visibility: scrolls ? "visible" : "hidden" }}>
        {items.map((_, i) => (
          <button key={i} type="button" role="tab" aria-selected={i === active} className={i === active ? "on" : undefined}
            aria-label={itemLabel.replace("{n}", String(i + 1))} onClick={() => centre(i)} />
        ))}
      </div>
    </div>
  );
}
