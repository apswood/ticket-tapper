/**
 * Ticket Tapper Cloudflare Worker Entrypoint.
 *
 * NOTE: Cloudflare workerd requires the main entrypoint module to export ONLY
 * `default` (ExportedHandler) or valid WorkerEntrypoint classes/functions —
 * helper constants and pure logic live in ./departures.js.
 */
import { handleDepartures } from './departures.js';
import { canonicalSpaPath, isSpaPagePath } from './spa-routes.js';
import { recordTraffic } from './traffic.js';

async function handleRequest(request, env, ctx) {
  const url = new URL(request.url);
  if (url.pathname === '/api/departures') {
    return handleDepartures(request, env, ctx);
  }
  const canonical = canonicalSpaPath(url.pathname);
  if (canonical && (request.method === 'GET' || request.method === 'HEAD')) {
    const dest = new URL(request.url);
    dest.pathname = canonical;
    return Response.redirect(dest.toString(), 301);
  }
  if (isSpaPagePath(url.pathname) && (request.method === 'GET' || request.method === 'HEAD') && env?.ASSETS?.fetch) {
    const assetUrl = new URL('/', request.url);
    return env.ASSETS.fetch(new Request(assetUrl.toString(), request));
  }
  if (env?.ASSETS?.fetch) {
    return env.ASSETS.fetch(request);
  }
  return new Response('Not Found', { status: 404 });
}

export default {
  async fetch(request, env, ctx) {
    const response = await handleRequest(request, env, ctx);
    recordTraffic(env, request, response);
    return response;
  },
};
