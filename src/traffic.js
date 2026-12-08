/**
 * Human vs bot traffic labelling (see docs/traffic-labels.md).
 *
 * Observation only: nothing here blocks a request or alters a response.
 * Labels: search | ai-crawler | other-bot | likely-human.
 * Kept out of worker.js because workerd requires that module to export only `default`.
 */

const AI_AGENTS = [
  ['GPTBot', /GPTBot/i],
  ['ChatGPT-User', /ChatGPT-User/i],
  ['OAI-SearchBot', /OAI-SearchBot/i],
  ['ClaudeBot', /ClaudeBot/i],
  ['Claude-User', /Claude-User/i],
  ['Claude-SearchBot', /Claude-SearchBot/i],
  ['PerplexityBot', /Perplexity(?:-User)?(?:Bot)?/i],
  ['CCBot', /CCBot/i],
  ['Bytespider', /Bytespider/i],
  ['Amazonbot', /Amazonbot/i],
  ['meta-externalagent', /meta-external(?:agent|fetcher)/i],
  ['Google-Extended', /Google-Extended/i],
  ['Applebot-Extended', /Applebot-Extended/i],
  ['cohere-ai', /cohere-ai/i],
  ['Diffbot', /Diffbot/i],
  ['YouBot', /YouBot/i],
];

const SEARCH_AGENTS = [
  ['Googlebot', /Googlebot|Google-InspectionTool|GoogleOther/i],
  ['Bingbot', /bingbot|BingPreview/i],
  ['Applebot', /Applebot/i],
  ['DuckDuckBot', /DuckDuckBot/i],
  ['YandexBot', /YandexBot/i],
  ['Baiduspider', /Baiduspider/i],
  ['Sogou', /Sogou/i],
  ['SeznamBot', /SeznamBot/i],
  ['Qwantify', /Qwantify/i],
];

// \bbot\b rather than "bot" so phones such as "Cubot" are not caught.
const GENERIC_BOT =
  /\bbot\b|crawl|spider|scrape|slurp|curl\/|wget|python-requests|python-urllib|aiohttp|httpx|okhttp|go-http-client|java\/|libwww|axios|node-fetch|undici|headless|phantomjs|puppeteer|playwright|selenium|lighthouse|facebookexternalhit|facebot|twitterbot|slackbot|discordbot|telegrambot|whatsapp|linkedinbot|embedly|preview|monitor|uptime|ahrefs|semrush|mj12|dotbot/i;

const AI_CATEGORIES = new Set(['AI Crawler', 'AI Search', 'AI Assistant']);

function matchAgent(list, ua) {
  for (const [name, re] of list) if (re.test(ua)) return name;
  return null;
}

/** @returns {{label: string, agent: string, verified: boolean, verifiedCategory: string}} */
export function classifyRequest(request) {
  const ua = request.headers.get('user-agent') || '';
  const category = request.cf?.verifiedBotCategory || '';

  if (category) {
    const agent = matchAgent(AI_AGENTS, ua) || matchAgent(SEARCH_AGENTS, ua) || category;
    const label =
      category === 'Search Engine Crawler' ? 'search' : AI_CATEGORIES.has(category) ? 'ai-crawler' : 'other-bot';
    return { label, agent, verified: true, verifiedCategory: category };
  }

  const none = { verified: false, verifiedCategory: '' };
  // AI agents first: some contain search-engine names (e.g. Applebot-Extended).
  const ai = matchAgent(AI_AGENTS, ua);
  if (ai) return { label: 'ai-crawler', agent: ai, ...none };
  const search = matchAgent(SEARCH_AGENTS, ua);
  if (search) return { label: 'search', agent: search, ...none };
  if (!ua.trim() || !/Mozilla\//.test(ua) || GENERIC_BOT.test(ua)) {
    return { label: 'other-bot', agent: ua.trim() ? 'unknown-bot' : 'empty-ua', ...none };
  }
  return { label: 'likely-human', agent: 'browser', ...none };
}

export function responseKind(response) {
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (type.includes('text/html')) return 'html';
  if (type.includes('markdown')) return 'markdown';
  if (type.includes('json')) return 'json';
  return 'other';
}

/** Write one Analytics Engine data point. Never throws, never awaited. */
export function recordTraffic(env, request, response) {
  try {
    if (!env?.TRAFFIC?.writeDataPoint) return;
    const url = new URL(request.url);
    const c = classifyRequest(request);
    env.TRAFFIC.writeDataPoint({
      indexes: [c.label],
      blobs: [
        c.label,
        c.agent,
        c.verifiedCategory,
        url.pathname,
        request.method,
        request.cf?.country || '',
        url.hostname,
        (request.headers.get('user-agent') || '').slice(0, 256),
        responseKind(response),
      ],
      doubles: [1, response.status, c.verified ? 1 : 0],
    });
  } catch {
    // Analytics must never affect the response.
  }
}
