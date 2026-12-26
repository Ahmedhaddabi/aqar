// A listing is for rent or for sale, each with its own price, internal lowest, negotiation, description, terms and notes. The offer it has now is
// in the listing's own fields; when it changes to the other one, these are put aside (other_offer) and come back if it changes again, so a rent's
// text or price never stands on a sale.
import type { OfferPart, properties } from "@/db/schema";

type Listing = typeof properties.$inferSelect;
export type Purpose = Listing["purpose"];
const NOTHING = { price: null, lowest: null, negotiable: null, descriptionAr: "", descriptionEn: "", termsAr: "", termsEn: "", internalNote: "" };

const partOf = (p: Listing, offer: "rent" | "sale"): OfferPart => ({ offer, price: offer === "rent" ? p.rentPrice : p.salePrice, lowest: offer === "rent" ? p.lowestRent : p.lowestSale,
  negotiable: p.negotiable, descriptionAr: p.descriptionAr, descriptionEn: p.descriptionEn, termsAr: p.termsAr, termsEn: p.termsEn, internalNote: p.internalNote });

/** What was kept of the offer it does not have now (for the form's other side). */
export function keptPart(p: Listing | undefined, offer: "rent" | "sale"): OfferPart {
  const kept = p?.otherOffer?.offer === offer ? p.otherOffer : null;
  // (A price saved before offers were kept apart may still stand in its own column.)
  return { offer, ...NOTHING, ...kept, price: kept?.price ?? (offer === "rent" ? p?.rentPrice : p?.salePrice) ?? null, lowest: kept?.lowest ?? (offer === "rent" ? p?.lowestRent : p?.lowestSale) ?? null };
}

/** The fields to write when a listing changes from rent to sale or back: the old side put aside, the kept one brought back. Empty when it does not change sides. */
export function changeOffer(p: Listing, to: Purpose): Partial<Listing> {
  if (p.purpose === to || to === "sale_or_rent" || p.purpose === "sale_or_rent") return {};
  const back = keptPart(p, to);
  return { otherOffer: partOf(p, p.purpose), negotiable: back.negotiable, descriptionAr: back.descriptionAr, descriptionEn: back.descriptionEn, termsAr: back.termsAr, termsEn: back.termsEn, internalNote: back.internalNote,
    ...(to === "rent" ? { rentPrice: back.price, lowestRent: back.lowest, salePrice: null, lowestSale: null } : { salePrice: back.price, lowestSale: back.lowest, rentPrice: null, lowestRent: null }) };
}

/** What to keep of the other offer when the form is saved as `to` (the form sends only the boxes of its own offer). */
export function otherAfterSave(had: Listing | undefined, to: Purpose): OfferPart | null {
  if (!had || to === "sale_or_rent") return had?.otherOffer ?? null;
  const other = to === "rent" ? "sale" : "rent", part = had.purpose === other ? partOf(had, other) : keptPart(had, other), { offer: _, ...rest } = part;
  return Object.values(rest).some((v) => v !== null && v !== "") ? part : null;
}
