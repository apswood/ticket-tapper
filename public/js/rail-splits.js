// "Split tickets" card in the calculator: two or more train tickets that together cost less than one.
// The splits are mined at build time (rail-splits-data.js) and loaded the first time a journey is priced.
import { evaluateJourney, formatGBP, round2 } from './engine.js?v=8';
import { $, escapeHtml } from './ui-utils.js';
import { formatTimetableDay } from './mined-anomalies.js?v=1';

const MIN_SAVING = 0.1;
let dataPromise = null;
let latest = 0;

/** The mined split for a journey, unpacked, or null. */
export function findRailSplit(data, { fromCrs, toCrs, travelWindow, journeyType }) {
  const t = (i) => data.texts[i];
  const row = data.splits[`${fromCrs}-${toCrs}`]?.find((r) => t(r[0]) === travelWindow && t(r[1]) === journeyType);
  if (!row) return null;
  const legs = row[7].map(([to, pence, ticket, restriction, route]) => ({
    to: t(to), price: pence / 100, ticket: t(ticket), restriction: t(restriction), routeName: t(route),
  }));
  return {
    through: row[2] / 100,
    throughTicket: t(row[3]),
    operator: t(row[4]),
    dep: row[5],
    returnDep: row[6] || null,
    legs,
    price: round2(legs.reduce((sum, l) => sum + l.price, 0)),
    checkContactless: row[8] === 1,
    timeLimited: legs.some((l) => l.restriction),
  };
}

/**
 * Compares the split with every real price for the journey: the cheapest through ticket and the calculator's options.
 * Left out are singles the calculator estimates as half a return, and contactless between two stations outside London,
 * where it shows the daily cap and not the fare.
 * @returns {null | { split, total, saving, vsTicket, vsTotal }}
 */
export function compareRailSplit(res, split) {
  if (!split) return null;
  const addon = res.londonAddon || 0;
  const days = res.days || 1;
  const total = round2((split.price + addon) * days);
  const prices = [{ total: round2((split.through + addon) * days), label: split.throughTicket }];
  for (const o of res.options) {
    if (o.weekly == null || o.fare?.singleLegWarning) continue;
    if (o.id === 'contactless' && res.lowOrder > 1) continue;
    prices.push({ total: o.weekly, label: o.shortLabel });
  }
  const best = prices.reduce((a, b) => (b.total < a.total ? b : a));
  const saving = round2(best.total - total);
  if (saving < MIN_SAVING) return null;
  return { split, total, saving, vsTicket: best.label, vsTotal: best.total };
}

export function buildRailSplitHtml({ split, total, saving, vsTicket, vsTotal }, res, day) {
  const period = res.days > 1 ? ` for ${escapeHtml(res.input.daysLabel)}` : '';
  const at = split.legs.slice(0, -1).map((l) => escapeHtml(l.to)).join(', ');
  let from = res.fromStn.name;
  const legs = split.legs
    .map((l) => {
      const detail = [l.ticket, l.routeName, l.restriction && `Restriction ${l.restriction}`].filter(Boolean).map(escapeHtml).join(' · ');
      const html = `<li><div class="mined-leg"><span>${escapeHtml(from)} to ${escapeHtml(l.to)}</span> <span class="num">${formatGBP(l.price)}</span></div><div class="strategy-route">${detail}</div></li>`;
      from = l.to;
      return html;
    })
    .join('');
  const addon = res.londonAddon > 0 ? ` Includes ${formatGBP(res.londonAddon)} a day for London travel.` : '';
  const contactless = split.checkContactless
    ? '<p class="mined-note"><strong>Check the contactless fare first.</strong> You can tap in and out on this journey, and we do not have that price.</p>'
    : '';
  return `
    <div class="rail-split-head">
      <h2><span class="pill pos">Split tickets</span> <span class="num">${formatGBP(total)}</span>${period}</h2>
      <p>Saves <span class="num">${formatGBP(saving)}</span> against ${escapeHtml(vsTicket)} at <span class="num">${formatGBP(vsTotal)}</span>.${addon}</p>
    </div>
    <ol class="mined-legs">${legs}</ol>
    ${contactless}
    <p class="mined-note"><strong>Works on the ${escapeHtml(split.dep)} from ${escapeHtml(res.fromStn.name)}${split.returnDep ? `, back on the ${escapeHtml(split.returnDep)}` : ''}</strong> (${escapeHtml(split.operator)}).${split.timeLimited ? ' Some of these tickets have time limits, so they may not be valid on other trains.' : ''}</p>
    <p class="mined-note">You can stay on the same train, but it must call at ${at}${split.returnDep ? ' in both directions' : ''}.</p>
    <p class="rail-split-foot">Checked against the timetable for ${escapeHtml(day)}. Check each ticket is valid on your train. Data from National Rail, published by Rail Delivery Group, provided “as is”. Neither endorses Ticket Tapper.</p>`;
}

export function buildRailcardNoteHtml({ total, split }, railcard) {
  return `
    <div class="rail-split-note">
      <p><strong>Split tickets can save money here without a Railcard:</strong> <span class="num">${formatGBP(total)}</span>, splitting at ${split.legs.slice(0, -1).map((l) => escapeHtml(l.to)).join(', ')}. We have not priced splits with a ${escapeHtml(railcard)} yet, so your Railcard price may still be lower.</p>
      <button type="button" class="btn compact" data-set-railcard="None">Show without a Railcard</button>
    </div>`;
}

/** Short enough for the mobile bar. The headline can be a single estimated as half a return, below the real split price. */
export function railSplitHeadline({ total, split }, res) {
  const estimated = res.options.some((o) => o.fare?.singleLegWarning && o.weekly != null && o.weekly < total);
  const label = estimated ? 'Estimate. Split tickets' : split.timeLimited ? 'Split on some trains' : 'Split tickets';
  return `${label}: ${formatGBP(total)}`;
}

/** Fills the card after the rest of the calculator has rendered. A failed load just leaves it hidden. */
export async function renderRailSplit(el, res) {
  if (!el) return;
  const run = ++latest;
  el.hidden = true;
  el.innerHTML = '';
  const { railcard, travelWindow, journeyType } = res.input;
  if (res.sameStation || res.walkingEgg) return;
  try {
    dataPromise ||= import('./rail-splits-data.js');
    const { RAIL_SPLITS } = await dataPromise;
    if (run !== latest) return; // a newer search has started
    const adult = railcard === 'None' ? res : evaluateJourney({ ...res.input, railcard: 'None' });
    const found = compareRailSplit(
      adult,
      findRailSplit(RAIL_SPLITS, { fromCrs: res.fromStn.crs, toCrs: res.toStn.crs, travelWindow, journeyType })
    );
    if (!found) return;
    // Minimum fares apply to each ticket, so an adult split can lose to a discounted through ticket
    if (railcard !== 'None') {
      el.innerHTML = buildRailcardNoteHtml(found, railcard);
      el.hidden = false;
      return;
    }
    el.innerHTML = buildRailSplitHtml(found, res, formatTimetableDay(RAIL_SPLITS.meta.generatedFor));
    el.hidden = false;
    // Keep the headline honest: it only knows the calculator's own options
    if (!found.split.checkContactless) {
      const text = railSplitHeadline(found, res);
      $('kpi-win-sub').innerHTML = `<span class="pos">${text}</span>`;
      $('mv-sub').textContent = text;
    }
  } catch (err) {
    dataPromise = null;
    console.warn('Split tickets could not be loaded', err);
  }
}
