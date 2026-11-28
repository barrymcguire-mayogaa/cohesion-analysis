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
 * A camera whose link is REPLACED by another video (the same recording moved from YouTube to Bunny, say) keeps its
 * set-up too: it follows the camera (Barry, 28 Nov 2026) — with the same shift when the period starts change in that
 * save. Never over a set-up already filed under the new link, and not when cameras are only re-ordered or removed.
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
const allIds = meta => { const out = []; for (let n = 0; n < 12; n++) { const c = camera(meta, n); if (c && c.id) out.push(c.id); } return out; };
// the set-up's moments keep their place in the match when the camera's period starts moved in this save
function shiftRefs(e, was, now) {
  if (!was || !e || !Array.isArray(e.refs)) return;
  const steps = was.starts.map((at, i) => ({ at, to: now.starts[i] })).filter(x => x.at !== null && x.to !== null).sort((a, b) => a.at - b.at);
  if (!steps.some(x => x.to !== x.at)) return;
  e.refs.forEach(r => { const t = +r.t || 0; let d = steps[0].to - steps[0].at; steps.forEach(x => { if (t >= x.at) d = x.to - x.at; }); r.t = Math.round((t + d) * 100) / 100; });
}
function refilePitch(prevMeta, nextMeta) {
  const next = nextMeta, ps = next && next.pitchSetup;
  if (!ps || typeof ps !== 'object' || Array.isArray(ps)) return next;
  const prev = obj(prevMeta), prevIds = allIds(prev), nextIds = allIds(next);
  // 1. a camera whose link was REPLACED by a new one in this save: its set-up follows the camera
  for (let n = 0; n < 12; n++) {
    const was = camera(prev, n), now = camera(next, n); if (!was || !now || !was.id || !now.id || was.id === now.id) continue;
    if (nextIds.includes(was.id) || prevIds.includes(now.id)) continue;      // (cameras re-ordered or one removed: not a replaced link)
    if (!ps[was.id] || ps[now.id]) continue;
    shiftRefs(ps[was.id], was, now); ps[now.id] = ps[was.id]; delete ps[was.id];
  }
  // 2. a camera that had no link when its set-up was made ('idx<n>') and has one now
  Object.keys(ps).forEach(k => {
    const m = /^idx(\d+)$/.exec(k); if (!m) return;
    const n = +m[1], now = camera(next, n); if (!now || !now.id || ps[now.id]) return;
    const was = camera(prev, n), e = ps[k];
    if (was && !was.id) shiftRefs(e, was, now);
    ps[now.id] = e; delete ps[k];
  });
  return next;
}
module.exports = { refilePitch };
