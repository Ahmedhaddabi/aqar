"use client";

import type { ReactNode } from "react";

/** A button that scrolls smoothly to a section of the page. */
export function ScrollButton({ target, className, children }: { target: string; className?: string; children: ReactNode }) {
  return <button type="button" className={className}
    onClick={() => document.getElementById(target)?.scrollIntoView({ behavior: "smooth", block: "start" })}>{children}</button>;
}
