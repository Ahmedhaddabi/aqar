"use client";

import { useEffect } from "react";

/**
 * wa.me links open the WhatsApp app. On a computer without the app installed that fails,
 * so on desktop every wa.me link on the site opens WhatsApp Web instead (same number, same message).
 */
export function WaDesktop() {
  useEffect(() => {
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    if (mobile) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href^='https://wa.me/']") as HTMLAnchorElement | null;
      if (!a || e.defaultPrevented || e.button !== 0) return;
      const url = new URL(a.href);
      const phone = url.pathname.replace(/[^\d]/g, "");
      if (!phone) return;
      e.preventDefault();
      const text = url.searchParams.get("text");
      const web = `https://web.whatsapp.com/send?phone=${phone}${text ? `&text=${encodeURIComponent(text)}` : ""}`;
      window.open(web, "_blank", "noopener,noreferrer");
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
