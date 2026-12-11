// Travel date and time assumptions for the calculator (pure ESM, no dependencies).
// A traveller can pick a date and time in Advanced options. Otherwise we assume one
// from the chosen travel window and today's date, and show that assumption.

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Typical time of day for each window, as [hour, minute].
export const ASSUMED_TIMES = {
  'Weekday Peak': [8, 0], // common commuting time
  'Weekday Off-Peak': [10, 30],
  'Weekday Super Off-Peak': [12, 0],
  Weekend: [12, 0],
  'Peak Out, Evening Back': [8, 0],
  'Off-Peak Out, Peak Back': [10, 30],
};

const pad = (n) => String(n).padStart(2, '0');

/** Local-time 'YYYY-MM-DDTHH:mm', the format of <input type="datetime-local">. */
export function toInputValue(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Parse a datetime-local string. Returns a Date, or null when it is empty or invalid. */
export function parseInputValue(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(value || ''));
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  const date = new Date(y, mo - 1, d, h, mi, 0, 0);
  // Reject rollovers such as 2026-02-31.
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return date;
}

const isWeekend = (d) => d.getDay() === 0 || d.getDay() === 6;

/** 'weekday' or 'weekend' for a Date (bank holidays are not known here). Shared with the fare explainer (M10). */
export const dayType = (d) => (isWeekend(d) ? 'weekend' : 'weekday');

// Easter Sunday (Gregorian), for Good Friday and Easter Monday
function easterSunday(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

/** Bank holidays in England and Wales as 'YYYY-MM-DD' strings (substitute days included). */
export function bankHolidays(year) {
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const nextMon = (d) => (d.getDay() === 6 ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + 2) : d.getDay() === 0 ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1) : d);
  const nthMonday = (month, n) => {
    const first = new Date(year, month, 1);
    return new Date(year, month, 1 + ((8 - first.getDay()) % 7) + 7 * (n - 1));
  };
  const lastMonday = (month) => {
    const last = new Date(year, month + 1, 0);
    return new Date(year, month, last.getDate() - ((last.getDay() + 6) % 7));
  };
  const easter = easterSunday(year);
  const offset = (n) => new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() + n);
  const christmas = new Date(year, 11, 25);
  const boxing = new Date(year, 11, 26);
  // Christmas and Boxing Day: when one falls on a weekend the substitute goes to the next free weekday
  const xmas = nextMon(christmas);
  let box = nextMon(boxing);
  if (box.getTime() === xmas.getTime()) box = new Date(box.getFullYear(), box.getMonth(), box.getDate() + 1);
  return new Set([
    ymd(nextMon(new Date(year, 0, 1))), ymd(offset(-2)), ymd(offset(1)), ymd(nthMonday(4, 1)), ymd(lastMonday(4)),
    ymd(lastMonday(7)), ymd(xmas), ymd(box),
  ]);
}

export const isBankHoliday = (d) => bankHolidays(d.getFullYear()).has(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);

/** 'wd', 'sa', 'su' or 'bh' for a Date: the day types fare restrictions are written for (M10 explainer). */
export function restrictionDay(d) {
  if (isBankHoliday(d)) return 'bh';
  return d.getDay() === 6 ? 'sa' : d.getDay() === 0 ? 'su' : 'wd';
}

/** Minutes after midnight, as the miner and timetable use them (08:30 is 510). */
export const minutesOfDay = (d) => d.getHours() * 60 + d.getMinutes();

function atTime(base, [h, mi]) {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate(), h, mi, 0, 0);
  return d;
}

/**
 * Assume a travel date for a window.
 *  - Weekday windows: the next working day, or today if it is a weekday and the time has not passed.
 *  - Weekend: the nearest Saturday or Sunday at noon, or today when it is the weekend and noon is still ahead.
 * Bank holidays are not known here, so they are not skipped.
 */
export function assumeTravelDate(travelWindow, now = new Date()) {
  const time = ASSUMED_TIMES[travelWindow] || ASSUMED_TIMES['Weekday Peak'];
  let d = atTime(now, time);
  const isWeekendWindow = travelWindow === 'Weekend';
  const fits = (x) => (isWeekendWindow ? isWeekend(x) : !isWeekend(x));
  // A candidate day counts only if it fits the window and its time is still ahead of now.
  if (!(fits(d) && d.getTime() > now.getTime())) {
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, time[0], time[1]);
    while (!fits(d)) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, time[0], time[1]);
  }
  return d;
}

/**
 * The travel date the calculator is using.
 * Returns { date, assumed, label } where `assumed` is true when we chose it.
 */
export function resolveTravelDate(input = {}, now = new Date()) {
  const picked = parseInputValue(input.travelDate);
  if (picked) return { date: picked, assumed: false, label: formatTravelDate(picked) };
  const date = assumeTravelDate(input.travelWindow, now);
  return { date, assumed: true, label: formatTravelDate(date) };
}

export function resolveTravelMonth(input = {}, now = new Date()) {
  return resolveTravelDate(input, now).date.getMonth() + 1;
}

export function formatTravelDate(d) {
  return `${WEEKDAY_NAMES[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Does a picked date fit the chosen window? Returns a short warning, or '' when it fits.
 * Only the weekday/weekend split is checked here, because off-peak time limits vary by operator.
 */
export function windowMismatchNote(input = {}) {
  const picked = parseInputValue(input.travelDate);
  if (!picked) return '';
  const weekend = isWeekend(picked);
  if (input.travelWindow === 'Weekend' && !weekend) {
    return `${WEEKDAY_NAMES[picked.getDay()]} is a weekday. Change the travel window to a weekday one, or pick a weekend date.`;
  }
  if (input.travelWindow !== 'Weekend' && weekend) {
    return `${WEEKDAY_NAMES[picked.getDay()]} is a weekend. Set the travel window to Weekend, or pick a weekday.`;
  }
  return '';
}

/** Text shown under the picker. */
export function describeTravelDate(input = {}, now = new Date()) {
  const r = resolveTravelDate(input, now);
  if (r.assumed) {
    const kind = input.travelWindow === 'Weekend' ? 'nearest Saturday' : 'next working day';
    return `Assuming ${r.label} (${kind} at a typical ${input.travelWindow === 'Weekday Peak' ? 'commuting' : 'travel'} time). Pick a date and time to override.`;
  }
  return `Using ${r.label}. It sets the month for month-based fares, such as the 16-25 Railcard July/August exemption.`;
}
