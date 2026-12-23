/**
 * Netlify Function: data — the READ GATEWAY (hard county/club separation).
 *
 * All game/event reads go through here with a Netlify Identity JWT; the
 * anon key's direct SELECT on games/events is revoked in Supabase
 * (LOCKDOWN.sql), so this function is the only door.
 *
 * Section access from app_metadata.roles — netlify/lib/access.js (allowedSections):
 *   admin                → county + club + u20 (+ section:'all')
 *   club                 → club        u20 → u20
 *   any other role       → county      (analyst is a capability, not a section)
 *   none / analyst only  → county      (no-roles users stay county viewers)
 *   combinations         → the union, e.g. CLUB + anything else → county + club (as before)
 *
 * A game's section = meta.section 'club' → club, 'u20' → u20, else county
 * (everything uploaded before sections existed is county by default). A U20
 * game is in NO county list, bundle or gamesMeta — it lives only in U20s.
 *
 *   POST /.netlify/functions/data
 *   { action:'listGames',  section? }          -> { games:[{id, meta}] }
 *   { action:'gameBundle', id }                -> { meta, events:[{id, data}] }
 *   { action:'getEvents',  gameId }            -> { events:[{id, data}] }
 *   { action:'gamesMeta' }                     -> { metas:[meta] }  (all allowed sections)
 *
 * MY CLUB GAMES (Dec 2026) — mine:'club' on listGames / gameBundle / getEvents. For a person an admin has linked to his
 * CLUB player (Admin › Team; team_members.club_link_*, supabase/team_members_club_link.sql): his club's games in the Club
 * section, each cut down to HIS OWN events (cohesion-own.js) — whatever sections his roles give him. It never widens a
 * role: nothing but those games, and of them nothing but the rows that name him (every other row is its time alone).
 *   { action:'listGames',  mine:'club' }       -> { games:[{id, meta}], mine:{team, player_key, player_name} }
 *   { action:'gameBundle', id, mine:'club' }   -> { meta, events, conv, avail, mine }
 *   no link (or the columns are not there yet) -> 403
 *
 *   { action:'xpModel' }                       -> { model: <xp_model.json> | null, version?, id?, published_at? }
 *        the CURRENT published xP model (table xp_models, see supabase/xp_models.sql).
 *        Any verified user. null (never an error) when the table or a current row doesn't
 *        exist yet, so cohesion-xp.js keeps its bundled v1.
 */
const { verifiedClaims, UNAUTH } = require('../lib/identity');
const { rolesOf, allowedSections, sectionOf, metaObj } = require('../lib/access');
const OWN = require('../../cohesion-own.js');


const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const EVENTS_PAGE = 1000;   // Supabase's (PostgREST's) default row cap per request

const upT = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toUpperCase();
// the caller's CLUB player link → {team, player_key, player_name} | null (no row, removed, not linked, or the columns /
// the table are not there yet — never an error: a missing link is simply "no club games")
async function clubLinkOf(claims) {
  const id = String((claims && claims.sub) || ''); if (!id) return null;
  try {
    const { data, error } = await supabase.from('team_members')
      .select('user_id, status, club_link_team, club_link_player_key, club_link_player_name').eq('user_id', id);
    if (error) { console.warn('data clubLink: ' + error.message); return null; }
    const r = (data || []).filter(x => x && x.status !== 'removed')[0];
    const team = upT(r && r.club_link_team), key = String((r && r.club_link_player_key) || '');
    return team && key ? { team, player_key: key, player_name: String(r.club_link_player_name || '') } : null;
  } catch (e) { console.warn('data clubLink: ' + (e && e.message)); return null; }
}
const playsIn = (meta, team) => { const m = metaObj(meta); return !!m && sectionOf(m) === 'club' && [m.homeTeam, m.awayTeam].some(t => upT(t) === team); };
async function eventsOfGame(id) {
  // Every event of the game, a page at a time: Supabase returns at most 1000 rows per request, so a game with more
  // events than that lost everything past the 1000th (a 1400-event Final stopped at about 57 minutes).
  // Ordered by id so the pages never overlap or skip a row.
  const ev = [];
  for (let from = 0; ; from += EVENTS_PAGE) {
    const { data: page, error: eErr } = await supabase.from('events')
      .select('id, data').eq('game_id', id).order('id', { ascending: true }).range(from, from + EVENTS_PAGE - 1);
    if (eErr) throw new Error(eErr.message);
    (page || []).forEach(r => ev.push(r));
    if (!page || page.length < EVENTS_PAGE) break;
  }
  return ev;
}

exports.handler = async (event, context) => {
  try {
    if (event.httpMethod !== 'POST') {
      return { statusCode: 405, body: JSON.stringify({ error: 'Method not allowed' }) };
    }
    let body;
    try { body = JSON.parse(event.body); }
    catch (e) { return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON body' }) }; }

    const token = (event.headers.authorization || '').replace('Bearer ', '');
    if (!token) return { statusCode: 401, body: JSON.stringify({ error: 'Authentication required' }) };
    let decoded;
    decoded = verifiedClaims(context);
    if (!decoded) return UNAUTH;

    const roles = rolesOf(decoded);
    const allowed = allowedSections(roles);
    const { action } = body;

    // ── MY CLUB GAMES: the linked club player's own events, whatever the caller's sections ──
    if (body.mine != null && body.mine !== '') {
      if (body.mine !== 'club') return { statusCode: 400, body: JSON.stringify({ error: "mine must be 'club'" }) };
      if (action !== 'listGames' && action !== 'gameBundle' && action !== 'getEvents') return { statusCode: 400, body: JSON.stringify({ error: 'mine works with listGames, gameBundle and getEvents only' }) };
      const link = await clubLinkOf(decoded);
      if (!link) return { statusCode: 403, body: JSON.stringify({ error: 'Forbidden: your sign-in is not linked to a club player — ask an admin (Admin › Team)' }) };
      if (action === 'listGames') {
        const { data, error } = await supabase.from('games').select('id, meta').order('created_at', { ascending: false });
        if (error) throw new Error(error.message);
        const games = (data || []).filter(g => playsIn(g.meta, link.team)).map(g => ({ id: g.id, meta: OWN.cohOwnMeta(metaObj(g.meta), link.team, link.player_key, []) }));
        return { statusCode: 200, body: JSON.stringify({ ok: true, games, sections: allowed, mine: link }) };
      }
      const id = body.id || body.gameId;
      if (!id) return { statusCode: 400, body: JSON.stringify({ error: 'id is required' }) };
      const { data: g, error: gErr } = await supabase.from('games').select('id, meta').eq('id', id).single();
      // a game that is not his club's reads exactly like one that does not exist
      if (gErr || !g || !playsIn(g.meta, link.team)) return { statusCode: 404, body: JSON.stringify({ error: 'Game not found' }) };
      const meta = metaObj(g.meta), rows = await eventsOfGame(id);
      const events = OWN.cohOwnEvents(meta, rows, link.team, link.player_key);
      if (action === 'getEvents') return { statusCode: 200, body: JSON.stringify({ ok: true, events, mine: link }) };
      return { statusCode: 200, body: JSON.stringify({ ok: true, meta: OWN.cohOwnMeta(meta, link.team, link.player_key, rows), events,
        conv: OWN.cohOwnConv(rows), avail: OWN.cohOwnAvail(meta, rows, link.team), mine: link }) };
    }

    if (action === 'listGames') {
      let want = body.section ? String(body.section).toLowerCase() : null;   // null → every allowed section
      if (want === 'all') {
        // every section the caller can see (an admin: all three). The upload pages ask for 'all'; an analyst uses them.
        want = null;
      } else if (want && !allowed.includes(want)) {
        return { statusCode: 403, body: JSON.stringify({ error: 'Forbidden: no access to that section' }) };
      }
      const { data, error } = await supabase.from('games')
        .select('id, meta').order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      const games = (data || []).filter(g =>
        want ? sectionOf(g.meta) === want : allowed.includes(sectionOf(g.meta)));
      return { statusCode: 200, body: JSON.stringify({ ok: true, games, sections: allowed }) };
    }

    if (action === 'gameBundle' || action === 'getEvents') {
      const id = body.id || body.gameId;
      if (!id) return { statusCode: 400, body: JSON.stringify({ error: 'id is required' }) };
      const { data: g, error: gErr } = await supabase.from('games')
        .select('id, meta').eq('id', id).single();
      if (gErr || !g) return { statusCode: 404, body: JSON.stringify({ error: 'Game not found' }) };
      if (!allowed.includes(sectionOf(g.meta))) {
        return { statusCode: 403, body: JSON.stringify({ error: 'Forbidden: no access to this game' }) };
      }
      const ev = await eventsOfGame(id);
      if (action === 'getEvents') {
        return { statusCode: 200, body: JSON.stringify({ ok: true, events: ev || [] }) };
      }
      return { statusCode: 200, body: JSON.stringify({ ok: true, meta: g.meta, events: ev || [] }) };
    }

    // YOUTUBE BACKUPS (netlify/lib/videobackup.js): every Bunny video → its YouTube backup, for the games in the caller's
    // sections (and his own club's games, if he is linked to a club player), plus the admins' switch. Any verified user.
    if (action === 'videoBackups') {
      const VB = require('../lib/videobackup');
      const { data, error } = await supabase.from('games').select('meta');
      if (error) throw new Error(error.message);
      let link = null; try { link = await clubLinkOf(decoded); } catch (_) {}
      const map = {};
      (data || []).forEach(r => { const m = metaObj(r.meta); if (!m) return;
        if (!(allowed.includes(sectionOf(m)) || (link && playsIn(m, link.team)))) return;
        const b = VB.cleanBackups(m.videoBackups); if (!b) return;
        VB.bunnyVideosOf(m).forEach(v => { if (b[v.id]) map[v.id] = b[v.id]; }); });
      const sw = await VB.readSwitch(supabase);
      return { statusCode: 200, body: JSON.stringify({ ok: true, on: sw.on, at: sw.at || null, by: sw.by || null, map }) };
    }

    if (action === 'gamesMeta') {
      const { data, error } = await supabase.from('games').select('meta');
      if (error) throw new Error(error.message);
      const metas = (data || []).map(r => r.meta).filter(m => allowed.includes(sectionOf(m)));
      return { statusCode: 200, body: JSON.stringify({ ok: true, metas }) };
    }

    if (action === 'xpModel') {
      const none = (why) => ({ statusCode: 200, body: JSON.stringify({ ok: true, model: null, reason: why }) });
      try {
        const { data, error } = await supabase.from('xp_models')
          .select('id, version, model, made_current_at')
          .not('made_current_at', 'is', null)
          .order('made_current_at', { ascending: false })
          .limit(1);
        if (error) { console.warn('xpModel: ' + error.message); return none('unavailable'); }
        const row = (data || [])[0];
        if (!row || !row.model || typeof row.model !== 'object') return none('none published');
        return { statusCode: 200, body: JSON.stringify({ ok: true, model: row.model, version: row.version, id: row.id, published_at: row.made_current_at }) };
      } catch (e) {
        console.warn('xpModel: ' + (e && e.message));
        return none('unavailable');
      }
    }

    return { statusCode: 400, body: JSON.stringify({ error: 'action must be listGames, gameBundle, getEvents, gamesMeta or xpModel' }) };

  } catch (error) {
    console.error('data error:', error);
    return { statusCode: 500, body: JSON.stringify({ error: error.message || 'Internal server error' }) };
  }
};
