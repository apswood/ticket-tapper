import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const pub = path.join(root, 'public');

const failures = [];
const fail = (msg) => failures.push(msg);

// 1. Required production assets exist
for (const rel of ['_headers', 'favicon.svg', 'robots.txt', 'index.html']) {
  if (!fs.existsSync(path.join(pub, rel))) {
    fail(`Missing required public file: ${rel}`);
  }
}

// 2. Scan public/ for third-party scripts/stylesheets and cookies
function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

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
  }

  if (ext === '.css') {
    if (/@import\s+url\(["']?https?:\/\//i.test(text)) {
      fail(`Third-party @import in ${rel}`);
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

if (failures.length > 0) {
  console.error('Site hygiene checks FAILED:');
  for (const f of failures) console.error(` - ${f}`);
  process.exit(1);
}

console.log('Site hygiene checks passed.');
