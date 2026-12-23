/**
 * YOUTUBE BACKUPS for Bunny Stream videos (Barry, 23 Dec 2026): if the streaming credit runs out, games must still play.
 *
 * A game's meta.videoBackups = { "<bunny video id>": "<11-character YouTube id>" } — one entry per Bunny video of the game
 * (the main video and any extra camera). Keyed by the Bunny id, not by camera position, so re-ordering or re-saving the
 * cameras cannot attach a backup to the wrong video. The backup is THE SAME FILE put on YouTube (Barry: "always the same
 * file"), so it uses the Bunny video's own start times — nothing else is stored.
 *
 * The map is the server's, like meta.released: gameAdmin 'videoBackups' sets it; updateMeta keeps whatever is stored, so a
 * page saving game details from an older copy can neither set nor lose it. An upload may bring one (Add Game); an upload
 * that brings none keeps the stored one.
 *
 * THE SWITCH ("play every game from its backup"): one small file in the crests bucket (the only general file store there
 * is — no table, no schema change). Read by data 'videoBackups'; set by an admin through gameAdmin 'backupSwitch'.
 */
const BUNNY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const SWITCH_BUCKET = 'crests', SWITCH_FILE = '_video-backup-switch.json';

// anything → a clean map (bad keys / values dropped; at most 12 videos a game); null when nothing valid is left
function cleanBackups(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const out = {}; let n = 0;
  Object.keys(o).forEach(k => { const id = String(k).trim().toLowerCase(), y = String(o[k] == null ? '' : o[k]).trim();
    if (n < 12 && BUNNY_ID.test(id) && YT_ID.test(y)) { out[id] = y; n++; } });
  return n ? out : null;
}
// the Bunny videos of a game, in camera order: [{id, label}]
function bunnyVideosOf(meta) {
  const m = meta && typeof meta === 'object' ? meta : {}, out = [], seen = {};
  const add = (id, label) => { id = String(id == null ? '' : id).trim().toLowerCase(); if (BUNNY_ID.test(id) && !seen[id]) { seen[id] = 1; out.push({ id, label }); } };
  const A = Array.isArray(m.angles) ? m.angles : [];
  add((A[0] && A[0].youtubeId) || m.youtubeId, (A[0] && A[0].label) || 'Main');
  A.slice(1).forEach((a, i) => { if (a) add(a.youtubeId, a.label || ('Angle ' + (i + 2))); });
  return out;
}
// keep on `next` the map stored on `prev`, with a valid `incoming` map laid over it; remove the key when there is none
function carryBackups(next, prevMeta, incoming) {
  // (an upload's list is laid OVER the stored one: a re-parse that shows only some cameras cannot drop the others' backups)
  const use = cleanBackups(Object.assign({}, cleanBackups(prevMeta && prevMeta.videoBackups) || {}, cleanBackups(incoming) || {}));
  if (use) next.videoBackups = use; else delete next.videoBackups;
  return next;
}
async function readSwitch(supabase) {
  try {
    const { data, error } = await supabase.storage.from(SWITCH_BUCKET).download(SWITCH_FILE);
    if (error || !data) return { on: false };
    const j = JSON.parse(typeof data.text === 'function' ? await data.text() : String(data));
    return j && j.on === true ? { on: true, at: j.at || null, by: j.by || null } : { on: false, at: (j && j.at) || null, by: (j && j.by) || null };
  } catch (_) { return { on: false }; }
}
async function writeSwitch(supabase, on, by) {
  const rec = { on: on === true, at: new Date().toISOString(), by: String(by || '').toLowerCase() };
  const { error } = await supabase.storage.from(SWITCH_BUCKET)
    .upload(SWITCH_FILE, Buffer.from(JSON.stringify(rec)), { contentType: 'application/json', upsert: true, cacheControl: '0' });
  if (error) throw new Error('The switch could not be saved (' + error.message + '). It is kept in the crest store — if that has not been set up, run supabase/crests_storage.sql first.');
  return rec;
}
module.exports = { cleanBackups, bunnyVideosOf, carryBackups, readSwitch, writeSwitch, BUNNY_ID, YT_ID };
