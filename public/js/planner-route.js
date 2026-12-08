/**
 * Expandable "Called at / Calling at" service route diagram for the planner.
 * Shows calling points and a live train-position marker along the route line.
 */
import { buildServiceRoute, locateTrain } from './line-patterns.js';
import { escapeHtml } from './ui-utils.js';

const TRAIN_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path fill="currentColor" d="M4 1.5h8A2.5 2.5 0 0 1 14.5 4v6.5a2 2 0 0 1-1.6 2l1.3 1.8h-1.6l-1.2-1.7H4.6l-1.2 1.7H1.8l1.3-1.8a2 2 0 0 1-1.6-2V4A2.5 2.5 0 0 1 4 1.5Zm-.5 3V8h9V4.5h-9ZM4.5 10a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm7 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z"/></svg>';

function londonNowMinutes() {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const h = Number(parts.find((x) => x.type === 'hour')?.value) % 24;
    const m = Number(parts.find((x) => x.type === 'minute')?.value);
    if (Number.isFinite(h) && Number.isFinite(m)) return h * 60 + m;
  } catch {
    // fall through
  }
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

function stopNames(list, max) {
  const names = list.map((s) => s.name);
  if (names.length <= max) return names.join(', ');
  return `${names.slice(0, max).join(', ')} +${names.length - max} more`;
}

export function routeDiagram(svc, { isLive, alsoBoard = [] } = {}) {
  const stops = buildServiceRoute(svc);
  const prev = stops.filter((s) => s.role === 'previous');
  const destIdx = stops.findIndex((s) => s.role === 'destination');
  const toDest = stops.filter((s, i) => s.role !== 'previous' && s.role !== 'origin' && (destIdx < 0 || i <= destIdx));
  if (!prev.length && toDest.length <= 1 && stops.length <= 2) {
    // Only the destination is known: nothing worth expanding.
    return null;
  }

  const position = svc.isCancelled ? { state: 'unknown', index: -1, fraction: 0, label: '' } : locateTrain(stops, londonNowMinutes());
  const sourceNote = isLive && !svc.isTimetableEstimate ? 'Live Darwin calling points' : 'Timetable estimate (typical stopping pattern)';
  const finalName = svc.finalDestinationName || stops[stops.length - 1]?.name || '';
  const startName = svc.originOfService || stops[0]?.name || '';

  const summaryParts = [];
  if (toDest.length) {
    summaryParts.push(`<span class="planner-route-key">Calling at</span> ${escapeHtml(stopNames(toDest, 4))}`);
  }
  if (prev.length) {
    summaryParts.push(`<span class="planner-route-key">Called at</span> ${escapeHtml(stopNames(prev.slice(-3).reverse(), 3))}${prev.length > 3 ? ' …' : ''}`);
  }
  const posPill = position.label && !['unknown', 'not-started'].includes(position.state)
    ? `<span class="pill ${position.state === 'finished' ? 'neutral' : 'accent'} planner-route-pos">${escapeHtml(position.label)}</span>`
    : '';

  const items = stops
    .map((s, i) => {
      const passed = position.state !== 'unknown' && position.state !== 'not-started' && i <= position.index && !(position.state === 'at' && i === position.index);
      const afterDest = destIdx >= 0 && i > destIdx;
      const classes = [
        'route-stop',
        `is-${s.role}`,
        passed ? 'is-passed' : '',
        afterDest ? 'is-beyond' : '',
        s.isCancelled ? 'is-cancelled' : '',
        alsoBoard.includes(String(s.crs || '').toUpperCase()) ? 'is-alt-board' : '',
      ].filter(Boolean).join(' ');

      let tag = '';
      if (s.role === 'origin') tag = 'Board here';
      else if (alsoBoard.includes(String(s.crs || '').toUpperCase())) tag = 'Or board here';
      else if (s.role === 'destination') tag = 'Alight';
      else if (s.role === 'previous') tag = s.hasActual ? 'Called' : '';
      if (s.isCancelled) tag = 'Cancelled';

      const timeDiff = s.st && s.displayTime && s.displayTime !== s.st
        ? `<span class="route-time-was">${escapeHtml(s.st)}</span>`
        : '';

      let marker = '';
      if (position.index === i && position.state !== 'unknown') {
        const frac = position.state === 'between' ? position.fraction : 0;
        const where = position.state === 'between' ? 'is-moving' : 'is-stopped';
        marker = `<span class="route-train ${where}" style="--route-frac:${frac.toFixed(2)}" title="${escapeHtml(position.label)}">${TRAIN_ICON}</span>`;
      }

      return `
        <li class="${classes}">
          <span class="route-time num">${escapeHtml(s.displayTime || '')}${timeDiff}</span>
          <span class="route-node" aria-hidden="true"></span>
          <span class="route-name">${escapeHtml(s.name)}${s.crs ? ` <span class="route-crs">${escapeHtml(s.crs)}</span>` : ''}</span>
          ${tag ? `<span class="route-tag">${escapeHtml(tag)}</span>` : ''}
          ${marker}
        </li>
      `;
    })
    .join('');

  return {
    summaryHtml: summaryParts.join(' <span class="planner-route-sep">·</span> '),
    posPill,
    bodyHtml: `
      <div class="planner-route-body">
        <p class="planner-route-meta">
          ${svc.routeLabel ? `<strong>${escapeHtml(svc.routeLabel)}</strong> · ` : ''}${escapeHtml(startName)} to ${escapeHtml(finalName)} · ${escapeHtml(sourceNote)}
        </p>
        <ol class="route-line" aria-label="Stops for the ${escapeHtml(svc.std || '')} from ${escapeHtml(svc.originName || svc.originCrs)}">
          ${items}
        </ol>
      </div>
    `,
  };
}

export function renderRouteRow(svc, { isLive, alsoBoard = [], colspan = 7, expanded = false }) {
  const diagram = routeDiagram(svc, { isLive, alsoBoard });
  if (!diagram) return '';
  return `
    <tr class="planner-route-row${svc.isCancelled ? ' is-cancelled' : ''}">
      <td colspan="${colspan}">
        <details class="planner-route" data-route-service="${escapeHtml(svc.serviceId)}"${expanded ? ' open' : ''}>
          <summary>
            <span class="planner-route-summary">${diagram.summaryHtml}</span>
            ${diagram.posPill}
          </summary>
          ${diagram.bodyHtml}
        </details>
      </td>
    </tr>
  `;
}
