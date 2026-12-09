# Miner module contract (build-time only, zero npm deps, Node 22 ESM)

Shared fixed dates: `MINE_DATE = '2027-01-12'` (Tuesday). Raw inputs (gitignored, read-only): `data/fares_full/RJFAF*.XXX.txt`
(RSPS5045), `data/timetable_full/RJTTF*.{MCA,ZTR,MSN,ALF,TSI}.txt` (CIF/RSPS5046), `data/routeing_guide/RJRG*.txt` (RSPS5047).
Find files by glob suffix, not sequence number. All prices are integer pence. CRS codes are upper case. Times are integer
minutes after midnight (after-midnight calls continue past 1440). Everything must be deterministic (sorted output, no clock).

## fares.mjs
`loadFares({ dir, date, crsCodes }) -> Promise<FareBook>`; streams FFL (247 MB) once, keeps only flows relevant to crsCodes.
- `book.fares(oCrs, dCrs, { dest }?) -> Fare[]` adult standard-class public walk-up fares O->D (no Advance, season, carnet,
  first, railcard-only, smart-only). `dCrs`/`oCrs` may also be an NLC string such as '0790' (Zone U12), '0035' (travelcard).
  London termini resolve via LOC groups (1072 LONDON TERMINALS, 4452 LONDON THAMESLNK).
- `Fare = { ticket:'CDR', name:'Off-Peak Day Return', type:'S'|'R', dayOnly:boolean, pence, restriction:'B1'|'' ,
  route:'00000', toc:'LBR', oNlc, dNlc, boj:{ out:boolean, ret:boolean }, flowId|null }`
  boj comes from TTY validity code -> TVL BREAK_OUT / BREAK_RTN.
- `book.ticketTypes`, `book.nlcOf(crs)`, `book.nameOf(crs)`.
- Handles date validity, FSC clusters, LOC groups, reversible flows, NDF + NFO overrides/suppressions, specificity precedence.

## timetable.mjs
`loadTrains({ dir, date, appCrs }) -> Promise<{ trains: Train[], meta }>`; passenger trains running on `date` (STP C/N/O/P
resolution, bank-holiday flag, MCA 784 MB streamed) with public calls at >= 2 of appCrs.
- `Train = { uid, headcode, toc:'LM', calls:[{ crs, arr:int|null, dep:int|null, pickUp:boolean, setDown:boolean }], path: crs[] }`
  `path` also lists stations passed without stopping, for "via X" route checks.
  Only advertised public calls. Map sub-TIPLOCs to the public CRS (e.g. St Pancras STP/SPL Thameslink platforms -> 'STP').

## validity.mjs
`loadValidity({ dirFares, dirRouteing, date }) -> Promise<Validity>`
- `v.ticketValid({ restriction, ticket, direction:'O'|'R', train, fromIdx, toIdx }) -> { ok, reason }` (RST RRH/RHD/RTR/RTT/RTD/
  RSR/RSQ..., pos/neg type; conservative: anything it cannot evaluate returns ok:false with a reason,
  plus unsure:true when data is missing; only the ordinary ticket being compared against may use an unsure ticket).
  The indexes are where the passenger boards and alights; the check applies to that train leg.
- `v.routeValid({ route, train, fromIdx, toIdx }) -> { ok, reason }` RTE RL + RGK include/exclude stations and TOCs, London marker.
  Direct trains satisfy Any Permitted (NRCoT 13.1). Conservative on unknowns.
- `v.routeInfo(code) -> { code, name, tocsOnly: string[]|null }`, `v.restrictionInfo(code) -> { code, name, out, ret }`.

## Output: public/js/mined-anomalies-data.js
`export const MINED_ANOMALIES = { meta, shortStarts: Row[], splits: Row[], operatorGaps: Row[], superSplits: Row[] }` (<= 25 rows each)
- `meta = { generatedFor:'2027-01-12', faresSequence, timetableSequence, sourceHash, trains, pairs, totals, basis, licence }`;
  `sourceHash` fingerprints the miner code, and a test fails when the output was built from older code.
- `Row = { rank, from, to, fromCrs, toCrs, routeLabel, window:'Weekday Peak'|'Weekday Off-Peak'|'Weekday Super Off-Peak'|'Peak Out, Evening Back'|'Off-Peak Out, Peak Back'|'Weekend', journeyType:'Return (Same Day)'|
  'Single (One-Way)', operator, exampleTrain:{ dep:'07:12', from:'MKC', to:'EUS', returnDep:'17:30'|null },
  direct:{ ticket, price }, best:{ price, legs:[{ from, to, ticket, price, kind:'rail'|'payg'|'osi'|'travelcard', restriction,
  routeName }] }, saving, pct, rules: string[], input }` prices in pounds; `input` is the calculator input as in anomalies.js (mixed-time windows open as Weekday Peak); `inCalculator:false` marks rows at mined-only stations (extra-stations.mjs).
- `rules` are the plain-English conditions the row relies on (break of journey, train must call at X, operator).
- shortStarts legs: one leg whose from/to is the further-out station; plus `shortKind:'start'|'finish'`, `boj:{out,ret}`.
- operatorGaps: `direct` is Any Permitted, `best` the operator-only ticket; plus `operatorsCheap: string[], operatorsDear: string[]`.
