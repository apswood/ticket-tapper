// HTML builders for the mined sections of the Fare anomalies view. Pure functions: the rows come from
// mined-anomalies-data.js (schema in scripts/miner/CONTRACT.md) and view-secondary.js puts the HTML on the page.

import { savingBarHtml } from './ui-utils.js';
export const MINED_VISIBLE_ROWS = 5;

/** Data key, DOM id prefix and empty-state text for each section, in page order. */
export const MINED_SECTIONS = [
  { key: 'shortStarts', id: 'mined-short-starts', empty: 'No cheaper tickets from further out were found for this timetable day.' },
  { key: 'splits', id: 'mined-splits', empty: 'No cheaper split tickets were found for this timetable day.' },
  { key: 'operatorGaps', id: 'mined-operator-gaps', empty: 'No cheaper operator-only tickets were found for this timetable day.' },
  { key: 'superSplits', id: 'mined-super-splits', empty: 'No cheaper combinations were found for this timetable day.' },
  { key: 'openReturns', id: 'mined-open-returns', empty: 'No open returns cheaper than two singles were found for this timetable day.' },
];

const LEG_KIND_LABELS = { payg: 'Pay as you go', osi: 'Change of station', travelcard: 'Travelcard' };

/** '2027-01-12' -> 'Tuesday 12 January 2027' */
export function formatTimetableDay(iso) {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
    .format(date)
    .replace(/,/g, '');
}

const isReturn = (row) => row.journeyType !== 'Single (One-Way)';

/** A short-start is only usable if the ticket allows a break of journey each way it is used. */
export function breakOfJourneyAllowed(row) {
  return row.boj?.out === true && (!isReturn(row) || row.boj.ret === true);
}

function trainText(row) {
  const t = row.exampleTrain;
  if (!t) return '';
  const name = (crs) => (crs === row.fromCrs ? row.from : crs === row.toCrs ? row.to : crs);
  if (t.change) {
    const at = row.best?.legs?.[0]?.to || t.change.at;
    return `Example journey: ${t.dep} ${name(t.from)}, change at ${at} (${t.change.arr} to ${t.change.dep}), on to ${name(t.to)}`;
  }
  return `Example train: ${t.dep} ${name(t.from)} to ${name(t.to)}${t.returnDep ? `, back at ${t.returnDep}` : ''}`;
}

function shortStartNote(row) {
  const ways = isReturn(row) ? ' in both directions' : '';
  const ends = isReturn(row) ? ' Do the reverse on the way back.' : '';
  const how =
    row.shortKind === 'finish'
      ? `Get off at ${row.to}, before the ticket's last station.`
      : `Get on at ${row.from}, after the ticket's first station.`;
  return `Break of journey is allowed on this ticket${ways}. ${how}${ends}`;
}

function rowNotes(key, row) {
  if (key === 'shortStarts') return [shortStartNote(row)];
  if (key === 'openReturns') return ['For a trip out one day and back another. If you only need one way, the single is cheaper.'];
  if (key === 'operatorGaps') {
    const notes = [];
    if (row.operatorsCheap?.length) notes.push(`Cheaper ticket valid only on: ${row.operatorsCheap.join(', ')}`);
    if (row.operatorsDear?.length) notes.push(`Not valid on: ${row.operatorsDear.join(', ')}`);
    return notes;
  }
  return [];
}

function legHtml(leg, { escapeHtml, formatGBP }) {
  const price = leg.kind === 'osi' && !leg.price ? 'No fare' : formatGBP(leg.price);
  const detail = [
    LEG_KIND_LABELS[leg.kind],
    leg.ticket,
    leg.routeName,
    leg.restriction && `Restriction ${leg.restriction}`,
  ].filter((part, i, all) => part && all.indexOf(part) === i);
  return `<li>
            <div class="mined-leg"><span>${escapeHtml(leg.from)} to ${escapeHtml(leg.to)}</span> <span class="num">${price}</span></div>
            <div class="strategy-route">${detail.map(escapeHtml).join(' · ')}</div>
          </li>`;
}

function rowHtml(key, row, { idx, rank, hidden }, helpers) {
  const { escapeHtml, formatGBP } = helpers;
  const journey = `${escapeHtml(row.from)} to ${escapeHtml(row.to)}`;
  const notes = rowNotes(key, row)
    .map((note) => `<p class="mined-note">${escapeHtml(note)}</p>`)
    .join('');
  const rules = row.rules?.length
    ? `<details class="mined-rules">
          <summary>Rules this relies on<span class="sr-only"> for ${journey}</span></summary>
          <ul>${row.rules.map((rule) => `<li>${escapeHtml(rule)}</li>`).join('')}</ul>
        </details>`
    : '';
  return `
      <tr role="row"${hidden ? ' data-mined-extra hidden' : ''}>
        <td role="cell" class="n mined-rank"><span class="anomaly-rank">${rank}</span></td>
        <td role="cell" class="mined-journey">
          <div class="anomaly-journey">${escapeHtml(row.from)} → ${escapeHtml(row.to)}</div>
          <div class="strategy-route">${[row.routeLabel, row.window, row.journeyType].filter(Boolean).map(escapeHtml).join(' · ')}</div>
          <div class="strategy-route">${escapeHtml(row.operator)}</div>
          <div class="strategy-route">${escapeHtml(trainText(row))}</div>
        </td>
        <td role="cell"><span class="mined-label" aria-hidden="true">Direct price</span><span class="num">${formatGBP(row.direct.price)}</span><div class="strategy-route">${escapeHtml(row.direct.ticket)}</div></td>
        <td role="cell" class="mined-option">
          <span class="mined-label" aria-hidden="true">Cheaper option</span><strong class="num">${formatGBP(row.best.price)}</strong>
          <ol class="mined-legs">${row.best.legs.map((leg) => legHtml(leg, helpers)).join('')}</ol>
          ${notes}${rules}
        </td>
        <td role="cell" class="n money"><span class="mined-label" aria-hidden="true">Saving</span><strong class="num">${formatGBP(row.saving)}</strong>${savingBarHtml(row.pct)}<div class="strategy-route">${row.pct.toFixed(0)}% less</div></td>
        <td role="cell" class="mined-action">${
          row.inCalculator === false
            ? `<button type="button" class="btn compact" data-mined-key="${key}" data-mined-idx="${idx}" disabled title="This station is mined but not in the calculator yet">Not in calculator yet</button>`
            : `<button type="button" class="btn compact" data-mined-key="${key}" data-mined-idx="${idx}" aria-label="Open in calculator: ${journey}">Open in calculator</button>`
        }</td>
      </tr>`;
}

/**
 * Table rows for one section. Every row is in the HTML; those past the first five start hidden.
 * data-mined-idx is the row's index in the data, so it stays right when a row is left out.
 * @returns {{ html: string, extra: number }} extra = how many rows start hidden
 */
export function buildMinedSectionHtml(section, data, helpers) {
  const rows = (data?.[section.key] || [])
    .map((row, idx) => ({ row, idx }))
    .filter(({ row }) => section.key !== 'shortStarts' || breakOfJourneyAllowed(row));
  if (!rows.length) return { html: buildMinedMessageHtml(section.empty, helpers), extra: 0 };
  return {
    html: rows
      .map(({ row, idx }, i) => rowHtml(section.key, row, { idx, rank: i + 1, hidden: i >= MINED_VISIBLE_ROWS }, helpers))
      .join(''),
    extra: Math.max(0, rows.length - MINED_VISIBLE_ROWS),
  };
}

export function buildMinedMessageHtml(text, { escapeHtml }) {
  return `<tr role="row" class="mined-message"><td role="cell" colspan="6"><div class="empty-state">${escapeHtml(text)}</div></td></tr>`;
}

export function minedMoreLabel(extra, expanded) {
  return expanded ? 'Show fewer' : `Show ${extra} more`;
}
