/**
 * Netlify Function: playlists — clip-playlist storage, sharing, comments, badge and activity log (service role).
 *
 * A playlist is a named, ordered list of video clips (one per event segment, possibly spanning several games). Every
 * read and write goes through this function with a verified Netlify Identity JWT; the tables have RLS on and no
 * anon / authenticated grants. EVERY access rule is decided here, server-side, by netlify/lib/playlistRules.js.
 *
 * SHARING (Barry, Oct 2026): every signed-in user — player, coach, analyst, admin — creates playlists and picks one of
 * four levels per playlist: Only me · Named people · Groups (Identity roles 'group:<name>') · Whole section. The
 * SECTION (county / club / u20, netlify/lib/access.js) is always the outer wall. Admins see every playlist.
 *
 *   POST /.netlify/functions/playlists
 *   { action:'list', section?, all? }                    -> the playlists the caller can see (each with canEdit / canShare /
 *                                                           canDelete / canModerate / sharedWithMe / adminView / unread),
 *                                                           comments merged in. all:true (admin) = every section.
 *   { action:'save', name, visibility?|scope?, people?, groups?, section, data }      -> create
 *   { action:'save', id, name, data }                    -> update (rename / re-order / clips / notes / drawings / cover)
 *   { action:'append', id, items:[clip…] }               -> add clips in ONE write, skipping ones already there
 *   { action:'share', id, visibility, people?, groups? } -> change the sharing level (owner / admin)
 *   { action:'delete', id }
 *   { action:'comment', id, clipIdx?|clipId?|target:'playlist', text, t?, vid? }
 *   { action:'commentEdit' | 'commentDelete', id, commentId, clipIdx?|clipId?|target? }
 *   { action:'directory', section }                      -> people {id, name} and groups {id, name, members} for sharing
 *   { action:'seen', id }                                -> the caller has read this playlist's comments (badge)
 *   { action:'unread' }                                  -> { total, byPlaylist } for the "new comments" badge
 *   { action:'prefs', emailOptOut? }                     -> the caller's notification preference
 *   { action:'log', playlistId?, actor?, kind?, section?, limit? }   -> the activity log (ADMIN ONLY)
 *
 * TELESTRATION (Barry, Oct 2026 — netlify/lib/telestration.js, supabase/telestration.sql):
 *   comment / commentEdit also take   drawing:{shapes, caption?}  (a comment at a moment, on a clip; the drawing belongs
 *                                     to the comment: its author edits it, the owner / admins remove it — drawing:null)
 *                                     and <@user-id> tokens in text (@mentions; only people who can see the playlist)
 *   every comment carries             color (assigned here at create, stable), drawing, mentions:[{id, name}], stillUrl
 *   { action:'mentionable', id }                         -> people {id, name} who can see this playlist (the @ picker)
 *   { action:'tagClip', id, clipId|clipIdx, people:[user ids] } -> the players TAGGED on a clip (its editors only; only people
 *                                     who can see the playlist). Kept on the clip as tags:[{id, name}]; the people newly
 *                                     tagged get the bell (playlist_log 'tag') and the email digest (kind 'tag')
 *   { action:'players', id, clipId }                     -> the clip's game's known players (name tags): team sheets +
 *                                                           tagged names of both teams (netlify/lib/team.js knownPlayers)
 *   { action:'still', id, dataBase64, commentId? | clipId + t }   -> a freeze-frame JPEG for a comment's moment or a
 *                                                           staff drawing stop → {path, url} (private bucket
 *                                                           playlist-stills; read back only as 1-hour signed URLs in list)
 *   Until supabase/telestration.sql is run: comments still post (colours by order), mentions still email, drawings on
 *   comments and stills answer quietly (list → me.tele:false and the page hides them).
 *
 *   { action:'watched', id, clipId }                     -> the caller has PLAYED that clip (supabase/playlist_watch.sql;
 *                                                           before that SQL: {stored:false})
 *   { action:'watchers', id }                            -> maker / admin / analyst / coach: everyone it is shared with
 *                                                           → {clips:[{cid,label}], people:[{id,name,staff,opened,clips:[cid],last}]}
 *
 * Tables (supabase/playlists_share.sql): playlists (+ visibility, share_people, share_groups, owner_name, official,
 * updated_at), playlist_comments, playlist_seen, playlist_prefs, playlist_notify (email digest queue, sent by
 * playlistDigest.js), playlist_log. Before that SQL is run everything that worked before still works: comments fall
 * back to the clip's own data (as before), and 'Only me' / 'Whole section' are written through the old scope column.
 */
const { verifiedClaims, UNAUTH } = require('../lib/identity');
const { rolesOf, allowedSections, sectionOf, normSection, metaObj, groupLabel } = require('../lib/access');
const R = require('../lib/playlistRules');
const { listUsers } = require('../lib/directory');
const SL = require('../lib/sharelink');
const T = require('../lib/telestration');
const TM = require('../lib/team');

const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const J = (code, obj) => ({ statusCode: code, body: JSON.stringify(obj) });
const forbid = msg => J(403, { error: 'Forbidden: ' + msg });
const nowISO = () => new Date().toISOString();
const missingTable = e => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /relation .* does not exist|could not find the table/i.test(e.message || ''));
const missingColumn = e => !!e && (e.code === '42703' || e.code === 'PGRST204' || /column .* does not exist|could not find the '.*' column/i.test(e.message || ''));
const NEEDS_SQL = 'Sharing tables not set up yet — run supabase/playlists_share.sql in Supabase.';
const NEEDS_TELE = 'Drawings on comments are not set up yet — run supabase/telestration.sql in Supabase.';

// ── clips (the dashboard's dashClipOf shape) ────────────────────────────
const MAX_APPEND = 500, MAX_ITEMS = 2000, MAX_DATA = 6 * 1024 * 1024;
const str = (v, n) => String(v == null ? '' : v).slice(0, n);
// Whitelist a clip's fields; null when it could not be played.
function cleanClip(c) {
  if (!c || typeof c !== 'object') return null;
  const start = Number(c.start), end = Number(c.end), driveT = Number(c.driveT);
  if (typeof c.videoId !== 'string' || !c.videoId.trim() || c.gameId == null || c.gameId === '') return null;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) return null;
  const out = { videoId: str(c.videoId, 40), gameId: str(c.gameId, 80), gameTitle: str(c.gameTitle, 200),
    driveT: Number.isFinite(driveT) && driveT >= 0 ? driveT : start, start, end,
    label: str(c.label, 200), code: str(c.code, 120), player: str(c.player, 120) };
  if (c.eventId != null && c.eventId !== '') out.eventId = str(c.eventId, 80);
  if (typeof c.angle === 'string' && c.angle) out.angle = str(c.angle, 40);
  return out;
}
// A saved playlist's clip: the clip fields plus what the Playlists page edits (note, drawings, trims) and its id.
const ITEM_KEYS = ['videoId', 'gameId', 'gameTitle', 'driveT', 'start', 'end', 'label', 'code', 'player', 'eventId', 'angle', 'note', 'draws', 'draw', 'cid', 'cmOrder', 'holds'];   // cmOrder: the editors' order of the clip's comments (ids)
// the stored items (comments of old copies, legacy single 'draw') keep what they had; NEW drawing data is whitelisted
const STR_CAP = { videoId: 40, gameId: 80, gameTitle: 200, label: 200, code: 120, player: 120, eventId: 80, angle: 40, note: 1000, cid: 16 };
function cleanItem(it, pid) {
  if (!it || typeof it !== 'object' || Array.isArray(it)) return null;
  const o = {};
  ITEM_KEYS.forEach(k => {
    if (it[k] === undefined || it[k] === null) return;
    if (STR_CAP[k]) o[k] = str(it[k], STR_CAP[k]);
    else if (k === 'start' || k === 'end' || k === 'driveT') { const n = Number(it[k]); if (Number.isFinite(n)) o[k] = n; }
    else if (k === 'draws') { const d = T.cleanStops(it[k], pid); if (d) o.draws = d; }      // staff drawings: shapes whitelisted (telestration.js)
    else if (k === 'cmOrder') { if (Array.isArray(it[k])) { const ids = it[k].slice(0, 300).map(x => str(x, 40)).filter(Boolean); if (ids.length) o.cmOrder = ids; } }
    else if (k === 'holds') {                              // ⏱ how long each step holds, set by the playlist's editors: { comment id: seconds } (24 Dec 2026)
      if (it[k] && typeof it[k] === 'object' && !Array.isArray(it[k])) { const h = {}; Object.keys(it[k]).slice(0, 300).forEach(id => { const n = Math.round(Number(it[k][id]) * 2) / 2; if (/^[A-Za-z0-9_-]{1,40}$/.test(id) && Number.isFinite(n) && n >= 1 && n <= 60) h[id] = n; }); if (Object.keys(h).length) o.holds = h; } }
    else if (k === 'draw') { const d = T.cleanStops([it[k]], pid); if (d) o.draw = d[0]; }   // the oldest single-drawing form
  });
  return o;
}
// The same event twice = same game + same event id, or (clips saved before event ids
// were stored) same game + same code + same main-angle second.
function clipKeys(c) {
  if (!c || c.gameId == null) return [];
  const g = String(c.gameId), keys = [];
  if (c.eventId != null && c.eventId !== '') keys.push(g + '|id|' + c.eventId);
  const t = Number(c.driveT);
  if (Number.isFinite(t)) keys.push(g + '|t|' + String(c.code || '').toUpperCase().trim() + '|' + Math.round(t));
  return keys;
}
const CID_RE = /^[a-z0-9]{4,16}$/i;
const newCid = () => 'k' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
// Give each incoming clip the id of the stored clip it is (by cid, else by game + event), so comments that hang on a
// clip id follow it through re-orders and saves from a page that never saw the ids. Legacy comments kept INSIDE a
// clip (before playlist_comments existed) are restored from the stored clip — a save can never drop or forge them.
function matchItems(incoming, stored) {
  const byCid = new Map(); stored.forEach(s => { if (s.cid && !byCid.has(s.cid)) byCid.set(s.cid, s); });
  const byKey = new Map(); stored.forEach(s => clipKeys(s).forEach(k => { if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(s); }));
  const used = new Set(), usedCid = new Set(), pairs = [];
  incoming.forEach(it => {
    let m = null;
    if (it.cid && byCid.has(it.cid) && !used.has(byCid.get(it.cid))) m = byCid.get(it.cid);
    if (!m && !it.cid) for (const k of clipKeys(it)) { m = (byKey.get(k) || []).find(s => !used.has(s)) || null; if (m) break; }
    if (m) used.add(m);
    let cid = m && m.cid ? m.cid : (it.cid && CID_RE.test(it.cid) && !byCid.has(it.cid) ? it.cid : null);
    if (!cid || usedCid.has(cid)) cid = newCid();
    usedCid.add(cid);
    const out = Object.assign({}, it, { cid });
    delete out.comments; delete out.tags;
    if (m && Array.isArray(m.comments) && m.comments.length) out.comments = m.comments;
    if (m && Array.isArray(m.tags) && m.tags.length) out.tags = m.tags;   // the players tagged on the clip (action 'tagClip'): kept from the stored clip, never taken from a save
    pairs.push({ item: out, from: m });
  });
  return { pairs, removed: stored.filter(s => !used.has(s)) };
}
function ensureCids(items) { let changed = false; const seen = new Set();
  items.forEach(it => { if (!it.cid || seen.has(it.cid)) { it.cid = newCid(); changed = true; } seen.add(it.cid); }); return changed; }
const EDIT_FIELDS = ['label', 'note', 'start', 'end', 'driveT', 'angle', 'videoId', 'draws', 'draw'];
const sameEdit = (a, b) => EDIT_FIELDS.every(k => JSON.stringify(a[k]) === JSON.stringify(b[k]));
const clipName = c => str((c && (c.label || c.code)) || 'Clip', 80);

// ── side tables (each one optional until the SQL is run) ────────────────
async function safe(p) { try { const r = await p; return r || { data: null, error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } }

async function logAction(row, u, action, details) {
  const entry = { playlist_id: row && row.id != null ? Number(row.id) || null : null, playlist_name: str(row && row.name, 120),
    section: sectionOf(row && row.data), owner: str(row && row.owner, 200), actor_email: u.email, actor_name: u.name,
    action, details: details || {}, created_at: nowISO() };
  const r = await safe(supabase.from('playlist_log').insert(entry));
  if (r.error && !missingTable(r.error)) console.error('playlist_log:', r.error.message);
}
async function prefsOf(email) {
  const r = await safe(supabase.from('playlist_prefs').select('*').eq('email', email));
  if (r.error) return { missing: true, row: null };
  return { missing: false, row: (Array.isArray(r.data) ? r.data[0] : r.data) || null };
}
async function ensurePrefs(email) {
  const p = await prefsOf(email);
  if (p.missing) return null;
  if (p.row) return p.row;
  const row = { email, email_opt_out: false, badge_since: nowISO() };
  await safe(supabase.from('playlist_prefs').insert(row));
  return row;
}
async function commentsFor(ids) {
  if (!ids.length) return { ok: true, rows: [] };
  const r = await safe(supabase.from('playlist_comments').select('*').in('playlist_id', ids).order('created_at'));
  if (r.error) return { ok: false, rows: [], missing: missingTable(r.error) };
  return { ok: true, rows: r.data || [] };
}
async function seenOf(email) {
  const r = await safe(supabase.from('playlist_seen').select('*').eq('email', email));
  const m = new Map(); (r.data || []).forEach(x => m.set(String(x.playlist_id), x.seen_at)); return m;
}
// queue notification emails (sent in a digest by playlistDigest.js); the actor and anyone opted out are left out
async function enqueue(row, u, kind, recipients, excerpt) {
  const list = [...new Set((recipients || []).map(e => String(e || '').toLowerCase().trim()))]
    .filter(e => e && e !== u.email && /@/.test(e));
  if (!list.length) return 0;
  const pr = await safe(supabase.from('playlist_prefs').select('*').in('email', list));
  const out = new Set((pr.data || []).filter(x => x.email_opt_out).map(x => String(x.email).toLowerCase()));
  const rows = list.filter(e => !out.has(e)).map(e => ({ recipient: e, playlist_id: Number(row.id) || null, playlist_name: str(row.name, 120),
    kind, actor_name: u.name, excerpt: str(excerpt, 300), status: 'pending', created_at: nowISO() }));
  if (!rows.length) return 0;
  const r = await safe(supabase.from('playlist_notify').insert(rows));
  if (r.error) { if (!missingTable(r.error)) console.error('playlist_notify:', r.error.message); return 0; }
  return rows.length;
}

// ── telestration helpers ─────────────────────────────────────────────────
// the people (Identity users) who can see a playlist — the only ones a comment may @mention
const viewersOf = (row, users) => (users || []).filter(x => x && x.id && x.email
  && R.canView(row, R.userOf({ sub: x.id, email: x.email, user_metadata: { full_name: x.name } }, () => x.roles || [])));
// freeze-frame stills: a PRIVATE bucket written only here (service role); read back only as signed URLs handed to people
// who can see the playlist (list / comment answers), exactly as player photos (playerPhotos.js)
const STILL_SECONDS = 3600;
const stillStore = () => (supabase.storage && typeof supabase.storage.from === 'function') ? supabase.storage.from(T.STILL_BUCKET) : null;
async function signStills(paths) {
  const m = new Map(), list = [...new Set((paths || []).filter(p => T.stillPathOk(p)))], store = stillStore();
  if (!list.length || !store || typeof store.createSignedUrls !== 'function') return m;
  for (let i = 0; i < list.length; i += 100) {
    const r = await safe(store.createSignedUrls(list.slice(i, i + 100), STILL_SECONDS));
    (r.data || []).forEach(x => { const url = x && (x.signedUrl || x.signedURL); if (x && x.path && url && !x.error) m.set(x.path, url); });
  }
  return m;
}
// every still the given (visible) playlists reference — a path counts only inside its own playlist's folder
function stillPathsOf(rows, tbl) {
  const out = [], ids = new Set(rows.map(r => String(r.id)));
  (tbl || []).forEach(c => { if (c && c.still && ids.has(String(c.playlist_id)) && T.stillPathOk(c.still, c.playlist_id)) out.push(c.still); });
  rows.forEach(r => { const d = metaObj(r.data) || {};
    R.arr(d.items).forEach(it => { R.arr(it && it.draws).forEach(st => { if (st && T.stillPathOk(st.still, r.id)) out.push(st.still); });
      R.arr(it && it.comments).forEach(c => { if (c && T.stillPathOk(c.still, r.id)) out.push(c.still); }); });
    R.arr(d.comments).forEach(c => { if (c && T.stillPathOk(c.still, r.id)) out.push(c.still); }); });
  return out;
}
const stopStills = data => { const s = new Set(); R.arr((data || {}).items).forEach(it => R.arr(it && it.draws).forEach(st => { if (st && st.still) s.add(st.still); })); return s; };
// is supabase/telestration.sql in? (the comment columns answer) — remembered once it is
let TELE_OK = false;
async function teleReady() {
  if (TELE_OK) return true;
  const r = await safe(supabase.from('playlist_comments').select('id, color, color_idx, drawing, mentions, still').limit(1));
  if (!r.error) TELE_OK = true;
  return TELE_OK;
}

// ── shaping a row for the caller ─────────────────────────────────────────
const jsonOf = v => { if (typeof v === 'string') { try { return JSON.parse(v); } catch (_) { return null; } } return v; };
// telestration fields of a comment (table row or legacy object): colour, drawing, mentions (names only), the still
function teleFields(o, c, urls) {
  const hex = typeof c.color === 'string' && /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : null;
  const idx = c.color_idx != null ? c.color_idx : c.colorIdx;
  if (hex) o.color = hex;
  if (idx != null && idx !== '' && Number.isFinite(Number(idx))) o.colorIdx = Number(idx);
  const d = jsonOf(c.drawing); if (d && Array.isArray(d.shapes) && d.shapes.length) o.drawing = d;
  const m = R.arr(c.mentions).filter(x => x && x.id).map(x => ({ id: String(x.id), name: str(x.name || 'Member', 80) }));
  if (m.length) o.mentions = m;
  if (c.still) { o.hasStill = true; const url = urls && urls.get(c.still); if (url) o.stillUrl = url; }
  if (c.parent_id != null && c.parent_id !== '') o.parent = 'db-' + c.parent_id;   // a reply (indented under its comment)
  else if (typeof c.parent === 'string' && c.parent) o.parent = c.parent;           // (a reply kept inside the playlist)
  return o;
}
function cmTable(c, u, mod, urls) {
  const mine = String(c.author_email || '').toLowerCase() === u.email;
  const o = { id: 'db-' + c.id, author: c.author_name || 'user', text: c.text, ts: c.created_at, mine, canEdit: mine || u.admin, canDelete: mine || mod };
  if (c.t != null && c.t !== '') o.t = Number(c.t);
  if (c.vid) o.vid = c.vid;
  if (c.edited_at) o.edited = true;
  return teleFields(o, c, urls);
}
function cmLegacy(c, u, mod, urls) {
  const mine = String(c.email || '').toLowerCase() === u.email && !!u.email;
  const o = { id: c.id, author: c.author || 'user', text: c.text, ts: c.ts, mine, canEdit: mine || u.admin, canDelete: mine || mod, legacy: true };
  if (c.t != null) o.t = c.t; if (c.vid) o.vid = c.vid; if (c.edited) o.edited = true;
  return teleFields(o, c, urls);
}
const byTs = (a, b) => String(a.ts || '').localeCompare(String(b.ts || ''));
// a target's raw comments (legacy objects + table rows), oldest first — the order colours are given in
function rawOfTarget(row, tbl, clip) {
  const data = metaObj(row.data) || {};
  const legacy = (clip ? R.arr(clip.comments) : R.arr(data.comments)).map(c => ({ ts: c.ts, c, legacy: true }));
  const t = (tbl || []).filter(c => String(c.playlist_id) === String(row.id) && (clip ? (clip.cid && c.clip_id === clip.cid) : !c.clip_id)).map(c => ({ ts: c.created_at, c }));
  return legacy.concat(t).sort(byTs);
}
// ONE COLOUR PER PERSON, across the whole playlist (Barry, 15 Dec 2026): the first person to comment anywhere on it is
// COHESION blue, the next person the next colour of the palette, and so on — every comment, marker and drawing of a
// person wears it. Worked out here from who wrote what (the colour stored with each comment is no longer shown), so
// comments made before this rule are recoloured too and nothing is rewritten.
const authorKey = x => String((x.legacy ? (x.c.email || x.c.author) : (x.c.author_email || x.c.author_name)) || '').toLowerCase().trim() || '?';
function authorColours(row, tbl) {
  const data = metaObj(row.data) || {};
  const all = R.arr(data.comments).map(c => ({ ts: c.ts, c, legacy: true }));
  R.arr(data.items).forEach(it => R.arr(it && it.comments).forEach(c => all.push({ ts: c.ts, c, legacy: true })));
  (tbl || []).forEach(c => { if (String(c.playlist_id) === String(row.id)) all.push({ ts: c.created_at, c }); });
  const m = new Map();
  all.sort(byTs).forEach(x => { const k = authorKey(x); if (!m.has(k)) m.set(k, m.size); });
  return m;
}
// A DRAWING (one Draw button for everyone, 24 Dec 2026 — every drawing belongs to the person who made it): its maker
// changes or removes it, and so do admins and analysts on a playlist they can edit. Players and coaches: only their own.
// 👁 who watched (Barry, 24 Dec 2026): the playlist's maker, admins, analysts and coaches — never a player who did not make it
const canSeeWatch = (row, u) => R.canView(row, u) && !!(u.admin || u.analyst || R.isOwner(row, u) || (u.roles || []).includes('coaches'));
const canDrawOn = (row, u, mine) => !!(mine || u.admin || (u.analyst && R.canEdit(row, u)));
function commentsOfTarget(row, u, tbl, clip, urls) {
  const mod = R.canModerate(row, u), who = authorColours(row, tbl);
  return rawOfTarget(row, tbl, clip).map(x => {
    const o = x.legacy ? cmLegacy(x.c, u, mod, urls) : cmTable(x.c, u, mod, urls);
    o.colorIdx = who.has(authorKey(x)) ? who.get(authorKey(x)) : 0;
    o.color = T.colorOf(o.colorIdx);
    o.canDraw = canDrawOn(row, u, o.mine);   // change or remove its drawing
    return o;
  });
}
const colorIdxOf = raws => T.nextColorIdx(raws.map(x => ({ color_idx: x.c.color_idx != null ? x.c.color_idx : x.c.colorIdx })));
function decorate(row, u, tbl, unread, urls) {
  const data = metaObj(row.data) || {}, lv = R.levelOf(row), owner = R.isOwner(row, u);
  const items = R.arr(data.items).map(it => {
    const o = Object.assign({}, it); delete o.comments;
    const cms = commentsOfTarget(row, u, tbl, it, urls); if (cms.length) o.comments = cms;
    if (Array.isArray(o.draws)) o.draws = o.draws.map(d => d && d.still && urls && urls.get(d.still) ? Object.assign({}, d, { stillUrl: urls.get(d.still) }) : d);
    return o;
  });
  const out = { id: row.id, name: row.name, scope: R.scopeFor(lv), visibility: lv, section: sectionOf(data),
    owner: (owner || u.admin) ? (row.owner || '') : '', ownerName: row.owner_name || (row.owner ? String(row.owner).split('@')[0] : 'Staff'),
    mine: owner, official: R.isOfficial(row),
    sharePeople: R.peopleOf(row).map(p => ({ id: p.id || '', name: p.name || 'Member' })),
    shareGroups: R.groupsOfRow(row).map(g => ({ id: g, name: groupLabel(g) })),
    sharedWithMe: !owner && R.sharedWith(row, u) && R.seesAsMember(row, u),
    adminView: u.admin && !R.seesAsMember(row, u),
    canEdit: R.canEdit(row, u), canShare: R.canShare(row, u), canDelete: R.canDelete(row, u), canModerate: R.canModerate(row, u), canWatch: canSeeWatch(row, u),
    unread: unread || 0, created_at: row.created_at, updated_at: row.updated_at || row.created_at,
    data: Object.assign({}, data, { items, comments: commentsOfTarget(row, u, tbl, null, urls) }) };
  if (u.admin) out.sharePeople = R.peopleOf(row).map(p => ({ id: p.id || '', name: p.name || 'Member', email: p.email || '' }));
  return out;
}
function unreadMap(rows, u, tbl, since, seen) {
  const m = new Map();
  (tbl || []).forEach(c => {
    if (String(c.author_email || '').toLowerCase() === u.email) return;
    const pid = String(c.playlist_id), s = seen.get(pid);
    // compare as instants: Postgres hands timestamps back as '…+00:00' with microseconds, a fresh row has '…Z'
    const after = Math.max(Date.parse(since || 0) || 0, Date.parse(s || 0) || 0);
    if ((Date.parse(c.created_at || 0) || 0) > after) m.set(pid, (m.get(pid) || 0) + 1);
  });
  const vis = new Set(rows.map(r => String(r.id))); let total = 0; const byPlaylist = {};
  m.forEach((n, pid) => { if (vis.has(pid)) { byPlaylist[pid] = n; total += n; } });
  return { total, byPlaylist };
}

// ── sharing: resolve the people / groups a request names ────────────────
async function resolveShare(body, u, section, context) {
  const level = R.normLevel(body.visibility) || (body.scope === 'personal' ? 'private' : body.scope === 'club' ? 'section' : null);
  if (!level) return { error: J(400, { error: "visibility must be one of private, people, groups, section" }) };
  let people = [], groups = [];
  if (level === 'people') {
    const ids = [...new Set((Array.isArray(body.people) ? body.people : []).map(p => String((p && p.id) || p || '')).filter(Boolean))];
    if (!ids.length) return { error: J(400, { error: 'Pick at least one person to share with' }) };
    const users = await listUsers(context);
    if (!users) return { error: J(503, { error: 'The people list is not available right now (Netlify Identity) — try again, or share with a group or the whole section.' }) };
    const ok = users.filter(x => allowedSections(x.roles).includes(section));
    people = ids.map(id => ok.find(x => x.id === id)).filter(Boolean).filter(x => x.email !== u.email)
      .map(x => ({ id: x.id, email: x.email, name: x.name }));
    if (!people.length) return { error: J(400, { error: 'None of those people can see this section' }) };
  }
  if (level === 'groups') {
    groups = [...new Set((Array.isArray(body.groups) ? body.groups : []).map(g => R.normGroup((g && g.id) || g)).filter(Boolean))];
    if (!groups.length) return { error: J(400, { error: 'Pick at least one group to share with' }) };
  }
  return { level, people, groups };
}
// who to tell about a share: people newly added, members of groups newly added (whole-section shares email nobody)
async function shareRecipients(before, after, section, context) {
  if (after.level === 'people') {
    const had = new Set(before.level === 'people' ? before.people.map(p => p.id || p.email) : []);
    return after.people.filter(p => !had.has(p.id || p.email)).map(p => p.email);
  }
  if (after.level === 'groups') {
    const had = new Set(before.level === 'groups' ? before.groups : []);
    const add = after.groups.filter(g => !had.has(g)); if (!add.length) return [];
    const users = await listUsers(context); if (!users) return [];
    return users.filter(x => allowedSections(x.roles).includes(section) && x.roles.some(r => add.includes(r))).map(x => x.email);
  }
  return [];
}
const shareOf = row => ({ level: R.levelOf(row), people: R.peopleOf(row), groups: R.groupsOfRow(row) });
// peopleIds: the sharees' Identity ids, so the 🔔 bell (notifications.js) can tell a person a playlist was shared with him
// (names alone are not unique; an email never goes in the log's details)
const shareSummary = s => ({ level: s.level, people: s.people.map(p => p.name || p.id), peopleIds: s.people.map(p => String(p.id || '')).filter(Boolean), groups: s.groups });

// write a playlists row; before the SQL is run the new columns do not exist — fall back to the old ones when the
// level can be said with scope alone (Only me / Whole section)
const NEW_COLS = ['visibility', 'share_people', 'share_groups', 'owner_name', 'official', 'updated_at'];
async function writeRow(op, row, id) {
  const go = r => op === 'insert' ? supabase.from('playlists').insert(r).select('id').single() : supabase.from('playlists').update(r).eq('id', id);
  let res = await go(row);
  if (res && res.error && missingColumn(res.error)) {
    if (row.visibility === 'people' || row.visibility === 'groups') return { error: { message: NEEDS_SQL, needsSql: true } };
    const r2 = Object.assign({}, row); NEW_COLS.forEach(k => delete r2[k]);
    res = await go(r2);
  }
  return res || { data: null, error: null };
}
async function loadRow(id) {
  const { data, error } = await supabase.from('playlists').select('*').eq('id', id).single();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Playlist not found');
  return data;
}
const renamed = (row, name) => Object.assign({}, row, { name });

// ── 🔗 SHARE LINK: a playlist opened WITHOUT sign-in (netlify/lib/sharelink.js — Barry's rulings are there) ──────────
// The link's record is a small JSON file in the private stills bucket; nothing here trusts the caller beyond the token
// (and the PIN, when the link has one).
async function readJson(path) {
  const store = stillStore(); if (!store) return null;
  const r = await safe(store.download(path)); if (r.error || !r.data) return null;
  let txt = ''; try { txt = typeof r.data.text === 'function' ? await r.data.text() : Buffer.isBuffer(r.data) ? r.data.toString('utf8') : String(r.data); } catch (_) { return null; }
  try { const o = JSON.parse(txt); return o && typeof o === 'object' ? o : null; } catch (_) { return null; }
}
async function writeJson(path, obj) {
  const store = stillStore(); if (!store) return { error: { message: 'Storage is not set up' } };
  return safe(store.upload(path, Buffer.from(JSON.stringify(obj)), { contentType: 'application/json', upsert: true, cacheControl: '0' }));
}
async function removeJson(paths) { const store = stillStore(); if (store) await safe(store.remove(paths)); }
// the playlist's current link ('' when it has none)
async function linkOfPlaylist(id) {
  const ptr = await readJson(SL.playlistPath(id)); if (!ptr || !SL.tokenOk(ptr.token)) return null;
  const rec = await readJson(SL.linkPath(ptr.token));
  return rec && String(rec.playlistId) === String(id) && rec.token === ptr.token ? rec : null;
}
// the management of a section, by email — written into the link (a call with no sign-in cannot read roles)
async function managementOf(section, context) {
  const users = await listUsers(context); if (!users) return null;
  return users.filter(x => SL.isManagement(x.roles) && (x.roles.includes('admin') || allowedSections(x.roles).includes(section))).map(x => x.email);
}
const GUEST = { email: '\u0000guest', id: '', roles: [], sections: [], groups: [], admin: false, analyst: false, staff: false, name: 'Guest' };
// what a link viewer may be given of a game: only what plays the clip on its cameras
const numOrNull = v => (v == null || v === '' || !Number.isFinite(Number(v))) ? null : Number(v);
function guestGameMeta(m) {
  const pick = a => { const o = { label: str(a.label, 40), youtubeId: str(a.youtubeId, 40), half1Start: numOrNull(a.half1Start) || 0, half2Start: numOrNull(a.half2Start) || 0,
    et1Start: numOrNull(a.et1Start), et2Start: numOrNull(a.et2Start) };
    if (a.dirOfPlay != null) o.dirOfPlay = a.dirOfPlay; if (a.pitchSetup != null) o.pitchSetup = a.pitchSetup; return o; };
  const o = Object.assign({ id: m.id }, pick(m)); delete o.label;
  if (Array.isArray(m.angles) && m.angles.length) o.angles = m.angles.filter(a => a && typeof a === 'object').map(pick);
  return o;
}
async function guestGames(row) {
  const ids = [...new Set(R.arr((metaObj(row.data) || {}).items).map(it => it && it.gameId).filter(x => x != null && x !== '').map(String))].slice(0, 200);
  if (!ids.length) return [];
  const r = await safe(supabase.from('games').select('id, meta').in('id', ids));
  return (r.data || []).map(g => metaObj(g.meta)).filter(m => m && m.id != null);
}
// the row as a link viewer may see it: management's comments only (a reply goes with the comment it answers), no tags
function guestRow(row, tbl, mgmt) {
  const ok = new Set((mgmt || []).map(e => String(e).toLowerCase()));
  const keepT = new Set();
  const rows = (tbl || []).filter(c => String(c.playlist_id) === String(row.id) && ok.has(String(c.author_email || '').toLowerCase()));
  rows.forEach(c => { if (c.parent_id == null || c.parent_id === '') keepT.add(String(c.id)); });
  const tblOut = rows.filter(c => c.parent_id == null || c.parent_id === '' || keepT.has(String(c.parent_id)));
  const legacy = list => { const top = R.arr(list).filter(c => c && ok.has(String(c.email || '').toLowerCase())); const ids = new Set(top.filter(c => !c.parent).map(c => c.id));
    return top.filter(c => !c.parent || ids.has(c.parent)); };
  const data = Object.assign({}, metaObj(row.data) || {});
  data.items = R.arr(data.items).map(it => { const o = Object.assign({}, it); delete o.tags; delete o.cmOrder;
    const l = legacy(it && it.comments); if (l.length) o.comments = l; else delete o.comments; return o; });
  data.comments = legacy(data.comments);
  return { row: Object.assign({}, row, { data }), tbl: tblOut };
}
async function guestLink(body) {
  const token = body.linkToken, now = Date.now();
  const gone = why => J(200, { ok: false, gone: why });
  if (!SL.tokenOk(token)) return gone('off');
  const rec = await readJson(SL.linkPath(token));
  if (!rec || rec.token !== token) return gone('off');
  const st = SL.statusOf(rec, now); if (st !== 'ok') return gone(st);
  const ptr = await readJson(SL.playlistPath(rec.playlistId));
  if (!ptr || ptr.token !== token) return gone('off');           // a newer link replaced this one
  if (rec.pin) {
    const wait = SL.lockedFor(rec, now);
    if (wait > 0) return J(200, { ok: false, needPin: true, locked: Math.ceil(wait / 60000) });
    if (body.pin === undefined || body.pin === null || body.pin === '') return J(200, { ok: false, needPin: true });
    if (!SL.pinMatches(rec, String(body.pin))) {
      rec.fails = (Number(rec.fails) || 0) + 1;
      if (rec.fails >= SL.MAX_FAILS) { rec.fails = 0; rec.lockUntil = new Date(now + SL.LOCK_MS).toISOString(); }
      await writeJson(SL.linkPath(token), rec);
      return J(200, { ok: false, needPin: true, wrong: true, locked: rec.lockUntil ? Math.ceil(SL.LOCK_MS / 60000) : 0 });
    }
  }
  const got = await safe(supabase.from('playlists').select('*').eq('id', rec.playlistId).single());
  if (got.error || !got.data) return gone('off');
  const row = got.data, action = body.action;
  if (action === 'list') {
    const tbl = await commentsFor([row.id]);
    const g = guestRow(row, tbl.rows, rec.mgmt);
    const urls = await signStills(stillPathsOf([g.row], g.tbl));
    const p = decorate(g.row, GUEST, g.tbl, 0, urls);
    Object.assign(p, { owner: '', ownerName: '', sharePeople: [], shareGroups: [], mine: false, sharedWithMe: false, adminView: false,
      canEdit: false, canShare: false, canDelete: false, canModerate: false, unread: 0 });
    rec.opens = (Number(rec.opens) || 0) + 1; rec.last = new Date(now).toISOString(); if (rec.fails) rec.fails = 0;
    await writeJson(SL.linkPath(token), rec);                    // the count of opens (never who)
    return J(200, { ok: true, guest: { by: rec.byName || 'Staff', expires: rec.exp || null }, playlists: [p], sections: [], unreadTotal: 0, commentsTable: tbl.ok,
      me: { id: '', name: 'Guest', admin: false, staff: false, guest: true, groups: [], emailOptOut: true, tele: true, palette: T.PALETTE } });
  }
  if (action === 'gamesMeta') return J(200, { ok: true, metas: (await guestGames(row)).map(guestGameMeta) });
  if (action === 'videoBackups') {
    const VB = require('../lib/videobackup'), map = {};
    (await guestGames(row)).forEach(m => { const b = VB.cleanBackups(m.videoBackups); if (!b) return; VB.bunnyVideosOf(m).forEach(v => { if (b[v.id]) map[v.id] = b[v.id]; }); });
    const sw = await VB.readSwitch(supabase);
    return J(200, { ok: true, on: !!sw.on, map });
  }
  return J(403, { error: 'This link is view only' });
}

exports.handler = async (event, context) => {
  try {
    if (event.httpMethod !== 'POST') return J(405, { error: 'Method not allowed' });
    let body;
    try { body = JSON.parse(event.body); } catch (e) { return J(400, { error: 'Invalid JSON body' }); }
    body = body && typeof body === 'object' ? body : {};

    // 🔗 a share link: no sign-in — the token (and PIN) is the whole of the caller's standing; view only
    if (body.linkToken !== undefined) return await guestLink(body);

    // ── auth (Netlify Identity JWT, verified by Netlify) ──
    const token = ((event.headers && event.headers.authorization) || '').replace('Bearer ', '');
    if (!token) return J(401, { error: 'Authentication required' });
    const decoded = verifiedClaims(context);
    if (!decoded) return UNAUTH;
    const u = R.userOf(decoded, rolesOf);
    if (!u.email) return J(401, { error: 'Session has no email — sign in again' });
    const { action } = body;

    // ── list / unread ──
    if (action === 'list' || action === 'unread') {
      const want = body.section ? String(body.section).toLowerCase() : null;
      if (want && !u.sections.includes(want)) return forbid('no access to that section');
      const { data, error } = await supabase.from('playlists').select('*').order('name');
      if (error) throw new Error(error.message);
      const all = u.admin && body.all === true;      // an admin's "every section" view
      const rows = (data || []).filter(p => R.canView(p, u) && (all || (want ? sectionOf(p.data) === want : u.sections.includes(sectionOf(p.data)))));
      const tbl = await commentsFor(rows.map(r => r.id));
      const pf = await ensurePrefs(u.email), seen = await seenOf(u.email);
      const un = unreadMap(rows, u, tbl.rows, pf ? pf.badge_since : nowISO(), seen);
      if (action === 'unread') return J(200, { ok: true, total: un.total, byPlaylist: un.byPlaylist });
      const urls = await signStills(stillPathsOf(rows, tbl.rows));
      const tele = tbl.ok ? await teleReady() : true;   // (no comments table at all: comments live inside the playlist, drawings with them)
      return J(200, { ok: true, playlists: rows.map(r => decorate(r, u, tbl.rows, un.byPlaylist[String(r.id)], urls)), sections: u.sections,
        unreadTotal: un.total, commentsTable: tbl.ok,
        me: { id: u.id, name: u.name, admin: u.admin, staff: u.staff, groups: u.groups.map(g => ({ id: g, name: groupLabel(g) })), emailOptOut: !!(pf && pf.email_opt_out), tele, palette: T.PALETTE } });
    }

    // ── directory: who a playlist in this section can be shared with (names only, never emails) ──
    if (action === 'directory') {
      const section = normSection(body.section);
      if (!u.sections.includes(section)) return forbid('no access to that section');
      const users = await listUsers(context);
      if (!users) return J(200, { ok: true, available: false, people: [], groups: [] });
      const inSec = users.filter(x => allowedSections(x.roles).includes(section));
      const people = inSec.filter(x => x.email !== u.email).map(x => ({ id: x.id, name: x.name })).sort((a, b) => a.name.localeCompare(b.name));
      const gm = new Map(); inSec.forEach(x => x.roles.filter(r => R.normGroup(r) === r).forEach(r => gm.set(r, (gm.get(r) || 0) + 1)));
      const groups = [...gm.entries()].map(([id, n]) => ({ id, name: groupLabel(id), members: n })).sort((a, b) => a.name.localeCompare(b.name));
      return J(200, { ok: true, available: true, people, groups });
    }

    // ── notification preference ──
    if (action === 'prefs') {
      const p = await ensurePrefs(u.email);
      if (!p) return J(424, { error: NEEDS_SQL });
      if (typeof body.emailOptOut === 'boolean') {
        const r = await safe(supabase.from('playlist_prefs').update({ email_opt_out: body.emailOptOut }).eq('email', u.email));
        if (r.error) throw new Error(r.error.message);
        p.email_opt_out = body.emailOptOut;
      }
      return J(200, { ok: true, emailOptOut: !!p.email_opt_out });
    }

    // ── activity log: admins only ──
    if (action === 'log') {
      if (!u.admin) return forbid('the activity log is for admins');
      let q = supabase.from('playlist_log').select('*');
      if (body.playlistId != null && body.playlistId !== '') q = q.eq('playlist_id', Number(body.playlistId));
      if (body.actor) q = q.eq('actor_email', String(body.actor).toLowerCase());
      if (body.kind) q = q.eq('action', String(body.kind));
      if (body.section) q = q.eq('section', normSection(body.section));
      const lim = Math.max(1, Math.min(1000, Number(body.limit) || 300));
      const r = await safe(q.order('created_at', { ascending: false }).limit(lim));
      if (r.error) return missingTable(r.error) ? J(424, { error: NEEDS_SQL }) : J(500, { error: r.error.message });
      return J(200, { ok: true, entries: r.data || [] });
    }

    // ── create / update ──
    if (action === 'save') {
      const { id, name, data } = body;
      if (!name || typeof name !== 'string' || !name.trim()) return J(400, { error: 'name is required' });
      if (!data || typeof data !== 'object') return J(400, { error: 'data object is required' });
      const rawItems = Array.isArray(data.items) ? data.items : [];
      if (rawItems.length > MAX_ITEMS) return J(400, { error: 'Too many clips (max ' + MAX_ITEMS + ')' });
      const items = rawItems.map(x => cleanItem(x, id || null)).filter(Boolean);
      const cover = typeof data.cover === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(data.cover) && data.cover.length <= 400000 ? data.cover : null;
      if (JSON.stringify(items).length > MAX_DATA) return J(400, { error: 'Playlist too large' });
      const nm = name.trim().slice(0, 80);
      // the playlist's category (Game / Training / Scouting), picked by its maker; one with none stored reads as Game
      const kind = ['game', 'training', 'scouting'].includes(data.kind) ? data.kind : null;

      if (id) {
        const existing = await loadRow(id);
        if (!R.canView(existing, u)) return forbid('no access to this playlist');
        if (!R.canEdit(existing, u)) return forbid('Not your playlist — only its owner, an admin or (for official playlists) an analyst can edit it');
        // saves-by-itself (24 Dec 2026): the page says which copy it started from; if the playlist was changed somewhere
        // else since (another editor, clips added from the Dashboard in another tab) this save would wipe that — refuse it
        const stamp = existing.updated_at || existing.created_at;
        if (body.ifUpdatedAt && stamp && Date.parse(body.ifUpdatedAt) !== Date.parse(stamp)) return J(409, { error: 'This playlist was changed somewhere else since you opened it.', conflict: true });
        const ex = metaObj(existing.data) || {}, stored = R.arr(ex.items);
        const { pairs, removed } = matchItems(items, stored);
        const savedAt = nowISO();
        const newData = { items: pairs.map(p => p.item), section: sectionOf(existing.data) };   // updates keep the stored section
        if (cover) newData.cover = cover;
        const kindWas = ['training', 'scouting'].includes(ex.kind) ? ex.kind : 'game', kindNow = kind || kindWas;   // a save that names no category keeps the stored one
        if (kindNow !== 'game' || ex.kind) newData.kind = kindNow;
        if (Array.isArray(ex.comments) && ex.comments.length) newData.comments = ex.comments;     // legacy playlist-level comments
        const { error } = await writeRow('update', { name: nm, data: newData, updated_at: savedAt }, id);
        if (error) return error.needsSql ? J(424, { error: NEEDS_SQL }) : J(500, { error: error.message });
        // freeze-frame stills of drawing stops that are gone (stop deleted or redrawn) are removed from storage
        const keepStills = stopStills(newData), gone = [...stopStills(ex)].filter(p => !keepStills.has(p) && T.stillPathOk(p, existing.id));
        if (gone.length && stillStore()) await safe(stillStore().remove(gone));
        // the log: one entry per kind of change
        const after = renamed(existing, nm);
        if (nm !== existing.name) await logAction(after, u, 'rename', { from: existing.name, to: nm });
        const added = pairs.filter(p => !p.from).map(p => clipName(p.item));
        if (added.length) await logAction(after, u, 'clips_added', { count: added.length, clips: added.slice(0, 20) });
        if (removed.length) await logAction(after, u, 'clips_removed', { count: removed.length, clips: removed.map(clipName).slice(0, 20) });
        const order = pairs.filter(p => p.from).map(p => stored.indexOf(p.from));
        if (order.some((v, i) => i && v < order[i - 1])) await logAction(after, u, 'reorder', { clips: order.length });
        const edited = pairs.filter(p => p.from && !sameEdit(p.item, p.from)).map(p => clipName(p.item));
        const coverChanged = (ex.cover || null) !== (cover || null);
        if (edited.length || coverChanged || kindNow !== kindWas) await logAction(after, u, 'edit', Object.assign({ count: edited.length, clips: edited.slice(0, 20) }, coverChanged ? { cover: true } : {}, kindNow !== kindWas ? { category: kindWas + ' → ' + kindNow } : {}));
        return J(200, { ok: true, id, updatedAt: savedAt, items: newData.items.map(it => { const o = Object.assign({}, it); delete o.comments; return o; }) });
      }

      // create: the section is stamped from the caller's context, the owner is the caller
      const section = normSection(body.section);
      if (!u.sections.includes(section)) return forbid('no access to that section');
      const sh = await resolveShare(body.visibility || body.scope ? body : { visibility: 'section' }, u, section, context);
      if (sh.error) return sh.error;
      ensureCids(items);
      const row = { name: nm, scope: R.scopeFor(sh.level), owner: u.email, owner_name: u.name, visibility: sh.level,
        share_people: sh.people, share_groups: sh.groups, official: u.staff && sh.level === 'section',
        data: Object.assign({ items, section }, cover ? { cover } : {}, kind ? { kind } : {}), updated_at: nowISO() };
      const { data: ins, error } = await writeRow('insert', row);
      if (error) return error.needsSql ? J(424, { error: NEEDS_SQL }) : J(500, { error: error.message });
      const created = Object.assign({ id: ins.id }, row);
      await logAction(created, u, 'create', { share: shareSummary(sh), clips: items.length });
      const to = await shareRecipients({ level: 'private', people: [], groups: [] }, sh, section, context);
      if (to.length) await enqueue(created, u, 'share', to, '');
      return J(200, { ok: true, id: ins.id, items });
    }

    // ── append: add a batch of clips to an existing playlist, without duplicates ──
    if (action === 'append') {
      const { id } = body;
      if (!id) return J(400, { error: 'id is required' });
      if (!Array.isArray(body.items) || !body.items.length) return J(400, { error: 'items must be a non-empty array' });
      if (body.items.length > MAX_APPEND) return J(400, { error: 'Too many clips in one request (max ' + MAX_APPEND + ')' });
      const clean = body.items.map(cleanClip);
      if (clean.some(c => !c)) return J(400, { error: 'Every clip needs a videoId, a gameId and start / end times' });
      const existing = await loadRow(id);
      if (!R.canView(existing, u)) return forbid('no access to this playlist');
      if (!R.canEdit(existing, u)) return forbid('Not your playlist — only its owner, an admin or (for official playlists) an analyst can add clips');
      const data = metaObj(existing.data) || {};
      const items = Array.isArray(data.items) ? data.items : [];
      // the same event twice = the same event from the SAME camera (Dec 2026: a clip of it from another angle is its own clip)
      const camKeys = c => clipKeys(c).map(k => k + '|v|' + String((c && c.videoId) || ''));
      // clipIds (24 Dec 2026, ✏ Draw from the clip players): for each clip sent, the id of the clip it now is in the
      // playlist — the new one, or the one already there when it was a duplicate — so a drawing can be pinned to it.
      const seen = new Map(); items.forEach(it => camKeys(it).forEach(k => { if (!seen.has(k)) seen.set(k, it); }));
      let added = 0, skipped = 0, gaveId = false; const names = [], clipIds = [];
      for (const c of clean) {
        const keys = camKeys(c), hit = keys.map(k => seen.get(k)).find(Boolean);
        if (hit) { skipped++; if (!hit.cid) { hit.cid = newCid(); gaveId = true; } clipIds.push(hit.cid); continue; }
        c.cid = newCid(); keys.forEach(k => seen.set(k, c)); items.push(c); added++; names.push(clipName(c)); clipIds.push(c.cid);
      }
      if (!added && gaveId) { data.items = items; const w0 = await writeRow('update', { data }, id); if (w0.error) throw new Error(w0.error.message); }
      if (added) {
        data.items = items; data.section = sectionOf(existing.data);   // the stored section never changes
        const { error } = await writeRow('update', { data, updated_at: nowISO() }, id);
        if (error) throw new Error(error.message);
        await logAction(existing, u, 'clips_added', { count: added, skipped, clips: names.slice(0, 20) });
      }
      return J(200, { ok: true, id, name: existing.name, added, skipped, total: items.length, clipIds });
    }

    // ── share: change the level ──
    if (action === 'share') {
      const { id } = body;
      if (!id) return J(400, { error: 'id is required' });
      const existing = await loadRow(id);
      if (!R.canView(existing, u)) return forbid('no access to this playlist');
      if (!R.canShare(existing, u)) return forbid('only the owner or an admin can change who sees this playlist');
      const section = sectionOf(existing.data);
      const sh = await resolveShare(body, u, section, context);
      if (sh.error) return sh.error;
      const before = shareOf(existing);
      if (sh.level === 'people') sh.people = sh.people.filter(p => p.email !== String(existing.owner || '').toLowerCase());   // never the owner himself
      if (sh.level === 'people' && !sh.people.length) return J(400, { error: 'Pick at least one person other than the owner' });
      const upd = { visibility: sh.level, scope: R.scopeFor(sh.level), share_people: sh.people, share_groups: sh.groups, updated_at: nowISO() };
      const { error } = await writeRow('update', upd, id);
      if (error) return error.needsSql ? J(424, { error: NEEDS_SQL }) : J(500, { error: error.message });
      await logAction(existing, u, 'share', { from: shareSummary(before), to: shareSummary(sh) });
      const to = await shareRecipients(before, sh, section, context);
      const queued = to.length ? await enqueue(existing, u, 'share', to, '') : 0;
      const tbl = await commentsFor([existing.id]);
      return J(200, { ok: true, id, notified: queued, playlist: decorate(Object.assign({}, existing, upd), u, tbl.rows, 0) });
    }

    if (action === 'delete') {
      const { id } = body;
      if (!id) return J(400, { error: 'id is required' });
      const existing = await loadRow(id);
      if (!R.canView(existing, u)) return forbid('no access to this playlist');
      if (!R.canDelete(existing, u)) {
        return R.isOfficial(existing) ? forbid('an official (club-wide) playlist is deleted by an admin') : J(403, { error: 'Not your playlist' });
      }
      const tbl = await commentsFor([existing.id]);
      const { error } = await supabase.from('playlists').delete().eq('id', id);
      if (error) throw new Error(error.message);
      const d = metaObj(existing.data) || {};
      const legacyN = R.arr(d.items).reduce((n, it) => n + R.arr(it.comments).length, 0) + R.arr(d.comments).length;
      await logAction(existing, u, 'delete', { name: existing.name, clips: R.arr(d.items).length, comments: tbl.rows.length + legacyN,
        share: shareSummary(shareOf(existing)), owner: existing.owner || '' });
      if (tbl.ok && tbl.rows.length) await safe(supabase.from('playlist_comments').delete().eq('playlist_id', Number(existing.id)));
      const stills = stillPathsOf([existing], tbl.rows);
      if (stills.length && stillStore()) await safe(stillStore().remove(stills));
      await safe(supabase.from('playlist_seen').delete().eq('playlist_id', Number(existing.id)));
      await safe(supabase.from('playlist_watch').delete().eq('playlist_id', Number(existing.id)));   // (no table yet → quietly nothing)
      { const lk = await linkOfPlaylist(existing.id); await removeJson([SL.playlistPath(existing.id)].concat(lk ? [SL.linkPath(lk.token)] : [])); }   // its share link dies with it
      return J(200, { ok: true });
    }

    // ── read state for the badge ──
    if (action === 'seen') {
      const { id } = body;
      if (!id) return J(400, { error: 'id is required' });
      const existing = await loadRow(id);
      if (!R.canView(existing, u)) return forbid('no access to this playlist');
      const pid = Number(existing.id);
      const r = await safe(supabase.from('playlist_seen').select('*').eq('email', u.email).eq('playlist_id', pid));
      if (r.error) return missingTable(r.error) ? J(200, { ok: true, stored: false }) : J(500, { error: r.error.message });
      const at = nowISO();
      const w = (r.data || []).length
        ? await safe(supabase.from('playlist_seen').update({ seen_at: at }).eq('email', u.email).eq('playlist_id', pid))
        : await safe(supabase.from('playlist_seen').insert({ email: u.email, playlist_id: pid, seen_at: at }));
      if (w.error) throw new Error(w.error.message);
      return J(200, { ok: true, stored: true, seen_at: at });
    }

    // ── 👁 who watched (supabase/playlist_watch.sql) ──
    // a clip PLAYED by the caller (the page sends it once the clip has really played a few seconds, once per visit)
    if (action === 'watched') {
      if (body.id == null || !body.clipId) return J(400, { error: 'id and clipId are required' });
      const row = await loadRow(body.id);
      if (!R.canView(row, u)) return forbid('no access to this playlist');
      const cid = String(body.clipId);
      if (!R.arr((metaObj(row.data) || {}).items).some(x => x && x.cid === cid)) return J(200, { ok: true, stored: false });   // not a clip of this playlist (removed since)
      const pid = Number(row.id), at = nowISO();
      const r = await safe(supabase.from('playlist_watch').select('*').eq('email', u.email).eq('playlist_id', pid).eq('clip_id', cid));
      if (r.error) return missingTable(r.error) ? J(200, { ok: true, stored: false }) : J(500, { error: r.error.message });
      const had = (r.data || [])[0];
      const w = had
        ? await safe(supabase.from('playlist_watch').update({ last_at: at, plays: (Number(had.plays) || 0) + 1 }).eq('email', u.email).eq('playlist_id', pid).eq('clip_id', cid))
        : await safe(supabase.from('playlist_watch').insert({ email: u.email, playlist_id: pid, clip_id: cid, first_at: at, last_at: at, plays: 1 }));
      if (w.error) throw new Error(w.error.message);
      return J(200, { ok: true, stored: true });
    }
    // the list: EVERYONE the playlist is shared with (opened it or not), each with the clips they have played.
    // Names only — never an email. An admin belongs to every section, so he is listed (as staff) on a whole-section
    // playlist, but not on one shared with named people or groups he is not in.
    if (action === 'watchers') {
      if (body.id == null) return J(400, { error: 'id is required' });
      const row = await loadRow(body.id);
      if (!canSeeWatch(row, u)) return forbid('only the playlist\'s maker, admins, analysts and coaches see who has watched it');
      const items = R.arr((metaObj(row.data) || {}).items).filter(x => x && x.cid);
      const clips = items.map(it => ({ cid: it.cid, label: str(clipName(it), 120) }));
      const users = await listUsers(context);
      if (!users) return J(200, { ok: true, available: false, table: true, clips, people: [] });
      const pid = Number(row.id);
      const sn = await safe(supabase.from('playlist_seen').select('*').eq('playlist_id', pid));
      const wt = await safe(supabase.from('playlist_watch').select('*').eq('playlist_id', pid));
      if (wt.error && !missingTable(wt.error)) return J(500, { error: wt.error.message });
      const seen = new Map(); (sn.data || []).forEach(x => seen.set(String(x.email).toLowerCase(), x.seen_at));
      const by = new Map(); (wt.data || []).forEach(x => { const k = String(x.email).toLowerCase(); if (!by.has(k)) by.set(k, []); by.get(k).push(x); });
      const live = new Set(clips.map(c => c.cid));
      const people = users.filter(x => x && x.id && x.email).map(x => ({ x, uu: R.userOf({ sub: x.id, email: x.email, user_metadata: { full_name: x.name } }, () => x.roles || []) }))
        .filter(o => R.seesAsMember(row, o.uu) && !R.isOwner(row, o.uu))
        .map(o => { const rows = (by.get(o.x.email) || []).filter(r => live.has(r.clip_id));
          return { id: o.x.id, name: o.x.name, staff: !!(o.uu.staff || (o.x.roles || []).includes('coaches')), opened: seen.get(o.x.email) || null,
            clips: clips.filter(c => rows.some(r => r.clip_id === c.cid)).map(c => c.cid),
            last: rows.reduce((m, r) => (!m || r.last_at > m ? r.last_at : m), null) }; })
        .sort((a, b) => a.name.localeCompare(b.name));
      return J(200, { ok: true, available: true, table: !wt.error, clips, people });
    }

    // ── telestration: the @ picker (people who can see this playlist — names only) ──
    if (action === 'mentionable') {
      if (body.id == null) return J(400, { error: 'id is required' });
      const row = await loadRow(body.id);
      if (!R.canView(row, u)) return forbid('no access to this playlist');
      const users = await listUsers(context);
      if (!users) return J(200, { ok: true, available: false, people: [] });
      const people = viewersOf(row, users).filter(x => x.email !== u.email).map(x => ({ id: x.id, name: x.name })).sort((a, b) => a.name.localeCompare(b.name));
      return J(200, { ok: true, available: true, people });
    }

    // ── players tagged on a clip: name chips on the clip, a filter on the page, and a 🔔 for each person newly tagged ──
    if (action === 'tagClip') {
      if (body.id == null || (body.clipIdx == null && !body.clipId)) return J(400, { error: 'id and clipId are required' });
      const row = await loadRow(body.id);
      if (!R.canView(row, u)) return forbid('no access to this playlist');
      if (!R.canEdit(row, u)) return forbid('only people who can edit this playlist tag players on its clips');
      const data = metaObj(row.data) || {}; row.data = data;
      const items = Array.isArray(data.items) ? data.items : [];
      const idx = body.clipId ? items.findIndex(x => x && x.cid === body.clipId) : Number(body.clipIdx);
      const it = items[idx];
      if (!it) return J(400, { error: 'No clip at that position — the playlist may have changed. Reload and retry.' });
      const want = [...new Set((Array.isArray(body.people) ? body.people : []).map(p => String((p && p.id) || p || '')).filter(Boolean))].slice(0, 40);
      const had = R.arr(it.tags).filter(t => t && t.id).map(t => ({ id: String(t.id), name: str(t.name || 'Member', 80) }));
      let tags = [], users = null;
      if (want.length) {
        users = await listUsers(context);
        if (!users) return J(503, { error: 'The people list is not available right now (Netlify Identity) — try again in a moment.' });
        const ok = viewersOf(row, users);
        tags = want.map(id => ok.find(x => String(x.id) === id)).filter(Boolean).map(x => ({ id: String(x.id), name: str(x.name || 'Member', 80) }));
      }
      if (!it.cid) ensureCids(items);
      if (tags.length) it.tags = tags; else delete it.tags;
      const { error } = await writeRow('update', { data }, body.id);
      if (error) return J(500, { error: error.message });
      const hadIds = new Set(had.map(t => t.id)), nowIds = new Set(tags.map(t => t.id));
      const added = tags.filter(t => !hadIds.has(t.id)), removed = had.filter(t => !nowIds.has(t.id));
      if (added.length || removed.length) await logAction(row, u, 'tag', { clip: clipName(it), clipId: it.cid,
        peopleIds: added.filter(t => t.id !== u.id).map(t => t.id), people: added.map(t => t.name), removed: removed.map(t => t.name) });
      const mails = added.filter(t => t.id !== u.id).map(t => (users || []).find(x => String(x.id) === t.id)).filter(Boolean).map(x => x.email);
      const queued = await enqueue(row, u, 'tag', mails, clipName(it));
      return J(200, { ok: true, clipId: it.cid, tags, notified: queued });
    }

    // ── telestration: the players a name tag can name — the clip's game, both teams (team sheets + tagged names) ──
    if (action === 'players') {
      // by playlist clip (Playlists), or by game alone (✏ Draw on the Dashboard / Analysis / Code Room, before the clip is in
      // any playlist — Barry, 24 Dec 2026). Either way the game must be in a section the user belongs to (checked below).
      let it = null;
      if (body.id == null) {
        if (body.gameId == null || !/^[A-Za-z0-9_.:-]{1,80}$/.test(String(body.gameId))) return J(400, { error: 'id or gameId is required' });
        it = { gameId: String(body.gameId) };
      } else {
        const row = await loadRow(body.id);
        if (!R.canView(row, u)) return forbid('no access to this playlist');
        const items = R.arr((metaObj(row.data) || {}).items);
        it = body.clipId ? items.find(x => x && x.cid === body.clipId) : items[Number(body.clipIdx)];
      }
      if (!it || it.gameId == null) return J(200, { ok: true, teams: [] });
      const g = await safe(supabase.from('games').select('id, meta').eq('id', it.gameId));
      const grow = (g.data || [])[0], m = grow && metaObj(grow.meta);
      if (!m) return J(200, { ok: true, teams: [] });
      if (!u.sections.includes(sectionOf(m))) return forbid('no access to that game');
      const meta = Object.assign({}, m, { id: m.id != null ? m.id : grow.id }), evs = [];
      for (let from = 0; from < 20000; from += 1000) {
        const r = await safe(supabase.from('events').select('id, data').eq('game_id', grow.id).order('id', { ascending: true }).range(from, from + 999));
        if (r.error) break;
        (r.data || []).forEach(e => { const d = metaObj(e.data); if (d) evs.push(d); });
        if (!r.data || r.data.length < 1000) break;
      }
      const byGame = new Map([[String(meta.id), evs]]);
      const teams = [meta.homeTeam, meta.awayTeam].filter(Boolean).map(team => ({ team: str(team, 60), players: (nos => TM.knownPlayers(team, [meta], byGame).map(p => Object.assign({ name: p.name, key: p.key }, nos.get(p.key) ? { no: nos.get(p.key) } : {})))(TM.sheetNumbers(team, meta)) }));   // no = the team sheet's jersey number (👥 Mark players)
      return J(200, { ok: true, teams });
    }

    // ── telestration: a freeze-frame still (JPEG) for a comment's moment or a staff drawing stop ──
    if (action === 'still') {
      if (body.id == null) return J(400, { error: 'id is required' });
      const row = await loadRow(body.id);
      if (!R.canView(row, u)) return forbid('no access to this playlist');
      const data = metaObj(row.data) || {}; row.data = data;
      const items = R.arr(data.items);
      const b64 = String(body.dataBase64 || '').replace(/^data:image\/jpeg;base64,/, '');
      if (!b64) return J(400, { error: 'dataBase64 (a JPEG) is required' });
      if (b64.length > Math.ceil(T.MAX_STILL * 4 / 3) + 8) return J(400, { error: 'The still is too large (at most ' + Math.round(T.MAX_STILL / 1000) + ' KB)' });
      const buf = Buffer.from(b64, 'base64');
      if (!T.isJpeg(buf)) return J(400, { error: 'The still must be a JPEG' });
      if (buf.length > T.MAX_STILL) return J(400, { error: 'The still is too large' });
      const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      let path, prev = null, attach = null;
      if (body.commentId != null && body.commentId !== '') {
        const cidStr = String(body.commentId);
        if (/^db-\d+$/.test(cidStr)) {
          const r = await safe(supabase.from('playlist_comments').select('*').eq('id', Number(cidStr.slice(3))));
          const cm = (r.data || [])[0];
          if (!cm || String(cm.playlist_id) !== String(row.id)) return J(400, { error: 'Comment not found' });
          if (String(cm.author_email || '').toLowerCase() !== u.email && !u.admin) return J(403, { error: 'Not your comment' });
          path = row.id + '/c' + cm.id + '-' + stamp + '.jpg'; prev = cm.still || null;
          attach = async () => { const w = await safe(supabase.from('playlist_comments').update({ still: path }).eq('id', cm.id)); return !w.error; };
        } else {
          const lists = items.map(x => R.arr(x && x.comments)).concat([R.arr(data.comments)]);
          let cm = null; lists.forEach(L => { cm = cm || L.find(x => x && x.id === cidStr); });
          if (!cm || !/^[a-z0-9]{1,24}$/i.test(cidStr)) return J(400, { error: 'Comment not found' });
          if (!(u.email && String(cm.email || '').toLowerCase() === u.email) && !u.admin) return J(403, { error: 'Not your comment' });
          path = row.id + '/c' + cidStr.toLowerCase() + '-' + stamp + '.jpg'; prev = cm.still || null;
          attach = async () => { cm.still = path; const { error } = await writeRow('update', { data }, row.id); return !error; };
        }
      } else {
        if (!R.canEdit(row, u)) return forbid('only people who can edit this playlist draw on its clips');
        const it = items.find(x => x && x.cid === body.clipId);
        const t = Number(body.t);
        if (!it || !it.cid || !Number.isFinite(t) || t < 0) return J(400, { error: 'clipId and t are required for a drawing still' });
        path = row.id + '/d' + it.cid.toLowerCase() + '-' + Math.round(t * 10) + '-' + stamp + '.jpg';
      }
      if (!T.stillPathOk(path, row.id)) return J(400, { error: 'That still cannot be stored' });
      const store = stillStore();
      const up = store ? await safe(store.upload(path, buf, { contentType: 'image/jpeg', upsert: false, cacheControl: '3600' })) : { error: { message: 'Bucket not found' } };
      if (up.error) {
        if (/bucket/i.test(up.error.message || '') && /not\s*found|does not exist/i.test(up.error.message || '')) return J(200, { ok: true, stored: false, reason: 'Freeze-frame storage is not set up yet — run supabase/telestration.sql.' });
        return J(500, { error: 'The still could not be stored: ' + up.error.message });
      }
      if (attach && !(await attach())) { await safe(store.remove([path])); return J(200, { ok: true, stored: false, reason: NEEDS_TELE }); }
      if (prev && prev !== path && T.stillPathOk(prev, row.id)) await safe(store.remove([prev]));
      const urls = await signStills([path]);
      return J(200, { ok: true, stored: true, path, url: urls.get(path) || null });
    }

    // ── ✨ the team's shared drawing styles: one small JSON file per section in the stills bucket (no table) ──
    // read: anyone in the section · save: staff (admins / analysts) — the whole list, checked (T.cleanStyles)
    if (action === 'teleStyles' || action === 'teleStylesSave') {
      const sec = String(body.section || u.sections[0] || '').toLowerCase();
      if (!/^[a-z0-9-]{1,20}$/.test(sec) || !u.sections.includes(sec)) return forbid('no access to that section');
      const store = stillStore(), path = 'styles/' + sec + '.json';
      if (action === 'teleStyles') {
        if (!store) return J(200, { ok: true, styles: [], canShare: !!u.staff });
        const r = await safe(store.download(path));
        if (r.error || !r.data) return J(200, { ok: true, styles: [], canShare: !!u.staff });   // none shared yet
        let txt = ''; try { txt = typeof r.data.text === 'function' ? await r.data.text() : Buffer.isBuffer(r.data) ? r.data.toString('utf8') : String(r.data); } catch (_) { txt = ''; }
        let arr = []; try { arr = JSON.parse(txt); } catch (_) { arr = []; }
        return J(200, { ok: true, styles: T.cleanStyles(arr), canShare: !!u.staff });
      }
      if (!u.staff) return forbid('only staff (admins and analysts) share drawing styles with the team');
      const styles = T.cleanStyles(body.styles);
      if (!store) return J(500, { error: 'Storage is not set up' });
      const up = await safe(store.upload(path, Buffer.from(JSON.stringify(styles)), { contentType: 'application/json', upsert: true, cacheControl: '0' }));
      if (up.error) return J(500, { error: 'The styles could not be saved: ' + up.error.message });
      return J(200, { ok: true, styles, canShare: true });
    }

    // ── ★ my favourite drawing tools (Barry, 24 Dec 2026: remembered WITH THE ACCOUNT, so the same bar shows on every
    // device): one small private JSON file per person in the stills bucket — no table. The file name is a hash of
    // the sign-in email, so nobody's address is a file name. { action:'teleFavs' } → { favs | null }
    // { action:'teleFavsSave', favs:[tool ids] } → { favs }
    if (action === 'teleFavs' || action === 'teleFavsSave') {
      const store = stillStore(), path = 'favs/' + require('crypto').createHash('sha256').update('fav:' + String(u.email || '').toLowerCase()).digest('hex').slice(0, 40) + '.json';
      const clean = a => { const out = []; (Array.isArray(a) ? a : []).forEach(x => { const t = String(x || ''); if (/^[a-z]{2,10}$/.test(t) && !out.includes(t) && out.length < 8) out.push(t); }); return out; };
      if (action === 'teleFavs') {
        if (!store) return J(200, { ok: true, favs: null });
        const r = await safe(store.download(path));
        if (r.error || !r.data) return J(200, { ok: true, favs: null });          // never chosen: the page shows the coaching set
        let txt = ''; try { txt = typeof r.data.text === 'function' ? await r.data.text() : Buffer.isBuffer(r.data) ? r.data.toString('utf8') : String(r.data); } catch (_) { txt = ''; }
        let arr = null; try { arr = JSON.parse(txt); } catch (_) { arr = null; }
        const favs = clean(arr);
        return J(200, { ok: true, favs: favs.length ? favs : null });
      }
      const favs = clean(body.favs);
      if (!favs.length) return J(400, { error: 'Keep at least one favourite tool' });
      if (!store) return J(500, { error: 'Storage is not set up' });
      const up = await safe(store.upload(path, Buffer.from(JSON.stringify(favs)), { contentType: 'application/json', upsert: true, cacheControl: '0' }));
      if (up.error) return J(500, { error: 'Your favourites could not be saved: ' + up.error.message });
      return J(200, { ok: true, favs });
    }

    // ── 🎯 the section's match targets (one small JSON file in the stills bucket, like the team styles) ──
    // {team, items:[{m, op, v}]} — read: anyone in the section · save: staff
    if (action === 'teamTargets' || action === 'teamTargetsSave') {
      const sec = String(body.section || u.sections[0] || '').toLowerCase();
      if (!/^[a-z0-9-]{1,20}$/.test(sec) || !u.sections.includes(sec)) return forbid('no access to that section');
      const store = stillStore(), path = 'settings/' + sec + '-targets.json';
      const METRICS = ['score', 'scores', 'shootPct', 'twoPts', 'koWonPct', 'toLost', 'fouls'];
      const clean = t => { t = t && typeof t === 'object' ? t : {}; const items = [];
        (Array.isArray(t.items) ? t.items : []).slice(0, 12).forEach(it => { if (!it || !METRICS.includes(it.m)) return; const v = Number(it.v); if (!Number.isFinite(v)) return;
          if (items.some(x => x.m === it.m)) return; items.push({ m: it.m, op: it.op === '<=' ? '<=' : '>=', v: Math.max(0, Math.min(999, Math.round(v * 10) / 10)) }); });
        return { team: String(t.team || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 60).toUpperCase(), items }; };
      if (action === 'teamTargets') {
        if (!store) return J(200, { ok: true, targets: null, canEdit: !!u.staff });
        const r = await safe(store.download(path));
        if (r.error || !r.data) return J(200, { ok: true, targets: null, canEdit: !!u.staff });
        let txt = ''; try { txt = typeof r.data.text === 'function' ? await r.data.text() : Buffer.isBuffer(r.data) ? r.data.toString('utf8') : String(r.data); } catch (_) { txt = ''; }
        let t = null; try { t = clean(JSON.parse(txt)); } catch (_) { t = null; }
        return J(200, { ok: true, targets: t, canEdit: !!u.staff });
      }
      if (!u.staff) return forbid('only staff (admins and analysts) set the targets');
      if (!store) return J(500, { error: 'Storage is not set up' });
      const t = clean(body.targets);
      const up = await safe(store.upload(path, Buffer.from(JSON.stringify(t)), { contentType: 'application/json', upsert: true, cacheControl: '0' }));
      if (up.error) return J(500, { error: 'The targets could not be saved: ' + up.error.message });
      return J(200, { ok: true, targets: t, canEdit: true });
    }

    // ── comments: anyone who can see the playlist; on the playlist or on one clip, optionally at a moment ──
    // A comment at a moment on a clip may carry a DRAWING (it belongs to the comment); its text may @mention people.
    if (['comment', 'commentEdit', 'commentDelete'].includes(action)) {
      const { id } = body;
      const onPlaylist = body.target === 'playlist';
      if (id == null || (!onPlaylist && body.clipIdx == null && !body.clipId)) return J(400, { error: "id and clipIdx are required (or target:'playlist')" });
      const row = await loadRow(id);
      if (!R.canView(row, u)) return forbid(u.sections.includes(sectionOf(row.data)) ? 'Not your playlist' : 'no access to this section');
      const data = metaObj(row.data) || {}; row.data = data;
      const items = Array.isArray(data.items) ? data.items : [];
      let it = null;
      if (!onPlaylist) {
        const idx = body.clipId ? items.findIndex(x => x && x.cid === body.clipId) : Number(body.clipIdx);
        it = items[idx];
        if (!it) return J(400, { error: 'No clip at that position — the playlist may have changed. Reload and retry.' });
      }
      const where = onPlaylist ? 'playlist' : clipName(it);
      const saveData = async () => { const { error } = await writeRow('update', { data }, id); if (error) throw new Error(error.message); };
      const answer = async (extra) => { const tbl = await commentsFor([row.id]); const urls = await signStills(stillPathsOf([row], tbl.rows));
        const comments = commentsOfTarget(row, u, tbl.rows, it, urls), mineNow = extra && extra.commentId ? comments.find(c => c.id === extra.commentId) : null;
        return J(200, Object.assign({ ok: true, comments }, extra || {}, mineNow ? { color: mineNow.color } : {})); };
      // @mentions: tokens for people who can see this playlist are kept; any other becomes plain text
      const mentionsIn = async text => {
        if (!T.mentionIds(text).length) return { text, mentions: [], users: null };
        const users = await listUsers(context);
        const allowed = users ? viewersOf(row, users).filter(x => x.email !== u.email) : [];
        const hints = body.mentionNames && typeof body.mentionNames === 'object' && !Array.isArray(body.mentionNames)
          ? Object.keys(body.mentionNames).slice(0, 20).map(k => ({ id: String(k), name: str(body.mentionNames[k], 60).replace(/[<>]/g, '') })) : [];
        const r = T.resolveMentions(text, allowed, (users || []).map(x => ({ id: x.id, name: x.name })).concat(hints));
        return { text: r.text, mentions: r.mentions, users };
      };
      const emailsOf = (ment, users) => { const ids = ment.map(m => String(m.id)); return (users || []).filter(x => ids.includes(String(x.id))).map(x => x.email); };
      // a mention: the 🔔 bell reads it from the comment row itself (mentions); an email goes through the digest queue
      // (kind 'mention', opt-out respected). commentNo: kept for the log only.
      const notifyMentions = async (commentNo, ment, users, text) => ment.length ? enqueue(row, u, 'mention', emailsOf(ment, users), T.plainText(text, ment)) : 0;

      if (action === 'comment') {
        let text = String(body.text || '').trim().slice(0, 1000);
        let t = Number(body.t); t = body.t != null && Number.isFinite(t) && t >= 0 ? Math.round(t * 10) / 10 : null;
        const vid = t != null && typeof body.vid === 'string' && body.vid ? body.vid.slice(0, 40) : null;   // 40: a Bunny video id is 36 long (20 cut it short, so the page took the comment for another camera's)
        const dr = T.cleanDrawing(body.drawing);
        if (dr.error) return J(400, { error: dr.error });
        if (dr.drawing && (!it || t == null)) return J(400, { error: 'A drawing is pinned to a moment on a clip — pause the clip where you want to draw' });
        if (!text && !dr.drawing) return J(400, { error: 'Empty comment' });
        const mm = await mentionsIn(text); text = mm.text;
        const cidsNew = it ? ensureCids(items) : false;
        const tbl0 = await commentsFor([row.id]);
        const raw0 = rawOfTarget(row, tbl0.rows, it);
        const colorIdx = colorIdxOf(raw0), color = T.colorOf(colorIdx);
        // a reply: the comment it answers must be on this same clip (or the whole playlist); a reply to a reply joins
        // the first comment's thread (one level of indent)
        let parentDb = null, parentLegacy = null;
        if (body.parentId != null && body.parentId !== '') {
          const pid = String(body.parentId);
          const hit = raw0.find(x => x.legacy ? String(x.c.id) === pid : 'db-' + x.c.id === pid);
          if (!hit) return J(400, { error: 'The comment you are replying to is not on this clip' });
          const top = hit.legacy ? (hit.c.parent || null) : (hit.c.parent_id != null ? 'db-' + hit.c.parent_id : null);
          const rootId = top || pid;
          if (/^db-\d+$/.test(rootId)) parentDb = Number(rootId.slice(3)); else parentLegacy = rootId;
        }
        const base = { playlist_id: Number(row.id), clip_id: it ? it.cid : null, t, vid, author_email: u.email, author_name: u.name, text, created_at: nowISO() };
        const tele = Object.assign({ color, color_idx: colorIdx, mentions: mm.mentions, drawing: dr.drawing }, parentDb != null ? { parent_id: parentDb } : {});
        let ins = await safe(supabase.from('playlist_comments').insert(Object.assign({}, base, tele)).select('id').single());
        let drawingStored = true;
        if (ins.error && missingColumn(ins.error)) {           // supabase/telestration.sql not run yet: the comment without its drawing
          ins = await safe(supabase.from('playlist_comments').insert(base).select('id').single());
          drawingStored = !dr.drawing;
        }
        let newId, commentNo = null;
        if (ins.error) {
          if (!missingTable(ins.error)) throw new Error(ins.error.message);
          // before the SQL is run: the comment lives inside the playlist, as it always did (with its colour and drawing)
          const cmObj = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), author: u.name, email: u.email, text, ts: nowISO(), color, colorIdx };
          if (t != null) { cmObj.t = t; if (vid) cmObj.vid = vid; }
          if (dr.drawing) cmObj.drawing = dr.drawing;
          if (mm.mentions.length) cmObj.mentions = mm.mentions;
          if (parentLegacy || parentDb != null) cmObj.parent = parentLegacy || 'db-' + parentDb;
          if (it) { it.comments = Array.isArray(it.comments) ? it.comments : []; it.comments.push(cmObj); }
          else { data.comments = Array.isArray(data.comments) ? data.comments : []; data.comments.push(cmObj); }
          await saveData(); newId = cmObj.id; drawingStored = true;
        } else {
          if (cidsNew) await saveData();
          commentNo = (ins.data && ins.data.id) != null ? Number(ins.data.id) : null;
          newId = 'db-' + (commentNo != null ? commentNo : '');
        }
        const plain = T.plainText(text, mm.mentions);
        await logAction(row, u, 'comment_add', Object.assign({ on: where, clipId: it ? it.cid : null, text: str(plain, 300), t },
          dr.drawing && drawingStored ? { drawing: dr.drawing.shapes.length } : {}, mm.mentions.length ? { mentions: mm.mentions.map(m => m.name) } : {}));
        // the owner and everyone it is shared with (named people / group members); whole-section shares email nobody.
        // A person @mentioned gets the mention email instead (never two for one comment).
        const mentioned = emailsOf(mm.mentions, mm.users).map(e => String(e).toLowerCase());
        const sharees = await shareRecipients({ level: 'private', people: [], groups: [] }, shareOf(row), sectionOf(row.data), context);
        await enqueue(row, u, 'comment', [row.owner, ...sharees].filter(e => !mentioned.includes(String(e || '').toLowerCase())), plain);
        await notifyMentions(commentNo, mm.mentions, mm.users, text);
        return answer({ commentId: newId, clipId: it ? it.cid : null, color, drawingStored, mentioned: mm.mentions.map(m => m.name) });
      }

      // edit / delete: one's own comment; the owner and admins remove anyone's (an admin may also edit).
      // The drawing follows the comment: its author (or an admin) changes it; the owner / an admin may also remove it.
      const cidStr = String(body.commentId || '');
      const mod = R.canModerate(row, u);
      const hasText = action === 'commentEdit' && typeof body.text === 'string';
      const hasDraw = action === 'commentEdit' && Object.prototype.hasOwnProperty.call(body, 'drawing');
      let dr = { drawing: null };
      if (hasDraw) { dr = T.cleanDrawing(body.drawing); if (dr.error) return J(400, { error: dr.error }); }
      if (action === 'commentEdit' && !hasText && !hasDraw) return J(400, { error: 'Nothing to change (text or drawing)' });
      const mayEdit = mine => mine || u.admin;
      const removingOnly = hasDraw && !dr.drawing && !hasText, drawOnly = hasDraw && !hasText;
      const wordless = c => !String((c && c.text) || '').trim();   // a drawing saved with no comment: its line IS the drawing
      if (/^db-\d+$/.test(cidStr)) {
        const r = await safe(supabase.from('playlist_comments').select('*').eq('id', Number(cidStr.slice(3))));
        const cm = (r.data || [])[0];
        if (!cm || String(cm.playlist_id) !== String(row.id)) return J(400, { error: 'Comment not found' });
        const mine = String(cm.author_email || '').toLowerCase() === u.email;
        if (action === 'commentEdit') {
          if (drawOnly ? !(canDrawOn(row, u, mine) || (removingOnly && mod)) : !mayEdit(mine)) return J(403, { error: drawOnly ? 'Not your drawing' : 'Not your comment' });
          if (dr.drawing && cm.t == null) return J(400, { error: 'This comment has no moment to pin a drawing to' });
          if (removingOnly && wordless(cm)) {                  // nothing would be left of it: the line goes with the drawing
            const wd = await safe(supabase.from('playlist_comments').delete().eq('id', cm.id));
            if (wd.error) throw new Error(wd.error.message);
            if (cm.still && T.stillPathOk(cm.still, row.id) && stillStore()) await safe(stillStore().remove([cm.still]));
            await logAction(row, u, 'comment_remove', { on: where, author: cm.author_name, authorEmail: cm.author_email, text: '(drawing)', removedBy: u.name, byModerator: !mine });
            return answer();
          }
          const patch = { edited_at: nowISO() }; let mm = { text: cm.text, mentions: R.arr(cm.mentions), users: null };
          if (hasText) {
            const text = String(body.text || '').trim().slice(0, 1000);
            if (!text && !(hasDraw ? dr.drawing : jsonOf(cm.drawing))) return J(400, { error: 'Empty comment' });
            mm = await mentionsIn(text); patch.text = mm.text; patch.mentions = mm.mentions;
          }
          if (hasDraw) patch.drawing = dr.drawing;
          let w = await safe(supabase.from('playlist_comments').update(patch).eq('id', cm.id));
          if (w.error && missingColumn(w.error)) {
            if (hasDraw) return J(424, { error: NEEDS_TELE });
            delete patch.mentions; w = await safe(supabase.from('playlist_comments').update(patch).eq('id', cm.id));
          }
          if (w.error) throw new Error(w.error.message);
          if (hasDraw && !dr.drawing && cm.still) { await safe(stillStore() && stillStore().remove([cm.still])); await safe(supabase.from('playlist_comments').update({ still: null }).eq('id', cm.id)); }
          const before = new Set(R.arr(cm.mentions).map(m => String(m && m.id)));
          await logAction(row, u, 'comment_edit', Object.assign({ on: where, author: cm.author_name, from: str(T.plainText(cm.text, R.arr(cm.mentions)), 300), to: str(T.plainText(mm.text, mm.mentions), 300) },
            hasDraw ? { drawing: dr.drawing ? dr.drawing.shapes.length : 'removed' } : {}, !mine ? { byModerator: true } : {}));
          if (hasText) await notifyMentions(Number(cm.id), mm.mentions.filter(m => !before.has(String(m.id))), mm.users, mm.text);
        } else {
          if (!mine && !mod && !(wordless(cm) && canDrawOn(row, u, mine))) return J(403, { error: 'Not your comment' });
          const w = await safe(supabase.from('playlist_comments').delete().eq('id', cm.id));
          if (w.error) throw new Error(w.error.message);
          if (cm.still && T.stillPathOk(cm.still, row.id) && stillStore()) await safe(stillStore().remove([cm.still]));
          await logAction(row, u, 'comment_remove', { on: where, author: cm.author_name, authorEmail: cm.author_email, text: str(T.plainText(cm.text, R.arr(cm.mentions)), 300), removedBy: u.name, byModerator: !mine });
        }
        return answer();
      }
      const list = it ? (it.comments = Array.isArray(it.comments) ? it.comments : []) : (data.comments = Array.isArray(data.comments) ? data.comments : []);
      const cm = list.find(x => x.id === cidStr);
      if (!cm) return J(400, { error: 'Comment not found' });
      const mine = !!u.email && String(cm.email || '').toLowerCase() === u.email;
      if (action === 'commentEdit') {
        if (drawOnly ? !(canDrawOn(row, u, mine) || (removingOnly && mod)) : !mayEdit(mine)) return J(403, { error: drawOnly ? 'Not your drawing' : 'Not your comment' });
        if (dr.drawing && cm.t == null) return J(400, { error: 'This comment has no moment to pin a drawing to' });
        if (removingOnly && wordless(cm)) {
          const keep0 = list.filter(x => x.id !== cidStr);
          if (it) it.comments = keep0; else data.comments = keep0;
          await saveData();
          if (cm.still && T.stillPathOk(cm.still, row.id) && stillStore()) await safe(stillStore().remove([cm.still]));
          await logAction(row, u, 'comment_remove', { on: where, author: cm.author, authorEmail: cm.email || '', text: '(drawing)', removedBy: u.name, byModerator: !mine });
          return answer();
        }
        const from = cm.text, before = new Set(R.arr(cm.mentions).map(m => String(m && m.id)));
        let mm = { text: cm.text, mentions: R.arr(cm.mentions), users: null };
        if (hasText) {
          const text = String(body.text || '').trim().slice(0, 1000);
          if (!text && !(hasDraw ? dr.drawing : cm.drawing)) return J(400, { error: 'Empty comment' });
          mm = await mentionsIn(text); cm.text = mm.text; if (mm.mentions.length) cm.mentions = mm.mentions; else delete cm.mentions;
        }
        if (hasDraw) { if (dr.drawing) cm.drawing = dr.drawing; else { delete cm.drawing; if (cm.still && stillStore()) await safe(stillStore().remove([cm.still])); delete cm.still; } }
        cm.edited = true;
        await saveData();
        await logAction(row, u, 'comment_edit', Object.assign({ on: where, author: cm.author, from: str(from, 300), to: str(T.plainText(cm.text, mm.mentions), 300) }, hasDraw ? { drawing: dr.drawing ? dr.drawing.shapes.length : 'removed' } : {}));
        if (hasText) await notifyMentions(null, mm.mentions.filter(m => !before.has(String(m.id))), mm.users, mm.text);
      } else {
        if (!mine && !mod && !(wordless(cm) && canDrawOn(row, u, mine))) return J(403, { error: 'Not your comment' });
        const keep = list.filter(x => x.id !== cidStr);
        if (it) it.comments = keep; else data.comments = keep;
        await saveData();
        if (cm.still && T.stillPathOk(cm.still, row.id) && stillStore()) await safe(stillStore().remove([cm.still]));
        await logAction(row, u, 'comment_remove', { on: where, author: cm.author, authorEmail: cm.email || '', text: str(cm.text, 300), removedBy: u.name, byModerator: !mine });
      }
      return answer();
    }

    // ── 🔗 the playlist's share link (admins and analysts): read it · make / change / switch off / replace it ──
    // { action:'link', id } → { ok, link | null }      { action:'linkSet', id, on?, days?, pin?, renew? } → { ok, link }
    if (action === 'link' || action === 'linkSet') {
      const id = body.id; if (id == null || id === '') return J(400, { error: 'id is required' });
      if (!u.staff) return forbid('only admins and analysts make a share link');
      const row = await loadRow(id);
      if (!R.canView(row, u)) return forbid('no access to that playlist');
      if (!stillStore()) return J(500, { error: 'Storage is not set up' });
      const now = Date.now();
      let rec = await linkOfPlaylist(row.id);
      const mgmt = await managementOf(sectionOf(row.data), context);
      if (action === 'link') {
        if (rec && mgmt && JSON.stringify(mgmt) !== JSON.stringify(rec.mgmt || [])) { rec.mgmt = mgmt; await writeJson(SL.linkPath(rec.token), rec); }
        return J(200, { ok: true, link: SL.staffView(rec, now) });
      }
      if (body.pin !== undefined && body.pin !== null && body.pin !== '' && !SL.pinOk(String(body.pin))) return J(400, { error: 'The PIN must be 4 digits' });
      const opts = { on: typeof body.on === 'boolean' ? body.on : undefined, days: body.days, pin: body.pin == null ? undefined : String(body.pin) };
      const old = rec;
      if (!rec || body.renew === true) {
        if (opts.on === false && !rec) return J(200, { ok: true, link: null });
        rec = SL.make(row.id, u, { days: opts.days === undefined && old ? old.days : opts.days, pin: opts.pin }, now);
        if (old && old.pin && opts.pin === undefined) { rec.pin = old.pin; rec.salt = old.salt; }   // a new link keeps the PIN unless one is typed (or taken away)
      } else rec = SL.change(rec, opts, now);
      rec.mgmt = mgmt || (old && old.mgmt) || [u.email];
      const w = await writeJson(SL.linkPath(rec.token), rec);
      if (w.error) return J(500, { error: /bucket/i.test(w.error.message || '') ? 'The link could not be saved: the drawings store is not set up (supabase/telestration.sql).' : 'The link could not be saved: ' + w.error.message });
      if (!old || old.token !== rec.token) {
        const w2 = await writeJson(SL.playlistPath(row.id), { token: rec.token });
        if (w2.error) return J(500, { error: 'The link could not be saved: ' + w2.error.message });
        if (old) await removeJson([SL.linkPath(old.token)]);       // the old link stops for everybody
      }
      await logAction(row, u, 'link', { on: rec.on !== false, days: rec.days, pin: !!rec.pin, renewed: !!(old && old.token !== rec.token) });
      return J(200, { ok: true, link: SL.staffView(rec, now) });
    }

    return J(400, { error: 'action must be list, save, append, share, delete, comment, commentEdit, commentDelete, directory, mentionable, tagClip, players, still, seen, unread, prefs or log' });

  } catch (error) {
    console.error('playlists error:', error);
    const missing = /relation .*playlists.* does not exist/i.test(error.message || '');
    return J(missing ? 424 : 500, { error: missing ? 'Playlists table not created yet — run the setup SQL in Supabase.' : (error.message || 'Internal server error') });
  }
};

// for the tests
exports._internals = { matchItems, cleanItem, clipKeys, unreadMap, viewersOf, stillPathsOf, guestRow, guestGameMeta };
exports._resetForTests = () => { TELE_OK = false; };
