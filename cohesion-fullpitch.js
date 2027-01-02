/* COHESION — 🗺 THE FULL PITCH (Dec 2026, Barry): where a TURNOVER happened and where a shot / score SOURCE began.
 *
 * A spot is stored on its event as two labels, in the frame of ONE team — the team that LOST the ball for a turnover,
 * the SHOOTING team for a source — whatever the half and whichever side the camera was on:
 *     X-TOs / Y-TOs          (a turnover)        X-Source / Y-Source     (a SHOT SOURCE / SCORE SOURCE row)
 *       X = % ACROSS the pitch, 0 = the team's LEFT touchline as it faces the goal it attacks, 100 = its right
 *       Y = % of the pitch's LENGTH from the team's OWN goal line (0) to the goal line it attacks (100)
 * (the away team's pair carries the usual _away suffix). The same X-across / Y-along order as the shot and kickout pairs.
 * Stored that way the spots of both halves, and of every game, lie on one picture: the team always attacking one way.
 *
 * THE THIRDS change at the two 45 m lines of a 145 m pitch: DEFENSIVE = own goal to own 45, MIDDLE = between the 45s,
 * ATTACKING = the far 45 to the goal attacked. A turnover's 'Turnover Locations' label is written from its spot.
 *
 * ON THE SCREEN the pitch is drawn AS ON THE VIDEO — the left goal on the left — so a click has to know which way the
 * team is playing in that half (the game's ⇆ Direction of play): fromScreen / toScreen turn one into the other.
 *
 *   cohFullPitch.LEN, WID                    145 × 88 m, the picture's proportions (a spot is a percentage, not metres)
 *   cohFullPitch.art(o)                      the pitch drawing (inner SVG, viewBox 0 0 LEN WID); o.thirds shades the thirds
 *   cohFullPitch.thirdOf(y)                  'DEFENSIVE THIRD' | 'MIDDLE THIRD' | 'ATTACKING THIRD'
 *   cohFullPitch.fromScreen(sx, sy, left)    screen % (left→right, top→bottom), left = the team attacks the LEFT goal → {x, y}
 *   cohFullPitch.toScreen(x, y, left)        the reverse → {sx, sy}
 *   cohFullPitch.kindOf(e)                   'to' | 'src' | null
 *   cohFullPitch.read(e)                     {x, y} | null — the event's stored spot
 *   cohFullPitch.write(labels, kind, x, y, away, resolve?)   writes the pair (reusing the keys already there); returns the keys
 *   cohFullPitch.metres(y)                   metres from the team's own goal line
 *
 * A KICKOUT SOURCE (Dec 2026, Barry): where a SHOT SOURCE / SCORE SOURCE row says OWN KICKOUT or OPP KICKOUT, the
 * kickout's LANDING is where possession was won. It is not stored on the source row: it is read from the kickout each
 * time, so it follows a landing that is located or moved later. A spot clicked by hand on the row (X-Source / Y-Source)
 * always wins. The row's kickout is the last kickout before it in the half (the row may start up to 5 s before its
 * kickout; failing that, the kickout that starts within the row's first 15 s) — when it agrees with the tag: OWN = the
 * shooting team took it, OPP = the other team took it, and its outcome (when it has one) does not say the other team won
 * it. One that does not agree is never guessed.
 *   cohFullPitch.koSrc(row, events, meta, opts)     → null | {ko (the kickout), spot {x,y}|null (null = not located yet)}
 *   cohFullPitch.toSrc(row, events, meta)           → null | {to, paired, why, spot, type, differs} — a TURNOVER source's turnover (see below)
 *   cohFullPitch.srcSpot(row, events, meta, opts)   → null | {x, y, ko:bool} — the row's own spot, else its kickout's landing
 *   opts.conv 'sportscode_rot' = an older timeline whose label pairs are turned 90° (as every map reads them)
 *
 * KICKOUTS ON THE FULL PITCH (12 Dec 2026, Barry): Code Room places a kickout's landing on this pitch too. What is STORED
 * does not change — the kickout chart's pair (X-KOs / Y-KOs: X as that chart is seen, Y = % of 137 m from the kicking goal),
 * so every map, the Tracker and older games read it as before:
 *   cohFullPitch.koLanding(ko, conv)   → {x, y} | null   the landing in the KICKER's full-pitch frame
 *   cohFullPitch.koFull(px, py)        the chart pair → the kicker's frame        cohFullPitch.koChart({x, y})   the reverse
 */
(function(root){
  'use strict';
  var LEN=145, WID=88, L45=45/LEN*100, F45=100-L45;
  var r1=function(v){ return Math.round(v*10)/10; }, cl=function(v){ return Math.max(0, Math.min(100, +v)); };
  function thirdOf(y){ y=+y; return y<L45?'DEFENSIVE THIRD':y>F45?'ATTACKING THIRD':'MIDDLE THIRD'; }
  function fromScreen(sx, sy, left){ sx=cl(sx); sy=cl(sy); return left?{x:r1(100-sy), y:r1(100-sx)}:{x:r1(sy), y:r1(sx)}; }
  function toScreen(x, y, left){ x=cl(x); y=cl(y); return left?{sx:100-y, sy:100-x}:{sx:y, sy:x}; }
  function kindOf(e){ var c=String((e&&e.code)||''); if(/(SHOT|SCORE) SOURCE\s*$/i.test(c)) return 'src';
    if(/(^|\s)(TOS?|TURNOVERS?( WON)?)\s*$/i.test(c)&&!/SOURCE|ASSIST|\bKO\b|KICKOUT/i.test(c)) return 'to'; return null; }
  var RE={to:[/^x[-_ ]?tos?(_away)?$/i, /^y[-_ ]?tos?(_away)?$/i], src:[/^x[-_ ]?source(_away)?$/i, /^y[-_ ]?source(_away)?$/i]};
  function keys(labels, kind){ var ks=Object.keys(labels||{}), R=RE[kind]; if(!R) return null; var xk=ks.find(function(k){ return R[0].test(k.trim()); }), yk=ks.find(function(k){ return R[1].test(k.trim()); }); return xk&&yk?[xk, yk]:null; }
  function read(e){ var k=kindOf(e), L=(e&&e.labels)||{}, K=k?keys(L, k):null; if(!K) return null; var x=parseFloat(L[K[0]]), y=parseFloat(L[K[1]]); return isFinite(x)&&isFinite(y)?{x:cl(x), y:cl(y)}:null; }
  function write(labels, kind, x, y, away, resolve){ var K=keys(labels, kind), b=kind==='to'?'TOs':'Source', s=away?'_away':'', g=resolve||function(n){ return n; };
    if(!K) K=[g('X-'+b+s), g('Y-'+b+s)]; labels[K[0]]=String(r1(cl(x))); labels[K[1]]=String(r1(cl(y))); return K; }
  // ── THE 40 m ARC TO THE END LINE (2027 trial, Barry 1 Jan 2027) ──
  // For the 2027 pre-season competitions and the start of the League the two-point arc runs on to the END LINE instead of
  // stopping at the 20 m line. It is a TRIAL: it may be dropped. So it is ONE rule, by the game's date, that every pitch
  // drawing asks: a game dated ARC_EXT.from or later (and, once the trial ends, no later than ARC_EXT.to) is drawn with
  // the longer arc; every other game keeps the arc it was played with. To END the trial: set `to` to its last day.
  // A game with no date is read as played today. ONLY THE LINES CHANGE: a stored spot is not moved, the two-point test
  // was already "more than 40 m from the middle of the goal line", and the kickout rule (and its chart's zones) is as it was.
  var ARC_EXT={from:'2027-01-01', to:''};
  // a stored date is YYYY-MM-DD (date boxes) or, in some older games, D/M/YYYY — both are read (as analysis.html ssIsoDate)
  function isoOf(v){ var t=String(v==null?'':v).trim(), m=/^(\d{4})-(\d{2})-(\d{2})/.exec(t); if(m) return m[1]+'-'+m[2]+'-'+m[3];
    m=/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(t); return m?m[3]+'-'+(m[2].length<2?'0':'')+m[2]+'-'+(m[1].length<2?'0':'')+m[1]:''; }
  function arcExt(date){ var d=isoOf(date);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(d)){ var n=new Date(), z=function(v){ return (v<10?'0':'')+v; }; d=n.getFullYear()+'-'+z(n.getMonth()+1)+'-'+z(n.getDate()); }
    return d>=ARC_EXT.from&&(!ARC_EXT.to||d<=ARC_EXT.to); }
  function art(o){ o=o||{}; var W='rgba(255,255,255,.92)', f=function(n){ return (+n).toFixed(2); }, c=WID/2, s='';
    for(var i=0;i<10;i++) s+='<rect x="'+f(i*LEN/10)+'" y="0" width="'+f(LEN/10)+'" height="'+WID+'" fill="'+(i%2?'#2e7a24':'#35862a')+'"/>';
    if(o.thirds) s+='<rect x="0" y="0" width="45" height="'+WID+'" fill="#000" fill-opacity=".10"/><rect x="'+(LEN-45)+'" y="0" width="45" height="'+WID+'" fill="#fff" fill-opacity=".07"/>';
    var ln=function(x, dash, w){ return '<line x1="'+x+'" y1="0" x2="'+x+'" y2="'+WID+'" stroke="'+W+'" stroke-width="'+(w||.5)+'"'+(dash?' stroke-dasharray="2.4 1.8"':'')+'/>'; };
    s+='<rect x="0" y="0" width="'+LEN+'" height="'+WID+'" fill="none" stroke="'+W+'" stroke-width=".8"/>';
    [13,20,45,65].forEach(function(m){ s+=ln(m)+ln(LEN-m); }); s+=ln(LEN/2, true, .7);
    [0,1].forEach(function(e){ var gx=e?LEN:0, d=e?-1:1, x=function(m){ return gx+d*m; }, bx=function(m, w){ return e?gx-m:gx; };
      s+='<rect x="'+bx(4.5)+'" y="'+f(c-7)+'" width="4.5" height="14" fill="none" stroke="'+W+'" stroke-width=".5"/>'
        +'<rect x="'+bx(13)+'" y="'+f(c-9.5)+'" width="13" height="19" fill="none" stroke="'+W+'" stroke-width=".5"/>'
        +'<circle cx="'+x(11)+'" cy="'+c+'" r=".5" fill="'+W+'"/>'
        +'<path d="M '+x(20)+' '+f(c-13)+' A 13 13 0 0 '+(e?0:1)+' '+x(20)+' '+f(c+13)+'" fill="none" stroke="'+W+'" stroke-width=".5"/>';
      var a0=o.ext?0:20, h=Math.sqrt(40*40-a0*a0); if(h<=c) s+='<path d="M '+x(a0)+' '+f(c-h)+' A 40 40 0 0 '+(e?0:1)+' '+x(a0)+' '+f(c+h)+'" fill="none" stroke="'+W+'" stroke-width=".6"/>';   // 40 m arc: from the 20 m line, or (o.ext, the 2027 trial) from the end line
      s+='<line x1="'+gx+'" y1="'+f(c-3.25)+'" x2="'+gx+'" y2="'+f(c+3.25)+'" stroke="#fff" stroke-width="1.6"/>'; });
    return s; }
  // ── a kickout source: the kickout's landing ──
  var UP=function(v){ return String(v==null?'':v).toUpperCase().trim(); }, tOf=function(e){ return e.start!=null?+e.start:(+e.driveT||0); };
  var lab=function(e, re){ var L=(e&&e.labels)||{}, k=Object.keys(L).find(function(k){ return re.test(k.trim()); }); return k?UP(L[k]):''; };
  function isKo(e){ return /(^|\s)(KO|KICKOUT)\s*$/i.test(String((e&&e.code)||'')); }
  function koKind(row){ var v=lab(row, /^(score source outcomes|shot source outcomes|source)$/i)||UP(row&&row.outcome);
    return /\bOWN\s+(KICK\s*OUT|KO)S?\b/.test(v)?'own':/\bOPP(OSITION)?\s+(KICK\s*OUT|KO)S?\b/.test(v)?'opp':null; }
  // did the kicking team win it? true / false / null (no outcome) — as cohesion-sources.js ssKoKickerWon reads it
  function koWon(e, kicker, other){ var K=lab(e, /^kickout outcomes?$/i)||UP(e.outcome); if(!K) return null;
    if(other&&(K===other||K.indexOf(other+' ')===0)) return false; if(kicker&&(K===kicker||K.indexOf(kicker+' ')===0)) return true;
    return K.indexOf('RT ')>=0?false:K.indexOf('KT ')>=0?true:(K.indexOf('WON')>=0&&K.indexOf('LOST')<0); }
  function landing(e, conv){ var x=null, y=null, L=(e&&e.labels)||{};
    if(e.x!=null&&e.y!=null){ x=+e.x; y=+e.y; }
    else { var ks=Object.keys(L); for(var i=0;i<ks.length;i++){ var m=/^x([-_ ].*)$/i.exec(ks[i]); if(!m) continue;
        var yk=ks.find(function(k2){ return /^y/i.test(k2)&&k2.slice(1).toLowerCase()===m[1].toLowerCase(); }); if(!yk) continue;
        var a=parseFloat(L[ks[i]]), b=parseFloat(L[yk]); if(isFinite(a)&&isFinite(b)){ if(conv==='sportscode_rot'){ x=100-b; y=100-a; } else { x=a; y=b; } } break; } }
    if(x==null||!isFinite(x)||!isFinite(y)) return null;
    return {x:r1(cl(100-x)), y:r1(cl(y*1.37/LEN*100))}; }   // the kickout chart (kicking goal at the top, Y = % of 137 m) → the kicker's frame
  function koSrc(row, events, meta, opts){
    if(!row||kindOf(row)!=='src'||!meta) return null; var kind=koKind(row); if(!kind) return null;
    var H=UP(meta.homeTeam), A=UP(meta.awayTeam), T=UP(row.team); if(!T||(T!==H&&T!==A)) return null;
    var O=T===H?A:H, kicker=kind==='own'?T:O, t=tOf(row)+5, end=row.end!=null?+row.end:t, last=null, next=null;
    (events||[]).forEach(function(e){ if(!e||e===row||e.half!==row.half||!isKo(e)) return; var te=UP(e.team); if(te!==H&&te!==A) return; var q=tOf(e);
      if(q<=t){ if(!last||q>=tOf(last)) last=e; } else if(q<=t+10&&q<end){ if(!next||q<tOf(next)) next=e; } });
    var fits=function(k){ if(!k||UP(k.team)!==kicker) return false; var w=koWon(k, kicker, kicker===H?A:H); return w==null||w===(kind==='own'); };
    var k=fits(last)?last:fits(next)?next:null; if(!k) return null;
    var p=landing(k, opts&&opts.conv); if(p&&kicker!==T) p={x:r1(100-p.x), y:r1(100-p.y)};   // the other team's kickout, seen from the shooting team's end
    return {ko:k, spot:p}; }
  function srcSpot(row, events, meta, opts){ var p=read(row); if(p) return {x:p.x, y:p.y, ko:false}; if(kindOf(row)!=='src') return null;
    var k=koSrc(row, events, meta, opts); return k&&k.spot?{x:k.spot.x, y:k.spot.y, ko:true}:null; }
  // ── a turnover source: the turnover's spot (Dec 2026, Barry) ──
  // A SHOT SOURCE / SCORE SOURCE row that says FORCED TURNOVER / UNFORCED TURNOVER came from the OTHER team's turnover
  // (a TOs row = that team lost the ball). Its turnover is the other team's last one before it in the half (the row may
  // start up to 5 s before it; failing that, the one that starts within the row's first 15 s) — and they are PAIRED only
  // when no other kickout or turnover, of either team, lies between the two. One that is not is never guessed.
  //   toSrc(row, events, meta) → null (not a turnover source) | {to|null, paired, why:''|'none'|'between', spot|null
  //   (the turnover's spot seen from the SHOOTING team's end; null = not located or not paired), type (the turnover's:
  //   'FORCED'|'UNFORCED'|''), differs (the row says the other type)}
  function toKind(row){ var v=lab(row, /^(score source outcomes|shot source outcomes|source)$/i)||UP(row&&row.outcome);
    return /\bUNFORCED\s+(TURNOVER|TO)S?\b/.test(v)?'UNFORCED':/\bFORCED\s+(TURNOVER|TO)S?\b/.test(v)?'FORCED':/\bTURNOVERS?\b/.test(v)?'ANY':null; }
  function toType(e){ var t=lab(e, /^turnover type$/i); if(t==='FORCED'||t==='UNFORCED') return t;
    var o=lab(e, /^turnover reason$/i)||lab(e, /^turnover outcomes?$/i)||UP(e&&e.outcome);
    if(/^UNFORCED/.test(o)) return 'UNFORCED'; if(/^FORCED/.test(o)) return 'FORCED';
    return /^(TACKLE|INTERCEPTION|BLOCK|KICKOUT LOST)$/.test(o)?'FORCED':/^(HANDLING|KICK PASS ASTRAY|HAND PASS ASTRAY|OVERCARRY|SHOT ATTEMPT|FREE AGAINST)$/.test(o)?'UNFORCED':''; }
  function toSrc(row, events, meta){
    if(!row||kindOf(row)!=='src'||!meta) return null; var kind=toKind(row); if(!kind) return null;
    var H=UP(meta.homeTeam), A=UP(meta.awayTeam), T=UP(row.team); if(!T||(T!==H&&T!==A)) return null;
    var O=T===H?A:H, t0=tOf(row), t=t0+5, end=row.end!=null?+row.end:t, last=null, next=null, poss=[];
    (events||[]).forEach(function(e){ if(!e||e===row||e.playerRow||e.half!==row.half) return; var isTo=kindOf(e)==='to'; if(!isTo&&!isKo(e)) return;
      var te=UP(e.team); if(te!==H&&te!==A) return; poss.push(e); if(!isTo||te!==O) return; var q=tOf(e);
      if(q<=t){ if(!last||q>=tOf(last)) last=e; } else if(q<=t+10&&q<end){ if(!next||q<tOf(next)) next=e; } });
    var k=last||next; if(!k) return {to:null, paired:false, why:'none', spot:null, type:'', differs:false};
    var qk=tOf(k), between=poss.some(function(e){ var q=tOf(e); return e!==k&&q>qk&&q<t0; });
    var ty=toType(k), differs=!!(ty&&kind!=='ANY'&&ty!==kind);
    if(between) return {to:k, paired:false, why:'between', spot:null, type:ty, differs:differs};
    var p=read(k); if(p) p={x:r1(100-p.x), y:r1(100-p.y)};   // lost there by the other team, seen from the shooting team's end
    return {to:k, paired:true, why:'', spot:p, type:ty, differs:differs}; }
  // the kickout chart's stored pair (canonical: X as the chart is seen, Y = % of 137 m from the kicking goal) ⇄ the kicker's full-pitch frame
  function koFull(px, py){ return {x:r1(cl(100-px)), y:r1(cl(py*1.37/LEN*100))}; }
  function koChart(p){ return {x:r1(cl(100-p.x)), y:r1(cl(p.y*LEN/137))}; }
  // READING SCREENS (Barry, 2 Jan 2027): every screen follows the game's date. arcExtFor takes a date, a game ({date}) or a
  // list of either, and goes by the NEWEST date in it (a season view that mixes 2026 and 2027 games draws the 2027 pitch);
  // nothing dated in it = today's date, as arcExt.
  function arcExtFor(x){ var L=Array.isArray(x)?x:[x], best='';
    L.forEach(function(v){ var d=isoOf(v&&typeof v==='object'?v.date:v); if(d>best) best=d; });
    return arcExt(best); }
  var api={arcExt:arcExt, arcExtFor:arcExtFor, ARC_EXT:ARC_EXT, koLanding:landing, koFull:koFull, koChart:koChart, koSrc:koSrc, toSrc:toSrc, srcSpot:srcSpot, LEN:LEN, WID:WID, L45:L45, F45:F45, art:art, thirdOf:thirdOf, fromScreen:fromScreen, toScreen:toScreen, kindOf:kindOf, read:read, write:write, metres:function(y){ return Math.round(cl(y)*LEN/100); }};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  root.cohFullPitch=api;
})(typeof window!=='undefined'?window:globalThis);
