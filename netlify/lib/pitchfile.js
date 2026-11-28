/**
 * 📐 Pitch set-up: keep each camera's set-up filed under what the camera is called NOW.
 *
 * meta.pitchSetup is keyed by the camera's video id — or 'idx<n>' (camera n, counting from 0) while that camera has no
 * video link yet: a game started in the desktop app and uploaded with "Add later". When the link is added afterwards
 * (Library › Edit game, an Admin re-parse, a desktop Sync) the set-up would stay under 'idx<n>' and never be found
 * again. refilePitch moves it under the new video id, on every save of the game's details.
 *
 * The set-up's moments are times on the video. If the period start times changed in the same save that added the link
 * (the linked video starts earlier / later than the file the set-up was made on), each moment moves by the shift of
 * its own period (new start − old start), as the game's events do.
 *
 * Only an 'idx<n>' set-up of a camera that now has a link is moved, and never over a set-up already filed under that
 * link. A link CHANGED from one video to another is left alone (it may be different footage).
 *
 *   refilePitch(prevMeta, nextMeta) → nextMeta (changed in place when something was re-filed)
 */
const PER = ['half1Start', 'half2Start', 'et1Start', 'et2Start'];
const obj = m => { if (typeof m === 'string') { try { m = JSON.parse(m); } catch (_) { m = null; } } return m && typeof m === 'object' ? m : {}; };
const num = v => (typeof v === 'number' && isFinite(v)) ? v : null;
// camera n of a game: its video id ('' when it has none) and its period starts
function camera(meta, n) {
  const a = Array.isArray(meta.angles) ? meta.angles[n] : null, src = a || (n === 0 ? meta : null);
  if (!src) return null;
  const id = String((a && a.youtubeId) || (n === 0 ? meta.youtubeId : '') || '').trim();
  return { id, starts: PER.map(f => num(src[f] != null ? src[f] : (n === 0 ? meta[f] : null))) };
}
function refilePitch(prevMeta, nextMeta) {
  const next = nextMeta, ps = next && next.pitchSetup;
  if (!ps || typeof ps !== 'object' || Array.isArray(ps)) return next;
  const prev = obj(prevMeta);
  Object.keys(ps).forEach(k => {
    const m = /^idx(\d+)$/.exec(k); if (!m) return;
    const n = +m[1], now = camera(next, n); if (!now || !now.id || ps[now.id]) return;
    const was = camera(prev, n), e = ps[k];
    // the moments keep their place in the match: shifted only when this camera had no link before and its starts moved
    if (was && !was.id && e && Array.isArray(e.refs)) {
      const steps = was.starts.map((at, i) => ({ at, to: now.starts[i] })).filter(x => x.at !== null && x.to !== null).sort((a, b) => a.at - b.at);
      if (steps.some(x => x.to !== x.at)) e.refs.forEach(r => { const t = +r.t || 0; let d = steps[0].to - steps[0].at; steps.forEach(x => { if (t >= x.at) d = x.to - x.at; }); r.t = Math.round((t + d) * 100) / 100; });
    }
    ps[now.id] = e; delete ps[k];
  });
  return next;
}
module.exports = { refilePitch };
