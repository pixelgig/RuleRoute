-- RuleRoute Seed Data: 10 Core Verified Indian Transport Rules + 15 State Thresholds
-- Run with: wrangler d1 execute transit-rules-db --local --file=./seed.sql

-- =====================================================================
-- 1. VERIFIED RULES (status = 'approved')
-- =====================================================================

INSERT OR IGNORE INTO rules (
  slug, category, title, rule_ref, effective_date,
  summary_plain, summary_hindi, old_rule_note, source_url, status, last_verified_at
) VALUES
(
  'ewb-interstate-threshold-50000',
  'e-Way Bill',
  'Inter-State e-Way Bill Mandatory Above ₹50,000 Consignment Value',
  'CGST Rule 138(1)',
  '2018-04-01',
  'An e-Way Bill (Form GST EWB-01) is mandatory before starting movement of goods for any inter-state supply where the consignment value exceeds ₹50,000 (inclusive of GST, excluding exempt supply value). Mandatory regardless of value for inter-state job work transfers by a registered principal and inter-state movement of handicraft goods by exempt suppliers.',
  '50,000 रुपये से अधिक के अंतर-राज्यीय (inter-state) माल परिवहन के लिए माल रवाना करने से पहले ई-वे बिल (EWB-01) बनाना अनिवार्य है। इस सीमा में GST शामिल है लेकिन कर-मुक्त (exempt) माल की कीमत नहीं।',
  'Pre-GST era required state-specific road permits / Form 402 / Sugam / Waybills at every state border checkpost. Rule 138 replaced them with a single nationwide electronic e-Way Bill.',
  'https://cbic-gst.gov.in/gst-goods-services-rates.html',
  'approved',
  '2026-12-24'
),
(
  'ewb-validity-200km-per-day',
  'e-Way Bill',
  'e-Way Bill Validity: 1 Day per 200 km (20 km for ODC / Multimodal)',
  'CGST Rule 138(10) / Notification 94/2020-CT',
  '2021-01-01',
  'Normal cargo e-Way Bills are valid for 1 day for up to 200 km of road distance, plus 1 additional day for every subsequent 200 km or part thereof. For Over Dimensional Cargo (ODC) or multimodal shipment where at least one leg involves ship, validity is 1 day for up to 20 km and 1 additional day per 20 km thereafter. One day expires at midnight following the date of Part-B generation.',
  'सामान्य माल के लिए ई-वे बिल की वैधता 200 किमी तक 1 दिन और अगले हर 200 किमी (या उसके भाग) के लिए 1 अतिरिक्त दिन होती है। ODC (ओवर डाइमेंशनल कार्गो) या शिप-आधारित मल्टीमॉडल माल के लिए यह सीमा 20 किमी प्रति दिन है।',
  'Old Rule: Before 1 January 2021, validity was 1 day per 100 km for regular cargo. Notification 94/2020-CT doubled the daily distance slab to 200 km per day.',
  'https://ewaybillgst.gov.in/MainMenu/EwbOverview.aspx',
  'approved',
  '2026-12-24'
),
(
  'ewb-validity-extension-window',
  'e-Way Bill',
  'Extending an Expiring e-Way Bill (8 Hours Before to 8 Hours After)',
  'CGST Rule 138(10) Proviso',
  '2019-06-28',
  'If goods cannot reach the destination before expiry due to exceptional circumstances (breakdown, traffic block, weather, or accident), the transporter can extend validity on the portal starting 8 hours before expiry and up to 8 hours after expiry. Part-B details and the current location PIN code must be updated while extending. Once the 8-hour post-expiry window closes, the EWB cannot be extended.',
  'यदि गाड़ी खराब होने, जाम या दुर्घटना के कारण माल समय पर न पहुंच पाए, तो ट्रांसपोर्टर वैधता समाप्त होने से 8 घंटे पहले से लेकर समाप्त होने के 8 घंटे बाद तक ई-वे बिल बढ़ा सकता है। 8 घंटे बीतने के बाद विस्तार संभव नहीं है।',
  'Old Rule: Earlier extensions were allowed only after expiry between 00:00 and 08:00 hours. Updated portal logic allows extension 8 hours before and up to 8 hours after expiry.',
  'https://ewaybillgst.gov.in/MainMenu/EwbOverview.aspx',
  'approved',
  '2026-12-24'
),
(
  'ewb-part-b-transshipment-breakdown',
  'e-Way Bill',
  'Part-B Update, Transshipment & 50 km Intra-State Exemption',
  'CGST Rule 138(5) & 138(10)',
  '2018-04-01',
  'Part-B (vehicle number / transport doc number) must be updated before movement begins. Exception: Part-B is not required for intra-state transport up to 50 km from consignor to transporter hub or from transporter hub to consignee. When transferring goods to another vehicle during transit (transshipment or breakdown), the transporter must update the new vehicle number in Part-B on the same e-Way Bill before resuming movement.',
  'माल ले जाने से पहले Part-B (गाड़ी नंबर) भरना जरूरी है। छूट: माल भेजने वाले से ट्रांसपोर्टर गोदाम (या गोदाम से ग्राहक) तक 50 किमी के भीतर intra-state ढुलाई के लिए Part-B जरूरी नहीं है। गाड़ी बदलने या खराब होने पर नया गाड़ी नंबर Part-B में अपडेट करें।',
  'Old Rule: Initial draft of Rule 138 kept the Part-B exemption distance at 10 km; Notification 12/2018-CT raised it to 50 km.',
  'https://ewaybillgst.gov.in/MainMenu/EwbOverview.aspx',
  'approved',
  '2026-12-24'
),
(
  'ewb-multi-vehicle-movement',
  'e-Way Bill',
  'Multi-Vehicle Movement Under One e-Way Bill (Change to Multi-Vehicle)',
  'CGST Rule 138(5A)',
  '2018-09-04',
  'When a single consignment covered by one invoice/e-Way Bill is transported in multiple smaller vehicles due to vehicle capacity or transshipment, the transporter must choose "Change to Multi-Vehicle" on the portal after generating the original EWB. Total quantity, source, and destination cannot change, and each sub-vehicle must carry its updated Part-B details along with the original invoice/LR reference.',
  'यदि एक ही बिल/ई-वे बिल का माल वजन या ट्रांसशिपमेंट के कारण एक से ज्यादा छोटी गाड़ियों में जाता है, तो पोर्टल पर "Change to Multi-Vehicle" विकल्प चुनकर प्रत्येक गाड़ी का Part-B और मात्रा दर्ज करनी होती है।',
  'Old Rule: Prior to Rule 138(5A), splitting one invoice across multiple vehicles caused roadside detention because one EWB could map to only one active vehicle number.',
  'https://ewaybillgst.gov.in/MainMenu/EwbOverview.aspx',
  'approved',
  '2026-12-24'
),
(
  'invoice-lr-bill-to-ship-to-hsn',
  'Tax Invoice & LR',
  'Transit Documents: Tax Invoice, Bill-To/Ship-To, HSN & Bilti/LR',
  'CGST Rule 138A & Rule 46',
  '2018-04-01',
  'The person-in-charge of the conveyance must carry (physically or electronically) the Tax Invoice/Bill of Supply/Delivery Challan and the e-Way Bill number. For Bill-To/Ship-To transactions, only one e-Way Bill is required with Bill-To as recipient and Ship-To address as place of delivery; the invoice must clearly display HSN codes and matching taxable value. Always carry the Bilti / Consignment Note (LR) showing consignor, consignee, package count, weight, and GST liability.',
  'गाड़ी चालक के पास टैक्स इनवॉइस (या डिलीवरी चालान), ई-वे बिल नंबर और बिल्टी/LR होना जरूरी है। Bill-To/Ship-To मामले में एक ही ई-वे बिल काफी है जिसमें डिलीवरी पता Ship-To का हो और बिल पर HSN कोड सही दर्ज हो।',
  'Updated: e-Invoice QR code (Invoice Reference Number / IRN) can be verified electronically via EWB/IRN apps, removing the need for duplicate printed invoice copies where e-invoicing applies.',
  'https://cbic-gst.gov.in/gst-goods-services-rates.html',
  'approved',
  '2026-12-24'
),
(
  'delivery-challan-non-supply-movement',
  'Tax Invoice & LR',
  'Delivery Challan Required for Non-Supply Movement (Job Work, Repairs, Line Sales)',
  'CGST Rule 55',
  '2017-07-01',
  'When goods move without an immediate sale/tax invoice — such as supply of liquid gas where quantity is unknown, transportation for job work, movement for reasons other than supply (repairs, demos, branch transfers on returnable basis), or SKD/CKD lots — the consignor must issue a serially numbered Delivery Challan in triplicate (Original for Consignee, Duplicate for Transporter, Triplicate for Consignor) alongside the e-Way Bill.',
  'जब माल बिना बिक्री के जाता है (जैसे जॉब वर्क, रिपेयर, डेमो या गैस सप्लाई जहां मात्रा तय न हो), तो टैक्स इनवॉइस की जगह 3 प्रतियों में सीरियल नंबर वाला डिलीवरी चालान (Delivery Challan) और ई-वे बिल साथ रखें।',
  'No major change to core Rule 55 format; note that inter-state job work requires an e-Way Bill regardless of consignment value (even below ₹50,000).',
  'https://cbic-gst.gov.in/gst-goods-services-rates.html',
  'approved',
  '2026-12-24'
),
(
  'detention-minor-clerical-errors-circular-64',
  'Detention / Sec 129',
  'Minor Clerical Errors: No Heavy Section 129 Penalty (Nominal ₹500+₹500)',
  'CBIC Circular 64/38/2018-GST',
  '2018-09-14',
  'Proper officers shall NOT impose full Section 129 detention/penalty merely for minor clerical errors when the consignment is accompanied by a valid invoice and e-Way Bill without intent to evade tax. Covered minor errors include: spelling mistakes in consignor/consignee name (GSTIN correct), error in address where PIN/locality is clear, 1-2 digit error in vehicle number, or incorrect PIN code without changing validity period. Instead, a nominal penalty of ₹500 CGST + ₹500 SGST (or ₹1,000 IGST) under Section 125 applies.',
  'यदि सही इनवॉइस और ई-वे बिल मौजूद है और टैक्स चोरी की मंशा नहीं है, तो छोटी लिपिकीय गलतियों (नाम की स्पेलिंग, गाड़ी नंबर में 1-2 अंक की गलती, पते या पिन कोड की मामूली गलती) पर धारा 129 का भारी जुर्माना नहीं लगेगा। केवल ₹500 CGST + ₹500 SGST (या ₹1,000 IGST) का जुर्माना लागू होता है।',
  'Old Rule / Practice: Prior to Circular 64/38/2018, officers routinely seized vehicles and demanded 100% tax + 100% penalty for minor typos in Part-B or PIN codes.',
  'https://cbic-gst.gov.in/pdf/circular-cgst-64.pdf',
  'approved',
  '2026-12-24'
),
(
  'detention-sec-129-penalty-structure',
  'Detention / Sec 129',
  'Section 129 Detention Penalty: 200% of Tax (or 50% Value if Owner Unknown)',
  'CGST Act Section 129(1) (Finance Act 2021)',
  '2022-01-01',
  'For taxable goods detained in transit for contravention of GST transit rules (e.g. missing EWB, invalid Part-B with evasion intent, missing invoice): (a) If the owner comes forward, penalty equals 200% of tax payable (2% of value for exempted goods or ₹25,000, whichever is less). (b) If the owner does not come forward, penalty equals 50% of goods value or 200% of tax payable, whichever is higher (5% of value for exempted goods or ₹25,000, whichever is less).',
  'टैक्स चोरी या बिना ई-वे बिल/इनवॉइस माल पकड़े जाने पर धारा 129 के तहत: यदि मालिक सामने आता है तो देय टैक्स का 200% जुर्माना (कर-मुक्त माल पर कीमत का 2% या ₹25,000 जो कम हो)। यदि मालिक सामने नहीं आता तो माल कीमत का 50% या टैक्स का 200%, जो अधिक हो।',
  'Old Rule: Before 1 January 2022, Section 129 demanded payment of 100% tax PLUS 100% penalty (or 50% value less tax if owner absent) and had no mandatory 25% pre-deposit for appeal. Finance Act 2021 delinked tax from penalty and set penalty at 200% of tax.',
  'https://cbic-gst.gov.in/gst-goods-services-rates.html',
  'approved',
  '2026-12-24'
),
(
  'morth-axle-load-gvw-limits',
  'MoRTH / RTO',
  'Revised Safe Axle Weight & GVW Limits for Goods Carriages + Roadside Papers',
  'MoRTH S.O. 3467(E) & MV Act Sec 130',
  '2018-07-16',
  'MoRTH enhanced safe axle weight limits for heavy goods vehicles: Single front axle (2 tyres) = 7.5 tonnes; Single rear axle (4 tyres) = 11.5 tonnes; Tandem rear axle (8 tyres) = 21 tonnes; Tridem rear axle (12 tyres) = 27 tonnes. Vehicles must carry valid Registration (RC), National/State Permit, Fitness Certificate, Insurance, PUC, and Driver DL (accepted digitally via DigiLocker / mParivahan under Rule 139 of CMVR). Overloading attracts Motor Vehicles Act penalties and excess load offloading.',
  'MoRTH की अधिसूचना के अनुसार सुरक्षित एक्सल वजन सीमा: सिंगल फ्रंट एक्सल (2 टायर) 7.5 टन, सिंगल रियर (4 टायर) 11.5 टन, टैंडम (8 टायर) 21 टन, और ट्राइडेम (12 टायर) 27 टन। RC, परमिट, फिटनेस, बीमा, PUC और ड्राइविंग लाइसेंस (DigiLocker/mParivahan पर मान्य) साथ रखें।',
  'Old Rule: Prior to July 2018, safe axle weights were lower (e.g., 6T front, 10.2T single rear, 19T tandem, 24T tridem). S.O. 3467(E) increased rated load capacity by ~20–25% for compliant multi-axle trucks.',
  'https://morth.nic.in/',
  'approved',
  '2026-12-24'
);

-- =====================================================================
-- 2. STATE-WISE INTRA-STATE E-WAY BILL THRESHOLDS (15 Major States)
-- =====================================================================

INSERT OR IGNORE INTO state_thresholds (
  state_code, state_name, intrastate_limit, notes, source_url, last_verified_at
) VALUES
('MH', 'Maharashtra', '₹1,00,000', 'Exempt for intra-state movement up to ₹1 lakh; inter-state remains ₹50,000.', 'https://ewaybillgst.gov.in/', '2026-12-24'),
('DL', 'Delhi', '₹1,00,000', 'Higher ₹1 lakh limit applies to intra-state (B2B/B2C) movement within NCT Delhi.', 'https://ewaybillgst.gov.in/', '2026-12-24'),
('KA', 'Karnataka', '₹50,000', 'Standard ₹50,000 limit for taxable goods movement inside Karnataka.', 'https://ewaybillgst.gov.in/', '2026-12-24'),
('TN', 'Tamil Nadu', '₹1,00,000', 'Intra-state threshold raised to ₹1 lakh for most taxable goods (certain specified items exempt).', 'https://ewaybillgst.gov.in/', '2026-12-24'),
('GJ', 'Gujarat', '₹50,000', '₹50,000 threshold for intra-state movement; notified exemptions apply to select commodities.', 'https://ewaybillgst.gov.in/', '2026-12-24'),
('UP', 'Uttar Pradesh', '₹50,000', 'Standard ₹50,000 intra-state threshold across UP; verify special notified goods.', 'https://ewaybillgst.gov.in/', '2026-12-24'),
('RJ', 'Rajasthan', '₹1,00,000', 'Raised intra-state threshold of ₹1 lakh within Rajasthan (except specified restricted goods).', 'https://ewaybillgst.gov.in/', '2026-12-24'),
('WB', 'West Bengal', '₹1,00,000', '₹1 lakh intra-state threshold for movement within West Bengal.', 'https://ewaybillgst.gov.in/', '2026-12-24'),
('TS', 'Telangana', '₹50,000', 'Standard ₹50,000 intra-state consignment limit.', 'https://ewaybillgst.gov.in/', '2026-12-24'),
('AP', 'Andhra Pradesh', '₹50,000', 'Standard ₹50,000 intra-state consignment limit.', 'https://ewaybillgst.gov.in/', '2026-12-24'),
('KL', 'Kerala', '₹50,000', 'Standard ₹50,000 intra-state limit; extra vigil on notified commodities.', 'https://ewaybillgst.gov.in/', '2026-12-24'),
('MP', 'Madhya Pradesh', '₹50,000', '₹50,000 intra-state threshold applies for taxable goods within MP.', 'https://ewaybillgst.gov.in/', '2026-12-24'),
('HR', 'Haryana', '₹50,000', 'Standard ₹50,000 intra-state consignment limit.', 'https://ewaybillgst.gov.in/', '2026-12-24'),
('PB', 'Punjab', '₹1,00,000', 'Higher ₹1 lakh threshold for intra-state movement in Punjab.', 'https://ewaybillgst.gov.in/', '2026-12-24'),
('BR', 'Bihar', '₹2,00,000', 'Higher ₹2 lakh intra-state threshold within Bihar (inter-state remains ₹50,000).', 'https://ewaybillgst.gov.in/', '2026-12-24');
