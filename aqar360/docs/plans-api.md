# Marketing packages: API for the website design

Everything here is public. The admin can change names, contents, platforms and prices at any time (admin page or WhatsApp), so the page must read them from the API and never keep its own copy.

## GET `/api/plans?lang=ar|en`

```json
{ "ok": true, "data": {
  "plans": [{
    "key": "basic", "name": "…", "tagline": "…", "features": ["…"],
    "paid": [{ "key": "meta", "name": "…" }],
    "published_on": [{ "key": "omanreal", "name": "…", "only": "sale" }],
    "prices": [{ "purpose": "sale", "days": 30, "total": 0 }]
  }],
  "purposes": ["sale", "rent"], "days": [30, 60, 90],
  "property_types": ["Apartment", "…"],
  "locations": [{ "value": "khuwair", "label": "…" }],
  "agreements": { "sale": { "id": 1, "version": 1, "title": "…", "url": "…" }, "rent": null },
  "online_payment": false
} }
```

- `plans` is empty when no package is on sale. A hidden package is simply missing.
- `only`: the platform is for that purpose only. Hide it when the owner chose the other one.
- `prices` holds published totals only (OMR, final). Show a price only after purpose and days are chosen. With no matching entry, show "السعر يظهر حسب عقارك" / "The price depends on your property".
- No package may be pre-selected, and platforms are not selectable.
- `agreements.sale` / `.rent` is `null` until the agreement is approved: then hide its checkbox.

## POST `/api/plans/orders` (JSON, from the same site)

| Field | Required | Notes |
|---|---|---|
| `plan`, `purpose`, `days` | yes | from the GET above |
| `property_type` | yes | one of `property_types` |
| `location` | yes | a `value` from `locations`; with `other`, also send `location_other` |
| `asking_price` | yes | number, OMR |
| `description` | no | up to 2000 characters |
| `full_name`, `phone`, `email` | yes | |
| `ownership_declaration`, `privacy_accepted` | yes | must be `true` |
| `terms_id` | when an agreement is in force | the `id` the owner accepted |
| `marketing_consent` | no | |
| `language` | no | `ar` (default) or `en` |
| `idempotency_key` | yes | a random id made once per form: sending twice gives the same order |
| `captcha_token` | when the site uses a captcha | |

Never send a price: the server reads it.

Success: `{ "ok": true, "data": { "order_number", "request_number", "stage", "order_url", "total", "payment_url" } }`.
If `payment_url` is set, go there. Otherwise show the order number and a link to `order_url` (the owner's private page: price, agreement, payment, property details, files, progress and reports).

Errors: `{ "ok": false, "error": { "code", "message", "fields": { "email": "…" } } }`. `message` and `fields` are ready to show.
Codes: `validation_error`, `terms_required` (the agreement changed: load the GET again), `plan_unavailable`, `not_permitted`, `backend_unavailable`.

## Pages that already exist

- `/{lang}/market-my-property`: simple version of the section and form (`src/components/forms/PlanForm.tsx`), to be replaced by the final design.
- `/{lang}/market-my-property/agreement/{sale|rent}`: the agreement in force (404 while it is a draft), with a back link and a download (print to PDF) button.
- `/portal/plan/{id}?…`: the owner's private order page, opened only with the signed link. It also has: accepted agreement, invoice, available / sold / rented, a new asking price, and the final files for 3 months.
