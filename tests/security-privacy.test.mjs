import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { escapeHtml } from '../public/js/ui-utils.js';
import { buildSafeExternalUrl, clampWalkMinutes } from '../public/js/data.js';
import { validateTflApiUrl } from '../scripts/sync-tfl-api.mjs';
import { validateRdmEndpoint } from '../scripts/sync-rdm-knowledgebase.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const JS_DIR = path.join(PUBLIC_DIR, 'js');

function listJsFiles() {
  return fs
    .readdirSync(JS_DIR)
    .filter((f) => f.endsWith('.js'))
    .map((f) => path.join(JS_DIR, f));
}

test('public/_headers enforces strict CSP and privacy headers', () => {
  const headers = fs.readFileSync(path.join(PUBLIC_DIR, '_headers'), 'utf8');
  assert.match(headers, /Permissions-Policy:[^\n]*\bgeolocation=\(\)/i);
  const cspMatch = headers.match(/^\s*Content-Security-Policy:\s*(.+)$/m);
  assert.ok(cspMatch, 'Content-Security-Policy header must exist');
  const directives = cspMatch[1].split(';').map((d) => d.trim()).filter(Boolean);

  assert.ok(directives.includes("frame-ancestors 'none'"));
  assert.ok(directives.includes("object-src 'none'"));

  const scriptSrc = directives.find((d) => d.startsWith('script-src '));
  assert.ok(scriptSrc, 'script-src must exist');
  assert.doesNotMatch(scriptSrc, /'unsafe-inline'/i);
  const allowedScript = new Set(["'self'", 'https://static.cloudflareinsights.com']);
  for (const tok of scriptSrc.split(/\s+/).slice(1)) {
    assert.ok(allowedScript.has(tok), `unexpected script-src token: ${tok}`);
  }

  const connectSrc = directives.find((d) => d.startsWith('connect-src '));
  assert.ok(connectSrc, 'connect-src must exist');
  const allowedConnect = new Set(["'self'", 'https://cloudflareinsights.com']);
  for (const tok of connectSrc.split(/\s+/).slice(1)) {
    assert.ok(allowedConnect.has(tok), `unexpected connect-src token: ${tok}`);
  }
});

test('public/js/*.js contains zero navigator.geolocation or third-party runtime API calls', () => {
  const bannedHosts = [
    'maps.googleapis.com',
    'api.mapbox.com',
    'router.project-osrm.org',
    'api.openrouteservice.org',
    'api.postcodes.io',
    'api.tfl.gov.uk',
    'api1.raildata.org.uk',
  ];

  for (const file of listJsFiles()) {
    const rel = path.relative(ROOT, file);
    const text = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /\bnavigator\.geolocation\b/, `navigator.geolocation in ${rel}`);
    for (const host of bannedHosts) {
      assert.ok(
        !text.includes(host),
        `unexpected external runtime API host "${host}" in ${rel}`
      );
    }
  }
});

test('UI modules emit zero inline style="" attributes', () => {
  for (const name of ['view-calculator.js', 'view-secondary.js', 'station-picker.js']) {
    const file = path.join(JS_DIR, name);
    const text = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /\bstyle\s*=\s*["']/, `inline style attribute found in public/js/${name}`);
  }
});

test('shared escapeHtml escapes all five HTML special characters including single quote', () => {
  assert.equal(escapeHtml(`<a href="x" title='y'>&</a>`), '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
});

test('clampWalkMinutes rejects adversarial inputs and clamps upper bound to 30', () => {
  assert.equal(clampWalkMinutes(0), 0);
  assert.equal(clampWalkMinutes(15), 15);
  assert.equal(clampWalkMinutes(30), 30);
  assert.equal(clampWalkMinutes(999), 30);
  assert.equal(clampWalkMinutes('20'), 20);
  assert.equal(clampWalkMinutes('45'), 30);

  // Invalid values fall back to default (or validated explicit fallback)
  for (const bad of [NaN, Infinity, -Infinity, -1, '-5', 15.7, '15.7', '15px', true, false, null, undefined, '']) {
    assert.equal(clampWalkMinutes(bad, 10), 10, `expected fallback for ${String(bad)}`);
  }
});

test('buildSafeExternalUrl enforces https, exact host allowlist, and fails closed', () => {
  assert.equal(
    buildSafeExternalUrl('https://www.brfares.com/!faredetail?orig=KGX&dest=WGC'),
    'https://www.brfares.com/!faredetail?orig=KGX&dest=WGC'
  );
  assert.equal(
    buildSafeExternalUrl('https://www.nationalrail.co.uk/'),
    'https://www.nationalrail.co.uk/'
  );

  for (const bad of [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'http://www.brfares.com/',
    'https://evil.example/',
    'https://www.brfares.com.evil.example/',
    'https://www.brfares.com\\@evil.example/',
    'https://user:pass@www.brfares.com/',
    'https://www.brfares.com:8443/',
    'https://www.brfares.com/\u0000evil',
    '',
    null,
  ]) {
    assert.equal(buildSafeExternalUrl(bad), null, `expected null for ${String(bad)}`);
  }

  // Fails closed on empty or non-array allowlist
  assert.equal(buildSafeExternalUrl('https://www.brfares.com/', []), null);
  assert.equal(buildSafeExternalUrl('https://www.brfares.com/', 'www.brfares.com'), null);
});

test('sync-tfl-api.mjs and sync-rdm-knowledgebase.mjs validate upstream endpoints strictly', () => {
  assert.equal(
    validateTflApiUrl('https://api.tfl.gov.uk/stationdata/tfl-stationdata-detailed.zip'),
    'https://api.tfl.gov.uk/stationdata/tfl-stationdata-detailed.zip'
  );
  for (const bad of [
    'http://api.tfl.gov.uk/Line/thameslink/StopPoints',
    'https://evil.example/Line/thameslink/StopPoints',
    'https://user:pass@api.tfl.gov.uk/Line/thameslink/StopPoints',
    'https://api.tfl.gov.uk:8443/Line/thameslink/StopPoints',
    'https://api.tfl.gov.uk\\@evil.example/x',
    'https://api.tfl.gov.uk/\nLine',
  ]) {
    assert.throws(() => validateTflApiUrl(bad), `validateTflApiUrl should reject ${bad}`);
  }

  assert.equal(
    validateRdmEndpoint('https://api1.raildata.org.uk/1010-knowlegebase-stations-xml-feed1_1/4.0/stations.json'),
    'https://api1.raildata.org.uk/1010-knowlegebase-stations-xml-feed1_1/4.0/stations.json'
  );
  for (const bad of [
    'http://api1.raildata.org.uk/stations.json',
    'https://evil.example/stations.json',
    'https://user:pass@api1.raildata.org.uk/stations.json',
    'https://api1.raildata.org.uk:8443/stations.json',
    '',
  ]) {
    assert.throws(() => validateRdmEndpoint(bad), `validateRdmEndpoint should reject ${bad}`);
  }
});
