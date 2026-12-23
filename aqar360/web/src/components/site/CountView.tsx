"use client";

import { useEffect } from "react";

/** One view per listing per browser session, for the owner's dashboard; never blocks or breaks the page. */
export function CountView({ code }: { code: string }) {
  useEffect(() => {
    try {
      const key = `aqar_viewed_${code}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch { /* storage blocked: count anyway */ }
    fetch("/api/views", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) })
      .catch(() => undefined);
  }, [code]);
  return null;
}
