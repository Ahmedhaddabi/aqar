import { notFound } from "next/navigation";

import { features } from "@/lib/config";

/** Hidden for now (client feedback 2026-12-08): market my project, merged into market my property. Kept for later: set NEXT_PUBLIC_SHOW_MARKET_PROJECT=1 to show it again. */
export default function Gate({ children }: { children: React.ReactNode }) {
  if (!features.marketProject) notFound();
  return children;
}
