/* COHESION — the BENCHMARK (Compare › Benchmark; Barry, 12 Dec 2026): where a team sits among the other teams of the ticked
 * competitions, on the figures of his "County Benchmark 2026" page — kickouts by length, shots and scores off our own and
 * the opposition's kickouts, scoring, and scores that began with a turnover — and where its players stand.
 *
 * One game → one ROW per team (KEYS below). A row is counted from the game's events as COHESION stores them, whatever the
 * file was (a Gaelic Insights XML, Barry's own Sportscode file, a Tracker game): kickouts and shots are the coaches'
 * dashboard's own lists (cohesion-coach.js compute), so a figure here is the same figure everywhere else in COHESION.
 *
 *   WHERE A SHOT CAME FROM   Gaelic Insights: the shot's own Source (Own Kickout / Opp Kickout / Turnover).
 *                            Own files: the SHOT SOURCE / SCORE SOURCE row (own kickout, opp kickout, forced / unforced turnover).
 *   WHICH KICKOUT            a kickout shot belongs to the LAST KICKOUT before it in the same half, when that kickout was the
 *                            right team's (ours for "own kickout", theirs for "opp kickout") — its length is the shot's length.
 *                            When the last kickout was the other team's, or it has no length, the shot is "unlinked": in the
 *                            totals, in no length. (The rule Barry's page used: it agrees on 252 of 262 team-games first time.)
 *   A KICKOUT WITH NO RESULT a Gaelic Insights kickout tagged with a length but no winner is TAKEN, and won by nobody.
 *   SCORES                   points value: goal 3, two-pointer 2, point 1.
 *
 *   cohBenchmark.KEYS                         the 44 figures of a row, in order
 *   cohBenchmark.gameRow(meta, events)        → {home, away, rows:{HOME:[44], AWAY:[44]}, players:[{team,name,shots,scores,p1,p2,g}], has:{ko,shots,src}}
 *   cohBenchmark.aggregate(games, teams)      → {TEAM:{n, s:[44], games:[…]}}     games = [{name, comp, row:gameRow()}]
 *   cohBenchmark.groups()                     → the five groups of ranked rows (as on Barry's page)
 *   cohBenchmark.ranks(row, A, pool, perGame) → [{t, v, r, tie}] best first
 */
(function(root){
  'use strict';
  var L3=['S','M','L'];
  var KEYS=['ko_taken','ko_won','oko_faced','oko_won','shots','pts','p1','p2','g','sh_to','pt_to','pt_to_conc','sh_to_conc','pts_against','unlinked','to_won'];
  L3.forEach(function(l){ ['ko_taken','ko_won','oko_faced','oko_won','sh_own','pt_own','sh_opp','pt_opp'].forEach(function(k){ KEYS.push(k+'_'+l); }); });
  KEYS.push('sh_own','pt_own','sh_opp','pt_opp');
  var K={}; KEYS.forEach(function(k, i){ K[k]=i; });
  var UP=function(s){ return String(s==null?'':s).toUpperCase().trim(); };
  var HALF=function(h){ return UP(h)||'1ST HALF'; };
  function lenOf(v){ v=UP(v); return /SHORT/.test(v)?'S':/MID|MED/.test(v)?'M':/LONG/.test(v)?'L':''; }
  function srcKind(v){ v=UP(v); return /OWN K/.test(v)?'own':/OPP(OSITION)? ?K|THEIR K/.test(v)?'opp':/TURNOVER/.test(v)?'to':''; }
  function nameKey(n){ return String(n||'').normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[’'`.]/g,'').replace(/\s+/g,' ').trim().toLowerCase(); }

  function gameRow(meta, events){
    var C=root.cohCoach||(typeof require!=='undefined'?require('./cohesion-coach.js'):null); if(!C) throw new Error('cohesion-coach.js is not loaded');
    var H=UP(meta.homeTeam), A=UP(meta.awayTeam), m=C.compute(events, meta, {our:meta.homeTeam}), rows={}; rows[H]=KEYS.map(function(){ return 0; }); rows[A]=KEYS.map(function(){ return 0; });
    var other=function(T){ return T===H?A:H; }, add=function(T, k, v){ if(rows[T]) rows[T][K[k]]+=(v==null?1:v); };
    var byId={}; events.forEach(function(e){ byId[String(e.id)]=e; });
    // kickouts
    var kos=m.koList.map(function(k){ var e=byId[String(k.id)]||{}; return {team:UP(k.team), t:+e.start||k.t||0, half:HALF(e.half||k.half), won:!!k.won, len:lenOf(k.len)}; });
    // a Gaelic Insights kickout the conversion left alone (no result tagged): taken, won by nobody
    var conv={}; events.forEach(function(e){ var L=e.labels||{}; if(L['GI Source ID']!=null&&/ KO$/.test(UP(e.code))) conv[String(L['GI Source ID'])]=1; });
    events.forEach(function(e){ if(!/ KICKOUT$/.test(UP(e.code))||conv[String(e.id)]||!rows[UP(e.team)]) return; var L=e.labels||{}; if(L.KickoutOutcome||L['Kickout Outcomes']) return;
      kos.push({team:UP(e.team), t:+e.start||0, half:HALF(e.half), won:null, len:lenOf(L.KickoutLength||L.KODistance||e.subtype)}); });
    kos.sort(function(a, b){ return a.t-b.t; });
    kos.forEach(function(k){ var T=k.team, O=other(T), w=k.won===true, l=k.won===false; if(!rows[T]) return;
      add(T, 'ko_taken'); if(w) add(T, 'ko_won'); add(O, 'oko_faced'); if(l) add(O, 'oko_won');
      if(k.len){ add(T, 'ko_taken_'+k.len); if(w) add(T, 'ko_won_'+k.len); add(O, 'oko_faced_'+k.len); if(l) add(O, 'oko_won_'+k.len); } });
    // shots and scores
    var players={}, P=function(T, n){ var k=T+'|'+nameKey(n); return players[k]||(players[k]={team:T, name:String(n).trim(), shots:0, scores:0, p1:0, p2:0, g:0, seen:true}); };
    m.shotList.forEach(function(x){ var T=UP(x.team); if(!rows[T]) return; add(T, 'shots'); add(T, 'pts', x.pts||0); add(other(T), 'pts_against', x.pts||0);
      if(x.pts===1) add(T, 'p1'); else if(x.pts===2) add(T, 'p2'); else if(x.pts===3) add(T, 'g');
      if(x.player){ var p=P(T, x.player); p.shots++; if(x.pts>0) p.scores++; if(x.pts===1) p.p1++; else if(x.pts===2) p.p2++; else if(x.pts===3) p.g++; } });
    // every other name tagged in the game is a player who played (games played): assists, kickouts, turnovers, any player label
    events.forEach(function(e){ var T=UP(e.team); if(!rows[T]) return; var L=e.labels||{}, names=[e.player, L.Assist];
      Object.keys(L).forEach(function(g){ if(/ Player Labels$/i.test(g)&&UP(g).indexOf(T+' ')===0) names.push(L[g]); });
      names.forEach(function(n){ if(n&&!/^\d+$/.test(String(n).trim())) P(T, n); }); });
    // where each shot came from: the shot's own source (Gaelic Insights), else the SHOT SOURCE / SCORE SOURCE rows
    var sourced=[];
    m.shotList.forEach(function(x){ var e=byId[String(x.id)]||{}, L=e.labels||{}, v=L['Shot Source Outcomes']||L['Score Source Outcomes']||L.Source; if(v) sourced.push({team:UP(x.team), t:+e.start||0, half:HALF(e.half), kind:srcKind(v), pts:x.pts||0}); });
    var fromShots=sourced.length>0;
    if(!fromShots) m.srcList.forEach(function(x){ var e=byId[String(x.id)]||{}; sourced.push({team:UP(x.team), t:+e.start||0, half:HALF(e.half), kind:srcKind(x.source), pts:x.pts||0}); });
    // the older Gaelic Insights layout ("GUI" files) puts the source on the team's POSSESSION row (PossFrom), not on the shot:
    // a shot takes the source of its team's last possession row that started at or before it
    if(!sourced.length){ var poss=events.filter(function(e){ return / POSS$/.test(UP(e.code))&&(e.labels||{}).PossFrom; }).sort(function(a, b){ return (+a.start||0)-(+b.start||0); });
      if(poss.length){ fromShots='poss'; m.shotList.forEach(function(x){ var e=byId[String(x.id)]||{}, T=UP(x.team), t=+e.start||0, h=HALF(e.half), p=null;
        for(var i=poss.length-1;i>=0;i--){ var q=poss[i]; if((+q.start||0)<=t&&HALF(q.half)===h&&UP(q.team)===T){ p=q; break; } }
        if(p) sourced.push({team:T, t:t, half:h, kind:srcKind(p.labels.PossFrom), pts:x.pts||0}); }); } }
    sourced.forEach(function(s){ var T=s.team, O=other(T); if(!rows[T]||!s.kind) return;
      if(s.kind==='to'){ add(T, 'sh_to'); add(T, 'pt_to', s.pts); add(O, 'sh_to_conc'); add(O, 'pt_to_conc', s.pts); return; }
      var taker=s.kind==='own'?T:O, ko=null;
      for(var i=kos.length-1;i>=0;i--){ var k=kos[i]; if(k.t>s.t||k.half!==s.half) continue; ko=(k.team===taker)?k:null; break; }
      var base=s.kind==='own'?'own':'opp'; add(T, 'sh_'+base); add(T, 'pt_'+base, s.pts);
      if(ko&&ko.len){ add(T, 'sh_'+base+'_'+ko.len); add(T, 'pt_'+base+'_'+ko.len, s.pts); } else add(T, 'unlinked'); });
    // turnovers won: Gaelic Insights tags them as "<Team> Turnover Won"; elsewhere a TOs row is the ball LOST by that team
    var giTo=events.filter(function(e){ return /TURNOVER WON$/.test(UP(e.code)); });   // (the reference page left the older layout's turnovers at 0; here they are counted)
    if(giTo.length) giTo.forEach(function(e){ add(UP(e.team), 'to_won'); }); else { add(H, 'to_won', m.full.them.turnovers||0); add(A, 'to_won', m.full.us.turnovers||0); }
    return {home:H, away:A, rows:rows, players:Object.keys(players).map(function(k){ return players[k]; }), has:{ko:kos.length>0, shots:m.shotList.length>0, src:sourced.length>0, srcFrom:fromShots==='poss'?'possession rows':fromShots?'shots':'source rows'}};
  }

  function aggregate(games, teams){ var A={}; (teams||[]).forEach(function(t){ A[UP(t)]={n:0, s:KEYS.map(function(){ return 0; }), games:[]}; });
    (games||[]).forEach(function(g){ var r=g.row; [r.home, r.away].forEach(function(T){ var a=A[T]; if(!a){ if(teams) return; a=A[T]={n:0, s:KEYS.map(function(){ return 0; }), games:[]}; }
      var O=T===r.home?r.away:r.home; a.n++; r.rows[T].forEach(function(v, i){ a.s[i]+=v; }); a.games.push({name:g.name, comp:g.comp, date:g.date||'', me:r.rows[T], op:r.rows[O], opp:O, id:g.id}); }); });
    return A; }
  // the players of a set of games, one line per team + name (names joined without accents / apostrophes; opts.alias(team, name) → the name to file it under)
  // (opts.key(name) → the key two spellings of one player share; the spelling used most is the one shown)
  function playerAgg(games, opts){ var M={}, key=(opts&&opts.key)||nameKey; (games||[]).forEach(function(g){ g.row.players.forEach(function(p){ var nm=opts&&opts.alias?opts.alias(p.team, p.name)||p.name:p.name, k=p.team+'|'+(key(nm)||nameKey(nm));
      var q=M[k]||(M[k]={team:p.team, name:nm, names:{}, gp:0, shots:0, scores:0, p1:0, p2:0, g:0}); q.names[nm]=(q.names[nm]||0)+1; q.gp++; q.shots+=p.shots; q.scores+=p.scores; q.p1+=p.p1; q.p2+=p.p2; q.g+=p.g; }); });
    return Object.keys(M).map(function(k){ var p=M[k]; p.pts=p.p1+2*p.p2+3*p.g; p.name=Object.keys(p.names).sort(function(x, y){ return p.names[y]-p.names[x]||y.length-x.length||(x<y?-1:1); })[0]; delete p.names; return p; }); }

  var LEN={S:'Short', M:'Medium', L:'Long'};
  function groups(){ var g_=function(a, k){ return a.s[K[k]]; }, pct=function(a, b){ return b?a/b:null; };
    var cnt=function(id, label, key, desc, x){ var r={id:id, label:label, desc:desc||'', kind:'cnt', key:key, f:function(a){ return g_(a, key); }}; if(x) Object.keys(x).forEach(function(k){ r[k]=x[k]; }); return r; };
    var pc=function(n, d, word){ return function(a){ var p=pct(g_(a, n), g_(a, d)); return p==null?'—':Math.round(p*100)+'% '+word; }; };
    return [
      {title:'Kickouts', note:'Own kickouts and opposition kickouts won, by length', rows:[
        {id:'ret', label:'Kickout retention', desc:'Own kickouts won ÷ own kickouts taken', kind:'pct', f:function(a){ return pct(g_(a,'ko_won'), g_(a,'ko_taken')); }, sub:function(a){ return g_(a,'ko_won')+' of '+g_(a,'ko_taken'); }}]
        .concat(L3.map(function(l){ return cnt('kw'+l, 'Own kickouts won', 'ko_won_'+l, '', {len:l, sub:pc('ko_won_'+l, 'ko_taken_'+l, 'kept')}); }))
        .concat(L3.map(function(l){ return cnt('ow'+l, 'Opposition kickouts won', 'oko_won_'+l, '', {len:l, sub:pc('oko_won_'+l, 'oko_faced_'+l, 'won')}); }))},
      {title:'Off our kickout', note:'Shots and scores from possessions won on our own kickout', rows:
        L3.map(function(l){ return cnt('so'+l, 'Shots off our kickout', 'sh_own_'+l, '', {len:l}); }).concat(L3.map(function(l){ return cnt('po'+l, 'Scores off our kickout', 'pt_own_'+l, '', {len:l, unit:'pts'}); }))},
      {title:'Off opposition kickout', note:'Shots and scores from possessions won on their kickout', rows:
        L3.map(function(l){ return cnt('sp'+l, 'Shots off opp. kickout', 'sh_opp_'+l, '', {len:l}); }).concat(L3.map(function(l){ return cnt('pp'+l, 'Scores off opp. kickout', 'pt_opp_'+l, '', {len:l, unit:'pts'}); }))},
      {title:'Scoring', note:'All shots and scores', rows:[
        cnt('pts', 'Total scoring', 'pts', 'Points value of all scores', {unit:'pts', sub:function(a){ return g_(a,'g')+'-'+(g_(a,'p1')+2*g_(a,'p2'))+' in all'; }}),
        cnt('shots', 'Total shots', 'shots', 'Every shot, incl. frees, 45s and penalties', {sub:function(a){ var p=pct(g_(a,'p1')+g_(a,'p2')+g_(a,'g'), g_(a,'shots')); return p==null?'':Math.round(p*100)+'% scored'; }}),
        cnt('p1', '1-point scores', 'p1', 'Number of 1-point scores'), cnt('p2', '2-point scores', 'p2', 'Number of 2-point scores'), cnt('g', 'Goals', 'g', 'Number of goals')]},
      {title:'Turnovers', note:'Scores that started from a turnover', rows:[
        cnt('tw', 'Scores from turning them over', 'pt_to', 'Our scores from possessions we won by turnover', {unit:'pts', sub:function(a){ return g_(a,'sh_to')+' shots'; }}),
        cnt('tc', 'Scores conceded from our turnovers', 'pt_to_conc', 'Their scores after turning us over · lower is better', {unit:'pts', low:true, sub:function(a){ return g_(a,'sh_to_conc')+' shots'; }})]}
    ]; }
  function val(row, a, perGame){ if(!a) return null; var v=row.f(a); if(v==null) return null; if(row.kind==='pct') return v; return perGame?(a.n?v/a.n:null):v; }
  function fmt(row, v, perGame){ if(v==null) return '—'; if(row.kind==='pct') return (v*100).toFixed(1)+'%'; return perGame?v.toFixed(1):String(Math.round(v)); }
  function ranks(row, A, pool, perGame){ var list=(pool||Object.keys(A)).map(function(t){ return {t:t, v:val(row, A[t], perGame)}; }).filter(function(x){ return x.v!=null; });
    list.sort(function(x, y){ return (row.low?x.v-y.v:y.v-x.v)||(x.t<y.t?-1:1); });
    var r=0, prev=null; list.forEach(function(x, i){ if(prev===null||Math.abs(x.v-prev)>1e-9){ r=i+1; prev=x.v; } x.r=r; });
    list.forEach(function(x){ x.tie=list.filter(function(y){ return y.r===x.r; }).length>1; }); return list; }
  function ord(n){ var s=['th','st','nd','rd'], v=n%100; return n+(s[(v-20)%10]||s[v]||s[0]); }
  function band(r, n){ var t=Math.ceil(n/3); return r<=t?'good':r>n-t?'weak':'mid'; }

  var api={KEYS:KEYS, K:K, LEN:LEN, gameRow:gameRow, aggregate:aggregate, playerAgg:playerAgg, groups:groups, val:val, fmt:fmt, ranks:ranks, ord:ord, band:band, nameKey:nameKey, lenOf:lenOf, srcKind:srcKind};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  root.cohBenchmark=api;
})(typeof window!=='undefined'?window:globalThis);
