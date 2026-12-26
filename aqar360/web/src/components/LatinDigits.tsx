"use client";

import { useEffect } from "react";

import { latinDigits } from "@/lib/text";

const ARABIC = /[٠-٩۰-۹]/;

/** Every page shows and takes 0-9 only (the client's wish of 26 December): whatever a customer or a colleague wrote with ٠-٩ is shown with 0-9, and
 *  so is what is being typed. */
export function LatinDigits() {
  useEffect(() => {
    const fix = (root: Node) => {
      if (root.nodeType === Node.TEXT_NODE) { if (ARABIC.test(root.nodeValue ?? "")) root.nodeValue = latinDigits(root.nodeValue!); return; }
      if (!(root instanceof Element) || root.closest("[contenteditable=true]")) return;
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) if (ARABIC.test(n.nodeValue ?? "") && n.parentElement?.tagName !== "SCRIPT") n.nodeValue = latinDigits(n.nodeValue!);
    };
    const typed = (e: Event) => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) || (e as InputEvent).isComposing || !ARABIC.test(el.value)) return;
      const at = el.selectionStart, value = latinDigits(el.value);
      // (React keeps its own copy of the value: through the element's own setter it hears of the change.)
      Object.getOwnPropertyDescriptor(el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype, "value")!.set!.call(el, value);
      try { el.setSelectionRange(at, at); } catch { /* some kinds of field have no cursor to put back */ }
    };
    // A number box throws ٠-٩ away before anyone hears of them: there they are put in as 0-9, typed or pasted.
    const toNumber = (e: Event) => {
      const el = e.target, t = e instanceof InputEvent ? e.data : (e as ClipboardEvent).clipboardData?.getData("text");
      if (!(el instanceof HTMLInputElement) || el.type !== "number" || !t || !ARABIC.test(t) || !e.cancelable) return;
      e.preventDefault();
      document.execCommand("insertText", false, latinDigits(t).replace(/٫/g, ".").replace(/[^\d.-]/g, ""));
    };
    fix(document.body);
    for (const el of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")) if (ARABIC.test(el.value)) el.value = latinDigits(el.value);
    const seen = new MutationObserver((list) => { for (const m of list) { if (m.type === "characterData") fix(m.target); else m.addedNodes.forEach(fix); } });
    seen.observe(document.body, { childList: true, subtree: true, characterData: true });
    document.addEventListener("input", typed, true);
    document.addEventListener("beforeinput", toNumber, true);
    document.addEventListener("paste", toNumber, true);
    return () => { seen.disconnect(); document.removeEventListener("input", typed, true); document.removeEventListener("beforeinput", toNumber, true); document.removeEventListener("paste", toNumber, true); };
  }, []);
  return null;
}
