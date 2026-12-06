/* COHESION — a player's OWN events of a game (pure: no DOM; loaded by Node — netlify/functions/data.js — and by the tests)
 *
 * MY CLUB GAMES (Barry, Dec 2026): a county player linked to his club player (Admin › Team, admins only) may see his own
 * numbers and clips from his club's games — and nothing of anyone else's. He has no access to the Club section, so the
 * read gateway (data.js, mine:'club') sends him, for a game of his club:
 *
 *   cohOwnEvents(meta, rows, team, key)  → the rows that NAME him, read on the WHOLE game first:
 *       · any label value, the row's player, or a player row's code that is his name (key = cohPlayerKey);
 *       · a substitution that takes him off or brings him on (cohSubInOut — also the Tracker's "#18 ON for #13");
 *       · the kickout a BREAK row naming him belongs to (cohBreakTies), and a kickout he won by that rule — its winner is
 *         then written on the copy sent ('Kickout Won By'), because the tie cannot be re-read from part of a game;
 *       · a shot whose ASSIST ROW names him, and his own shot's assist — the assist is written on the copy of the shot
 *         ('Assist'), for the same reason; the separate assist rows are not sent.
 *     rows: [{id, data}] → [{id, data}] (copies; the stored rows are never changed).
 *     Every OTHER row is sent as its time alone (no code, no team, no label; a THROW-IN keeps its code): the match clock
 *     and the period lengths are read from every row's time, so his minutes and clock equal the whole game's.
 *   cohOwnMeta(meta, team, key, rows)    → the game's meta with only HIS name on his side's team sheet (and the player he
 *       replaced / who replaced him, named on his substitution row anyway): every other entry keeps its number and role
 *       under the name "Squad no. N"; the other side's sheet is empty; no goalkeeper list unless it is him.
 *   cohOwnConv(rows)                     → the whole game's pitch-coordinate convention (cohesionXpDetectConv's rule).
 *   cohOwnAvail(meta, rows, team)        → what the WHOLE game can supply for his team, so a figure he has none of reads
 *       0 when the game tags it by player and n/a when it does not: {ko, to, foul, card, tck, poss} (true / false).
 */
(function (root) {
  'use strict';
  var N = typeof module !== 'undefined' && module.exports;
  var L = N ? require('./cohesion-labels.js') : root;
  var keyOf = N ? require('./cohesion-photos.js').cohPlayerKey : root.cohPlayerKey;
  var up = function (s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toUpperCase(); };
  var dataOf = function (r) { return r && r.data && typeof r.data === 'object' ? r.data : null; };
  var clone = function (e) { var c = Object.assign({}, e); if (e.labels) c.labels = Object.assign({}, e.labels); if (e.labelsAll) c.labelsAll = Object.assign({}, e.labelsAll); return c; };

  // every name written on a row: label values (every value of every group), the row's player, a player row's code
  function namesOn(e) {
    var out = [];
    L.cohLabelPairs(e).forEach(function (p) { out.push(p[1]); });
    if (e.player) out.push(e.player);
    if (e.playerRow || (!e.team && !e.player)) out.push(e.code);
    return out;
  }
  function namesHim(e, key) { return namesOn(e).some(function (n) { return n && keyOf(n) === key; }); }

  function cohOwnEvents(meta, rows, team, key) {
    var T = up(team); rows = (rows || []).filter(dataOf);
    if (!T || !key) return [];
    var ev = rows.map(dataOf), keep = new Map();                       // event → its copy to send (or the event itself)
    var is = function (n) { return !!n && keyOf(n) === key; };
    var take = function (e) { if (!keep.has(e)) keep.set(e, e); return e; };
    var edit = function (e) { var c = keep.get(e); if (!c || c === e) { c = clone(e); keep.set(e, c); } return c; };
    ev.forEach(function (e) {
      if (L.cohIsAssistRow(e)) return;                                 // read below, through the shot it belongs to
      if (namesHim(e, key)) { take(e); return; }
      if (L.cohIsSubRow(e)) { var io = L.cohSubInOut(e, meta); if ((io.in && is(io.in.name)) || (io.out && is(io.out.name))) take(e); }
    });
    // kickouts: the winner by the whole game's rule (player labels / break rows)
    var KI = L.cohKoIndex(ev, meta), ties = L.cohBreakTies(ev);
    ev.forEach(function (e) {
      if (L.cohIsBreakRow(e) && keep.has(e)) { var k = ties.byRow.get(e); if (k) take(k); }
      var info = KI.get(e); if (!info) return;
      if (is(info.wonBy) || keep.has(e)) { take(e); if (info.wonBy && !L.cohLabelVal(e, 'Kickout Won By')) { edit(e).labels = Object.assign({}, e.labels || {}, { 'Kickout Won By': info.wonBy }); } }
    });
    // assists: the shot ↔ assist-row link of the whole game, written on the shot
    var AI = L.cohAssistIndex(ev, meta);
    ev.forEach(function (e) {
      if (!L.cohIsShotRow(e)) return;
      var a = L.cohShotAssist(e, AI); if (!a || a.source !== 'row' || !a.name) return;
      if (!is(a.name) && !keep.has(e)) return;
      var c = edit(e), lab = L.cohLabelVal(e, 'Assist'), lb = Object.assign({}, e.labels || {});
      lb.Assist = a.name; if (a.type && !L.cohLabelVal(e, 'Assist Type')) lb['Assist Type'] = a.type; else if (lab && !L.cohLabelVal(e, 'Assist Type')) lb['Assist Type'] = lab;
      c.labels = lb; if (c.labelsAll) { c.labelsAll = Object.assign({}, c.labelsAll); delete c.labelsAll.Assist; }
    });
    // every other row: its TIME only (no code, no team, no label), so the match clock, the period lengths and his minutes
    // read exactly as on the whole game; a THROW-IN keeps its code (the clock's own marker) and nothing else
    return rows.map(function (r) { return keep.has(r.data) ? { id: r.id, data: keep.get(r.data) } : { id: null, data: stub(r.data) }; });
  }
  function stub(e) {
    var o = { code: /THROW.?IN$/i.test(String(e.code || '')) ? 'THROW-IN' : '', team: '', labels: {}, cohStub: true };
    ['start', 'end', 'driveT', 'half', 'gameTime'].forEach(function (k) { if (e[k] != null) o[k] = e[k]; });
    return o;
  }
  // the game's pitch-coordinate convention, read on the WHOLE game — the rule of cohesion-xp.js cohesionXpDetectConv, kept
  // identical (the tests compare the two): it cannot be re-read from one player's shots
  function cohOwnConv(rows) {
    var n = 0, aT = 0, aR = 0, zoneOf = function (x, y) { return (y < 31 ? 0 : y < 70.2 ? 1 : 2) * 3 + (x < 33.3 ? 0 : x < 66.7 ? 1 : 2) + 1; };
    var lab = function (Lb, name) { var w = name.toLowerCase(); for (var k in Lb) if (k.trim().toLowerCase() === w) return String(Lb[k] == null ? '' : Lb[k]).trim(); return ''; };
    (rows || []).map(dataOf).forEach(function (e) {
      if (!e || (e.code != null && !/SHOT (OPEN|DEAD)/i.test(String(e.code)))) return;
      var Lb = e.labels || e, zm = /ZONE\s*(\d+)/i.exec(lab(Lb, 'Shot Zones')); if (!zm) return;
      var x = NaN, y = NaN, P = [['X-Shot', 'Y-Shot'], ['X-Shot_away', 'Y-Shot_away']];
      for (var i = 0; i < P.length; i++) { var a = parseFloat(lab(Lb, P[i][0])), b = parseFloat(lab(Lb, P[i][1])); if (isFinite(a) && isFinite(b)) { x = a; y = b; break; } }
      if (!isFinite(x) || !isFinite(y)) return;
      n++; if (zoneOf(x, y) === +zm[1]) aT++; if (zoneOf(100 - y, 100 - x) === +zm[1]) aR++;
    });
    return { conv: n >= 6 && aR > aT ? 'sportscode_rot' : 'tracker', n: n, agreeTracker: n ? aT / n : null, agreeRot: n ? aR / n : null };
  }

  function cohOwnMeta(meta, team, key, rows) {
    if (!meta || typeof meta !== 'object') return meta;
    var m = Object.assign({}, meta), T = up(team), ev = (rows || []).map(dataOf).filter(Boolean);
    ['uploadedBy', 'playerRoster', 'coachLines', 'coachTargets', 'merged', 'warn', 'skipped', 'restored', 'eventCount'].forEach(function (k) { delete m[k]; });   // staff / import notes, the uploader's email, every player's name
    var side = up(meta.homeTeam) === T ? 'home' : up(meta.awayTeam) === T ? 'away' : '';
    var also = new Set();                                              // the other player on his substitution rows
    ev.forEach(function (e) { if (!L.cohIsSubRow(e)) return; var io = L.cohSubInOut(e, meta), a = io.in && io.in.name, b = io.out && io.out.name;
      if ((a && keyOf(a) === key) || (b && keyOf(b) === key)) { if (a) also.add(keyOf(a)); if (b) also.add(keyOf(b)); } });
    if (meta.rosters && typeof meta.rosters === 'object') {
      m.rosters = {};
      Object.keys(meta.rosters).forEach(function (s) {
        var list = Array.isArray(meta.rosters[s]) ? meta.rosters[s] : [];
        // his own side: every entry stays (the sheet's shape — starters, numbers, positions — is what minutes are read from),
        // but only HIS name and his substitution partner's; every other name becomes "Squad no. N"
        m.rosters[s] = s === side ? list.map(function (r, i) { var k = keyOf(r && r.name); if (k && (k === key || also.has(k))) return r;
          return Object.assign({}, r, { name: 'Squad no. ' + (r && r.no != null && r.no !== '' ? r.no : 'x' + (i + 1)) }); }) : [];
      });
    }
    if (meta.keepers && typeof meta.keepers === 'object') {
      m.keepers = {};
      Object.keys(meta.keepers).forEach(function (s) {
        var list = Array.isArray(meta.keepers[s]) ? meta.keepers[s] : [];
        m.keepers[s] = s === side ? list.filter(function (r) { return keyOf(r && r.player) === key; }) : [];
      });
    }
    return m;
  }

  // what the whole game tags BY PLAYER for the team (the Player Dashboard's n/a rule, pdAvail)
  function cohOwnAvail(meta, rows, team) {
    var T = up(team), ev = (rows || []).map(dataOf).filter(Boolean), A = { ko: false, to: false, foul: false, card: false, tck: false, poss: false };
    var mine = function (e) { return L.cohEventPlayers(e, meta).some(function (p) { return up(p.team || e.team) === T && keyOf(p.name); }); };
    var KI = L.cohKoIndex(ev, meta), PI = null;
    ev.forEach(function (e) {
      var code = up(e.code);
      if (L.cohIsKoRow(e) && up(e.team) === T) { var i = KI.get(e); if (L.cohLabelVal(e, 'Kickout Won By') || (i && i.wonBy) || L.cohLabelVal(e, 'Kickout Target')) A.ko = true; }
      if (L.cohIsToRow(e) && L.cohEventPlayers(e, meta).some(function (p) { return up(p.team) === T && keyOf(p.name); })) A.to = true;
      if (L.cohIsFoulRow(e) && up(e.team) === T && mine(e)) A.foul = true;
      if (/(^|\s)CARDS?$/.test(code) && mine(e)) A.card = true;
      if (/(^|\s)TACKLES?$/.test(code) && mine(e)) A.tck = true;
      if (!A.poss && L.cohLabelValues(e, 'Game Involvement Outcomes').some(function (v) { return /^possession$/i.test(String(v).trim()); })) {
        var who = null; if (e.playerRow || (!e.team && !e.player)) who = L.cohPlayerRowOf(e, PI || (PI = L.cohPlayerIndex(ev, meta))); else if (e.player) who = { name: e.player, team: up(L.cohPlayerTeam(e, meta)) };
        if (who && up(who.team) === T && keyOf(who.name)) A.poss = true;
      }
    });
    return A;
  }

  var api = { cohOwnEvents: cohOwnEvents, cohOwnMeta: cohOwnMeta, cohOwnAvail: cohOwnAvail, cohOwnConv: cohOwnConv };
  if (N) module.exports = api; else Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis);
