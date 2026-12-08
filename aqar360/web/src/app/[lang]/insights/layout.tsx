import { notFound } from "next/navigation";

import { features } from "@/lib/config";

/** Hidden for now (client feedback 2026-12-08): guides and knowledge. Kept for later: set NEXT_PUBLIC_SHOW_GUIDES=1 to show it again. */
export default function Gate({ children }: { children: React.ReactNode }) {
  if (!features.guides) notFound();
  return children;
}
