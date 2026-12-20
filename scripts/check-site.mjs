import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const isDist = process.argv.includes('--dist');
const targetName = isDist ? 'dist' : 'public';
const targetDir = path.join(root, targetName);

const CF_BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';

const failures = [];
const fail = (msg) => failures.push(msg);

if (!fs.existsSync(targetDir)) {
  console.error(`Site hygiene checks FAILED:\n - Missing ${targetName}/ directory${isDist ? ' (run "npm run build" first)' : ''}`);
  process.exit(1);
}

// 1. Required production assets exist
for (const rel of [
  '_headers',
  'favicon.svg',
  'robots.txt',
  'index.html',
  '404.html',
  'why-this-price.html',
  'manifest.webmanifest',
  'sw.js',
  'apple-touch-icon.png',
  'og-image.png',
]) {
  if (!fs.existsSync(path.join(targetDir, rel))) {
    fail(`Missing required ${targetName} file: ${rel}`);
  }
}

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function resolveLocalRef(fromFile, rawRef) {
  const cleaned = rawRef.split(/[?#]/)[0].trim();
  if (!cleaned) return null;
  if (/^(?:https?:|data:|mailto:|tel:|javascript:|\/\/)/i.test(cleaned)) return null;
  if (cleaned === '/') return path.join(targetDir, 'index.html');
  if (cleaned.startsWith('/')) {
    return path.join(targetDir, cleaned.slice(1));
  }
  return path.resolve(path.dirname(fromFile), cleaned);
}

// 2. Scan targetDir for third-party scripts/stylesheets, cookies, and broken local refs
const files = walk(targetDir);
for (const file of files) {
  const ext = path.extname(file).toLowerCase();
  if (!['.html', '.css', '.js'].includes(ext)) continue;
  const rel = path.relative(root, file);
  const text = fs.readFileSync(file, 'utf8');

  if (/\bdocument\.cookie\b/.test(text)) {
    fail(`Cookie usage found in ${rel}`);
  }

  if (ext === '.html') {
    const thirdPartyCss = /<link[^>]+rel\s*=\s*["']?stylesheet["']?[^>]*href\s*=\s*["']?https?:\/\//i;
    const thirdPartyCssAlt = /<link[^>]+href\s*=\s*["']?https?:\/\/[^>]*rel\s*=\s*["']?stylesheet/i;
    // Every script src, one-line safe (minified HTML): only the Cloudflare beacon may be third-party.
    const scriptSrcs = [...text.matchAll(/<script\b[^>]*?\bsrc\s*=\s*["']?([^"'\s>]+)/gi)].map((m) => m[1]);
    for (const src of scriptSrcs) {
      if (/^(?:https?:)?\/\//i.test(src) && src !== CF_BEACON_SRC) fail(`Third-party script ${src} in ${rel}`);
    }
    if (thirdPartyCss.test(text) || thirdPartyCssAlt.test(text)) fail(`Third-party stylesheet in ${rel}`);

    // Ban inline <script> in ALL HTML pages (CSP allows script-src 'self' only)
    if (/<script\b(?![^>]*\bsrc=)[^>]*>/i.test(text)) {
      fail(`Inline <script> detected in ${rel} (CSP allows script-src 'self' only)`);
    }

    // Ban inline event-handler attributes (on*=) in HTML markup
    for (const m of text.matchAll(/<[a-z][^>]*?\s+(on[a-z]{2,})\s*=\s*/gi)) {
      fail(`Inline event handler "${m[1]}=" detected in ${rel}`);
    }

    // Ban javascript: and data: hrefs in HTML markup
    if (/\bhref\s*=\s*["']?\s*(?:javascript|data)\s*:/i.test(text)) {
      fail(`Disallowed javascript: or data: href detected in ${rel}`);
    }

    // Require rel="noopener noreferrer" on every target="_blank" link
    for (const m of text.matchAll(/<a\b[^>]*\btarget\s*=\s*["']?_blank["']?[^>]*>/gi)) {
      const relMatch = m[0].match(/\brel\s*=\s*["']([^"']+)["']/i);
      const tokens = new Set((relMatch ? relMatch[1] : '').toLowerCase().split(/\s+/).filter(Boolean));
      if (!tokens.has('noopener') || !tokens.has('noreferrer')) {
        fail(`target="_blank" link missing rel="noopener noreferrer" in ${rel}`);
      }
    }

    // Validate local <script src> and <link href> resolve to existing files on disk
    for (const match of text.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
      const target = resolveLocalRef(file, match[1]);
      if (target && !fs.existsSync(target)) {
        fail(`Broken <script src="${match[1]}"> in ${rel}`);
      }
    }
    for (const match of text.matchAll(/<link\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
      const target = resolveLocalRef(file, match[1]);
      if (target && !fs.existsSync(target)) {
        fail(`Broken <link href="${match[1]}"> in ${rel}`);
      }
    }
  }

  if (ext === '.css') {
    if (/@import\s+url\(["']?https?:\/\//i.test(text)) {
      fail(`Third-party @import in ${rel}`);
    }
  }

  if (ext === '.js') {
    // Ban inline event-handler attributes (on*=) inside HTML template strings
    for (const m of text.matchAll(/<[a-z][a-z0-9-]*\b[^>]*?\s(on[a-z]{2,})\s*=\s*["'`]/gi)) {
      fail(`Inline event handler "${m[1]}=" detected in JS template in ${rel}`);
    }

    // Ban javascript: and data: hrefs inside JS templates
    if (/\bhref\s*=\s*["']?\s*(?:javascript|data)\s*:/i.test(text)) {
      fail(`Disallowed javascript: or data: href detected in JS template in ${rel}`);
    }

    // Require rel="noopener noreferrer" on every target="_blank" link inside JS templates
    for (const m of text.matchAll(/<a\b[^>]*\btarget\s*=\s*["']?_blank["']?[^>]*>/gi)) {
      const relMatch = m[0].match(/\brel\s*=\s*["']([^"']+)["']/i);
      const tokens = new Set((relMatch ? relMatch[1] : '').toLowerCase().split(/\s+/).filter(Boolean));
      if (!tokens.has('noopener') || !tokens.has('noreferrer')) {
        fail(`target="_blank" link missing rel="noopener noreferrer" in JS template in ${rel}`);
      }
    }

    // Validate relative ES module static & dynamic imports resolve to existing files on disk
    const importPatterns = [
      /\bfrom\s+["'](\.\.?\/[^"']+)["']/g,
      /\bimport\s+["'](\.\.?\/[^"']+)["']/g,
      /\bimport\s*\(\s*["'](\.\.?\/[^"']+)["']\s*\)/g,
    ];
    for (const re of importPatterns) {
      for (const match of text.matchAll(re)) {
        const target = resolveLocalRef(file, match[1]);
        if (target && !fs.existsSync(target)) {
          fail(`Broken JS import "${match[1]}" in ${rel}`);
        }
      }
    }
  }
}

// 2b. Web Analytics beacon: public/ holds a build placeholder, dist/ must hold the real beacon
for (const page of ['index.html', '404.html', 'why-this-price.html']) {
  const pagePath = path.join(targetDir, page);
  if (!fs.existsSync(pagePath)) continue;
  const pageText = fs.readFileSync(pagePath, 'utf8');
  if (isDist) {
    const beaconSrcs = [...pageText.matchAll(/<script\b[^>]*?\bsrc\s*=\s*["']?([^"'\s>]+)/gi)].map((m) => m[1]);
    if (!beaconSrcs.includes(CF_BEACON_SRC) || !/data-cf-beacon=/.test(pageText)) {
      fail(`Cloudflare Web Analytics beacon missing from ${targetName}/${page}`);
    }
  } else if (!pageText.includes('<!-- cf-web-analytics -->')) {
    fail(`Missing <!-- cf-web-analytics --> build placeholder in ${targetName}/${page}`);
  }
}

// 3. No em dashes in UI markup, stylesheets, or README
const emDashFiles = [
  path.join(targetDir, 'index.html'),
  path.join(targetDir, 'why-this-price.html'),
  path.join(root, 'README.md'),
];
const stylesDir = path.join(targetDir, 'styles');
if (fs.existsSync(stylesDir)) {
  for (const file of walk(stylesDir)) {
    if (path.extname(file).toLowerCase() === '.css') emDashFiles.push(file);
  }
}
for (const p of emDashFiles) {
  if (!fs.existsSync(p)) continue;
  const text = fs.readFileSync(p, 'utf8');
  if (text.includes('\u2014')) {
    fail(`Em dash found in ${path.relative(root, p)}`);
  }
}

// 4. Required interactive DOM hooks expected by app.js exist in index.html
const indexHtmlPath = path.join(targetDir, 'index.html');
const indexHtml = fs.existsSync(indexHtmlPath) ? fs.readFileSync(indexHtmlPath, 'utf8') : '';
for (const id of ['btn-favourite', 'btn-copy-link', 'theme-toggle']) {
  if (!new RegExp(`id=["']${id}["']`).test(indexHtml)) {
    fail(`Missing #${id} in ${targetName}/index.html`);
  }
}

// 5. _headers has valid strict CSP & privacy headers (and immutable hashed rules in dist/)
const headersPath = path.join(targetDir, '_headers');
if (fs.existsSync(headersPath)) {
  const headersText = fs.readFileSync(headersPath, 'utf8');
  if (!/Permissions-Policy:[^\n]*\bgeolocation=\(\)/i.test(headersText)) {
    fail(`Missing geolocation=() in Permissions-Policy header in ${targetName}/_headers`);
  }
  const cspMatch = headersText.match(/^\s*Content-Security-Policy:\s*(.+)$/m);
  if (!cspMatch) {
    fail(`Missing Content-Security-Policy header in ${targetName}/_headers`);
  } else {
    const directives = cspMatch[1]
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean);
    const scriptSrc = directives.find((d) => d.startsWith('script-src '));
    const connectSrc = directives.find((d) => d.startsWith('connect-src '));
    const frameAncestors = directives.find((d) => d.startsWith('frame-ancestors '));
    const objectSrc = directives.find((d) => d.startsWith('object-src '));
    if (!scriptSrc) {
      fail(`Missing script-src directive in Content-Security-Policy in ${targetName}/_headers`);
    } else if (/'unsafe-inline'/i.test(scriptSrc)) {
      fail(`Disallowed 'unsafe-inline' in script-src CSP directive in ${targetName}/_headers`);
    }
    if (!frameAncestors || frameAncestors !== "frame-ancestors 'none'") {
      fail(`Expected frame-ancestors 'none' in CSP in ${targetName}/_headers`);
    }
    if (!objectSrc || objectSrc !== "object-src 'none'") {
      fail(`Expected object-src 'none' in CSP in ${targetName}/_headers`);
    }
    if (scriptSrc) {
      const allowedScriptTokens = new Set(["'self'", 'https://static.cloudflareinsights.com']);
      for (const tok of scriptSrc.split(/\s+/).slice(1)) {
        if (!allowedScriptTokens.has(tok)) {
          fail(`Unexpected widened script-src token "${tok}" in ${targetName}/_headers`);
        }
      }
    }
    if (connectSrc) {
      const allowedConnectTokens = new Set(["'self'", 'https://cloudflareinsights.com']);
      for (const tok of connectSrc.split(/\s+/).slice(1)) {
        if (!allowedConnectTokens.has(tok)) {
          fail(`Unexpected widened connect-src token "${tok}" in ${targetName}/_headers`);
        }
      }
    }
  }

  if (isDist) {
    const blocks = [];
    let current = null;
    for (const rawLine of headersText.split(/\r?\n/)) {
      if (!rawLine.trim()) continue;
      if (!/^\s/.test(rawLine)) {
        current = { route: rawLine.trim(), headers: [] };
        blocks.push(current);
      } else if (current) {
        current.headers.push(rawLine.trim());
      }
    }

    const immutableAssets = new Set();
    for (const { route, headers } of blocks) {
      if ((route.startsWith('/js/') || route.startsWith('/styles/')) && !route.includes('*')) {
        const diskPath = path.join(targetDir, route.slice(1));
        if (!fs.existsSync(diskPath) || !fs.statSync(diskPath).isFile()) {
          fail(`Asset route in dist/_headers does not exist in dist/: ${route}`);
        }
        if (headers.some((h) => /^Cache-Control:\s*.*\bimmutable\b/i.test(h))) {
          immutableAssets.add(route);
        }
      }
    }

    for (const sub of ['js', 'styles']) {
      const dir = path.join(targetDir, sub);
      const ext = sub === 'js' ? '.js' : '.css';
      if (!fs.existsSync(dir)) continue;
      for (const file of walk(dir)) {
        if (path.extname(file).toLowerCase() !== ext) continue;
        const webPath = `/${path.relative(targetDir, file).split(path.sep).join('/')}`;
        if (!immutableAssets.has(webPath)) {
          fail(`Missing immutable Cache-Control rule in dist/_headers for ${webPath}`);
        }
      }
    }
  }
}

// 6. File size budgets
const jsDir = path.join(targetDir, 'js');
const findJsBudgetFile = (baseName) => {
  const exact = path.join(jsDir, `${baseName}.js`);
  if (fs.existsSync(exact)) return exact;
  if (isDist && fs.existsSync(jsDir)) {
    const match = fs.readdirSync(jsDir).find((f) => new RegExp(`^${baseName}\\.[a-f0-9]+\\.js$`, 'i').test(f));
    if (match) return path.join(jsDir, match);
  }
  return exact;
};
const sizeBudgets = [
  { full: findJsBudgetFile('charts'), label: `${targetName}/js/charts.js`, maxBytes: 40 * 1024 },
  { full: findJsBudgetFile('app'), label: `${targetName}/js/app.js`, maxBytes: 95 * 1024 },
  // Generated fare explainer data (TICK-P10-02): 0.42 MB for the 93 core stations, so 500 KB leaves a little room
  { full: findJsBudgetFile('explain-data'), label: `${targetName}/js/explain-data.js`, maxBytes: 500 * 1024 },
];
for (const { full, label, maxBytes } of sizeBudgets) {
  if (!fs.existsSync(full)) {
    fail(`Missing budgeted file: ${label}`);
    continue;
  }
  const size = fs.statSync(full).size;
  if (size > maxBytes) {
    fail(
      `File size budget exceeded for ${path.relative(root, full)}: ${(size / 1024).toFixed(1)} KB > ${(maxBytes / 1024).toFixed(0)} KB`
    );
  }
}

// 6b. Boot load budget (TICK-P11-02 P8): what the browser fetches before first paint on each page.
// Counts every script, stylesheet and modulepreload in the HTML (dist preloads cover the static module graph),
// measured gzipped. Lazy views, charts and data loaded by import() are outside the budget on purpose.
if (isDist) {
  const { gzipSync } = await import('node:zlib');
  const bootBudgets = [
    { page: 'index.html', maxRequests: 30, maxKb: 220 },
    { page: 'why-this-price.html', maxRequests: 10, maxKb: 60 },
  ];
  for (const { page, maxRequests, maxKb } of bootBudgets) {
    const htmlPath = path.join(targetDir, page);
    if (!fs.existsSync(htmlPath)) continue;
    const html = fs.readFileSync(htmlPath, 'utf8');
    const refs = new Set();
    for (const m of html.matchAll(/<script\b[^>]*\bsrc="(\.?\/[^"]+)"/g)) refs.add(m[1]);
    for (const m of html.matchAll(/<link\b[^>]*\brel="(?:stylesheet|modulepreload)"[^>]*\bhref="(\.?\/[^"]+)"/g)) refs.add(m[1]);
    let bytes = gzipSync(html).length;
    for (const ref of refs) {
      const file = path.join(targetDir, ref.replace(/^\.?\//, '').split('?')[0]);
      if (fs.existsSync(file)) bytes += gzipSync(fs.readFileSync(file)).length;
    }
    const requests = refs.size + 1;
    const kb = bytes / 1024;
    if (requests > maxRequests) fail(`Boot request budget exceeded for dist/${page}: ${requests} > ${maxRequests}`);
    if (kb > maxKb) fail(`Boot size budget exceeded for dist/${page}: ${kb.toFixed(1)} KB gz > ${maxKb} KB`);
    if (process.env.BUDGET_REPORT) console.log(`boot ${page}: ${requests} requests, ${kb.toFixed(1)} KB gz`);
  }
  const headersText = fs.existsSync(path.join(targetDir, '_headers')) ? fs.readFileSync(path.join(targetDir, '_headers'), 'utf8') : '';
  if (/^\/(?:js|styles)\/\*\s*$/m.test(headersText)) {
    fail('dist/_headers still has a /js/* or /styles/* rule; Cloudflare would join it with the immutable per-file rules');
  }
}

// 7. Rail Data Marketplace (RDM) Open Licence compliance & secret hygiene (ADR-0007)
const rdmChecks = [
  { re: /\bNational Rail\b/i, msg: `Missing mandatory "National Rail" attribution in ${targetName}/index.html (RDM Schedule 1 s.8)` },
  { re: /\bRail Delivery Group\b/i, msg: `Missing mandatory "Rail Delivery Group" publisher attribution in ${targetName}/index.html (RDM Clause 3.3.1)` },
  { re: /\bendorse(?:s|d|ment)?\b/i, msg: `Missing non-endorsement notice in ${targetName}/index.html (RDM Clause 3.3.1)` },
  { re: /as is/i, msg: `Missing "as is" accuracy/liability disclaimer in ${targetName}/index.html (RDM Clauses 3.3.2 & 7.2)` },
];
for (const { re, msg } of rdmChecks) {
  if (!re.test(indexHtml)) fail(msg);
}
// The explainer page shows feed data, so it carries the same attribution, non-endorsement and "as is" notices (TICK-P10-04)
const explainPagePath = path.join(targetDir, 'why-this-price.html');
if (fs.existsSync(explainPagePath)) {
  const explainHtml = fs.readFileSync(explainPagePath, 'utf8');
  for (const { re, msg } of rdmChecks) {
    if (!re.test(explainHtml)) fail(msg.replaceAll('/index.html', '/why-this-price.html'));
  }
  if (/<script\b(?![^>]*\bsrc=)[^>]*>/i.test(explainHtml)) fail(`Inline script in ${targetName}/why-this-price.html (CSP allows script-src 'self' only)`);
}

const gitignorePath = path.join(root, '.gitignore');
if (!fs.existsSync(gitignorePath) || !/^\.dev\.vars\r?$/m.test(fs.readFileSync(gitignorePath, 'utf8'))) {
  fail('.gitignore must ignore .dev.vars to protect RDM API keys (RDM Clause 3.1)');
}

const scanDirs = [targetDir];
const srcDir = path.join(root, 'src');
if (fs.existsSync(srcDir)) scanDirs.push(srcDir);
const secretLiteralRe = /(?:['"]?x-apikey['"]?\s*[:=]|(?:TFL_APP_KEY|RDM_LDBWS_API_KEY|RDM_KB_API_KEY)\s*[:=])\s*['"]?[A-Za-z0-9_-]{16,}['"]?/i;
for (const dir of scanDirs) {
  for (const file of walk(dir)) {
    const ext = path.extname(file).toLowerCase();
    if (!['.js', '.mjs', '.html', '.json', '.jsonc'].includes(ext)) continue;
    const text = fs.readFileSync(file, 'utf8');
    if (secretLiteralRe.test(text)) {
      fail(`Hardcoded RDM x-apikey literal detected in ${path.relative(root, file)}`);
    }
  }
}

const departuresPath = path.join(srcDir, 'departures.js');
if (fs.existsSync(departuresPath)) {
  const depText = fs.readFileSync(departuresPath, 'utf8');
  for (const token of ['National Rail', 'Rail Delivery Group', 'as is', 'generatedAt']) {
    if (!depText.includes(token)) {
      fail(`src/departures.js missing required RDM licence/freshness field "${token}" (ADR-0007)`);
    }
  }
}

// 8. Service worker PRECACHE_ASSETS completeness & existence check (ADR-0005)
const swPath = path.join(targetDir, 'sw.js');
if (fs.existsSync(swPath)) {
  const swText = fs.readFileSync(swPath, 'utf8');
  const precacheMatch = swText.match(/\bconst\s+PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\]/);
  if (!precacheMatch) {
    fail(`Could not parse PRECACHE_ASSETS array in ${targetName}/sw.js`);
  } else {
    const body = precacheMatch[1]
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    const precacheEntries = [];
    for (const m of body.matchAll(/(['"])([^'"]+)\1/g)) {
      precacheEntries.push(m[2]);
    }
    const precacheSet = new Set(precacheEntries.map((e) => e.split(/[?#]/)[0]));

    for (const entry of precacheEntries) {
      if (/^(?:https?:)?\/\//i.test(entry)) {
        fail(`External URL not allowed in ${targetName}/sw.js PRECACHE_ASSETS: ${entry}`);
        continue;
      }
      if (entry === '/') continue;
      const clean = entry.split(/[?#]/)[0];
      if (!clean.startsWith('/')) {
        fail(`Invalid PRECACHE_ASSETS entry in ${targetName}/sw.js (must start with "/"): ${entry}`);
        continue;
      }
      const diskPath = path.join(targetDir, clean.slice(1));
      if (!fs.existsSync(diskPath) || !fs.statSync(diskPath).isFile()) {
        fail(`PRECACHE_ASSETS entry in ${targetName}/sw.js does not exist on disk under ${targetName}/: ${entry}`);
      }
    }

    if (!precacheSet.has('/manifest.webmanifest')) {
      fail(`Missing /manifest.webmanifest in ${targetName}/sw.js PRECACHE_ASSETS`);
    }
    if (![...precacheSet].some((p) => p.startsWith('/fonts/'))) {
      fail(`Missing /fonts/ asset in ${targetName}/sw.js PRECACHE_ASSETS`);
    }

    const assetDirs = [
      { dir: path.join(targetDir, 'js'), ext: '.js' },
      { dir: path.join(targetDir, 'styles'), ext: '.css' },
    ];
    for (const { dir, ext } of assetDirs) {
      if (!fs.existsSync(dir)) continue;
      for (const file of walk(dir)) {
        if (path.extname(file).toLowerCase() !== ext) continue;
        const webPath = `/${path.relative(targetDir, file).split(path.sep).join('/')}`;
        // Ticket tables load on first use and are cached by the fetch handler, so every visitor does not download them on install
        if (/^\/js\/stack-tiers-[a-z0-9-]+(\.[0-9a-f]{8})?\.js$/.test(webPath)) continue;
        if (!precacheSet.has(webPath)) {
          fail(`Runtime asset missing from ${targetName}/sw.js PRECACHE_ASSETS: ${webPath}`);
        }
      }
    }
  }
}

if (failures.length > 0) {
  console.error(`${isDist ? 'Dist bundle integrity' : 'Site hygiene'} checks FAILED:`);
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}

console.log(`${isDist ? 'Dist bundle integrity' : 'Site hygiene'} checks passed.`);
