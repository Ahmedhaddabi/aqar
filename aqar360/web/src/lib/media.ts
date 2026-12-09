// Instagram and YouTube links that staff paste on a listing, turned into embeds the website can show in place.
export type MediaEmbed = { kind: "instagram" | "youtube"; src: string; url: string; tall: boolean };

export function mediaEmbeds(text: string | null | undefined): MediaEmbed[] {
  const out: MediaEmbed[] = [];
  for (const raw of (text ?? "").split(/\s+/)) {
    let u: URL;
    try { u = new URL(raw.trim()); } catch { continue; }
    if (u.protocol !== "https:") continue;
    const host = u.hostname.replace(/^www\./, "").replace(/^m\./, "");
    const parts = u.pathname.split("/").filter(Boolean);
    if (host === "instagram.com") {
      const i = parts.findIndex((p) => p === "p" || p === "reel" || p === "reels" || p === "tv");
      const id = i >= 0 ? parts[i + 1] : null;
      if (id && /^[\w-]+$/.test(id)) {
        const type = parts[i] === "p" ? "p" : "reel";
        out.push({ kind: "instagram", src: `https://www.instagram.com/${type}/${id}/embed/`, url: `https://www.instagram.com/${type}/${id}/`, tall: true });
      }
    } else if (host === "youtube.com" || host === "youtu.be") {
      const id = host === "youtu.be" ? parts[0] : parts[0] === "shorts" || parts[0] === "embed" ? parts[1] : u.searchParams.get("v");
      if (id && /^[\w-]{6,20}$/.test(id)) {
        out.push({ kind: "youtube", src: `https://www.youtube-nocookie.com/embed/${id}`, url: `https://www.youtube.com/watch?v=${id}`, tall: parts[0] === "shorts" });
      }
    }
  }
  return out.filter((m, i, all) => all.findIndex((x) => x.src === m.src) === i).slice(0, 8);
}
