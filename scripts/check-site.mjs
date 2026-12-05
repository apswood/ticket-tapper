import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const pub = path.join(root, 'public');

const failures = [];
const fail = (msg) => failures.push(msg);

// 1. Required production assets exist
for (const rel of [
  '_headers',
  'favicon.svg',
  'robots.txt',
  'index.html',
  '404.html',
  'manifest.webmanifest',
  'sw.js',
  'apple-touch-icon.png',
  'og-image.png',
]) {
  if (!fs.existsSync(path.join(pub, rel))) {
    fail(`Missing required public file: ${rel}`);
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
  if (cleaned.startsWith('/')) {
    return path.join(pub, cleaned.slice(1));
  }
  return path.resolve(path.dirname(fromFile), cleaned);
}

// 2. Scan public/ for third-party scripts/stylesheets, cookies, and broken local refs
const files = walk(pub);
for (const file of files) {
  const ext = path.extname(file).toLowerCase();
  if (!['.html', '.css', '.js'].includes(ext)) continue;
  const rel = path.relative(root, file);
  const text = fs.readFileSync(file, 'utf8');

  if (/\bdocument\.cookie\b/.test(text)) {
    fail(`Cookie usage found in ${rel}`);
  }

  if (ext === '.html') {
    const thirdPartyScript = /<script[^>]+src\s*=\s*["']?https?:\/\//i;
    const thirdPartyCss = /<link[^>]+rel\s*=\s*["']?stylesheet["']?[^>]*href\s*=\s*["']?https?:\/\//i;
    const thirdPartyCssAlt = /<link[^>]+href\s*=\s*["']?https?:\/\/[^>]*rel\s*=\s*["']?stylesheet/i;
    if (thirdPartyScript.test(text)) fail(`Third-party script in ${rel}`);
    if (thirdPartyCss.test(text) || thirdPartyCssAlt.test(text)) fail(`Third-party stylesheet in ${rel}`);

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

// 3. No em dashes in UI markup, stylesheets, or README
for (const rel of [
  'public/index.html',
  'public/styles/app.css',
  'public/styles/br.css',
  'README.md',
]) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) continue;
  const text = fs.readFileSync(p, 'utf8');
  if (text.includes('\u2014')) {
    fail(`Em dash found in ${rel}`);
  }
}

// 4. Required interactive DOM hooks expected by app.js exist in index.html
const indexHtml = fs.readFileSync(path.join(pub, 'index.html'), 'utf8');
for (const id of ['btn-favourite', 'btn-copy-link', 'theme-toggle']) {
  if (!new RegExp(`id=["']${id}["']`).test(indexHtml)) {
    fail(`Missing #${id} in public/index.html`);
  }
}

// 5. public/_headers has valid CSP without 'unsafe-inline' in script-src
const headersPath = path.join(pub, '_headers');
if (fs.existsSync(headersPath)) {
  const headersText = fs.readFileSync(headersPath, 'utf8');
  const cspMatch = headersText.match(/^\s*Content-Security-Policy:\s*(.+)$/m);
  if (!cspMatch) {
    fail('Missing Content-Security-Policy header in public/_headers');
  } else {
    const directives = cspMatch[1]
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean);
    const scriptSrc = directives.find((d) => d.startsWith('script-src '));
    if (!scriptSrc) {
      fail('Missing script-src directive in Content-Security-Policy in public/_headers');
    } else if (/'unsafe-inline'/i.test(scriptSrc)) {
      fail("Disallowed 'unsafe-inline' in script-src CSP directive in public/_headers");
    }
  }
}

// 6. File size budgets
const sizeBudgets = [
  { rel: 'public/js/charts.js', maxBytes: 40 * 1024 },
  { rel: 'public/js/app.js', maxBytes: 95 * 1024 },
];
for (const { rel, maxBytes } of sizeBudgets) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) {
    fail(`Missing budgeted file: ${rel}`);
    continue;
  }
  const size = fs.statSync(full).size;
  if (size > maxBytes) {
    fail(
      `File size budget exceeded for ${rel}: ${(size / 1024).toFixed(1)} KB > ${(maxBytes / 1024).toFixed(0)} KB`
    );
  }
}

if (failures.length > 0) {
  console.error('Site hygiene checks FAILED:');
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}

console.log('Site hygiene checks passed.');
