import { notFound } from "next/navigation";

import { features } from "@/lib/config";

/** Hidden for now (client feedback 2026-12-08): site and project consulting. Kept for later: set NEXT_PUBLIC_SHOW_CONSULTING=1 to show it again. */
export default function Gate({ children }: { children: React.ReactNode }) {
  if (!features.consulting) notFound();
  return children;
}
