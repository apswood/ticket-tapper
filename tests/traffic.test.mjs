import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import worker from '../src/worker.js';
import { classifyRequest } from '../src/traffic.js';

function req(ua, cf, url = 'https://fares.apswood.uk/') {
  const headers = ua === null ? {} : { 'user-agent': ua };
  const r = new Request(url, { headers });
  if (cf) Object.defineProperty(r, 'cf', { value: cf });
  return r;
}

const HUMANS = {
  chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  safariIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  firefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0',
  samsung: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',
  cubot: 'Mozilla/5.0 (Linux; Android 13; Cubot P80) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
};

test('real browsers are likely-human (including a Cubot phone)', () => {
  for (const [name, ua] of Object.entries(HUMANS)) {
    assert.equal(classifyRequest(req(ua)).label, 'likely-human', name);
  }
});

test('search engines are search with the right agent', () => {
  const cases = [
    ['Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'Googlebot'],
    ['Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'Googlebot'],
    ['Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)', 'Bingbot'],
    ['Mozilla/5.0 (compatible; DuckDuckBot-Https/1.1; https://duckduckgo.com/duckduckbot)', 'DuckDuckBot'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.1 Safari/605.1.15 (Applebot/0.1)', 'Applebot'],
  ];
  for (const [ua, agent] of cases) {
    const c = classifyRequest(req(ua));
    assert.equal(c.label, 'search', ua);
    assert.equal(c.agent, agent);
  }
});

test('AI crawlers are ai-crawler', () => {
  for (const ua of [
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.1; +https://openai.com/gptbot',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)',
    'CCBot/2.0 (https://commoncrawl.org/faq/)',
    'Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36 (compatible; Bytespider; spider-feedback@bytedance.com)',
  ]) {
    assert.equal(classifyRequest(req(ua)).label, 'ai-crawler', ua);
  }
});

test('libraries, headless browsers, link previews and empty UAs are other-bot', () => {
  for (const ua of [
    'curl/8.5.0',
    'python-requests/2.31.0',
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/126.0.0.0 Safari/537.36',
    'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)',
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
    '',
  ]) {
    assert.equal(classifyRequest(req(ua)).label, 'other-bot', JSON.stringify(ua));
  }
  assert.equal(classifyRequest(req(null)).label, 'other-bot');
});

test('verified category overrides the user agent; unverified Googlebot is verified:false', () => {
  const human = HUMANS.chrome;
  assert.equal(classifyRequest(req(human, { verifiedBotCategory: 'Search Engine Crawler' })).label, 'search');
  for (const category of ['AI Crawler', 'AI Search', 'AI Assistant']) {
    assert.equal(classifyRequest(req(human, { verifiedBotCategory: category })).label, 'ai-crawler');
  }
  const other = classifyRequest(req(human, { verifiedBotCategory: 'Monitoring & Analytics' }));
  assert.equal(other.label, 'other-bot');
  assert.equal(other.verified, true);
  const fake = classifyRequest(req('Mozilla/5.0 (compatible; Googlebot/2.1)', {}));
  assert.equal(fake.label, 'search');
  assert.equal(fake.verified, false);
});

function env({ binding = 'ok' } = {}) {
  const points = [];
  const e = {
    ASSETS: {
      fetch: async () => new Response('<html>hi</html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'x-test': '1' } }),
    },
  };
  if (binding === 'ok') e.TRAFFIC = { writeDataPoint: (p) => points.push(p) };
  if (binding === 'throws') e.TRAFFIC = { writeDataPoint: () => { throw new Error('boom'); } };
  return { e, points };
}

test('writes exactly one data point per request in the documented field order', async () => {
  const { e, points } = env();
  const r = req(HUMANS.chrome, { country: 'GB' }, 'https://fares.apswood.uk/some/page');
  await worker.fetch(r, e, {});
  assert.equal(points.length, 1);
  const p = points[0];
  assert.deepEqual(p.indexes, ['likely-human']);
  assert.deepEqual(p.blobs, ['likely-human', 'browser', '', '/some/page', 'GET', 'GB', 'fares.apswood.uk', HUMANS.chrome.slice(0, 256), 'html']);
  assert.deepEqual(p.doubles, [1, 200, 0]);
});

test('/why-this-price is labelled by path only: the journey in the query string is never recorded', async () => {
  const { e, points } = env();
  const url = 'https://fares.apswood.uk/why-this-price?from=EUS&to=MKC&date=2026-12-12&time=16%3A16&price=17.90&fare=Off-Peak&rc=Network+Railcard';
  let served = null;
  e.ASSETS.fetch = async (request) => {
    served = new URL(request.url).pathname;
    return new Response('<html>explain</html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
  const res = await worker.fetch(req(HUMANS.chrome, { country: 'GB' }, url), e, {});
  assert.equal(res.status, 200);
  assert.equal(served, '/why-this-price', 'the Worker passes the page request on to the static assets');
  assert.equal(points.length, 1);
  assert.equal(points[0].blobs[3], '/why-this-price');
  const everything = JSON.stringify(points[0]);
  for (const secret of ['EUS', 'MKC', '17.90', '2026-12-12', 'Railcard', 'from=', 'price=']) {
    assert.ok(!everything.includes(secret), `data point leaks ${secret}`);
  }
});

test('clean-path SPA routes log exact pathname to TRAFFIC without leaking query params', async () => {
  for (const spaPath of ['/calculator', '/planner', '/cross-london', '/fares', '/stations', '/zones', '/anomalies', '/benchmark', '/disclaimer']) {
    const { e, points } = env();
    let served = null;
    e.ASSETS.fetch = async (request) => {
      served = new URL(request.url).pathname;
      return new Response('<html>app</html>', { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    };
    const res = await worker.fetch(
      req(HUMANS.chrome, { country: 'GB' }, `https://fares.apswood.uk${spaPath}?from=MKC&to=EUS&rc=Network+Railcard`),
      e,
      {}
    );
    assert.equal(res.status, 200, spaPath);
    assert.equal(served, '/', spaPath);
    assert.equal(points.length, 1, spaPath);
    assert.equal(points[0].blobs[3], spaPath, spaPath);
    const serialized = JSON.stringify(points[0]);
    for (const secret of ['MKC', 'EUS', 'Railcard', 'from=']) {
      assert.ok(!serialized.includes(secret), `${spaPath} data point leaks ${secret}`);
    }
  }
});

test('user agent blob is cut to 256 characters', async () => {
  const { e, points } = env();
  await worker.fetch(req('Mozilla/5.0 ' + 'x'.repeat(500)), e, {});
  assert.equal(points[0].blobs[7].length, 256);
});

test('response is identical with the binding present, absent or throwing', async () => {
  const out = [];
  for (const binding of ['ok', 'absent', 'throws']) {
    const { e } = env({ binding });
    const res = await worker.fetch(req(HUMANS.chrome), e, {});
    out.push([res.status, res.headers.get('content-type'), res.headers.get('x-test'), await res.text()]);
  }
  assert.deepEqual(out[1], out[0]);
  assert.deepEqual(out[2], out[0]);
});

test('wrangler.jsonc binds TRAFFIC to the fares_apswooduk_traffic dataset', () => {
  const text = fs.readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  assert.match(text, /"binding":\s*"TRAFFIC"/);
  assert.match(text, /"dataset":\s*"fares_apswooduk_traffic"/);
});
