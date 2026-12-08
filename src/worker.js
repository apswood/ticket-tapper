/**
 * Ticket Tapper Cloudflare Worker Entrypoint.
 *
 * NOTE: Cloudflare workerd requires the main entrypoint module to export ONLY
 * `default` (ExportedHandler) or valid WorkerEntrypoint classes/functions —
 * helper constants and pure logic live in ./departures.js.
 */
import { handleDepartures } from './departures.js';
import { recordTraffic } from './traffic.js';

async function handleRequest(request, env, ctx) {
  const url = new URL(request.url);
  if (url.pathname === '/api/departures') {
    return handleDepartures(request, env, ctx);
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
