// TICK-P11-02: build helpers for cache headers and modulepreload
import test from 'node:test';
import assert from 'node:assert/strict';
import { staticImports, stripWildcardAssetRules } from '../scripts/build-dist.mjs';

test('staticImports finds static imports and re-exports, not dynamic import()', () => {
  const src = [
    "import { a } from './a.js';",
    "import './side-effect.js';",
    "export { b } from '../b.js';",
    "import {\n  c,\n  d,\n} from './cd.js';",
    "const lazy = () => import('./lazy.js');",
    "import x from 'https://example.com/x.js';",
  ].join('\n');
  assert.deepEqual(staticImports(src).sort(), ['../b.js', './a.js', './cd.js', './side-effect.js']);
});

test('stripWildcardAssetRules drops /js/* and /styles/* blocks only', () => {
  const input = [
    '/*',
    '  X-Frame-Options: DENY',
    '',
    '/js/*',
    '  Cache-Control: public, max-age=0, must-revalidate',
    '',
    '/styles/*',
    '  Cache-Control: public, max-age=0, must-revalidate',
    '',
    '/fonts/*',
    '  Cache-Control: public, max-age=31536000, immutable',
  ].join('\n');
  const out = stripWildcardAssetRules(input);
  assert.ok(!out.includes('/js/*'));
  assert.ok(!out.includes('/styles/*'));
  assert.ok(!out.includes('must-revalidate'));
  assert.ok(out.includes('X-Frame-Options: DENY'));
  assert.ok(out.includes('/fonts/*'));
});
