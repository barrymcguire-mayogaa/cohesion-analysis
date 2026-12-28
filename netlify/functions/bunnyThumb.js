/**
 * Netlify Function: bunnyThumb — where a Bunny Stream video's CURRENT thumbnail lives.
 *
 * Bunny keeps its automatic picture at <guid>/thumbnail.jpg, but a picture uploaded for the video in Bunny's
 * dashboard is stored under its own name (<guid>/thumbnail_<hash>.jpg) and thumbnail.jpg goes on showing the
 * automatic frame. The name is not guessable; Bunny's public player page states it. That page cannot be read from
 * a browser on another site, so this function reads it and answers with a redirect to the picture — the Library's
 * <img> points here (Barry, Nov 2026: the uploaded thumbnail did not show on the Derry v Offaly tile).
 *
 *   GET /.netlify/functions/bunnyThumb?id=<video guid>
 *        -> 302 to https://<host>/<guid>/<thumbnail file>      (thumbnail.jpg when the page names nothing else)
 *        -> 400 when id is not a Bunny video id
 *
 * No API key, no sign-in: it only repeats what Bunny's public player page says, for the libraries listed below.
 * The answer is cached for 10 minutes (browser and Netlify's CDN), so a Library full of tiles costs few calls.
 */
// The libraries a video may be in (one for games, one for training — Barry, Nov 2026), the default first.
// TO ADD A LIBRARY: one line here, and the same line in cohesion-player.js (BUNNY_LIBS).
// BUNNY_LIBRARIES="id:host,id:host" replaces the list (BUNNY_LIBRARY / BUNNY_HOST, the old single pair, still work).
const LIBS = (process.env.BUNNY_LIBRARIES
  ? process.env.BUNNY_LIBRARIES.split(',').map(x => x.trim().split(':')).filter(x => x.length === 2 && x[0] && x[1]).map(x => ({ id: x[0], host: x[1] }))
  : process.env.BUNNY_LIBRARY && process.env.BUNNY_HOST ? [{ id: process.env.BUNNY_LIBRARY, host: process.env.BUNNY_HOST }]
  : [{ id: '820929', host: 'vz-328a2303-060.b-cdn.net' }, { id: '825115', host: 'vz-91e05972-2fa.b-cdn.net' }, { id: '851918', host: 'vz-f466905d-a71.b-cdn.net' }, { id: '855996', host: 'vz-ff183698-41f.b-cdn.net' }]);
const SITE = 'https://cohesion-team-analysis.netlify.app/';
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// the thumbnail file the player page names for this video ('' when it names none)
function thumbFileIn(html, id, host) {
  const esc = String(host || LIBS[0].host).replace(/\./g, '\\.');
  const m = String(html || '').match(new RegExp('https://' + esc + '/' + id + '/(thumbnail[A-Za-z0-9_-]{0,40}\\.(?:jpg|jpeg|png|webp))', 'i'));
  return m ? m[1] : '';
}

exports.handler = async (event) => {
  const id = String((event.queryStringParameters || {}).id || '').trim().toLowerCase();
  if (!ID.test(id)) return { statusCode: 400, headers: { 'Content-Type': 'text/plain' }, body: 'not a Bunny video id' };
  // each library's player page is asked in turn; the first that names this video's picture is the video's library
  let file = '', host = LIBS[0].host;
  for (const lib of LIBS) {
    try {
      const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 5000);
      const r = await fetch('https://player.mediadelivery.net/play/' + lib.id + '/' + id, { headers: { Referer: SITE }, signal: ac.signal });
      clearTimeout(timer);
      if (!r.ok) continue;
      const f = thumbFileIn(await r.text(), id, lib.host);
      if (f) { file = f; host = lib.host; break; }
    } catch (_) { /* Bunny's page did not answer: the next library, or the automatic picture */ }
  }
  const found = !!file;
  return {
    statusCode: 302,
    headers: {
      Location: 'https://' + host + '/' + id + '/' + (file || 'thumbnail.jpg'),
      // a miss is kept only briefly, so a passing fault at Bunny does not pin the automatic picture
      'Cache-Control': 'public, max-age=' + (found ? 600 : 60),
      'Netlify-CDN-Cache-Control': 'public, max-age=' + (found ? 600 : 60),
    },
    body: '',
  };
};
exports.thumbFileIn = thumbFileIn;
exports.LIBS = LIBS;
