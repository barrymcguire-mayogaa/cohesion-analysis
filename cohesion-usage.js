/* COHESION — usage log, the page side (Barry, 5 Dec 2026).
 *
 * Tells netlify/functions/usage.js which page this signed-in person has open and for how long, and which games and clips
 * they watch. Admins read it on Admin Hub › Team › Activity. COUNTY SECTION ONLY for now: nothing is sent while the
 * section in use is Club or U20s.
 *
 *   time     counted only while the tab is open AND in front (document visible), in 5-second steps; a gap of more than
 *            15 seconds between steps (laptop asleep) counts as nothing. Sent about once a minute as a running total
 *            for the visit, and once more when the tab is hidden or closed.
 *   a visit  one page + (on Analysis) one tab + (on the Dashboard) one game. Changing any of them starts a new visit.
 *   a clip   cohesionUsage.clip({gameId, label}) — one row each time a clip is opened (the same clip again within 20
 *            seconds is not counted twice).
 *
 * It must never get in the page's way: every error is swallowed, and after the first failed send (the desktop app, a
 * table that is not set up, signed out) it stops for the rest of the page's life.
 */
(function(){
  'use strict';
  if (window.cohesionUsage) return;
  var PAGES = { 'dashboard.html':'Dashboard', 'analysis.html':'Analysis', 'playlists.html':'Playlists', 'my.html':'My page', 'library.html':'Library', 'coach.html':'Coaches dashboard' };
  var file = String(location.pathname || '').split('/').pop().toLowerCase() || '';
  var PAGE = PAGES[file] || '';
  try { if (file === 'analysis.html' && /[?&]my=game(&|$)/.test(String(location.search || ''))) PAGE = 'My game'; } catch (_) {}   // the players' landing page (cohesion-mygame.js)
  var STEP = 5, SEND_EVERY = 60;
  var off = !PAGE, cur = null, ctx = { tab:'', game:'', label:'' }, lastTick = Date.now(), lastClip = { k:'', at:0 }, timer = null;

  function rid(){ var s = ''; try { var a = new Uint8Array(12); crypto.getRandomValues(a); for (var i = 0; i < a.length; i++) s += ('0' + a[i].toString(16)).slice(-2); } catch (_) { s = String(Math.random()).slice(2) + String(Date.now()); } return s.slice(0, 24); }
  function county(){ try { if (/[?&]mine=club(&|$)/.test(String(location.search || ''))) return false;   // MY CLUB GAMES is club viewing: not recorded (county only)
      return typeof window.cohesionSection === 'function' && window.cohesionSection() === 'county'; } catch (_) { return false; } }
  function signedIn(){ try { return !!sessionStorage.getItem('cohesion_auth'); } catch (_) { return false; } }
  function tabNow(){
    if (ctx.tab) return ctx.tab;
    if (PAGE !== 'Analysis') return '';
    var t = (document.body && document.body.dataset && document.body.dataset.tab) || '', a = null;
    try { a = document.querySelector('#tabs a[data-tab="' + t.replace(/[^a-z0-9-]/gi, '') + '"]'); } catch (_) {}
    return String((a && a.textContent) || t.replace(/-/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 80);
  }
  function post(payload, keepalive){
    if (off) return;
    try {
      if (keepalive && cur && cur.token) {          // the tab is going away: no time to ask Identity for a token
        fetch('/.netlify/functions/usage', { method:'POST', keepalive:true, headers:{ 'Content-Type':'application/json', 'Authorization':'Bearer ' + cur.token }, body:JSON.stringify(payload) }).catch(function(){});
        return;
      }
      if (typeof window.cohesionAuthFetch !== 'function') { off = true; return; }
      window.cohesionAuthFetch('usage', payload).then(function(j){ if (j && j.off) off = true; else grabToken(); }, function(){ off = true; });
    } catch (_) { off = true; }
  }
  function grabToken(){
    try { var ni = window.netlifyIdentity, u = ni && ((ni.gotrue && ni.gotrue.currentUser && ni.gotrue.currentUser()) || (ni.currentUser && ni.currentUser()));
      var t = u && u.token && u.token.access_token; if (t && cur) cur.token = t; } catch (_) {}
  }
  function send(v, keepalive){
    if (!v || v.secs < STEP || v.secs === v.sent) return;
    v.sent = v.secs;
    post({ action:'log', section:'county', kind:'page', visit:v.id, page:PAGE, tab:v.tab, game_id:v.game, label:v.label, seconds:v.secs }, keepalive);
  }
  function tick(){
    if (off) { if (timer) clearInterval(timer); return; }
    var now = Date.now(), gap = (now - lastTick) / 1000; lastTick = now;
    if (document.visibilityState !== 'visible' || !signedIn() || !county()) return;
    var tab = tabNow();
    if (!cur || cur.tab !== tab || cur.game !== ctx.game) {
      var tok = cur && cur.token; send(cur);
      cur = { id:rid(), tab:tab, game:ctx.game, label:ctx.label, secs:0, sent:0, token:tok || '' };
    }
    if (gap > 0 && gap <= 15) cur.secs += Math.round(gap);
    if (cur.secs - cur.sent >= SEND_EVERY) send(cur);
  }
  function leave(){ try { tick(); send(cur, true); } catch (_) {} }

  window.cohesionUsage = {
    page: PAGE,
    // the game on screen (Dashboard) or a named place inside the page (a playlist): starts a new visit
    set: function(o){ try { o = o || {}; if ('game' in o) ctx.game = String(o.game == null ? '' : o.game); if ('label' in o) ctx.label = String(o.label == null ? '' : o.label).slice(0, 200);
      if ('tab' in o) ctx.tab = String(o.tab == null ? '' : o.tab).slice(0, 80); } catch (_) {} },
    clip: function(o){
      try {
        if (off || !PAGE || !signedIn() || !county()) return;
        o = o || {}; var label = String(o.label == null ? '' : o.label).slice(0, 200), game = String(o.gameId == null ? '' : o.gameId);
        var k = game + '|' + label, now = Date.now(); if (k === lastClip.k && now - lastClip.at < 20000) return;
        lastClip = { k:k, at:now };
        post({ action:'log', section:'county', kind:'clip', visit:rid(), page:PAGE, tab:String(o.tab == null ? tabNow() : o.tab).slice(0, 80), game_id:game, label:label });
      } catch (_) {}
    },
    _state: function(){ return { off:off, cur:cur, ctx:ctx }; },
    _tick: tick, _leave: leave
  };
  if (!PAGE) return;
  timer = setInterval(tick, STEP * 1000);
  document.addEventListener('visibilitychange', function(){ if (document.visibilityState === 'hidden') leave(); else lastTick = Date.now(); });
  window.addEventListener('pagehide', leave);
})();
