import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  buildLazyLoadErrorHtml,
  loadAndRenderZonesView,
  renderAnomalies,
} from '../public/js/view-secondary.js';

function createMockDom(ids, selectorMap = {}) {
  const elements = new Map();
  for (const id of ids) {
    elements.set(id, { id, innerHTML: '', outerHTML: '', textContent: '' });
  }
  const prevDocument = globalThis.document;
  globalThis.document = {
    getElementById(id) {
      return elements.get(id) || null;
    },
    querySelectorAll(selector) {
      return selectorMap[selector] || [];
    },
  };
  return {
    elements,
    restore() {
      if (prevDocument === undefined) delete globalThis.document;
      else globalThis.document = prevDocument;
    },
  };
}

test('buildLazyLoadErrorHtml escapes labels and includes reload button', () => {
  const html = buildLazyLoadErrorHtml('Failed <script>alert(1)</script> load.');
  assert.match(html, /^<div class="empty-state is-error" role="alert">/);
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('Check your connection, then retry.'));
  assert.ok(html.includes('<button type="button" class="btn compact empty-state-action" data-reload-app>Retry</button>'));
});

test('renderAnomalies logs underlying errors and renders Reload buttons when lazy imports fail', async () => {
  const minedMsgA = { textContent: 'Loading…', outerHTML: '' };
  const minedMsgB = { textContent: 'Loading…', outerHTML: '' };
  const dom = createMockDom(
    ['anomalies-tbody', 'zonal-payg-tbody', 'route-gaps-tbody'],
    { '#view-anomalies .mined-message .empty-state': [minedMsgA, minedMsgB] }
  );

  const logged = [];
  const logger = {
    error(...args) {
      logged.push(args);
    },
  };
  const topErr = new Error('404 Not Found: anomalies-data.58228145.js');
  const minedErr = new Error('404 Not Found: mined-anomalies-data.deadbeef.js');

  try {
    await renderAnomalies(
      { anomaliesCorridor: 'ALL' },
      {
        loadTop: async () => {
          throw topErr;
        },
        loadMined: async () => {
          throw minedErr;
        },
        logger,
      }
    );

    assert.equal(logged.length, 2);
    assert.equal(logged[0][0], 'Failed to load fare anomalies:');
    assert.equal(logged[0][1], topErr);
    assert.equal(logged[1][0], 'Failed to load mined fare anomalies:');
    assert.equal(logged[1][1], minedErr);

    for (const id of ['anomalies-tbody', 'zonal-payg-tbody', 'route-gaps-tbody']) {
      const html = dom.elements.get(id).innerHTML;
      assert.ok(html.includes('data-reload-app'), `${id} should render a Reload button`);
      assert.ok(html.includes('Check your connection, then retry.'));
    }
    for (const msgEl of [minedMsgA, minedMsgB]) {
      assert.ok(msgEl.outerHTML.includes('data-reload-app'), 'mined message should render a Reload button');
      assert.ok(msgEl.outerHTML.includes('Couldn’t load this list.'));
    }
  } finally {
    dom.restore();
  }
});

test('loadAndRenderZonesView logs underlying error and renders Reload button on failure', async () => {
  const dom = createMockDom(['zones-count', 'zones-tbody']);
  const logged = [];
  const logger = {
    error(...args) {
      logged.push(args);
    },
  };
  const err = new Error('404 Not Found: tfl-zones.1234abcd.js');

  try {
    await loadAndRenderZonesView(
      { view: 'zones' },
      {
        loadZones: async () => {
          throw err;
        },
        logger,
      }
    );

    assert.equal(logged.length, 1);
    assert.equal(logged[0][0], 'Failed to load TfL station directory:');
    assert.equal(logged[0][1], err);
    assert.equal(dom.elements.get('zones-count').textContent, 'Unavailable');
    const html = dom.elements.get('zones-tbody').innerHTML;
    assert.ok(html.includes('Couldn’t load the London station list.'));
    assert.ok(html.includes('data-reload-app'));
  } finally {
    dom.restore();
  }
});

test('public/sw.js preserves previous cache across open tabs and activates on SKIP_WAITING', () => {
  const swPath = path.resolve(import.meta.dirname, '..', 'public', 'sw.js');
  const swSource = fs.readFileSync(swPath, 'utf8');

  const installBlock = swSource.match(/addEventListener\('install'[\s\S]*?\n\}\);/);
  assert.ok(installBlock, 'sw.js must define an install listener');
  assert.ok(
    !installBlock[0].includes('skipWaiting'),
    'install listener must not call skipWaiting unconditionally'
  );

  assert.match(swSource, /SKIP_WAITING[\s\S]*self\.skipWaiting\(\)/);
  assert.match(swSource, /clients\.matchAll\(/);
  assert.match(swSource, /caches\.match\(request\)/);
});
