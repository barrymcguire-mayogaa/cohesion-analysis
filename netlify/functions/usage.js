/**
 * Netlify Function: usage — the USAGE LOG (Barry, 5 Dec 2026).
 *
 * Which pages a signed-in person had open and for how long, and which games and clips they watched. COUNTY SECTION ONLY
 * for now: a call for another section, or from someone who cannot see the county section, is accepted and dropped.
 * The pages send it (cohesion-usage.js); admins read it on Admin Hub › Team › Activity. public.usage_log
 * (supabase/usage_log.sql), service-role only.
 *
 *   POST /.netlify/functions/usage
 *   ANY SIGNED-IN USER (about himself only — the user id and email come from the verified token, never the body):
 *   { action:'log', section, visit, kind:'page'|'clip', page, tab?, game_id?, label?, seconds? }
 *        -> { ok:true } | { ok:true, skipped:'…' } | { ok:true, off:true } (the table is not set up: the page stops sending)
 *      The same visit sent again only moves its seconds and last_at on (the page sends its running total).
 *   ADMIN ONLY:
 *   { action:'report', from:'YYYY-MM-DD', to:'YYYY-MM-DD' } -> { rows:[…], people:{ user_id:{name, player} }, capped,
 *                                                          last:{ user_id: ISO time } }   last = each person's latest activity in the
 *        WHOLE log, not just these dates (Admin Hub › Team's LAST ACTIVE column, Dec 2026: Netlify's last_sign_in_at never arrives)
 *
 * Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (the existing ones). No new variables.
 */
const { verifiedClaims, UNAUTH } = require('../lib/identity');
const { rolesOf, isAdmin, allowedSections } = require('../lib/access');
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const json = (statusCode, o) => ({ statusCode, body: JSON.stringify(o) });
const PAGES = ['Dashboard', 'Analysis', 'Playlists', 'My page', 'Library', 'Coaches dashboard'];
const MAX_SECONDS = 6 * 3600;                      // one visit never counts more than six hours
const PAGE_ROWS = 1000, MAX_ROWS = 20000;
const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const missing = e => !!e && (e.code === 'PGRST205' || e.code === '42P01' || /usage_log/.test(String(e.message || '')) && /not find|does not exist/.test(String(e.message || '')));
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
// the day in Ireland (a visit at 00:30 on a summer night belongs to that night's date there)
function irishDay(d) {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Dublin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
  catch (_) { return d.toISOString().slice(0, 10); }
}

exports.handler = async (event, context) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'POST only' });
  const claims = verifiedClaims(context); if (!claims) return UNAUTH;
  let body; try { body = JSON.parse(event.body || '{}'); } catch (_) { return json(400, { error: 'Bad JSON' }); }
  const roles = rolesOf(claims), userId = String(claims.sub || ''), email = String(claims.email || '').toLowerCase();
  const action = String(body.action || '');

  try {
    if (action === 'log') {
      if (!userId) return json(200, { ok: true, skipped: 'no user id' });
      if (String(body.section || '').toLowerCase() !== 'county' || !allowedSections(roles).includes('county')) return json(200, { ok: true, skipped: 'county only' });
      const kind = body.kind === 'clip' ? 'clip' : 'page', page = str(body.page, 40), vid = str(body.visit, 64);
      if (!PAGES.includes(page)) return json(400, { error: 'unknown page' });
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(vid)) return json(400, { error: 'bad visit id' });
      const visit_id = userId + ':' + vid, now = new Date();
      let seconds = kind === 'clip' ? 0 : Math.max(0, Math.min(MAX_SECONDS, Math.round(Number(body.seconds) || 0)));
      const found = await supabase.from('usage_log').select('id,user_id,seconds,started_at').eq('visit_id', visit_id).limit(1);
      if (found.error) return missing(found.error) ? json(200, { ok: true, off: true }) : json(500, { error: found.error.message });
      const old = (found.data || [])[0];
      if (old) {
        // never more than the clock allows since the visit began (+ a minute's slack), and never backwards
        const allowed = Math.round((now - new Date(old.started_at)) / 1000) + 60;
        seconds = Math.max(Number(old.seconds) || 0, Math.min(seconds, allowed));
        const up = await supabase.from('usage_log').update({ seconds, last_at: now.toISOString() }).eq('visit_id', visit_id);
        if (up.error) return json(500, { error: up.error.message });
        return json(200, { ok: true });
      }
      seconds = Math.min(seconds, 120);              // a first report can only be a minute or two old
      const ins = await supabase.from('usage_log').insert({ visit_id, user_id: userId, email, day: irishDay(now), kind, page,
        tab: str(body.tab, 80), game_id: str(body.game_id, 120), label: str(body.label, 200), seconds,
        started_at: new Date(now - seconds * 1000).toISOString(), last_at: now.toISOString() });
      if (ins.error) return missing(ins.error) ? json(200, { ok: true, off: true }) : json(500, { error: ins.error.message });
      return json(200, { ok: true });
    }

    if (action === 'report') {
      if (!isAdmin(roles)) return json(403, { error: 'Forbidden: admins only' });
      if (!isDay(body.from) || !isDay(body.to) || body.from > body.to) return json(400, { error: 'from and to are dates (YYYY-MM-DD), from first' });
      const rows = []; let capped = false;
      for (let p = 0; ; p++) {
        const r = await supabase.from('usage_log').select('user_id,email,day,kind,page,tab,game_id,label,seconds,started_at,last_at')
          .gte('day', body.from).lte('day', body.to).order('started_at', { ascending: true }).range(p * PAGE_ROWS, p * PAGE_ROWS + PAGE_ROWS - 1);
        if (r.error) return missing(r.error) ? json(503, { error: 'The activity table is not set up — run supabase/usage_log.sql' }) : json(500, { error: r.error.message });
        (r.data || []).forEach(x => rows.push(x));
        if ((r.data || []).length < PAGE_ROWS) break;
        if (rows.length >= MAX_ROWS) { capped = true; break; }
      }
      const people = {};
      const tm = await supabase.from('team_members').select('user_id,name,link_player_name');
      if (!tm.error) (tm.data || []).forEach(m => { people[String(m.user_id)] = { name: m.name || '', player: m.link_player_name || '' }; });
      // LAST ACTIVE: the newest last_at of each person over the whole log (newest rows first; the first one seen per person wins)
      const last = {};
      for (let p = 0; p * PAGE_ROWS < MAX_ROWS; p++) {
        const r = await supabase.from('usage_log').select('user_id,last_at').order('last_at', { ascending: false }).range(p * PAGE_ROWS, p * PAGE_ROWS + PAGE_ROWS - 1);
        if (r.error) break;                          // the report itself still goes out
        (r.data || []).forEach(x => { const k = String(x.user_id || ''); if (k && x.last_at && !last[k]) last[k] = x.last_at; });
        if ((r.data || []).length < PAGE_ROWS) break;
      }
      return json(200, { ok: true, rows, people, capped, last });
    }
    return json(400, { error: 'Unknown action' });
  } catch (e) {
    return json(500, { error: String((e && e.message) || e) });
  }
};
