import { ROUTE_META } from './data.js';
import { $, escapeHtml, emptyStateHtml } from './ui-utils.js';

// ---------- Render Route Corridor SVG ----------
export function renderCorridor(result) {
  const container = $('corridor-diagram');
  const { corridor, route, fromStn, toStn } = result;
  const stations = corridor.stations;

  const titleEl = $('corridor-title');
  const overhangLegend = $('legend-overhang');
  overhangLegend.hidden = !corridor.shortStartOverhang;

  if (route === 'MISMATCH') {
    titleEl.textContent = 'Route corridor (select stations on one line)';
    container.innerHTML = emptyStateHtml(`${fromStn.name || fromStn.crs} and ${toStn.name || toStn.crs} are on different lines, so there is no single corridor to draw.`);
    return;
  }

  if (route === 'CROSS') {
    titleEl.textContent =
      fromStn.isNr || toStn.isNr
        ? `London NR & TfL (${fromStn.crs} to ${toStn.crs})`
        : `TfL Zones (${fromStn.crs} to ${toStn.crs})`;
  } else {
    titleEl.textContent =
      ROUTE_META[corridor.route]?.through
        ? `${ROUTE_META[corridor.route].label} through route (${fromStn.crs} to ${toStn.crs})`
        : `${ROUTE_META[corridor.route]?.label || corridor.route} corridor (${fromStn.crs} to ${toStn.crs})`;
  }

  const n = stations.length;
  const w = Math.max(580, n * 58);
  const h = 78;
  const padX = 28;
  const trackY = 38;
  const xOf = (idx) => padX + (idx * (w - padX * 2)) / Math.max(1, n - 1);

  const idxOfOrder = (ord) => stations.findIndex((s) => s.order === ord);
  const stationKey = (s) => (s ? s.id || s.name : '');
  const fromKey = stationKey(fromStn);
  const toKey = stationKey(toStn);
  const idxOfStation = (stn) => {
    const key = stationKey(stn);
    const byId = stations.findIndex((s) => stationKey(s) === key);
    return byId >= 0 ? byId : idxOfOrder(stn.order);
  };
  const fromIdx = idxOfStation(fromStn);
  const toIdx = idxOfStation(toStn);
  const loIdx = fromIdx >= 0 && toIdx >= 0 ? Math.min(fromIdx, toIdx) : idxOfOrder(corridor.lowOrder);
  const hiIdx = fromIdx >= 0 && toIdx >= 0 ? Math.max(fromIdx, toIdx) : idxOfOrder(corridor.highOrder);
  const oysterIdx = corridor.oysterLastOrder == null ? -1 : idxOfOrder(corridor.oysterLastOrder);
  const contactlessIdx = corridor.contactlessLastOrder == null ? -1 : idxOfOrder(corridor.contactlessLastOrder);

  const parts = [];
  parts.push(
    `<svg class="corridor-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${escapeHtml(
      corridor.route
    )} station corridor from ${escapeHtml(stations[0].name)} to ${escapeHtml(stations[n - 1].name)}">`
  );

  // Base neutral track
  parts.push(
    `<line x1="${xOf(0)}" x2="${xOf(n - 1)}" y1="${trackY}" y2="${trackY}" class="cor-track"/>`
  );

  // Short-start overhang (dashed blue beyond user's outer stop)
  if (corridor.shortStartOverhang) {
    const ohStart = idxOfOrder(corridor.shortStartOverhang.fromOrder);
    const ohEnd = idxOfOrder(corridor.shortStartOverhang.toOrder);
    if (ohStart >= 0 && ohEnd >= 0) {
      parts.push(
        `<line x1="${xOf(ohStart)}" x2="${xOf(ohEnd)}" y1="${trackY}" y2="${trackY}" class="cor-overhang"/>`
      );
    }
  }

  // Active journey span in British Rail Blue
  if (loIdx >= 0 && hiIdx >= 0 && loIdx !== hiIdx) {
    parts.push(
      `<line class="cor-span" x1="${xOf(loIdx)}" x2="${xOf(hiIdx)}" y1="${trackY}" y2="${trackY}" style="--len:${Math.ceil(xOf(hiIdx) - xOf(loIdx))}"/>`
    );
  }

  // Oyster & Contactless boundary markers
  if (oysterIdx >= 0 && oysterIdx < n - 1) {
    const bx = (xOf(oysterIdx) + xOf(oysterIdx + 1)) / 2;
    parts.push(`<line x1="${bx}" x2="${bx}" y1="14" y2="54" class="cor-boundary"/>`);
    parts.push(
      `<text class="cor-boundary-label" x="${bx}" y="11" text-anchor="middle">${
        oysterIdx === contactlessIdx ? 'Oyster & Contactless limit' : 'Oyster limit'
      }</text>`
    );
  }
  if (contactlessIdx >= 0 && contactlessIdx < n - 1 && contactlessIdx !== oysterIdx) {
    const bx = (xOf(contactlessIdx) + xOf(contactlessIdx + 1)) / 2;
    parts.push(`<line x1="${bx}" x2="${bx}" y1="14" y2="54" class="cor-boundary"/>`);
    parts.push(
      `<text class="cor-boundary-label" x="${bx}" y="11" text-anchor="middle">Contactless limit</text>`
    );
  }

  // Station dots & CRS labels
  stations.forEach((s, i) => {
    const cx = xOf(i);
    const key = stationKey(s);
    const isEndpoint =
      (loIdx >= 0 && i === loIdx) ||
      (hiIdx >= 0 && i === hiIdx) ||
      key === fromKey ||
      key === toKey;
    const isBetween = loIdx >= 0 && hiIdx >= 0 && i > loIdx && i < hiIdx;
    const isOverhangEnd = corridor.shortStartOverhang && s.order === corridor.shortStartOverhang.toOrder;

    const r = isEndpoint ? 6 : isOverhangEnd ? 4.5 : 3.5;
    const stopClass = isEndpoint ? ' is-end' : isOverhangEnd ? ' is-overhang' : isBetween ? ' is-between' : '';
    const paygStatus = s.oysterValid
      ? 'Oyster & Contactless'
      : s.contactlessValid
        ? 'Contactless only'
        : 'Paper / e-ticket only';

    parts.push(
      `<g class="cor-stop cor-stop-btn${stopClass}" style="--i:${i}" tabindex="0" role="button" data-cor-station="${escapeHtml(
        key
      )}" aria-label="${escapeHtml(`${s.name} (${s.crs}), ${paygStatus}`)}"><title>${escapeHtml(s.name)} (${escapeHtml(
        s.crs
      )}) · ${escapeHtml(paygStatus)}</title>`
    );
    parts.push(`<circle cx="${cx}" cy="${trackY}" r="${r}"/>`);
    parts.push(
      `<text class="cor-crs" x="${cx}" y="63" text-anchor="middle">${escapeHtml(s.crs)}</text>`
    );
    parts.push(`</g>`);
  });

  parts.push('</svg>');
  container.innerHTML = parts.join('');
}
