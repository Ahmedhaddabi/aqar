// A listing photo as a JPEG for WhatsApp. Meta only accepts JPEG or PNG (up to 5 MB) and fetches the photo itself, so
// listing photos (often WebP, or large) are converted here. Only public, verified, available listings; nothing else.
import { NextResponse } from "next/server";
import sharp from "sharp";

import { siteUrl } from "@/lib/config";
import { listingPhotoUrls } from "@/lib/wa-agent";

export async function GET(_request: Request, { params }: { params: Promise<{ code: string; n: string }> }) {
  const { code, n } = await params;
  const urls = await listingPhotoUrls(decodeURIComponent(code));
  const src = urls?.[Number(n)];
  if (!src) return new NextResponse("Not found", { status: 404 });
  try {
    const res = await fetch(/^https?:\/\//.test(src) ? src : `${siteUrl}${src.startsWith("/") ? "" : "/"}${src}`, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return new NextResponse("Not found", { status: 404 });
    const jpeg = await sharp(Buffer.from(await res.arrayBuffer())).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 80, mozjpeg: true }).toBuffer();
    return new NextResponse(new Uint8Array(jpeg), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=86400, s-maxage=604800" } });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
