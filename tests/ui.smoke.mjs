import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { canonicalSpaPath, isSpaPagePath } from '../src/spa-routes.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const CSP_HEADER =
  "default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; media-src 'none'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      if (reqUrl.pathname === '/api/departures') {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Security-Policy': CSP_HEADER,
          'Cache-Control': 'no-store',
        });
        res.end(
          JSON.stringify({
            ok: false,
            mode: 'unconfigured',
            error: 'Offline static smoke server',
          })
        );
        return;
      }

      const canonical = canonicalSpaPath(reqUrl.pathname);
      if (canonical) {
        res.writeHead(301, { Location: `${canonical}${reqUrl.search}` });
        res.end();
        return;
      }
      let relPath = (reqUrl.pathname === '/' || isSpaPagePath(reqUrl.pathname))
        ? 'index.html'
        : reqUrl.pathname.replace(/^\/+/, '');
      // Like Cloudflare Static Assets: /why-this-price serves why-this-price.html
      if (relPath && !path.extname(relPath) && fs.existsSync(path.join(rootDir, `${relPath}.html`))) relPath += '.html';
      const fullPath = path.resolve(rootDir, decodeURIComponent(relPath));
      if (!fullPath.startsWith(rootDir + path.sep) && fullPath !== rootDir) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      fs.readFile(fullPath, (err, data) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not found');
          return;
        }
        const ext = path.extname(fullPath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Content-Security-Policy': CSP_HEADER,
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(data);
      });
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        origin: `http://127.0.0.1:${addr.port}`,
      });
    });
  });
}

function findBrowserBinary() {
  const checked = [];
  const candidates = [
    process.env.CHROME_BIN,
    process.env.EDGE_BIN,
    process.env.BROWSER_BIN,
  ].filter(Boolean);

  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    candidates.push(
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      path.join(localAppData, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe')
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium'
    );
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge',
      '/snap/bin/chromium'
    );
  }

  for (const candidate of candidates) {
    checked.push(candidate);
    if (fs.existsSync(candidate)) return { binary: candidate, checked };
  }

  const lookupCmd = process.platform === 'win32' ? 'where' : 'which';
  for (const name of ['google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge', 'msedge', 'chrome']) {
    checked.push(`${lookupCmd}:${name}`);
    try {
      const out = execFileSync(lookupCmd, [name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      const first = out.split(/\r?\n/).find((l) => l.trim());
      if (first && fs.existsSync(first.trim())) return { binary: first.trim(), checked };
    } catch {
      // Continue checking remaining browser names
    }
  }

  return { binary: null, checked };
}

function launchBrowser(binary, userDataDir) {
  const args = [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-default-apps',
    '--disable-extensions',
    '--disable-sync',
    '--metrics-recording-only',
    '--mute-audio',
    '--window-size=1280,900',
    ...(process.platform === 'linux' ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
    'about:blank',
  ];

  const child = spawn(binary, args, {
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const wsPromise = new Promise((resolve, reject) => {
    let stderr = '';
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for DevTools endpoint from ${binary}. stderr:\n${stderr}`));
    }, 15000);

    const onData = (chunk) => {
      stderr += chunk.toString('utf8');
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        child.stderr.off('data', onData);
        resolve(match[1]);
      }
    };

    child.stderr.on('data', onData);
    child.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Browser exited early with code ${code}. stderr:\n${stderr}`));
    });
  });

  return { child, wsPromise };
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onError = (err) => {
        cleanup();
        reject(err?.error || new Error('WebSocket connection error'));
      };
      const cleanup = () => {
        this.ws.removeEventListener('open', onOpen);
        this.ws.removeEventListener('error', onError);
      };
      this.ws.addEventListener('open', onOpen);
      this.ws.addEventListener('error', onError);
    });

    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id) {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        if (msg.error) entry.reject(new Error(`CDP ${entry.method}: ${msg.error.message}`));
        else entry.resolve(msg.result);
        return;
      }
      if (msg.method) {
        const handlers = this.listeners.get(msg.method);
        if (handlers) {
          for (const fn of handlers) fn(msg.params);
        }
      }
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(fn);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression: `(async () => { const __v = (${expression}); return typeof __v === 'function' ? await __v() : await __v; })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      const desc =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.text ||
        'Runtime.evaluate exception';
      throw new Error(desc);
    }
    return res.result?.value;
  }

  async waitFor(fnExpr, { timeoutMs = 8000, label = 'condition' } = {}) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const value = await this.evaluate(fnExpr);
      if (value) return value;
      await new Promise((r) => setTimeout(r, 40));
    }
    throw new Error(`Timed out after ${timeoutMs}ms waiting for ${label}`);
  }

  async navigate(url) {
    let handler;
    const loadDone = new Promise((resolve) => {
      handler = () => {
        this.listeners.get('Page.loadEventFired')?.delete(handler);
        resolve();
      };
      this.on('Page.loadEventFired', handler);
    });
    const navResult = await this.send('Page.navigate', { url });
    if (!navResult?.loaderId) {
      this.listeners.get('Page.loadEventFired')?.delete(handler);
      return;
    }
    let timer;
    try {
      await Promise.race([
        loadDone,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(`Timed out loading ${url}`)), 10000);
        }),
      ]);
    } finally {
      clearTimeout(timer);
      this.listeners.get('Page.loadEventFired')?.delete(handler);
    }
  }

  async reload() {
    const loadDone = new Promise((resolve) => {
      const handler = () => {
        this.listeners.get('Page.loadEventFired')?.delete(handler);
        resolve();
      };
      this.on('Page.loadEventFired', handler);
    });
    await this.send('Page.reload', {});
    await Promise.race([
      loadDone,
      new Promise((_, reject) => setTimeout(() => reject(new Error('Timed out reloading page')), 10000)),
    ]);
  }

  async setViewport(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile,
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // Ignore close errors
    }
  }
}

async function getPageWsUrl(browserWsUrl) {
  const origin = browserWsUrl.replace(/^ws:\/\//, 'http://').replace(/\/devtools\/browser\/.*$/, '');
  const res = await fetch(`${origin}/json/list`);
  const targets = await res.json();
  const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  if (!page) throw new Error(`No page target found in ${JSON.stringify(targets)}`);
  return page.webSocketDebuggerUrl;
}

function isAllowedNetworkUrl(rawUrl) {
  if (!/^https?:\/\//i.test(rawUrl)) return true;
  const { hostname } = new URL(rawUrl);
  return hostname === '127.0.0.1' || hostname === 'localhost';
}

async function waitForAppBoot(cdp) {
  await cdp.waitFor(
    `() => Boolean(
      document.querySelector('#in-from option') &&
      document.querySelector('#in-to option') &&
      document.querySelector('#view-calculator')
    )`,
    { label: 'app boot controls' }
  );
}

async function run() {
  const suiteStart = performance.now();
  const { binary, checked } = findBrowserBinary();
  if (!binary) {
    console.error(`UI smoke tests BLOCKED: no Edge/Chrome/Chromium binary found. Checked: ${checked.join(', ')}`);
    process.exit(1);
  }

  const { server, origin } = await startStaticServer(PUBLIC_DIR);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ticket-tapper-ui-'));
  let child = null;
  let cdp = null;

  const consoleErrors = [];
  const pageErrors = [];
  const thirdPartyRequests = [];

  const assertCleanRuntime = (stepName) => {
    assert.deepEqual(pageErrors, [], `[${stepName}] Uncaught pageerror(s): ${pageErrors.join(' | ')}`);
    assert.deepEqual(consoleErrors, [], `[${stepName}] console.error(s): ${consoleErrors.join(' | ')}`);
    assert.deepEqual(
      thirdPartyRequests,
      [],
      `[${stepName}] Third-party network request(s): ${thirdPartyRequests.join(' | ')}`
    );
  };

  try {
    const launched = launchBrowser(binary, userDataDir);
    child = launched.child;
    const browserWsUrl = await launched.wsPromise;
    const pageWsUrl = await getPageWsUrl(browserWsUrl);

    cdp = new CdpClient(pageWsUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.setViewport(1280, 900, false);

    cdp.on('Runtime.consoleAPICalled', (params) => {
      if (params.type === 'error') {
        const text = (params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        consoleErrors.push(text || 'console.error');
      }
    });
    cdp.on('Runtime.exceptionThrown', (params) => {
      const d = params.exceptionDetails;
      pageErrors.push(d?.exception?.description || d?.text || 'Uncaught exception');
    });
    cdp.on('Network.requestWillBeSent', (params) => {
      const url = params?.request?.url;
      if (url && !isAllowedNetworkUrl(url)) thirdPartyRequests.push(url);
    });

    const runScenario = async (name, fn) => {
      const t0 = performance.now();
      await fn();
      assertCleanRuntime(name);
      const ms = (performance.now() - t0).toFixed(0);
      console.log(`PASS ${name} (${ms} ms)`);
    };

    // Scenario 1: Landing state -> pick stations -> submit -> KPIs, strategies, corridor SVG
    await runScenario('1. Landing state, station selection, submit & corridor render', async () => {
      await cdp.navigate(`${origin}/`);
      await waitForAppBoot(cdp);

      const landing = await cdp.evaluate(`() => ({
        searched: document.getElementById('view-calculator').dataset.searched,
        resultsHidden: document.getElementById('search-results-region').hidden,
        actionsHidden: document.getElementById('calc-title-actions').hidden,
        quickPicksHidden: document.getElementById('calc-quick-picks').hidden,
        optionsOpen: document.getElementById('calc-options-disclosure')?.open,
        formatInOptions: Boolean(document.querySelector('#calc-options-disclosure #in-format')),
        fromVal: document.getElementById('in-from').value,
        toVal: document.getElementById('in-to').value,
        submitDisabled: document.getElementById('btn-search-fares').disabled,
        journeyDisabled: document.getElementById('btn-compare-journey')?.disabled,
        daysBadge: document.getElementById('days-value-badge')?.textContent?.trim() || '',
        winVal: document.getElementById('in-window')?.value || '',
        winHint: document.getElementById('window-hint')?.textContent?.trim() || '',
      })`);
      assert.equal(landing.searched, 'false');
      assert.equal(landing.resultsHidden, true);
      assert.equal(landing.actionsHidden, true);
      assert.equal(landing.quickPicksHidden, false);
      assert.equal(landing.optionsOpen, false, '#calc-options-disclosure should start collapsed for a clean search-engine landing');
      assert.equal(landing.formatInOptions, true, '#in-format (Ticket type) should live inside #calc-options-disclosure');
      assert.equal(landing.fromVal, '');
      assert.equal(landing.toVal, '');
      assert.equal(landing.submitDisabled, true, '#btn-search-fares should be disabled until both stations are selected');
      assert.equal(landing.journeyDisabled, true, '#btn-compare-journey should be disabled until both stations are selected');
      assert.equal(landing.daysBadge, '1 day');
      assert.equal(landing.winVal, 'Now');
      assert.match(landing.winHint, /^Now:\s+/);

      // Journey options summary bar must be visible on desktop and show window + journey type
      const optSummary = await cdp.evaluate(`() => {
        const s = document.querySelector('#calc-options-disclosure > .calc-options-summary');
        const style = s ? getComputedStyle(s) : null;
        const rect = s ? s.getBoundingClientRect() : null;
        return {
          display: style?.display || '',
          height: Math.round(rect?.height || 0),
          text: (s?.textContent || '').trim(),
        };
      }`);
      assert.notEqual(optSummary.display, 'none', 'Journey options summary bar must be visible on desktop');
      assert.ok(optSummary.height >= 24, `Expected visible summary bar height >= 24px, got ${optSummary.height}`);
      assert.match(optSummary.text, /Now/);
      assert.match(optSummary.text, /Return/);

      // Dropdown in #picker-from must paint above #calc-quick-picks-wrap / #calc-recent-wrap
      await cdp.evaluate(`() => {
        const input = document.querySelector('#picker-from input[role="combobox"]');
        input.focus();
        input.value = 'pu';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }`);
      await cdp.waitFor(
        `() => document.querySelectorAll('#picker-from [role="option"]').length >= 2`,
        { label: 'picker-from dropdown options for pu' }
      );
      const dropLayer = await cdp.evaluate(`() => {
        const box = document.querySelector('#picker-from .quick-zone-box');
        const rect = box.getBoundingClientRect();
        const cx = Math.round(rect.left + rect.width / 2);
        const cy = Math.round(Math.min(rect.bottom - 12, window.innerHeight - 8));
        const hit = document.elementFromPoint(cx, cy);
        const ok = Boolean(hit && box.contains(hit));
        const hitDesc = hit ? \`\${hit.tagName}.\${hit.className}\` : 'null';
        document.querySelector('#picker-from input[role="combobox"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return { ok, hitDesc, boxBottom: Math.round(rect.bottom) };
      }`);
      assert.equal(dropLayer.ok, true, `Expected dropdown to be topmost at its bottom edge, hit ${dropLayer.hitDesc}`);

      await cdp.evaluate(`() => {
        const setSelect = (id, value) => {
          const el = document.getElementById(id);
          el.value = value;
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        setSelect('in-from', 'Hemel Hempstead');
        setSelect('in-to', 'London Euston');
      }`);
      const submitEnabled = await cdp.evaluate(`() => !document.getElementById('btn-search-fares').disabled && !document.getElementById('btn-compare-journey').disabled`);
      assert.equal(submitEnabled, true, 'Both #btn-search-fares and #btn-compare-journey should enable once both stations are selected');
      await cdp.evaluate(`() => document.getElementById('calc-search-form').requestSubmit()`);

      const searched = await cdp.waitFor(`() => {
        const v = document.getElementById('view-calculator');
        if (v.dataset.searched !== 'true') return null;
        const winVal = document.getElementById('kpi-win-val')?.textContent || '';
        if (!winVal.includes('£')) return null;
        return {
          searched: v.dataset.searched,
          resultsHidden: document.getElementById('search-results-region').hidden,
          actionsHidden: document.getElementById('calc-title-actions').hidden,
          winVal,
          strategyRows: document.querySelectorAll('#strategies-tbody tr').length,
          svgCount: document.querySelectorAll('#corridor-diagram svg.corridor-svg').length,
        };
      }`, { label: 'calculator search results' });

      assert.equal(searched.searched, 'true');
      assert.equal(searched.resultsHidden, false);
      assert.equal(searched.actionsHidden, false);
      assert.equal(searched.strategyRows, 4);
      assert.equal(searched.svgCount, 1);
    });

    // Scenario 2: Deep-link URL hash restoration & live URL sync on input change
    await runScenario('2. Deep-link URL hash restoration & live URL sync', async () => {
      const deepHash = '#calculator?from=MKC&to=EUS&rc=Network%20Railcard&fmt=digital&noss=1&sf=1';
      await cdp.navigate('about:blank');
      await cdp.navigate(`${origin}/${deepHash}`);
      await cdp.waitFor(
        `() => document.getElementById('view-calculator')?.dataset.searched === 'true' &&
               document.getElementById('in-from')?.value === 'Milton Keynes Central'`,
        { label: 'deep-link hash restoration' }
      );

      const restored = await cdp.evaluate(`() => ({
        from: document.getElementById('in-from').value,
        to: document.getElementById('in-to').value,
        rc: document.getElementById('in-railcard').value,
        fmt: document.getElementById('in-format').value,
        noss: document.getElementById('in-short-start').value,
        sf: document.getElementById('in-step-free').value,
        winVal: document.getElementById('kpi-win-val').textContent,
        meta: document.getElementById('strategies-meta').textContent,
      })`);
      assert.equal(restored.from, 'Milton Keynes Central');
      assert.equal(restored.to, 'London Euston');
      assert.equal(restored.rc, 'Network Railcard');
      assert.equal(restored.fmt, 'digital');
      assert.equal(restored.noss, 'avoid');
      assert.equal(restored.sf, 'step-free');
      assert.match(restored.winVal, /£/);
      assert.match(restored.meta, /Network Railcard/);

      const syncedLoc = await cdp.evaluate(`() => {
        const winEl = document.getElementById('in-window');
        winEl.value = 'Weekday Off-Peak';
        winEl.dispatchEvent(new Event('change', { bubbles: true }));
        return { pathname: window.location.pathname, search: window.location.search, hash: window.location.hash };
      }`);
      assert.equal(syncedLoc.pathname, '/calculator');
      assert.equal(syncedLoc.hash, '');
      const params = new URLSearchParams(syncedLoc.search);
      assert.equal(params.get('from'), 'MKC');
      assert.equal(params.get('to'), 'EUS');
      assert.equal(params.get('rc'), 'Network Railcard');
      assert.equal(params.get('win'), 'Weekday Off-Peak');
      assert.equal(params.get('fmt'), 'digital');
      assert.equal(params.get('noss'), '1');
      assert.equal(params.get('sf'), '1');
    });

    // Scenario 3: Save/remove favourite route in localStorage & reload persistence
    await runScenario('3. Favourite route localStorage save/remove & reload persistence', async () => {
      await cdp.evaluate(`() => {
        localStorage.removeItem('ticket-tapper-saved-routes:v1');
        localStorage.removeItem('br-ticket-saved-routes:v1');
      }`);
      await cdp.reload();
      await cdp.waitFor(
        `() => document.getElementById('view-calculator')?.dataset.searched === 'true' &&
               document.getElementById('btn-favourite')?.getAttribute('aria-pressed') === 'false'`,
        { label: 'clean favourite state' }
      );

      await cdp.evaluate(`() => document.getElementById('btn-favourite').click()`);
      const afterSave = await cdp.evaluate(`() => ({
        pressed: document.getElementById('btn-favourite').getAttribute('aria-pressed'),
        savedButtons: document.querySelectorAll('#preset-list button[data-saved-route]').length,
        stored: JSON.parse(localStorage.getItem('ticket-tapper-saved-routes:v1') || '[]'),
      })`);
      assert.equal(afterSave.pressed, 'true');
      assert.equal(afterSave.savedButtons, 1);
      assert.equal(afterSave.stored.length, 1);

      await cdp.navigate(`${origin}/`);
      await waitForAppBoot(cdp);
      const afterReload = await cdp.evaluate(`() => ({
        savedButtons: document.querySelectorAll('#preset-list button[data-saved-route]').length,
        label: document.querySelector('#preset-list button[data-saved-route] .preset-title')?.textContent || '',
      })`);
      assert.equal(afterReload.savedButtons, 1);
      assert.match(afterReload.label, /Milton Keynes Central/);

      await cdp.evaluate(`() => document.querySelector('#preset-list button[data-remove-route]').click()`);
      const afterRemove = await cdp.evaluate(`() => ({
        savedButtons: document.querySelectorAll('#preset-list button[data-saved-route]').length,
        starterButtons: document.querySelectorAll('#preset-list button[data-starter-preset]').length,
        stored: JSON.parse(localStorage.getItem('ticket-tapper-saved-routes:v1') || '[]'),
      })`);
      assert.equal(afterRemove.savedButtons, 0);
      assert.ok(afterRemove.starterButtons > 0, 'Starter presets should return after removing last saved route');
      assert.equal(afterRemove.stored.length, 0);

      await cdp.reload();
      await waitForAppBoot(cdp);
      const afterSecondReload = await cdp.evaluate(`() => ({
        savedButtons: document.querySelectorAll('#preset-list button[data-saved-route]').length,
        stored: JSON.parse(localStorage.getItem('ticket-tapper-saved-routes:v1') || '[]'),
      })`);
      assert.equal(afterSecondReload.savedButtons, 0);
      assert.equal(afterSecondReload.stored.length, 0);
    });

    // Scenario 4: All views navigation, lazy tables, history back/forward, TICK-P03-05
    await runScenario('4. All views navigation, lazy tables, history & TICK-P03-05 context links', async () => {
      const clickNav = async (view) => {
        await cdp.evaluate(`() => document.querySelector('.nav-item[data-view="${view}"]').click()`);
        await cdp.waitFor(
          `() => {
            const p = document.querySelector('[data-view-panel="${view}"]');
            return p && p.hidden === false;
          }`,
          { label: `view ${view} visible` }
        );
      };

      await clickNav('planner');
      const plannerStats = await cdp.waitFor(`() => {
        const rows = document.querySelectorAll('#planner-departures-tbody tr').length;
        const q = document.getElementById('planner-card-quickest')?.textContent?.trim() || '';
        return rows > 0 && q.length > 0 ? { rows, qLen: q.length } : null;
      }`, { label: 'planner departures table' });
      assert.ok(plannerStats.rows > 0);

      await clickNav('calculator');
      await cdp.evaluate(`() => {
        const details = document.getElementById('calc-cross-london-tools');
        if (details) details.open = true;
      }`);
      const crossStats = await cdp.waitFor(`() => {
        const fast = document.getElementById('pathfinder-card-fastest')?.textContent?.trim() || '';
        const cheap = document.getElementById('pathfinder-card-cheapest')?.textContent?.trim() || '';
        return fast.length > 0 && cheap.length > 0 ? { fastLen: fast.length, cheapLen: cheap.length } : null;
      }`, { label: 'merged cross-london pathfinder cards inside calculator' });
      assert.ok(crossStats.fastLen > 0 && crossStats.cheapLen > 0);

      // Verify pathfinder station selector dropdown width & no horizontal overflow
      const pfDrop = await cdp.evaluate(`() => {
        const wrap = document.getElementById('pathfinder-from')?.closest('.station-picker');
        const btn = wrap?.querySelector('.icon-btn');
        if (!wrap || !btn) return null;
        btn.click();
        const input = wrap.querySelector('input[role="combobox"]');
        input.value = 'Stratford';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        const box = wrap.querySelector('.quick-zone-box');
        const list = wrap.querySelector('.quick-zone-results');
        const rect = box?.getBoundingClientRect();
        const out = {
          width: Math.round(rect?.width || 0),
          scrollWidth: list?.scrollWidth || 0,
          clientWidth: list?.clientWidth || 0,
        };
        btn.click();
        return out;
      }`);
      assert.ok(pfDrop && pfDrop.width >= 280, `Expected pathfinder dropdown width >= 280px, got ${JSON.stringify(pfDrop)}`);
      assert.ok(pfDrop.scrollWidth <= pfDrop.clientWidth + 1, `Expected no horizontal overflow in pathfinder dropdown, got ${JSON.stringify(pfDrop)}`);

      await clickNav('anomalies');
      const anomaliesStats = await cdp.waitFor(`() => {
        const topRows = [...document.querySelectorAll('#anomalies-tbody tr')];
        const minedRows = [...document.querySelectorAll('#mined-short-starts-tbody tr')];
        const loadedTop = topRows.some((r) => !r.textContent.includes('Loading'));
        const loadedMined = minedRows.some((r) => !r.textContent.includes('Loading'));
        return loadedTop && loadedMined ? { topCount: topRows.length, minedCount: minedRows.length } : null;
      }`, { label: 'lazy-loaded anomalies tables' });
      assert.ok(anomaliesStats.topCount > 0 && anomaliesStats.minedCount > 0);
      const anomalyTabs = await cdp.waitFor(`() => {
        const shown = () => [...document.querySelectorAll('#view-anomalies [role="tabpanel"]')].filter((p) => !p.hidden).map((p) => p.id);
        const first = shown();
        document.getElementById('anomaly-tab-splits').click();
        return { first, second: shown(), note: !document.getElementById('mined-footnote').hidden };
      }`, { label: 'anomaly tabs' });
      assert.deepEqual(anomalyTabs, { first: ['anomaly-panel-savings'], second: ['anomaly-panel-splits'], note: true });

      await clickNav('fares');
      const faresCount = await cdp.waitFor(
        `() => document.querySelectorAll('#fares-tbody tr').length`,
        { label: 'fares table rows' }
      );
      assert.ok(faresCount > 0 && faresCount <= 50, `expected <= 50 initial fares rows, got ${faresCount}`);
      const afterMore = await cdp.evaluate(`() => {
        const btn = document.getElementById('btn-fares-more');
        if (!btn || btn.closest('#fares-more-row')?.hidden) return { hadMore: false, count: document.querySelectorAll('#fares-tbody tr').length };
        btn.click();
        return { hadMore: true, count: document.querySelectorAll('#fares-tbody tr').length };
      }`);
      if (afterMore.hadMore) {
        assert.ok(afterMore.count > faresCount, `expected more rows after clicking Show more (${afterMore.count} vs ${faresCount})`);
      }

      await clickNav('stations');
      const stationsStats = await cdp.waitFor(`() => {
        const rows = document.querySelectorAll('#stations-tbody tr').length;
        const svgs = document.querySelectorAll('#stations-cap-chart svg').length;
        return rows > 0 && svgs > 0 ? { rows, svgs } : null;
      }`, { label: 'stations table and chart' });
      assert.ok(stationsStats.rows > 0 && stationsStats.svgs === 1);

      await clickNav('zones');
      const zonesStats = await cdp.waitFor(`() => {
        const rows = [...document.querySelectorAll('#zones-tbody tr')];
        const loaded = rows.length > 0 && !rows[0].textContent.includes('Loading');
        const chart = document.querySelectorAll('#zones-dist-chart svg').length;
        const countText = document.getElementById('zones-count')?.textContent || '';
        return loaded && chart > 0 ? { rows: rows.length, countText } : null;
      }`, { label: 'lazy-loaded zones table and chart' });
      assert.ok(zonesStats.rows > 0);
      const zonesTotalMatch = zonesStats.countText.match(/\b(\d{3,4})\b/);
      assert.ok(zonesTotalMatch && Number(zonesTotalMatch[1]) >= 663, `Expected >= 663 TfL stations, got "${zonesStats.countText}"`);

      // Back / Forward history check (stations <-> zones)
      await cdp.evaluate(`() => history.back()`);
      await cdp.waitFor(
        `() => window.location.pathname === '/stations' && document.getElementById('view-stations').hidden === false`,
        { label: 'history.back() to stations' }
      );
      await cdp.evaluate(`() => history.forward()`);
      await cdp.waitFor(
        `() => window.location.pathname === '/zones' && document.getElementById('view-zones').hidden === false`,
        { label: 'history.forward() to zones' }
      );

      // Navigate to benchmark view (via clean path URL)
      await cdp.navigate(`${origin}/benchmark`);
      await waitForAppBoot(cdp);
      const benchmarkStats = await cdp.waitFor(`() => {
        const panel = document.getElementById('view-benchmark');
        if (!panel || panel.hidden) return null;
        const base = document.querySelectorAll('#mkc-baselines-tbody tr').length;
        const comp = document.querySelectorAll('#mkc-comparisons-tbody tr').length;
        return base > 0 && comp > 0 ? { base, comp } : null;
      }`, { label: 'benchmark tables' });
      assert.ok(benchmarkStats.base > 0 && benchmarkStats.comp > 0);

      // Return to calculator and verify TICK-P03-05
      await clickNav('calculator');

      // TICK-P03-05 (a): TfL Zone 5 -> Bushey
      await cdp.evaluate(`() => {
        const setSelect = (id, value) => {
          const el = document.getElementById(id);
          el.value = value;
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        setSelect('in-from', 'TfL Zone 5');
        setSelect('in-to', 'Bushey');
        document.getElementById('calc-search-form').requestSubmit();
      }`);
      const ctxZone5Bushey = await cdp.waitFor(`() => {
        const slot = document.getElementById('calc-context-links');
        if (!slot || slot.hidden) return null;
        return slot.textContent.includes('Next trains to Bushey (BSH)') ? slot.textContent : null;
      }`, { label: 'TICK-P03-05 TfL Zone 5 -> Bushey context link' });
      assert.match(ctxZone5Bushey, /Next trains to Bushey \(BSH\)/);
      assert.equal(ctxZone5Bushey.includes('Putney to Euston'), false);

      // TICK-P03-05 (b): NR:Putney -> London Euston (via unified station-picker.js combobox)
      await cdp.evaluate(`() => {
        const input = document.querySelector('#picker-from input[role="combobox"]');
        input.focus();
        input.value = 'Putney';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }`);
      await cdp.waitFor(
        `() => Boolean(document.querySelector('#picker-from [role="option"][data-value="NR:Putney"]'))`,
        { label: 'Putney NR station combobox option' }
      );
      await cdp.evaluate(`() => {
        document.querySelector('#picker-from [role="option"][data-value="NR:Putney"]').click();
        const toEl = document.getElementById('in-to');
        toEl.value = 'London Euston';
        toEl.dispatchEvent(new Event('change', { bubbles: true }));
        document.getElementById('calc-search-form').requestSubmit();
      }`);
      const ctxPutneyEus = await cdp.waitFor(`() => {
        const slot = document.getElementById('calc-context-links');
        if (!slot || slot.hidden) return null;
        return slot.textContent.includes('Cross-London routes (Putney to Euston)') ? slot.textContent : null;
      }`, { label: 'TICK-P03-05 NR:Putney -> London Euston context link' });
      assert.match(ctxPutneyEus, /Cross-London routes \(Putney to Euston\)/);
    });

    // Scenario 5: Responsive & accessibility checks
    await runScenario('5. Responsive resize, mobile drawer inert, strategy buttons, labels & theme toggle', async () => {
      // 5a. Resize 900px -> 1100px reopens #calc-options-disclosure (TICK-P01-04)
      await cdp.setViewport(900, 800, false);
      await cdp.waitFor(`() => window.matchMedia('(max-width: 960px)').matches`, { label: 'narrow viewport 900px' });
      await cdp.evaluate(`() => { document.getElementById('calc-options-disclosure').open = false; }`);
      await cdp.setViewport(1100, 800, false);
      const reopened = await cdp.waitFor(
        `() => document.getElementById('calc-options-disclosure').open === true`,
        { label: 'calc-options-disclosure reopened at 1100px' }
      );
      assert.equal(reopened, true);

      // 5b. Mobile drawer sets inert on .canvas AND header.mobile-bar (TICK-P03-01)
      await cdp.setViewport(390, 844, true);
      await cdp.waitFor(`() => window.matchMedia('(max-width: 768px)').matches`, { label: 'mobile viewport 390px' });
      await cdp.evaluate(`() => document.getElementById('menu-open').click()`);
      const drawerOpenState = await cdp.waitFor(`() => {
        const sb = document.getElementById('app-sidebar');
        if (!sb.classList.contains('open')) return null;
        return {
          sidebarOpen: sb.classList.contains('open'),
          canvasInert: document.querySelector('.canvas').inert,
          mobileBarInert: document.querySelector('header.mobile-bar').inert,
        };
      }`, { label: 'mobile drawer open with inert' });
      assert.equal(drawerOpenState.sidebarOpen, true);
      assert.equal(drawerOpenState.canvasInert, true);
      assert.equal(drawerOpenState.mobileBarInert, true);

      await cdp.evaluate(`() => document.getElementById('menu-close').click()`);
      const drawerClosedState = await cdp.waitFor(`() => {
        const sb = document.getElementById('app-sidebar');
        if (sb.classList.contains('open')) return null;
        return {
          sidebarOpen: sb.classList.contains('open'),
          canvasInert: document.querySelector('.canvas').inert,
          mobileBarInert: document.querySelector('header.mobile-bar').inert,
        };
      }`, { label: 'mobile drawer closed' });
      assert.equal(drawerClosedState.sidebarOpen, false);
      assert.equal(drawerClosedState.canvasInert, false);
      assert.equal(drawerClosedState.mobileBarInert, false);

      // 5c. Strategy rows expose native <button class="strategy-toggle" aria-expanded> (TICK-P03-01)
      await cdp.setViewport(1280, 900, false);
      await cdp.evaluate(`() => {
        const setSelect = (id, value) => {
          const el = document.getElementById(id);
          el.value = value;
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        setSelect('in-from', 'Milton Keynes Central');
        setSelect('in-to', 'London Euston');
        document.getElementById('calc-search-form').requestSubmit();
        document.getElementById('strategies-panel').open = true;
      }`);
      const strategyButtons = await cdp.waitFor(`() => {
        const btns = [...document.querySelectorAll('#strategies-tbody button.strategy-toggle[aria-expanded]')];
        return btns.length > 0 ? btns.length : null;
      }`, { label: 'native strategy-toggle buttons' });
      assert.ok(strategyButtons > 0);
      const toggled = await cdp.evaluate(`() => {
        const btn = document.querySelector('#strategies-tbody button.strategy-toggle[aria-expanded]');
        const before = btn.getAttribute('aria-expanded');
        btn.click();
        const after = document.querySelector('#strategies-tbody button.strategy-toggle[aria-expanded]').getAttribute('aria-expanded');
        return { before, after };
      }`);
      assert.notEqual(toggled.before, toggled.after);

      // 5d. #fares-search and #zones-search have non-empty accessible names
      const searchLabels = await cdp.evaluate(`() => ({
        fares: (document.getElementById('fares-search')?.getAttribute('aria-label') || '').trim(),
        zones: (document.getElementById('zones-search')?.getAttribute('aria-label') || '').trim(),
      })`);
      assert.ok(searchLabels.fares.length > 0, '#fares-search must have non-empty aria-label');
      assert.ok(searchLabels.zones.length > 0, '#zones-search must have non-empty aria-label');

      // 5e. Dark-mode toggle (#theme-toggle) persists across reload
      await cdp.evaluate(`() => {
        localStorage.removeItem('ticket-tapper-theme');
        document.documentElement.dataset.theme = 'light';
        document.getElementById('theme-toggle').click();
      }`);
      const afterToggle = await cdp.evaluate(`() => ({
        themeAttr: document.documentElement.dataset.theme,
        storedTheme: localStorage.getItem('ticket-tapper-theme'),
        pressed: document.getElementById('theme-toggle').getAttribute('aria-pressed'),
      })`);
      assert.equal(afterToggle.themeAttr, 'dark');
      assert.equal(afterToggle.storedTheme, 'dark');
      assert.equal(afterToggle.pressed, 'true');

      await cdp.reload();
      await waitForAppBoot(cdp);
      const afterThemeReload = await cdp.evaluate(`() => ({
        themeAttr: document.documentElement.dataset.theme,
        storedTheme: localStorage.getItem('ticket-tapper-theme'),
        pressed: document.getElementById('theme-toggle').getAttribute('aria-pressed'),
      })`);
      assert.equal(afterThemeReload.themeAttr, 'dark');
      assert.equal(afterThemeReload.storedTheme, 'dark');
      assert.equal(afterThemeReload.pressed, 'true');
    });

    await runScenario('6. Live dashboard Era picker, CRT backlit sign click, Sound & Close buttons', async () => {
      await cdp.setViewport(1280, 900, false);
      await cdp.navigate(`${origin}/planner?tab=nf`);
      await waitForAppBoot(cdp);
      await cdp.waitFor(`() => !document.getElementById('view-planner')?.hidden`, { label: 'planner view visible' });

      // Open live dashboard
      await cdp.evaluate(`() => document.getElementById('nf-dashboard-btn').click()`);
      await cdp.waitFor(`() => !document.getElementById('nf-dashboard')?.hidden`, { label: 'dashboard open' });

      // Switch to CRT era and click the backlit header sign to toggle it off and on
      await cdp.evaluate(`() => document.querySelector('#nf-dashboard [data-nfd-theme="crt"]').click()`);
      const crtState = await cdp.evaluate(`() => {
        const root = document.getElementById('nf-dashboard');
        const head = root.querySelector('.nfd-head');
        const before = root.classList.contains('is-crt-unlit');
        head.click();
        const afterOff = root.classList.contains('is-crt-unlit');
        head.click();
        const afterOn = root.classList.contains('is-crt-unlit');
        return { theme: root.dataset.nfdTheme, hasSeg: !!root.querySelector('.nfd-seg-svg'), before, afterOff, afterOn };
      }`);
      assert.equal(crtState.theme, 'crt');
      assert.equal(crtState.hasSeg, true, 'CRT era renders 7-segment clock SVG');
      assert.equal(crtState.before, false, 'CRT sign starts lit');
      assert.equal(crtState.afterOff, true, 'Clicking CRT header turns sign off');
      assert.equal(crtState.afterOn, false, 'Clicking CRT header again turns sign back on');

      // Switch to Solari, Lightboxes, Slats and verify their clocks render
      const eraClocks = await cdp.evaluate(`() => {
        const root = document.getElementById('nf-dashboard');
        root.querySelector('[data-nfd-theme="solari"]').click();
        const solari = !!root.querySelector('.nfd-flip-clock');
        root.querySelector('[data-nfd-theme="lightboxes"]').click();
        const lightboxes = !!root.querySelector('.nfd-dial-svg.is-modernist');
        root.querySelector('[data-nfd-theme="slats"]').click();
        const slats = !!root.querySelector('.nfd-dial-svg.is-roman');
        return { solari, lightboxes, slats };
      }`);
      assert.deepEqual(eraClocks, { solari: true, lightboxes: true, slats: true });

      // Toggle Effects, Sound and click Close
      const closeState = await cdp.evaluate(`() => {
        const root = document.getElementById('nf-dashboard');
        const fx = document.getElementById('nfd-fx');
        const fxBefore = root.classList.contains('is-fx');
        fx.click();
        const fxAfter = root.classList.contains('is-fx');
        const sound = document.getElementById('nfd-sound');
        sound.click();
        const soundPressed = sound.getAttribute('aria-pressed');
        document.getElementById('nfd-close').click();
        return { fxBefore, fxAfter, soundPressed, hidden: root.hidden };
      }`);
      assert.equal(closeState.fxBefore, true, 'Vintage effects start enabled');
      assert.equal(closeState.fxAfter, false, 'Clicking Effects toggles is-fx off');
      assert.equal(closeState.soundPressed, 'true');
      assert.equal(closeState.hidden, true, 'Close button hides the dashboard');
    });


    // Scenario 7: /why-this-price explainer (TICK-P10-04): deep link, answer, URL state, bad params, mobile width, theme, labels
    await runScenario('7. /why-this-price explainer: deep link, receipt, URL state, 390px and accessibility basics', async () => {
      await cdp.setViewport(1280, 900, false);
      const q = 'from=EUS&to=MKC&date=2026-12-12&time=16%3A16&price=18.90&fare=Super+Off-Peak+Return&op=VT&rc=Network+Railcard';
      await cdp.navigate(`${origin}/why-this-price?${q}`);
      const page = await cdp.waitFor(`() => {
        if (document.documentElement.dataset.explainReady !== '1') return null;
        const pill = document.querySelector('#explain-result .pill');
        if (!pill) return null;
        return {
          pill: pill.textContent,
          receipt: document.querySelector('#explain-result dl.receipt')?.textContent || '',
          rows: document.querySelectorAll('#explain-result .explain-table tbody tr').length,
          h1: document.querySelectorAll('h1').length,
          scope: document.getElementById('explain-scope').textContent,
          asOf: document.getElementById('explain-asof').textContent,
          live: document.getElementById('explain-result').getAttribute('aria-live'),
          caption: Boolean(document.querySelector('#explain-result .explain-table caption')),
          title: document.title,
        };
      }`, { label: 'explainer result' });
      assert.equal(page.pill, 'Matched exactly');
      assert.match(page.receipt, /Super Off-Peak Return \(OPR\)/);
      assert.match(page.receipt, /Avanti West Coast only/);
      assert.match(page.receipt, /Network Railcard: £12\.55/);
      assert.equal(page.rows, 18, 'every published fare for the pair is listed');
      assert.equal(page.h1, 1);
      assert.match(page.scope, /Other journeys may be missing or wrong/);
      assert.match(page.asOf, /fares file 972/);
      assert.equal(page.live, 'polite');
      assert.equal(page.caption, true);
      assert.match(page.title, /Why this price/);
      const ladderUi = await cdp.waitFor(`() => {
        const el = document.getElementById('explain-ladder');
        return el ? { rows: el.querySelectorAll('.ladder-row').length, title: el.querySelector('h2')?.textContent } : null;
      }`, { label: 'savings ladder' });
      assert.equal(ladderUi.title, 'Ways to pay less');
      assert.ok(ladderUi.rows >= 1, 'ladder has at least one row for 18.90');

      // every control has a label, and the licence notices are on the page
      const a11y = await cdp.evaluate(`() => ({
        unlabelled: [...document.querySelectorAll('#explain-form input, #explain-form select')].filter((el) => !el.getAttribute('aria-label') && !document.querySelector('label[for="' + el.id + '"]')).map((el) => el.id),
        licence: /National Rail/.test(document.body.textContent) && /Rail Delivery Group/.test(document.body.textContent) && /endorses/.test(document.body.textContent) && /as is/.test(document.body.textContent),
        skip: Boolean(document.querySelector('a.skip-link[href="#main-content"]')),
        bannedParams: location.search,
      })`);
      assert.deepEqual(a11y.unlabelled, []);
      assert.equal(a11y.licence, true);
      assert.equal(a11y.skip, true);

      // changing the form updates the answer and the URL query
      await cdp.evaluate(`() => {
        document.getElementById('ex-price').value = '19.20';
        document.getElementById('ex-op').value = 'LM';
        document.getElementById('ex-fare').value = '';
        document.getElementById('ex-rc').value = '';
        document.getElementById('explain-form').requestSubmit();
      }`);
      const second = await cdp.waitFor(`() => {
        const t = document.querySelector('#explain-result .explain-answer header .meta')?.textContent || '';
        return /£19\\.20/.test(t) ? { text: t, search: location.search, hasLd: document.body.textContent.includes('SOK') } : null;
      }`, { label: 'updated answer' });
      assert.match(second.search, /price=19\.20/);
      assert.match(second.search, /op=LM/);
      assert.ok(!/rc=/.test(second.search), 'an empty Railcard is not written to the URL');
      assert.equal(second.hasLd, true);

      // unknown or malformed parameters are ignored, never echoed
      await cdp.navigate(`${origin}/why-this-price?from=XXX&to=%3Cimg%20src%3Dx%3E&price=abc&op=ZZ&date=nope`);
      const bad = await cdp.waitFor(`() => document.documentElement.dataset.explainReady === '1' ? {
        from: document.getElementById('ex-from').value, to: document.getElementById('ex-to').value, price: document.getElementById('ex-price').value,
        result: document.getElementById('explain-result').children.length, img: document.querySelectorAll('img[src="x"]').length,
      } : null`, { label: 'bad params page' });
      assert.deepEqual(bad, { from: '', to: '', price: '', result: 0, img: 0 });

      // 390px: no horizontal scroll
      await cdp.setViewport(390, 844, true);
      await cdp.navigate(`${origin}/why-this-price?${q}`);
      await cdp.waitFor(`() => document.querySelector('#explain-result .pill') ? true : null`, { label: 'mobile result' });
      const overflow = await cdp.evaluate(`() => document.documentElement.scrollWidth - window.innerWidth`);
      assert.ok(overflow <= 1, 'page scrolls sideways by ' + overflow + 'px at 390px');

      // theme toggle works and persists
      await cdp.setViewport(1280, 900, false);
      const theme = await cdp.evaluate(`() => {
        const btn = document.getElementById('theme-toggle');
        const before = document.documentElement.dataset.theme || '';
        btn.click();
        return { before, after: document.documentElement.dataset.theme, stored: localStorage.getItem('ticket-tapper-theme') };
      }`);
      assert.ok(theme.after === 'light' || theme.after === 'dark');
      assert.equal(theme.stored, theme.after);
      assert.notEqual(theme.after, theme.before);
    });

    // Scenario 8: M13 unified combobox, disambiguation, walk presets, old deep links, cross-corridor & responsive overflow
    await runScenario('8. M13 combobox disambiguation, walk presets, cross-corridor & responsive overflow', async () => {
      await cdp.setViewport(1280, 900, false);
      // Old deep-link URL (?from=...&to=...&win=...&d=...) still loads cleanly
      await cdp.navigate(`${origin}/#calculator?from=MKC&to=EUS&win=Weekday%20Off-Peak&d=2%20days`);
      await cdp.waitFor(
        `() => document.getElementById('view-calculator')?.dataset.searched === 'true' &&
               document.getElementById('in-from')?.value === 'Milton Keynes Central' &&
               document.getElementById('in-window')?.value === 'Weekday Off-Peak'`,
        { label: 'legacy deep-link restoration' }
      );

      // Unified combobox: Stratford, apostrophe-free "kings cross", and Paddington disambiguation
      await cdp.evaluate(`() => {
        const input = document.querySelector('#picker-from input[role="combobox"]');
        input.focus();
        input.value = 'Stratford';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }`);
      const stratfordCount = await cdp.waitFor(`() => {
        const opts = [...document.querySelectorAll('#picker-from [role="option"]')];
        return opts.some((o) => /Stratford/i.test(o.textContent || '')) ? opts.length : null;
      }`, { label: 'Stratford combobox results' });
      assert.ok(stratfordCount >= 1);

      await cdp.evaluate(`() => {
        const input = document.querySelector('#picker-from input[role="combobox"]');
        input.value = 'kings cross';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }`);
      const kxHit = await cdp.waitFor(`() => {
        const opts = [...document.querySelectorAll('#picker-from [role="option"]')];
        return opts.some((o) => /King.?s Cross/i.test(o.textContent || '')) ? true : null;
      }`, { label: 'apostrophe-free kings cross match' });
      assert.equal(kxHit, true);

      await cdp.evaluate(`() => {
        const input = document.querySelector('#picker-from input[role="combobox"]');
        input.value = 'Paddington';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }`);
      const padDisambig = await cdp.waitFor(`() => {
        const opts = [...document.querySelectorAll('#picker-from [role="option"]')].filter((o) => (o.textContent || '').includes('Paddington'));
        return opts.length >= 2 ? opts.map((o) => o.querySelector('.sp-qual')?.textContent?.trim() || '') : null;
      }`, { label: 'Paddington disambiguated options' });
      assert.ok(padDisambig.length >= 2, 'Expected multiple Paddington options');
      const padQuals = padDisambig.filter(Boolean);
      assert.ok(padQuals.length >= 2 && new Set(padQuals).size === padQuals.length, `Expected distinct qualifiers on duplicate Paddington Tube options, got ${JSON.stringify(padDisambig)}`);

      // Max walk time segmented presets (0 | 5 | 10 | 15 | 20) + w URL param + 0 hiding walk card
      const walkPresets = await cdp.evaluate(
        `() => {
          const disc = document.getElementById('calc-options-disclosure');
          if (disc) disc.open = true;
          return [...document.querySelectorAll('#in-walk button[data-walk]')].map((b) => Number(b.dataset.walk));
        }`
      );
      assert.deepEqual(walkPresets, [0, 5, 10, 15, 20]);

      const walkZero = await cdp.evaluate(`() => {
        document.querySelector('#in-walk button[data-walk="0"]').click();
        return {
          pathname: window.location.pathname,
          search: window.location.search,
          badge: document.getElementById('walk-value-badge')?.textContent?.trim() || '',
          nearbyHidden: document.getElementById('calc-nearby-card')?.hidden,
        };
      }`);
      assert.equal(walkZero.pathname, '/calculator');
      assert.equal(new URLSearchParams(walkZero.search).get('w'), '0');
      assert.equal(walkZero.nearbyHidden, true, '0 min walk must hide nearby walk suggestion card');

      const walkDefault = await cdp.evaluate(`() => {
        document.querySelector('#in-walk button[data-walk="20"]').click();
        const w20 = new URLSearchParams(window.location.search).get('w');
        document.querySelector('#in-walk button[data-walk="10"]').click();
        const w10 = new URLSearchParams(window.location.search).get('w');
        return { w20, w10 };
      }`);
      assert.equal(walkDefault.w20, '20');
      assert.equal(walkDefault.w10, null, 'Default 10 min walk should be omitted from URL query');

      // Compare journey button on London pair (Stratford -> London Euston) opens & syncs cross-London panel
      await cdp.evaluate(`() => {
        const input = document.querySelector('#picker-from input[role="combobox"]');
        input.focus();
        input.value = 'Stratford';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }`);
      await cdp.waitFor(
        `() => [...document.querySelectorAll('#picker-from [role="option"]')].some((o) => (o.textContent || '').includes('Stratford'))`,
        { label: 'Stratford option for Compare journey' }
      );
      await cdp.evaluate(`() => {
        const opt = [...document.querySelectorAll('#picker-from [role="option"]')].find((o) => o.dataset.tflName === 'Stratford' || o.querySelector('.quick-zone-name')?.textContent?.trim() === 'Stratford');
        opt.click();
        const toEl = document.getElementById('in-to');
        toEl.value = 'London Euston';
        toEl.dispatchEvent(new Event('change', { bubbles: true }));
        const d = document.getElementById('calc-cross-london-tools');
        if (d) d.open = false;
        document.getElementById('btn-compare-journey').click();
      }`);
      const cjState = await cdp.waitFor(`() => {
        const d = document.getElementById('calc-cross-london-tools');
        const fast = document.getElementById('pathfinder-card-fastest')?.textContent?.trim() || '';
        const cheapEl = document.getElementById('pathfinder-card-cheapest');
        const cheapReady = cheapEl?.hidden || (cheapEl?.textContent?.trim() || '').length > 0;
        return d?.open && fast.length > 0 && cheapReady ? { from: document.getElementById('pathfinder-from')?.value, to: document.getElementById('pathfinder-to')?.value } : null;
      }`, { label: 'Compare journey opens cross-London cards' });
      assert.equal(cjState.from, 'SRA');
      assert.equal(cjState.to, 'EUS');

      // Cross-corridor journey (Reading -> Chelmsford) renders route cards without MISMATCH dead-end
      await cdp.evaluate(`() => {
        const setSelect = (id, value) => {
          const el = document.getElementById(id);
          el.value = value;
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        setSelect('in-from', 'Reading');
        setSelect('in-to', 'Chelmsford');
        document.getElementById('calc-search-form').requestSubmit();
      }`);
      const ccRender = await cdp.waitFor(`() => {
        const box = document.getElementById('calc-route-options');
        if (!box || box.hidden) return null;
        const txt = box.textContent || '';
        return /Paddington|Liverpool Street/i.test(txt) ? { text: txt, bodyText: document.getElementById('view-calculator').textContent || '' } : null;
      }`, { label: 'cross-corridor Reading -> Chelmsford route options' });
      assert.equal(/\bMISMATCH\b/.test(ccRender.bodyText), false, 'Must not render raw MISMATCH dead-end');

      // Responsive zero horizontal overflow at 360px, 412px, 1440px in light & dark themes
      for (const theme of ['light', 'dark']) {
        await cdp.evaluate(`() => { document.documentElement.dataset.theme = ${JSON.stringify(theme)}; }`);
        for (const [w, h, mobile] of [[360, 740, true], [412, 915, true], [1440, 900, false]]) {
          await cdp.setViewport(w, h, mobile);
          await cdp.waitFor(`() => Math.abs(window.innerWidth - ${w}) <= 2`, { label: `viewport ${w}px (${theme})` });
          const overflow = await cdp.evaluate(`() => document.documentElement.scrollWidth - window.innerWidth`);
          assert.ok(overflow <= 1, `Horizontal overflow of ${overflow}px at ${w}px (${theme})`);
        }
      }
      await cdp.evaluate(`() => { document.documentElement.dataset.theme = 'light'; }`);
    });

    const totalMs = (performance.now() - suiteStart).toFixed(0);
    console.log(`ALL UI SMOKE SCENARIOS PASSED (${totalMs} ms)`);
  } finally {
    if (cdp) cdp.close();
    if (child && !child.killed) {
      child.kill();
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 2000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    await new Promise((resolve) => server.close(() => resolve()));
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 150));
      }
    }
  }
}

await run();
