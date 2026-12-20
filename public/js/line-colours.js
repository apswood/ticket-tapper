// line-colours.js - TfL line colours for cross-London route strips (TICK-P11-07 U7, TICK-P13-04).
// Colours come from TfL's digital colour standard (Dec 2022) and the London Overground line
// names and colours (Mar 2024); they live as --line-* tokens in app.css.
import { escapeHtml as defaultEscapeHtml } from './ui-utils.js';

const LINE_PATTERNS = [
  ['bakerloo', /bakerloo/],
  ['central', /central/],
  ['circle', /circle/],
  ['district', /district/],
  ['hc', /hammersmith|h&c/],
  ['jubilee', /jubilee/],
  ['met', /metropolitan|\bmet\b/],
  ['northern', /northern/],
  ['piccadilly', /piccadilly/],
  ['victoria', /victoria( line| \/)/],
  ['waterloo', /waterloo & city|waterloo and city/],
  ['elizabeth', /elizabeth/],
  ['dlr', /\bdlr\b|docklands/],
  ['lioness', /lioness/],
  ['mildmay', /mildmay/],
  ['windrush', /windrush/],
  ['weaver', /weaver/],
  ['suffragette', /suffragette/],
  ['liberty', /liberty/],
];

/**
 * Line colour keys for a leg, in the order the line name gives them (at most two).
 * "Victoria / Piccadilly line" -> ['victoria', 'piccadilly']. Walks are 'walk'; National Rail
 * and anything unrecognised is 'nr'; an Overground leg without a line name is 'overground'.
 */
export function lineKeysFor(line, mode) {
  if (mode === 'WALK') return ['walk'];
  const text = String(line || '').toLowerCase();
  const found = LINE_PATTERNS.map(([key, re]) => {
    const m = re.exec(text);
    return m ? { key, at: m.index } : null;
  }).filter(Boolean);
  found.sort((a, b) => a.at - b.at);
  const keys = found.map((f) => f.key).slice(0, 2);
  if (keys.length) return keys;
  if (mode === 'LO') return ['overground'];
  if (mode === 'EL') return ['elizabeth'];
  return ['nr'];
}

/** Width bucket (1 to 12) for a leg of `mins`, so a 2 min walk stays visible next to a 30 min ride. */
export function stripWidth(mins) {
  const m = Number(mins);
  if (!Number.isFinite(m) || m <= 0) return 1;
  return Math.max(1, Math.min(12, Math.round(m / 4)));
}

/** CSS colour classes for a leg; a second line on a shared section adds ln2-* and is-dual. */
export function lineClasses(leg) {
  const [a, b] = lineKeysFor(leg?.line, leg?.mode);
  return `ln-${a}${b ? ` ln2-${b} is-dual` : ''}`;
}

/** Small decorative dot using TfL --line-* tokens (NR stays neutral; no logos or roundels). */
export function lineDotHtml(line, mode, { label = '', escapeHtml = defaultEscapeHtml } = {}) {
  const titleAttr = label ? ` title="${escapeHtml(label)}"` : '';
  return `<span class="line-dot ${lineClasses({ line, mode })}" aria-hidden="true"${titleAttr}></span>`;
}

/**
 * Pure escaped route strip for Calculator and Cross-London legs.
 * Decorative: caller keeps readable leg text alongside it.
 */
export function routeStripHtml(legs, { escapeHtml = defaultEscapeHtml } = {}) {
  if (!Array.isArray(legs) || !legs.length) return '';
  const segs = legs
    .map((leg) => {
      const endpoints = [leg?.fromName, leg?.toName].filter(Boolean).join(' to ');
      const title = [endpoints, leg?.line].filter(Boolean).join(': ');
      const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
      return `<span class="rs-seg rs-w${stripWidth(leg?.mins)} ${lineClasses(leg)}"${titleAttr}><i class="rs-stop"></i></span>`;
    })
    .join('');
  const first = legs[0]?.fromName || '';
  const last = legs[legs.length - 1]?.toName || '';
  return `
    <div class="route-strip" aria-hidden="true">
      <div class="rs-track">${segs}<i class="rs-stop rs-end"></i></div>
      <div class="rs-ends"><span>${escapeHtml(first)}</span><span>${escapeHtml(last)}</span></div>
    </div>`;
}
