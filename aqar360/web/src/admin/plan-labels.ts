// Words for an order's fields and events, for the owner's page and the admin page: [Arabic, English].
export const FIELDS: Record<string, [string, string]> = {
  address: ["العنوان الكامل *", "Full address *"], map_link: ["رابط الموقع على الخريطة", "Map link"], size_sqm: ["المساحة (م²) *", "Size (m²) *"], bedrooms: ["غرف النوم", "Bedrooms"], bathrooms: ["الحمامات", "Bathrooms"], floor: ["الطابق", "Floor"], parking: ["المواقف", "Parking spaces"],
  furnished: ["الأثاث", "Furnishing"], finishes: ["التشطيبات", "Finishes"], facilities: ["المرافق", "Facilities"], available_from: ["متاح من تاريخ", "Available from"], asking_price: ["السعر المطلوب (ر.ع) *", "Asking price (OMR) *"],
  cheques: ["الشيكات", "Cheques"], advance: ["المقدم", "Advance"], deposit: ["التأمين", "Deposit"], contract_period: ["مدة العقد", "Contract length"], services_included: ["الخدمات المشمولة", "Services included"],
  payment_method: ["طريقة الدفع", "Payment method"], mortgage: ["رهن أو قيود", "Mortgage or restrictions"], ownership_eligibility: ["من يحق له التملك", "Who may own it"], financing: ["التمويل", "Financing"],
  viewing_times: ["أوقات المعاينة المناسبة *", "Suitable viewing times *"], shown_by: ["من يعرض العقار", "Who shows the property"], maintenance_contact: ["التواصل للصيانة", "Maintenance contact"], negotiation: ["حدود التفاوض (داخلي، لا نعرضه للعملاء)", "Negotiation limits (kept private)"], creative_notes: ["ملاحظات للتصوير", "Notes for filming"],
};
export const EVENTS: Record<string, [string, string]> = { created: ["استلمنا الطلب", "Order received"], price: ["تم تأكيد السعر", "Price confirmed"], paid: ["تم استلام الدفعة", "Payment received"], details: ["وصلتنا تفاصيل العقار", "Property details received"], file: ["وصلنا ملف", "File received"],
  price_advice: ["أرسلنا توصية السعر", "Price guidance sent"], price_choice: ["سجلنا قرارك في السعر", "Your price decision was saved"], available: ["أكدت أن العقار متاح", "You confirmed it is available"], not_available: ["أبلغتنا أن العقار غير متاح", "You told us it is not available"], report: ["تقرير جديد", "New report"],
  owner_price: ["غيّرت السعر", "You changed the price"], files_ready: ["ملفاتك النهائية جاهزة", "Your final files are ready"] };
/** Only staff see these. */
const STAFF: Record<string, [string, string]> = { platforms: ["المنصات المطلوبة", "Platforms asked for"], proposal: ["جُهز العرض", "Proposal prepared"], proposal_sent: ["أُرسل العرض", "Proposal sent"], proposal_seen: ["فتح المالك العرض", "The owner opened the proposal"], full_name: ["الاسم", "Name"], location_name: ["الموقع", "Location"], property_type: ["نوع العقار", "Property type"], phone: ["الهاتف", "Phone"], email: ["البريد", "Email"],
  description: ["الوصف", "Description"], price_set: ["حُدد سعر الطلب", "Price set"], task: ["مهمة", "Task"], hidden_unconfirmed: ["أُخفي العقار: لم يؤكد المالك التوفر", "Listing hidden: availability not confirmed"],
  owner_price: ["المالك غيّر السعر", "Owner changed the price"], files_ready: ["أُرسلت الملفات النهائية", "Final files sent"], renew_offer: ["أُرسل عرض التجديد", "Renewal offered"],
  shown_again: ["ظهر العقار مرة أخرى", "Listing shown again"], available: ["المالك أكد التوفر", "Owner confirmed it is available"], not_available: ["المالك: لم يعد متاحا", "Owner: no longer available"] };
export const fieldName = (k: string, ar: boolean) => (STAFF[k] ?? FIELDS[k])?.[ar ? 0 : 1].replace(" *", "") ?? k.replace(/_/g, " ");
export const eventName = (k: string, ar: boolean) => (STAFF[k] ?? EVENTS[k])?.[ar ? 0 : 1] ?? k.replace(/_/g, " ");
