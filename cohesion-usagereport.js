/* COHESION — usage report: turns the rows of public.usage_log into one summary per person (Admin Hub › Team › Usage).
 * Pure functions, shared by team-admin.html and the tests. */
(function(root){
  'use strict';
  var PAGES = ['Dashboard', 'Analysis', 'Playlists', 'My page', 'Library', 'Coaches dashboard'];
  // 45 → "45s" · 600 → "10m" · 3900 → "1h 05m"
  function dur(s){ s = Math.max(0, Math.round(Number(s) || 0)); if (!s) return '—'; if (s < 60) return s + 's';
    var m = Math.round(s / 60); if (m < 60) return m + 'm'; return Math.floor(m / 60) + 'h ' + ('0' + (m % 60)).slice(-2) + 'm'; }
  function summarise(rows){
    var by = new Map();
    (rows || []).forEach(function(r){
      var id = String(r.user_id || ''); if (!id) return;
      var u = by.get(id); if (!u) { u = { user_id:id, email:String(r.email || ''), days:new Set(), seconds:0, pages:{}, tabs:new Map(), games:new Map(), clips:[], first:null, last:null }; by.set(id, u); }
      if (r.day) u.days.add(String(r.day));
      var st = r.started_at || null, la = r.last_at || st;
      if (st && (!u.first || st < u.first)) u.first = st; if (la && (!u.last || la > u.last)) u.last = la;
      if (r.kind === 'clip') { u.clips.push({ at:st, page:r.page || '', tab:r.tab || '', game_id:r.game_id || '', label:r.label || '' }); return; }
      var s = Math.max(0, Number(r.seconds) || 0); u.seconds += s;
      u.pages[r.page] = (u.pages[r.page] || 0) + s;
      var tk = r.page + (r.tab ? ' › ' + r.tab : ''), t = u.tabs.get(tk) || { where:tk, seconds:0, visits:0 }; t.seconds += s; t.visits++; u.tabs.set(tk, t);
      if (r.game_id) { var g = u.games.get(r.game_id) || { game_id:r.game_id, label:r.label || r.game_id, seconds:0, visits:0, last:null };
        g.seconds += s; g.visits++; if (r.label) g.label = r.label; if (la && (!g.last || la > g.last)) g.last = la; u.games.set(r.game_id, g); }
    });
    return Array.from(by.values()).map(function(u){
      return { user_id:u.user_id, email:u.email, days:u.days.size, seconds:u.seconds, pages:u.pages, first:u.first, last:u.last,
        tabs:Array.from(u.tabs.values()).sort(function(a, b){ return b.seconds - a.seconds; }),
        games:Array.from(u.games.values()).sort(function(a, b){ return b.seconds - a.seconds; }),
        clips:u.clips.sort(function(a, b){ return String(a.at) < String(b.at) ? -1 : 1; }) };
    });
  }
  var api = { PAGES:PAGES, dur:dur, summarise:summarise };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.cohesionUsageReport = api;
})(typeof window !== 'undefined' ? window : this);
