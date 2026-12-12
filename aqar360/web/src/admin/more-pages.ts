import type { AdminDict } from "./i18n";

type Nav = AdminDict["nav"];
/** Pages taken out of the menu to keep it simple (2026-12-12). They still work; the All apps screen lists them. */
export const MORE_PAGES = (n: Nav, can: { crm: boolean; erp: boolean; hr: boolean; office: boolean; admin: boolean }) => [
  ...(can.crm ? [["/admin/requests/new", n.newEntry], ["/admin/agreements", n.agreements], ["/admin/performance", n.performance], ["/admin/assistant", n.assistant]] : []),
  ...(can.crm && can.office ? [["/admin/agents", n.agentHome], ["/admin/market", n.market], ["/admin/plots", n.plots], ["/admin/messages", n.messages], ["/admin/reviews", n.reviews]] : []),
  ...(can.erp ? [["/admin/jobs", n.jobs], ["/admin/approvals", n.approvals], ["/admin/recurring", n.recurring], ["/admin/payment-methods", n.payMethods], ["/admin/invoice-design", n.invoiceDesign]] : []),
  ...(can.hr ? [["/admin/hr/renewals", n.renewals], ["/admin/hiring", n.hiring]] : []),
  ["/admin/field", n.field], ["/admin/kb", n.kb], ["/admin/claims", n.claims],
] as [string, string][];
