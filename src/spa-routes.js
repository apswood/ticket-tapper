/**
 * Canonical trackable clean-path SPA routes served by /index.html.
 *
 * Kept out of src/worker.js because Cloudflare workerd requires the entrypoint
 * module to export only `default` (ExportedHandler).
 */

export const SPA_PAGE_PATHS = Object.freeze([
  '/',
  '/calculator',
  '/planner',
  '/cross-london',
  '/anomalies',
  '/benchmark',
  '/fares',
  '/stations',
  '/zones',
  '/disclaimer',
]);

const SPA_PAGE_SET = new Set(SPA_PAGE_PATHS);

/**
 * If pathname is a trailing-slash variant of an allowlisted SPA page
 * (e.g. "/fares/" -> "/fares"), return the canonical path; else null.
 */
export function canonicalSpaPath(pathname) {
  if (typeof pathname !== 'string' || pathname.length <= 1 || !pathname.endsWith('/')) {
    return null;
  }
  const trimmed = pathname.replace(/\/+$/, '') || '/';
  return SPA_PAGE_SET.has(trimmed) ? trimmed : null;
}

/** True when pathname should serve /index.html while preserving pathname for TRAFFIC logging. */
export function isSpaPagePath(pathname) {
  return SPA_PAGE_SET.has(pathname) && pathname !== '/';
}
