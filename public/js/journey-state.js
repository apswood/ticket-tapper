// Shared journey state for the Tickets and Trains views (pure ESM, no DOM, no dependencies).
//
// One journey - From, To, When, Railcard and the options under "More options" - is the single
// source of truth for both views. It lives in the page URL (only non-default values are written),
// and the options are remembered between visits.
//
// Shape:
//   { from, to, when: { mode: 'now' | 'depart' | 'arrive', iso },
//     railcard, optimise: 'cheapest' | 'fastest' | 'simplest',
//     splits: { allow, maxTickets }, buses, valueOfTimePerHour,
//     travelMode: 'p2p' | 'stepfree' | 'commute' (stepFree follows it), maxWalkMin, maxChanges, travelPattern, avoidShortStart }

export const TRAVEL_MODES = ['p2p', 'stepfree', 'commute'];
export const OPTIMISE_MODES = ['cheapest', 'fastest', 'simplest'];
export const MAX_TICKETS_CHOICES = [2, 3, 4];
export const MAX_TICKETS_LIMIT = 4;
export const VALUE_OF_TIME_CHOICES = [0, 5, 10, 15, 20, 30];
export const MAX_CHANGES_CHOICES = [null, 0, 1, 2];
export const WALK_CHOICES = [0, 5, 10, 15, 20];

/** The one place defaults live. Only values that differ from these are serialised. */
export const DEFAULTS = Object.freeze({
  from: '',
  to: '',
  when: Object.freeze({ mode: 'now', iso: null }),
  railcard: 'None',
  optimise: 'cheapest',
  splits: Object.freeze({ allow: true, maxTickets: 3 }),
  buses: false,
  valueOfTimePerHour: 0,
  travelMode: 'p2p',
  stepFree: false,
  maxWalkMin: 10,
  maxChanges: null,
  travelPattern: '1 day',
  avoidShortStart: false,
});

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const CTRL_RE = /[\u0000-\u001f\u007f]/;
const MAX_FIELD_LEN = 80;

const isValidIso = (v) => {
  const m = ISO_RE.exec(String(v || ''));
  if (!m) return false;
  const [, y, mo, d, h, mi] = m.map(Number);
  if (h > 23 || mi > 59) return false;
  const date = new Date(y, mo - 1, d, h, mi, 0, 0);
  return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d;
};

const cleanText = (v) => {
  if (typeof v !== 'string' || !v.length || v.length > MAX_FIELD_LEN || CTRL_RE.test(v)) return '';
  return v.trim();
};

const clampInt = (v, lo, hi, fallback) => {
  const n = Number(v);
  if (v === null || v === undefined || v === '' || !Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, Math.round(n)));
};

/** A fresh journey with every default filled in. */
export function createJourney(overrides = {}) {
  return normalise({ ...DEFAULTS, when: { ...DEFAULTS.when }, splits: { ...DEFAULTS.splits }, ...overrides });
}

/** Coerce any input into a complete, valid journey. Unknown or invalid values fall back to defaults. */
export function normalise(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const when = r.when && typeof r.when === 'object' ? r.when : {};
  const mode = ['now', 'depart', 'arrive'].includes(when.mode) ? when.mode : 'now';
  const iso = isValidIso(when.iso) ? when.iso : null;
  const splits = r.splits && typeof r.splits === 'object' ? r.splits : {};
  // Older inputs only carry stepFree; it maps to the step-free mode.
  const given = TRAVEL_MODES.includes(r.travelMode) ? r.travelMode : DEFAULTS.travelMode;
  const travelMode = given === 'p2p' && r.stepFree === true ? 'stepfree' : given;
  const maxChanges = r.maxChanges === null || r.maxChanges === undefined ? null : clampInt(r.maxChanges, 0, 2, null);
  return {
    from: cleanText(r.from),
    to: cleanText(r.to),
    // A depart or arrive time needs a valid time; without one the journey is "now".
    when: mode !== 'now' && iso ? { mode, iso } : { mode: 'now', iso: null },
    railcard: cleanText(r.railcard) || DEFAULTS.railcard,
    optimise: OPTIMISE_MODES.includes(r.optimise) ? r.optimise : DEFAULTS.optimise,
    splits: {
      allow: splits.allow === undefined ? DEFAULTS.splits.allow : splits.allow === true,
      maxTickets: clampInt(splits.maxTickets, 1, MAX_TICKETS_LIMIT, DEFAULTS.splits.maxTickets),
    },
    buses: r.buses === true,
    valueOfTimePerHour: clampInt(r.valueOfTimePerHour, 0, 100, DEFAULTS.valueOfTimePerHour),
    travelMode,
    stepFree: travelMode === 'stepfree',
    maxWalkMin: clampInt(r.maxWalkMin, 0, 20, DEFAULTS.maxWalkMin),
    maxChanges,
    travelPattern: cleanText(r.travelPattern) || DEFAULTS.travelPattern,
    avoidShortStart: r.avoidShortStart === true,
  };
}

/** The number of tickets the solver may use: 1 when splitting is off. */
export function effectiveMaxTickets(j) {
  return j.splits.allow ? Math.max(1, j.splits.maxTickets) : 1;
}

// ---------- URL ----------
// Keys keep the calculator's existing names so old links still open. New keys: opt, sp, tk, bus, vot, mc.

const OPTION_KEYS = ['rc', 'opt', 'sp', 'tk', 'bus', 'vot', 'tm', 'sf', 'w', 'mc', 'd', 'noss'];

/**
 * Serialise a journey to URLSearchParams. Only non-default values are written.
 * `stationEncoder` lets the caller turn a station id into a short code (CRS) for the URL.
 */
export function toUrl(journey, { stationEncoder = (s) => s } = {}) {
  const j = normalise(journey);
  const p = new URLSearchParams();
  if (j.from) p.set('from', stationEncoder(j.from));
  if (j.to) p.set('to', stationEncoder(j.to));
  if (j.when.mode === 'depart') p.set('dt', j.when.iso);
  else if (j.when.mode === 'arrive') p.set('arr', j.when.iso);
  if (j.railcard !== DEFAULTS.railcard) p.set('rc', j.railcard);
  if (j.optimise !== DEFAULTS.optimise) p.set('opt', j.optimise);
  if (j.splits.allow !== DEFAULTS.splits.allow) p.set('sp', j.splits.allow ? '1' : '0');
  if (j.splits.maxTickets !== DEFAULTS.splits.maxTickets) p.set('tk', String(j.splits.maxTickets));
  if (j.buses) p.set('bus', '1');
  if (j.valueOfTimePerHour !== DEFAULTS.valueOfTimePerHour) p.set('vot', String(j.valueOfTimePerHour));
  if (j.travelMode !== DEFAULTS.travelMode) p.set('tm', j.travelMode);
  if (j.maxWalkMin !== DEFAULTS.maxWalkMin) p.set('w', String(j.maxWalkMin));
  if (j.maxChanges !== null) p.set('mc', String(j.maxChanges));
  if (j.travelPattern !== DEFAULTS.travelPattern) p.set('d', j.travelPattern);
  if (j.avoidShortStart) p.set('noss', '1');
  return p;
}

/**
 * Read a journey from a URL, a query string or URLSearchParams. Missing keys fall back to `base`
 * (the remembered options) and then to DEFAULTS. Returns a complete journey.
 */
export function fromUrl(input, { base = null } = {}) {
  let params;
  if (input instanceof URLSearchParams) params = input;
  else if (input instanceof URL) params = input.searchParams;
  else {
    const s = String(input || '');
    const q = s.includes('?') ? s.slice(s.indexOf('?') + 1).replace(/#.*$/, '') : s.replace(/^\?/, '');
    params = new URLSearchParams(q);
  }
  const b = normalise(base || DEFAULTS);
  const has = (k) => params.has(k);
  const get = (k) => params.get(k);
  const out = {
    ...b,
    from: has('from') ? get('from') : b.from,
    to: has('to') ? get('to') : b.to,
    when: { ...b.when },
    splits: { ...b.splits },
  };
  if (has('dt') && isValidIso(get('dt'))) out.when = { mode: 'depart', iso: get('dt') };
  else if (has('arr') && isValidIso(get('arr'))) out.when = { mode: 'arrive', iso: get('arr') };
  if (has('rc')) out.railcard = get('rc');
  if (has('opt')) out.optimise = get('opt');
  if (has('sp')) out.splits.allow = get('sp') !== '0';
  if (has('tk')) out.splits.maxTickets = get('tk');
  if (has('bus')) out.buses = get('bus') === '1';
  if (has('vot')) out.valueOfTimePerHour = get('vot');
  if (has('sf') && get('sf') === '1') out.travelMode = 'stepfree';
  if (has('tm')) out.travelMode = get('tm');
  if (has('w')) out.maxWalkMin = get('w');
  if (has('mc')) out.maxChanges = get('mc');
  if (has('d')) out.travelPattern = get('d');
  if (has('noss')) out.avoidShortStart = get('noss') === '1';
  return normalise(out);
}

/** The keys this module owns, so a caller can strip them before merging other page keys. */
export function ownedKeys() {
  return ['from', 'to', 'dt', 'arr', ...OPTION_KEYS];
}

// ---------- Options: what "More options" holds ----------

/** The options (not the route or time) as a plain object, for remembering between visits. */
export function pickOptions(j) {
  const n = normalise(j);
  return {
    railcard: n.railcard,
    optimise: n.optimise,
    splits: { ...n.splits },
    buses: n.buses,
    valueOfTimePerHour: n.valueOfTimePerHour,
    travelMode: n.travelMode,
    maxWalkMin: n.maxWalkMin,
    maxChanges: n.maxChanges,
    avoidShortStart: n.avoidShortStart,
  };
}

/** A journey with all options back at their defaults; From, To and When are kept. */
export function resetOptions(j) {
  const n = normalise(j);
  // The travel mode sits above From and To, outside More options, so a reset keeps it.
  return normalise({ ...DEFAULTS, from: n.from, to: n.to, when: n.when, travelPattern: n.travelPattern, travelMode: n.travelMode });
}

/**
 * The options that differ from the defaults, in display order, each with the patch that undoes it.
 * Drives the count on "More options" and the removable chips under the form.
 */
export function activeOptions(journey) {
  const j = normalise(journey);
  const out = [];
  const reset = (patch) => (cur) => normalise({ ...cur, ...patch });
  if (j.railcard !== DEFAULTS.railcard) {
    out.push({ id: 'railcard', label: j.railcard.replace(/\s+Railcard$/i, ''), clear: reset({ railcard: DEFAULTS.railcard }) });
  }
  if (j.optimise !== DEFAULTS.optimise) {
    out.push({ id: 'optimise', label: j.optimise === 'fastest' ? 'Fastest' : 'Simplest', clear: reset({ optimise: DEFAULTS.optimise }) });
  }
  if (!j.splits.allow) {
    out.push({ id: 'splits', label: 'No split tickets', clear: reset({ splits: { ...j.splits, allow: true } }) });
  } else if (j.splits.maxTickets !== DEFAULTS.splits.maxTickets) {
    out.push({
      id: 'maxTickets',
      label: `Up to ${j.splits.maxTickets} ticket${j.splits.maxTickets === 1 ? '' : 's'}`,
      clear: reset({ splits: { ...j.splits, maxTickets: DEFAULTS.splits.maxTickets } }),
    });
  }
  if (j.buses) out.push({ id: 'buses', label: 'Buses on', clear: reset({ buses: false }) });
  if (j.valueOfTimePerHour) {
    out.push({ id: 'vot', label: `Time worth £${j.valueOfTimePerHour}/hr`, clear: reset({ valueOfTimePerHour: 0 }) });
  }
  if (j.maxWalkMin !== DEFAULTS.maxWalkMin) {
    out.push({
      id: 'walk',
      label: j.maxWalkMin === 0 ? 'No walking' : `Walk up to ${j.maxWalkMin} min`,
      clear: reset({ maxWalkMin: DEFAULTS.maxWalkMin }),
    });
  }
  if (j.maxChanges !== null) {
    out.push({
      id: 'changes',
      label: j.maxChanges === 0 ? 'Direct only' : `Up to ${j.maxChanges} change${j.maxChanges === 1 ? '' : 's'}`,
      clear: reset({ maxChanges: null }),
    });
  }
  if (j.avoidShortStart) out.push({ id: 'shortStart', label: 'No short start or finish', clear: reset({ avoidShortStart: false }) });
  return out;
}

// ---------- Solver ----------

/** The options block handed to the solver. */
export function toSolverOptions(journey) {
  const j = normalise(journey);
  return {
    optimise: j.optimise,
    maxTickets: effectiveMaxTickets(j),
    valueOfTimePerHour: j.valueOfTimePerHour,
    stepFree: j.stepFree,
    travelMode: j.travelMode,
    maxWalkMin: j.maxWalkMin,
    maxChanges: j.maxChanges,
    avoidShortStart: j.avoidShortStart,
    buses: j.buses,
  };
}

// ---------- Conversion to the calculator's input object ----------

/**
 * The calculator keeps its inputs in one flat object (`state.input`). These two functions map it to
 * and from the shared journey, so there is a single copy of each value, not two.
 * Shared fields on the input: from, to, railcard, travelDate (leave time), stepFree, maxWalkMin,
 * avoidShortStart, daysLabel (travel pattern), optimise, splitsAllow, maxTickets, buses,
 * valueOfTimePerHour, maxChanges.
 */
export function toCalculatorInput(journey, base = {}) {
  const j = normalise(journey);
  return {
    ...base,
    from: j.from,
    to: j.to,
    railcard: j.railcard,
    travelDate: j.when.mode === 'now' ? null : j.when.iso,
    travelMode: j.travelMode,
    stepFree: j.stepFree,
    maxWalkMin: j.maxWalkMin,
    avoidShortStart: j.avoidShortStart,
    daysLabel: j.travelPattern,
    optimise: j.optimise,
    splitsAllow: j.splits.allow,
    maxTickets: j.splits.maxTickets,
    buses: j.buses,
    valueOfTimePerHour: j.valueOfTimePerHour,
    maxChanges: j.maxChanges,
  };
}

/** The shared journey implied by the calculator's `state.input`. Missing fields take their defaults. */
export function fromCalculatorInput(input) {
  const i = input || {};
  return normalise({
    from: i.from || '',
    to: i.to || '',
    railcard: i.railcard || DEFAULTS.railcard,
    when: i.travelDate ? { mode: 'depart', iso: i.travelDate } : { mode: 'now', iso: null },
    travelMode: i.travelMode,
    stepFree: i.stepFree === true,
    maxWalkMin: i.maxWalkMin ?? DEFAULTS.maxWalkMin,
    avoidShortStart: i.avoidShortStart === true,
    travelPattern: i.daysLabel || DEFAULTS.travelPattern,
    optimise: i.optimise,
    splits: { allow: i.splitsAllow === undefined ? DEFAULTS.splits.allow : i.splitsAllow === true, maxTickets: i.maxTickets },
    buses: i.buses === true,
    valueOfTimePerHour: i.valueOfTimePerHour,
    maxChanges: i.maxChanges,
  });
}

// ---------- Remembering options ----------

export const OPTIONS_STORAGE_KEY = 'ticket-tapper-journey-options:v1';

export function loadOptions(storage) {
  try {
    const raw = storage?.getItem(OPTIONS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? pickOptions({ ...DEFAULTS, ...parsed }) : null;
  } catch {
    return null;
  }
}

export function saveOptions(storage, journey) {
  try {
    const opts = pickOptions(journey);
    // Nothing to remember when every option is at its default.
    if (activeOptions(opts).length === 0) storage?.removeItem(OPTIONS_STORAGE_KEY);
    else storage?.setItem(OPTIONS_STORAGE_KEY, JSON.stringify(opts));
  } catch {
    /* storage blocked: options simply will not persist */
  }
}
