import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const pubDir = path.join(root, 'public');
const distDir = path.join(root, 'dist');

// Cloudflare Web Analytics: the site ID is public (not a credential). It lives in
// site.config.json under a name without "token"/"key" so secret scanners ignore it.
// Override with CF_WEB_ANALYTICS_SITE_ID; skip entirely with --no-analytics (local dev).
const ANALYTICS_PLACEHOLDER = '<!-- cf-web-analytics -->';

function webAnalyticsSnippet() {
  if (process.argv.includes('--no-analytics')) return '';
  let siteId = process.env.CF_WEB_ANALYTICS_SITE_ID || '';
  if (!siteId) {
    const cfgPath = path.join(root, 'site.config.json');
    if (fs.existsSync(cfgPath)) {
      siteId = JSON.parse(fs.readFileSync(cfgPath, 'utf8')).cfWebAnalyticsBeacon || '';
    }
  }
  if (!/^[a-f0-9]{32}$/i.test(siteId)) return '';
  return `<script type='module' src='https://static.cloudflareinsights.com/beacon.min.js' data-cf-beacon='{"token": "${siteId}"}'></script>`;
}

function sha256Short(bufOrStr) {
  return crypto.createHash('sha256').update(bufOrStr).digest('hex').slice(0, 8);
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function listAssets(dir, ext, baseDir = dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listAssets(fullPath, ext, baseDir));
    } else if (entry.isFile() && entry.name.endsWith(ext)) {
      out.push(path.relative(baseDir, fullPath).split(path.sep).join('/'));
    }
  }
  return out.sort();
}

function addHashToName(filename, hash) {
  const ext = path.extname(filename);
  const base = filename.slice(0, -ext.length);
  return `${base}.${hash}${ext}`;
}

function rewriteRelativeImports(source, dirName, nameMap, fromRel = '') {
  let out = source;
  const fromDir = fromRel ? path.posix.dirname(fromRel) : '.';
  for (const [origName, hashedName] of nameMap.entries()) {
    let relOrig = path.posix.relative(fromDir, origName);
    if (!relOrig.startsWith('.')) relOrig = `./${relOrig}`;
    let relHashed = path.posix.relative(fromDir, hashedName);
    if (!relHashed.startsWith('.')) relHashed = `./${relHashed}`;

    // Match relative imports (e.g. './origName', '../origName', './views/foo.js?v=...')
    const re = new RegExp(`(['"])${escapeRegExp(relOrig)}(?:\\?v=[^'"\\s]*)?\\1`, 'g');
    out = out.replace(re, `$1${relHashed}$1`);

    // Also match '/dirName/origName' or './dirName/origName' with optional ?v=
    const rePath = new RegExp(
      `(['"])(\\.?\\/${escapeRegExp(dirName)}\\/)${escapeRegExp(origName)}(?:\\?v=[^'"\\s]*)?\\1`,
      'g'
    );
    out = out.replace(rePath, `$1$2${hashedName}$1`);
  }
  return out;
}

function rewriteHtmlRefs(html, assetMap) {
  let out = html;
  for (const [origRel, hashedRel] of assetMap.entries()) {
    // origRel is e.g. "js/app.js" or "styles/app.css"
    const re = new RegExp(
      `(['"])(\\.?\\/)?${escapeRegExp(origRel)}(?:\\?v=[^'"\\s]*)?\\1`,
      'g'
    );
    out = out.replace(re, (_, quote, prefix = '') => `${quote}${prefix}${hashedRel}${quote}`);
  }
  return out;
}

export function stripWildcardAssetRules(headersText) {
  const out = [];
  let skipping = false;
  for (const line of headersText.split(/\r?\n/)) {
    if (line.trim() && !/^\s/.test(line)) skipping = line.trim() === '/js/*' || line.trim() === '/styles/*';
    if (!skipping) out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}

// Static import graph of an ES module (dynamic import() is left out on purpose: those load on demand)
export function staticImports(source) {
  const specs = new Set();
  const re = /(?:^|[;\n}])\s*(?:import|export)\s+(?:[^'"()]*?\sfrom\s+)?(['"])(\.{1,2}\/[^'"]+)\1/g;
  let m;
  while ((m = re.exec(source))) specs.add(m[2]);
  return [...specs];
}

// modulepreload links for every module the entry imports statically, so the browser fetches the
// whole boot graph at once instead of discovering it one level at a time (TICK-P11-02).
function modulePreloadLinks(html, jsDir) {
  const entries = [...html.matchAll(/<script\s+type="module"\s+src="\.\/(js\/[^"]+)"/g)].map((m) => m[1]);
  const seen = new Set();
  const visit = (rel) => {
    if (seen.has(rel)) return;
    const file = path.join(jsDir, '..', rel);
    if (!fs.existsSync(file)) return;
    seen.add(rel);
    for (const spec of staticImports(fs.readFileSync(file, 'utf8'))) {
      visit(path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec.split('?')[0])));
    }
  };
  entries.forEach(visit);
  entries.forEach((e) => seen.delete(e));
  return [...seen].sort().map((rel) => `  <link rel="modulepreload" href="./${rel}">`).join('\n');
}

function build() {
  if (!fs.existsSync(pubDir)) {
    throw new Error(`Missing public directory: ${pubDir}`);
  }

  // 1. Fresh copy of public/ -> dist/
  fs.rmSync(distDir, { recursive: true, force: true });
  copyDir(pubDir, distDir);

  const jsDir = path.join(distDir, 'js');
  const stylesDir = path.join(distDir, 'styles');

  const jsFiles = listAssets(jsDir, '.js').filter((name) => name !== 'sw.js');
  const cssFiles = listAssets(stylesDir, '.css');

  // Read original sources once
  const origJsSource = new Map(
    jsFiles.map((name) => [name, fs.readFileSync(path.join(jsDir, name), 'utf8')])
  );
  const origCssSource = new Map(
    cssFiles.map((name) => [name, fs.readFileSync(path.join(stylesDir, name), 'utf8')])
  );

  // 2. Iteratively hash & rewrite JS/CSS imports until hashes stabilize
  let jsNameMap = new Map(jsFiles.map((name) => [name, addHashToName(name, sha256Short(origJsSource.get(name)))]));
  let cssNameMap = new Map(cssFiles.map((name) => [name, addHashToName(name, sha256Short(origCssSource.get(name)))]));

  let rewrittenJs = new Map();
  let rewrittenCss = new Map();

  // Each pass pushes hashes one import level up, so allow as many passes as there are modules
  let converged = false;
  for (let pass = 0; pass <= jsFiles.length + cssFiles.length; pass++) {
    let changed = false;
    const nextJsNameMap = new Map();
    const nextCssNameMap = new Map();

    for (const name of jsFiles) {
      const text = rewriteRelativeImports(origJsSource.get(name), 'js', jsNameMap, name);
      rewrittenJs.set(name, text);
      const hashed = addHashToName(name, sha256Short(text));
      nextJsNameMap.set(name, hashed);
      if (hashed !== jsNameMap.get(name)) changed = true;
    }

    for (const name of cssFiles) {
      const text = rewriteRelativeImports(origCssSource.get(name), 'styles', cssNameMap, name);
      rewrittenCss.set(name, text);
      const hashed = addHashToName(name, sha256Short(text));
      nextCssNameMap.set(name, hashed);
      if (hashed !== cssNameMap.get(name)) changed = true;
    }

    jsNameMap = nextJsNameMap;
    cssNameMap = nextCssNameMap;
    if (!changed) {
      converged = true;
      break;
    }
  }
  if (!converged) throw new Error('Asset hashes did not settle: check for an import cycle');

  // Write hashed JS/CSS files and remove unhashed copies in dist/
  const assetMap = new Map(); // "js/app.js" -> "js/app.<hash>.js"
  for (const name of jsFiles) {
    const hashed = jsNameMap.get(name);
    fs.writeFileSync(path.join(jsDir, hashed), rewrittenJs.get(name), 'utf8');
    fs.unlinkSync(path.join(jsDir, name));
    assetMap.set(`js/${name}`, `js/${hashed}`);
  }
  for (const name of cssFiles) {
    const hashed = cssNameMap.get(name);
    fs.writeFileSync(path.join(stylesDir, hashed), rewrittenCss.get(name), 'utf8');
    fs.unlinkSync(path.join(stylesDir, name));
    assetMap.set(`styles/${name}`, `styles/${hashed}`);
  }

  // 3. Rewrite HTML files in dist/ (and inject the analytics beacon)
  const analyticsSnippet = webAnalyticsSnippet();
  for (const entry of fs.readdirSync(distDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.html')) continue;
    const htmlPath = path.join(distDir, entry.name);
    const html = fs.readFileSync(htmlPath, 'utf8').replace(ANALYTICS_PLACEHOLDER, analyticsSnippet);
    let out = rewriteHtmlRefs(html, assetMap);
    const preloads = modulePreloadLinks(out, jsDir);
    if (preloads) out = out.replace(/(\s*<\/head>)/i, `\n${preloads}$1`);
    fs.writeFileSync(htmlPath, out, 'utf8');
  }

  // 4. Update precache asset list & cache name in dist/sw.js
  const swPath = path.join(distDir, 'sw.js');
  if (fs.existsSync(swPath)) {
    let sw = fs.readFileSync(swPath, 'utf8');
    for (const [origRel, hashedRel] of assetMap.entries()) {
      const re = new RegExp(`(['"])\\/${escapeRegExp(origRel)}(?:\\?v=[^'"\\s]*)?\\1`, 'g');
      sw = sw.replace(re, `$1/${hashedRel}$1`);
    }
    const buildHash = sha256Short([...assetMap.values()].join('|'));
    sw = sw.replace(
      /(const\s+CACHE_NAME\s*=\s*['"])([^'"]+)(['"])/,
      `$1$2-${buildHash}$3`
    );
    fs.writeFileSync(swPath, sw, 'utf8');
  }

  // 5. Append immutable Cache-Control rules for hashed assets in dist/_headers
  const headersPath = path.join(distDir, '_headers');
  if (fs.existsSync(headersPath)) {
    // Drop the source tree's revalidate-always rules for /js/* and /styles/*: every file there is
    // fingerprinted in dist/, and Cloudflare joins the headers of all matching rules, so keeping
    // them would send "max-age=0, must-revalidate, ..., immutable" for the same file (TICK-P11-02).
    const existing = stripWildcardAssetRules(fs.readFileSync(headersPath, 'utf8')).trimEnd();
    const immutableBlocks = [...assetMap.values()]
      .sort()
      .map((hashedRel) => `/${hashedRel}\n  Cache-Control: public, max-age=31536000, immutable`)
      .join('\n\n');
    fs.writeFileSync(headersPath, `${existing}\n\n${immutableBlocks}\n`, 'utf8');
  }

  console.log(`Built dist/ with ${assetMap.size} fingerprinted assets:`);
  for (const [origRel, hashedRel] of assetMap.entries()) {
    console.log(`  /${origRel} -> /${hashedRel}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) build();
