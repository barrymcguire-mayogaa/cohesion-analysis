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
      var h=Math.sqrt(40*40-20*20); if(h<=c) s+='<path d="M '+x(20)+' '+f(c-h)+' A 40 40 0 0 '+(e?0:1)+' '+x(20)+' '+f(c+h)+'" fill="none" stroke="'+W+'" stroke-width=".6"/>';
      s+='<line x1="'+gx+'" y1="'+f(c-3.25)+'" x2="'+gx+'" y2="'+f(c+3.25)+'" stroke="#fff" stroke-width="1.6"/>'; });
    return s; }
  var api={LEN:LEN, WID:WID, L45:L45, F45:F45, art:art, thirdOf:thirdOf, fromScreen:fromScreen, toScreen:toScreen, kindOf:kindOf, read:read, write:write, metres:function(y){ return Math.round(cl(y)*LEN/100); }};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  root.cohFullPitch=api;
})(typeof window!=='undefined'?window:globalThis);
