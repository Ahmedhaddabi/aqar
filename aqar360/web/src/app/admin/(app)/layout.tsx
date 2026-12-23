import { after } from "next/server";
import { type ReactNode, Suspense } from "react";

import { newRequestCount } from "@/admin/crm";
import { adminDict, adminLang } from "@/admin/i18n";
import { adminMenu } from "@/admin/menu";
import { Nav } from "@/admin/Nav";
import { Progress } from "@/admin/Progress";
import { agentOpenCount, maybeRunAgent } from "@/lib/agent";
import { maybeRunAssignments } from "@/lib/assign";
import { canOpen, requireUser } from "@/lib/auth";
import { unreadCount } from "@/lib/notify";

export default async function AdminAppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  // Requests nobody answered in time move to the next person (at most every 10 minutes, after the page is sent).
  after(() => maybeRunAssignments().catch((e) => console.error("reassign failed:", (e as Error).message)));
  // The agent re-compares our own data at most hourly (reading the web is the daily run's job).
  if (user.role !== "agent") after(() => maybeRunAgent().catch((e) => console.error("agent failed:", (e as Error).message)));
  const lang = await adminLang(user.language);
  const T = adminDict(lang);
  const crm = canOpen(user, "crm");
  const [unread, requestCount, agentCount] = await Promise.all([unreadCount(user.id), crm ? newRequestCount(user) : 0, crm && user.role !== "agent" ? agentOpenCount() : 0]);
  const { groups, news } = adminMenu(user, T, { requests: requestCount, agents: agentCount });
  return (
    <div className="a-shell">
      <Nav groups={groups} news={news} account={{ href: "/admin/account", label: T.nav.account, icon: "user" }} unread={unread} t={T.nav} lang={lang}
        userName={user.name} roleLabel={T.roles[user.role]} />
      <Suspense><Progress /></Suspense>
      <main className="a-main" id="main">{children}</main>
    </div>
  );
}
