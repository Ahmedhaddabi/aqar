"use client";

/** The browser's print window, where the page can be saved as a PDF. */
export function PrintPage({ label }: { label: string }) {
  return <button type="button" className="btn primary" onClick={() => window.print()}>{label}</button>;
}
