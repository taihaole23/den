// den.'s website Worker: a tiny program Cloudflare runs in front of the static files.
//
// It only sees addresses listed in run_worker_first (site/wrangler.jsonc): /app… and /join….
// Everything else (the front page, /.well-known/assetlinks.json, images) is served as plain
// files without coming through here.
//
// Rules:
// 1. /join/CODE → 302 → /app/join/CODE (query string kept). Bare /join → /app.
//    302, not 301: browsers remember 301s forever and we may change the layout.
// 2. /app/…: a real file always wins. If there's no file AND the address has no file
//    extension, it's an app page (like /app/settings), so serve the app's index.html (200)
//    and let the app's router draw the right screen. A missing .js/.png stays a 404, so a
//    broken file never gets HTML handed back in its place.

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === '/join' || path === '/join/') {
      return Response.redirect(new URL('/app', url).toString(), 302);
    }
    if (path.startsWith('/join/')) {
      const target = new URL('/app' + path + url.search, url);
      return Response.redirect(target.toString(), 302);
    }

    if (path === '/app' || path.startsWith('/app/')) {
      const res = await env.ASSETS.fetch(request);
      if (res.status !== 404) return res;
      const lastSegment = path.split('/').pop() ?? '';
      if (lastSegment.includes('.')) return res;
      return env.ASSETS.fetch(new URL('/app/', url));
    }

    return env.ASSETS.fetch(request);
  },
};
