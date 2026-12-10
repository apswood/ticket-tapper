// Prints the WCML north RAW_FARES rows for public/js/data.js (TICK-P09-11) from the RDM fares feed in data/.
// Usage: node scripts/gen-wcml-north-fares.mjs > rows.txt
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const { loadFares } = await import(root + '/scripts/miner/fares.mjs');
const { loadValidity } = await import(root + '/scripts/miner/validity.mjs');
const { MINE_DATE: date } = await import(root + '/scripts/miner/app-context.mjs');
const { STATIONS } = await import(root + '/public/js/data.js');
const RAILCARD_AREA_END = 'LBK'; // Network Railcard area ends at Long Buckby
const NEW = [['NMP','Northampton'],['LBK','Long Buckby'],['RUG','Rugby'],['COV','Coventry'],['BHM','Birmingham New Street']];
const wcml = STATIONS.filter((s) => s.route === 'WCML' && s.order >= 1 && s.order <= 13 && /^[A-Z]{3}$/.test(s.crs)).map((s) => [s.crs, s.name]);
const dirs = { fares: root+'/data/fares_full', routeing: root+'/data/routeing_guide' };
const crsCodes = [...NEW, ...wcml].map((x) => x[0]);
const book = await loadFares({ dir: dirs.fares, date, crsCodes, railcards: ['NEW', 'YNG'] });
const validity = await loadValidity({ dirFares: dirs.fares, dirRouteing: dirs.routeing, date });
const cls = (n) => /Super Off-Peak/i.test(n) ? 'Super Off-Peak' : /Off-Peak/i.test(n) ? 'Off-Peak' : /Anytime/i.test(n) ? 'Anytime' : null;
const opText = (route) => {
  const n = validity.routeInfo(route).name.trim();
  if (!n || n === '.' || /^ANY PERMITTED$/.test(n)) return 'Any Permitted';
  if (n === 'AVANTI') return 'Fast TOC Only';
  if (/LNR|LONDON N/.test(n) && /ONLY/.test(n)) return 'LNR Only';
  return n.toLowerCase().replace(/(^|[\s/&(])([a-z])/g, (m, a, b) => a + b.toUpperCase());
};
const q = (s) => `'${String(s).replace(/'/g, "\\'")}'`;
const num = (p) => { const v = p / 100; return Number.isInteger(v) ? v.toFixed(1) : String(v); };
const rows = [];
const pairs = [];
for (const [oc, on] of NEW) {
  for (const [dc, dn] of [...wcml, ...NEW]) if (oc !== dc && !pairs.some(([a, , b]) => a === dc && b === oc)) pairs.push([oc, on, dc, dn]);
}
for (const [oc, on, dc, dn] of pairs) {
  // Destination first when it is nearer London (rows are stored outer station -> London-side station)
  const fares = book.fares(oc, dc).filter((f) => cls(f.name) && !/Travelcard/i.test(f.name));
  const picked = [];
  for (const w of ['Anytime', 'Off-Peak', 'Super Off-Peak']) {
    const rets = fares.filter((f) => f.type === 'R' && cls(f.name) === w);
    const cheapest = rets[0];
    const anyP = rets.find((f) => opText(f.route) === 'Any Permitted');
    // And the return on the route with the cheapest single of this class, so one-way trips are priced right
    const s1 = fares.find((f) => f.type === 'S' && cls(f.name) === w);
    const bySingle = s1 && rets.find((f) => f.route === s1.route);
    for (const f of [cheapest, anyP, bySingle]) if (f && !picked.includes(f)) picked.push(f);
  }
  for (const f of picked) {
    const w = cls(f.name);
    // Cheapest single usable in this window: same class, or Anytime; same route first, then any route
    const ok = (s) => s.type === 'S' && (cls(s.name) === w || cls(s.name) === 'Anytime' || (w === 'Super Off-Peak' && cls(s.name) === 'Off-Peak'));
    const single = fares.find((s) => ok(s) && s.route === f.route);
    const outside = NEW.findIndex(([c]) => c === RAILCARD_AREA_END);
    const nrc = book.railcardDiscount(f, 'NEW') != null && ![oc, dc].some((c) => NEW.findIndex(([x]) => x === c) > outside);
    const yng = book.railcardDiscount(f, 'YNG') != null;
    const op = opText(f.route);
    const code = (f.restriction || '').trim().toLowerCase();
    const note = `RDM fares Dec 2026 (${f.ticket}${code ? ', ' + code.toUpperCase() : ''}); ${op === 'Fast TOC Only' ? 'Avanti West Coast only' : op.toLowerCase() === 'any permitted' ? 'any permitted' : op}${f.dayOnly ? '' : '; return within 1 month'}`;
    rows.push(`  ['WCML', ${q(on)}, ${q(dn)}, ${q(`${f.name} (${f.ticket})`)}, ${q(op)}, ${num(f.pence)}, ${q(w)}, false, ${f.boj.out}, ${f.boj.ret}, ${nrc}, ${yng}, ${q(note)}, ${q(code)}${single ? ', ' + num(single.pence) : ''}],`);
  }
  if (!picked.length) console.error('NO FARES', oc, dc);
}
console.log(rows.join('\n'));
console.error(rows.length, 'rows for', pairs.length, 'pairs');
