import { type CurrentUser, canOpen } from "@/lib/auth";

import { type AdminDict } from "./i18n";
import type { NavGroup, NavItem } from "./Nav";

/** The side menu (customer admin design, 2026-12-23): only what this person may open. The All apps screen and Ctrl K use the same list. */
export function adminMenu(user: CurrentUser, T: AdminDict, counts: { requests?: number; agents?: number } = {}): { groups: NavGroup[]; news: NavItem[] } {
  const n = T.nav;
  const crm = canOpen(user, "crm"), erp = canOpen(user, "erp"), hr = canOpen(user, "hr"), admin = user.role === "admin";
  const office = crm && user.role !== "agent"; // agents only ever see their part of the CRM
  const groups: NavGroup[] = [
    { label: "", items: [
      ...(crm ? [
        { href: "/admin", label: n.today, icon: "today" }, { href: "/admin/requests", label: n.requests, icon: "inbox", count: counts.requests },
        { href: "/admin/calendar", label: n.calendar, icon: "cal" }, { href: "/admin/customers", label: n.customers, icon: "users" },
      ] satisfies NavItem[] : []),
      ...(office ? [{ href: "/admin/listings", label: n.listings, icon: "building" }, { href: "/admin/listings/photos", label: n.photos, icon: "camera" }] satisfies NavItem[] : []),
    ] },
    { label: n.gSales, items: [
      ...(crm ? [
        { href: "/admin/agreements", label: n.agreements, icon: "pen" }, { href: "/admin/performance", label: n.performance, icon: "trophy" },
        { href: "/admin/whatsapp", label: n.whatsapp, icon: "chat" }, { href: "/admin/assistant", label: n.assistant, icon: "spark" },
      ] satisfies NavItem[] : []),
      ...(office ? [
        { href: "/admin/reports", label: n.reports, icon: "chart" }, { href: "/admin/market", label: n.market, icon: "trend" }, { href: "/admin/reviews", label: n.reviews, icon: "star" },
      ] satisfies NavItem[] : []),
    ] },
    { label: n.gAds, items: office ? [
      { href: "/admin/plans", label: n.campaigns, icon: "ads" }, { href: "/admin/plans/packages", label: n.packages, icon: "grid" },
      { href: "/admin/plans/platforms", label: n.platforms, icon: "card" }, { href: "/admin/plans/reports", label: n.adReports, icon: "chart" },
      { href: "/admin/plans/proposal", label: n.proposal, icon: "send" },
    ] : [] },
    { label: n.gAgents, items: office ? [
      { href: "/admin/agents", label: n.overview, icon: "bot", count: counts.agents }, { href: "/admin/agents/social", label: n.social, icon: "radar" },
      { href: "/admin/agents/sources", label: n.scrapers, icon: "scrape" }, { href: "/admin/agents/matcher", label: n.matcher, icon: "match" },
    ] : [] },
    { label: n.gSite, items: office ? [
      { href: "/admin/site", label: n.site, icon: "globe" }, { href: "/admin/messages", label: n.messages, icon: "mail" }, { href: "/admin/plots", label: n.plots, icon: "map" },
    ] : [] },
    { label: n.money, items: erp ? [
      { href: "/admin/erp", label: n.overview, icon: "today" }, { href: "/admin/invoices", label: n.invoices, icon: "invoice" }, { href: "/admin/jobs", label: n.jobs, icon: "film" },
      { href: "/admin/approvals", label: n.approvals, icon: "checkc" }, { href: "/admin/expenses", label: n.expenses, icon: "cash" }, { href: "/admin/recurring", label: n.recurring, icon: "repeat" },
      { href: "/admin/finance", label: n.finance, icon: "chart" }, { href: "/admin/payment-methods", label: n.payMethods, icon: "card" },
    ] : [] },
    { label: n.team, items: hr ? [
      { href: "/admin/hr", label: n.people, icon: "id" }, { href: "/admin/hr/leave", label: n.leave, icon: "palm" }, { href: "/admin/hr/payroll", label: n.payroll, icon: "wallet" },
      { href: "/admin/hr/renewals", label: n.renewals, icon: "refresh" }, { href: "/admin/hiring", label: n.hiring, icon: "hand" },
    ] : [] },
    { label: n.gMore, items: [
      { href: "/admin/field", label: n.field, icon: "phone" }, { href: "/admin/kb", label: n.kb, icon: "book" }, { href: "/admin/claims", label: n.claims, icon: "receipt" },
      ...(admin ? [
        { href: "/admin/settings", label: n.settings, icon: "gear" }, { href: "/admin/integrations", label: n.integrations, icon: "plug" }, { href: "/admin/users", label: n.users, icon: "team" },
        { href: "/admin/log", label: T.log.title, icon: "clock" },
      ] satisfies NavItem[] : []),
    ] },
  ];
  const news: NavItem[] = [
    ...(crm ? [{ href: "/admin/requests/new", label: n.nRequest, icon: "plus" }] satisfies NavItem[] : []),
    ...(office ? [
      { href: "/admin/listings/photos", label: n.nPhotos, icon: "camera" }, { href: "/admin/plans/proposal", label: n.nProposal, icon: "ads" }, { href: "/admin/plans/reports/new", label: n.nReport, icon: "chart" },
    ] satisfies NavItem[] : []),
    ...(erp ? [{ href: "/admin/invoices/new?kind=invoice", label: n.nInvoice, icon: "invoice" }, { href: "/admin/expenses", label: n.nExpense, icon: "cash" }] satisfies NavItem[] : []),
    { href: "/admin/claims", label: n.nClaim, icon: "receipt" },
  ];
  return { groups: groups.filter((g) => g.items.length), news };
}
