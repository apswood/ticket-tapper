/**
 * Representative stopping patterns for the "Next train & termini" planner.
 *
 * Used to (a) draw the calling-at / called-at line diagram when the live Darwin
 * feed is offline or the user plans for a chosen time, and (b) work out which
 * London origins actually serve each "Going to" destination.
 *
 * Each pattern lists its stops in running order with a minute offset from the
 * first stop. Patterns are direction-agnostic: a journey that runs against the
 * listed order is mirrored. Offsets are typical off-peak running times rounded
 * to the minute (December 2026 timetable shape), not a substitute for the live
 * board: when Darwin LDBWS is available its real calling points are used.
 */

/** Station names for every CRS used below (RDM stations are also in rdm-stations.js). */
export const PATTERN_STATION_NAMES = Object.freeze({
  AAP: 'Alexandra Palace', ABW: 'Abbey Wood', ACC: 'Acton Central', ACT: 'Ascot', AFS: 'Ashford (Surrey)',
  AHD: 'Ashtead', AHT: 'Aldershot', AHV: 'Ash Vale', AML: 'Acton Main Line', AON: 'Alton', APS: 'Apsley',
  ARL: 'Arlesey', ASN: 'Addlestone', BAL: 'Balham', BAY: 'Bayford', BCE: 'Bracknell',
  BDK: 'Baldock', BDM: 'Bedford', BDS: 'Bond Street', BFD: 'Brentford', BFN: 'Byfleet & New Haw',
  BFR: 'London Blackfriars', BIW: 'Biggleswade', BKA: 'Bookham', BKM: 'Berkhamsted', BKO: 'Brookwood',
  BLY: 'Bletchley', BNI: 'Barnes Bridge', BNM: 'Burnham', BNS: 'Barnes',
  BOP: 'Bowes Park', BPK: 'Brookmans Park', BRE: 'Brentwood', BRS: 'Berrylands', BSH: 'Bushey',
  BSK: 'Basingstoke', BSP: 'Brondesbury Park', BSY: 'Brondesbury', BTN: 'Brighton', BTY: 'Bentley (Hants)',
  BUG: 'Burgess Hill', BXW: 'Box Hill & Westhumble',
  CBG: 'Cambridge', CHK: 'Chiswick', CHM: 'Chelmsford', CHY: 'Chertsey', CIR: 'Caledonian Road & Barnsbury',
  CLA: 'Clandon', CLG: 'Claygate', CLJ: 'Clapham Junction', CLP: 'Clapham High Street', CMD: 'Camden Road',
  CNN: 'Canonbury', COR: 'Corby', CPK: 'Carpenders Park', CRW: 'Crawley', CSD: "Cobham & Stoke d'Abernon",
  CSN: 'Chessington North', CSS: 'Chessington South', CTH: 'Chadwell Heath', CTK: 'City Thameslink',
  CTN: 'Charlton', CUF: 'Cuffley', CUS: 'Custom House', CWH: 'Crews Hill', CWX: 'Canary Wharf',
  DAT: 'Datchet', DEP: 'Deptford', DKG: 'Dorking', DLJ: 'Dalston Junction',
  DLK: 'Dalston Kingsland', DMK: 'Denmark Hill', DYP: 'Drayton Park', EAD: 'Earlsfield', EAL: 'Ealing Broadway',
  EAR: 'Earley', ECR: 'East Croydon', EFF: 'Effingham Junction', EGH: 'Egham', ELC: 'Elephant & Castle',
  ENC: 'Enfield Chase', EPS: 'Epsom', ESH: 'Esher',
  EUS: 'London Euston', EWW: 'Ewell West', EXR: 'Essex Road', FEL: 'Feltham', FLE: 'Fleet', FLT: 'Flitwick',
  FLW: 'Fulwell', FNB: 'Farnborough (Main)', FNH: 'Farnham',
  FNY: 'Finchley Road & Frognal', FOG: 'Forest Gate', FPK: 'Finsbury Park', GDH: 'Gordon Hill', GDP: 'Gidea Park',
  GLD: 'Guildford', GMY: 'Goodmayes', GNW: 'Greenwich', GPK: 'Grange Park', GPO: 'Gospel Oak',
  GTW: 'Gatwick Airport', GUN: 'Gunnersbury', HAN: 'Hanwell', HAT: 'Hatfield', HAY: 'Hayes & Harlington',
  HAZ: 'Haydons Road', HDH: 'Hampstead Heath', HDL: 'Headstone Lane', HDN: 'Harlesden', HDW: 'Hadley Wood',
  HER: 'Hersham', HFN: 'Hertford North', HGG: 'Haggerston', HGY: 'Harringay', HHE: 'Haywards Heath',
  HHY: 'Highbury & Islington', HIT: 'Hitchin', HKC: 'Hackney Central', HKW: 'Hackney Wick', HLN: 'Harlington',
  HMC: 'Hampton Court', HML: 'Hemel Hempstead', HMN: 'Homerton', HMP: 'Hampton', HMW: 'Hampton Wick',
  HNH: 'Herne Hill', HOK: 'Hook', HOU: 'Hounslow', HOX: 'Hoxton', HPD: 'Harpenden',
  HRH: 'Horsham', HRN: 'Hornsey', HRO: 'Harold Wood', HRW: 'Harrow & Wealdstone', HSK: 'Hassocks',
  HSY: 'Horsley', HTE: 'Hatch End', HUN: 'Huntingdon', HXX: 'Heathrow Terminals 2 & 3', HYW: 'Hinchley Wood',
  IFD: 'Ilford', IMW: 'Imperial Wharf',
  ING: 'Ingatestone', ISL: 'Isleworth', IVR: 'Iver', KBN: 'Kilburn High Road', KBW: 'Knebworth', KET: 'Kettering',
  KGL: 'Kings Langley', KGX: "London King's Cross", KMP: 'Kempton Park', KNG: 'Kingston', KNL: 'Kensal Green',
  KNR: 'Kensal Rise', KNT: 'Kenton',
  KPA: 'Kensington (Olympia)', KTW: 'Kentish Town West', KWB: 'Kew Bridge', KWG: 'Kew Gardens', LBG: 'London Bridge',
  LBZ: 'Leighton Buzzard', LEA: 'Leagrave', LET: 'Letchworth Garden City', LHD: 'Leatherhead', LNY: 'Langley',
  LOF: 'Loughborough Junction', LRD: 'London Road (Guildford)',
  LST: 'London Liverpool Street', LTN: 'Luton Airport Parkway', LUT: 'Luton', MAI: 'Maidenhead', MAL: 'Malden Manor',
  MAO: 'Martins Heron',
  MKC: 'Milton Keynes Central', MNP: 'Manor Park', MOG: 'Moorgate', MOT: 'Motspur Park', MTL: 'Mortlake', MYL: 'Maryland',
  MZH: 'Maze Hill', NBA: 'New Barnet', NBT: 'Norbiton', NEM: 'New Malden', NMP: 'Northampton', NRB: 'Norbury', NSG: 'New Southgate',
  NSH: 'North Sheen', NWB: 'North Wembley', OKL: 'Oakleigh Park', OLD: 'Old Street', OXS: 'Oxshott', PAD: 'London Paddington',
  PAL: 'Palmers Green', PBO: 'Peterborough', PBR: 'Potters Bar', PLU: 'Plumstead', PMR: 'Peckham Rye',
  PRP: 'Preston Park', PUT: 'Putney', QPW: "Queen's Park", QRB: 'Queenstown Road (Battersea)',
  QRP: 'Queens Road Peckham', RAY: 'Raynes Park', RDG: 'Reading', RMD: 'Richmond', RMF: 'Romford',
  ROE: 'Rotherhithe', RYS: 'Royston', SAC: 'St Albans City', SAT: 'South Acton', SBP: 'Stonebridge Park',
  SDC: 'Shoreditch High Street', SDE: 'Shadwell', SDY: 'Sandy', SHP: 'Shepperton', SLO: 'Slough', SMG: 'St Margarets',
  SNF: 'Shenfield', SNG: 'Sunningdale', SNL: 'Stoneleigh', SNO: 'St Neots', SNS: 'Staines', SNY: 'Sunnymeads',
  SOH: 'South Hampstead', SOK: 'South Kenton',
  SPB: "Shepherd's Bush", SQE: 'Surrey Quays', SRA: 'Stratford', SRC: 'Streatham Common', SRS: 'Selhurst',
  STE: 'Streatham', STL: 'Southall', STP: 'London St Pancras International', STW: 'Strawberry Hill', SUR: 'Surbiton',
  SUU: 'Sunbury', SVG: 'Stevenage',
  SVK: 'Seven Kings', SYL: 'Syon Lane', TAP: 'Taplow', TBD: 'Three Bridges', TCR: 'Tottenham Court Road',
  TED: 'Teddington', THD: 'Thames Ditton', TOL: 'Tolworth', TOO: 'Tooting',
  TRI: 'Tring', TTH: 'Thornton Heath', TUH: 'Tulse Hill', TWI: 'Twickenham', TWY: 'Twyford',
  UPH: 'Upper Halliford', VIC: 'London Victoria',
  VIR: 'Virginia Water', VXH: 'Vauxhall', WAL: 'Walton-on-Thames', WAS: 'Watton-at-Stone', WAT: 'London Waterloo',
  WBP: 'West Brompton', WBY: 'West Byfleet', WCB: 'Westcombe Park', WCP: 'Worcester Park', WDT: 'West Drayton', WEA: 'West Ealing',
  WEL: 'Wellingborough', WFH: 'Watford High Street', WFJ: 'Watford Junction', WGC: 'Welwyn Garden City',
  WHD: 'West Hampstead', WIH: 'Winchmore Hill', WIJ: 'Willesden Junction', WIM: 'Wimbledon', WKM: 'Wokingham',
  WLW: 'Welwyn North', WMB: 'Wembley Central', WMG: 'Welham Green', WNF: 'Winchfield', WNR: 'Windsor & Eton Riverside',
  WNS: 'Winnersh',
  WNT: 'Wandsworth Town', WOK: 'Woking', WOL: 'Wolverton', WPE: 'Wapping', WPL: 'Worplesdon', WRY: 'Wraysbury',
  WSW: 'Wandsworth Common', WTI: 'Winnersh Triangle', WTN: 'Whitton', WWA: 'Woolwich Arsenal',
  WWC: 'Woolwich', WWD: 'Woolwich Dockyard', WWR: 'Wandsworth Road', WYB: 'Weybridge', ZCW: 'Canada Water',
  ZFD: 'Farringdon', ZLW: 'Whitechapel',
});

const p = (id, label, operator, operatorCode, line, headway, firstMin, stops) =>
  Object.freeze({ id, label, operator, operatorCode, line, headway, firstMin, stops: Object.freeze(stops) });

/**
 * stops: [crs, minutes from first stop]. headway/firstMin give the repeating
 * clock-face departure from the first stop (used only in timetable mode).
 */
export const LINE_PATTERNS = Object.freeze([
  // ---- WCML (Euston) ----
  p('lnr-nmp', 'LNR Euston – Northampton (semi-fast)', 'London Northwestern Railway', 'LM', 'WCML', 30, 13, [
    ['EUS', 0], ['WFJ', 16], ['HML', 24], ['BKM', 29], ['TRI', 34], ['LBZ', 41], ['BLY', 47], ['MKC', 52], ['WOL', 57], ['NMP', 70],
  ]),
  p('lnr-tri', 'LNR Euston – Tring (stopping)', 'London Northwestern Railway', 'LM', 'WCML', 30, 4, [
    ['EUS', 0], ['HRW', 13], ['BSH', 18], ['WFJ', 22], ['KGL', 27], ['APS', 30], ['HML', 34], ['BKM', 39], ['TRI', 44],
  ]),
  p('avanti-bhm', 'Avanti Euston – Birmingham', 'Avanti West Coast', 'VT', 'WCML', 30, 3, [
    ['EUS', 0], ['MKC', 32], ['NMP', 47],
  ]),
  p('lo-lioness', 'Overground Lioness line Euston – Watford Junction', 'London Overground', 'LO', 'Overground', 20, 2, [
    ['EUS', 0], ['SOH', 3], ['KBN', 5], ['QPW', 8], ['KNL', 10], ['WIJ', 13], ['HDN', 15], ['SBP', 18], ['WMB', 20],
    ['NWB', 22], ['SOK', 24], ['KNT', 26], ['HRW', 29], ['HDL', 32], ['HTE', 34], ['CPK', 37], ['BSH', 40], ['WFH', 43], ['WFJ', 47],
  ]),
  // West London Line: the direct Clapham Junction / West Brompton – Watford Junction link (Southern, not Overground).
  p('sn-wll', 'Southern East Croydon – Watford Junction (West London Line)', 'Southern', 'SN', 'WLL', 60, 7, [
    ['ECR', 0], ['SRS', 4], ['TTH', 7], ['NRB', 10], ['SRC', 13], ['BAL', 17], ['WSW', 20], ['CLJ', 24], ['IMW', 28],
    ['WBP', 30], ['KPA', 33], ['SPB', 36], ['WMB', 45], ['HRW', 50], ['WFJ', 57],
  ]),

  // ---- London Overground orbitals ----
  p('lo-mildmay-clj', 'Overground Mildmay line Clapham Junction – Stratford', 'London Overground', 'LO', 'Overground', 15, 5, [
    ['CLJ', 0], ['IMW', 4], ['WBP', 6], ['KPA', 9], ['SPB', 11], ['WIJ', 17], ['KNR', 20], ['BSP', 22], ['BSY', 24],
    ['WHD', 26], ['FNY', 28], ['HDH', 30], ['GPO', 33], ['KTW', 35], ['CMD', 37], ['CIR', 40], ['HHY', 42], ['CNN', 44],
    ['DLK', 46], ['HKC', 48], ['HMN', 50], ['HKW', 52], ['SRA', 56],
  ]),
  p('lo-mildmay-rmd', 'Overground Mildmay line Richmond – Stratford', 'London Overground', 'LO', 'Overground', 15, 12, [
    ['RMD', 0], ['KWG', 3], ['GUN', 6], ['SAT', 9], ['ACC', 11], ['WIJ', 16], ['KNR', 19], ['BSP', 21], ['BSY', 23],
    ['WHD', 25], ['FNY', 27], ['HDH', 29], ['GPO', 32], ['KTW', 34], ['CMD', 36], ['CIR', 39], ['HHY', 41], ['CNN', 43],
    ['DLK', 45], ['HKC', 47], ['HMN', 49], ['HKW', 51], ['SRA', 55],
  ]),
  p('lo-windrush', 'Overground Windrush line Highbury & Islington – Clapham Junction', 'London Overground', 'LO', 'Overground', 15, 9, [
    ['HHY', 0], ['CNN', 2], ['DLJ', 4], ['HGG', 6], ['HOX', 8], ['SDC', 10], ['ZLW', 12], ['SDE', 14], ['WPE', 16],
    ['ROE', 18], ['ZCW', 20], ['SQE', 22], ['QRP', 26], ['PMR', 28], ['DMK', 31], ['CLP', 34], ['WWR', 37], ['CLJ', 40],
  ]),

  // ---- ECML / Great Northern ----
  p('gn-kgx-wgc', 'Great Northern King\'s Cross – Welwyn Garden City (stopping)', 'Great Northern', 'GN', 'ECML', 30, 6, [
    ['KGX', 0], ['FPK', 6], ['HGY', 9], ['HRN', 11], ['AAP', 13], ['NSG', 16], ['OKL', 19], ['NBA', 21], ['HDW', 24],
    ['PBR', 28], ['BPK', 31], ['WMG', 34], ['HAT', 37], ['WGC', 42],
  ]),
  p('gn-mog-wgc', 'Great Northern Moorgate – Welwyn Garden City', 'Great Northern', 'GN', 'ECML', 20, 8, [
    ['MOG', 0], ['OLD', 2], ['EXR', 4], ['HHY', 6], ['DYP', 8], ['FPK', 11], ['HGY', 14], ['HRN', 16], ['AAP', 18],
    ['NSG', 21], ['OKL', 24], ['NBA', 26], ['HDW', 29], ['PBR', 33], ['BPK', 36], ['WMG', 39], ['HAT', 42], ['WGC', 46],
  ]),
  p('gn-mog-svg', 'Great Northern Moorgate – Stevenage (Hertford loop)', 'Great Northern', 'GN', 'ECML', 30, 12, [
    ['MOG', 0], ['OLD', 2], ['EXR', 4], ['HHY', 6], ['DYP', 8], ['FPK', 11], ['HGY', 14], ['HRN', 16], ['AAP', 18],
    ['BOP', 21], ['PAL', 23], ['WIH', 25], ['GPK', 27], ['ENC', 29], ['GDH', 31], ['CWH', 34], ['CUF', 38], ['BAY', 42],
    ['HFN', 46], ['WAS', 51], ['SVG', 58],
  ]),
  p('gn-kgx-cbg', 'Great Northern King\'s Cross – Cambridge (fast)', 'Great Northern', 'GN', 'ECML', 30, 22, [
    ['KGX', 0], ['FPK', 5], ['SVG', 22], ['HIT', 29], ['LET', 34], ['BDK', 38], ['RYS', 46], ['CBG', 63],
  ]),
  p('lner-pbo', 'LNER King\'s Cross – Peterborough', 'LNER', 'GR', 'ECML', 30, 0, [
    ['KGX', 0], ['SVG', 20], ['PBO', 46],
  ]),

  // ---- Thameslink (through the core) ----
  p('tl-bdm-btn', 'Thameslink Bedford – Brighton', 'Thameslink', 'TL', 'Thameslink', 30, 2, [
    ['BDM', 0], ['FLT', 9], ['HLN', 13], ['LEA', 18], ['LUT', 21], ['LTN', 24], ['HPD', 30], ['SAC', 36], ['STP', 56],
    ['ZFD', 60], ['CTK', 62], ['BFR', 64], ['LBG', 69], ['ECR', 84], ['GTW', 99], ['TBD', 104], ['HHE', 113],
    ['BUG', 118], ['HSK', 122], ['PRP', 128], ['BTN', 132],
  ]),
  p('tl-btn-cbg', 'Thameslink Brighton – Cambridge', 'Thameslink', 'TL', 'Thameslink', 30, 18, [
    ['BTN', 0], ['HHE', 17], ['TBD', 26], ['GTW', 31], ['ECR', 46], ['LBG', 60], ['BFR', 65], ['CTK', 67], ['ZFD', 69],
    ['STP', 73], ['FPK', 80], ['PBR', 89], ['HAT', 95], ['WGC', 99], ['WLW', 103], ['KBW', 107], ['SVG', 112],
    ['HIT', 119], ['LET', 124], ['BDK', 128], ['RYS', 137], ['CBG', 155],
  ]),
  p('tl-hrh-pbo', 'Thameslink Horsham – Peterborough', 'Thameslink', 'TL', 'Thameslink', 30, 4, [
    ['HRH', 0], ['CRW', 6], ['TBD', 9], ['GTW', 14], ['ECR', 29], ['LBG', 42], ['BFR', 47], ['CTK', 49], ['ZFD', 51],
    ['STP', 55], ['FPK', 62], ['SVG', 80], ['HIT', 87], ['ARL', 95], ['BIW', 98], ['SDY', 103], ['SNO', 109],
    ['HUN', 118], ['PBO', 133],
  ]),
  p('tl-wim', 'Thameslink St Albans – Wimbledon loop', 'Thameslink', 'TL', 'Thameslink', 30, 14, [
    ['SAC', 0], ['STP', 21], ['ZFD', 24], ['CTK', 26], ['BFR', 28], ['ELC', 31], ['LOF', 34], ['HNH', 37], ['TUH', 40],
    ['STE', 43], ['TOO', 46], ['HAZ', 48], ['WIM', 51],
  ]),
  p('emr-cor', 'EMR Connect St Pancras – Corby', 'East Midlands Railway', 'EM', 'MML', 30, 15, [
    ['STP', 0], ['LTN', 22], ['LUT', 25], ['BDM', 38], ['WEL', 50], ['KET', 58], ['COR', 66],
  ]),

  // ---- Brighton Main Line (Victoria) ----
  p('sn-vic-btn', 'Southern Victoria – Brighton', 'Southern', 'SN', 'BML', 30, 0, [
    ['VIC', 0], ['CLJ', 7], ['ECR', 16], ['GTW', 31], ['TBD', 37], ['HHE', 46], ['BUG', 51], ['HSK', 55], ['PRP', 61], ['BTN', 64],
  ]),
  p('gx-vic-gtw', 'Gatwick Express Victoria – Gatwick Airport', 'Gatwick Express', 'GX', 'BML', 30, 15, [
    ['VIC', 0], ['GTW', 30],
  ]),

  // ---- South Western (Waterloo) ----
  p('swr-bsk', 'SWR Waterloo – Basingstoke (semi-fast)', 'South Western Railway', 'SW', 'SWML', 30, 5, [
    ['WAT', 0], ['CLJ', 7], ['SUR', 16], ['WAL', 21], ['WYB', 25], ['WBY', 29], ['WOK', 33], ['BKO', 39], ['FNB', 46],
    ['FLE', 51], ['WNF', 55], ['HOK', 59], ['BSK', 66],
  ]),
  p('swr-gld', 'SWR Waterloo – Guildford / Portsmouth', 'South Western Railway', 'SW', 'PDL', 30, 0, [
    ['WAT', 0], ['CLJ', 7], ['SUR', 15], ['WOK', 26], ['WPL', 31], ['GLD', 37],
  ]),
  p('swr-wok-stopping', 'SWR Waterloo – Woking (stopping via Wimbledon)', 'South Western Railway', 'SW', 'SWML', 30, 12, [
    ['WAT', 0], ['VXH', 3], ['QRB', 6], ['CLJ', 8], ['EAD', 11], ['WIM', 15], ['RAY', 19], ['NEM', 21], ['BRS', 23],
    ['SUR', 25], ['ESH', 29], ['HER', 31], ['WAL', 34], ['WYB', 38], ['BFN', 41], ['WBY', 44], ['WOK', 48],
  ]),
  p('swr-rdg', 'SWR Waterloo – Reading via Staines', 'South Western Railway', 'SW', 'WRL', 30, 20, [
    ['WAT', 0], ['VXH', 3], ['CLJ', 8], ['WNT', 12], ['PUT', 14], ['BNS', 17], ['MTL', 19], ['NSH', 21], ['RMD', 24],
    ['SMG', 26], ['TWI', 28], ['WTN', 31], ['FEL', 35], ['AFS', 39], ['SNS', 43], ['EGH', 47], ['VIR', 51], ['SNG', 56],
    ['ACT', 60], ['MAO', 62], ['BCE', 65], ['WKM', 72], ['WTI', 75], ['WNS', 77], ['EAR', 79], ['RDG', 85],
  ]),
  p('swr-wnr', 'SWR Waterloo – Windsor & Eton Riverside', 'South Western Railway', 'SW', 'WNR', 30, 28, [
    ['WAT', 0], ['VXH', 4], ['CLJ', 10], ['PUT', 15], ['RMD', 21], ['TWI', 26], ['WTN', 29],
    ['FEL', 33], ['AFS', 38], ['SNS', 41], ['WRY', 47], ['SNY', 49], ['DAT', 52], ['WNR', 56],
  ]),
  p('swr-hou', 'SWR Waterloo – Hounslow Loop', 'South Western Railway', 'SW', 'SWR', 30, 7, [
    ['WAT', 0], ['VXH', 7], ['CLJ', 12], ['WNT', 16], ['PUT', 19], ['BNS', 22], ['BNI', 25], ['CHK', 27],
    ['KWB', 30], ['BFD', 32], ['SYL', 35], ['ISL', 37], ['HOU', 40], ['WTN', 51], ['TWI', 56], ['RMD', 61],
  ]),
  p('swr-kng', 'SWR Waterloo – Kingston Loop', 'South Western Railway', 'SW', 'SWR', 30, 12, [
    ['WAT', 0], ['VXH', 4], ['CLJ', 9], ['EAD', 12], ['WIM', 16], ['RAY', 19], ['NEM', 22], ['NBT', 25],
    ['KNG', 29], ['HMW', 33], ['TED', 38], ['STW', 44], ['TWI', 48], ['RMD', 54],
  ]),
  p('swr-shp', 'SWR Waterloo – Shepperton', 'South Western Railway', 'SW', 'SWR', 30, 17, [
    ['WAT', 0], ['VXH', 4], ['CLJ', 9], ['WIM', 16], ['RAY', 19], ['NEM', 22], ['NBT', 25], ['KNG', 28],
    ['HMW', 30], ['TED', 33], ['FLW', 37], ['HMP', 41], ['KMP', 44], ['SUU', 46], ['UPH', 48], ['SHP', 53],
  ]),
  p('swr-hmc', 'SWR Waterloo – Hampton Court', 'South Western Railway', 'SW', 'SWR', 30, 6, [
    ['WAT', 0], ['VXH', 4], ['CLJ', 9], ['EAD', 12], ['WIM', 16], ['RAY', 19], ['NEM', 22], ['BRS', 25],
    ['SUR', 30], ['THD', 34], ['HMC', 37],
  ]),
  p('swr-css', 'SWR Waterloo – Chessington South', 'South Western Railway', 'SW', 'SWR', 30, 14, [
    ['WAT', 0], ['VXH', 4], ['CLJ', 9], ['EAD', 12], ['WIM', 16], ['RAY', 20], ['MOT', 23], ['MAL', 26],
    ['TOL', 29], ['CSN', 32], ['CSS', 36],
  ]),
  p('swr-dkg', 'SWR Waterloo – Dorking via Epsom', 'South Western Railway', 'SW', 'SWR', 30, 20, [
    ['WAT', 0], ['VXH', 4], ['CLJ', 9], ['EAD', 12], ['WIM', 16], ['RAY', 20], ['MOT', 23], ['WCP', 25],
    ['SNL', 28], ['EWW', 31], ['EPS', 36], ['AHD', 40], ['LHD', 43], ['BXW', 48], ['DKG', 53],
  ]),
  p('swr-cob', 'SWR Waterloo – Guildford via Cobham', 'South Western Railway', 'SW', 'SWR', 30, 22, [
    ['WAT', 0], ['VXH', 4], ['CLJ', 9], ['EAD', 12], ['WIM', 17], ['SUR', 26], ['HYW', 31], ['CLG', 33],
    ['OXS', 37], ['CSD', 40], ['EFF', 45], ['HSY', 47], ['CLA', 52], ['LRD', 57], ['GLD', 63],
  ]),
  p('swr-chy', 'SWR Waterloo – Weybridge & Woking via Chertsey', 'South Western Railway', 'SW', 'SWR', 30, 22, [
    ['WAT', 0], ['VXH', 5], ['CLJ', 11], ['PUT', 17], ['BNS', 20], ['CHK', 26], ['BFD', 30], ['HOU', 37],
    ['FEL', 44], ['AFS', 49], ['SNS', 52], ['EGH', 57], ['VIR', 61], ['CHY', 73], ['ASN', 76], ['WYB', 80], ['WBY', 84], ['WOK', 90],
  ]),
  p('swr-aon', 'SWR Waterloo – Alton via Aldershot', 'South Western Railway', 'SW', 'SWML', 30, 23, [
    ['WAT', 0], ['CLJ', 7], ['SUR', 18], ['WBY', 29], ['WOK', 37], ['BKO', 43], ['AHV', 51], ['AHT', 57],
    ['FNH', 63], ['BTY', 69], ['AON', 76],
  ]),

  // ---- Elizabeth line / GWML / GEML ----
  p('xr-abw-rdg', 'Elizabeth line Abbey Wood – Reading', 'Elizabeth line', 'XR', 'Elizabeth', 30, 3, [
    ['ABW', 0], ['WWC', 3], ['CUS', 7], ['CWX', 11], ['ZLW', 15], ['LST', 17], ['ZFD', 19], ['TCR', 21], ['BDS', 23],
    ['PAD', 26], ['AML', 31], ['EAL', 34], ['WEA', 36], ['HAN', 38], ['STL', 41], ['HAY', 44], ['WDT', 48], ['IVR', 51],
    ['LNY', 54], ['SLO', 57], ['BNM', 61], ['TAP', 64], ['MAI', 67], ['TWY', 73], ['RDG', 80],
  ]),
  p('xr-snf-hxx', 'Elizabeth line Shenfield – Heathrow', 'Elizabeth line', 'XR', 'Elizabeth', 15, 5, [
    ['SNF', 0], ['BRE', 4], ['HRO', 7], ['GDP', 10], ['RMF', 13], ['CTH', 16], ['GMY', 18], ['SVK', 20], ['IFD', 22],
    ['MNP', 25], ['FOG', 27], ['MYL', 29], ['SRA', 32], ['ZLW', 38], ['LST', 40], ['ZFD', 42], ['TCR', 44], ['BDS', 46],
    ['PAD', 49], ['AML', 54], ['EAL', 57], ['WEA', 59], ['HAN', 61], ['STL', 64], ['HAY', 67], ['HXX', 74],
  ]),
  p('gw-rdg-semi', 'GWR Paddington – Reading (semi-fast)', 'Great Western Railway', 'GW', 'GWML', 30, 18, [
    ['PAD', 0], ['EAL', 9], ['SLO', 18], ['MAI', 24], ['TWY', 30], ['RDG', 37],
  ]),
  p('gw-rdg-fast', 'GWR Paddington – Reading (fast)', 'Great Western Railway', 'GW', 'GWML', 15, 0, [
    ['PAD', 0], ['RDG', 26],
  ]),
  p('hx-pad-hxx', 'Heathrow Express', 'Heathrow Express', 'HX', 'GWML', 15, 10, [
    ['PAD', 0], ['HXX', 15],
  ]),
  p('ga-lst-chm', 'Greater Anglia Liverpool Street – Chelmsford', 'Greater Anglia', 'LE', 'GEML', 20, 2, [
    ['LST', 0], ['SRA', 7], ['SNF', 20], ['ING', 25], ['CHM', 33],
  ]),
  p('se-lbg-abw', 'Southeastern London Bridge – Abbey Wood (Greenwich line)', 'Southeastern', 'SE', 'Southeastern', 30, 7, [
    ['LBG', 0], ['DEP', 4], ['GNW', 6], ['MZH', 8], ['WCB', 10], ['CTN', 12], ['WWD', 14], ['WWA', 16], ['PLU', 19], ['ABW', 22],
  ]),
]);

export function stationNameFor(crs, fallback) {
  return PATTERN_STATION_NAMES[String(crs || '').toUpperCase()] || fallback || crs;
}

/**
 * Every pattern that calls at both stations, oriented so the origin comes first
 * in running order. Sorted quickest first.
 */
export function findPatternsBetween(originCrs, destCrs) {
  const o = String(originCrs || '').toUpperCase();
  const d = String(destCrs || '').toUpperCase();
  const out = [];
  for (const pat of LINE_PATTERNS) {
    const oi = pat.stops.findIndex(([c]) => c === o);
    const di = pat.stops.findIndex(([c]) => c === d);
    if (oi < 0 || di < 0 || oi === di) continue;
    const reversed = oi > di;
    const total = pat.stops[pat.stops.length - 1][1];
    const stops = reversed
      ? [...pat.stops].reverse().map(([c, m]) => [c, total - m])
      : pat.stops.map(([c, m]) => [c, m]);
    const oIdx = stops.findIndex(([c]) => c === o);
    const dIdx = stops.findIndex(([c]) => c === d);
    out.push({
      pattern: pat,
      reversed,
      stops,
      originIndex: oIdx,
      destIndex: dIdx,
      journeyMins: stops[dIdx][1] - stops[oIdx][1],
    });
  }
  return out.sort((a, b) => a.journeyMins - b.journeyMins);
}

/** Origins that have a direct pattern to the destination. */
export function directOriginsFor(destCrs) {
  const d = String(destCrs || '').toUpperCase();
  const set = new Set();
  for (const pat of LINE_PATTERNS) {
    if (!pat.stops.some(([c]) => c === d)) continue;
    for (const [c] of pat.stops) if (c !== d) set.add(c);
  }
  return set;
}

/**
 * Turn an oriented pattern into previous / subsequent calling points with clock
 * times for a train leaving the origin at depMin (minutes after midnight).
 * If journeyMins is given, running times are scaled so the origin -> destination
 * leg matches it (keeps the diagram consistent with the board's arrival time).
 */
export function callingPointsFromPattern(oriented, depMin, journeyMins = null) {
  const { stops, originIndex, destIndex } = oriented;
  const base = stops[originIndex][1];
  const legMins = stops[destIndex][1] - base;
  const scale = journeyMins && legMins > 0 ? journeyMins / legMins : 1;
  const toClock = (m) => {
    const total = depMin + Math.round((m - base) * scale);
    const t = ((total % 1440) + 1440) % 1440;
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  };
  const mk = ([crs, m]) => ({
    crs,
    name: stationNameFor(crs),
    st: toClock(m),
    et: 'On time',
    at: null,
    isCancelled: false,
  });
  return {
    previousCallingPoints: stops.slice(0, originIndex).map(mk),
    callingPoints: stops.slice(originIndex + 1).map(mk),
  };
}

function hhmmToMin(hhmm) {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Build the whole route for one service as a single ordered list:
 * called-at stops, the origin, then calling-at stops (to the train's final stop).
 * Times are unwrapped across midnight so they increase monotonically.
 */
export function buildServiceRoute(svc) {
  const prev = Array.isArray(svc.previousCallingPoints) ? svc.previousCallingPoints : [];
  const next = Array.isArray(svc.callingPoints) ? svc.callingPoints : [];
  const originStop = {
    crs: svc.originCrs,
    name: svc.originName || stationNameFor(svc.originCrs),
    st: svc.std || null,
    et: svc.etd || 'On time',
    at: svc.atd || null,
    isCancelled: Boolean(svc.isCancelled),
    role: 'origin',
  };
  const stops = [
    ...prev.map((s) => ({ ...s, role: 'previous' })),
    originStop,
    ...next.map((s) => ({ ...s, role: String(s.crs || '').toUpperCase() === String(svc.destinationCrs || '').toUpperCase() ? 'destination' : 'next' })),
  ];

  let last = null;
  let dayOffset = 0;
  for (const s of stops) {
    const actual = /^\d{2}:\d{2}$/.test(s.at || '') ? s.at : null;
    const expected = /^\d{2}:\d{2}$/.test(s.et || '') ? s.et : null;
    const best = actual || expected || s.st;
    let m = hhmmToMin(best);
    if (m !== null) {
      m += dayOffset;
      if (last !== null && m < last - 720) {
        dayOffset += 1440;
        m += 1440;
      }
      last = m;
    }
    s.timeMin = m;
    s.displayTime = best || s.st || '';
    s.hasActual = Boolean(actual) || /^on time$/i.test(s.at || '');
  }
  return stops;
}

/**
 * Where is the train now? Returns
 *   { state: 'not-started'|'at'|'between'|'finished'|'unknown', index, fraction, label }
 * index is the stop the train is at, or has just left when 'between'.
 * Live actual times ("at") win; otherwise it is estimated from the clock.
 */
export function locateTrain(stops, nowMin) {
  if (!stops.length) return { state: 'unknown', index: -1, fraction: 0, label: '' };
  // Live: last stop with an actual time is definitely passed.
  let lastActual = -1;
  stops.forEach((s, i) => { if (s.hasActual) lastActual = i; });

  const times = stops.map((s) => s.timeMin);
  if (nowMin === null || nowMin === undefined || times.every((t) => t === null)) {
    return lastActual >= 0
      ? { state: 'between', index: lastActual, fraction: 0.5, label: `Left ${stops[lastActual].name}` }
      : { state: 'unknown', index: -1, fraction: 0, label: '' };
  }

  // Unwrap "now" into the same day frame as the route (handles late-evening services).
  let now = nowMin;
  const first = times.find((t) => t !== null);
  if (first !== null && now < first - 720) now += 1440;

  let idx = -1;
  for (let i = 0; i < stops.length; i++) {
    if (times[i] !== null && times[i] <= now) idx = i;
  }
  if (lastActual > idx) idx = lastActual;

  if (idx < 0) {
    return { state: 'not-started', index: 0, fraction: 0, label: `Not yet at ${stops[0].name}` };
  }
  if (idx >= stops.length - 1) {
    return { state: 'finished', index: stops.length - 1, fraction: 0, label: `Arrived ${stops[stops.length - 1].name}` };
  }
  const tA = times[idx];
  const nextIdx = stops.findIndex((s, i) => i > idx && times[i] !== null);
  const tB = nextIdx >= 0 ? times[nextIdx] : null;
  if (tA !== null && now === tA) {
    return { state: 'at', index: idx, fraction: 0, label: `At ${stops[idx].name}` };
  }
  const fraction = tA !== null && tB !== null && tB > tA ? Math.min(0.95, Math.max(0.05, (now - tA) / (tB - tA))) : 0.5;
  const toName = stops[idx + 1]?.name || '';
  return { state: 'between', index: idx, fraction, label: `Between ${stops[idx].name} and ${toName}` };
}

/**
 * Every pattern that calls at the station, in each direction that still has
 * stops after it. destIndex is the train's last stop in that direction.
 * Used for a station-style departure board (a mid-line station gets both
 * directions, e.g. Watford Junction towards Euston and towards Tring).
 */
export function orientedPatternsFrom(originCrs) {
  const o = String(originCrs || '').toUpperCase();
  const out = [];
  for (const pat of LINE_PATTERNS) {
    const idx = pat.stops.findIndex(([c]) => c === o);
    if (idx < 0) continue;
    const total = pat.stops[pat.stops.length - 1][1];
    if (idx < pat.stops.length - 1) {
      const stops = pat.stops.map(([c, m]) => [c, m]);
      out.push({ pattern: pat, reversed: false, stops, originIndex: idx, destIndex: stops.length - 1, journeyMins: total - stops[idx][1] });
    }
    if (idx > 0) {
      const stops = [...pat.stops].reverse().map(([c, m]) => [c, total - m]);
      const oi = stops.findIndex(([c]) => c === o);
      out.push({ pattern: pat, reversed: true, stops, originIndex: oi, destIndex: stops.length - 1, journeyMins: total - stops[oi][1] });
    }
  }
  return out;
}

/** Every station any pattern calls at, as [{ crs, name }], sorted by name. */
export function allPatternStations() {
  const set = new Set();
  for (const pat of LINE_PATTERNS) for (const [c] of pat.stops) set.add(c);
  return [...set].map((crs) => ({ crs, name: stationNameFor(crs) })).sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));
}
