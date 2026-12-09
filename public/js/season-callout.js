import { formatGBP, round2 } from './engine.js?v=8';
import { escapeHtml } from './ui-utils.js';

/**
 * Renders the Season Ticket & Flexi Season comparison callout (7-Day, Flexi 8-in-28, Monthly, Annual).
 */
export function renderSeasonCallout(seasonEl, res) {
  if (!seasonEl) return;
  const sc = res?.seasonComparison;
  const openHtml = openReturnTipHtml(res?.openReturnTip, res);
  if (!sc) {
    seasonEl.hidden = !openHtml;
    seasonEl.innerHTML = openHtml
      ? `<div class="season-callout-head"><div class="season-callout-title"><span class="pill accent">Also consider</span> An open return across two days</div><span class="pill pos">Could save ${formatGBP(res.openReturnTip.saving)}</span></div>${openHtml}`
      : '';
    return;
  }

  seasonEl.hidden = false;
  const addonWeekly = sc.londonAddonWeekly || 0;
  const dailyBaseline = res.winner?.weekly;
  const sevenCheaper = sc.cheaperThanDaily && sc.bestSeason?.type === 'sevenDay';
  const flexiCheaper = sc.cheaperThanDaily && sc.bestSeason?.type === 'flexi';
  const monthlyCheaper = Boolean(
    sc.monthly && dailyBaseline != null && round2(sc.monthly.weeklyEquiv + addonWeekly) < dailyBaseline
  );
  const annualWeeklyTotal = sc.annual ? round2(sc.annual.weeklyEquiv + addonWeekly) : null;
  const annualCheaper = Boolean(sc.annual && dailyBaseline != null && annualWeeklyTotal < dailyBaseline);
  const annualSavingVsDaily =
    !sc.cheaperThanDaily && annualCheaper && dailyBaseline != null
      ? round2(dailyBaseline - annualWeeklyTotal)
      : 0;

  const badgeHtml = sc.cheaperThanDaily
    ? `<span class="pill pos">Saves ${formatGBP(sc.savingVsCheapestDaily)} vs daily</span>`
    : annualSavingVsDaily > 0
      ? `<span class="pill pos">Annual saves ${formatGBP(annualSavingVsDaily)}/wk vs daily</span>`
      : `<span class="pill">Daily tickets cheaper</span>`;

  const zoneAddonText =
    sc.includesLondonZones && addonWeekly > 0
      ? ` Includes ${formatGBP(addonWeekly)} London Zones add-on.`
      : '';
  const goldCardNote = sc.annual?.goldCardEligible
    ? ' Annual Season includes an Annual Gold Card (1/3 off off-peak fares in the Network Railcard area).'
    : '';

  const monthlyHtml = sc.monthly
    ? `
          <div class="season-option${monthlyCheaper ? ' is-cheaper' : ''}">
            <div class="season-option-label">${escapeHtml(sc.monthly.label)}</div>
            <div class="season-option-price num">${formatGBP(sc.monthly.price)} <small>/ mo</small></div>
            <div class="season-option-meta num">${formatGBP(sc.monthly.weeklyEquiv)}/wk equiv · ${formatGBP(sc.monthly.dailyEquiv)}/day over ${res.days}d</div>
          </div>`
    : '';

  const annualHtml = sc.annual
    ? `
          <div class="season-option${annualCheaper ? ' is-cheaper' : ''}">
            <div class="season-option-label">${escapeHtml(sc.annual.label)}</div>
            <div class="season-option-price num">${formatGBP(sc.annual.price)} <small>/ yr</small></div>
            <div class="season-option-meta num">${formatGBP(sc.annual.weeklyEquiv)}/wk equiv · ${formatGBP(sc.annual.dailyEquiv)}/day${sc.annual.goldCardEligible ? ' · Gold Card 1/3 off off-peak' : ''}</div>
          </div>`
    : '';

  seasonEl.innerHTML = `
        <div class="season-callout-head">
          <div class="season-callout-title"><span class="pill accent">Season option</span> Season &amp; Flexi Season (${escapeHtml(sc.crs)} · ${escapeHtml(sc.operator)})</div>
          ${badgeHtml}
        </div>
        <div class="season-callout-grid">
          <div class="season-option${sevenCheaper ? ' is-cheaper' : ''}">
            <div class="season-option-label">${escapeHtml(sc.sevenDay.label)}</div>
            <div class="season-option-price num">${formatGBP(sc.sevenDay.weekly)} <small>/ wk</small></div>
            <div class="season-option-meta num">${formatGBP(sc.sevenDay.dailyEquiv)}/day over ${res.days}d</div>
          </div>
          <div class="season-option${flexiCheaper ? ' is-cheaper' : ''}">
            <div class="season-option-label">${escapeHtml(sc.flexi.label)}</div>
            <div class="season-option-price num">${formatGBP(sc.flexi.weeklyEquiv)} <small>/ ${res.days}d</small></div>
            <div class="season-option-meta num">${formatGBP(sc.flexi.perDay)}/day · ${formatGBP(sc.flexi.bundle8)} for 8 days</div>
          </div>${monthlyHtml}${annualHtml}
        </div>
        <p class="season-callout-note">${escapeHtml(sc.notes)}${escapeHtml(zoneAddonText)}${escapeHtml(goldCardNote)}</p>
        ${openHtml}
      `;
}

/**
 * Gentle suggestion (TICK-P09-10): singles on two days can cost more than one open return, which also works if the
 * person goes out one day and comes back another. It saves nothing if they really travel the same way both days.
 */
export function openReturnTipHtml(tip, res) {
  if (!tip) return '';
  const rc = res?.input?.railcard && res.input.railcard !== 'None' ? ` with your ${escapeHtml(res.input.railcard)}` : '';
  return `<div class="season-option open-return-tip">
          <div class="season-option-label">Out one day, back another?</div>
          <div class="season-option-price num">${formatGBP(tip.price)} <small>open return</small></div>
          <div class="season-option-meta">${escapeHtml(tip.ticket)}${rc} costs ${formatGBP(tip.price)}, against ${formatGBP(tip.twoSingles)} for a single each way. The return half is valid on another day, usually within a month. It only saves money if you come back by train; if you travel the same way both days, keep the singles.</div>
        </div>`;
}
