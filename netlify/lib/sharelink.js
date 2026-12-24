/**
 * PLAYLIST SHARE LINK — one link per playlist that opens WITHOUT sign-in (Barry, 24 Dec 2026).
 *
 * His rulings:
 *   who makes one     admins and analysts only
 *   how long          the maker picks: 24 hours · 7 days (the default) · 30 days · no end date; switched off at any time
 *   what it shows     the clips, the drawings and the comments of MANAGEMENT (admins, analysts, coaches) — view only
 *   extras            a count of opens (how many, when last — never who: there is no sign-in) · an optional 4-digit PIN
 *   how many          ONE per playlist: "New link" kills the old one for everybody
 *   where it opens    the whole playlist; "&clip=n" starts it at that clip
 *
 * WHERE IT IS KEPT: two small JSON files in the PRIVATE stills bucket (netlify/lib/telestration.js STILL_BUCKET), so no
 * table and no SQL:   _links/t-<token>.json   the link's record (below)
 *                     _links/pl-<playlist id>.json   {token} — the playlist's current link
 * The record: { token, playlistId, on, by, byName, at, days, exp, salt, pin (hash), opens, last, fails, lockUntil,
 *               mgmt:[emails] }.   mgmt = the management of the playlist's section when the link was made or last looked
 * at by staff: a call with no sign-in gets no Identity token from Netlify, so roles cannot be read at viewing time.
 *
 * Pure helpers only (no storage, no network) — netlify/functions/playlists.js does the reading and writing.
 */
const crypto = require('crypto');

const TOKEN_RE = /^[A-Za-z0-9_-]{22,40}$/;
const PIN_RE = /^\d{4}$/;
const DAYS = [1, 7, 30, 0];            // 0 = no end date
const DEFAULT_DAYS = 7;
const MAX_FAILS = 5, LOCK_MS = 15 * 60 * 1000;   // five wrong PINs → 15 minutes shut
const DIR = '_links/';

const newToken = () => crypto.randomBytes(18).toString('base64url');
const tokenOk = t => typeof t === 'string' && TOKEN_RE.test(t);
const pinOk = p => typeof p === 'string' && PIN_RE.test(p);
const linkPath = token => DIR + 't-' + token + '.json';
const playlistPath = id => DIR + 'pl-' + String(id).replace(/[^A-Za-z0-9_-]/g, '') + '.json';
const normDays = d => { d = Number(d); return DAYS.includes(d) ? d : DEFAULT_DAYS; };
const expOf = (days, now) => days > 0 ? new Date((now || Date.now()) + days * 86400000).toISOString() : null;

const newSalt = () => crypto.randomBytes(12).toString('hex');
const hashPin = (pin, salt) => crypto.scryptSync(String(pin), String(salt), 32).toString('hex');
function pinMatches(rec, pin) {
  if (!rec || !rec.pin) return true;
  if (!pinOk(pin)) return false;
  const a = Buffer.from(hashPin(pin, rec.salt), 'hex'), b = Buffer.from(String(rec.pin), 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// 'ok' | 'off' | 'expired'
function statusOf(rec, now) {
  if (!rec || rec.on === false) return 'off';
  if (rec.exp && Date.parse(rec.exp) <= (now || Date.now())) return 'expired';
  return 'ok';
}
const lockedFor = (rec, now) => Math.max(0, (Date.parse((rec && rec.lockUntil) || 0) || 0) - (now || Date.now()));

// a fresh record
function make(playlistId, u, opts, now) {
  const days = normDays(opts && opts.days), at = new Date(now || Date.now()).toISOString();
  const rec = { token: newToken(), playlistId: String(playlistId), on: true, by: (u && u.email) || '', byName: (u && u.name) || 'Staff',
    at, days, exp: expOf(days, now), opens: 0, last: null, fails: 0, lockUntil: null, mgmt: [] };
  if (opts && pinOk(opts.pin)) { rec.salt = newSalt(); rec.pin = hashPin(opts.pin, rec.salt); }
  return rec;
}
// change an existing record: on / off, a new length (counted from now), a PIN ('' takes it away)
function change(rec, opts, now) {
  const out = Object.assign({}, rec);
  if (typeof opts.on === 'boolean') out.on = opts.on;
  if (opts.days !== undefined && opts.days !== null) { out.days = normDays(opts.days); out.exp = expOf(out.days, now); }
  if (opts.pin === '') { delete out.pin; delete out.salt; out.fails = 0; out.lockUntil = null; }
  else if (pinOk(opts.pin)) { out.salt = newSalt(); out.pin = hashPin(opts.pin, out.salt); out.fails = 0; out.lockUntil = null; }
  return out;
}
// what staff are told about the link (never the PIN, never the management list)
function staffView(rec, now) {
  if (!rec) return null;
  return { token: rec.token, status: statusOf(rec, now), on: rec.on !== false, days: rec.days, expires: rec.exp || null,
    hasPin: !!rec.pin, opens: Number(rec.opens) || 0, lastOpened: rec.last || null, by: rec.byName || 'Staff', at: rec.at || null };
}
// management = admins, analysts and coaches (netlify/lib/access.js capability roles)
const isManagement = roles => (roles || []).some(r => r === 'admin' || r === 'analyst' || r === 'coaches');

module.exports = { TOKEN_RE, PIN_RE, DAYS, DEFAULT_DAYS, MAX_FAILS, LOCK_MS, DIR, newToken, tokenOk, pinOk, linkPath, playlistPath,
  normDays, expOf, hashPin, pinMatches, statusOf, lockedFor, make, change, staffView, isManagement };
