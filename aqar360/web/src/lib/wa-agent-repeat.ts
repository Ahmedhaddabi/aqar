/**
 * Our reply is (nearly) one we already sent, though the customer has since written something else: it answers an older
 * question. Not when they repeat themselves ("again please", the same words): then the same answer is right.
 */
export function repeatsReply(text: string, turns: { role: string; content: string }[]): boolean {
  const words = (t: string) => new Set(t.replace(/https?:\S+/g, " ").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1));
  const alike = (a: Set<string>, b: Set<string>) => { const both = [...a].filter((w) => b.has(w)).length; return both / Math.max(1, a.size + b.size - both); };
  const now = words(text), ask = turns.at(-1)?.role === "user" ? words(turns.at(-1)!.content) : new Set<string>();
  if (now.size < 12 || !ask.size) return false;
  return turns.some((t, i) => t.role === "assistant" && alike(now, words(t.content)) >= 0.75
    && !(turns[i - 1]?.role === "user" && alike(ask, words(turns[i - 1].content)) >= 0.6));
}
