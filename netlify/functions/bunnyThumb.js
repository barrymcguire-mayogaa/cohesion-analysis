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
 * No API key, no sign-in: it only repeats what Bunny's public player page says, for the one library and host below.
 * The answer is cached for 10 minutes (browser and Netlify's CDN), so a Library full of tiles costs few calls.
 */
const LIBRARY = process.env.BUNNY_LIBRARY || '820929';
const HOST = process.env.BUNNY_HOST || 'vz-328a2303-060.b-cdn.net';
const SITE = 'https://cohesion-team-analysis.netlify.app/';
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// the thumbnail file the player page names for this video ('' when it names none)
function thumbFileIn(html, id) {
  const esc = HOST.replace(/\./g, '\\.');
  const m = String(html || '').match(new RegExp('https://' + esc + '/' + id + '/(thumbnail[A-Za-z0-9_-]{0,40}\\.(?:jpg|jpeg|png|webp))', 'i'));
  return m ? m[1] : '';
}

exports.handler = async (event) => {
  const id = String((event.queryStringParameters || {}).id || '').trim().toLowerCase();
  if (!ID.test(id)) return { statusCode: 400, headers: { 'Content-Type': 'text/plain' }, body: 'not a Bunny video id' };
  let file = '';
  try {
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 6000);
    const r = await fetch('https://player.mediadelivery.net/play/' + LIBRARY + '/' + id, { headers: { Referer: SITE }, signal: ac.signal });
    clearTimeout(timer);
    if (r.ok) file = thumbFileIn(await r.text(), id);
  } catch (_) { /* Bunny's page did not answer: the automatic picture is the answer */ }
  const found = !!file;
  return {
    statusCode: 302,
    headers: {
      Location: 'https://' + HOST + '/' + id + '/' + (file || 'thumbnail.jpg'),
      // a miss is kept only briefly, so a passing fault at Bunny does not pin the automatic picture
      'Cache-Control': 'public, max-age=' + (found ? 600 : 60),
      'Netlify-CDN-Cache-Control': 'public, max-age=' + (found ? 600 : 60),
    },
    body: '',
  };
};
exports.thumbFileIn = thumbFileIn;
