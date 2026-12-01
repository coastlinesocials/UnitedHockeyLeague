// UHL Worker: serves the site, plus a small, read only bridge to EA's Pro Clubs stats.
// Only these lookups are allowed, and EA answers are cached for 2 minutes so we never hammer EA.

const EA_BASE = 'https://proclubs.ea.com/api/nhl';
const KINDS = {
  search: { path: '/clubs/search', params: (u) => ({ clubName: u.get('name') || '' }) },
  info: { path: '/clubs/info', params: (u) => ({ clubIds: u.get('club') || '' }) },
  matches: { path: '/clubs/matches', params: (u) => ({ matchType: u.get('matchType') || 'club_private', clubIds: u.get('club') || '' }) },
  members: { path: '/members/stats', params: (u) => ({ clubId: u.get('club') || '' }) },
};
const PLATFORMS = ['common-gen5', 'common-gen4', 'ps5', 'xbox-series-xs', 'ps4', 'xboxone'];

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}

async function ea(url) {
  const u = url.searchParams;
  const kind = KINDS[u.get('kind')];
  if (!kind) return json({ error: 'Unknown lookup' }, 400);
  const platform = PLATFORMS.includes(u.get('platform')) ? u.get('platform') : 'common-gen5';
  const q = new URLSearchParams({ platform, ...kind.params(u) });
  for (const v of q.values()) if (v.length > 80) return json({ error: 'Too long' }, 400);
  const target = EA_BASE + kind.path + '?' + q.toString();

  const cache = caches.default;
  const key = new Request(target);
  let hit = await cache.match(key);
  if (hit) {
    return json({ target, cached: true, status: hit.status, ms: Number(hit.headers.get('x-ea-ms') || 0), contentType: hit.headers.get('content-type'), body: await hit.text() });
  }
  const t0 = Date.now();
  let up, body = '', err = '';
  try {
    up = await fetch(target, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Referer': 'https://www.ea.com/',
        'Origin': 'https://www.ea.com',
      },
      cf: { cacheTtl: 0 },
    });
    body = await up.text();
  } catch (e) {
    err = String(e && e.message || e);
  }
  const ms = Date.now() - t0;
  if (up && up.ok) {
    await cache.put(key, new Response(body, { status: up.status, headers: { 'content-type': up.headers.get('content-type') || 'application/json', 'cache-control': 'public, max-age=120', 'x-ea-ms': String(ms) } }));
  }
  return json({ target, cached: false, status: up ? up.status : 0, ms, contentType: up ? up.headers.get('content-type') : '', error: err, body: body.slice(0, 400000) });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/game-day-region' && request.method === 'GET') {
      const cf = request.cf || {};
      const lat = Number(cf.latitude), lon = Number(cf.longitude);
      if (cf.latitude == null || cf.longitude == null || !Number.isFinite(lat) || !Number.isFinite(lon)) return json({error:'Region unavailable'}, 503);
      return json({lat:Math.round(lat),lon:Math.round(lon)});
    }
    if (url.pathname === '/api/ea' && request.method === 'GET') return ea(url);
    if (url.pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);
    return env.ASSETS.fetch(request);
  },
};
