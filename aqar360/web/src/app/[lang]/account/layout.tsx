import { notFound } from "next/navigation";

import { features } from "@/lib/config";

import "../../customer.css";

/** Customer account pages: private, never cached; the portal sections inside use the customer styles. */
export const dynamic = "force-dynamic";

/** Customer log in and sign up are hidden for now (client feedback 2026-12-08): staff enter everything from the admin.
 *  Kept for later, when customers can add their own properties: set NEXT_PUBLIC_SHOW_ACCOUNTS=1. */
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  if (!features.customerAccounts) notFound();
  return children;
}
