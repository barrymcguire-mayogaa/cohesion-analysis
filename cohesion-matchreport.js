/* COHESION — THE MATCH REPORT (Barry, 12 Dec 2026): a game's report as landscape pages, to download as one PDF.
 *
 *   page 1  the COVER: both crests as they are, the fixture, competition, venue and date (each can be typed over), and an
 *           optional picture
 *   page 2  the coaches' dashboard SPLITS table in its light look (drawn by coach.html — not by this file)
 *   page 3  POSSESSION: kickouts, turnovers, tackles and defence, where scores came from
 *   page 4  ATTACK & SHOOTING: entries → shots → scores, the shot maps, shot types, expected points
 * Pages 3 and 4 replace the two Sportscode dashboards, which repeated each other (entries, shots, scores and the score
 * source were on both): here every figure appears ONCE.
 *
 * The numbers are the coaches' dashboard's own (cohesion-coach.js compute — checked cell by cell against Barry's
 * Sportscode sheet for Mayo v Louth), the maps are the app's own pitches (cohesion-coachmaps.js), expected points are
 * cohesion-xp.js. A panel the game cannot fill is left out; nothing is shown as 0 that was never tagged.
 *
 * The two teams keep ONE side on every page (home left, away right) and are always named: the team colours alone are not
 * relied on (green v red, as Mayo v Louth, cannot be told apart by many readers).
 *
 *   cohMatchReport.model(events, meta, o)      → the figures      o.halfLen 35|30, o.xpModel
 *   cohMatchReport.pages(model, cover)         → [{key, title, html}]   cover = {home, away, competition, venue, date, image, homeCrest, awayCrest}
 *   cohMatchReport.css()                       → the pages' stylesheet (scoped under .mrp)
 *   cohMatchReport.W, H                        → a page, in CSS pixels (1754 × 1240: A4 landscape)
 */
(function(root){
  'use strict';
  var W=1754, H=1240;
  var esc=function(s){ return String(s==null?'':s).replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); };
  var UP=function(s){ return String(s==null?'':s).toUpperCase().trim(); };
  var pct=function(a, b){ return b?Math.round(100*a/b):null; }, pc=function(a, b){ var p=pct(a, b); return p==null?'–':p+'%'; };
  var r1=function(v){ return Math.round(v*10)/10; }, r2=function(v){ return (Math.round(v*100)/100).toFixed(2); };
  var mmss=function(s){ s=Math.round(s||0); return Math.floor(s/60)+':'+String(s%60).padStart(2,'0'); };
  function ink(hex){ var h=String(hex||'').replace('#',''); if(h.length!==6) return '#fff'; var r=parseInt(h.slice(0,2),16), g=parseInt(h.slice(2,4),16), b=parseInt(h.slice(4,6),16); return (0.299*r+0.587*g+0.114*b)>165?'#111':'#fff'; }
  function nice(n){ return String(n||'').toLowerCase().replace(/(^|[\s\-'’])([a-zà-ÿ])/g, function(_, a, b){ return a+b.toUpperCase(); }); }
  function labAll(e, name){ var w=name.toLowerCase(), A=e.labelsAll||{}, L=e.labels||{}, k;
    for(k in A) if(k.trim().toLowerCase()===w&&A[k]&&A[k].length) return [].concat(A[k]);
    for(k in L) if(k.trim().toLowerCase()===w&&L[k]!=null&&L[k]!=='') return [L[k]]; return []; }

  // ── the figures ────────────────────────────────────────────────────────────────────────────────────────────────
  function metaFor(meta, focus){ if(focus!=='away') return meta; var o={}; for(var k in meta) o[k]=meta[k];
    o.homeTeam=meta.awayTeam; o.awayTeam=meta.homeTeam; o.homeColor=meta.awayColor; o.awayColor=meta.homeColor; o.homeColor2=meta.awayColor2; o.awayColor2=meta.homeColor2; return o; }
  function model(events, meta, o){
    o=o||{}; var C=root.cohCoach||(typeof require!=='undefined'?require('./cohesion-coach.js'):null); if(!C) throw new Error('cohesion-coach.js is not loaded');
    // the team of focus goes FIRST everywhere (cover, headings, left-hand panels): with o.focus 'away' the two sides change places,
    // names, colours and figures together, so a score can never sit under the other team's crest
    var TRUE_HOME=UP(meta.homeTeam); meta=metaFor(meta, o.focus);
    var m=C.compute(events, meta, {our:meta.homeTeam, halfLen:o.halfLen||(String(meta.section||'')==='club'?30:35)});
    var ft=m.full, HT=UP(meta.homeTeam), AT=UP(meta.awayTeam);
    var side=function(ours){ var s=ours?ft.us:ft.them, T=ours?HT:AT;
      var kos=m.koList.filter(function(k){ return k.ours===ours; }), tos=m.toList.filter(function(t){ return t.ours===ours; }), shots=m.shotList.filter(function(x){ return x.ours===ours; }), srcs=m.srcList.filter(function(x){ return x.ours===ours; });
      var koType={}; ['clean','break','sideline','free'].forEach(function(t){ koType[t]=[kos.filter(function(k){ return k.type===t&&k.won; }).length, kos.filter(function(k){ return k.type===t&&!k.won; }).length]; });
      var toBy={}; tos.forEach(function(t){ var k=UP(t.outcome)||'OTHER'; toBy[k]=(toBy[k]||0)+1; });
      var hasCost=tos.some(function(t){ return !!t.cost; }), cost=tos.reduce(function(a, t){ if(t.cost){ a.shots+=t.cost.shots; a.scores+=t.cost.scores; a.pts+=t.cost.pts; } return a; }, {shots:0, scores:0, pts:0});
      var koFollow=kos.filter(function(k){ return k.won; }).reduce(function(a, k){ if(k.follow){ a.shots+=k.follow.shots; a.scores+=k.follow.scores; a.pts+=k.follow.pts; } return a; }, {shots:0, scores:0, pts:0}), hasFollow=kos.some(function(k){ return !!k.follow; });
      var mine=events.filter(function(e){ return UP(e.team)===T&&!e.playerRow; }), base=function(e){ var c=UP(e.code); return c.indexOf(T+' ')===0?c.slice(T.length+1):c; };
      var tk=mine.filter(function(e){ return base(e)==='TACKLE'; }), tkBy={contact:0, cod:0, missed:0, foul:0, none:0};
      // a tackle is read by its TACKLE OUTCOMES only (a player tag on the row is not the tackle's outcome) — the rule cohesion-coach.js counts by
      tk.forEach(function(e){ var o=labAll(e, 'Tackle Outcomes'); if(!o.length) o=[e.outcome||'']; var v=UP(o.join(' | '));
        if(/MISSED/.test(v)) tkBy.missed++; else if(/FREE CONCEDED|FOUL CONCEDED/.test(v)) tkBy.foul++; else if(/CHANGE OF DIRECTION/.test(v)) tkBy.cod++; else if(/CONTACT/.test(v)) tkBy.contact++; else tkBy.none++; });
      var fouls=mine.filter(function(e){ return base(e)==='FOUL'; }), foulBy={def:0, mid:0, att:0, none:0};
      fouls.forEach(function(e){ var v=UP(labAll(e, 'Foul Areas')[0]); foulBy[/DEF/.test(v)?'def':/MID/.test(v)?'mid':/ATT/.test(v)?'att':'none']++; });
      var entries65=mine.filter(function(e){ return base(e)==='65M ENTRY'; }).length;
      var assists={}; mine.filter(function(e){ return base(e)==='SCORE ASSIST'; }).forEach(function(e){ var v=UP(labAll(e, 'Score Assist Outcomes')[0]||labAll(e, 'Score Asisst Outcomes')[0]||e.outcome||''); if(v) assists[v]=(assists[v]||0)+1; });
      // shot types: [scored, attempted] by attempt × play
      var types={}; ['1 POINT ATTEMPT','2 POINT ATTEMPT','GOAL ATTEMPT'].forEach(function(a){ types[a]={open:[0,0], dead:[0,0], pts:0, xp:0, n:0, xpN:0}; });
      var untyped=0; shots.forEach(function(x){ var a=UP(x.attempt), t=types[a]; if(!t){ untyped++; return; } var c=x.deadball?t.dead:t.open; c[1]++; if(x.scored) c[0]++; t.pts+=x.pts; t.n++; });
      return {team:T, name:nice(T), s:s, kos:kos, tos:tos, shots:shots, srcs:srcs, koType:koType, toBy:toBy, cost:cost, hasCost:hasCost, koFollow:koFollow, hasFollow:hasFollow, tackles:tk.length, tkBy:tkBy, hasTk:m.has.tackles&&tk.length>0,
        fouls:fouls.length, foulBy:foulBy, entries65:entries65, has65:entries65>0, assists:assists, types:types, untyped:untyped, xp:null, xpN:0}; };
    var home=side(true), away=side(false);
    // expected points, shot by shot (cohesion-xp.js)
    var xpF=root.xpForShot||(typeof require!=='undefined'?(function(){ try{ return require('./cohesion-xp.js').xpForShot; }catch(_){ return null; } })():null), M=o.xpModel||root.XP_MODEL||(xpF&&xpF.model)||null;
    if(xpF&&M){ var conv='tracker'; try{ if(root.cohesionXpDetectConv) conv=root.cohesionXpDetectConv(events); }catch(_){}
      var level=/^(club|county)$/.test(String(meta.section||'').toLowerCase())?String(meta.section).toLowerCase():null, byId={};
      events.forEach(function(e){ if(!/SHOT (OPEN|DEAD)/i.test(e.code||'')) return; var r=null; try{ r=xpF(e.labels||{}, UP(e.team)===TRUE_HOME?'home':'away', level, {conv:conv, deadball:/DEAD ?BALL/i.test(e.code||''), model:M}); }catch(_){ r=null; } if(r&&isFinite(r.xp)) byId[String(e.id)]=r.xp; });
      [home, away].forEach(function(S){ var t=0, n=0, pts=0; S.shots.forEach(function(x){ var v=byId[String(x.id)]; if(v==null) return; x.xp=v; t+=v; n++; pts+=x.pts; var ty=S.types[UP(x.attempt)]; if(ty){ ty.xp+=v; ty.xpN++; } });
        if(n){ S.xp=t; S.xpN=n; S.xpPts=pts; } }); }
    return {meta:meta, m:m, ft:ft, home:home, away:away, has:m.has};
  }

  // ── pieces ─────────────────────────────────────────────────────────────────────────────────────────────────────
  // a head-to-head row: home value · bar | label | bar · away value. The bars share one scale; the figures stay in text ink.
  function duel(label, a, b, o){ o=o||{}; var na=+a||0, nb=+b||0, mx=o.max||Math.max(na, nb, 1e-9), fa=o.fmt?o.fmt(a):a, fb=o.fmt?o.fmt(b):b;
    if(a==null&&b==null) return '';
    return '<div class="mr-duel'+(o.sub?' sub':'')+'"><b class="v l">'+esc(a==null?'–':fa)+'</b><span class="bar l"><i class="h" style="width:'+(o.nobar?0:Math.round(100*na/mx))+'%"></i></span>'
      +'<span class="lb">'+esc(label)+(o.note?'<small>'+esc(o.note)+'</small>':'')+'</span><span class="bar r"><i class="a" style="width:'+(o.nobar?0:Math.round(100*nb/mx))+'%"></i></span><b class="v r">'+esc(b==null?'–':fb)+'</b></div>'; }
  function panel(title, body, o){ o=o||{}; return '<section class="mr-panel'+(o.cls?' '+o.cls:'')+'"><h3 class="'+(o.team||'')+'">'+title+'</h3><div class="mr-body">'+body+'</div></section>'; }
  function tile(v, l, o){ o=o||{}; return '<div class="mr-tile'+(o.cls?' '+o.cls:'')+'"><b>'+esc(v)+'</b><span>'+esc(l)+'</span></div>'; }
  function crest(src, name){ return src?'<img class="mr-crest" src="'+esc(src)+'" alt="'+esc(name)+' crest">':'<span class="mr-crest none">'+esc(String(name||'?').slice(0,3).toUpperCase())+'</span>'; }
  function scoreTxt(s){ return s.goals+'-'+s.points; }
  function head(R, cover, title){ var h=R.home, a=R.away;
    return '<header class="mr-head"><div class="mr-ht">'+esc(title)+'<small>'+esc([cover.competition, cover.venue, cover.dateText].filter(Boolean).join(' · '))+'</small></div>'
      +'<div class="mr-hs">'+crest(cover.homeCrest, cover.home)+'<span class="chip h">'+esc(cover.home)+'</span><span class="sc">'+scoreTxt(h.s)+' <small>('+h.s.total+')</small></span><span class="v">v</span>'
      +'<span class="sc">'+scoreTxt(a.s)+' <small>('+a.s.total+')</small></span><span class="chip a">'+esc(cover.away)+'</span>'+crest(cover.awayCrest, cover.away)+'</div></header>'; }
  function foot(cover, n, of){ return '<footer class="mr-foot"><span>'+esc(cover.footer||'COHESION match report')+'</span><span>'+esc(cover.home+' v '+cover.away)+' · page '+n+' of '+of+'</span></footer>'; }

  // kickouts: the app's kickout chart + lengths + how they were won and lost
  // 2027 trial: the 40 m arc runs to the end line — every pitch in the report follows the GAME's date (set by pages())
  var EXT=false;
  function koPanel(S, cls){ var M=root.cohCoachMaps, s=S.s.ko, tot=s.total; if(!tot[1]) return '';
    var row=function(l, v){ return v[1]?'<tr><td class="l">'+l+'</td><td>'+v[0]+' / '+v[1]+'</td><td class="p"><span class="mr-meter"><i style="width:'+pct(v[0], v[1])+'%"></i></span>'+pc(v[0], v[1])+'</td></tr>':'<tr class="none"><td class="l">'+l+'</td><td>none</td><td></td></tr>'; };
    var ty=function(l, k){ var v=S.koType[k]; return (v[0]+v[1])?'<div class="mr-wl"><b class="w">'+v[0]+'</b><span>'+l+'</span><b class="x">'+v[1]+'</b></div>':''; };
    var located=S.kos.filter(function(k){ return k.x!=null; }).length;
    return panel(esc(S.name)+' kickouts <em>'+tot[0]+' kept of '+tot[1]+' · '+pc(tot[0], tot[1])+'</em>',
      '<div class="mr-kowrap'+(M&&located?'':' nomap')+'">'+(M&&located?'<div class="mr-map ko">'+M.koSvg(S.kos, {ext:EXT}).replace(/ id="[^"]*"/g,'')+'<div class="mr-key"><i class="dot" style="background:'+M.KO_WON+'"></i>kept<i class="dot" style="background:'+M.KO_LOST+'"></i>lost · kicking goal at the top</div></div>':'')
      +'<div class="mr-koside"><table class="mr-tbl"><tr><th></th><th>kept / taken</th><th></th></tr>'+row('Short', s.short)+row('Medium', s.medium)+row('Long', s.long)+'</table>'
      +'<div class="mr-wlh"><span>kept</span><span>lost</span></div>'+ty('Clean', 'clean')+ty('Break', 'break')+ty('Sideline', 'sideline')+ty('Free', 'free')
      +'</div></div>'+(S.koFollow.shots?'<p class="mr-note">From the kickouts they kept: <b>'+S.koFollow.shots+'</b> shot'+(S.koFollow.shots===1?'':'s')+', <b>'+S.koFollow.scores+'</b> score'+(S.koFollow.scores===1?'':'s')+', <b>'+S.koFollow.pts+'</b> pts</p>':''), {team:cls}); }
  // turnovers: where the ball was lost (thirds, on the full pitch — this team attacking left → right) and how
  var TO_NAME={'FORCED TURNOVER':'Forced','UNFORCED TURNOVER':'Unforced','KICKOUT LOST':'Kickout lost','SHOT ATTEMPT':'Shot attempt','FREE AGAINST':'Free against','HANDLING':'Handling'};
  function toPanel(S, cls){ var FP=root.cohFullPitch, by=S.s.toBy, n=S.s.turnovers; if(!n) return '';
    var spots=S.tos.filter(function(t){ return t.x!=null; }), dots='';
    if(FP) spots.forEach(function(t){ var p=FP.toScreen(t.x, t.y, false); dots+='<circle cx="'+(p.sx*FP.LEN/100).toFixed(1)+'" cy="'+(p.sy*FP.WID/100).toFixed(1)+'" r="1.7" fill="#fff" stroke="#111" stroke-width=".5"/>'; });
    var pitch=FP?'<div class="mr-map full"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+FP.LEN+' '+FP.WID+'">'+FP.art({thirds:true, ext:EXT})+dots
      +'<text x="'+(FP.LEN/2)+'" y="7" text-anchor="middle" font-size="5.6" font-weight="800" fill="#fff" stroke="rgba(0,0,0,.55)" stroke-width=".5" paint-order="stroke" font-family="Barlow Condensed,sans-serif" letter-spacing=".5">'+esc(S.team)+' ATTACK ▶</text></svg></div>':'';
    var list=Object.keys(S.toBy).sort(function(a, b){ return S.toBy[b]-S.toBy[a]; }).map(function(k){ return '<div class="mr-li"><span>'+esc(TO_NAME[k]||nice(k))+'</span><b>'+S.toBy[k]+'</b></div>'; }).join('');
    return panel('Where '+esc(S.name)+' lost the ball <em>'+n+' turnover'+(n===1?'':'s')+'</em>', '<div class="mr-towrap"><div class="mr-tomain">'+pitch
      +(FP?'<div class="mr-thirds"><span><b>'+by.def+'</b>Own third</span><span><b>'+by.mid+'</b>Middle</span><span><b>'+by.att+'</b>Attacking third</span></div>':'')
      +'<p class="mr-note">'+(S.cost.shots?'From these the other team had <b>'+S.cost.shots+'</b> shot'+(S.cost.shots===1?'':'s')+' and scored <b>'+S.cost.pts+'</b> pt'+(S.cost.pts===1?'':'s')+'. ':'')
      +(spots.length?spots.length+' of '+n+' have a spot on the pitch (white dots).':'This game’s turnovers carry a third, not a spot on the pitch.')+'</p></div>'
      +'<div class="mr-toside">'+list+(by.none?'<div class="mr-li dim"><span>No third tagged</span><b>'+by.none+'</b></div>':'')+'</div></div>', {team:cls}); }
  // where scores and shots came from: one row per source, both teams
  var SRC_ORDER=['OWN KICKOUT','OPP KICKOUT','FORCED TURNOVER','UNFORCED TURNOVER','BALL RECOVERED','FREE WON','THROW-IN'];
  var SRC_NAME={'OWN KICKOUT':'Own kickout','OPP KICKOUT':'Opposition kickout','FORCED TURNOVER':'Forced turnover','UNFORCED TURNOVER':'Unforced turnover','BALL RECOVERED':'Ball recovered','FREE WON':'Free won','THROW-IN':'Throw-in'};
  function srcCells(S){ var keys=SRC_ORDER.slice(); S.srcs.forEach(function(x){ var k=UP(x.source); if(k&&keys.indexOf(k)<0) keys.push(k); });
    return keys.map(function(k){ var a=S.srcs.filter(function(x){ return UP(x.source)===k; }); return {k:k, n:a.length, sc:a.filter(function(x){ return x.scored; }).length, pts:a.reduce(function(t, x){ return t+(x.pts||0); }, 0)}; }).filter(function(c){ return c.n; }); }
  // page 3: what each team scored from each way of getting the ball — its own bars on its own scale
  function srcList(S, cls){ var C=srcCells(S); if(!C.length) return ''; var mx=Math.max.apply(null, C.map(function(c){ return c.pts; }).concat([1]));
    return panel('What '+esc(S.name)+' scored from <em>points · scores of the shots it led to</em>', C.sort(function(a, b){ return b.pts-a.pts||b.n-a.n; }).map(function(c){
      return '<div class="mr-src"><span class="n">'+esc(SRC_NAME[c.k]||nice(c.k))+'</span><span class="bar"><i class="'+cls+'" style="width:'+Math.round(100*c.pts/mx)+'%"></i></span><b>'+c.pts+'<small>pts</small></b><span class="of">'+c.sc+' of '+c.n+'</span></div>'; }).join(''), {team:cls}); }
  // page 4: where the ball was won before each shot, on the full pitch (this team attacking left → right)
  function srcMap(S, cls){ var FP=root.cohFullPitch, loc=S.srcs.filter(function(x){ return x.x!=null; }); if(!FP||!loc.length) return '';
    var dots=loc.map(function(x){ var p=FP.toScreen(x.x, x.y, false), cx=(p.sx*FP.LEN/100).toFixed(1), cy=(p.sy*FP.WID/100).toFixed(1);
      return x.scored?'<circle cx="'+cx+'" cy="'+cy+'" r="2" fill="#fff" stroke="#111" stroke-width=".55"/>':'<circle cx="'+cx+'" cy="'+cy+'" r="1.8" fill="rgba(0,0,0,.28)" stroke="#fff" stroke-width=".8"/>'; }).join('');
    var ko=loc.filter(function(x){ return x.fromKo; }).length;
    return panel('Where '+esc(S.name)+' won the ball before a shot <em>'+loc.length+' of '+S.srcs.length+' on the pitch</em>',
      '<div class="mr-map full"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+FP.LEN+' '+FP.WID+'">'+FP.art({ext:EXT})+dots
      +'<text x="'+(FP.LEN/2)+'" y="7" text-anchor="middle" font-size="5.6" font-weight="800" fill="#fff" stroke="rgba(0,0,0,.55)" stroke-width=".5" paint-order="stroke" font-family="Barlow Condensed,sans-serif" letter-spacing=".5">'+esc(S.team)+' ATTACK ▶</text></svg></div>'
      +'<div class="mr-key wrap"><span><i class="dot" style="background:#fff"></i>the attack ended in a score</span><span><i class="dot" style="background:#3d4a3d;border-color:#fff"></i>a shot, no score</span></div>'
      +'<p class="mr-note">'+(ko===loc.length?'These are the attacks that began from a kickout (the spot is where the kickout landed). ':'')+(loc.length<S.srcs.length?(S.srcs.length-loc.length)+' other shots have no spot tagged for where the ball was won.':'')+'</p>', {team:cls}); }
  function teamsRow(R){ return '<div class="mr-teams"><span class="h">'+esc(R.home.name)+'</span><span class="a">'+esc(R.away.name)+'</span></div>'; }

  // ── page 3: POSSESSION ─────────────────────────────────────────────────────────────────────────────────────────
  function pagePossession(R, cover, n, of){ var h=R.home, a=R.away, hs=h.s, as=a.s, has=R.has;
    var poss=teamsRow(R)
      +(has.possession?duel('Possessions', hs.possN, as.possN)+duel('Time in possession', hs.possSecs, as.possSecs, {fmt:mmss})+duel('Points per 10 possessions', hs.possN?r2(10*hs.total/hs.possN):null, as.possN?r2(10*as.total/as.possN):null):'')
      +duel('Kickouts won (both teams’ kickouts)', R.m.koShare.ours, R.m.koShare.theirs, {fmt:function(v){ return v+'%'; }, max:100})
      +duel('Turnovers (ball lost)', hs.turnovers, as.turnovers)
      +((h.fouls+a.fouls)?duel('Frees conceded', h.fouls, a.fouls)
        +((h.fouls-h.foulBy.none+a.fouls-a.foulBy.none)?duel('in own third', h.foulBy.def, a.foulBy.def, {sub:1})+duel('in midfield', h.foulBy.mid, a.foulBy.mid, {sub:1})+duel('in attacking third', h.foulBy.att, a.foulBy.att, {sub:1}):''):'');
    var cards=function(S){ var c={Y:0,B:0,R:0}; (S.s.cards||[]).forEach(function(x){ var v=UP(x.card); c[/YELLOW/.test(v)?'Y':/BLACK/.test(v)?'B':/RED/.test(v)?'R':'Y']++; }); return c; }, ch=cards(h), ca=cards(a);
    if(has.cards&&(ch.Y+ch.B+ch.R+ca.Y+ca.B+ca.R)) poss+='<div class="mr-cards"><span class="l"><i class="y">'+ch.Y+'</i><i class="b">'+ch.B+'</i><i class="r">'+ch.R+'</i></span><span class="lb">Cards · yellow · black · red</span><span class="r"><i class="y">'+ca.Y+'</i><i class="b">'+ca.B+'</i><i class="r">'+ca.R+'</i></span></div>';
    var def='';
    if(h.hasTk||a.hasTk){ def=teamsRow(R)+duel('Contact tackles', hs.contactTackles, as.contactTackles, {note:'contact + change of direction'})+duel('contact', h.tkBy.contact, a.tkBy.contact, {sub:1})+duel('change of direction forced', h.tkBy.cod, a.tkBy.cod, {sub:1})
        +duel('Tackles missed', h.tkBy.missed, a.tkBy.missed)+duel('Tackles that gave away a free', h.tkBy.foul, a.tkBy.foul)
        +((h.tkBy.none||a.tkBy.none)?duel('no outcome tagged (not counted)', h.tkBy.none, a.tkBy.none, {sub:1, nobar:1}):'')
        +duel('Attacks conceded (defence breached)', as.attacks, hs.attacks)
        +(has.hits?duel('Hits', hs.hits, as.hits):'')+duel('Block downs', hs.blockDowns, as.blockDowns)
        +duel('Shots conceded per attack', hs.attacks&&as.attacks?pct(as.shots, as.attacks):null, hs.attacks?pct(hs.shots, hs.attacks):null, {fmt:function(v){ return v+'%'; }, max:100}); }
    return '<div class="mrp" data-page="possession">'+head(R, cover, 'Possession')+'<div class="mr-grid">'
      +'<div class="mr-col">'+koPanel(h, 'h')+toPanel(h, 'h')+srcList(h, 'h')+'</div>'
      +'<div class="mr-col mid">'+panel('Possession &amp; discipline', poss)+(def?panel('Tackles &amp; defence', def):'')+'</div>'
      +'<div class="mr-col">'+koPanel(a, 'a')+toPanel(a, 'a')+srcList(a, 'a')+'</div></div>'+foot(cover, n, of)+'</div>'; }

  // ── page 4: ATTACK & SHOOTING ──────────────────────────────────────────────────────────────────────────────────
  var MISS=[['wides','Wide'],['shorts','Short']];
  function shotPanel(S, cls){ var M=root.cohCoachMaps, s=S.s; if(!s.shots) return '';
    var used={}; S.shots.forEach(function(x){ if(x.x!=null) used[M?M.keyOf(x.outcome):UP(x.outcome)]=1; });
    var key=M?M.OUTCOMES.filter(function(o){ return used[o[0]]; }).map(function(o){ return '<span><i class="dot" style="background:'+o[1]+'"></i>'+o[2]+'</span>'; }).join('')+'<span><i class="dot"></i>open play</span><span><i class="sq"></i>dead ball</span>':'';
    var miss=[['Wide', s.wides], ['Short', s.shorts]].concat(Object.keys(s.otherBy||{}).map(function(k){ return [M?M.nameOf(k):nice(k), s.otherBy[k]]; })).filter(function(x){ return x[1]; })
      .map(function(x){ return '<span class="mr-chip"><b>'+x[1]+'</b>'+esc(x[0])+'</span>'; }).join('');
    var xp=S.xp!=null&&S.xpN===S.shots.length, d=xp?s.total-S.xp:null;
    return panel(esc(S.name)+' shooting <em>'+s.scores+' scores from '+s.shots+' shots · '+pc(s.scores, s.shots)+'</em>',
      (S.shots.some(function(x){ return x.x!=null; })?'<div class="mr-map shot">'+(M?M.shotSvg(S.shots, {ext:EXT}).replace(/ id="[^"]*"/g,''):'')+'</div><div class="mr-key wrap">'+key+'</div>':'<p class="mr-note">No shot in this game carries a spot on the pitch, so there is no shot map.</p>')
      +'<div class="mr-tiles">'+tile(scoreTxt(s), 'score')+tile(s.total, 'points')+(xp?tile(r1(S.xp).toFixed(1), 'expected points')+tile((d>=0?'+':'−')+Math.abs(r1(d)).toFixed(1), d>=0?'above expected':'below expected', {cls:'dlt'}):'')+'</div>'
      +(miss?'<div class="mr-miss"><span class="t">'+(s.shots-s.scores)+' missed:</span>'+miss+'</div>':'')
      +(S.xp!=null&&!xp?'<p class="mr-note">Expected points need a location and an attempt type on every shot: '+S.xpN+' of '+S.shots.length+' have both, so no total is shown.</p>':''), {team:cls}); }
  function typeTable(R){ var T=[['1 POINT ATTEMPT','1-point attempts'],['2 POINT ATTEMPT','2-point attempts'],['GOAL ATTEMPT','Goal attempts']];
    var c=function(v){ return v[1]?'<b>'+v[0]+'</b> / '+v[1]:'<span class="dim">–</span>'; };
    var any=T.some(function(t){ return R.home.types[t[0]].n+R.away.types[t[0]].n; }); if(!any) return '';
    var xpOk=function(S){ return S.xp!=null&&S.xpN===S.shots.length; };
    var rows=T.map(function(t){ var h=R.home.types[t[0]], a=R.away.types[t[0]]; if(!(h.n+a.n)) return '';
      return '<tr><td>'+c(h.open)+'</td><td>'+c(h.dead)+'</td><td class="x">'+(xpOk(R.home)&&h.n?h.pts+' <small>v '+r1(h.xp).toFixed(1)+'</small>':h.pts)+'</td><th>'+t[1]+'</th>'
        +'<td class="x">'+(xpOk(R.away)&&a.n?a.pts+' <small>v '+r1(a.xp).toFixed(1)+'</small>':a.pts)+'</td><td>'+c(a.open)+'</td><td>'+c(a.dead)+'</td></tr>'; }).join('');
    var un=(R.home.untyped||R.away.untyped)?'<p class="mr-note">Shots with no attempt type tagged are not in this table: '+esc(R.home.name)+' '+R.home.untyped+', '+esc(R.away.name)+' '+R.away.untyped+'.</p>':'';
    return panel('Shot selection <em>scored / attempted · points'+(xpOk(R.home)||xpOk(R.away)?' v expected':'')+'</em>', '<table class="mr-types"><tr class="tm"><th colspan="3" class="h">'+esc(R.home.name)+'</th><th></th><th colspan="3" class="a">'+esc(R.away.name)+'</th></tr>'
      +'<tr class="hd"><td>open play</td><td>dead ball</td><td>points</td><th></th><td>points</td><td>open play</td><td>dead ball</td></tr>'+rows+'</table>'+un); }
  function pageAttack(R, cover, n, of){ var h=R.home, a=R.away, hs=h.s, as=a.s, P=function(v){ return v+'%'; };
    var att=teamsRow(R)
      +((h.has65||a.has65)?duel('65 m entries', h.entries65, a.entries65):'')
      +(R.has.attacks?duel('Attacks (inside the 45)', hs.attacks, as.attacks):'')
      +duel('Shots', hs.shots, as.shots)+duel('Scores', hs.scores, as.scores)
      +(R.has.attacks?duel('Attacks that ended in a shot', pct(hs.shots, hs.attacks), pct(as.shots, as.attacks), {fmt:P, max:100}):'')
      +duel('Shots scored', pct(hs.scores, hs.shots), pct(as.scores, as.shots), {fmt:P, max:100})
      +(R.has.attacks?duel('Points per 10 attacks', hs.attacks?r2(10*hs.total/hs.attacks):null, as.attacks?r2(10*as.total/as.attacks):null):'')
      +duel('Goal chances', Math.max(hs.goalAtt, hs.goalChanceRows||0), Math.max(as.goalAtt, as.goalChanceRows||0))
      +duel('Goals', hs.goals, as.goals, {sub:1})
      +duel('2-point attempts', hs.twoAtt, as.twoAtt)+duel('scored', hs.twos, as.twos, {sub:1});
    var keysA={}; [h, a].forEach(function(S){ Object.keys(S.assists).forEach(function(k){ keysA[k]=1; }); });
    var asn=Object.keys(keysA).sort(function(x, y){ return (h.assists[y]||0)+(a.assists[y]||0)-(h.assists[x]||0)-(a.assists[x]||0); });
    var asst=asn.length?panel('How the scores were set up <em>the last pass before a score</em>', teamsRow(R)+asn.map(function(k){ return duel(nice(k), h.assists[k]||0, a.assists[k]||0); }).join('')):'';
    return '<div class="mrp" data-page="attack">'+head(R, cover, 'Attack & shooting')+'<div class="mr-grid atk">'
      +'<div class="mr-col">'+shotPanel(h, 'h')+srcMap(h, 'h')+'</div>'
      +'<div class="mr-col mid">'+panel('From entry to score', att)+typeTable(R)+asst+'</div>'
      +'<div class="mr-col">'+shotPanel(a, 'a')+srcMap(a, 'a')+'</div></div>'+foot(cover, n, of)+'</div>'; }

  // ── page 1: the COVER ──────────────────────────────────────────────────────────────────────────────────────────
  function pageCover(R, cover){
    return '<div class="mrp cover" data-page="cover">'+(cover.image?'<div class="cv-img" style="background-image:url(&quot;'+esc(cover.image)+'&quot;)"></div><div class="cv-fade"></div>':'')
      +'<div class="cv-band b1"></div><div class="cv-band b2"></div>'
      +'<div class="cv-txt"><h1>'+esc(cover.home)+' v '+esc(cover.away)+'</h1><h2>'+esc(cover.competition||'')+'</h2><p>'+esc(cover.venue||'')+(cover.venue&&cover.dateText?',':'')+'<br>'+esc(cover.dateText||'')+'</p></div>'
      +'<div class="cv-crests">'+crest(cover.homeCrest, cover.home)+'<span>vs</span>'+crest(cover.awayCrest, cover.away)+'</div>'
      +(cover.showScore!==false?'<div class="cv-score">'+scoreTxt(R.home.s)+' <small>('+R.home.s.total+')</small><i>–</i>'+scoreTxt(R.away.s)+' <small>('+R.away.s.total+')</small></div>':'')+'</div>'; }

  function dateText(iso){ var m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso||'')); if(!m) return String(iso||''); var d=+m[3], s=(d%10===1&&d!==11)?'st':(d%10===2&&d!==12)?'nd':(d%10===3&&d!==13)?'rd':'th';
    return d+s+' '+['January','February','March','April','May','June','July','August','September','October','November','December'][+m[2]-1]+' '+m[1]; }
  function coverOf(meta, c){ c=c||{}; var o={home:c.home||meta.homeTeam||'', away:c.away||meta.awayTeam||'', competition:c.competition!=null?c.competition:[meta.competition, meta.round].filter(Boolean).join(' '), venue:c.venue!=null?c.venue:(meta.venue||''),
      date:c.date||meta.date||'', image:c.image||'', homeCrest:c.homeCrest||'', awayCrest:c.awayCrest||'', footer:c.footer||'', showScore:c.showScore, homeColor:c.homeColor||meta.homeColor||'#12a012', awayColor:c.awayColor||meta.awayColor||'#f2200e'};
    // the cover's two shapes are the HOME team's two colours: the triangle its main colour, the band its second colour
    // (Barry, 12 Dec 2026). A team COHESION has no second colour for gets a darker shade of its main colour.
    var HEX=/^#[0-9a-fA-F]{6}$/, k=String(o.home).toLowerCase().replace(/[^a-z0-9]/g,''), known=(root.COHESION_COUNTY_COLOURS||{})[k]||(root.COHESION_TEAM_COLOURS||{})[k]||null;
    o.homeColor2=HEX.test(c.homeColor2||'')?c.homeColor2:HEX.test(meta.homeColor2||'')?meta.homeColor2:(known&&HEX.test(known.secondary||'')&&String(known.secondary).toLowerCase()!==String(o.homeColor).toLowerCase())?known.secondary:shade(o.homeColor);
    // the cover's two colours are the FIRST team's own colours (the team of focus). A county's own two colours are used when COHESION
    // knows them (Kerry green and gold, whatever kit colour was picked for the game); any other team: the game's colour and its second.
    var own=known&&HEX.test(known.primary||'')&&HEX.test(known.secondary||'');
    o.coverColor=own?known.primary:o.homeColor; o.coverColor2=own?known.secondary:o.homeColor2;
    // the name chips in the page headings wear each county's own colour too (Barry, 12 Dec 2026); the bars and panels below keep the
    // colours picked for the game, which are what tell the two teams apart when their county colours are alike
    var k3=String(o.away).toLowerCase().replace(/[^a-z0-9]/g,''), known3=(root.COHESION_COUNTY_COLOURS||{})[k3]||(root.COHESION_TEAM_COLOURS||{})[k3]||null;
    o.homeChip=own?known.primary:o.homeColor; o.awayChip=(known3&&HEX.test(known3.primary||''))?known3.primary:o.awayColor;
    o.dateText=dateText(o.date); return o; }
  function shade(hex){ var h=String(hex||'').replace('#',''); if(h.length!==6) return '#444444'; return '#'+[0,2,4].map(function(i){ return ('0'+Math.round(parseInt(h.slice(i,i+2),16)*0.55).toString(16)).slice(-2); }).join(''); }
  // splitsHtml: page 2, supplied by the caller (the coaches' dashboard splits page, light look)
  function pages(R, cover, o){ o=o||{}; EXT=!!(root.cohFullPitch&&root.cohFullPitch.arcExt&&root.cohFullPitch.arcExt(R.meta&&R.meta.date));
    var c=coverOf(R.meta, cover), list=[{key:'cover', title:'Cover', html:pageCover(R, c)}], n=o.splitsHtml?4:3;
    if(o.splitsHtml) list.push({key:'splits', title:'Splits', html:'<div class="mrp splits" data-page="splits">'+head(R, c, 'Interval breakdown')+'<div class="mr-spl">'+o.splitsHtml+'</div>'+foot(c, 2, n)+'</div>'});
    list.push({key:'possession', title:'Possession', html:pagePossession(R, c, list.length+1, n)}); list.push({key:'attack', title:'Attack & shooting', html:pageAttack(R, c, list.length+1, n)});
    var vars='--mhc:'+c.homeChip+';--mac:'+c.awayChip+';--mhci:'+ink(c.homeChip)+';--maci:'+ink(c.awayChip)+';--mc:'+c.coverColor+';--mc2:'+c.coverColor2+';--mh:'+c.homeColor+';--mh2:'+c.homeColor2+';--ma:'+c.awayColor+';--mhi:'+ink(c.homeColor)+';--mai:'+ink(c.awayColor);
    list.forEach(function(p){ p.html=p.html.replace('<div class="mrp', '<div style="'+vars+'" class="mrp'); }); return list; }

  function css(){ return [
    '.mrp{width:'+W+'px;height:'+H+'px;box-sizing:border-box;position:relative;overflow:hidden;background:#1b2230;color:#fff;font-family:Barlow,system-ui,sans-serif;padding:18px 22px 0;display:flex;flex-direction:column;gap:12px}',
    '.mrp *{box-sizing:border-box}.mrp h1,.mrp h2,.mrp h3,.mrp p{margin:0}',
    '.mr-head{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;height:84px;flex:none;border-bottom:3px solid #2e394d;padding-bottom:10px}',
    '.mr-ht{font:800 44px "Barlow Condensed",sans-serif;letter-spacing:1px;text-transform:uppercase;line-height:1}.mr-ht small{display:block;font:600 16px Barlow,sans-serif;color:#aab4c5;letter-spacing:.3px;text-transform:none;margin-top:6px}',
    '.mr-hs{display:flex;align-items:center;gap:14px}.mr-hs .sc{font:800 44px "Barlow Condensed",sans-serif;letter-spacing:1px}.mr-hs .sc small{font-size:24px;color:#aab4c5}.mr-hs .v{font:700 22px "Barlow Condensed",sans-serif;color:#aab4c5}',
    '.mr-hs .chip{font:800 26px "Barlow Condensed",sans-serif;letter-spacing:1.5px;text-transform:uppercase;padding:6px 18px;border-radius:6px}.mr-hs .chip.h{background:var(--mhc)!important;color:var(--mhci)!important}.mr-hs .chip.a{background:var(--mac)!important;color:var(--maci)!important}.chip.h,.mr-teams .h,.mr-types th.h{background:var(--mh);color:var(--mhi)}.chip.a,.mr-teams .a,.mr-types th.a{background:var(--ma);color:var(--mai)}',
    '.mr-crest{height:70px;width:70px;object-fit:contain}.mr-crest.none{display:inline-flex;align-items:center;justify-content:center;border:2px solid #47536b;border-radius:50%;font:800 20px "Barlow Condensed",sans-serif;color:#aab4c5}',
    '.mr-grid{flex:1;min-height:0;display:grid;grid-template-columns:1fr 600px 1fr;gap:14px}.mr-grid.atk{grid-template-columns:1fr 560px 1fr}.mr-col{display:flex;flex-direction:column;gap:12px;min-width:0;min-height:0}',
    '.mr-panel{background:#232c3d;border:1px solid #2e394d;border-radius:10px;overflow:hidden;display:flex;flex-direction:column}.mr-panel h3{font:800 21px "Barlow Condensed",sans-serif;letter-spacing:1px;text-transform:uppercase;padding:9px 14px;background:#2c3750;display:flex;justify-content:space-between;align-items:baseline;gap:12px}',
    '.mr-panel h3 em{font:600 14px Barlow,sans-serif;font-style:normal;letter-spacing:0;text-transform:none;opacity:.9;text-align:right}.mr-panel h3.h{background:var(--mh);color:var(--mhi)}.mr-panel h3.a{background:var(--ma);color:var(--mai)}.mr-body{padding:12px 14px;display:flex;flex-direction:column;gap:7px}',
    '.mr-teams{display:flex;justify-content:space-between;margin-bottom:2px}.mr-teams span{font:800 15px "Barlow Condensed",sans-serif;letter-spacing:1.2px;text-transform:uppercase;padding:3px 12px;border-radius:4px}',
    '.mr-duel{display:grid;grid-template-columns:64px 1fr 210px 1fr 64px;align-items:center;gap:8px;min-height:30px}.mr-duel .v{font:800 25px "Barlow Condensed",sans-serif;line-height:1}.mr-duel .v.l{text-align:left}.mr-duel .v.r{text-align:right}',
    '.mr-duel .lb{text-align:center;font:600 15px Barlow,sans-serif;color:#e6ebf3;line-height:1.15}.mr-duel .lb small{display:block;font-size:11.5px;color:#aab4c5}.mr-duel .bar{height:12px;display:flex;background:#1b2230;border-radius:3px;overflow:hidden}.mr-duel .bar.l{justify-content:flex-end}',
    '.mr-duel .bar i{display:block;height:100%;border-radius:3px}.mr-duel .bar i.h{background:var(--mh)}.mr-duel .bar i.a{background:var(--ma)}',
    '.mr-duel.sub{min-height:22px}.mr-duel.sub .v{font-size:18px;color:#cfd6e2}.mr-duel.sub .lb{font-size:13px;color:#aab4c5}.mr-duel.sub .bar{height:7px}',
    '.mr-duel.src{grid-template-columns:86px 1fr 170px 1fr 86px;min-height:34px}.mr-duel.src .v small{display:block;font:600 11.5px Barlow,sans-serif;color:#aab4c5;margin-top:2px}',
    '.mr-cards{display:grid;grid-template-columns:1fr 210px 1fr;align-items:center;gap:8px}.mr-cards .lb{text-align:center;font:600 13px Barlow,sans-serif;color:#aab4c5}.mr-cards>.r{text-align:right}.mr-cards i{display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;box-sizing:border-box;width:28px;height:34px;border-radius:4px;border:1.5px solid #fff;margin:0 2px;font:800 19px "Barlow Condensed",sans-serif;font-style:normal;text-align:center;line-height:1}',
    '.mr-cards i.y{background:#f5c400;color:#111}.mr-cards i.b{background:#0b0b0b;color:#fff}.mr-cards i.r{background:#e02424;color:#fff}',
    '.mr-kowrap{display:grid;grid-template-columns:236px 1fr;gap:14px;align-items:start}.mr-kowrap.nomap{grid-template-columns:1fr}.mr-towrap{display:grid;grid-template-columns:1fr 150px;gap:12px;align-items:start}',
    '.mr-map svg{display:block;width:100%;height:auto;border-radius:8px;background:#256e17}.mr-map.shot svg{height:auto!important}.mr-map.ko svg{height:auto!important}',
    '.mr-key{font:600 12px Barlow,sans-serif;color:#aab4c5;margin-top:5px;display:flex;align-items:center;gap:5px;flex-wrap:wrap}.mr-key.wrap{gap:4px 12px;font-size:13px;color:#d5dbe6}.mr-key span{display:inline-flex;align-items:center;gap:5px}',
    '.mr-key .dot,.mr-key .sq{display:inline-block;width:11px;height:11px;border-radius:50%;background:#9aa5b8;border:1px solid #111;margin-left:4px}.mr-key .sq{border-radius:1px}',
    '.mr-tbl{width:100%;border-collapse:collapse;font:600 15px Barlow,sans-serif}.mr-tbl th{font:600 11.5px Barlow,sans-serif;color:#aab4c5;text-align:left;padding:0 0 3px}.mr-tbl td{padding:4px 0;border-top:1px solid #2e394d}.mr-tbl td.l{font-weight:700;width:74px}.mr-tbl td.p{text-align:right;font:800 19px "Barlow Condensed",sans-serif;white-space:nowrap}.mr-tbl tr.none td{color:#7f8aa0}',
    '.mr-meter{display:inline-block;width:70px;height:9px;background:#1b2230;border-radius:3px;overflow:hidden;vertical-align:middle;margin-right:8px}.mr-meter i{display:block;height:100%;background:#cfd6e2;border-radius:3px}',
    '.mr-wlh{display:flex;justify-content:space-between;font:600 11.5px Barlow,sans-serif;color:#aab4c5;margin-top:8px}.mr-wl{display:grid;grid-template-columns:44px 1fr 44px;align-items:center;background:#1b2230;border-radius:5px;margin-top:4px;height:30px;font:600 14px Barlow,sans-serif;text-align:center}',
    '.mr-wl b{font:800 20px "Barlow Condensed",sans-serif;height:100%;display:flex;align-items:center;justify-content:center}.mr-wl b.w{border-left:5px solid #22c55e;border-radius:5px 0 0 5px}.mr-wl b.x{border-right:5px solid #ef4444;border-radius:0 5px 5px 0}',
    '.mr-note{font:500 13px Barlow,sans-serif;color:#aab4c5;line-height:1.35}.mr-note b{color:#fff;font-weight:700}',
    '.mr-li{display:flex;justify-content:space-between;align-items:center;background:#1b2230;border-radius:5px;padding:4px 10px;font:600 14px Barlow,sans-serif;margin-bottom:4px}.mr-li b{font:800 20px "Barlow Condensed",sans-serif}.mr-li.dim{color:#8f9bb0}',
    '.mr-tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:4px}.mr-tile{background:#1b2230;border-radius:7px;padding:8px 6px;text-align:center}.mr-tile b{display:block;font:800 32px "Barlow Condensed",sans-serif;line-height:1}.mr-tile span{font:600 12px Barlow,sans-serif;color:#aab4c5}',
    '.mr-miss{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font:600 13px Barlow,sans-serif}.mr-miss .t{color:#aab4c5}.mr-chip{background:#1b2230;border-radius:5px;padding:3px 9px}.mr-chip b{font:800 17px "Barlow Condensed",sans-serif;margin-right:5px}',
    '.mr-types{width:100%;border-collapse:separate;border-spacing:0 4px;text-align:center;font:600 15px Barlow,sans-serif}.mr-types tr.tm th{font:800 15px "Barlow Condensed",sans-serif;letter-spacing:1.2px;text-transform:uppercase;padding:3px;border-radius:4px}.mr-types tr.tm th:nth-child(2){background:none}',
    '.mr-types tr.hd td{font:600 11.5px Barlow,sans-serif;color:#aab4c5;padding:0}.mr-types td{background:#1b2230;padding:7px 2px}.mr-types td b{font:800 20px "Barlow Condensed",sans-serif}.mr-types tr.hd td{background:none}.mr-types th{font:700 14px Barlow,sans-serif;padding:0 6px;white-space:nowrap}.mr-types td.x{font:800 20px "Barlow Condensed",sans-serif}.mr-types td.x small{font:600 11.5px Barlow,sans-serif;color:#aab4c5}.mr-types .dim{color:#66728a}',
    '.mr-src{display:grid;grid-template-columns:150px 1fr 62px 58px;align-items:center;gap:10px;min-height:30px;font:600 14.5px Barlow,sans-serif}.mr-src .bar{height:12px;background:#1b2230;border-radius:3px;overflow:hidden}.mr-src .bar i{display:block;height:100%;border-radius:3px}.mr-src .bar i.h{background:var(--mh)}.mr-src .bar i.a{background:var(--ma)}',
    '.mr-src b{font:800 24px "Barlow Condensed",sans-serif;text-align:right}.mr-src b small{font:600 11px Barlow,sans-serif;color:#aab4c5;margin-left:3px}.mr-src .of{font:600 12.5px Barlow,sans-serif;color:#aab4c5;text-align:right}',
    '.mr-col.mid .mr-panel{flex:1 0 auto}.mr-col.mid .mr-body{flex:1;justify-content:space-around}',
    // a panel with only a few rows (a game with little tagged) keeps its own height instead of being stretched down the page
    '.mrp[data-page=possession] .mr-col.mid .mr-panel:not(:has(.mr-body > :nth-child(6))){flex:0 0 auto}',
    '.mr-foot{flex:none;height:30px;display:flex;justify-content:space-between;align-items:center;font:500 13px Barlow,sans-serif;color:#8f9bb0;border-top:1px solid #2e394d;margin-top:auto}',
    // the cover
    '.mrp.cover{padding:0;background:#2a313c}.cv-img{position:absolute;right:0;top:0;bottom:0;width:590px;background-size:cover;background-position:center}.cv-fade{position:absolute;right:0;top:0;bottom:0;width:590px;background:linear-gradient(90deg,#2a313c 0%,rgba(42,49,60,0) 14%)}',
    '.cv-band{position:absolute;left:0;top:0;bottom:0}.cv-band.b1{width:352px;background:var(--mc);clip-path:polygon(0 0,100% 0,15px 100%,0 100%)}.cv-band.b2{width:428px;top:auto;height:488px;bottom:0;background:var(--mc2);clip-path:polygon(15px 100%,148px 0,100% 100%)}',
    '.cv-txt{position:absolute;left:390px;top:46px;width:740px;text-align:center}.cv-txt h1{font:800 88px Barlow,sans-serif;line-height:1.05}.cv-txt h2{font:800 78px Barlow,sans-serif;line-height:1.1;margin-top:8px}.cv-txt p{font:500 50px Barlow,sans-serif;line-height:1.25;margin-top:26px;color:#f2f4f8}',
    '.cv-crests{position:absolute;left:390px;top:760px;width:740px;display:flex;align-items:center;justify-content:center;gap:56px}.cv-crests .mr-crest{width:250px;height:270px}.cv-crests .mr-crest.none{font-size:60px;border-width:5px}.cv-crests span{font:800 64px Barlow,sans-serif}',
    '.cv-score{position:absolute;left:390px;top:640px;width:740px;text-align:center;font:800 62px "Barlow Condensed",sans-serif;letter-spacing:2px}.cv-score small{font-size:34px;color:#c3cad6}.cv-score i{font-style:normal;margin:0 22px;color:#c3cad6}',
    // READABILITY (Barry, 12 Dec 2026): every number sits in the middle of its card or column, and no text is smaller than 13.5 px or dimmer than #cdd5e2
    '.mr-duel .v.l,.mr-duel .v.r{text-align:center}.mr-duel .lb small{font-size:13.5px;color:#cdd5e2}.mr-duel.sub .v{font-size:20px;color:#f1f4f9}.mr-duel.sub .lb{font-size:14.5px;color:#dfe5ee}.mr-duel.src .v small{font-size:13.5px;color:#cdd5e2}',
    '.mr-cards .lb{font-size:14.5px;color:#dfe5ee}.mr-key{font-size:13.5px;color:#dfe5ee}.mr-key.wrap{font-size:13.5px;color:#eef1f6}.mr-panel h3 em{font-size:15px;opacity:1}',
    '.mr-tbl th{font-size:13.5px;color:#cdd5e2}.mr-tbl td.p{text-align:center;width:62px}.mr-tbl tr.none td{color:#aab4c5}.mr-wlh{font-size:13.5px;color:#cdd5e2}.mr-wl{font-size:15px}.mr-note{font-size:14.5px;color:#dfe5ee}',
    '.mr-li{display:grid;grid-template-columns:1fr 34px;padding:4px 4px 4px 10px;font-size:14.5px}.mr-li b{text-align:center}.mr-li.dim{color:#b7c0d0}',
    '.mr-tile{padding:5px 6px}.mr-tile b{font-size:30px}.mr-tile span{font-size:13.5px;color:#dfe5ee}.mr-miss{font-size:14px}.mr-miss .t{color:#dfe5ee}.mr-chip{text-align:center}',
    '.mr-types tr.hd td{font-size:13.5px;color:#cdd5e2}.mr-types td.x small{font-size:13.5px;color:#cdd5e2}.mr-types .dim{color:#93a0b6}',
    '.mr-src{grid-template-columns:150px 1fr 66px 62px}.mr-src b{text-align:center}.mr-src b small{font-size:13.5px;color:#cdd5e2}.mr-src .of{font-size:14px;color:#dfe5ee;text-align:center}',
    '.mr-ht small{color:#cdd5e2}.mr-hs .sc small,.mr-hs .v{color:#cdd5e2}.mr-foot{font-size:13.5px;color:#b7c0d0}',
    // NOTHING CUT OFF (21 Dec 2026, Mayo v Dublin: 9 turnover reasons and 7 score sources pushed the side columns 85 px past the page,
    // so the last score source and the second line of two notes were lost). The turnover note sits under the pitch, where there was
    // empty space; long lists are set closer; the line under the page title may run to two lines without touching the rule.
    // the totals for each third sit UNDER the pitch, each under its own third (Barry, 21 Dec 2026) — on the pitch they hid the dots
    '.mr-thirds{display:grid;grid-template-columns:45fr 55fr 45fr;gap:4px;margin-top:-3px}.mr-thirds span{background:#1b2230;border-radius:5px;padding:2px 4px;display:flex;align-items:center;justify-content:center;gap:7px;font:600 13.5px Barlow,sans-serif;color:#dfe5ee;white-space:nowrap}.mr-thirds b{font:800 22px "Barlow Condensed",sans-serif;color:#fff}',
    '.mr-tomain{display:flex;flex-direction:column;gap:8px;min-width:0}.mr-toside:has(> :nth-child(8)) .mr-li{padding-top:2px;padding-bottom:2px;margin-bottom:3px}',
    '.mr-body:has(> .mr-src:nth-child(6)){gap:3px}.mr-ht small{margin-top:3px;font:600 17.5px "Barlow Condensed",sans-serif;letter-spacing:.35px;line-height:1.08}.mr-ht{min-width:0}',
    '.mr-spl{flex:1;min-height:0;background:#262626;border-radius:10px;overflow:hidden;padding:6px}.mr-spl img{width:100%;height:100%;object-fit:contain;display:block}'
  ].join('\n'); }

  var api={W:W, H:H, model:model, pages:pages, css:css, coverOf:coverOf, metaFor:metaFor, dateText:dateText};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  root.cohMatchReport=api;
})(typeof window!=='undefined'?window:globalThis);
