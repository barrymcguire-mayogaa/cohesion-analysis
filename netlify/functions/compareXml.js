/**
 * Netlify Function: compareXml — the COMPARE-ONLY XML store (Compare › Benchmark; Barry, 12 Dec 2026).
 *
 * An XML with no game or video behind it, kept only for the Benchmark: never shown in the Library. Stored in the
 * `compare_xml` table (supabase/compare_xml.sql), which has RLS on with NO anon policies — all access is here.
 *
 *   POST /.netlify/functions/compareXml
 *   { action:'list', section }                 -> every match's details + benchmark figures (no events)
 *   { action:'save', section, match:{home_team, away_team, competition, round, game_date?, file_name, format, match_key, events, summary, engine} }
 *                                              -> insert, or REPLACE the row of the same match (section + match_key)
 *   { action:'events', id }                    -> one match's events (to re-count its figures)
 *   { action:'delete', id }                    -> remove it
 *
 * ROLES (netlify/lib/access.js): list / events — staff (admin, analyst, coaches: 'notes'); players never.
 * save / delete — admin and analyst ('upload'). A non-admin must ask for a section he can see.
 */
const { verifiedClaims, UNAUTH } = require('../lib/identity');
const { rolesOf, allowedSections, normSection, can, isAdmin } = require('../lib/access');
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const json = (statusCode, body) => ({ statusCode, body: JSON.stringify(body) });
const COLS = 'id, section, match_key, home_team, away_team, competition, round, game_date, file_name, format, summary, engine, uploaded_by, updated_at';
const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

exports.handler = async (event, context) => {
  try {
    if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });
    let body;
    try { body = JSON.parse(event.body); } catch (e) { return json(400, { error: 'Invalid JSON body' }); }

    const token = (event.headers.authorization || '').replace('Bearer ', '');
    if (!token) return json(401, { error: 'Authentication required' });
    const decoded = verifiedClaims(context);
    if (!decoded) return UNAUTH;
    const roles = rolesOf(decoded);
    if (!can(roles, 'notes')) return json(403, { error: 'Forbidden: the Benchmark is for staff' });
    const canWrite = can(roles, 'upload');
    const email = (decoded.email || '').toLowerCase();
    const { action } = body;
    const seeSection = sec => isAdmin(roles) || allowedSections(roles).includes(normSection(sec));

    if (action === 'list') {
      const section = normSection(body.section);
      if (!seeSection(section)) return json(403, { error: 'Forbidden: no access to that section' });
      const { data, error } = await supabase.from('compare_xml').select(COLS).eq('section', section).order('competition').order('round');
      if (error) throw new Error(error.message);
      return json(200, { ok: true, matches: data || [], canWrite });
    }

    if (action === 'events') {
      if (!body.id) return json(400, { error: 'id is required' });
      const { data, error } = await supabase.from('compare_xml').select('id, section, events').eq('id', body.id).single();
      if (error) throw new Error(error.message);
      if (!seeSection(data.section)) return json(403, { error: 'Forbidden: no access to that section' });
      return json(200, { ok: true, id: data.id, events: data.events });
    }

    if (action === 'save') {
      if (!canWrite) return json(403, { error: 'Forbidden: only an admin or analyst can add a Compare-only XML' });
      const section = normSection(body.section), m = body.match || {};
      if (!seeSection(section)) return json(403, { error: 'Forbidden: no access to that section' });
      if (!str(m.home_team, 80) || !str(m.away_team, 80)) return json(400, { error: 'Both team names are required' });
      if (!str(m.match_key, 300)) return json(400, { error: 'match_key is required' });
      if (!Array.isArray(m.events) || !m.events.length) return json(400, { error: 'The file has no events' });
      if (!m.summary || typeof m.summary !== 'object') return json(400, { error: 'summary is required' });
      const date = /^\d{4}-\d{2}-\d{2}$/.test(m.game_date || '') ? m.game_date : null;
      const row = { section, match_key: str(m.match_key, 300), home_team: str(m.home_team, 80), away_team: str(m.away_team, 80), competition: str(m.competition, 80), round: str(m.round, 60),
        game_date: date, file_name: str(m.file_name, 200), format: str(m.format, 20), events: m.events, summary: m.summary, engine: parseInt(m.engine, 10) || 1, uploaded_by: email, updated_at: new Date().toISOString() };
      const { data, error } = await supabase.from('compare_xml').upsert(row, { onConflict: 'section,match_key' }).select(COLS).single();
      if (error) throw new Error(error.message);
      return json(200, { ok: true, match: data });
    }

    if (action === 'delete') {
      if (!canWrite) return json(403, { error: 'Forbidden: only an admin or analyst can remove a Compare-only XML' });
      if (!body.id) return json(400, { error: 'id is required' });
      const { data: ex, error: exErr } = await supabase.from('compare_xml').select('section').eq('id', body.id).single();
      if (exErr) throw new Error(exErr.message);
      if (!seeSection(ex.section)) return json(403, { error: 'Forbidden: no access to that section' });
      const { error } = await supabase.from('compare_xml').delete().eq('id', body.id);
      if (error) throw new Error(error.message);
      return json(200, { ok: true });
    }

    return json(400, { error: 'action must be list, save, events or delete' });
  } catch (error) {
    console.error('compareXml error:', error);
    const missing = /relation .*compare_xml.* does not exist|could not find the table/i.test(error.message || '');
    return json(missing ? 424 : 500, { error: missing ? 'The Compare-only store has not been created yet — run supabase/compare_xml.sql in Supabase.' : (error.message || 'Internal server error') });
  }
};
