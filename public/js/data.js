// Complete verified dataset extracted from "BR Ticket Comparison" (Nov 2026), extended Dec 2026 with
// MML (St Pancras – Bedford), BML (Victoria / London Bridge – Brighton) and Thameslink cross-London fares from BRFares,
// then South Western lines out of London Waterloo: SWML (to Basingstoke), PDL (to Guildford) and WRL (to Reading via Staines),
// then GWML (Paddington – Oxford), GEML (Liverpool Street – Colchester) and SEML / HS1 (Charing Cross / St Pancras – Ashford) from the RDM fares feed
// 95 stations across WCML, ECML, MML, BML, SWML, PDL, WRL, GWML, GEML, SEML, HS1 and London Zones 1–6 · 589 fares · MKC-EUS benchmark

export const RAILCARDS = [
  { id: 'None', label: 'No Railcard', short: 'None', brCode: '', annualCost: 0 },
  { id: 'Network Railcard', label: 'Network Railcard', short: 'Network', brCode: 'NEW', annualCost: 35 },
  { id: '16-25 Railcard', label: '16–25 Railcard', short: '16–25', brCode: 'YNG', annualCost: 35 },
  { id: '26-30 Railcard', label: '26–30 Railcard', short: '26–30', brCode: 'TST', annualCost: 35 },
  { id: 'Two Together Railcard', label: 'Two Together Railcard', short: 'Two Together', brCode: '2TR', annualCost: 35 },
  { id: 'Senior Railcard', label: 'Senior Railcard', short: 'Senior', brCode: 'SRN', annualCost: 35 },
  { id: 'Disabled Persons Railcard', label: 'Disabled Persons Railcard', short: 'Disabled', brCode: 'DIS', annualCost: 20 },
  { id: '16-17 Saver', label: '16–17 Saver', short: '16–17 Saver', brCode: '16S', annualCost: 30 },
];

export const TRAVEL_WINDOWS = [
  { id: 'Weekday Peak', label: 'Weekday Peak', short: 'Peak' },
  { id: 'Weekday Off-Peak', label: 'Weekday Off-Peak', short: 'Off-Peak' },
  { id: 'Weekday Super Off-Peak', label: 'Weekday Super Off-Peak', short: 'Super Off-Peak' },
  { id: 'Weekend', label: 'Weekend / Bank Holiday', short: 'Weekend' },
];

export const LONDON_ZONES_OPTIONS = [
  { id: 'None (Terminus only)', label: 'None (Terminus only)', short: 'None' },
  { id: 'Light (1-2 Tube/Bus trips)', label: 'Light (1–2 Tube/Bus trips)', short: 'Light' },
  { id: 'Zone 1-2 only', label: 'Zone 1–2 only (Tube/Bus cap)', short: 'Z1–2' },
  { id: 'Heavy (3+ trips / Daily Cap)', label: 'Heavy (3+ trips / Daily Cap)', short: 'Heavy' },
];

export const DAYS_OPTIONS = [
  { id: '1 day', days: 1, short: '1d' },
  { id: '2 days', days: 2, short: '2d' },
  { id: '3 days', days: 3, short: '3d' },
  { id: '4 days', days: 4, short: '4d' },
  { id: '5+ days', days: 5, short: '5+d' },
];

export const JOURNEY_TYPES = [
  { id: 'Single (One-Way)', label: 'Single (One-Way)', short: 'Single', mult: 0.5 },
  { id: 'Return (Same Day)', label: 'Return (Same Day)', short: 'Return', mult: 1 },
  { id: 'Open Return (1 Month)', label: 'Open Return (1 Month)', short: 'Open Return', mult: 1 },
];

export const STATIONS = [
  // WCML (Order 1–13)
  { name: 'London Euston', route: 'WCML', order: 1, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: true, crs: 'EUS', paygDailyPeakCap: 8.9, paygDailyOffPeakCap: 8.9, paygYouthOffPeakDailyCap: 5.9, paygWeeklyCap: 44.7 },
  { name: 'Harrow & Wealdstone', route: 'WCML', order: 2, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'HRW', paygDailyPeakCap: 16.3, paygDailyOffPeakCap: 16.3, paygYouthOffPeakDailyCap: 10.85, paygWeeklyCap: 81.6 },
  { name: 'Bushey', route: 'WCML', order: 3, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'BSH', paygDailyPeakCap: 22.0, paygDailyOffPeakCap: 16.3, paygYouthOffPeakDailyCap: 10.85, paygWeeklyCap: 105.0 },
  { name: 'Watford Junction', route: 'WCML', order: 4, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: true, crs: 'WFJ', paygDailyPeakCap: 32.3, paygDailyOffPeakCap: 24.1, paygYouthOffPeakDailyCap: 16.05, paygWeeklyCap: 128.0 },
  { name: 'Kings Langley', route: 'WCML', order: 5, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'KGL', paygDailyPeakCap: 33.5, paygDailyOffPeakCap: 24.8, paygWeeklyCap: 140.0 },
  { name: 'Apsley', route: 'WCML', order: 6, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'APS', paygDailyPeakCap: 35.0, paygDailyOffPeakCap: 25.2, paygWeeklyCap: 148.0 },
  { name: 'Hemel Hempstead', route: 'WCML', order: 7, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'HML', paygDailyPeakCap: 36.0, paygDailyOffPeakCap: 25.6, paygWeeklyCap: 154.2 },
  { name: 'Berkhamsted', route: 'WCML', order: 8, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'BKM', paygDailyPeakCap: 39.0, paygDailyOffPeakCap: 27.5, paygWeeklyCap: 162.0 },
  { name: 'Tring', route: 'WCML', order: 9, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'TRI', paygDailyPeakCap: 41.0, paygDailyOffPeakCap: 28.5, paygWeeklyCap: 168.0 },
  { name: 'Cheddington', route: 'WCML', order: 10, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'CED', paygDailyPeakCap: 43.0, paygDailyOffPeakCap: 29.5, paygWeeklyCap: 174.0 },
  { name: 'Leighton Buzzard', route: 'WCML', order: 11, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'LBZ', paygDailyPeakCap: 46.0, paygDailyOffPeakCap: 31.0, paygWeeklyCap: 182.0 },
  { name: 'Bletchley', route: 'WCML', order: 12, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'BLY', paygDailyPeakCap: 49.0, paygDailyOffPeakCap: 33.0, paygWeeklyCap: 195.0 },
  { name: 'Milton Keynes Central', route: 'WCML', order: 13, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: true, crs: 'MKC', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },

  // ECML (Order 1–12)
  { name: "London King's Cross", route: 'ECML', order: 1, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: true, crs: 'KGX', paygDailyPeakCap: 8.9, paygDailyOffPeakCap: 8.9, paygYouthOffPeakDailyCap: 5.9, paygWeeklyCap: 44.7 },
  { name: 'London St Pancras', route: 'ECML', alsoRoutes: ['MML', 'BML', 'HS1'], thameslinkCore: true, order: 1, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'STP', paygDailyPeakCap: 8.9, paygDailyOffPeakCap: 8.9, paygYouthOffPeakDailyCap: 5.9, paygWeeklyCap: 44.7 },
  { name: 'London Moorgate', route: 'ECML', order: 1, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'MOG', paygDailyPeakCap: 8.9, paygDailyOffPeakCap: 8.9, paygYouthOffPeakDailyCap: 5.9, paygWeeklyCap: 44.7 },
  { name: 'Finsbury Park', route: 'ECML', order: 2, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'FPK', paygDailyPeakCap: 8.9, paygDailyOffPeakCap: 8.9, paygYouthOffPeakDailyCap: 5.9, paygWeeklyCap: 44.7 },
  { name: 'Potters Bar', route: 'ECML', order: 3, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'PBR', paygDailyPeakCap: 31.6, paygDailyOffPeakCap: 20.9, paygYouthOffPeakDailyCap: 13.9, paygWeeklyCap: 115.0 },
  { name: 'Brookmans Park', route: 'ECML', order: 4, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'BPK', paygDailyPeakCap: 33.0, paygDailyOffPeakCap: 22.5, paygWeeklyCap: 124.0 },
  { name: 'Welham Green', route: 'ECML', order: 5, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'WMG', paygDailyPeakCap: 33.8, paygDailyOffPeakCap: 23.5, paygWeeklyCap: 130.0 },
  { name: 'Hatfield', route: 'ECML', order: 6, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'HAT', paygDailyPeakCap: 34.4, paygDailyOffPeakCap: 24.2, paygWeeklyCap: 135.0 },
  { name: 'Welwyn Garden City', route: 'ECML', order: 7, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'WGC', paygDailyPeakCap: 36.3, paygDailyOffPeakCap: 24.2, paygWeeklyCap: 138.0 },
  { name: 'Welwyn North', route: 'ECML', order: 8, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'WLW', paygDailyPeakCap: 37.0, paygDailyOffPeakCap: 24.2, paygWeeklyCap: 143.2 },
  { name: 'Knebworth', route: 'ECML', order: 9, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'KBW', paygDailyPeakCap: 40.0, paygDailyOffPeakCap: 27.0, paygWeeklyCap: 155.0 },
  { name: 'Stevenage', route: 'ECML', order: 10, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: true, crs: 'SVG', paygDailyPeakCap: 43.0, paygDailyOffPeakCap: 29.9, paygWeeklyCap: 166.9 },
  { name: 'Hitchin', route: 'ECML', order: 11, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'HIT', paygDailyPeakCap: 46.0, paygDailyOffPeakCap: 31.6, paygWeeklyCap: 171.1 },
  { name: 'Peterborough', route: 'ECML', order: 12, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: true, crs: 'PBO', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },

  // MML: Midland Main Line / Thameslink Bedford branch (Order 1 = London St Pancras above, shared with ECML).
  // Caps: National Rail PAYG caps table (Dec 2026); Z4/Z6 stations use TfL zonal caps. Oyster limit = Radlett
  // (Oyster & contactless since 29 Aug 2019, GTR press release). Contactless ends at Harlington (Dec 2025 extension).
  { name: 'Mill Hill Broadway', route: 'MML', order: 2, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'MIL', paygDailyPeakCap: 12.8, paygDailyOffPeakCap: 12.8, paygYouthOffPeakDailyCap: 8.5, paygWeeklyCap: 64.2 },
  { name: 'Elstree & Borehamwood', route: 'MML', order: 3, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'ELS', paygDailyPeakCap: 16.3, paygDailyOffPeakCap: 16.3, paygYouthOffPeakDailyCap: 10.85, paygWeeklyCap: 81.6 },
  { name: 'Radlett', route: 'MML', order: 4, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'RDT', paygDailyPeakCap: 31.9, paygDailyOffPeakCap: 20.9, paygWeeklyCap: 109.8 },
  { name: 'St Albans City', route: 'MML', order: 5, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'SAC', paygDailyPeakCap: 36.8, paygDailyOffPeakCap: 28.4, paygWeeklyCap: 144.1 },
  { name: 'Harpenden', route: 'MML', order: 6, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'HPD', paygDailyPeakCap: 40.9, paygDailyOffPeakCap: 29.2, paygWeeklyCap: 153.2 },
  { name: 'Luton Airport Parkway', route: 'MML', order: 7, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: true, crs: 'LTN', paygDailyPeakCap: 46.8, paygDailyOffPeakCap: 29.2, paygWeeklyCap: 171.1 },
  { name: 'Luton', route: 'MML', order: 8, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: true, crs: 'LUT', paygDailyPeakCap: 48.5, paygDailyOffPeakCap: 29.2, paygWeeklyCap: 172.5 },
  { name: 'Leagrave', route: 'MML', order: 9, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'LEA', paygDailyPeakCap: 48.5, paygDailyOffPeakCap: 29.2, paygWeeklyCap: 172.5 },
  { name: 'Harlington', route: 'MML', order: 10, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'HLN', paygDailyPeakCap: 54.3, paygDailyOffPeakCap: 33.3, paygWeeklyCap: 179.1 },
  { name: 'Flitwick', route: 'MML', order: 11, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: false, crs: 'FLT', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  { name: 'Bedford', route: 'MML', order: 12, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: true, crs: 'BDM', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },

  // BML: Brighton Main Line (Order 1 = London Victoria or London Bridge). London Bridge is a Thameslink core station
  // (also valid for MML 'London Thameslink' fares). Oyster & Contactless end at Gatwick Airport (Jan 2016 extension;
  // Gatwick caps exclude Gatwick Express). crossFallback lets VIC/LBG pair with WCML/ECML as a Zone 1 trip.
  { name: 'London Victoria', route: 'BML', order: 1, crossFallback: 'TfL Zone 1', oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: true, crs: 'VIC', paygDailyPeakCap: 8.9, paygDailyOffPeakCap: 8.9, paygYouthOffPeakDailyCap: 5.9, paygWeeklyCap: 44.7 },
  { name: 'London Bridge', route: 'BML', order: 1, alsoRoutes: ['MML', 'SEML'], thameslinkCore: true, crossFallback: 'TfL Zone 1', oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'LBG', paygDailyPeakCap: 8.9, paygDailyOffPeakCap: 8.9, paygYouthOffPeakDailyCap: 5.9, paygWeeklyCap: 44.7 },
  { name: 'East Croydon', route: 'BML', order: 2, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: true, crs: 'ECR', paygDailyPeakCap: 15.3, paygDailyOffPeakCap: 15.3, paygYouthOffPeakDailyCap: 10.15, paygWeeklyCap: 76.4 },
  { name: 'Redhill', route: 'BML', order: 3, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'RDH', paygDailyPeakCap: 36.0, paygDailyOffPeakCap: 20.0, paygWeeklyCap: 113.4 },
  { name: 'Gatwick Airport', route: 'BML', order: 4, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: true, crs: 'GTW', paygDailyPeakCap: 40.8, paygDailyOffPeakCap: 24.1, paygWeeklyCap: 129.4 },
  { name: 'Three Bridges', route: 'BML', order: 5, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: false, crs: 'TBD', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  { name: 'Haywards Heath', route: 'BML', order: 6, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: false, crs: 'HHE', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  { name: 'Burgess Hill', route: 'BML', order: 7, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: false, crs: 'BUG', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  { name: 'Brighton', route: 'BML', order: 8, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: true, crs: 'BTN', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },

  // SWML: South Western Main Line, London Waterloo – Basingstoke. Waterloo, Surbiton, Walton, Weybridge and Woking also
  // serve PDL (Guildford via Woking); Waterloo also serves WRL (Reading via Staines). Oyster/contactless: Surbiton & Feltham
  // (Zone 6); contactless only at Staines, Egham, Virginia Water (Feb 2025 extension) and Reading (Elizabeth line/GWR area);
  // caps from the National Rail PAYG caps table (valid from 8 Mar 2026). crossFallback lets Waterloo pair with other lines as Zone 1.
  { name: 'London Waterloo', route: 'SWML', alsoRoutes: ['PDL', 'WRL'], order: 1, crossFallback: 'TfL Zone 1', oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: true, crs: 'WAT', paygDailyPeakCap: 8.9, paygDailyOffPeakCap: 8.9, paygYouthOffPeakDailyCap: 5.9, paygWeeklyCap: 44.7 },
  { name: 'Surbiton', route: 'SWML', alsoRoutes: ['PDL'], order: 2, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: true, crs: 'SUR', paygDailyPeakCap: 16.3, paygDailyOffPeakCap: 16.3, paygYouthOffPeakDailyCap: 10.85, paygWeeklyCap: 81.6 },
  { name: 'Walton-on-Thames', route: 'SWML', alsoRoutes: ['PDL'], order: 3, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: false, crs: 'WAL', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  { name: 'Weybridge', route: 'SWML', alsoRoutes: ['PDL'], order: 4, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: false, crs: 'WYB', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  { name: 'Woking', route: 'SWML', alsoRoutes: ['PDL'], order: 5, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: true, crs: 'WOK', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  { name: 'Brookwood', route: 'SWML', order: 6, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: false, crs: 'BKO', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  { name: 'Farnborough (Main)', route: 'SWML', order: 7, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: false, crs: 'FNB', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  { name: 'Fleet', route: 'SWML', order: 8, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: false, crs: 'FLE', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  { name: 'Hook', route: 'SWML', order: 9, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: false, crs: 'HOK', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  { name: 'Basingstoke', route: 'SWML', order: 10, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: true, crs: 'BSK', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  // PDL: Portsmouth Direct line as far as Guildford (orders 1–5 shared with SWML above)
  { name: 'Guildford', route: 'PDL', order: 6, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: true, crs: 'GLD', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  // WRL: Waterloo – Reading line via Staines (Order 1 = London Waterloo above)
  { name: 'Feltham', route: 'WRL', order: 2, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'FEL', paygDailyPeakCap: 16.3, paygDailyOffPeakCap: 16.3, paygYouthOffPeakDailyCap: 10.85, paygWeeklyCap: 81.6 },
  { name: 'Staines', route: 'WRL', order: 3, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'SNS', paygDailyPeakCap: 32.3, paygDailyOffPeakCap: 22.4, paygWeeklyCap: 110.0 },
  { name: 'Egham', route: 'WRL', order: 4, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'EGH', paygDailyPeakCap: 35.4, paygDailyOffPeakCap: 24.4, paygWeeklyCap: 117.7 },
  { name: 'Virginia Water', route: 'WRL', order: 5, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'VIR', paygDailyPeakCap: 36.3, paygDailyOffPeakCap: 25.0, paygWeeklyCap: 124.4 },
  { name: 'Ascot', route: 'WRL', order: 6, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: false, crs: 'ACT', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  { name: 'Bracknell', route: 'WRL', order: 7, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: false, crs: 'BCE', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  { name: 'Wokingham', route: 'WRL', order: 8, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: false, crs: 'WKM', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  { name: 'Reading', route: 'WRL', alsoRoutes: ['GWML'], order: 9, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: true, crs: 'RDG', paygDailyPeakCap: 71.3, paygDailyOffPeakCap: 37.2, paygWeeklyCap: 177.8 },

  // GWML: Great Western Main Line / Elizabeth line, London Paddington – Oxford. Reading is modelled once, on WRL (order 9), and
  // also serves GWML. Oyster & contactless run to Hayes & Harlington (Zone 5); beyond West Drayton Oyster is not accepted, but
  // contactless pay as you go works to Reading (GWR/TfL; not Didcot or Oxford). Caps: TfL Zone 1-3 / 1-5 caps, then the National
  // Rail PAYG caps table (valid from 8 Mar 2026).
  { name: 'London Paddington', route: 'GWML', order: 1, crossFallback: 'TfL Zone 1', oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: true, crs: 'PAD', paygDailyPeakCap: 8.9, paygDailyOffPeakCap: 8.9, paygYouthOffPeakDailyCap: 5.9, paygWeeklyCap: 44.7 },
  { name: 'Ealing Broadway', route: 'GWML', order: 2, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'EAL', paygDailyPeakCap: 10.5, paygDailyOffPeakCap: 10.5, paygYouthOffPeakDailyCap: 6.95, paygWeeklyCap: 52.5 },
  { name: 'Hayes & Harlington', route: 'GWML', order: 3, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'HAY', paygDailyPeakCap: 15.3, paygDailyOffPeakCap: 15.3, paygYouthOffPeakDailyCap: 10.15, paygWeeklyCap: 76.4 },
  { name: 'Slough', route: 'GWML', order: 4, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'SLO', paygDailyPeakCap: 31.2, paygDailyOffPeakCap: 22.4, paygWeeklyCap: 113.4 },
  { name: 'Maidenhead', route: 'GWML', order: 5, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'MAI', paygDailyPeakCap: 39.5, paygDailyOffPeakCap: 25.6, paygWeeklyCap: 128.8 },
  { name: 'Twyford', route: 'GWML', order: 6, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'TWY', paygDailyPeakCap: 46.2, paygDailyOffPeakCap: 30.3, paygWeeklyCap: 146.3 },
  { name: 'Didcot Parkway', route: 'GWML', order: 10, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: true, crs: 'DID', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  { name: 'Oxford', route: 'GWML', order: 11, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: true, crs: 'OXF', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  // GEML: Great Eastern Main Line / Elizabeth line, London Liverpool Street – Colchester. Oyster & contactless to Shenfield;
  // contactless only at Ingatestone, Chelmsford and Witham (National Rail PAYG caps table, valid from 8 Mar 2026).
  { name: 'London Liverpool Street', route: 'GEML', order: 1, crossFallback: 'TfL Zone 1', oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: true, crs: 'LST', paygDailyPeakCap: 8.9, paygDailyOffPeakCap: 8.9, paygYouthOffPeakDailyCap: 5.9, paygWeeklyCap: 44.7 },
  { name: 'Romford', route: 'GEML', order: 2, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'RMF', paygDailyPeakCap: 16.3, paygDailyOffPeakCap: 16.3, paygYouthOffPeakDailyCap: 10.85, paygWeeklyCap: 81.6 },
  { name: 'Shenfield', route: 'GEML', order: 3, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: true, crs: 'SNF', paygDailyPeakCap: 40.0, paygDailyOffPeakCap: 26.8, paygWeeklyCap: 138.9 },
  { name: 'Ingatestone', route: 'GEML', order: 4, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'INT', paygDailyPeakCap: 42.7, paygDailyOffPeakCap: 29.2, paygWeeklyCap: 150.2 },
  { name: 'Chelmsford', route: 'GEML', order: 5, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: true, crs: 'CHM', paygDailyPeakCap: 50.4, paygDailyOffPeakCap: 33.2, paygWeeklyCap: 164.3 },
  { name: 'Witham', route: 'GEML', order: 6, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'WTM', paygDailyPeakCap: 62.0, paygDailyOffPeakCap: 40.8, paygWeeklyCap: 181.1 },
  { name: 'Colchester', route: 'GEML', order: 7, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: true, crs: 'COL', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  // SEML: Southeastern Main Line (classic), London Charing Cross / London Bridge – Ashford International via Sevenoaks and Tonbridge.
  // Orpington is Zone 6 (Oyster & contactless); Sevenoaks takes contactless only (National Rail PAYG caps table, valid from 8 Mar 2026).
  // London Bridge also serves SEML (alsoRoutes); Ashford International is on both SEML and HS1 so St Pancras trips resolve to HS1.
  { name: 'London Charing Cross', route: 'SEML', order: 1, crossFallback: 'TfL Zone 1', oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: true, crs: 'CHX', paygDailyPeakCap: 8.9, paygDailyOffPeakCap: 8.9, paygYouthOffPeakDailyCap: 5.9, paygWeeklyCap: 44.7 },
  { name: 'Orpington', route: 'SEML', order: 2, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'ORP', paygDailyPeakCap: 16.3, paygDailyOffPeakCap: 16.3, paygYouthOffPeakDailyCap: 10.85, paygWeeklyCap: 81.6 },
  { name: 'Sevenoaks', route: 'SEML', order: 3, oysterValid: false, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'SEV', paygDailyPeakCap: 38.1, paygDailyOffPeakCap: 21.8, paygWeeklyCap: 137.5 },
  { name: 'Tonbridge', route: 'SEML', order: 4, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: false, crs: 'TON', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  { name: 'Tunbridge Wells', route: 'SEML', order: 5, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: false, crs: 'TBW', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  { name: 'Ashford International', route: 'SEML', order: 6, alsoRoutes: ['HS1'], oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: true, crs: 'AFK', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },
  // HS1: High Speed 1 from London St Pancras. Ebbsfleet International is HS1 only; Ashford International is on both SEML and HS1.
  { name: 'Ebbsfleet International', route: 'HS1', order: 2, oysterValid: false, contactlessValid: false, networkRcArea: true, fastTocStops: true, crs: 'EBD', paygDailyPeakCap: null, paygDailyOffPeakCap: null, paygWeeklyCap: null },

  // TfL Zones 1–6 (Cross-London, Order 0) — TfL March 2026 single fares to Zone 1 terminus
  { name: 'TfL Zone 1', route: 'CROSS', order: 0, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'Z1', brFaresCode: '0785', tubePeakSingle: 3.1, tubeOffPeakSingle: 3.0, tubeYouthOffPeakSingle: 1.95, paygDailyPeakCap: 8.9, paygDailyOffPeakCap: 8.9, paygYouthOffPeakDailyCap: 5.9, paygWeeklyCap: 44.7 },
  { name: 'TfL Zone 2', route: 'CROSS', order: 0, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'Z2', brFaresCode: '0786', tubePeakSingle: 3.6, tubeOffPeakSingle: 3.1, tubeYouthOffPeakSingle: 2.05, paygDailyPeakCap: 8.9, paygDailyOffPeakCap: 8.9, paygYouthOffPeakDailyCap: 5.9, paygWeeklyCap: 44.7 },
  { name: 'TfL Zone 2/3', route: 'CROSS', order: 0, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'Z2/3', brFaresCode: '0786', tubePeakSingle: 3.6, tubeOffPeakSingle: 3.1, tubeYouthOffPeakSingle: 2.05, paygDailyPeakCap: 8.9, paygDailyOffPeakCap: 8.9, paygYouthOffPeakDailyCap: 5.9, paygWeeklyCap: 44.7 },
  { name: 'TfL Zone 3', route: 'CROSS', order: 0, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'Z3', brFaresCode: '0787', tubePeakSingle: 3.9, tubeOffPeakSingle: 3.3, tubeYouthOffPeakSingle: 2.15, paygDailyPeakCap: 10.5, paygDailyOffPeakCap: 10.5, paygYouthOffPeakDailyCap: 6.95, paygWeeklyCap: 52.5 },
  { name: 'TfL Zone 4', route: 'CROSS', order: 0, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'Z4', brFaresCode: '0788', tubePeakSingle: 4.8, tubeOffPeakSingle: 3.6, tubeYouthOffPeakSingle: 2.3, paygDailyPeakCap: 12.8, paygDailyOffPeakCap: 12.8, paygYouthOffPeakDailyCap: 8.5, paygWeeklyCap: 64.2 },
  { name: 'TfL Zone 5', route: 'CROSS', order: 0, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'Z5', brFaresCode: '0789', tubePeakSingle: 5.3, tubeOffPeakSingle: 3.8, tubeYouthOffPeakSingle: 2.5, paygDailyPeakCap: 15.3, paygDailyOffPeakCap: 15.3, paygYouthOffPeakDailyCap: 10.15, paygWeeklyCap: 76.4 },
  { name: 'TfL Zone 6', route: 'CROSS', order: 0, oysterValid: true, contactlessValid: true, networkRcArea: true, fastTocStops: false, crs: 'Z6', brFaresCode: '0790', tubePeakSingle: 5.9, tubeOffPeakSingle: 4.0, tubeYouthOffPeakSingle: 2.65, paygDailyPeakCap: 16.3, paygDailyOffPeakCap: 16.3, paygYouthOffPeakDailyCap: 10.85, paygWeeklyCap: 81.6 },
];

export const STATION_BY_NAME = new Map(STATIONS.map((s) => [s.name, s]));

// Per-route display + boundary metadata (replaces WCML/ECML hard-coding in engine/app)
export const ROUTE_META = {
  WCML: { id: 'WCML', label: 'WCML', long: 'WCML (London Euston – Milton Keynes)', terminusCrs: 'EUS', defaultTerminal: 'London Euston', oysterLastOrder: 4, contactlessLastOrder: 12, benchmark: { label: 'Benchmark: EUS ↔ MKC Super Off-Peak (OPR)', path: '!faredetail?orig=EUS&dest=MKC', suffix: '&tkt=OPR' } },
  ECML: { id: 'ECML', label: 'ECML', long: "ECML (London King's Cross – Peterborough)", terminusCrs: 'KGX', defaultTerminal: "London King's Cross", oysterLastOrder: 3, contactlessLastOrder: 11, benchmark: { label: 'Benchmark: WGC ↔ London Terminals', path: '!fares?orig=WGC&dest=4452', suffix: '' } },
  MML: { id: 'MML', label: 'MML', long: 'MML / Thameslink (London St Pancras – Bedford)', terminusCrs: 'STP', defaultTerminal: 'London St Pancras', terminalPriced: true, oysterLastOrder: 4, contactlessLastOrder: 10, benchmark: { label: 'Benchmark: St Albans ↔ St Pancras', path: '!fares?orig=SAC&dest=STP', suffix: '' } },
  BML: { id: 'BML', label: 'BML', long: 'BML (London Victoria / London Bridge – Brighton)', terminusCrs: 'VIC', defaultTerminal: 'London Victoria', terminalPriced: true, oysterLastOrder: 4, contactlessLastOrder: 4, benchmark: { label: 'Benchmark: Brighton ↔ London Victoria', path: '!fares?orig=BTN&dest=VIC', suffix: '' } },
  SWML: { id: 'SWML', label: 'SWML', long: 'SWML (London Waterloo – Basingstoke)', terminusCrs: 'WAT', defaultTerminal: 'London Waterloo', oysterLastOrder: 2, contactlessLastOrder: 2, benchmark: { label: 'Benchmark: Woking ↔ London Waterloo', path: '!fares?orig=WOK&dest=WAT', suffix: '' } },
  PDL: { id: 'PDL', label: 'PDL', long: 'PDL (London Waterloo – Guildford via Woking)', terminusCrs: 'WAT', defaultTerminal: 'London Waterloo', oysterLastOrder: 2, contactlessLastOrder: 2, benchmark: { label: 'Benchmark: Guildford ↔ London Waterloo', path: '!fares?orig=GLD&dest=WAT', suffix: '' } },
  WRL: { id: 'WRL', label: 'WRL', long: 'WRL (London Waterloo – Reading via Staines)', terminusCrs: 'WAT', defaultTerminal: 'London Waterloo', oysterLastOrder: 2, contactlessLastOrder: 5, benchmark: { label: 'Benchmark: Reading ↔ London Waterloo', path: '!fares?orig=RDG&dest=WAT', suffix: '' } },
  GWML: { id: 'GWML', label: 'GWML', long: 'GWML (London Paddington – Oxford, incl. Elizabeth line)', terminusCrs: 'PAD', defaultTerminal: 'London Paddington', oysterLastOrder: 3, contactlessLastOrder: 9, benchmark: { label: 'Benchmark: Reading ↔ London Paddington', path: '!fares?orig=RDG&dest=PAD', suffix: '' } },
  GEML: { id: 'GEML', label: 'GEML', long: 'GEML (London Liverpool Street – Colchester, incl. Elizabeth line)', terminusCrs: 'LST', defaultTerminal: 'London Liverpool Street', oysterLastOrder: 3, contactlessLastOrder: 6, benchmark: { label: 'Benchmark: Chelmsford ↔ London Liverpool Street', path: '!fares?orig=CHM&dest=LST', suffix: '' } },
  SEML: { id: 'SEML', label: 'SEML', long: 'SEML (London Charing Cross / London Bridge – Ashford International via Sevenoaks & Tonbridge)', terminusCrs: 'CHX', defaultTerminal: 'London Charing Cross', terminalPriced: true, oysterLastOrder: 2, contactlessLastOrder: 3, benchmark: { label: 'Benchmark: Ashford International ↔ London Charing Cross', path: '!fares?orig=AFK&dest=CHX', suffix: '' } },
  HS1: { id: 'HS1', label: 'HS1', long: 'HS1 (London St Pancras – Ebbsfleet / Ashford International, Southeastern High Speed)', terminusCrs: 'STP', defaultTerminal: 'London St Pancras', oysterLastOrder: 1, contactlessLastOrder: 1, benchmark: { label: 'Benchmark: Ashford International ↔ London St Pancras', path: '!fares?orig=AFK&dest=STP', suffix: '' } },
  TL: { id: 'TL', label: 'Thameslink', long: 'Thameslink cross-London (MML ↔ BML via the core)', terminusCrs: 'CTK', defaultTerminal: null, oysterLastOrder: null, contactlessLastOrder: null, benchmark: { label: 'Benchmark: Luton Airport Parkway ↔ Gatwick', path: '!fares?orig=LTN&dest=GTW', suffix: '' } },
};

export const MAIN_ROUTES = ['WCML', 'ECML', 'MML', 'BML', 'SWML', 'PDL', 'WRL', 'GWML', 'GEML', 'SEML', 'HS1'];

// Step-free & accessibility reference for London termini (used when Advanced -> Step-free guidance is enabled)
export const TERMINUS_ACCESSIBILITY = {
  WCML: 'London Euston National Rail is step-free to platforms (request ramp/Passenger Assistance for boarding), but Euston Underground is NOT step-free — interchange via King’s Cross St Pancras or step-free bus.',
  ECML: 'London King’s Cross & St Pancras International are step-free to National Rail platforms and step-free to the Underground (Circle, H&C, Metropolitan, Northern, Piccadilly & Victoria lines).',
  MML: 'Thameslink core stations (St Pancras, Farringdon, City Thameslink, Blackfriars, London Bridge) are step-free from street to train with level boarding on Class 700 trains.',
  BML: 'London Victoria (NR & Victoria/Circle/District LU) and London Bridge (NR, Thameslink & Jubilee/Northern LU) are both step-free from street to platform.',
  SWML: 'London Waterloo National Rail and the Jubilee line are step-free; Bakerloo, Northern and Waterloo & City lines at Waterloo are NOT step-free.',
  PDL: 'London Waterloo National Rail and the Jubilee line are step-free; Bakerloo, Northern and Waterloo & City lines at Waterloo are NOT step-free.',
  WRL: 'London Waterloo National Rail and the Jubilee line are step-free; Reading & Elizabeth line stations are step-free.',
  GWML: 'London Paddington National Rail, the Elizabeth line and Bakerloo / Circle / District / Hammersmith & City lines are step-free; Reading, Oxford and the Elizabeth line stations to Reading are step-free.',
  GEML: 'London Liverpool Street National Rail and the Elizabeth line are step-free; Central, Circle, Hammersmith & City and Metropolitan line access varies by platform: check TfL before travelling.',
  SEML: 'London Charing Cross National Rail is step-free to platforms; the Bakerloo and Northern lines at Charing Cross are NOT fully step-free. London Bridge is step-free from street to train.',
  HS1: 'London St Pancras International is step-free from street to platform and to the Underground (Circle, H&C, Metropolitan, Northern, Piccadilly & Victoria lines); Ebbsfleet and Ashford International are step-free.',
  TL: 'Thameslink core (St Pancras, Farringdon, City Thameslink, Blackfriars, London Bridge) is step-free with level boarding on Class 700 trains.',
};

/** Every route a station serves (London termini can serve several, e.g. St Pancras on ECML, MML and BML). */
export function stationRoutes(s) {
  return s ? [s.route, ...(s.alsoRoutes || [])] : [];
}

// Thameslink core stations that stay as TfL "NR:<Name>" picks but act as an Order-1 London Thameslink
// terminus when paired with an MML or BML station ('London Thameslink' fares are valid to them).
export const THAMESLINK_CORE_NR = new Set(['Farringdon', 'City Thameslink', 'Blackfriars']);


// Verified 2026 7-Day Season and Flexi Season (8 days in 28 days) fares to London Terminals
// Rail-only point-to-point fares (LNR Only on WCML; TL & GN / Any Permitted on ECML; Any Permitted on MML/BML)
export const SEASON_FARES = [
  // WCML
  { station: 'Watford Junction', crs: 'WFJ', route: 'WCML', operator: 'LNR Only', sevenDay: 104.2, flexi8: 175.0, notes: 'Point-to-point to London Euston; rail only' },
  { station: 'Hemel Hempstead', crs: 'HML', route: 'WCML', operator: 'LNR Only', sevenDay: 122.6, flexi8: 204.8, notes: 'Point-to-point to London Euston; rail only' },
  { station: 'Berkhamsted', crs: 'BKM', route: 'WCML', operator: 'LNR Only', sevenDay: 131.6, flexi8: 220.0, notes: 'Point-to-point to London Euston; rail only' },
  { station: 'Tring', crs: 'TRI', route: 'WCML', operator: 'LNR Only', sevenDay: 141.0, flexi8: 236.0, notes: 'Point-to-point to London Euston; rail only' },
  { station: 'Leighton Buzzard', crs: 'LBZ', route: 'WCML', operator: 'LNR Only', sevenDay: 157.8, flexi8: 268.0, notes: 'Point-to-point to London Euston; rail only' },
  { station: 'Bletchley', crs: 'BLY', route: 'WCML', operator: 'LNR Only', sevenDay: 166.4, flexi8: 284.0, notes: 'Point-to-point to London Euston; rail only' },
  { station: 'Milton Keynes Central', crs: 'MKC', route: 'WCML', operator: 'LNR Only', sevenDay: 170.9, flexi8: 304.0, notes: 'LNR Only point-to-point to London Euston (matches LNR Commuter Guide)' },
  // ECML
  { station: 'Potters Bar', crs: 'PBR', route: 'ECML', operator: 'TL & GN', sevenDay: 85.6, flexi8: 142.4, notes: 'Point-to-point to London Terminals (KGX/STP/MOG); rail only' },
  { station: 'Hatfield', crs: 'HAT', route: 'ECML', operator: 'TL & GN', sevenDay: 98.4, flexi8: 164.0, notes: 'Point-to-point to London Terminals (KGX/STP/MOG); rail only' },
  { station: 'Welwyn Garden City', crs: 'WGC', route: 'ECML', operator: 'TL & GN', sevenDay: 103.5, flexi8: 172.8, notes: 'Point-to-point to London Terminals (KGX/STP/MOG); rail only' },
  { station: 'Stevenage', crs: 'SVG', route: 'ECML', operator: 'TL & GN', sevenDay: 122.7, flexi8: 208.0, notes: 'Point-to-point to London Terminals (KGX/STP/MOG); rail only' },
  { station: 'Hitchin', crs: 'HIT', route: 'ECML', operator: 'TL & GN', sevenDay: 129.4, flexi8: 220.0, notes: 'Point-to-point to London Terminals (KGX/STP/MOG); rail only' },
  { station: 'Peterborough', crs: 'PBO', route: 'ECML', operator: 'Any Permitted', sevenDay: 254.4, flexi8: 432.0, notes: 'Standard 7-Day & Flexi Season to London Terminals (KGX/STP)' },
  // MML (BRFares Dec 2026): 'London Thameslink' seasons, valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge
  { station: 'Radlett', crs: 'RDT', route: 'MML', operator: 'Any Permitted', sevenDay: 88.6, flexi8: 157.7, notes: 'Point-to-point to London Thameslink stations; rail only' },
  { station: 'St Albans City', crs: 'SAC', route: 'MML', operator: 'Any Permitted', sevenDay: 114.7, flexi8: 200.6, notes: 'Point-to-point to London Thameslink stations; rail only' },
  { station: 'Harpenden', crs: 'HPD', route: 'MML', operator: 'Any Permitted', sevenDay: 125.3, flexi8: 230.6, notes: 'Point-to-point to London Thameslink stations; rail only' },
  { station: 'Luton Airport Parkway', crs: 'LTN', route: 'MML', operator: 'Any Permitted', sevenDay: 132.7, flexi8: 239.4, notes: 'Point-to-point to London Thameslink stations; rail only' },
  { station: 'Luton', crs: 'LUT', route: 'MML', operator: 'Any Permitted', sevenDay: 137.0, flexi8: 266.0, notes: 'Point-to-point to London Thameslink stations; rail only' },
  { station: 'Leagrave', crs: 'LEA', route: 'MML', operator: 'Any Permitted', sevenDay: 137.0, flexi8: 266.0, notes: 'Point-to-point to London Thameslink stations; rail only' },
  { station: 'Harlington', crs: 'HLN', route: 'MML', operator: 'Any Permitted', sevenDay: 142.3, flexi8: 298.2, notes: 'Point-to-point to London Thameslink stations; rail only' },
  { station: 'Flitwick', crs: 'FLT', route: 'MML', operator: 'Any Permitted', sevenDay: 142.3, flexi8: 333.9, notes: 'Point-to-point to London Thameslink stations; rail only' },
  { station: 'Bedford', crs: 'BDM', route: 'MML', operator: 'Any Permitted', sevenDay: 153.8, flexi8: 387.8, notes: 'Point-to-point to London Thameslink stations; rail only' },
  // BML (BRFares Dec 2026): Any Permitted to London Victoria; thameslinkOnly applies when the London end is a Thameslink core station
  { station: 'Redhill', crs: 'RDH', route: 'BML', operator: 'Any Permitted', sevenDay: 87.0, flexi8: 187.6, notes: 'Point-to-point to London Victoria; rail only' },
  { station: 'Gatwick Airport', crs: 'GTW', route: 'BML', operator: 'Any Permitted', sevenDay: 103.2, flexi8: 317.0, notes: 'Point-to-point to London Victoria (includes Gatwick Express); rail only' },
  { station: 'Three Bridges', crs: 'TBD', route: 'BML', operator: 'Any Permitted', sevenDay: 111.7, flexi8: 343.0, thameslinkOnly: { sevenDay: 105.6, flexi8: 247.8 }, notes: 'Point-to-point to London Victoria; rail only' },
  { station: 'Haywards Heath', crs: 'HHE', route: 'BML', operator: 'Any Permitted', sevenDay: 133.1, flexi8: 378.7, thameslinkOnly: { sevenDay: 125.3, flexi8: 339.5 }, notes: 'Point-to-point to London Victoria; rail only' },
  { station: 'Burgess Hill', crs: 'BUG', route: 'BML', operator: 'Any Permitted', sevenDay: 133.1, flexi8: 381.5, thameslinkOnly: { sevenDay: 125.3, flexi8: 339.5 }, notes: 'Point-to-point to London Victoria; rail only' },
  { station: 'Brighton', crs: 'BTN', route: 'BML', operator: 'Any Permitted', sevenDay: 142.0, flexi8: 436.2, thameslinkOnly: { sevenDay: 130.1, flexi8: 385.0 }, notes: 'Point-to-point to London Victoria; rail only' },
  // SWML / PDL / WRL (BRFares Dec 2026): to London Waterloo; cheapest route-restricted season where one exists
  { station: 'Walton-on-Thames', crs: 'WAL', route: 'SWML', operator: 'Any Permitted', sevenDay: 80.6, flexi8: 143.7, notes: 'Point-to-point to London Waterloo; rail only' },
  { station: 'Weybridge', crs: 'WYB', route: 'SWML', operator: 'Via Surbiton', sevenDay: 88.4, flexi8: 153.9, notes: 'Via Surbiton (any permitted £97.20 / £185.50); rail only' },
  { station: 'Woking', crs: 'WOK', route: 'SWML', operator: 'Any Permitted', sevenDay: 106.5, flexi8: 198.4, notes: 'Point-to-point to London Waterloo; rail only' },
  { station: 'Brookwood', crs: 'BKO', route: 'SWML', operator: 'Any Permitted', sevenDay: 118.6, flexi8: 234.5, notes: 'Point-to-point to London Waterloo; rail only' },
  { station: 'Farnborough (Main)', crs: 'FNB', route: 'SWML', operator: 'Not via Reading', sevenDay: 127.7, flexi8: 297.5, notes: 'Not via Reading (any permitted £147.00 / £449.40); rail only' },
  { station: 'Fleet', crs: 'FLE', route: 'SWML', operator: 'Any Permitted', sevenDay: 129.8, flexi8: 298.2, notes: 'Point-to-point to London Waterloo; rail only' },
  { station: 'Hook', crs: 'HOK', route: 'SWML', operator: 'Any Permitted', sevenDay: 135.1, flexi8: 380.1, notes: 'Point-to-point to London Waterloo; rail only' },
  { station: 'Basingstoke', crs: 'BSK', route: 'SWML', operator: 'Via Woking', sevenDay: 145.2, flexi8: 382.2, notes: 'Via Woking (any permitted £146.90 / £449.70); rail only' },
  { station: 'Guildford', crs: 'GLD', route: 'PDL', operator: 'Any Permitted', sevenDay: 118.1, flexi8: 229.6, notes: 'Via Clandon or Woking; rail only' },
  { station: 'Staines', crs: 'SNS', route: 'WRL', operator: 'Any Permitted', sevenDay: 86.3, flexi8: 156.2, notes: 'Point-to-point to London Waterloo; rail only' },
  { station: 'Egham', crs: 'EGH', route: 'WRL', operator: 'Any Permitted', sevenDay: 91.1, flexi8: 177.8, notes: 'Point-to-point to London Waterloo; rail only' },
  { station: 'Virginia Water', crs: 'VIR', route: 'WRL', operator: 'Any Permitted', sevenDay: 97.8, flexi8: 182.2, notes: 'Point-to-point to London Waterloo; rail only' },
  { station: 'Ascot', crs: 'ACT', route: 'WRL', operator: 'Via Staines', sevenDay: 118.8, flexi8: 228.2, notes: 'Via Staines (any permitted £147.00 / £449.70); rail only' },
  { station: 'Bracknell', crs: 'BCE', route: 'WRL', operator: 'Via Staines', sevenDay: 121.4, flexi8: 247.1, notes: 'Via Staines (any permitted £146.50 / £449.70); rail only' },
  { station: 'Wokingham', crs: 'WKM', route: 'WRL', operator: 'Via Staines', sevenDay: 125.0, flexi8: 271.6, notes: 'Via Staines (any permitted £146.50 / £449.70); rail only' },
  { station: 'Reading', crs: 'RDG', route: 'WRL', operator: 'Any Permitted', sevenDay: 146.5, flexi8: 446.4, notes: 'Any permitted to London Waterloo (no via-Staines season listed); rail only' },
  // GWML / GEML / SEML (RDM fares Dec 2026): 7-day and Flexi (8-in-28) seasons; cheapest route-restricted season to the main London terminal where one exists
  { station: 'Slough', crs: 'SLO', route: 'GWML', operator: 'Any Permitted', sevenDay: 86.2, flexi8: 155.2, notes: 'Point-to-point to London Paddington; rail only' },
  { station: 'Maidenhead', crs: 'MAI', route: 'GWML', operator: 'Any Permitted', sevenDay: 101.1, flexi8: 207.2, notes: 'Point-to-point to London Paddington; rail only' },
  { station: 'Twyford', crs: 'TWY', route: 'GWML', operator: 'Not via Reading', sevenDay: 119.1, flexi8: 253.6, notes: 'Not via Reading (any permitted £146.50 / £449.70); rail only' },
  { station: 'Didcot Parkway', crs: 'DID', route: 'GWML', operator: 'Any Permitted', sevenDay: 170.9, flexi8: 514.0, notes: 'Point-to-point to London Paddington; rail only' },
  { station: 'Oxford', crs: 'OXF', route: 'GWML', operator: 'Any Permitted', sevenDay: 171.1, flexi8: 514.0, notes: 'Point-to-point to London Paddington; rail only' },
  { station: 'Shenfield', crs: 'SNF', route: 'GEML', operator: 'Any Permitted', sevenDay: 100.2, flexi8: 186.2, notes: 'Point-to-point to London Liverpool Street; rail only' },
  { station: 'Ingatestone', crs: 'INT', route: 'GEML', operator: 'Any Permitted', sevenDay: 116.0, flexi8: 215.2, notes: 'Point-to-point to London Liverpool Street; rail only' },
  { station: 'Chelmsford', crs: 'CHM', route: 'GEML', operator: 'Any Permitted', sevenDay: 130.1, flexi8: 265.3, notes: 'Point-to-point to London Liverpool Street; rail only' },
  { station: 'Witham', crs: 'WTM', route: 'GEML', operator: 'Any Permitted', sevenDay: 145.4, flexi8: 346.5, notes: 'Point-to-point to London Liverpool Street; rail only' },
  { station: 'Colchester', crs: 'COL', route: 'GEML', operator: 'Any Permitted', sevenDay: 167.5, flexi8: 492.1, notes: 'Point-to-point to London Liverpool Street; rail only' },
  { station: 'Ebbsfleet International', crs: 'EBD', route: 'HS1', operator: 'Plus High Speed', sevenDay: 153.1, flexi8: 309.7, notes: 'Plus High Speed to London terminals (HS1 or classic); rail only' },
  { station: 'Sevenoaks', crs: 'SEV', route: 'SEML', operator: 'Any Permitted', sevenDay: 115.0, flexi8: 213.8, notes: 'Point-to-point to London Charing Cross / London Bridge; rail only' },
  { station: 'Tonbridge', crs: 'TON', route: 'SEML', operator: 'Not Valid on HS1', sevenDay: 138.9, flexi8: 284.7, notes: 'Not valid on HS1 (via Redhill to London Bridge £109.60 / £256.20); rail only' },
  { station: 'Tunbridge Wells', crs: 'TBW', route: 'SEML', operator: 'Any Permitted', sevenDay: 152.4, flexi8: 345.0, notes: 'Point-to-point to London Charing Cross / London Bridge; rail only' },
  { station: 'Ashford International', crs: 'AFK', route: 'SEML', operator: 'Not Valid on HS1', sevenDay: 176.5, flexi8: 399.2, notes: 'Not valid on HS1 (Plus High Speed £211.70 / £479.00); rail only' },
];

export const SEASON_FARE_BY_STATION = new Map(SEASON_FARES.map((s) => [s.station, s]));

// TfL March 2026 adult PAYG single fares (Tube / DLR / Overground / Elizabeth line), GLA MD3464 Annex Table A1
// (cross-checked with Time Out's March 2026 zone table). Frozen through the July 2026 changes (MD3517) for Zones 1-6.
// via1: journeys including Zone 1, keyed by the outer zone. notVia1: journeys outside Zone 1, keyed by zones crossed.
export const TFL_PAYG_ZONAL_FARES = {
  via1: {
    1: { peak: 3.1, offPeak: 3.0 },
    2: { peak: 3.6, offPeak: 3.1 },
    3: { peak: 3.9, offPeak: 3.3 },
    4: { peak: 4.8, offPeak: 3.6 },
    5: { peak: 5.3, offPeak: 3.8 },
    6: { peak: 5.9, offPeak: 4.0 },
  },
  notVia1: {
    1: { peak: 2.3, offPeak: 2.2 },
    2: { peak: 2.5, offPeak: 2.3 },
    3: { peak: 3.2, offPeak: 2.4 },
    4: { peak: 3.4, offPeak: 2.5 },
    5: { peak: 3.8, offPeak: 2.6 },
  },
};

// Zones 2-N 7-day Travelcards = the Monday-Sunday PAYG cap for journeys that stay outside Zone 1 (MD3464, frozen)
export const TFL_WEEKLY_CAPS_EXCL_ZONE1 = { 2: 33.5, 3: 33.5, 4: 37.1, 5: 44.5, 6: 55.9 };

// Official March 2026 TfL National Rail + Tube mixed-mode ("Through Fares") and daily/weekly caps
// Sources: GLA MD3464 Annex Tables A1 & A3; TfL National Railcard discount off-peak caps
export const NR_MIXED_TARIFFS = {
  '1': {
    peakSingle: 5.5,
    offPeakSingle: 4.8,
    youthOffPeakSingle: 3.15,
    dailyPeakCap: 8.9,
    dailyOffPeakCap: 8.9,
    youthOffPeakDailyCap: 5.9,
    weeklyCap: 44.7,
  },
  '2': {
    peakSingle: 5.9,
    offPeakSingle: 5.1,
    youthOffPeakSingle: 3.35,
    dailyPeakCap: 8.9,
    dailyOffPeakCap: 8.9,
    youthOffPeakDailyCap: 5.9,
    weeklyCap: 44.7,
  },
  '2/3': {
    peakSingle: 5.9,
    offPeakSingle: 5.1,
    youthOffPeakSingle: 3.35,
    dailyPeakCap: 8.9,
    dailyOffPeakCap: 8.9,
    youthOffPeakDailyCap: 5.9,
    weeklyCap: 44.7,
  },
  '3': {
    peakSingle: 6.6,
    offPeakSingle: 5.4,
    youthOffPeakSingle: 3.55,
    dailyPeakCap: 10.5,
    dailyOffPeakCap: 10.5,
    youthOffPeakDailyCap: 6.95,
    weeklyCap: 52.5,
  },
};

// Verified TfL Unified FareTo Contactless PAYG fares for major London NR hubs -> HML / WGC
// (Wimbledon -> WGC omitted due to TfL FareTo API anomaly so it falls back to terminus PAYG + Tube leg;
//  MKC is outside Contactless PAYG.)
export const HUB_PAYG_FARES = [
  {
    origin: 'Putney',
    originCrs: 'PUT',
    destination: 'Hemel Hempstead',
    destCrs: 'HML',
    route: 'WCML',
    peakSingle: 15.2,
    offPeakSingle: 9.1,
    notes: 'Verified TfL FareTo (910GPUTNEY -> 910GHEMLHMP, mixed-rail); no Railcard discount',
  },
  {
    origin: 'Putney',
    originCrs: 'PUT',
    destination: 'Welwyn Garden City',
    destCrs: 'WGC',
    route: 'ECML',
    peakSingle: 14.5,
    offPeakSingle: 11.2,
    notes: 'Verified TfL FareTo (910GPUTNEY -> 910GWLWYNGC); no Railcard discount',
  },
  {
    origin: 'Clapham Junction',
    originCrs: 'CLJ',
    destination: 'Hemel Hempstead',
    destCrs: 'HML',
    route: 'WCML',
    peakSingle: 15.5,
    offPeakSingle: 9.6,
    notes: 'Verified TfL FareTo (910GCLPHMJC -> 910GHEMLHMP, mixed-rail); no Railcard discount',
  },
  {
    origin: 'Clapham Junction',
    originCrs: 'CLJ',
    destination: 'Welwyn Garden City',
    destCrs: 'WGC',
    route: 'ECML',
    peakSingle: 14.5,
    offPeakSingle: 11.2,
    notes: 'Verified TfL FareTo (910GCLPHMJC -> 910GWLWYNGC); no Railcard discount',
  },
  {
    origin: 'Wimbledon',
    originCrs: 'WIM',
    destination: 'Hemel Hempstead',
    destCrs: 'HML',
    route: 'WCML',
    peakSingle: 17.7,
    offPeakSingle: 9.4,
    notes: 'Verified TfL FareTo (940GZZLUWIM -> 910GHEMLHMP, mixed-rail); no Railcard discount',
  },
  {
    origin: 'Vauxhall',
    originCrs: 'VXH',
    destination: 'Hemel Hempstead',
    destCrs: 'HML',
    route: 'WCML',
    peakSingle: 14.0,
    offPeakSingle: 10.0,
    notes: 'Verified TfL FareTo NR (910GVAUXHLM -> 910GHEMLHMP, mixed-rail; LU gates 940GZZLUVXL charge £16.90/£12.80); no Railcard discount',
  },
  {
    origin: 'Vauxhall',
    originCrs: 'VXH',
    destination: 'Welwyn Garden City',
    destCrs: 'WGC',
    route: 'ECML',
    peakSingle: 14.5,
    offPeakSingle: 11.2,
    notes: 'Verified TfL FareTo (910GVAUXHLM -> 910GWLWYNGC); no Railcard discount',
  },
  {
    origin: 'Stratford',
    originCrs: 'SRA',
    destination: 'Hemel Hempstead',
    destCrs: 'HML',
    route: 'WCML',
    peakSingle: 18.1,
    offPeakSingle: 13.7,
    notes: 'Verified TfL FareTo (910GSTFD -> 910GHEMLHMP, mixed-rail); no Railcard discount',
  },
  {
    origin: 'Stratford',
    originCrs: 'SRA',
    destination: 'Welwyn Garden City',
    destCrs: 'WGC',
    route: 'ECML',
    peakSingle: 14.5,
    offPeakSingle: 11.2,
    notes: 'Verified TfL FareTo (910GSTFD -> 910GWLWYNGC); no Railcard discount',
  },
];

export const HUB_PAYG_BY_PAIR = new Map(
  HUB_PAYG_FARES.map((r) => [`${r.origin}|${r.destination}`, r])
);

const RAW_FARES = [
  // WCML Off-Peak / Super Off-Peak
  ['WCML', 'Milton Keynes Central', 'London Euston', 'LNR Super Off-Peak Return (OPR - MK/KM)', 'LNR Only', 19.7, 'Super Off-Peak', false, true, true, true, true, 'Arrive Euston from 13:00; depart after 10:30, not 16:00-19:00; weekends unrestricted', 'km'],
  ['WCML', 'Milton Keynes Central', 'London Euston', 'LNR Super Off-Peak Day Travelcard (SUP - MK)', 'LNR Only', 25.5, 'Super Off-Peak', true, true, true, true, true, 'Includes Zones 1-6; arrive Euston from 13:00; not 16:00-19:00', 'mk'],
  ['WCML', 'Milton Keynes Central', 'London Euston', 'LNR Off-Peak Day Return', 'LNR Only', 25.8, 'Off-Peak', false, true, true, true, true, 'Arrive Euston after 10:00; depart after 09:15 (no evening peak bar)', 'lw'],
  ['WCML', 'Milton Keynes Central', 'London Euston', 'Avanti Super Off-Peak Return (OPR - KM/MK)', 'Fast TOC Only', 18.9, 'Super Off-Peak', false, true, true, true, true, 'Avanti West Coast only; does not stop at intermediate stations like Hemel', 'km'],
  ['WCML', 'Hemel Hempstead', 'London Euston', 'Off-Peak Day Return', 'LNR Only', 20.0, 'Off-Peak', false, true, true, true, true, 'Core baseline; unrestricted break of journey on LNR', 'pz'],
  ['WCML', 'Hemel Hempstead', 'London Euston', 'Off-Peak Day Travelcard (Zones 1-6)', 'LNR Only', 26.4, 'Off-Peak', true, true, true, true, true, 'Includes Zones 1-6', 'lw'],
  ['WCML', 'Hemel Hempstead', 'London Euston', 'Contactless PAYG Off-Peak Return', 'PAYG', 20.0, 'Off-Peak', false, false, false, false, false, 'Tap & Go; no Railcard discounts', ''],
  ['WCML', 'Watford Junction', 'London Euston', 'Off-Peak Day Return (Paper)', 'LNR Only', 15.2, 'Off-Peak', false, true, true, true, true, 'Outer boundary of TfL Zone 9', 'b1'],
  ['WCML', 'Watford Junction', 'London Euston', 'Oyster / Contactless PAYG Off-Peak', 'PAYG', 14.4, 'Off-Peak', false, false, false, false, true, '16-25 Railcard can be loaded onto Oyster at station; Network RC not linkable', ''],
  ['WCML', 'Bletchley', 'London Euston', 'Off-Peak Day Return', 'LNR Only', 23.2, 'Off-Peak', false, true, true, true, true, 'Standard paper ticket', 'pz'],
  ['WCML', 'Bletchley', 'London Euston', 'Contactless PAYG Off-Peak Return', 'PAYG', 23.2, 'Off-Peak', false, false, false, false, false, 'Last Contactless stop; no Railcard discounts', ''],
  ['WCML', 'Berkhamsted', 'London Euston', 'Off-Peak Day Return', 'LNR Only', 22.0, 'Off-Peak', false, true, true, true, true, 'Verified via LNR / BRFares', 'pz'],
  ['WCML', 'Tring', 'London Euston', 'Off-Peak Day Return', 'LNR Only', 22.2, 'Off-Peak', false, true, true, true, true, 'Verified via BRFares (DDR - PZ)', 'pz'],
  ['WCML', 'Leighton Buzzard', 'London Euston', 'Off-Peak Day Return', 'LNR Only', 23.0, 'Off-Peak', false, true, true, true, true, 'Verified via LNR / BRFares', 'pz'],
  ['WCML', 'Apsley', 'London Euston', 'Off-Peak Day Return', 'LNR Only', 19.0, 'Off-Peak', false, true, true, true, true, 'Verified via LNR / BRFares', 'pz'],
  ['WCML', 'Kings Langley', 'London Euston', 'Off-Peak Day Return', 'LNR Only', 17.4, 'Off-Peak', false, true, true, true, true, 'Verified via LNR / BRFares', 'pz'],
  ['WCML', 'Cheddington', 'London Euston', 'Off-Peak Day Return', 'LNR Only', 22.6, 'Off-Peak', false, true, true, true, true, 'Verified via LNR / BRFares', 'pz'],

  // ECML Off-Peak / Weekend Super Off-Peak
  ['ECML', 'Potters Bar', "London King's Cross", 'Off-Peak Day Return (B1)', 'TL & GN', 12.7, 'Off-Peak', false, true, true, true, true, 'Valid after 09:29 Mon-Fri; covers KGX, STP (Thameslink) & Moorgate', 'b1'],
  ['ECML', 'Potters Bar', "London King's Cross", 'Super Off-Peak Day Return (FB - Weekend)', 'TL & GN', 9.9, 'Weekend Super Off-Peak', false, true, true, true, true, 'Valid Sat, Sun & Bank Holidays only; official fares file (Dec 2026)', 'fb'],
  ['ECML', 'Hatfield', "London King's Cross", 'Off-Peak Day Return', 'TL & GN', 16.7, 'Off-Peak', false, true, true, true, true, 'Same fare as WGC; covers KGX, STP & Moorgate', 'pz'],
  ['ECML', 'Hatfield', "London King's Cross", 'Super Off-Peak Day Return (FB - Weekend)', 'TL & GN', 12.8, 'Weekend Super Off-Peak', false, true, true, true, true, 'Valid Sat, Sun & Bank Holidays only; official fares file (Dec 2026)', 'fb'],
  ['ECML', 'Hatfield', "London King's Cross", 'Contactless PAYG Off-Peak Return', 'PAYG', 16.8, 'Off-Peak', false, false, false, false, false, '£8.40 each way off-peak; no Railcard discounts', ''],
  ['ECML', 'Hatfield', "London King's Cross", 'Off-Peak Day Travelcard (Zones 1-6)', 'TL & GN', 24.2, 'Off-Peak', true, true, true, true, true, 'Includes Zones 1-6; verified via BRFares', 'b1'],
  ['ECML', 'Welwyn Garden City', "London King's Cross", 'Off-Peak Day Return', 'TL & GN', 16.7, 'Off-Peak', false, true, true, true, true, 'Core WGC baseline; covers KGX, STP & Moorgate (no cheaper ECML short-start north of WGC)', 'pz'],
  ['ECML', 'Welwyn Garden City', "London King's Cross", 'Super Off-Peak Day Return (FB - Weekend)', 'TL & GN', 12.8, 'Weekend Super Off-Peak', false, true, true, true, true, 'Valid Sat, Sun & Bank Holidays only; saves £3.90 vs Off-Peak; official fares file (Dec 2026)', 'fb'],
  ['ECML', 'Welwyn Garden City', "London King's Cross", 'Contactless PAYG Off-Peak Return', 'PAYG', 16.8, 'Off-Peak', false, false, false, false, false, '£8.40 each way off-peak; 10p dearer than paper & no Railcard discount', ''],
  ['ECML', 'Welwyn Garden City', "London King's Cross", 'Off-Peak Day Travelcard (Zones 1-6)', 'TL & GN', 24.2, 'Off-Peak', true, true, true, true, true, 'Includes Zones 1-6; valid after 09:29 Mon-Fri', 'b1'],
  ['ECML', 'Welwyn Garden City', "London King's Cross", 'Super Off-Peak Day Travelcard (WRE - Weekend)', 'TL & GN', 21.0, 'Weekend Super Off-Peak', true, true, true, true, true, 'Valid Sat, Sun & Bank Holidays only; Zones 1-6; verified via BRFares', 'fb'],
  ['ECML', 'Welwyn North', "London King's Cross", 'Off-Peak Day Travelcard (Zones 1-6)', 'TL & GN', 24.2, 'Off-Peak', true, true, true, true, true, 'Same £24.20 Travelcard price as WGC; verified via BRFares', 'b1'],
  ['ECML', 'Stevenage', "London King's Cross", 'Off-Peak Day Return', 'TL & GN', 20.0, 'Off-Peak', false, true, true, true, true, 'Not valid 04:30-09:30 or dep London 16:00-19:00; official fares file (Dec 2026)', 'pz'],
  ['ECML', 'Hitchin', "London King's Cross", 'Off-Peak Day Return', 'TL & GN', 22.6, 'Off-Peak', false, true, true, true, true, 'Not valid 04:30-09:30 or dep London 16:00-19:00; official fares file (Dec 2026)', 'pz'],
  ['ECML', 'Peterborough', "London King's Cross", 'Off-Peak Day Return (TL & GN Only)', 'TL & GN', 38.3, 'Off-Peak', false, true, true, true, true, 'Valid after 08:44 Mon-Fri; TL & GN only (not LNER); official fares file (Dec 2026)', 'b4'],
  ['ECML', 'Peterborough', "London King's Cross", 'Super Off-Peak Day Return (CBA - Weekend)', 'TL & GN', 28.2, 'Weekend Super Off-Peak', false, true, true, true, true, 'Valid Sat, Sun & Bank Holidays only; TL & GN only; official fares file (Dec 2026)', 'fb'],
  ['ECML', 'Peterborough', "London King's Cross", 'Super Off-Peak Day Travelcard (TN - Weekday)', 'TL & GN', 48.6, 'Super Off-Peak', true, true, true, true, true, 'Weekday Super Off-Peak Travelcard (arrive after 10:56, not dep 16:30-19:01)', 'tn'],
  ['ECML', 'Peterborough', "London King's Cross", 'Super Off-Peak Day Travelcard (FB - Weekend)', 'TL & GN', 39.5, 'Weekend Super Off-Peak', true, true, true, true, true, 'Valid Sat, Sun & Bank Holidays only; Zones 1-6; verified via BRFares', 'fb'],

  // WCML Anytime
  ['WCML', 'Harrow & Wealdstone', 'London Euston', 'Anytime Day Return (SDR)', 'LNR Only', 14.0, 'Anytime', false, true, true, false, true, 'Valid any train Mon-Fri; Network RC not valid pre-10:00; 16-25 £12 min fare', ''],
  ['WCML', 'Watford Junction', 'London Euston', 'Anytime Day Return (SDR)', 'LNR Only', 23.0, 'Anytime', false, true, true, false, true, 'Valid any train Mon-Fri; verified via LNR', ''],
  ['WCML', 'Watford Junction', 'London Euston', 'Anytime Day Travelcard (ADT - Zones 1-6)', 'LNR Only', 32.3, 'Anytime', true, true, true, false, true, 'Includes Zones 1-6 all day; verified Aug 2026', ''],
  ['WCML', 'Apsley', 'London Euston', 'Anytime Day Return (2x SDS)', 'LNR Only', 26.6, 'Anytime', false, true, true, false, true, '2 x £13.30 Anytime Day Single (Project Oval single-leg pricing); verified via LNR', ''],
  ['WCML', 'Hemel Hempstead', 'London Euston', 'Anytime Day Return (SDR)', 'LNR Only', 28.0, 'Anytime', false, true, true, false, true, 'Valid any train Mon-Fri; verified via BRFares (Nov 2026)', ''],
  ['WCML', 'Berkhamsted', 'London Euston', 'Anytime Day Return (2x SDS)', 'LNR Only', 29.8, 'Anytime', false, true, true, false, true, '2 x £14.90 Anytime Day Single; verified via LNR', ''],
  ['WCML', 'Tring', 'London Euston', 'Anytime Day Return (2x SDS)', 'LNR Only', 32.2, 'Anytime', false, true, true, false, true, '2 x £16.10 Anytime Day Single; verified via LNR', ''],
  ['WCML', 'Cheddington', 'London Euston', 'Anytime Day Return (2x SDS)', 'LNR Only', 33.2, 'Anytime', false, true, true, false, true, '2 x £16.60 Anytime Day Single; official fares file (Dec 2026)', ''],
  ['WCML', 'Leighton Buzzard', 'London Euston', 'Anytime Day Return (SDR)', 'LNR Only', 41.8, 'Anytime', false, true, true, false, true, '2 x £20.90 Anytime Day Single; verified Aug 2026', ''],
  ['WCML', 'Milton Keynes Central', 'London Euston', 'Anytime Day Return (LNR Only)', 'LNR Only', 51.8, 'Anytime', false, true, true, false, true, 'Derived from LNR Commuter Guide (4x SDR vs £170.90 weekly)', ''],

  // ECML Anytime
  ['ECML', 'Potters Bar', "London King's Cross", 'Anytime Day Return (SDR)', 'TL & GN', 19.1, 'Anytime', false, true, true, false, true, 'Valid any train Mon-Fri; covers KGX, STP & Moorgate', ''],
  ['ECML', 'Potters Bar', "London King's Cross", 'Oyster / Contactless PAYG Peak Return', 'PAYG', 19.0, 'Anytime', false, false, false, false, false, '£9.50 each way peak; saves 10p vs paper (no Railcard discount)', ''],
  ['ECML', 'Potters Bar', "London King's Cross", 'Anytime Day Travelcard (Zones 1-6)', 'TL & GN', 31.6, 'Anytime', true, true, true, false, true, 'Includes Zones 1-6 all day', ''],
  ['ECML', 'Hatfield', "London King's Cross", 'Anytime Day Return (SDR)', 'TL & GN', 22.3, 'Anytime', false, true, true, false, true, 'Valid any train Mon-Fri; covers KGX, STP & Moorgate', ''],
  ['ECML', 'Hatfield', "London King's Cross", 'Contactless PAYG Peak Return', 'PAYG', 22.0, 'Anytime', false, false, false, false, false, '£11.00 each way peak; saves 30p vs paper (no Railcard discount)', ''],
  ['ECML', 'Hatfield', "London King's Cross", 'Anytime Day Travelcard (Zones 1-6)', 'TL & GN', 34.4, 'Anytime', true, true, true, false, true, 'Includes Zones 1-6 all day', ''],
  ['ECML', 'Welwyn Garden City', "London King's Cross", 'Anytime Day Return (SDR)', 'TL & GN', 23.1, 'Anytime', false, true, true, false, true, 'Valid any train Mon-Fri; covers KGX, STP & Moorgate', ''],
  ['ECML', 'Welwyn Garden City', "London King's Cross", 'Contactless PAYG Peak Return', 'PAYG', 23.2, 'Anytime', false, false, false, false, false, '£11.60 each way peak; 10p dearer than paper (no Railcard discount)', ''],
  ['ECML', 'Welwyn Garden City', "London King's Cross", 'Anytime Day Travelcard (Zones 1-6)', 'TL & GN', 36.3, 'Anytime', true, true, true, false, true, 'Includes Zones 1-6 all day', ''],
  ['ECML', 'Stevenage', "London King's Cross", 'Anytime Day Return (SDR)', 'TL & GN', 28.8, 'Anytime', false, true, true, false, true, 'Valid any train Mon-Fri; covers KGX, STP & Moorgate', ''],
  ['ECML', 'Stevenage', "London King's Cross", 'Contactless PAYG Peak Return', 'PAYG', 28.8, 'Anytime', false, false, false, false, false, '£14.40 each way peak; matches paper Anytime Day Return', ''],
  ['ECML', 'Stevenage', "London King's Cross", 'Anytime Day Travelcard (Zones 1-6)', 'TL & GN', 43.0, 'Anytime', true, true, true, false, true, 'Includes Zones 1-6 all day', ''],

  // TfL Zone 2/3 Cross-London (WCML & ECML)
  ['WCML', 'TfL Zone 2/3', 'Hemel Hempstead', 'Cross-London Off-Peak Day Return (+VIA LONDON)', 'Any Permitted', 26.4, 'Off-Peak', false, true, true, true, true, 'Includes cross-London Tube transfer; verify exact fare on BR Fares link', 'pz'],
  ['WCML', 'TfL Zone 2/3', 'Hemel Hempstead', 'Cross-London Anytime Day Return (+VIA LONDON)', 'Any Permitted', 36.0, 'Anytime', false, true, true, false, true, 'Valid any time Mon-Fri; includes cross-London Tube transfer', ''],
  ['WCML', 'TfL Zone 2/3', 'Hemel Hempstead', 'Contactless PAYG Off-Peak (TfL Zone 2/3 - HML)', 'PAYG', 25.8, 'Off-Peak', false, false, false, false, false, 'Verified LT Fares (Nov 2026): £12.90 single / £25.80 return; no Railcard discount', ''],
  ['WCML', 'TfL Zone 2/3', 'Hemel Hempstead', 'Contactless PAYG Peak (TfL Zone 2/3 - HML)', 'PAYG', 35.0, 'Anytime', false, false, false, false, false, 'Verified LT Fares (Nov 2026): £17.50 single / £35.00 return; no Railcard discount', ''],
  ['WCML', 'TfL Zone 2/3', 'Milton Keynes Central', 'Cross-London LNR Super Off-Peak Return (+VIA LONDON)', 'LNR Only', 25.1, 'Super Off-Peak', false, true, true, true, true, 'Includes cross-London Tube; MKC is outside Contactless; verify on BR Fares link', 'km'],
  ['WCML', 'TfL Zone 2/3', 'Milton Keynes Central', 'Cross-London Off-Peak Day Return (+VIA LONDON)', 'LNR Only', 31.6, 'Off-Peak', false, true, true, true, true, 'Includes cross-London Tube; verify on BR Fares link', 'lw'],
  ['WCML', 'TfL Zone 2/3', 'Milton Keynes Central', 'Cross-London Anytime Day Return (+VIA LONDON)', 'LNR Only', 59.0, 'Anytime', false, true, true, false, true, 'Valid any time Mon-Fri; includes cross-London Tube', ''],
  ['ECML', 'TfL Zone 2/3', 'Welwyn Garden City', 'Cross-London Off-Peak Day Return (+VIA LONDON)', 'TL & GN', 23.0, 'Off-Peak', false, true, true, true, true, 'Includes cross-London Tube transfer; verify exact fare on BR Fares link', 'pz'],
  ['ECML', 'TfL Zone 2/3', 'Welwyn Garden City', 'Cross-London Weekend Super Off-Peak (+VIA LONDON)', 'TL & GN', 21.0, 'Weekend Super Off-Peak', false, true, true, true, true, 'Sat/Sun/BH only; includes cross-London Tube', 'fb'],
  ['ECML', 'TfL Zone 2/3', 'Welwyn Garden City', 'Cross-London Anytime Day Return (+VIA LONDON)', 'TL & GN', 31.0, 'Anytime', false, true, true, false, true, 'Valid any time Mon-Fri; includes cross-London Tube', ''],
  ['ECML', 'TfL Zone 2/3', 'Welwyn Garden City', 'Contactless PAYG Off-Peak (TfL Zone 2/3 - WGC)', 'PAYG', 23.0, 'Off-Peak', false, false, false, false, false, 'Est. £11.50 single / £23.00 return; no Railcard discount', ''],
  ['ECML', 'TfL Zone 2/3', 'Welwyn Garden City', 'Contactless PAYG Peak (TfL Zone 2/3 - WGC)', 'PAYG', 30.4, 'Anytime', false, false, false, false, false, 'Est. £15.20 single / £30.40 return; no Railcard discount', ''],

  // Backfilled WCML & ECML Direct Rail fares (appended after IDs 1–69 to preserve VERIFIED_SINGLE_FARES & MKC IDs)
  ['WCML', 'Harrow & Wealdstone', 'London Euston', 'Anytime Day Return (SDR)', 'LNR Only', 14.0, 'Off-Peak', false, true, true, false, true, 'TfL Zone 5 boundary; no off-peak ticket is sold; official fares file (Dec 2026)', ''],
  ['WCML', 'Bushey', 'London Euston', 'Anytime Day Return (SDR)', 'LNR Only', 19.8, 'Off-Peak', false, true, true, false, true, 'TfL Zone 8; no off-peak ticket is sold; official fares file (Dec 2026)', ''],
  ['WCML', 'Bushey', 'London Euston', 'Anytime Day Return (SDR)', 'LNR Only', 19.8, 'Anytime', false, true, true, false, true, 'Valid any train Mon-Fri; official fares file (Dec 2026)', ''],
  ['WCML', 'Kings Langley', 'London Euston', 'Anytime Day Return (2x SDS)', 'LNR Only', 24.6, 'Anytime', false, true, true, false, true, '2 x £12.30 Anytime Day Single (Project Oval single-leg pricing); official fares file (Dec 2026)', ''],
  ['WCML', 'Bletchley', 'London Euston', 'Anytime Day Return (SDR)', 'LNR Only', 51.0, 'Anytime', false, true, true, false, true, 'Valid any train Mon-Fri; last Contactless stop; official fares file (Dec 2026)', ''],
  ['ECML', 'Finsbury Park', "London King's Cross", 'Anytime Day Return (SDR)', 'TL & GN', 14.0, 'Off-Peak', false, true, true, false, true, 'TfL Zone 2; no off-peak ticket is sold; covers KGX, STP & Moorgate; official fares file (Dec 2026)', ''],
  ['ECML', 'Finsbury Park', "London King's Cross", 'Anytime Day Return (SDR)', 'TL & GN', 14.0, 'Anytime', false, true, true, false, true, 'Valid any train Mon-Fri; covers KGX, STP & Moorgate; official fares file (Dec 2026)', ''],
  ['ECML', 'Brookmans Park', "London King's Cross", 'Off-Peak Day Return (B1)', 'TL & GN', 12.7, 'Off-Peak', false, true, true, true, true, 'Valid after 09:29 Mon-Fri; covers KGX, STP & Moorgate; official fares file (Dec 2026)', 'b1'],
  ['ECML', 'Brookmans Park', "London King's Cross", 'Anytime Day Return (SDR)', 'TL & GN', 19.1, 'Anytime', false, true, true, false, true, 'Valid any train Mon-Fri; covers KGX, STP & Moorgate; official fares file (Dec 2026)', ''],
  ['ECML', 'Welham Green', "London King's Cross", 'Off-Peak Day Return (B1)', 'TL & GN', 12.7, 'Off-Peak', false, true, true, true, true, 'Valid after 09:29 Mon-Fri; covers KGX, STP & Moorgate; official fares file (Dec 2026)', 'b1'],
  ['ECML', 'Welham Green', "London King's Cross", 'Anytime Day Return (SDR)', 'TL & GN', 19.1, 'Anytime', false, true, true, false, true, 'Valid any train Mon-Fri; covers KGX, STP & Moorgate; official fares file (Dec 2026)', ''],
  ['ECML', 'Welwyn North', "London King's Cross", 'Off-Peak Day Return', 'TL & GN', 15.4, 'Off-Peak', false, true, true, true, true, 'Covers KGX, STP & Moorgate; official fares file (Dec 2026)', 'pz'],
  ['ECML', 'Welwyn North', "London King's Cross", 'Anytime Day Return (SDR)', 'TL & GN', 24.8, 'Anytime', false, true, true, false, true, 'Valid any train Mon-Fri; covers KGX, STP & Moorgate; official fares file (Dec 2026)', ''],
  ['ECML', 'Knebworth', "London King's Cross", 'Off-Peak Day Return', 'TL & GN', 16.6, 'Off-Peak', false, true, true, true, true, 'Covers KGX, STP & Moorgate; official fares file (Dec 2026)', 'pz'],
  ['ECML', 'Knebworth', "London King's Cross", 'Anytime Day Return (SDR)', 'TL & GN', 24.8, 'Anytime', false, true, true, false, true, 'Valid any train Mon-Fri; covers KGX, STP & Moorgate; official fares file (Dec 2026)', ''],
  ['ECML', 'Hitchin', "London King's Cross", 'Anytime Day Return (SDR)', 'TL & GN', 33.6, 'Anytime', false, true, true, false, true, 'Valid any train Mon-Fri; covers KGX, STP & Moorgate; official fares file (Dec 2026)', ''],
  ['ECML', 'Peterborough', "London King's Cross", 'Anytime Return (SOR, TL & GN Only)', 'TL & GN', 78.1, 'Anytime', false, true, true, false, true, 'Valid any train; no Anytime Day Return is sold; TL & GN only (not LNER); official fares file (Dec 2026)', ''],
  // MML (Thameslink / EMR) to London St Pancras: BRFares Dec 2026 (appended; IDs 87+)
  ['MML', 'Mill Hill Broadway', 'London St Pancras', 'Anytime Day Return (SDR)', 'Any Permitted', 11.8, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', '', 7.0],
  ['MML', 'Mill Hill Broadway', 'London St Pancras', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 16.6, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, B1); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'b1'],
  ['MML', 'Mill Hill Broadway', 'London St Pancras', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 23.6, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', ''],
  ['MML', 'Mill Hill Broadway', 'London St Pancras', 'Contactless PAYG Peak Return', 'PAYG', 10.6, 'Anytime', false, false, false, false, false, '2 x £5.30 PAYG peak single (BRFares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['MML', 'Mill Hill Broadway', 'London St Pancras', 'Contactless PAYG Off-Peak Return', 'PAYG', 8.0, 'Off-Peak', false, false, false, false, false, '2 x £4.00 PAYG off-peak single (BRFares Dec 2026 POC info fare); no Railcard discount', ''],
  ['MML', 'Elstree & Borehamwood', 'London St Pancras', 'Anytime Day Return (SDR)', 'Any Permitted', 18.5, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', '', 9.4],
  ['MML', 'Elstree & Borehamwood', 'London St Pancras', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 16.6, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, B1); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'b1'],
  ['MML', 'Elstree & Borehamwood', 'London St Pancras', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 23.6, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', ''],
  ['MML', 'Elstree & Borehamwood', 'London St Pancras', 'Contactless PAYG Peak Return', 'PAYG', 17.0, 'Anytime', false, false, false, false, false, '2 x £8.50 PAYG peak single (BRFares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['MML', 'Elstree & Borehamwood', 'London St Pancras', 'Contactless PAYG Off-Peak Return', 'PAYG', 10.4, 'Off-Peak', false, false, false, false, false, '2 x £5.20 PAYG off-peak single (BRFares Dec 2026 POC info fare); no Railcard discount', ''],
  ['MML', 'Radlett', 'London St Pancras', 'Anytime Day Return (SDR)', 'Any Permitted', 21.7, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', '', 13.0],
  ['MML', 'Radlett', 'London St Pancras', 'Off-Peak Day Return (CDR)', 'Any Permitted', 12.7, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C4); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c4', 12.6],
  ['MML', 'Radlett', 'London St Pancras', 'Super Off-Peak Day Return (CBA - Weekend)', 'Any Permitted', 9.9, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CBA, FB); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb', 9.8],
  ['MML', 'Radlett', 'London St Pancras', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 21.5, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C4); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c4'],
  ['MML', 'Radlett', 'London St Pancras', 'Super Off-Peak Day Travelcard (WRE - Weekend)', 'Any Permitted', 18.9, 'Weekend Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (WRE, FB); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb'],
  ['MML', 'Radlett', 'London St Pancras', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 32.8, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', ''],
  ['MML', 'Radlett', 'London St Pancras', 'Contactless PAYG Peak Return', 'PAYG', 21.2, 'Anytime', false, false, false, false, false, '2 x £10.60 PAYG peak single (BRFares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['MML', 'Radlett', 'London St Pancras', 'Contactless PAYG Off-Peak Return', 'PAYG', 12.4, 'Off-Peak', false, false, false, false, false, '2 x £6.20 PAYG off-peak single (BRFares Dec 2026 POC info fare); no Railcard discount', ''],
  ['MML', 'St Albans City', 'London St Pancras', 'Anytime Day Return (SDR)', 'Any Permitted', 27.2, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', '', 15.9],
  ['MML', 'St Albans City', 'London St Pancras', 'Off-Peak Day Return (CDR)', 'Any Permitted', 20.0, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C4); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c4'],
  ['MML', 'St Albans City', 'London St Pancras', 'Super Off-Peak Day Return (PDR)', 'Any Permitted', 16.8, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (PDR, LS); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'ls'],
  ['MML', 'St Albans City', 'London St Pancras', 'Super Off-Peak Day Return (CBA - Weekend)', 'Any Permitted', 12.8, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CBA, FB); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb', 12.7],
  ['MML', 'St Albans City', 'London St Pancras', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 29.1, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C4); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c4'],
  ['MML', 'St Albans City', 'London St Pancras', 'Super Off-Peak Day Travelcard (AM3)', 'Any Permitted', 24.8, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (AM3, LS); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'ls'],
  ['MML', 'St Albans City', 'London St Pancras', 'Super Off-Peak Day Travelcard (WRE - Weekend)', 'Any Permitted', 19.7, 'Weekend Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (WRE, FB); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb'],
  ['MML', 'St Albans City', 'London St Pancras', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 38.0, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', ''],
  ['MML', 'St Albans City', 'London St Pancras', 'Contactless PAYG Peak Return', 'PAYG', 27.0, 'Anytime', false, false, false, false, false, '2 x £13.50 PAYG peak single (BRFares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['MML', 'St Albans City', 'London St Pancras', 'Contactless PAYG Off-Peak Return', 'PAYG', 20.0, 'Off-Peak', false, false, false, false, false, '2 x £10.00 PAYG off-peak single (BRFares Dec 2026 POC info fare); no Railcard discount', ''],
  ['MML', 'Harpenden', 'London St Pancras', 'Anytime Day Return (SDR)', 'Any Permitted', 32.6, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', '', 19.2],
  ['MML', 'Harpenden', 'London St Pancras', 'Off-Peak Day Return (CDR)', 'Any Permitted', 23.7, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C4); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c4'],
  ['MML', 'Harpenden', 'London St Pancras', 'Super Off-Peak Day Return (PDR)', 'Any Permitted', 19.4, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (PDR, LS); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'ls', 19.3],
  ['MML', 'Harpenden', 'London St Pancras', 'Super Off-Peak Day Return (CBA - Weekend)', 'Any Permitted', 13.7, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CBA, FB); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb', 13.6],
  ['MML', 'Harpenden', 'London St Pancras', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 30.1, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C4); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c4'],
  ['MML', 'Harpenden', 'London St Pancras', 'Super Off-Peak Day Travelcard (AM3)', 'Any Permitted', 28.0, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (AM3, LS); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'ls'],
  ['MML', 'Harpenden', 'London St Pancras', 'Super Off-Peak Day Travelcard (WRE - Weekend)', 'Any Permitted', 21.0, 'Weekend Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (WRE, FB); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb'],
  ['MML', 'Harpenden', 'London St Pancras', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 42.0, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', ''],
  ['MML', 'Harpenden', 'London St Pancras', 'Contactless PAYG Peak Return', 'PAYG', 32.4, 'Anytime', false, false, false, false, false, '2 x £16.20 PAYG peak single (BRFares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['MML', 'Harpenden', 'London St Pancras', 'Contactless PAYG Off-Peak Return', 'PAYG', 23.6, 'Off-Peak', false, false, false, false, false, '2 x £11.80 PAYG off-peak single (BRFares Dec 2026 POC info fare); no Railcard discount', ''],
  ['MML', 'Luton Airport Parkway', 'London St Pancras', 'Anytime Day Return (SDR)', 'Any Permitted', 33.3, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', '', 19.2],
  ['MML', 'Luton Airport Parkway', 'London St Pancras', 'Off-Peak Day Return (CDR)', 'Any Permitted', 24.4, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C4); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c4'],
  ['MML', 'Luton Airport Parkway', 'London St Pancras', 'Super Off-Peak Day Return (PDR)', 'Any Permitted', 19.9, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (PDR, LS); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'ls'],
  ['MML', 'Luton Airport Parkway', 'London St Pancras', 'Super Off-Peak Day Return (CBA - Weekend)', 'Any Permitted', 15.1, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CBA, FB); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb', 15.0],
  ['MML', 'Luton Airport Parkway', 'London St Pancras', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 30.1, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C4); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c4'],
  ['MML', 'Luton Airport Parkway', 'London St Pancras', 'Super Off-Peak Day Travelcard (WRE - Weekend)', 'Any Permitted', 25.6, 'Weekend Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (WRE, FB); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb'],
  ['MML', 'Luton Airport Parkway', 'London St Pancras', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 48.1, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', ''],
  ['MML', 'Luton Airport Parkway', 'London St Pancras', 'Contactless PAYG Peak Return', 'PAYG', 33.2, 'Anytime', false, false, false, false, false, '2 x £16.60 PAYG peak single (BRFares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['MML', 'Luton Airport Parkway', 'London St Pancras', 'Contactless PAYG Off-Peak Return', 'PAYG', 24.6, 'Off-Peak', false, false, false, false, false, '2 x £12.30 PAYG off-peak single (BRFares Dec 2026 POC info fare); no Railcard discount', ''],
  ['MML', 'Luton', 'London St Pancras', 'Anytime Day Return (SDR)', 'Any Permitted', 38.0, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', '', 19.0],
  ['MML', 'Luton', 'London St Pancras', 'Off-Peak Day Return (DDR)', 'Any Permitted', 21.0, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (DDR, PX); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'px', 10.5],
  ['MML', 'Luton', 'London St Pancras', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 30.1, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, B3); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'b3'],
  ['MML', 'Luton', 'London St Pancras', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 50.0, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', ''],
  ['MML', 'Luton', 'London St Pancras', 'Contactless PAYG Peak Return', 'PAYG', 38.0, 'Anytime', false, false, false, false, false, '2 x £19.00 PAYG peak single (BRFares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['MML', 'Luton', 'London St Pancras', 'Contactless PAYG Off-Peak Return', 'PAYG', 21.0, 'Off-Peak', false, false, false, false, false, '2 x £10.50 PAYG off-peak single (BRFares Dec 2026 POC info fare); no Railcard discount', ''],
  ['MML', 'Leagrave', 'London St Pancras', 'Anytime Day Return (SDR)', 'Any Permitted', 38.0, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', '', 19.0],
  ['MML', 'Leagrave', 'London St Pancras', 'Off-Peak Day Return (DDR)', 'Any Permitted', 21.0, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (DDR, PX); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'px', 10.5],
  ['MML', 'Leagrave', 'London St Pancras', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 30.1, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, B2); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'b2'],
  ['MML', 'Leagrave', 'London St Pancras', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 50.0, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', ''],
  ['MML', 'Leagrave', 'London St Pancras', 'Contactless PAYG Peak Return', 'PAYG', 38.0, 'Anytime', false, false, false, false, false, '2 x £19.00 PAYG peak single (BRFares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['MML', 'Leagrave', 'London St Pancras', 'Contactless PAYG Off-Peak Return', 'PAYG', 21.0, 'Off-Peak', false, false, false, false, false, '2 x £10.50 PAYG off-peak single (BRFares Dec 2026 POC info fare); no Railcard discount', ''],
  ['MML', 'Harlington', 'London St Pancras', 'Anytime Day Return (SDR)', 'Any Permitted', 42.6, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', '', 21.3],
  ['MML', 'Harlington', 'London St Pancras', 'Off-Peak Day Return (DDR)', 'Any Permitted', 24.4, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (DDR, PX); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'px', 12.2],
  ['MML', 'Harlington', 'London St Pancras', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 34.3, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, B2); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'b2'],
  ['MML', 'Harlington', 'London St Pancras', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 55.9, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', ''],
  ['MML', 'Harlington', 'London St Pancras', 'Contactless PAYG Peak Return', 'PAYG', 42.6, 'Anytime', false, false, false, false, false, '2 x £21.30 PAYG peak single (BRFares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['MML', 'Harlington', 'London St Pancras', 'Contactless PAYG Off-Peak Return', 'PAYG', 24.4, 'Off-Peak', false, false, false, false, false, '2 x £12.20 PAYG off-peak single (BRFares Dec 2026 POC info fare); no Railcard discount', ''],
  ['MML', 'Flitwick', 'London St Pancras', 'Anytime Day Return (SDR)', 'Any Permitted', 47.7, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', '', 29.3],
  ['MML', 'Flitwick', 'London St Pancras', 'Off-Peak Day Return (CDR)', 'Any Permitted', 33.1, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C4); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c4'],
  ['MML', 'Flitwick', 'London St Pancras', 'Super Off-Peak Day Return (PDR)', 'Any Permitted', 25.7, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (PDR, LS); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'ls', 25.6],
  ['MML', 'Flitwick', 'London St Pancras', 'Super Off-Peak Day Return (CBA - Weekend)', 'Any Permitted', 19.1, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CBA, FB); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb', 19.0],
  ['MML', 'Flitwick', 'London St Pancras', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 41.5, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C4); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c4'],
  ['MML', 'Flitwick', 'London St Pancras', 'Super Off-Peak Day Travelcard (AM3)', 'Any Permitted', 34.3, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (AM3, LS); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'ls'],
  ['MML', 'Flitwick', 'London St Pancras', 'Super Off-Peak Day Travelcard (WRE - Weekend)', 'Any Permitted', 28.3, 'Weekend Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (WRE, FB); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb'],
  ['MML', 'Flitwick', 'London St Pancras', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 55.9, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', ''],
  ['MML', 'Bedford', 'London St Pancras', 'Anytime Day Return (SDR)', 'Any Permitted', 55.4, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', '', 34.8],
  ['MML', 'Bedford', 'London St Pancras', 'Off-Peak Day Return (CDR)', 'Any Permitted', 39.5, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C4); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c4'],
  ['MML', 'Bedford', 'London St Pancras', 'Super Off-Peak Day Return (PDR)', 'Any Permitted', 31.4, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (PDR, LS); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'ls', 31.3],
  ['MML', 'Bedford', 'London St Pancras', 'Super Off-Peak Day Return (CBA - Weekend)', 'Any Permitted', 21.9, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CBA, FB); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb', 21.8],
  ['MML', 'Bedford', 'London St Pancras', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 48.8, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C4); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c4'],
  ['MML', 'Bedford', 'London St Pancras', 'Super Off-Peak Day Travelcard (AM3)', 'Any Permitted', 39.3, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (AM3, LS); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'ls'],
  ['MML', 'Bedford', 'London St Pancras', 'Super Off-Peak Day Travelcard (WRE - Weekend)', 'Any Permitted', 32.1, 'Weekend Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (WRE, FB); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb'],
  ['MML', 'Bedford', 'London St Pancras', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 67.5, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', ''],
  // BML (Southern / Gatwick Express / Thameslink) to London Victoria (Any Permitted / Not Gatwick Express) and London Bridge (Thameslink Only)
  ['BML', 'East Croydon', 'London Victoria', 'Anytime Day Return (SDR)', 'Any Permitted', 15.3, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted; London Terminals fares cost more', '', 8.5],
  ['BML', 'East Croydon', 'London Victoria', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 16.6, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, B1); any permitted; London Terminals fares cost more', 'b1'],
  ['BML', 'East Croydon', 'London Victoria', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 23.6, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted; London Terminals fares cost more', ''],
  ['BML', 'East Croydon', 'London Victoria', 'Contactless PAYG Peak Return', 'PAYG', 13.2, 'Anytime', false, false, false, false, false, '2 x £6.60 PAYG peak single (BRFares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['BML', 'East Croydon', 'London Victoria', 'Contactless PAYG Off-Peak Return', 'PAYG', 8.8, 'Off-Peak', false, false, false, false, false, '2 x £4.40 PAYG off-peak single (BRFares Dec 2026 POC info fare); no Railcard discount', ''],
  ['BML', 'Redhill', 'London Victoria', 'Anytime Day Return (SDR)', 'Any Permitted', 26.8, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted; London Terminals fares cost more', '', 13.4],
  ['BML', 'Redhill', 'London Victoria', 'Off-Peak Day Return (CDR)', 'Any Permitted', 15.2, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C0); any permitted; London Terminals fares cost more', 'c0'],
  ['BML', 'Redhill', 'London Victoria', 'Super Off-Peak Day Return (PDR)', 'Any Permitted', 13.1, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (PDR, PB); any permitted; London Terminals fares cost more', 'pb', 13.0],
  ['BML', 'Redhill', 'London Victoria', 'Super Off-Peak Day Return (AM2 - Weekend)', 'Any Permitted', 14.0, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (AM2, FB); any permitted; London Terminals fares cost more', 'fb', 13.9],
  ['BML', 'Redhill', 'London Victoria', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 20.6, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C0); any permitted; London Terminals fares cost more', 'c0'],
  ['BML', 'Redhill', 'London Victoria', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 37.1, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted; London Terminals fares cost more', ''],
  ['BML', 'Redhill', 'London Victoria', 'Contactless PAYG Peak Return', 'PAYG', 26.8, 'Anytime', false, false, false, false, false, '2 x £13.40 PAYG peak single (BRFares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['BML', 'Redhill', 'London Victoria', 'Contactless PAYG Off-Peak Return', 'PAYG', 15.2, 'Off-Peak', false, false, false, false, false, '2 x £7.60 PAYG off-peak single (BRFares Dec 2026 POC info fare); no Railcard discount', ''],
  ['BML', 'Gatwick Airport', 'London Victoria', 'Anytime Day Return (SDR)', 'Not Gatwick Express', 34.3, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); not valid on Gatwick Express', '', 21.3],
  ['BML', 'Gatwick Airport', 'London Victoria', 'Off-Peak Day Return (CDR)', 'Not Gatwick Express', 21.5, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C0); not valid on Gatwick Express', 'c0'],
  ['BML', 'Gatwick Airport', 'London Victoria', 'Off-Peak Day Travelcard (Zones 1-6)', 'Not Gatwick Express', 23.2, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C0); not valid on Gatwick Express', 'c0'],
  ['BML', 'Gatwick Airport', 'London Victoria', 'Anytime Day Travelcard (Zones 1-6)', 'Not Gatwick Express', 42.0, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); not valid on Gatwick Express', ''],
  ['BML', 'Gatwick Airport', 'London Victoria', 'Contactless PAYG Peak Return', 'PAYG', 38.4, 'Anytime', false, false, false, false, false, '2 x £19.20 PAYG peak single (BRFares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['BML', 'Gatwick Airport', 'London Victoria', 'Contactless PAYG Off-Peak Return', 'PAYG', 21.4, 'Off-Peak', false, false, false, false, false, '2 x £10.70 PAYG off-peak single (BRFares Dec 2026 POC info fare); no Railcard discount', ''],
  ['BML', 'Gatwick Airport', 'London Victoria', 'Off-Peak Day Return (CDR)', 'Any Permitted', 36.9, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C0); includes Gatwick Express', 'c0'],
  ['BML', 'Gatwick Airport', 'London Victoria', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 61.6, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); includes Gatwick Express', ''],
  ['BML', 'Gatwick Airport', 'London Bridge', 'Off-Peak Day Travelcard (Zones 1-6)', 'Thameslink Only', 20.6, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C0); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c0'],
  ['BML', 'Gatwick Airport', 'London Bridge', 'Super Off-Peak Day Travelcard (WRE - Weekend)', 'Thameslink Only', 19.7, 'Weekend Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (WRE, FB); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb'],
  ['BML', 'Gatwick Airport', 'London Bridge', 'Anytime Day Travelcard (Zones 1-6)', 'Thameslink Only', 37.1, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', ''],
  ['BML', 'Three Bridges', 'London Victoria', 'Anytime Day Return (SDR)', 'Not Gatwick Express', 44.1, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); not valid on Gatwick Express', '', 22.9],
  ['BML', 'Three Bridges', 'London Victoria', 'Off-Peak Day Return (CDR)', 'Not Gatwick Express', 24.9, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C0); not valid on Gatwick Express', 'c0'],
  ['BML', 'Three Bridges', 'London Victoria', 'Super Off-Peak Day Return (PDR)', 'Not Gatwick Express', 17.8, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (PDR, PB); not valid on Gatwick Express', 'pb', 17.7],
  ['BML', 'Three Bridges', 'London Victoria', 'Super Off-Peak Day Return (AM2 - Weekend)', 'Not Gatwick Express', 18.4, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (AM2, FB); not valid on Gatwick Express', 'fb', 18.3],
  ['BML', 'Three Bridges', 'London Victoria', 'Off-Peak Day Travelcard (Zones 1-6)', 'Not Gatwick Express', 31.2, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C0); not valid on Gatwick Express', 'c0'],
  ['BML', 'Three Bridges', 'London Victoria', 'Super Off-Peak Day Travelcard (AM3)', 'Not Gatwick Express', 22.6, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (AM3, PB); not valid on Gatwick Express', 'pb'],
  ['BML', 'Three Bridges', 'London Victoria', 'Super Off-Peak Day Travelcard (WTC - Weekend)', 'Not Gatwick Express', 25.0, 'Weekend Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (WTC, FB); not valid on Gatwick Express', 'fb'],
  ['BML', 'Three Bridges', 'London Victoria', 'Anytime Day Travelcard (Zones 1-6)', 'Not Gatwick Express', 55.1, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); not valid on Gatwick Express', ''],
  ['BML', 'Three Bridges', 'London Bridge', 'Anytime Day Return (SDR)', 'Thameslink Only', 35.4, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', '', 18.2],
  ['BML', 'Three Bridges', 'London Bridge', 'Off-Peak Day Return (CDR)', 'Thameslink Only', 16.0, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C0); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c0', 15.9],
  ['BML', 'Three Bridges', 'London Bridge', 'Super Off-Peak Day Return (CBA - Weekend)', 'Thameslink Only', 15.1, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CBA, FB); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb', 15.0],
  ['BML', 'Three Bridges', 'London Bridge', 'Off-Peak Day Travelcard (Zones 1-6)', 'Thameslink Only', 22.0, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C0); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c0'],
  ['BML', 'Three Bridges', 'London Bridge', 'Super Off-Peak Day Travelcard (WRE - Weekend)', 'Thameslink Only', 19.7, 'Weekend Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (WRE, FB); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb'],
  ['BML', 'Three Bridges', 'London Bridge', 'Anytime Day Travelcard (Zones 1-6)', 'Thameslink Only', 43.0, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', ''],
  ['BML', 'Haywards Heath', 'London Victoria', 'Anytime Day Return (SDR)', 'Any Permitted', 54.1, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted; valid to London Victoria only', '', 27.8],
  ['BML', 'Haywards Heath', 'London Victoria', 'Off-Peak Day Return (CDR)', 'Any Permitted', 32.0, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C0); any permitted; valid to London Victoria only', 'c0'],
  ['BML', 'Haywards Heath', 'London Victoria', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 38.3, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C0); any permitted; valid to London Victoria only', 'c0'],
  ['BML', 'Haywards Heath', 'London Victoria', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 66.8, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted; valid to London Victoria only', ''],
  ['BML', 'Haywards Heath', 'London Victoria', 'Super Off-Peak Day Return (PDR)', 'Not Gatwick Express', 20.9, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (PDR, PB); not valid on Gatwick Express', 'pb', 20.8],
  ['BML', 'Haywards Heath', 'London Victoria', 'Super Off-Peak Day Return (AM2 - Weekend)', 'Not Gatwick Express', 21.5, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (AM2, FB); not valid on Gatwick Express', 'fb', 21.4],
  ['BML', 'Haywards Heath', 'London Victoria', 'Super Off-Peak Day Travelcard (AM3)', 'Not Gatwick Express', 28.8, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (AM3, PB); not valid on Gatwick Express', 'pb'],
  ['BML', 'Haywards Heath', 'London Victoria', 'Super Off-Peak Day Travelcard (WTC - Weekend)', 'Not Gatwick Express', 26.5, 'Weekend Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (WTC, FB); not valid on Gatwick Express', 'fb'],
  ['BML', 'Haywards Heath', 'London Bridge', 'Anytime Day Return (SDR)', 'Thameslink Only', 48.5, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', '', 27.2],
  ['BML', 'Haywards Heath', 'London Bridge', 'Off-Peak Day Return (CDR)', 'Thameslink Only', 19.4, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C0); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c0', 19.3],
  ['BML', 'Haywards Heath', 'London Bridge', 'Super Off-Peak Day Return (CBA - Weekend)', 'Thameslink Only', 17.2, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CBA, FB); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb', 17.1],
  ['BML', 'Haywards Heath', 'London Bridge', 'Off-Peak Day Travelcard (Zones 1-6)', 'Thameslink Only', 29.1, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C0); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c0'],
  ['BML', 'Haywards Heath', 'London Bridge', 'Super Off-Peak Day Travelcard (WRE - Weekend)', 'Thameslink Only', 20.7, 'Weekend Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (WRE, FB); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb'],
  ['BML', 'Haywards Heath', 'London Bridge', 'Anytime Day Travelcard (Zones 1-6)', 'Thameslink Only', 56.6, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', ''],
  ['BML', 'Burgess Hill', 'London Victoria', 'Anytime Day Return (SDR)', 'Any Permitted', 54.5, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted; valid to London Victoria only', '', 27.8],
  ['BML', 'Burgess Hill', 'London Victoria', 'Off-Peak Day Return (CDR)', 'Any Permitted', 32.0, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C0); any permitted; valid to London Victoria only', 'c0'],
  ['BML', 'Burgess Hill', 'London Victoria', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 38.3, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C0); any permitted; valid to London Victoria only', 'c0'],
  ['BML', 'Burgess Hill', 'London Victoria', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 70.3, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted; valid to London Victoria only', ''],
  ['BML', 'Burgess Hill', 'London Victoria', 'Super Off-Peak Day Return (PDR)', 'Not Gatwick Express', 20.9, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (PDR, PB); not valid on Gatwick Express', 'pb', 20.8],
  ['BML', 'Burgess Hill', 'London Victoria', 'Super Off-Peak Day Return (AM2 - Weekend)', 'Not Gatwick Express', 21.5, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (AM2, FB); not valid on Gatwick Express', 'fb', 21.4],
  ['BML', 'Burgess Hill', 'London Victoria', 'Super Off-Peak Day Travelcard (AM3)', 'Not Gatwick Express', 28.8, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (AM3, PB); not valid on Gatwick Express', 'pb'],
  ['BML', 'Burgess Hill', 'London Victoria', 'Super Off-Peak Day Travelcard (WTC - Weekend)', 'Not Gatwick Express', 26.5, 'Weekend Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (WTC, FB); not valid on Gatwick Express', 'fb'],
  ['BML', 'Burgess Hill', 'London Bridge', 'Anytime Day Return (SDR)', 'Thameslink Only', 48.5, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', '', 27.2],
  ['BML', 'Burgess Hill', 'London Bridge', 'Off-Peak Day Return (CDR)', 'Thameslink Only', 19.4, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C0); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c0', 19.3],
  ['BML', 'Burgess Hill', 'London Bridge', 'Super Off-Peak Day Return (CBA - Weekend)', 'Thameslink Only', 17.2, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CBA, FB); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb', 17.1],
  ['BML', 'Burgess Hill', 'London Bridge', 'Off-Peak Day Travelcard (Zones 1-6)', 'Thameslink Only', 29.1, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C0); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c0'],
  ['BML', 'Burgess Hill', 'London Bridge', 'Super Off-Peak Day Travelcard (WRE - Weekend)', 'Thameslink Only', 20.7, 'Weekend Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (WRE, FB); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb'],
  ['BML', 'Burgess Hill', 'London Bridge', 'Anytime Day Travelcard (Zones 1-6)', 'Thameslink Only', 56.6, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', ''],
  ['BML', 'Brighton', 'London Victoria', 'Anytime Day Return (SDR)', 'Any Permitted', 68.0, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted; valid to London Victoria only', '', 35.0],
  ['BML', 'Brighton', 'London Victoria', 'Off-Peak Day Return (CDR)', 'Any Permitted', 38.9, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C0); any permitted; valid to London Victoria only', 'c0'],
  ['BML', 'Brighton', 'London Victoria', 'Super Off-Peak Day Return (PDR)', 'Any Permitted', 25.1, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (PDR, PB); any permitted; valid to London Victoria only', 'pb', 25.0],
  ['BML', 'Brighton', 'London Victoria', 'Super Off-Peak Day Return (AM2 - Weekend)', 'Any Permitted', 24.5, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (AM2, FB); any permitted; valid to London Victoria only', 'fb', 24.4],
  ['BML', 'Brighton', 'London Victoria', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 46.2, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C0); any permitted; valid to London Victoria only', 'c0'],
  ['BML', 'Brighton', 'London Victoria', 'Super Off-Peak Day Travelcard (AM3)', 'Any Permitted', 32.4, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (AM3, PB); any permitted; valid to London Victoria only', 'pb'],
  ['BML', 'Brighton', 'London Victoria', 'Super Off-Peak Day Travelcard (WTC - Weekend)', 'Any Permitted', 29.5, 'Weekend Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (WTC, FB); any permitted; valid to London Victoria only', 'fb'],
  ['BML', 'Brighton', 'London Victoria', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 79.7, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted; valid to London Victoria only', ''],
  ['BML', 'Brighton', 'London Bridge', 'Anytime Day Return (SDR)', 'Thameslink Only', 55.0, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', '', 31.8],
  ['BML', 'Brighton', 'London Bridge', 'Off-Peak Day Return (CDR)', 'Thameslink Only', 23.8, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C0); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c0', 23.7],
  ['BML', 'Brighton', 'London Bridge', 'Super Off-Peak Day Return (CBA - Weekend)', 'Thameslink Only', 18.2, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CBA, FB); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb', 18.1],
  ['BML', 'Brighton', 'London Bridge', 'Off-Peak Day Travelcard (Zones 1-6)', 'Thameslink Only', 32.4, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C0); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'c0'],
  ['BML', 'Brighton', 'London Bridge', 'Super Off-Peak Day Travelcard (WRE - Weekend)', 'Thameslink Only', 25.0, 'Weekend Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (WRE, FB); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', 'fb'],
  ['BML', 'Brighton', 'London Bridge', 'Anytime Day Travelcard (Zones 1-6)', 'Thameslink Only', 66.6, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); Thameslink trains only; valid to St Pancras, Farringdon, City Thameslink, Blackfriars & London Bridge', ''],
  // TL: cross-London Thameslink through fares (matched by exact station pair)
  ['TL', 'St Albans City', 'Gatwick Airport', 'Anytime Day Return (SDR)', 'Any Permitted', 48.5, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); via City Thameslink', '', 28.9],
  ['TL', 'St Albans City', 'Gatwick Airport', 'Off-Peak Day Return (CDR)', 'Any Permitted', 35.4, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C4); via City Thameslink', 'c4'],
  ['TL', 'St Albans City', 'Gatwick Airport', 'Super Off-Peak Day Return (CBA - Weekend)', 'Any Permitted', 25.9, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CBA, FB); via City Thameslink', 'fb', 25.8],
  ['TL', 'Luton Airport Parkway', 'Gatwick Airport', 'Anytime Day Return (SDR)', 'Any Permitted', 61.2, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); via City Thameslink', '', 39.0],
  ['TL', 'Luton Airport Parkway', 'Gatwick Airport', 'Off-Peak Day Return (CDR)', 'Any Permitted', 36.9, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C4); via City Thameslink', 'c4', 36.8],
  ['TL', 'Luton Airport Parkway', 'Gatwick Airport', 'Super Off-Peak Day Return (CBA - Weekend)', 'Any Permitted', 25.3, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CBA, FB); via City Thameslink', 'fb', 25.2],
  ['TL', 'Luton Airport Parkway', 'Gatwick Airport', 'Contactless PAYG Peak Return', 'PAYG', 61.6, 'Anytime', false, false, false, false, false, '2 x £30.80 PAYG peak single (BRFares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['TL', 'Luton Airport Parkway', 'Gatwick Airport', 'Contactless PAYG Off-Peak Return', 'PAYG', 38.2, 'Off-Peak', false, false, false, false, false, '2 x £19.10 PAYG off-peak single (BRFares Dec 2026 POC info fare); no Railcard discount', ''],
  ['TL', 'Bedford', 'Brighton', 'Anytime Day Return (SDR)', 'Any Permitted', 85.1, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); via City Thameslink', '', 56.6],
  ['TL', 'Bedford', 'Brighton', 'Off-Peak Day Return (CDR)', 'Any Permitted', 48.1, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C4); via City Thameslink', 'c4', 48.0],
  ['TL', 'Bedford', 'Brighton', 'Super Off-Peak Day Return (CBA - Weekend)', 'Any Permitted', 31.3, 'Weekend Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CBA, FB); via City Thameslink', 'fb', 31.2],

  // SWML / PDL / WRL (South Western Railway) to London Waterloo: BRFares Dec 2026. Where BR Fares lists a cheaper
  // route-restricted fare (via Surbiton / not via Reading / via Woking / via Staines) both it and the any-permitted fare are kept.
  ['SWML', 'Surbiton', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 18.5, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted', '', 9.4],
  ['SWML', 'Surbiton', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 16.6, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, B1); any permitted', 'b1'],
  ['SWML', 'Surbiton', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 23.6, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted', ''],
  ['SWML', 'Surbiton', 'London Waterloo', 'Contactless PAYG Peak Return', 'PAYG', 17.0, 'Anytime', false, false, false, false, false, '2 x £8.50 PAYG peak single (BRFares Dec 2026 PAP info fare); no Railcard discount', ''],
  ['SWML', 'Surbiton', 'London Waterloo', 'Contactless PAYG Off-Peak Return', 'PAYG', 10.4, 'Off-Peak', false, false, false, false, false, '2 x £5.20 PAYG off-peak single (BRFares Dec 2026 POP info fare); no Railcard discount', ''],
  ['SWML', 'Walton-on-Thames', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 19.8, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted', '', 10.4],
  ['SWML', 'Walton-on-Thames', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Any Permitted', 15.5, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, US); any permitted', 'us'],
  ['SWML', 'Walton-on-Thames', 'London Waterloo', 'Evening Out / Sunday Out Return (EVB/SUB)', 'Any Permitted', 11.5, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (EVB, BE); arrive London after 14:00 Mon–Sat, any time Sunday (Sunday Out same price); any permitted', 'be'],
  ['SWML', 'Walton-on-Thames', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 24.4, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, US); any permitted', 'us'],
  ['SWML', 'Walton-on-Thames', 'London Waterloo', 'Evening Out Travelcard (EVT/SUT)', 'Any Permitted', 18.1, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (EVT, BE); arrive London after 14:00 Mon–Sat, any time Sunday; any permitted', 'be'],
  ['SWML', 'Walton-on-Thames', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 31.1, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted', ''],
  ['SWML', 'Weybridge', 'London Waterloo', 'Anytime Day Return (SDR)', 'Via Surbiton', 20.8, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); via Surbiton only', '', 10.7],
  ['SWML', 'Weybridge', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Via Surbiton', 17.6, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, US); via Surbiton only', 'us'],
  ['SWML', 'Weybridge', 'London Waterloo', 'Evening Out / Sunday Out Return (EVB/SUB)', 'Via Surbiton', 12.7, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (EVB, BE); arrive London after 14:00 Mon–Sat, any time Sunday (Sunday Out same price); via Surbiton only', 'be'],
  ['SWML', 'Weybridge', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Via Surbiton', 26.4, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, US); via Surbiton only', 'us'],
  ['SWML', 'Weybridge', 'London Waterloo', 'Evening Out Travelcard (EVT/SUT)', 'Via Surbiton', 19.8, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (EVT, BE); arrive London after 14:00 Mon–Sat, any time Sunday; via Surbiton only', 'be'],
  ['SWML', 'Weybridge', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Via Surbiton', 32.2, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); via Surbiton only', ''],
  ['SWML', 'Weybridge', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 26.5, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted (e.g. via Addlestone); dearer than via Surbiton', '', 13.6],
  ['SWML', 'Weybridge', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Any Permitted', 19.8, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, US); any permitted (e.g. via Addlestone); dearer than via Surbiton', 'us'],
  ['SWML', 'Weybridge', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 28.8, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, US); any permitted (e.g. via Addlestone); dearer than via Surbiton', 'us'],
  ['SWML', 'Weybridge', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 37.3, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted (e.g. via Addlestone); dearer than via Surbiton', ''],
  ['SWML', 'Woking', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 28.3, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted', '', 15.2],
  ['SWML', 'Woking', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Any Permitted', 23.6, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, US); any permitted', 'us'],
  ['SWML', 'Woking', 'London Waterloo', 'Evening Out / Sunday Out Return (EVB/SUB)', 'Any Permitted', 17.0, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (EVB, BE); arrive London after 14:00 Mon–Sat, any time Sunday (Sunday Out same price); any permitted', 'be'],
  ['SWML', 'Woking', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 31.9, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, US); any permitted', 'us'],
  ['SWML', 'Woking', 'London Waterloo', 'Evening Out Travelcard (EVT/SUT)', 'Any Permitted', 24.2, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (EVT, BE); arrive London after 14:00 Mon–Sat, any time Sunday; any permitted', 'be'],
  ['SWML', 'Woking', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 40.0, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted', ''],
  ['SWML', 'Brookwood', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 33.5, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted', '', 17.4],
  ['SWML', 'Brookwood', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Any Permitted', 25.3, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, US); any permitted', 'us'],
  ['SWML', 'Brookwood', 'London Waterloo', 'Evening Out / Sunday Out Return (EVB/SUB)', 'Any Permitted', 18.1, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (EVB, BE); arrive London after 14:00 Mon–Sat, any time Sunday (Sunday Out same price); any permitted', 'be', 17.0],
  ['SWML', 'Brookwood', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 34.8, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, US); any permitted', 'us'],
  ['SWML', 'Brookwood', 'London Waterloo', 'Evening Out Travelcard (EVT/SUT)', 'Any Permitted', 26.4, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (EVT, BE); arrive London after 14:00 Mon–Sat, any time Sunday; any permitted', 'be'],
  ['SWML', 'Brookwood', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 45.8, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted', ''],
  ['SWML', 'Farnborough (Main)', 'London Waterloo', 'Anytime Day Return (SDR)', 'Not via Reading', 42.5, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); not via Reading', '', 22.0],
  ['SWML', 'Farnborough (Main)', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Not via Reading', 30.8, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, US); not via Reading', 'us'],
  ['SWML', 'Farnborough (Main)', 'London Waterloo', 'Evening Out / Sunday Out Return (EVB/SUB)', 'Not via Reading', 23.0, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (EVB, BE); arrive London after 14:00 Mon–Sat, any time Sunday (Sunday Out same price); not via Reading', 'be'],
  ['SWML', 'Farnborough (Main)', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Not via Reading', 37.1, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, US); not via Reading', 'us'],
  ['SWML', 'Farnborough (Main)', 'London Waterloo', 'Evening Out Travelcard (EVT/SUT)', 'Not via Reading', 30.1, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (EVT, BE); arrive London after 14:00 Mon–Sat, any time Sunday; not via Reading', 'be'],
  ['SWML', 'Farnborough (Main)', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Not via Reading', 53.9, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); not via Reading', ''],
  ['SWML', 'Farnborough (Main)', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 69.5, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted (includes GWR via Reading)', '', 36.6],
  ['SWML', 'Farnborough (Main)', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Any Permitted', 33.0, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, F7); any permitted (includes GWR via Reading)', 'f7', 32.9],
  ['SWML', 'Fleet', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 42.6, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted', '', 22.1],
  ['SWML', 'Fleet', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Any Permitted', 32.0, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, US); any permitted', 'us'],
  ['SWML', 'Fleet', 'London Waterloo', 'Evening Out / Sunday Out Return (EVB/SUB)', 'Any Permitted', 23.0, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (EVB, BE); arrive London after 14:00 Mon–Sat, any time Sunday (Sunday Out same price); any permitted', 'be', 22.0],
  ['SWML', 'Fleet', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 38.7, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, US); any permitted', 'us'],
  ['SWML', 'Fleet', 'London Waterloo', 'Evening Out Travelcard (EVT/SUT)', 'Any Permitted', 31.3, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (EVT, BE); arrive London after 14:00 Mon–Sat, any time Sunday; any permitted', 'be'],
  ['SWML', 'Fleet', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 56.8, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted', ''],
  ['SWML', 'Hook', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 54.3, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted', '', 28.5],
  ['SWML', 'Hook', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Any Permitted', 32.5, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, US); any permitted', 'us'],
  ['SWML', 'Hook', 'London Waterloo', 'Evening Out / Sunday Out Return (EVB/SUB)', 'Any Permitted', 26.4, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (EVB, BE); arrive London after 14:00 Mon–Sat, any time Sunday (Sunday Out same price); any permitted', 'be', 25.2],
  ['SWML', 'Hook', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 38.7, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, US); any permitted', 'us'],
  ['SWML', 'Hook', 'London Waterloo', 'Evening Out Travelcard (EVT/SUT)', 'Any Permitted', 31.3, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (EVT, BE); arrive London after 14:00 Mon–Sat, any time Sunday; any permitted', 'be'],
  ['SWML', 'Hook', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 68.1, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted', ''],
  ['SWML', 'Basingstoke', 'London Waterloo', 'Anytime Day Return (SDR)', 'Via Woking', 54.6, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); via Woking', '', 31.1],
  ['SWML', 'Basingstoke', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Via Woking', 32.6, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, US); via Woking', 'us'],
  ['SWML', 'Basingstoke', 'London Waterloo', 'Evening Out / Sunday Out Return (EVB/SUB)', 'Via Woking', 26.4, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (EVB, BE); arrive London after 14:00 Mon–Sat, any time Sunday (Sunday Out same price); via Woking', 'be', 25.2],
  ['SWML', 'Basingstoke', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Via Woking', 38.7, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, US); via Woking', 'us'],
  ['SWML', 'Basingstoke', 'London Waterloo', 'Evening Out Travelcard (EVT/SUT)', 'Via Woking', 31.3, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (EVT, BE); arrive London after 14:00 Mon–Sat, any time Sunday; via Woking', 'be'],
  ['SWML', 'Basingstoke', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Via Woking', 71.0, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); via Woking', ''],
  ['SWML', 'Basingstoke', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 64.8, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted (includes GWR via Reading)', '', 34.5],
  ['SWML', 'Basingstoke', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Any Permitted', 36.4, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C7); any permitted (includes GWR via Reading)', 'c7'],
  ['SWML', 'Basingstoke', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 44.4, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, C7); any permitted (includes GWR via Reading)', 'c7'],
  ['SWML', 'Basingstoke', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 72.5, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted (includes GWR via Reading)', ''],
  ['PDL', 'Guildford', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 32.8, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); via Clandon or Woking', '', 17.7],
  ['PDL', 'Guildford', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Any Permitted', 27.2, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, US); via Clandon or Woking', 'us'],
  ['PDL', 'Guildford', 'London Waterloo', 'Evening Out / Sunday Out Return (EVB/SUB)', 'Any Permitted', 19.8, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (EVB, BE); arrive London after 14:00 Mon–Sat, any time Sunday (Sunday Out same price); via Clandon or Woking', 'be'],
  ['PDL', 'Guildford', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 35.4, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, US); via Clandon or Woking', 'us'],
  ['PDL', 'Guildford', 'London Waterloo', 'Evening Out Travelcard (EVT/SUT)', 'Any Permitted', 26.4, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (EVT, BE); arrive London after 14:00 Mon–Sat, any time Sunday; via Clandon or Woking', 'be'],
  ['PDL', 'Guildford', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 45.4, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); via Clandon or Woking', ''],
  ['WRL', 'Feltham', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 18.5, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted', '', 9.4],
  ['WRL', 'Feltham', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 16.6, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, B1); any permitted', 'b1'],
  ['WRL', 'Feltham', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 23.6, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted', ''],
  ['WRL', 'Feltham', 'London Waterloo', 'Contactless PAYG Peak Return', 'PAYG', 17.0, 'Anytime', false, false, false, false, false, '2 x £8.50 PAYG peak single (BRFares Dec 2026 PAP info fare); no Railcard discount', ''],
  ['WRL', 'Feltham', 'London Waterloo', 'Contactless PAYG Off-Peak Return', 'PAYG', 10.4, 'Off-Peak', false, false, false, false, false, '2 x £5.20 PAYG off-peak single (BRFares Dec 2026 POP info fare); no Railcard discount', ''],
  ['WRL', 'Staines', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 21.8, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted', '', 10.9],
  ['WRL', 'Staines', 'London Waterloo', 'Off-Peak Day Return (DDR)', 'Any Permitted', 14.8, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (DDR, PX); any permitted', 'px', 7.4],
  ['WRL', 'Staines', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 23.0, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, B1); any permitted', 'b1'],
  ['WRL', 'Staines', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 33.2, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted', ''],
  ['WRL', 'Staines', 'London Waterloo', 'Contactless PAYG Peak Return', 'PAYG', 21.8, 'Anytime', false, false, false, false, false, '2 x £10.90 PAYG peak single (BRFares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['WRL', 'Staines', 'London Waterloo', 'Contactless PAYG Off-Peak Return', 'PAYG', 14.8, 'Off-Peak', false, false, false, false, false, '2 x £7.40 PAYG off-peak single (BRFares Dec 2026 POC info fare); no Railcard discount', ''],
  ['WRL', 'Egham', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 25.4, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted', '', 12.7],
  ['WRL', 'Egham', 'London Waterloo', 'Off-Peak Day Return (DDR)', 'Any Permitted', 17.4, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (DDR, PX); any permitted', 'px', 8.7],
  ['WRL', 'Egham', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 25.1, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, B1); any permitted', 'b1'],
  ['WRL', 'Egham', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 36.4, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted', ''],
  ['WRL', 'Egham', 'London Waterloo', 'Contactless PAYG Peak Return', 'PAYG', 25.4, 'Anytime', false, false, false, false, false, '2 x £12.70 PAYG peak single (BRFares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['WRL', 'Egham', 'London Waterloo', 'Contactless PAYG Off-Peak Return', 'PAYG', 17.4, 'Off-Peak', false, false, false, false, false, '2 x £8.70 PAYG off-peak single (BRFares Dec 2026 POC info fare); no Railcard discount', ''],
  ['WRL', 'Virginia Water', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 26.0, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted', '', 13.0],
  ['WRL', 'Virginia Water', 'London Waterloo', 'Off-Peak Day Return (DDR)', 'Any Permitted', 17.8, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (DDR, PX); any permitted', 'px', 8.9],
  ['WRL', 'Virginia Water', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 25.7, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, B1); any permitted', 'b1'],
  ['WRL', 'Virginia Water', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 37.3, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted', ''],
  ['WRL', 'Virginia Water', 'London Waterloo', 'Contactless PAYG Peak Return', 'PAYG', 26.0, 'Anytime', false, false, false, false, false, '2 x £13.00 PAYG peak single (BRFares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['WRL', 'Virginia Water', 'London Waterloo', 'Contactless PAYG Off-Peak Return', 'PAYG', 17.8, 'Off-Peak', false, false, false, false, false, '2 x £8.90 PAYG off-peak single (BRFares Dec 2026 POC info fare); no Railcard discount', ''],
  ['WRL', 'Ascot', 'London Waterloo', 'Anytime Day Return (SDR)', 'Via Staines', 32.6, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); via Staines', '', 16.4],
  ['WRL', 'Ascot', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Via Staines', 24.9, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, US); via Staines', 'us'],
  ['WRL', 'Ascot', 'London Waterloo', 'Evening Out / Sunday Out Return (EVB/SUB)', 'Via Staines', 19.8, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (EVB, BE); arrive London after 14:00 Mon–Sat, any time Sunday (Sunday Out same price); via Staines', 'be'],
  ['WRL', 'Ascot', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Via Staines', 32.1, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, US); via Staines', 'us'],
  ['WRL', 'Ascot', 'London Waterloo', 'Evening Out Travelcard (EVT/SUT)', 'Via Staines', 25.7, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (EVT, BE); arrive London after 14:00 Mon–Sat, any time Sunday; via Staines', 'be'],
  ['WRL', 'Ascot', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Via Staines', 44.1, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); via Staines', ''],
  ['WRL', 'Ascot', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 72.8, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted (includes GWR via Reading)', '', 39.1],
  ['WRL', 'Ascot', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Any Permitted', 34.4, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C7); any permitted (includes GWR via Reading)', 'c7', 34.3],
  ['WRL', 'Bracknell', 'London Waterloo', 'Anytime Day Return (SDR)', 'Via Staines', 35.3, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); via Staines', '', 18.0],
  ['WRL', 'Bracknell', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Via Staines', 25.1, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, US); via Staines', 'us'],
  ['WRL', 'Bracknell', 'London Waterloo', 'Evening Out / Sunday Out Return (EVB/SUB)', 'Via Staines', 19.8, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (EVB, BE); arrive London after 14:00 Mon–Sat, any time Sunday (Sunday Out same price); via Staines', 'be'],
  ['WRL', 'Bracknell', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Via Staines', 32.2, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, US); via Staines', 'us'],
  ['WRL', 'Bracknell', 'London Waterloo', 'Evening Out Travelcard (EVT/SUT)', 'Via Staines', 25.7, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (EVT, BE); arrive London after 14:00 Mon–Sat, any time Sunday; via Staines', 'be'],
  ['WRL', 'Bracknell', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Via Staines', 47.0, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); via Staines', ''],
  ['WRL', 'Bracknell', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 68.4, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted (includes GWR via Reading)', '', 35.6],
  ['WRL', 'Bracknell', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Any Permitted', 33.6, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C7); any permitted (includes GWR via Reading)', 'c7', 33.5],
  ['WRL', 'Wokingham', 'London Waterloo', 'Anytime Day Return (SDR)', 'Via Staines', 38.8, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); via Staines', '', 20.5],
  ['WRL', 'Wokingham', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Via Staines', 25.1, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, US); via Staines', 'us'],
  ['WRL', 'Wokingham', 'London Waterloo', 'Evening Out / Sunday Out Return (EVB/SUB)', 'Via Staines', 19.8, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (EVB, BE); arrive London after 14:00 Mon–Sat, any time Sunday (Sunday Out same price); via Staines', 'be', 18.1],
  ['WRL', 'Wokingham', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Via Staines', 32.2, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, US); via Staines', 'us'],
  ['WRL', 'Wokingham', 'London Waterloo', 'Evening Out Travelcard (EVT/SUT)', 'Via Staines', 25.7, 'Super Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (EVT, BE); arrive London after 14:00 Mon–Sat, any time Sunday; via Staines', 'be'],
  ['WRL', 'Wokingham', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Via Staines', 50.3, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); via Staines', ''],
  ['WRL', 'Wokingham', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 61.7, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted (includes GWR via Reading)', '', 31.4],
  ['WRL', 'Wokingham', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Any Permitted', 32.7, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, C7); any permitted (includes GWR via Reading)', 'c7'],
  ['WRL', 'Reading', 'London Waterloo', 'Anytime Day Return (SDR)', 'Via Staines', 44.5, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); via Staines (SWR)', '', 23.1],
  ['WRL', 'Reading', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Via Staines', 25.1, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, US); via Staines (SWR)', 'us'],
  ['WRL', 'Reading', 'London Waterloo', 'Evening Out / Sunday Out Return (EVB/SUB)', 'Via Staines', 19.8, 'Super Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (EVB, BE); arrive London after 14:00 Mon–Sat, any time Sunday (Sunday Out same price); via Staines (SWR)', 'be', 18.1],
  ['WRL', 'Reading', 'London Waterloo', 'Anytime Day Return (SDR)', 'Any Permitted', 63.8, 'Anytime', false, true, true, false, true, 'BRFares Dec 2026 (SDR); any permitted (incl. GWR / Elizabeth line via Paddington)', '', 35.1],
  ['WRL', 'Reading', 'London Waterloo', 'Off-Peak Day Return (CDR)', 'Any Permitted', 29.4, 'Off-Peak', false, true, true, true, true, 'BRFares Dec 2026 (CDR, O9); any permitted (incl. GWR / Elizabeth line via Paddington)', 'o9', 29.3],
  ['WRL', 'Reading', 'London Waterloo', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 37.2, 'Off-Peak', true, true, true, true, true, 'BRFares Dec 2026 (ODT, O9); any permitted (incl. GWR / Elizabeth line via Paddington)', 'o9'],
  ['WRL', 'Reading', 'London Waterloo', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 71.3, 'Anytime', true, true, true, false, true, 'BRFares Dec 2026 (ADT); any permitted (incl. GWR / Elizabeth line via Paddington)', ''],
  ['WRL', 'Reading', 'London Waterloo', 'Contactless PAYG Peak Return', 'PAYG', 63.8, 'Anytime', false, false, false, false, false, '2 x £31.90 PAYG peak single (BRFares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['WRL', 'Reading', 'London Waterloo', 'Contactless PAYG Off-Peak Return', 'PAYG', 29.4, 'Off-Peak', false, false, false, false, false, '2 x £14.70 PAYG off-peak single (BRFares Dec 2026 POC info fare); no Railcard discount', ''],
  // MML to London Underground & DLR Zones 1-2 (Zone U12, NLC 0790): verified Dec 2026 via Thameslink / National Rail.
  // Includes 1 single Tube/DLR journey in Zones 1-2 each way (not unlimited like a Travelcard); often cheaper than tapping Contactless.
  ['MML', 'TfL Zone 2', 'Radlett', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, CDR)', 'Any Permitted', 18.6, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction LS (Mon-Fri dep RDT from 09:35, not return via STP/KGX/MOG 16:30-19:01); break of journey permitted both ways', 'ls'],
  ['MML', 'TfL Zone 2', 'Radlett', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 27.5, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 14.2],
  ['MML', 'TfL Zone 2', 'St Albans City', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, CDR)', 'Any Permitted', 22.0, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction LS (Mon-Fri dep SAC from 09:30, not return via STP/KGX/MOG 16:30-19:01); break of journey permitted both ways', 'ls', 18.4],
  ['MML', 'TfL Zone 2', 'St Albans City', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 32.5, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 18.7],
  ['MML', 'TfL Zone 2', 'Harpenden', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, CDR)', 'Any Permitted', 24.4, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction LS (Mon-Fri dep HPD from 09:25, not return via STP/KGX/MOG 16:30-19:01); break of journey permitted both ways', 'ls', 20.8],
  ['MML', 'TfL Zone 2', 'Harpenden', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 37.8, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 21.7],
  ['MML', 'TfL Zone 2', 'Luton Airport Parkway', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, CDR)', 'Any Permitted', 26.9, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction LS (Mon-Fri dep LTN from 09:19, not 09:28 EMR, not return via STP/KGX/MOG 16:30-19:01); break of journey permitted both ways', 'ls', 21.7],
  ['MML', 'TfL Zone 2', 'Luton Airport Parkway', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 37.8, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 21.7],
  ['MML', 'TfL Zone 2', 'Luton', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, DDR)', 'Any Permitted', 23.3, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction PX (Mon-Fri dep from 09:30, not return 16:01-18:59); cheaper than Harpenden & Luton Airport Parkway U12; break of journey permitted both ways', 'px', 11.6],
  ['MML', 'TfL Zone 2', 'Luton', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 44.1, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 22.0],
  // WCML, ECML, BML, SWML & WRL to London Underground & DLR Zones 1-2 (Zone U12, NLC 0790): verified from RSPS5045 (RJFAF972).
  // Surbiton (Zone 6) has no NLC 0790 flow in RSPS5045; Watford Junction has Anytime SDR only.
  ['WCML', 'TfL Zone 2', 'Watford Junction', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 31.6, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri (no Off-Peak U12 fare sold); break of journey permitted both ways', '', 17.3],
  ['WCML', 'TfL Zone 2', 'Hemel Hempstead', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, DDR)', 'Any Permitted', 27.0, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction PX (not valid 04:30-09:30 Mon-Fri or dep London 16:00-19:00); break of journey permitted both ways', 'px', 13.5],
  ['WCML', 'TfL Zone 2', 'Hemel Hempstead', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 35.0, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 17.5],
  ['WCML', 'TfL Zone 2', 'Berkhamsted', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, DDR)', 'Any Permitted', 29.0, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction PX (not valid 04:30-09:30 Mon-Fri or dep London 16:00-19:00); break of journey permitted both ways', 'px', 14.5],
  ['WCML', 'TfL Zone 2', 'Berkhamsted', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 36.8, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 18.4],
  ['WCML', 'TfL Zone 2', 'Tring', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, DDR)', 'Any Permitted', 29.2, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction PX (not valid 04:30-09:30 Mon-Fri or dep London 16:00-19:00); break of journey permitted both ways', 'px', 14.6],
  ['WCML', 'TfL Zone 2', 'Tring', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 39.2, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 19.6],
  ['ECML', 'TfL Zone 2', 'Potters Bar', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, CDR)', 'Any Permitted', 19.7, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction B1 (valid after 09:29 Mon-Fri); break of journey permitted both ways', 'b1', 14.1],
  ['ECML', 'TfL Zone 2', 'Potters Bar', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 26.1, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 14.1],
  ['ECML', 'TfL Zone 2', 'Hatfield', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, CDR)', 'Any Permitted', 23.7, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction B1 (valid after 09:29 Mon-Fri); break of journey permitted both ways', 'b1', 16.8],
  ['ECML', 'TfL Zone 2', 'Hatfield', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 29.3, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 16.8],
  ['ECML', 'TfL Zone 2', 'Welwyn Garden City', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, CDR)', 'Any Permitted', 23.7, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction B1 (valid after 09:29 Mon-Fri); break of journey permitted both ways', 'b1', 18.7],
  ['ECML', 'TfL Zone 2', 'Welwyn Garden City', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 30.1, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 18.7],
  ['ECML', 'TfL Zone 2', 'Stevenage', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, DDR)', 'Any Permitted', 27.1, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction PX (not valid 04:30-09:30 Mon-Fri or dep London 16:00-19:00); break of journey permitted both ways', 'px', 13.5],
  ['ECML', 'TfL Zone 2', 'Stevenage', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 35.9, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 17.9],
  ['ECML', 'TfL Zone 2', 'Hitchin', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, DDR)', 'Any Permitted', 29.6, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction PX (not valid 04:30-09:30 Mon-Fri or dep London 16:00-19:00); break of journey permitted both ways', 'px', 14.8],
  ['ECML', 'TfL Zone 2', 'Hitchin', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 40.7, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 20.3],
  ['BML', 'TfL Zone 2', 'Redhill', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, CDR)', 'Any Permitted', 22.2, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction C0 (due London at/after 09:45 Mon-Fri, return any train); break of journey permitted both ways', 'c0', 16.9],
  ['BML', 'TfL Zone 2', 'Redhill', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 33.8, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 16.9],
  ['BML', 'TfL Zone 2', 'Gatwick Airport', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, CDR)', 'Not Gatwick Express', 28.5, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); not valid on Gatwick Express; Restriction C0 (due London at/after 09:45 Mon-Fri, return any train); break of journey permitted both ways', 'c0', 24.8],
  ['BML', 'TfL Zone 2', 'Gatwick Airport', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Not Gatwick Express', 41.3, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); not valid on Gatwick Express; valid any train Mon-Fri; break of journey permitted both ways', '', 24.8],
  ['SWML', 'TfL Zone 2', 'Woking', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, CDR)', 'Any Permitted', 30.6, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction US (SWR off-peak restrictions apply Mon-Fri); break of journey permitted both ways', 'us', 18.7],
  ['SWML', 'TfL Zone 2', 'Woking', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 35.3, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 18.7],
  ['WRL', 'TfL Zone 2', 'Staines', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, DDR)', 'Any Permitted', 20.6, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction PX (not valid 04:30-09:30 Mon-Fri or dep London 16:00-19:00); break of journey permitted both ways', 'px', 10.3],
  ['WRL', 'TfL Zone 2', 'Staines', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 28.8, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 14.4],
  ['WRL', 'TfL Zone 2', 'Egham', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, DDR)', 'Any Permitted', 23.2, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction PX (not valid 04:30-09:30 Mon-Fri or dep London 16:00-19:00); break of journey permitted both ways', 'px', 11.6],
  ['WRL', 'TfL Zone 2', 'Egham', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 32.4, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 16.2],
  ['WRL', 'TfL Zone 2', 'Virginia Water', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, DDR)', 'Any Permitted', 23.6, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction PX (not valid 04:30-09:30 Mon-Fri or dep London 16:00-19:00); break of journey permitted both ways', 'px', 11.8],
  ['WRL', 'TfL Zone 2', 'Virginia Water', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 33.0, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 16.5],
  ['WRL', 'TfL Zone 2', 'Reading', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, CDR)', 'Via Staines', 32.1, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); via Staines (SWR); Restriction US (SWR off-peak restrictions apply Mon-Fri); break of journey permitted both ways', 'us', 26.6],
  ['WRL', 'TfL Zone 2', 'Reading', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Via Staines', 51.5, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); via Staines (SWR); valid any train Mon-Fri; break of journey permitted both ways', '', 26.6],
  // GWML (Great Western / Elizabeth line, London Paddington - Oxford): RDM fares Dec 2026. Where a cheaper route-restricted fare exists (Twyford not via Reading) both it and the any-permitted fare are kept.
  ['GWML', 'Ealing Broadway', 'London Paddington', 'Anytime Day Return (SDR)', 'Any Permitted', 9.8, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 5.9],
  ['GWML', 'Ealing Broadway', 'London Paddington', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 16.6, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, B1); any permitted; Valid after 09:29 Mon-Fri', 'b1'],
  ['GWML', 'Ealing Broadway', 'London Paddington', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 23.6, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); any permitted', ''],
  ['GWML', 'Ealing Broadway', 'London Paddington', 'Contactless PAYG Peak Return', 'PAYG', 7.8, 'Anytime', false, false, false, false, false, '2 x £3.90 PAYG peak single (RDM fares Dec 2026 PAP info fare); no Railcard discount', ''],
  ['GWML', 'Ealing Broadway', 'London Paddington', 'Contactless PAYG Off-Peak Return', 'PAYG', 6.6, 'Off-Peak', false, false, false, false, false, '2 x £3.30 PAYG off-peak single (RDM fares Dec 2026 POP info fare); no Railcard discount', ''],
  ['GWML', 'Hayes & Harlington', 'London Paddington', 'Anytime Day Return (SDR)', 'Any Permitted', 15.3, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 8.5],
  ['GWML', 'Hayes & Harlington', 'London Paddington', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 16.6, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, B1); any permitted; Valid after 09:29 Mon-Fri', 'b1'],
  ['GWML', 'Hayes & Harlington', 'London Paddington', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 23.6, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); any permitted', ''],
  ['GWML', 'Hayes & Harlington', 'London Paddington', 'Contactless PAYG Peak Return', 'PAYG', 10.6, 'Anytime', false, false, false, false, false, '2 x £5.30 PAYG peak single (RDM fares Dec 2026 PAP info fare); no Railcard discount', ''],
  ['GWML', 'Hayes & Harlington', 'London Paddington', 'Contactless PAYG Off-Peak Return', 'PAYG', 7.6, 'Off-Peak', false, false, false, false, false, '2 x £3.80 PAYG off-peak single (RDM fares Dec 2026 POP info fare); no Railcard discount', ''],
  ['GWML', 'Slough', 'London Paddington', 'Off-Peak Day Return (CDR)', 'Any Permitted', 15.0, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, O9); any permitted; Valid after 09:30 Mon-Fri', 'o9'],
  ['GWML', 'Slough', 'London Paddington', 'Anytime Day Return (SDR)', 'Any Permitted', 21.5, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 12.6],
  ['GWML', 'Slough', 'London Paddington', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 22.4, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, O9); any permitted; Valid after 09:30 Mon-Fri', 'o9'],
  ['GWML', 'Slough', 'London Paddington', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 31.2, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); any permitted', ''],
  ['GWML', 'Slough', 'London Paddington', 'Contactless PAYG Peak Return', 'PAYG', 21.6, 'Anytime', false, false, false, false, false, '2 x £10.80 PAYG peak single (RDM fares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['GWML', 'Slough', 'London Paddington', 'Contactless PAYG Off-Peak Return', 'PAYG', 15.0, 'Off-Peak', false, false, false, false, false, '2 x £7.50 PAYG off-peak single (RDM fares Dec 2026 POC info fare); no Railcard discount', ''],
  ['GWML', 'Maidenhead', 'London Paddington', 'Off-Peak Day Return (CDR)', 'Any Permitted', 18.0, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, O9); any permitted; Valid after 09:30 Mon-Fri', 'o9'],
  ['GWML', 'Maidenhead', 'London Paddington', 'Anytime Day Return (SDR)', 'Any Permitted', 29.6, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 16.4],
  ['GWML', 'Maidenhead', 'London Paddington', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 25.6, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, O9); any permitted; Valid after 09:30 Mon-Fri', 'o9'],
  ['GWML', 'Maidenhead', 'London Paddington', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 39.5, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); any permitted', ''],
  ['GWML', 'Maidenhead', 'London Paddington', 'Contactless PAYG Peak Return', 'PAYG', 29.6, 'Anytime', false, false, false, false, false, '2 x £14.80 PAYG peak single (RDM fares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['GWML', 'Maidenhead', 'London Paddington', 'Contactless PAYG Off-Peak Return', 'PAYG', 18.0, 'Off-Peak', false, false, false, false, false, '2 x £9.00 PAYG off-peak single (RDM fares Dec 2026 POC info fare); no Railcard discount', ''],
  ['GWML', 'Twyford', 'London Paddington', 'Off-Peak Day Return (CDR)', 'Not via Reading', 22.8, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, O9); not via Reading; Valid after 09:30 Mon-Fri', 'o9'],
  ['GWML', 'Twyford', 'London Paddington', 'Anytime Day Return (SDR)', 'Not via Reading', 36.2, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); not via Reading', '', 19.0],
  ['GWML', 'Twyford', 'London Paddington', 'Off-Peak Day Travelcard (Zones 1-6)', 'Not via Reading', 30.3, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, O9); not via Reading; Valid after 09:30 Mon-Fri', 'o9'],
  ['GWML', 'Twyford', 'London Paddington', 'Anytime Day Travelcard (Zones 1-6)', 'Not via Reading', 46.2, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); not via Reading', ''],
  ['GWML', 'Twyford', 'London Paddington', 'Off-Peak Day Return (CDR)', 'Via Reading', 29.4, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, P7); via Reading; Valid by trains due in London at/after 10:00 Mon-Fri', 'p7', 29.3],
  ['GWML', 'Twyford', 'London Paddington', 'Anytime Day Return (SDR)', 'Via Reading', 65.4, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); via Reading', '', 34.8],
  ['GWML', 'Twyford', 'London Paddington', 'Off-Peak Day Travelcard (Zones 1-6)', 'Via Reading', 37.2, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, O9); via Reading; Valid after 09:30 Mon-Fri', 'o9'],
  ['GWML', 'Twyford', 'London Paddington', 'Anytime Day Travelcard (Zones 1-6)', 'Via Reading', 73.1, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); via Reading', ''],
  ['GWML', 'Twyford', 'London Paddington', 'Contactless PAYG Peak Return', 'PAYG', 36.2, 'Anytime', false, false, false, false, false, '2 x £18.10 PAYG peak single (RDM fares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['GWML', 'Twyford', 'London Paddington', 'Contactless PAYG Off-Peak Return', 'PAYG', 22.8, 'Off-Peak', false, false, false, false, false, '2 x £11.40 PAYG off-peak single (RDM fares Dec 2026 POC info fare); no Railcard discount', ''],
  ['GWML', 'Reading', 'London Paddington', 'Off-Peak Day Return (CDR)', 'Any Permitted', 29.4, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, O9); any permitted; Valid after 09:30 Mon-Fri', 'o9', 29.3],
  ['GWML', 'Reading', 'London Paddington', 'Anytime Day Return (SDR)', 'Any Permitted', 63.8, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 35.1],
  ['GWML', 'Reading', 'London Paddington', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 37.2, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, O9); any permitted; Valid after 09:30 Mon-Fri', 'o9'],
  ['GWML', 'Reading', 'London Paddington', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 71.3, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); any permitted', ''],
  ['GWML', 'Reading', 'London Paddington', 'Contactless PAYG Peak Return', 'PAYG', 63.8, 'Anytime', false, false, false, false, false, '2 x £31.90 PAYG peak single (RDM fares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['GWML', 'Reading', 'London Paddington', 'Contactless PAYG Off-Peak Return', 'PAYG', 29.4, 'Off-Peak', false, false, false, false, false, '2 x £14.70 PAYG off-peak single (RDM fares Dec 2026 POC info fare); no Railcard discount', ''],
  ['GWML', 'Didcot Parkway', 'London Paddington', 'Off-Peak Day Return (CDR)', 'Any Permitted', 37.7, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, P7); any permitted; Valid by trains due in London at/after 10:00 Mon-Fri', 'p7', 37.6],
  ['GWML', 'Didcot Parkway', 'London Paddington', 'Anytime Day Return (SDR)', 'Any Permitted', 89.0, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 47.2],
  ['GWML', 'Didcot Parkway', 'London Paddington', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 47.0, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, P7); any permitted; Valid by trains due in London at/after 10:00 Mon-Fri', 'p7'],
  ['GWML', 'Didcot Parkway', 'London Paddington', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 96.2, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); any permitted', ''],
  ['GWML', 'Oxford', 'London Paddington', 'Off-Peak Day Return (CDR)', 'Any Permitted', 37.7, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, P7); any permitted; Valid by trains due in London at/after 10:00 Mon-Fri', 'p7', 37.6],
  ['GWML', 'Oxford', 'London Paddington', 'Anytime Day Return (SDR)', 'Any Permitted', 93.2, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 47.2],
  ['GWML', 'Oxford', 'London Paddington', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 47.0, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, P7); any permitted; Valid by trains due in London at/after 10:00 Mon-Fri', 'p7'],
  ['GWML', 'Oxford', 'London Paddington', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 105.7, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); any permitted', ''],
  // GEML (Great Eastern Main Line / Elizabeth line, London Liverpool Street - Colchester): RDM fares Dec 2026.
  ['GEML', 'Romford', 'London Liverpool Street', 'Anytime Day Return (SDR)', 'Any Permitted', 18.5, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 9.4],
  ['GEML', 'Romford', 'London Liverpool Street', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 16.6, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, B1); any permitted; Valid after 09:29 Mon-Fri', 'b1'],
  ['GEML', 'Romford', 'London Liverpool Street', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 23.6, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); any permitted', ''],
  ['GEML', 'Romford', 'London Liverpool Street', 'Contactless PAYG Peak Return', 'PAYG', 11.8, 'Anytime', false, false, false, false, false, '2 x £5.90 PAYG peak single (RDM fares Dec 2026 PAP info fare); no Railcard discount', ''],
  ['GEML', 'Romford', 'London Liverpool Street', 'Contactless PAYG Off-Peak Return', 'PAYG', 7.6, 'Off-Peak', false, false, false, false, false, '2 x £3.80 PAYG off-peak single (RDM fares Dec 2026 POP info fare); no Railcard discount', ''],
  ['GEML', 'Shenfield', 'London Liverpool Street', 'Off-Peak Day Return (CDR)', 'Any Permitted', 21.9, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, C4); any permitted; Valid by trains due in London at/after 10:00 Mon-Fri', 'c4'],
  ['GEML', 'Shenfield', 'London Liverpool Street', 'Anytime Day Return (SDR)', 'Any Permitted', 26.5, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 15.6],
  ['GEML', 'Shenfield', 'London Liverpool Street', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 26.8, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, C4); any permitted (London Zone 7-9 Travelcard); Valid by trains due in London at/after 10:00 Mon-Fri', 'c4'],
  ['GEML', 'Shenfield', 'London Liverpool Street', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 40.0, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); any permitted (London Zone 7-9 Travelcard)', ''],
  ['GEML', 'Shenfield', 'London Liverpool Street', 'Contactless PAYG Peak Return', 'PAYG', 24.2, 'Anytime', false, false, false, false, false, '2 x £12.10 PAYG peak single (RDM fares Dec 2026 PAP info fare); no Railcard discount', ''],
  ['GEML', 'Shenfield', 'London Liverpool Street', 'Contactless PAYG Off-Peak Return', 'PAYG', 18.2, 'Off-Peak', false, false, false, false, false, '2 x £9.10 PAYG off-peak single (RDM fares Dec 2026 POP info fare); no Railcard discount', ''],
  ['GEML', 'Ingatestone', 'London Liverpool Street', 'Off-Peak Day Return (DDR)', 'Any Permitted', 22.0, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (DDR, PX); any permitted; Not valid 04:30-09:30+dep london not valid 16:00-19:00', 'px', 11.0],
  ['GEML', 'Ingatestone', 'London Liverpool Street', 'Anytime Day Return (SDR)', 'Any Permitted', 30.6, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 15.3],
  ['GEML', 'Ingatestone', 'London Liverpool Street', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 30.1, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, C4); any permitted; Valid by trains due in London at/after 10:00 Mon-Fri', 'c4'],
  ['GEML', 'Ingatestone', 'London Liverpool Street', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 44.0, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); any permitted', ''],
  ['GEML', 'Ingatestone', 'London Liverpool Street', 'Contactless PAYG Peak Return', 'PAYG', 30.6, 'Anytime', false, false, false, false, false, '2 x £15.30 PAYG peak single (RDM fares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['GEML', 'Ingatestone', 'London Liverpool Street', 'Contactless PAYG Off-Peak Return', 'PAYG', 22.0, 'Off-Peak', false, false, false, false, false, '2 x £11.00 PAYG off-peak single (RDM fares Dec 2026 POC info fare); no Railcard discount', ''],
  ['GEML', 'Chelmsford', 'London Liverpool Street', 'Off-Peak Day Return (DDR)', 'Any Permitted', 25.8, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (DDR, PX); any permitted; Not valid 04:30-09:30+dep london not valid 16:00-19:00', 'px', 12.9],
  ['GEML', 'Chelmsford', 'London Liverpool Street', 'Anytime Day Return (SDR)', 'Any Permitted', 38.0, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 19.0],
  ['GEML', 'Chelmsford', 'London Liverpool Street', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 34.2, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, C4); any permitted; Valid by trains due in London at/after 10:00 Mon-Fri', 'c4'],
  ['GEML', 'Chelmsford', 'London Liverpool Street', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 51.9, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); any permitted', ''],
  ['GEML', 'Chelmsford', 'London Liverpool Street', 'Contactless PAYG Peak Return', 'PAYG', 38.0, 'Anytime', false, false, false, false, false, '2 x £19.00 PAYG peak single (RDM fares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['GEML', 'Chelmsford', 'London Liverpool Street', 'Contactless PAYG Off-Peak Return', 'PAYG', 25.8, 'Off-Peak', false, false, false, false, false, '2 x £12.90 PAYG off-peak single (RDM fares Dec 2026 POC info fare); no Railcard discount', ''],
  ['GEML', 'Witham', 'London Liverpool Street', 'Off-Peak Day Return (DDR)', 'Any Permitted', 35.0, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (DDR, PX); any permitted; Not valid 04:30-09:30+dep london not valid 16:00-19:00', 'px', 17.5],
  ['GEML', 'Witham', 'London Liverpool Street', 'Anytime Day Return (SDR)', 'Any Permitted', 49.6, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 24.8],
  ['GEML', 'Witham', 'London Liverpool Street', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 42.0, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, C4); any permitted; Valid by trains due in London at/after 10:00 Mon-Fri', 'c4'],
  ['GEML', 'Witham', 'London Liverpool Street', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 63.9, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); any permitted', ''],
  ['GEML', 'Witham', 'London Liverpool Street', 'Contactless PAYG Peak Return', 'PAYG', 49.6, 'Anytime', false, false, false, false, false, '2 x £24.80 PAYG peak single (RDM fares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['GEML', 'Witham', 'London Liverpool Street', 'Contactless PAYG Off-Peak Return', 'PAYG', 35.0, 'Off-Peak', false, false, false, false, false, '2 x £17.50 PAYG off-peak single (RDM fares Dec 2026 POC info fare); no Railcard discount', ''],
  ['GEML', 'Colchester', 'London Liverpool Street', 'Super Off-Peak Day Return (SOB)', 'Any Permitted', 37.5, 'Super Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (SOB, D6); any permitted', 'd6', 36.5],
  ['GEML', 'Colchester', 'London Liverpool Street', 'Off-Peak Day Return (CDR)', 'Any Permitted', 44.8, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, C4); any permitted; Valid by trains due in London at/after 10:00 Mon-Fri', 'c4'],
  ['GEML', 'Colchester', 'London Liverpool Street', 'Anytime Day Return (SDR)', 'Any Permitted', 70.3, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 39.3],
  ['GEML', 'Colchester', 'London Liverpool Street', 'Super Off-Peak Day Travelcard (STO)', 'Any Permitted', 43.9, 'Super Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (STO, D6); any permitted', 'd6'],
  ['GEML', 'Colchester', 'London Liverpool Street', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 54.4, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, B3); any permitted; Valid after 08:59 Mon-Fri', 'b3'],
  ['GEML', 'Colchester', 'London Liverpool Street', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 84.2, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); any permitted', ''],
  // SEML (Southeastern Main Line, London Charing Cross / London Bridge - Ashford International): RDM fares Dec 2026. Not Valid on HS1 (route 00130) and Plus High Speed (00131) fares are both kept; Tonbridge via Redhill (00614) is priced to London Bridge only.
  ['SEML', 'Orpington', 'London Charing Cross', 'Anytime Day Return (SDR)', 'Any Permitted', 18.5, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 9.4],
  ['SEML', 'Orpington', 'London Charing Cross', 'Contactless PAYG Peak Return', 'PAYG', 17.0, 'Anytime', false, false, false, false, false, '2 x £8.50 PAYG peak single (RDM fares Dec 2026 PAP info fare); no Railcard discount', ''],
  ['SEML', 'Orpington', 'London Charing Cross', 'Contactless PAYG Off-Peak Return', 'PAYG', 10.4, 'Off-Peak', false, false, false, false, false, '2 x £5.20 PAYG off-peak single (RDM fares Dec 2026 POP info fare); no Railcard discount', ''],
  ['SEML', 'Orpington', 'London Bridge', 'Anytime Day Return (SDR)', 'Any Permitted', 18.5, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 9.4],
  ['SEML', 'Orpington', 'London Bridge', 'Contactless PAYG Peak Return', 'PAYG', 17.0, 'Anytime', false, false, false, false, false, '2 x £8.50 PAYG peak single (RDM fares Dec 2026 PAP info fare); no Railcard discount', ''],
  ['SEML', 'Orpington', 'London Bridge', 'Contactless PAYG Off-Peak Return', 'PAYG', 10.4, 'Off-Peak', false, false, false, false, false, '2 x £5.20 PAYG off-peak single (RDM fares Dec 2026 POP info fare); no Railcard discount', ''],
  ['SEML', 'Sevenoaks', 'London Charing Cross', 'Off-Peak Day Return (DDR)', 'Any Permitted', 16.8, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (DDR, PX); any permitted; Not valid 04:30-09:30+dep london not valid 16:00-19:00', 'px', 8.4],
  ['SEML', 'Sevenoaks', 'London Charing Cross', 'Anytime Day Return (SDR)', 'Any Permitted', 30.6, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 15.3],
  ['SEML', 'Sevenoaks', 'London Charing Cross', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 22.4, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, BC); any permitted', 'bc'],
  ['SEML', 'Sevenoaks', 'London Charing Cross', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 39.2, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); any permitted', ''],
  ['SEML', 'Sevenoaks', 'London Charing Cross', 'Contactless PAYG Peak Return', 'PAYG', 30.6, 'Anytime', false, false, false, false, false, '2 x £15.30 PAYG peak single (RDM fares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['SEML', 'Sevenoaks', 'London Charing Cross', 'Contactless PAYG Off-Peak Return', 'PAYG', 16.8, 'Off-Peak', false, false, false, false, false, '2 x £8.40 PAYG off-peak single (RDM fares Dec 2026 POC info fare); no Railcard discount', ''],
  ['SEML', 'Sevenoaks', 'London Bridge', 'Off-Peak Day Return (DDR)', 'Any Permitted', 16.8, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (DDR, PX); any permitted; Not valid 04:30-09:30+dep london not valid 16:00-19:00', 'px', 8.4],
  ['SEML', 'Sevenoaks', 'London Bridge', 'Anytime Day Return (SDR)', 'Any Permitted', 30.6, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 15.3],
  ['SEML', 'Sevenoaks', 'London Bridge', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 22.4, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, BC); any permitted', 'bc'],
  ['SEML', 'Sevenoaks', 'London Bridge', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 39.2, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); any permitted', ''],
  ['SEML', 'Sevenoaks', 'London Bridge', 'Contactless PAYG Peak Return', 'PAYG', 30.6, 'Anytime', false, false, false, false, false, '2 x £15.30 PAYG peak single (RDM fares Dec 2026 PAC info fare); no Railcard discount', ''],
  ['SEML', 'Sevenoaks', 'London Bridge', 'Contactless PAYG Off-Peak Return', 'PAYG', 16.8, 'Off-Peak', false, false, false, false, false, '2 x £8.40 PAYG off-peak single (RDM fares Dec 2026 POC info fare); no Railcard discount', ''],
  ['SEML', 'Tonbridge', 'London Charing Cross', 'Super Off-Peak Day Return (SRR)', 'Not Valid on HS1', 19.2, 'Super Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (SRR, F4); not valid on HS1 (classic route via Sevenoaks / Tonbridge); Valid any train except departures before 10:00 Mon-Fri', 'f4', 19.1],
  ['SEML', 'Tonbridge', 'London Charing Cross', 'Off-Peak Day Return (CDR)', 'Not Valid on HS1', 22.9, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, BC); not valid on HS1 (classic route via Sevenoaks / Tonbridge)', 'bc'],
  ['SEML', 'Tonbridge', 'London Charing Cross', 'Anytime Day Return (SDR)', 'Not Valid on HS1', 40.7, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); not valid on HS1 (classic route via Sevenoaks / Tonbridge)', '', 21.3],
  ['SEML', 'Tonbridge', 'London Charing Cross', 'Off-Peak Day Travelcard (Zones 1-6)', 'Not Valid on HS1', 28.8, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, BC); not valid on HS1 (classic route via Sevenoaks / Tonbridge)', 'bc'],
  ['SEML', 'Tonbridge', 'London Charing Cross', 'Anytime Day Travelcard (Zones 1-6)', 'Not Valid on HS1', 49.9, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); not valid on HS1 (classic route via Sevenoaks / Tonbridge)', ''],
  ['SEML', 'Tonbridge', 'London Bridge', 'Super Off-Peak Day Return (SRR)', 'Not Valid on HS1', 19.2, 'Super Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (SRR, F4); not valid on HS1 (classic route via Sevenoaks / Tonbridge); Valid any train except departures before 10:00 Mon-Fri', 'f4', 19.1],
  ['SEML', 'Tonbridge', 'London Bridge', 'Off-Peak Day Return (CDR)', 'Not Valid on HS1', 22.9, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, BC); not valid on HS1 (classic route via Sevenoaks / Tonbridge)', 'bc'],
  ['SEML', 'Tonbridge', 'London Bridge', 'Anytime Day Return (SDR)', 'Not Valid on HS1', 40.7, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); not valid on HS1 (classic route via Sevenoaks / Tonbridge)', '', 21.3],
  ['SEML', 'Tonbridge', 'London Bridge', 'Off-Peak Day Travelcard (Zones 1-6)', 'Not Valid on HS1', 28.8, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, BC); not valid on HS1 (classic route via Sevenoaks / Tonbridge)', 'bc'],
  ['SEML', 'Tonbridge', 'London Bridge', 'Anytime Day Travelcard (Zones 1-6)', 'Not Valid on HS1', 49.9, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); not valid on HS1 (classic route via Sevenoaks / Tonbridge)', ''],
  ['SEML', 'Tonbridge', 'London Bridge', 'Off-Peak Day Return (CDR)', 'Via Redhill', 19.4, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, C0); via Redhill (Thameslink/Southern; not valid to Charing Cross); Valid on trains due in London at/after 09:45 Mon-Fri', 'c0'],
  ['SEML', 'Tonbridge', 'London Bridge', 'Anytime Day Return (SDR)', 'Via Redhill', 36.6, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); via Redhill (Thameslink/Southern; not valid to Charing Cross)', '', 18.8],
  ['SEML', 'Tonbridge', 'London Bridge', 'Off-Peak Day Travelcard (Zones 1-6)', 'Via Redhill', 24.7, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, C0); via Redhill (Thameslink/Southern; not valid to Charing Cross); Valid on trains due in London at/after 09:45 Mon-Fri', 'c0'],
  ['SEML', 'Tonbridge', 'London Bridge', 'Anytime Day Travelcard (Zones 1-6)', 'Via Redhill', 46.9, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); via Redhill (Thameslink/Southern; not valid to Charing Cross)', ''],
  ['SEML', 'Tunbridge Wells', 'London Charing Cross', 'Super Off-Peak Day Return (SRR)', 'Any Permitted', 19.4, 'Super Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (SRR, F4); any permitted; Valid any train except departures before 10:00 Mon-Fri', 'f4', 19.3],
  ['SEML', 'Tunbridge Wells', 'London Charing Cross', 'Off-Peak Day Return (CDR)', 'Any Permitted', 26.7, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, B4); any permitted; Valid after 08:44 Mon-Fri', 'b4', 24.8],
  ['SEML', 'Tunbridge Wells', 'London Charing Cross', 'Anytime Day Return (SDR)', 'Any Permitted', 49.4, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 24.9],
  ['SEML', 'Tunbridge Wells', 'London Charing Cross', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 32.7, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, B4); any permitted; Valid after 08:44 Mon-Fri', 'b4'],
  ['SEML', 'Tunbridge Wells', 'London Charing Cross', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 58.8, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); any permitted', ''],
  ['SEML', 'Tunbridge Wells', 'London Bridge', 'Super Off-Peak Day Return (SRR)', 'Any Permitted', 19.4, 'Super Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (SRR, F4); any permitted; Valid any train except departures before 10:00 Mon-Fri', 'f4', 19.3],
  ['SEML', 'Tunbridge Wells', 'London Bridge', 'Off-Peak Day Return (CDR)', 'Any Permitted', 26.7, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, B4); any permitted; Valid after 08:44 Mon-Fri', 'b4', 24.8],
  ['SEML', 'Tunbridge Wells', 'London Bridge', 'Anytime Day Return (SDR)', 'Any Permitted', 49.4, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); any permitted', '', 24.9],
  ['SEML', 'Tunbridge Wells', 'London Bridge', 'Off-Peak Day Travelcard (Zones 1-6)', 'Any Permitted', 32.7, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, B4); any permitted; Valid after 08:44 Mon-Fri', 'b4'],
  ['SEML', 'Tunbridge Wells', 'London Bridge', 'Anytime Day Travelcard (Zones 1-6)', 'Any Permitted', 58.8, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); any permitted', ''],
  ['SEML', 'Ashford International', 'London Charing Cross', 'Super Off-Peak Day Return (SRR)', 'Not Valid on HS1', 31.5, 'Super Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (SRR, F4); not valid on HS1 (classic route via Sevenoaks / Tonbridge); Valid any train except departures before 10:00 Mon-Fri', 'f4', 31.4],
  ['SEML', 'Ashford International', 'London Charing Cross', 'Off-Peak Day Return (CDR)', 'Not Valid on HS1', 39.7, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, B6); not valid on HS1 (classic route via Sevenoaks / Tonbridge); Valid after 08:14 Mon-Fri', 'b6', 39.6],
  ['SEML', 'Ashford International', 'London Charing Cross', 'Anytime Day Return (SDR)', 'Not Valid on HS1', 75.6, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); not valid on HS1 (classic route via Sevenoaks / Tonbridge)', '', 40.9],
  ['SEML', 'Ashford International', 'London Charing Cross', 'Off-Peak Day Travelcard (Zones 1-6)', 'Not Valid on HS1', 46.1, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, B6); not valid on HS1 (classic route via Sevenoaks / Tonbridge); Valid after 08:14 Mon-Fri', 'b6'],
  ['SEML', 'Ashford International', 'London Charing Cross', 'Anytime Day Travelcard (Zones 1-6)', 'Not Valid on HS1', 85.6, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); not valid on HS1 (classic route via Sevenoaks / Tonbridge)', ''],
  ['SEML', 'Ashford International', 'London Charing Cross', 'Super Off-Peak Day Return (SRR)', 'Plus High Speed', 42.5, 'Super Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (SRR, F4); Plus High Speed (valid on Southeastern HS1 services and classic routes); Valid any train except departures before 10:00 Mon-Fri', 'f4', 42.4],
  ['SEML', 'Ashford International', 'London Charing Cross', 'Off-Peak Day Return (CDR)', 'Plus High Speed', 47.8, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, C4); Plus High Speed (valid on Southeastern HS1 services and classic routes); Valid by trains due in London at/after 10:00 Mon-Fri', 'c4', 47.6],
  ['SEML', 'Ashford International', 'London Charing Cross', 'Anytime Day Return (SDR)', 'Plus High Speed', 90.5, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); Plus High Speed (valid on Southeastern HS1 services and classic routes)', '', 49.3],
  ['SEML', 'Ashford International', 'London Charing Cross', 'Off-Peak Day Travelcard (Zones 1-6)', 'Plus High Speed', 54.6, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, C4); Plus High Speed (valid on Southeastern HS1 services and classic routes); Valid by trains due in London at/after 10:00 Mon-Fri', 'c4'],
  ['SEML', 'Ashford International', 'London Charing Cross', 'Anytime Day Travelcard (Zones 1-6)', 'Plus High Speed', 101.4, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); Plus High Speed (valid on Southeastern HS1 services and classic routes)', ''],
  ['SEML', 'Ashford International', 'London Bridge', 'Super Off-Peak Day Return (SRR)', 'Not Valid on HS1', 31.5, 'Super Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (SRR, F4); not valid on HS1 (classic route via Sevenoaks / Tonbridge); Valid any train except departures before 10:00 Mon-Fri', 'f4', 31.4],
  ['SEML', 'Ashford International', 'London Bridge', 'Off-Peak Day Return (CDR)', 'Not Valid on HS1', 39.7, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, B6); not valid on HS1 (classic route via Sevenoaks / Tonbridge); Valid after 08:14 Mon-Fri', 'b6', 39.6],
  ['SEML', 'Ashford International', 'London Bridge', 'Anytime Day Return (SDR)', 'Not Valid on HS1', 75.6, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); not valid on HS1 (classic route via Sevenoaks / Tonbridge)', '', 40.9],
  ['SEML', 'Ashford International', 'London Bridge', 'Off-Peak Day Travelcard (Zones 1-6)', 'Not Valid on HS1', 46.1, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, B6); not valid on HS1 (classic route via Sevenoaks / Tonbridge); Valid after 08:14 Mon-Fri', 'b6'],
  ['SEML', 'Ashford International', 'London Bridge', 'Anytime Day Travelcard (Zones 1-6)', 'Not Valid on HS1', 85.6, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); not valid on HS1 (classic route via Sevenoaks / Tonbridge)', ''],
  ['SEML', 'Ashford International', 'London Bridge', 'Super Off-Peak Day Return (SRR)', 'Plus High Speed', 42.5, 'Super Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (SRR, F4); Plus High Speed (valid on Southeastern HS1 services and classic routes); Valid any train except departures before 10:00 Mon-Fri', 'f4', 42.4],
  ['SEML', 'Ashford International', 'London Bridge', 'Off-Peak Day Return (CDR)', 'Plus High Speed', 47.8, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, C4); Plus High Speed (valid on Southeastern HS1 services and classic routes); Valid by trains due in London at/after 10:00 Mon-Fri', 'c4', 47.6],
  ['SEML', 'Ashford International', 'London Bridge', 'Anytime Day Return (SDR)', 'Plus High Speed', 90.5, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); Plus High Speed (valid on Southeastern HS1 services and classic routes)', '', 49.3],
  ['SEML', 'Ashford International', 'London Bridge', 'Off-Peak Day Travelcard (Zones 1-6)', 'Plus High Speed', 54.6, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, C4); Plus High Speed (valid on Southeastern HS1 services and classic routes); Valid by trains due in London at/after 10:00 Mon-Fri', 'c4'],
  ['SEML', 'Ashford International', 'London Bridge', 'Anytime Day Travelcard (Zones 1-6)', 'Plus High Speed', 101.4, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); Plus High Speed (valid on Southeastern HS1 services and classic routes)', ''],
  // HS1 (High Speed 1, London St Pancras - Ebbsfleet / Ashford International): RDM fares Dec 2026. Plus High Speed (route 00131) and Not Valid on HS1 (00130) fares to St Pancras are both kept.
  ['HS1', 'Ebbsfleet International', 'London St Pancras', 'Off-Peak Day Return (CDR)', 'Plus High Speed', 23.2, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, C4); Plus High Speed (valid on Southeastern HS1 services and classic routes); Valid by trains due in London at/after 10:00 Mon-Fri', 'c4'],
  ['HS1', 'Ebbsfleet International', 'London St Pancras', 'Anytime Day Return (SDR)', 'Plus High Speed', 44.2, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); Plus High Speed (valid on Southeastern HS1 services and classic routes)', '', 22.2],
  ['HS1', 'Ebbsfleet International', 'London St Pancras', 'Off-Peak Day Travelcard (Zones 1-6)', 'Plus High Speed', 29.1, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, C4); Plus High Speed (valid on Southeastern HS1 services and classic routes); Valid by trains due in London at/after 10:00 Mon-Fri', 'c4'],
  ['HS1', 'Ebbsfleet International', 'London St Pancras', 'Anytime Day Travelcard (Zones 1-6)', 'Plus High Speed', 53.9, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); Plus High Speed (valid on Southeastern HS1 services and classic routes)', ''],
  ['HS1', 'Ashford International', 'London St Pancras', 'Super Off-Peak Day Return (SRR)', 'Not Valid on HS1', 31.5, 'Super Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (SRR, F4); not valid on HS1 (classic route via Sevenoaks / Tonbridge); Valid any train except departures before 10:00 Mon-Fri', 'f4', 31.4],
  ['HS1', 'Ashford International', 'London St Pancras', 'Off-Peak Day Return (CDR)', 'Not Valid on HS1', 39.7, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, B6); not valid on HS1 (classic route via Sevenoaks / Tonbridge); Valid after 08:14 Mon-Fri', 'b6', 39.6],
  ['HS1', 'Ashford International', 'London St Pancras', 'Anytime Day Return (SDR)', 'Not Valid on HS1', 75.6, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); not valid on HS1 (classic route via Sevenoaks / Tonbridge)', '', 40.9],
  ['HS1', 'Ashford International', 'London St Pancras', 'Off-Peak Day Travelcard (Zones 1-6)', 'Not Valid on HS1', 46.1, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, B6); not valid on HS1 (classic route via Sevenoaks / Tonbridge); Valid after 08:14 Mon-Fri', 'b6'],
  ['HS1', 'Ashford International', 'London St Pancras', 'Anytime Day Travelcard (Zones 1-6)', 'Not Valid on HS1', 85.6, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); not valid on HS1 (classic route via Sevenoaks / Tonbridge)', ''],
  ['HS1', 'Ashford International', 'London St Pancras', 'Super Off-Peak Day Return (SRR)', 'Plus High Speed', 42.5, 'Super Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (SRR, F4); Plus High Speed (valid on Southeastern HS1 services and classic routes); Valid any train except departures before 10:00 Mon-Fri', 'f4', 42.4],
  ['HS1', 'Ashford International', 'London St Pancras', 'Off-Peak Day Return (CDR)', 'Plus High Speed', 47.8, 'Off-Peak', false, true, true, true, true, 'RDM fares Dec 2026 (CDR, C4); Plus High Speed (valid on Southeastern HS1 services and classic routes); Valid by trains due in London at/after 10:00 Mon-Fri', 'c4', 47.6],
  ['HS1', 'Ashford International', 'London St Pancras', 'Anytime Day Return (SDR)', 'Plus High Speed', 90.5, 'Anytime', false, true, true, false, true, 'RDM fares Dec 2026 (SDR); Plus High Speed (valid on Southeastern HS1 services and classic routes)', '', 49.3],
  ['HS1', 'Ashford International', 'London St Pancras', 'Off-Peak Day Travelcard (Zones 1-6)', 'Plus High Speed', 54.6, 'Off-Peak', true, true, true, true, true, 'RDM fares Dec 2026 (ODT, C4); Plus High Speed (valid on Southeastern HS1 services and classic routes); Valid by trains due in London at/after 10:00 Mon-Fri', 'c4'],
  ['HS1', 'Ashford International', 'London St Pancras', 'Anytime Day Travelcard (Zones 1-6)', 'Plus High Speed', 101.4, 'Anytime', true, true, true, false, true, 'RDM fares Dec 2026 (ADT); Plus High Speed (valid on Southeastern HS1 services and classic routes)', ''],
  // GWML / GEML / SEML to London Zones 1-2 Tube/DLR (Zone U12, NLC 0790): RDM fares Dec 2026
  ['GWML', 'TfL Zone 2', 'Slough', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, CDR)', 'Any Permitted', 22.0, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction O9 (valid after 09:30 Mon-Fri); break of journey permitted both ways', 'o9'],
  ['GWML', 'TfL Zone 2', 'Slough', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 28.5, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 16.1],
  ['GWML', 'TfL Zone 2', 'Maidenhead', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, CDR)', 'Any Permitted', 25.0, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction O9 (valid after 09:30 Mon-Fri); break of journey permitted both ways', 'o9'],
  ['GWML', 'TfL Zone 2', 'Maidenhead', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 36.6, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 19.9],
  ['GWML', 'TfL Zone 2', 'Reading', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, CDR)', 'Any Permitted', 36.4, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction O9 (valid after 09:30 Mon-Fri); break of journey permitted both ways', 'o9', 32.8],
  ['GWML', 'TfL Zone 2', 'Reading', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 70.8, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 38.6],
  ['GEML', 'TfL Zone 2', 'Shenfield', 'Off-Peak Day Return (Zones 1-2 Tube/DLR, CDR)', 'Any Permitted', 22.9, 'Off-Peak', false, true, true, true, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); Restriction C4 (valid by trains due in London at/after 10:00 Mon-Fri); break of journey permitted both ways', 'c4'],
  ['GEML', 'TfL Zone 2', 'Shenfield', 'Anytime Day Return (Zones 1-2 Tube/DLR, SDR)', 'Any Permitted', 28.8, 'Anytime', false, true, true, false, true, '1 Tube/DLR trip each way in Zones 1-2 (NLC 0790); valid any train Mon-Fri; break of journey permitted both ways', '', 17.0],
];

// Verified explicit one-way single fares for classic National Rail flows (where single is NOT 50% of return)
// Keyed by 1-based FARES_DB id
export const VERIFIED_SINGLE_FARES = new Map([
  [1, 19.2], // MKC-EUS Super Off-Peak Day Single, Any Permitted (vs £19.70 LNR return)
  [3, 24.2], // MKC-EUS Off-Peak Day Single (vs £25.80 return)
  [4, 17.9], // MKC-EUS Avanti Super Off-Peak Day Single (vs £18.90 return)
  [32, 38.2], // PBO-KGX Off-Peak Day Single TL & GN (vs £38.30 return)
  [33, 28.1], // PBO-KGX Super Off-Peak Day Single Weekend TL & GN (vs £28.20 return)
  [45, 25.9], // MKC-EUS Anytime Day Single (vs £51.80 return)
  [86, 43.1], // PBO-KGX Anytime Day Single TL & GN (vs £78.10 return)
]);

export const FARES_DB = RAW_FARES.map((row, idx) => {
  const [
    route,
    origin,
    destination,
    ticketType,
    operator,
    baseAdultFare,
    travelWindow,
    includesTravelcard,
    bojOutward,
    bojReturn,
    networkRcEligible,
    y1625RcEligible,
    notes,
    validityCode,
    rowSingleFare = null,
  ] = row;
  const o = STATION_BY_NAME.get(origin);
  const d = STATION_BY_NAME.get(destination);
  if (!o || !d) throw new Error(`Unknown station in Fares_DB row ${idx + 2}: ${origin} -> ${destination}`);
  const id = idx + 1;
  const lowOrder = Math.min(o.order, d.order);
  const highOrder = Math.max(o.order, d.order);
  const isProjectOvalSingleLeg =
    operator === 'PAYG' ||
    ticketType.includes('2x SDS') ||
    (lowOrder === 1 && o.contactlessValid && d.contactlessValid && !includesTravelcard && operator !== 'Fast TOC Only');
  // Optional 15th column carries a verified single fare inline (used by MML/BML/TL rows), so new
  // rows never depend on positional VERIFIED_SINGLE_FARES ids.
  const explicitSingle = VERIFIED_SINGLE_FARES.has(id)
    ? VERIFIED_SINGLE_FARES.get(id)
    : rowSingleFare != null
      ? rowSingleFare
      : isProjectOvalSingleLeg
      ? Math.round(baseAdultFare * 50) / 100
      : null;

  const ticketFulfilment =
    operator === 'PAYG' ? 'payg' : lowOrder === 0 || includesTravelcard ? 'paper' : 'eticket';
  const eticketAllowed = ticketFulfilment === 'eticket';

  return {
    id,
    route,
    origin,
    destination,
    ticketType,
    operator,
    baseAdultFare,
    singleFare: explicitSingle,
    isSingleLegPriced: isProjectOvalSingleLeg,
    ticketFulfilment,
    eticketAllowed,
    travelWindow,
    includesTravelcard,
    bojOutward,
    bojReturn,
    networkRcEligible,
    y1625RcEligible,
    notes,
    validityCode,
    lowOrder,
    highOrder,
  };
});

// Period / Open Returns (1-month return validity) on sale, from the official fares file (Dec 2026). Other stations have none
// or are estimated as two singles.
// Stored separately from FARES_DB so same-day fare counts and positional IDs stay unchanged.
// Ticket codes: OPR = Super Off-Peak Return, SVR = Off-Peak Return, SOR = Anytime Return (return valid 1 calendar month).
const RAW_OPEN_RETURN_FARES = [
  ['WCML', 'Milton Keynes Central', 'London Euston', 'LNR Super Off-Peak Return (OPR · 1 Month)', 'OPR', 'LNR Only', 19.7, 'Super Off-Peak', true, true, true, true, 'Outward on date shown, return within 1 month; LNR Only; Restriction KM/MK', 'km'],
  ['WCML', 'Milton Keynes Central', 'London Euston', 'Avanti Super Off-Peak Return (OPR · 1 Month)', 'OPR', 'Fast TOC Only', 18.9, 'Super Off-Peak', true, true, true, true, 'Outward on date shown, return within 1 month; Avanti West Coast only; Restriction KM/MK', 'km'],
  ['WCML', 'Milton Keynes Central', 'London Euston', 'Off-Peak Open Return (SVR · 1 Month)', 'SVR', 'Any Permitted', 40.2, 'Off-Peak', true, true, true, true, 'Outward on date shown, return within 1 month; Restriction LW', 'lw'],
  ['ECML', 'Peterborough', "London King's Cross", 'Off-Peak Open Return (SVR · 1 Month)', 'SVR', 'TL & GN', 55.8, 'Off-Peak', true, true, true, true, 'Outward on date shown, return within 1 month; TL & GN only; Restriction 5J', '5j'],
  ['ECML', 'Peterborough', "London King's Cross", 'Anytime Open Return (SOR · 1 Month)', 'SOR', 'TL & GN', 78.1, 'Anytime', true, true, false, true, 'Outward valid 5 days, return within 1 month; TL & GN only', ''],
  ['MML', 'Bedford', 'London St Pancras', 'Off-Peak Open Return (SVR · 1 Month)', 'SVR', 'Any Permitted', 47.5, 'Off-Peak', true, true, true, true, 'Outward on date shown, return within 1 month; Restriction 5J', '5j'],
  ['BML', 'Brighton', 'London Victoria', 'Off-Peak Open Return (SVR · 1 Month)', 'SVR', 'Any Permitted', 46.4, 'Off-Peak', true, true, true, true, 'Outward on date shown, return within 1 month; Restriction B1', 'b1'],
  ['BML', 'Brighton', 'London Bridge', 'Off-Peak Open Return (SVR · 1 Month)', 'SVR', 'Thameslink Only', 43.4, 'Off-Peak', true, true, true, true, 'Outward on date shown, return within 1 month; Thameslink trains only; Restriction B1', 'b1'],
  ['WRL', 'Reading', 'London Waterloo', 'Off-Peak Open Return (SVR · 1 Month)', 'SVR', 'Via Staines', 36.3, 'Off-Peak', true, true, true, true, 'Outward on date shown, return within 1 month; via Staines (SWR); Restriction US', 'us'],
  ['WRL', 'Reading', 'London Waterloo', 'Off-Peak Open Return (SVR · 1 Month)', 'SVR', 'Any Permitted', 37.0, 'Off-Peak', true, true, true, true, 'Outward on date shown, return within 1 month; Any Permitted (incl. GWR / Elizabeth line); Restriction FP', 'fp'],
  ['GWML', 'Oxford', 'London Paddington', 'Off-Peak Open Return (SVR · 1 Month)', 'SVR', 'Any Permitted', 37.8, 'Off-Peak', true, true, true, true, 'Outward on date shown, return within 1 month; Any Permitted; Restriction FO', 'fo'],
  ['GEML', 'Colchester', 'London Liverpool Street', 'Off-Peak Open Return (SVR · 1 Month)', 'SVR', 'Any Permitted', 48.5, 'Off-Peak', true, true, true, true, 'Outward on date shown, return within 1 month; Any Permitted; Restriction 1A', '1a'],
  ['SEML', 'Ashford International', 'London Charing Cross', 'Off-Peak Open Return (SVR · 1 Month)', 'SVR', 'Not Valid on HS1', 40.6, 'Off-Peak', true, true, true, true, 'Outward on date shown, return within 1 month; Not Valid on HS1; Restriction 4A', '4a'],
  ['SEML', 'Ashford International', 'London Charing Cross', 'Anytime Open Return (SOR · 1 Month)', 'SOR', 'Not Valid on HS1', 81.8, 'Anytime', true, true, false, true, 'Outward valid 5 days, return within 1 month; Not Valid on HS1', ''],
  ['SEML', 'Ashford International', 'London Charing Cross', 'Off-Peak Open Return (SVR · 1 Month)', 'SVR', 'Plus High Speed', 48.6, 'Off-Peak', true, true, true, true, 'Outward on date shown, return within 1 month; Plus High Speed; Restriction 4A', '4a'],
  ['SEML', 'Ashford International', 'London Charing Cross', 'Anytime Open Return (SOR · 1 Month)', 'SOR', 'Plus High Speed', 98.6, 'Anytime', true, true, false, true, 'Outward valid 5 days, return within 1 month; Plus High Speed', ''],
  ['SEML', 'Ashford International', 'London Bridge', 'Off-Peak Open Return (SVR · 1 Month)', 'SVR', 'Not Valid on HS1', 40.6, 'Off-Peak', true, true, true, true, 'Outward on date shown, return within 1 month; Not Valid on HS1; Restriction 4A', '4a'],
  ['SEML', 'Ashford International', 'London Bridge', 'Anytime Open Return (SOR · 1 Month)', 'SOR', 'Not Valid on HS1', 81.8, 'Anytime', true, true, false, true, 'Outward valid 5 days, return within 1 month; Not Valid on HS1', ''],
  ['SEML', 'Ashford International', 'London Bridge', 'Off-Peak Open Return (SVR · 1 Month)', 'SVR', 'Plus High Speed', 48.6, 'Off-Peak', true, true, true, true, 'Outward on date shown, return within 1 month; Plus High Speed; Restriction 4A', '4a'],
  ['SEML', 'Ashford International', 'London Bridge', 'Anytime Open Return (SOR · 1 Month)', 'SOR', 'Plus High Speed', 98.6, 'Anytime', true, true, false, true, 'Outward valid 5 days, return within 1 month; Plus High Speed', ''],
  ['HS1', 'Ashford International', 'London St Pancras', 'Off-Peak Open Return (SVR · 1 Month)', 'SVR', 'Not Valid on HS1', 40.6, 'Off-Peak', true, true, true, true, 'Outward on date shown, return within 1 month; Not Valid on HS1; Restriction 4A', '4a'],
  ['HS1', 'Ashford International', 'London St Pancras', 'Anytime Open Return (SOR · 1 Month)', 'SOR', 'Not Valid on HS1', 81.8, 'Anytime', true, true, false, true, 'Outward valid 5 days, return within 1 month; Not Valid on HS1', ''],
  ['HS1', 'Ashford International', 'London St Pancras', 'Off-Peak Open Return (SVR · 1 Month)', 'SVR', 'Plus High Speed', 48.6, 'Off-Peak', true, true, true, true, 'Outward on date shown, return within 1 month; Plus High Speed; Restriction 4A', '4a'],
  ['HS1', 'Ashford International', 'London St Pancras', 'Anytime Open Return (SOR · 1 Month)', 'SOR', 'Plus High Speed', 98.6, 'Anytime', true, true, false, true, 'Outward valid 5 days, return within 1 month; Plus High Speed', ''],
];

export const OPEN_RETURN_FARES = RAW_OPEN_RETURN_FARES.map((row, idx) => {
  const [
    route,
    origin,
    destination,
    ticketType,
    ticketCode,
    operator,
    baseAdultFare,
    travelWindow,
    bojOutward,
    bojReturn,
    networkRcEligible,
    y1625RcEligible,
    notes,
    validityCode,
  ] = row;
  const o = STATION_BY_NAME.get(origin);
  const d = STATION_BY_NAME.get(destination);
  if (!o || !d) throw new Error(`Unknown station in OPEN_RETURN_FARES row ${idx + 1}: ${origin} -> ${destination}`);
  return {
    id: `OR-${idx + 1}`,
    route,
    origin,
    destination,
    ticketType,
    ticketCode,
    operator,
    baseAdultFare,
    singleFare: null,
    isSingleLegPriced: false,
    isOpenReturn: true,
    ticketFulfilment: 'eticket',
    eticketAllowed: true,
    travelWindow,
    includesTravelcard: false,
    bojOutward,
    bojReturn,
    networkRcEligible,
    y1625RcEligible,
    notes,
    validityCode,
    lowOrder: Math.min(o.order, d.order),
    highOrder: Math.max(o.order, d.order),
  };
});

export const FARES_META = {
  lastVerified: 'Dec 2026',
  tariffPeriod: '2026',
  fareCount: RAW_FARES.length,
  stationCount: STATIONS.length,
};

// Quick journey presets grounded in real spreadsheet scenarios
export const JOURNEY_PRESETS = [
  {
    id: 'z23-hemel-peak',
    label: 'TfL Zone 2/3 to Hemel (Peak)',
    sub: '2d · Network RC · Cross-London',
    input: {
      from: 'TfL Zone 2/3',
      to: 'Hemel Hempstead',
      railcard: 'Network Railcard',
      travelWindow: 'Weekday Peak',
      londonZones: 'None (Terminus only)',
      daysLabel: '2 days',
      journeyType: 'Return (Same Day)',
    },
  },
  {
    id: 'hemel-euston-super',
    label: 'Hemel to Euston (Super Off-Peak)',
    sub: '1d · MKC short-start wins',
    input: {
      from: 'Hemel Hempstead',
      to: 'London Euston',
      railcard: 'None',
      travelWindow: 'Weekday Super Off-Peak',
      londonZones: 'None (Terminus only)',
      daysLabel: '1 day',
      journeyType: 'Return (Same Day)',
    },
  },
  {
    id: 'wgc-kgx-weekend',
    label: "WGC to King's Cross (Weekend)",
    sub: '1d · 16–25 RC · Heavy Z1–6',
    input: {
      from: 'Welwyn Garden City',
      to: "London King's Cross",
      railcard: '16-25 Railcard',
      travelWindow: 'Weekend',
      londonZones: 'Heavy (3+ trips / Daily Cap)',
      daysLabel: '1 day',
      journeyType: 'Return (Same Day)',
    },
  },
  {
    id: 'hemel-commuter-5d',
    label: 'Hemel to Euston (5d Peak Cap)',
    sub: '5+d · Heavy Z1–6 · Weekly cap',
    input: {
      from: 'Hemel Hempstead',
      to: 'London Euston',
      railcard: 'Network Railcard',
      travelWindow: 'Weekday Peak',
      londonZones: 'Heavy (3+ trips / Daily Cap)',
      daysLabel: '5+ days',
      journeyType: 'Return (Same Day)',
    },
  },
  {
    id: 'sac-z2-network-rc',
    label: 'St Albans to Zones 1–2 (Network RC)',
    sub: '1d · £14.65 U12 (+£1.65 vs £13 floor)',
    input: {
      from: 'St Albans City',
      to: 'TfL Zone 2',
      railcard: 'Network Railcard',
      travelWindow: 'Weekday Super Off-Peak',
      londonZones: 'None (Terminus only)',
      daysLabel: '1 day',
      journeyType: 'Return (Same Day)',
    },
  },
  {
    id: 'stp-kgx-walk',
    label: "St Pancras to King's Cross",
    sub: '47 footsteps across Pancras Rd',
    input: {
      from: 'London St Pancras',
      to: "London King's Cross",
      railcard: 'Network Railcard',
      travelWindow: 'Weekday Peak',
      londonZones: 'None (Terminus only)',
      daysLabel: '1 day',
      journeyType: 'Return (Same Day)',
    },
  },
];

// MKC-EUS Benchmark tab data (verbatim from spreadsheet)
export const MKC_BASELINES = [
  {
    fareId: 5,
    flow: 'Hemel Hempstead - London Euston: Off-Peak Day Return',
    adult: 20.0,
    networkRc: 13.3,
    y1625Rc: 13.3,
    contactless: 20.0,
    oyster: null,
    oysterNote: 'Outside Oyster',
    notes: 'Core baseline benchmark; unrestricted break of journey on LNR trains',
  },
  {
    fareId: 6,
    flow: 'Hemel Hempstead - London Euston: Off-Peak Day Travelcard (Zones 1-6)',
    adult: 26.4,
    networkRc: 17.55,
    y1625Rc: 17.55,
    contactless: null,
    contactlessNote: 'Daily Cap applies',
    oyster: null,
    oysterNote: 'Outside Oyster',
    notes: 'Includes unlimited London Underground, DLR, and bus travel in Zones 1-6',
  },
  {
    fareId: 7,
    flow: 'Hemel Hempstead - London Euston: Contactless PAYG Off-Peak Return',
    adult: 20.0,
    networkRc: null,
    networkRcNote: 'No discount',
    y1625Rc: null,
    y1625RcNote: 'No discount',
    contactless: 20.0,
    oyster: null,
    oysterNote: 'Outside Oyster',
    notes: 'Contactless PAYG strictly charges full adult fare; railcards cannot be added',
  },
  {
    fareId: 8,
    flow: 'Watford Junction - London Euston: Off-Peak Day Return (Paper Ticket)',
    adult: 15.2,
    networkRc: 10.1,
    y1625Rc: 10.1,
    contactless: null,
    contactlessNote: 'Paper only',
    oyster: null,
    oysterNote: 'Paper only',
    notes: 'Paper ticket fare at the outer boundary of TfL Oyster/Contactless Zone 9',
  },
  {
    fareId: 9,
    flow: 'Watford Junction - London Euston: Oyster / Contactless PAYG Off-Peak',
    adult: 14.4,
    networkRc: null,
    networkRcNote: 'Not linkable',
    y1625Rc: 9.55,
    y1625RcPrefix: '~',
    contactless: 14.4,
    oyster: 14.4,
    notes: 'Saves £0.80 standard vs paper; 16-25 Railcard can be loaded onto Oyster at station',
  },
];

export const MKC_COMPARISONS = [
  {
    fareId: 1,
    baselineFareId: 5,
    ticket: 'LNR Super Off-Peak Return (OPR - MK / KM)',
    operator: 'LNR Only',
    days: 'Mon-Fri (weekends unrestricted)',
    southbound: 'Arrive Euston from 13:00 (barred 04:30-12:59)',
    northbound: 'Depart Euston after 10:30, not 16:00-19:00',
    boj: 'Permitted both legs (NRCoT 16.2: starting/finishing short allowed unless barred; neither OPR nor KM/MK bars it; NRCoT 16.1: unlimited breaks within validity)',
    bojStatus: 'allowed',
    savingNoRc: '+£0.30 (£19.70 vs £20.00)',
    savingNetwork: '+£0.20 (£13.10 vs £13.30)',
    saving1625: '+£0.20 (£13.10 vs £13.30; no min fare after 10am)',
    maxSaving: '+£0.30 (No Railcard)',
    sentiment: 'positive',
  },
  {
    fareId: 2,
    baselineFareId: 6,
    ticket: 'LNR Super Off-Peak Day Travelcard (SUP - MK)',
    operator: 'LNR Only',
    days: 'Mon-Fri (weekends unrestricted)',
    southbound: 'Arrive Euston from 13:00',
    northbound: 'Depart Euston after 10:30, not 16:00-19:00',
    boj: 'Permitted (both legs), plus Zones 1-6',
    bojStatus: 'allowed',
    savingNoRc: '+£0.90 (£25.50 vs £26.40)',
    savingNetwork: '+£0.60 (£16.95 vs £17.55)',
    saving1625: '+£0.60 (£16.95 vs £17.55)',
    maxSaving: '+£0.90 (No Railcard)',
    sentiment: 'positive',
  },
  {
    fareId: 3,
    baselineFareId: 5,
    ticket: 'LNR Off-Peak Day Return',
    operator: 'LNR Only',
    days: 'Mon-Fri (weekends unrestricted)',
    southbound: 'Arrive Euston after 10:00',
    northbound: 'Depart Euston after 09:15 (no evening peak bar)',
    boj: 'Permitted (both legs)',
    bojStatus: 'allowed',
    savingNoRc: '-£5.80 (£25.80 vs £20.00)',
    savingNetwork: '-£3.85 (£17.15 vs £13.30)',
    saving1625: '-£3.85 (£17.15 vs £13.30)',
    maxSaving: '-£3.85 (Either Railcard)',
    sentiment: 'negative',
  },
  {
    baselineFareId: 6,
    ticket: 'LNR Off-Peak Day Travelcard (ODT)',
    operator: 'LNR Only',
    days: 'Mon-Fri (weekends unrestricted)',
    southbound: 'Arrive Euston from 10:00',
    northbound: 'No evening restrictions',
    boj: 'Permitted (both legs), plus Zones 1-6',
    bojStatus: 'allowed',
    savingNoRc: 'Negative (dearer than £26.40)',
    savingNetwork: 'Negative (dearer than £17.55)',
    saving1625: 'Negative (dearer than £17.55)',
    maxSaving: 'Negative (Either Railcard)',
    sentiment: 'negative',
  },
  {
    fareId: 4,
    baselineFareId: 5,
    ticket: 'Avanti Super Off-Peak Return (OPR - KM / MK)',
    operator: 'Avanti West Coast Only',
    days: 'Mon-Fri (weekends unrestricted)',
    southbound: 'Arrive Euston from 13:00',
    northbound: 'Depart Euston after 10:30, not 16:00-19:00',
    boj: 'N/A at Hemel (Avanti does not stop at Hemel Hempstead)',
    bojStatus: 'unusable',
    savingNoRc: '£0 (unusable at Hemel despite £18.90 fare)',
    savingNetwork: '£0 (unusable at Hemel)',
    saving1625: '£0 (unusable at Hemel)',
    maxSaving: '£0 (Unusable)',
    sentiment: 'neutral',
  },
  {
    baselineFareId: 5,
    ticket: 'Any Permitted Off-Peak (e.g. 1L / 4R)',
    operator: 'Any Permitted (LNR & Avanti)',
    days: 'Mon-Fri (weekends unrestricted)',
    southbound: 'Barred arriving Euston 07:20-11:30',
    northbound: 'Barred departing Euston 04:30-09:25 and 15:01-18:44',
    boj: 'Permitted (both legs)',
    bojStatus: 'allowed',
    savingNoRc: 'Negative (dearer than £20.00)',
    savingNetwork: 'Negative (dearer than £13.30)',
    saving1625: 'Negative (dearer than £13.30)',
    maxSaving: 'Negative (Either Railcard)',
    sentiment: 'negative',
  },
  {
    ticket: 'Avanti / Intercity Off-Peak (e.g. 3A / VK via MK)',
    operator: 'Any Permitted (longer-distance flows)',
    days: 'Mon-Thu (Fridays & weekends unrestricted)',
    southbound: 'Barred arriving Euston before 10:00 / 10:05',
    northbound: 'Barred departing Euston before 09:00 / 09:05 (no evening bar)',
    boj: 'Outward: Barred; Return: Permitted',
    bojStatus: 'barred',
    savingNoRc: '£0 (outward barred)',
    savingNetwork: 'N/A (outside Network Railcard area; outward barred)',
    saving1625: '£0 (valid on fare, but outward barred)',
    maxSaving: '£0 (Not permitted)',
    sentiment: 'neutral',
  },
  {
    ticket: 'LNR Long-Distance Super Off-Peak (LK)',
    operator: 'LNR Only',
    days: 'Mon-Sat (Sundays & Bank Holidays unrestricted)',
    southbound: 'Barred arriving Euston before 13:00',
    northbound: 'Barred departing any station before 10:30, or Euston 16:00-19:00',
    boj: 'Outward: Barred on any day; Return: Permitted',
    bojStatus: 'barred',
    savingNoRc: '£0 (outward barred)',
    savingNetwork: 'N/A (outside Network Railcard area; outward barred)',
    saving1625: '£0 (valid on fare, but outward barred)',
    maxSaving: '£0 (Not permitted)',
    sentiment: 'neutral',
  },
  {
    fareId: 7,
    altFareId: 11,
    baselineFareId: 5,
    ticket: 'Contactless PAYG (Tap & Go)',
    operator: 'LNR (PAYG)',
    days: 'Daily (peak/off-peak windows apply)',
    southbound: 'Charged strictly between tap-in and tap-out stations',
    northbound: 'Charged strictly between tap-in and tap-out stations',
    boj: 'Not valid to MKC. Last stop: Bletchley.',
    bojStatus: 'boundary',
    savingNoRc: '£0 at Hemel (£20.00) / -£3.20 at Bletchley (£23.20 vs £20.00)',
    savingNetwork: 'N/A — Railcards cannot be applied to Contactless PAYG',
    saving1625: 'N/A — Railcards cannot be applied to Contactless PAYG',
    maxSaving: '£0 (Loses Railcard discount)',
    sentiment: 'neutral',
  },
  {
    fareId: 9,
    baselineFareId: 8,
    ticket: 'Oyster Card (PAYG)',
    operator: 'LNR / London Overground (PAYG)',
    days: 'Daily (peak/off-peak windows apply)',
    southbound: 'Charged strictly between tap-in and tap-out stations',
    northbound: 'Charged strictly between tap-in and tap-out stations',
    boj: 'Not valid to MKC or Hemel. Last stop: Watford Junction.',
    bojStatus: 'boundary',
    savingNoRc: 'N/A at Hemel. At Watford Jct: +£0.80 vs paper (£14.40 vs £15.20)',
    savingNetwork: 'N/A — Network Railcard cannot be loaded onto Oyster',
    saving1625: 'Applicable at Watford Jct — 1/3 off off-peak (~£9.55 return) once linked at a Tube station',
    maxSaving: '+£0.80 at Watford Jct vs paper',
    sentiment: 'positive',
  },
];

const FARES_BY_ID = new Map(FARES_DB.map((f) => [f.id, f]));

function fmtSignedGBP(delta) {
  const rounded = Math.round(delta * 100) / 100;
  if (rounded > 0) return `+£${rounded.toFixed(2)}`;
  if (rounded < 0) return `-£${Math.abs(rounded).toFixed(2)}`;
  return '£0.00';
}

function fmtPlainGBP(val) {
  return `£${Number(val).toFixed(2)}`;
}

export function buildMkcBaselines(calcEffectiveFare) {
  const ret = 'Return (Same Day)';
  return MKC_BASELINES.map((b) => {
    const fare = b.fareId ? FARES_BY_ID.get(b.fareId) : null;
    if (!fare) return { ...b };
    const adult = calcEffectiveFare(fare, { railcard: 'None', travelWindow: 'Weekday Off-Peak', journeyType: ret }).price;
    const netRc = fare.networkRcEligible
      ? calcEffectiveFare(fare, { railcard: 'Network Railcard', travelWindow: 'Weekend', journeyType: ret }).price
      : null;
    const y1625 = fare.y1625RcEligible
      ? calcEffectiveFare(fare, { railcard: '16-25 Railcard', travelWindow: 'Weekday Off-Peak', journeyType: ret }).price
      : null;
    return {
      ...b,
      adult,
      networkRc: netRc,
      y1625Rc: y1625,
      contactless: b.contactless != null ? adult : null,
      oyster: b.oyster != null ? adult : null,
    };
  });
}

export function buildMkcComparisons(calcEffectiveFare) {
  const ret = 'Return (Same Day)';
  const priceOf = (fare, railcard, travelWindow) =>
    calcEffectiveFare(fare, { railcard, travelWindow, journeyType: ret }).price;

  return MKC_COMPARISONS.map((c) => {
    const fare = c.fareId ? FARES_BY_ID.get(c.fareId) : null;
    const base = c.baselineFareId ? FARES_BY_ID.get(c.baselineFareId) : null;

    if (fare && base && c.bojStatus === 'allowed') {
      const win = fare.travelWindow === 'Super Off-Peak' ? 'Weekday Super Off-Peak' : 'Weekday Off-Peak';
      const adultFare = priceOf(fare, 'None', win);
      const adultBase = priceOf(base, 'None', 'Weekday Off-Peak');
      const diffAdult = Math.round((adultBase - adultFare) * 100) / 100;

      const netWkFare = priceOf(fare, 'Network Railcard', win);
      const netWkBase = priceOf(base, 'Network Railcard', 'Weekday Off-Peak');
      const diffNetWk = Math.round((netWkBase - netWkFare) * 100) / 100;

      const netWeFare = priceOf(fare, 'Network Railcard', 'Weekend');
      const netWeBase = priceOf(base, 'Network Railcard', 'Weekend');
      const diffNetWe = Math.round((netWeBase - netWeFare) * 100) / 100;

      const y1625Fare = priceOf(fare, '16-25 Railcard', win);
      const y1625Base = priceOf(base, '16-25 Railcard', 'Weekday Off-Peak');
      const diff1625 = Math.round((y1625Base - y1625Fare) * 100) / 100;

      const savingNoRc = `${fmtSignedGBP(diffAdult)} (${fmtPlainGBP(adultFare)} vs ${fmtPlainGBP(adultBase)})`;
      const savingNetwork =
        diffNetWe !== diffNetWk
          ? `${fmtSignedGBP(diffNetWe)} weekends (${fmtPlainGBP(netWeFare)}) / ${fmtSignedGBP(diffNetWk)} Mon-Fri (${fmtPlainGBP(netWkFare)} min fare)`
          : `${fmtSignedGBP(diffNetWk)} (${fmtPlainGBP(netWkFare)} vs ${fmtPlainGBP(netWkBase)})`;
      const saving1625 =
        fare.id === 1
          ? `${fmtSignedGBP(diff1625)} (${fmtPlainGBP(y1625Fare)} vs ${fmtPlainGBP(y1625Base)}; no min fare after 10am)`
          : `${fmtSignedGBP(diff1625)} (${fmtPlainGBP(y1625Fare)} vs ${fmtPlainGBP(y1625Base)})`;

      const bestRcDiff = Math.max(diffNetWe, diff1625);
      const maxSaving =
        diffAdult >= bestRcDiff
          ? `${fmtSignedGBP(diffAdult)} (No Railcard)`
          : `${fmtSignedGBP(bestRcDiff)} (Either Railcard)`;

      return {
        ...c,
        savingNoRc,
        savingNetwork,
        saving1625,
        maxSaving,
        sentiment: Math.max(diffAdult, bestRcDiff) > 0 ? 'positive' : 'negative',
      };
    }

    if (!fare && base && c.bojStatus === 'allowed') {
      const adultBase = priceOf(base, 'None', 'Weekday Off-Peak');
      const rcBase = priceOf(base, '16-25 Railcard', 'Weekday Off-Peak');
      return {
        ...c,
        savingNoRc: `Negative (dearer than ${fmtPlainGBP(adultBase)})`,
        savingNetwork: `Negative (dearer than ${fmtPlainGBP(rcBase)})`,
        saving1625: `Negative (dearer than ${fmtPlainGBP(rcBase)})`,
      };
    }

    if (fare && c.bojStatus === 'unusable') {
      const adultFare = priceOf(fare, 'None', 'Weekday Super Off-Peak');
      return {
        ...c,
        savingNoRc: `£0 (unusable at Hemel despite ${fmtPlainGBP(adultFare)} fare)`,
      };
    }

    if (fare && base && c.bojStatus === 'boundary') {
      if (c.altFareId) {
        const altFare = FARES_BY_ID.get(c.altFareId);
        const hmlPayg = priceOf(fare, 'None', 'Weekday Off-Peak');
        const hmlBase = priceOf(base, 'None', 'Weekday Off-Peak');
        const blyPayg = altFare ? priceOf(altFare, 'None', 'Weekday Off-Peak') : null;
        const blyDiff = blyPayg != null ? Math.round((hmlBase - blyPayg) * 100) / 100 : null;
        return {
          ...c,
          savingNoRc:
            blyPayg != null
              ? `£0 at Hemel (${fmtPlainGBP(hmlPayg)}) / ${fmtSignedGBP(blyDiff)} at Bletchley (${fmtPlainGBP(blyPayg)} vs ${fmtPlainGBP(hmlBase)})`
              : c.savingNoRc,
        };
      }
      const paygAdult = priceOf(fare, 'None', 'Weekday Off-Peak');
      const paperAdult = priceOf(base, 'None', 'Weekday Off-Peak');
      const diffAdult = Math.round((paperAdult - paygAdult) * 100) / 100;
      const oyster1625 = priceOf(fare, '16-25 Railcard', 'Weekday Off-Peak');
      return {
        ...c,
        savingNoRc: `N/A at Hemel. At Watford Jct: ${fmtSignedGBP(diffAdult)} vs paper (${fmtPlainGBP(paygAdult)} vs ${fmtPlainGBP(paperAdult)})`,
        saving1625: `Applicable at Watford Jct — 1/3 off off-peak (~${fmtPlainGBP(oyster1625)} return) once linked at a Tube station`,
        maxSaving: `${fmtSignedGBP(diffAdult)} at Watford Jct vs paper`,
      };
    }

    return { ...c };
  });
}

export const MKC_PRACTICAL_NOTES = [
  {
    title: 'Network Railcard Rules',
    body: 'Valid within London & South East after 10:00 Mon–Fri with £13.00 weekday minimum fare. Unrestricted all day on weekends/bank holidays with no minimum fare.',
  },
  {
    title: "Young Person's (16–25) Railcard",
    body: 'Buying an MKC LNR Super Off-Peak Return with 16–25 Railcard (£13.10) saves £6.90 compared to tapping Contactless at Hemel (£20.00).',
  },
  {
    title: 'Contactless vs Railcard Gap',
    body: 'Contactless PAYG cannot accept Railcard discounts. A paper or e-ticket with a 16–25 or Network Railcard beats Contactless on almost every off-peak single-day trip.',
  },
  {
    title: 'PAYG Boundary & Split-Ticketing Trap',
    body: 'You cannot remain on a train past Bletchley (Contactless) or Watford Junction (Oyster) combining PAYG with paper tickets. Passengers must alight, tap out, and re-enter, or face penalty fares.',
  },
  {
    title: 'Automatic Ticket Barriers & Gatelines',
    body: 'MKC–Euston tickets used to start or break journey short at intermediate stations like Hemel Hempstead may trigger gateline assistance codes and require manual check by station staff.',
  },
  {
    title: 'Break of Journey Summary',
    body: "NRCoT 16.2: Starting, finishing, or breaking a journey short (in either direction) is permitted unless explicitly barred by the ticket's terms/restriction code. NRCoT 16.1: Unlimited breaks of journey are permitted within validity. MKC LNR Super Off-Peak (OPR / KM / MK) and Off-Peak Return have NO bar; longer-distance Avanti/Intercity fares (e.g. 3A/VK/LK) explicitly bar outward break of journey.",
  },
];
