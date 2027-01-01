/* COHESION — the coaches' dashboard MAPS (coach.html): the shot map drawn for one team, the other, or both, every outcome
 * in its own colour. The pitch is the Match Dashboard's own true-scale shot map — the block between the two marker
 * comments is copied VERBATIM from cohesion-graphics.js (test_coach_dash.js checks the copies are identical), so a spot
 * is plotted exactly where the Dashboard and Code Room plot it: (X, Y × 0.75) in a 100 × 75 box, goal at the top.
 *
 *   cohCoachMaps.OUTCOMES                      the known outcomes, in order, with their colours
 *   cohCoachMaps.colourOf(outcome)             -> the marker colour (an outcome not in the list: grey)
 *   cohCoachMaps.koSvg(kickouts, {ring(ko)})   -> the kickout landing map (the Dashboard's kickout chart geometry, copied verbatim
 *                                                 too): green = kept by the kicking team, red = lost
 *   cohCoachMaps.shotSvg(shots, {ring(shot)})  -> the <svg>: circle = open play, square = dead ball; ring() gives the
 *                                                 outline colour (the team's, when both teams are shown)
 */
(function(root){
  'use strict';
// ── Shot map geometry: TRUE scale (shared verbatim by code-room.html and cohesion-graphics.js —
// test_shotmap_scale.js checks the two copies are identical) ──
// The attacking half, goal at the top, in a 100 x 75 box. The goal line and the 13, 20 and
// 45 m lines are exactly where the picture has always had them (y = 1.2, 15.5, 22.9, 52), and
// so are the touchlines (1.2 / 98.8). Everything else is drawn to measure on the scale the xP
// model reads a position with (cohesion-xp.js): across, 0.878 m per X unit either side of
// x = 50; down, straight-line between those four lines. Large rectangle 19 m wide to the 13 m
// line, small rectangle 14 x 4.5 m, penalty spot 11 m, the D = 13 m from the middle of the
// 20 m line, the arc = 40 m from the middle of the goal line, drawn beyond the 20 m line (it
// meets it 34.64 m either side). The down scale changes at each line, so the two curves are
// sampled points, not SVG arcs.
// STORED POSITIONS ARE NOT TOUCHED: a shot is X = % across, Y = % down this box, plotted at
// (X, Y x 0.75) as before. Only the white lines moved.
const SHOT_VB_H=75, SHOT_M_PER_X=0.878, SHOT_ARC_M=40;
const SHOT_LINES=[[0,1.2],[13,15.5],[20,22.9],[45,52]];   // [metres from the goal line, viewBox y]
function shotMX(m){ return 50+m/SHOT_M_PER_X; }                             // metres right of the goal's centre -> viewBox x
function shotMY(m){ const A=SHOT_LINES; let i=0; while(i<A.length-2&&m>A[i+1][0]) i++;   // metres from the goal line -> viewBox y
  return A[i][1]+(m-A[i][0])*(A[i+1][1]-A[i][1])/(A[i+1][0]-A[i][0]); }
function shotLabelY(m){ return shotMY(m)*100/SHOT_VB_H; }                   // metres from the goal line -> stored Y (% down the box)
// the points r metres from the spot cDepth metres out on the centre line, no nearer the goal than `from`: [[x,y],…] left to right
function shotLocus(cDepth, r, from){ const pts=[];
  for(let a=-90;a<=90;a++){ const lat=r*Math.sin(a*Math.PI/180), d=cDepth+r*Math.cos(a*Math.PI/180); if(d>=from-1e-9) pts.push([+shotMX(lat).toFixed(2), +shotMY(d).toFixed(2)]); }
  return pts; }
function shotPitchArt(ext){   // ext = the 40 m arc, and the two-point area, run to the end line (2027 trial — cohFullPitch.arcExt)
  const from=ext?0:20;
  const W='rgba(255,255,255,.92)', f=n=>(+n.toFixed(2)), x0=1.2, x1=98.8, y0=shotMY(0);
  const ln=m=>'<line x1="'+x0+'" y1="'+f(shotMY(m))+'" x2="'+x1+'" y2="'+f(shotMY(m))+'" stroke="'+W+'" stroke-width=".8"/>';
  const curve=(c,r,w,fr)=>'<path d="M '+shotLocus(c,r,fr==null?20:fr).map(p=>p[0]+' '+p[1]).join(' L ')+'" fill="none" stroke="'+W+'" stroke-width="'+w+'"/>';
  const bands=[[1.2,7.15],[8.35,7.15],[15.5,7.4],[22.9,7.28],[30.17,7.28],[37.45,7.28],[44.73,7.28],[52,7.4],[59.4,7.4],[66.8,3.5],[70.3,3.5]];   // the mowing stripes, as they were
  let s=bands.map((b,i)=>'<rect x="'+x0+'" y="'+b[0].toFixed(2)+'" width="'+f(x1-x0)+'" height="'+b[1].toFixed(2)+'" fill="'+(i%2?'#2e7a24':'#35862a')+'"/>').join('');
  s+='<rect x="'+x0+'" y="'+y0+'" width="'+f(x1-x0)+'" height="72.6" fill="none" stroke="'+W+'" stroke-width="1"/>'
    +'<line x1="'+f(shotMX(-9.5))+'" y1="'+y0+'" x2="'+f(shotMX(-9.5))+'" y2="'+f(shotMY(13))+'" stroke="'+W+'" stroke-width=".8"/>'      // large rectangle: 19 m x 13 m
    +'<line x1="'+f(shotMX(9.5))+'" y1="'+y0+'" x2="'+f(shotMX(9.5))+'" y2="'+f(shotMY(13))+'" stroke="'+W+'" stroke-width=".8"/>'
    +'<rect x="'+f(shotMX(-7))+'" y="'+y0+'" width="'+f(14/SHOT_M_PER_X)+'" height="'+f(shotMY(4.5)-y0)+'" fill="none" stroke="'+W+'" stroke-width=".8"/>'   // small rectangle: 14 m x 4.5 m
    +'<circle cx="50" cy="'+f(shotMY(11))+'" r=".7" fill="'+W+'"/>'                                                                     // penalty spot: 11 m
    +ln(13)+ln(20)
    +curve(20, 13, .9)                                                                                                                   // the D: 13 m from the middle of the 20 m line
    +curve(0, SHOT_ARC_M, 1, from)                                                                                                       // 40 m arc, centred on the goal, from the 20 m line (ext: from the end line)
    +ln(45);
  // the TWO-POINT AREA: beyond the 40 m arc (from the 20 m line out), lightly shaded (after the border, which stays exactly as it was) — the pitch from the 20 m line down
  // with the arc's inside cut out (even-odd)
  // (ext: the pitch from the END line down, so the strips by each touchline inside the 20 m line are shaded too)
  { const arcP=shotLocus(0, SHOT_ARC_M, from), yb=f(y0+72.6), y20=f(shotMY(from));
    s+='<path d="M'+x0+' '+y20+'H'+x1+'V'+yb+'H'+x0+'Z M'+arcP.map(p=>p[0]+' '+p[1]).join(' L ')+'Z" fill="#ffffff" fill-opacity=".09" fill-rule="evenodd"/>'
      +'<text x="'+f(x0+1.6)+'" y="'+f(y0+70.6)+'" font-size="2.6" font-weight="700" fill="#ffffff" fill-opacity=".55" font-family="Barlow Condensed,sans-serif" letter-spacing=".2">2-POINT AREA</text>'; }
  return s;
}
// ── end shot map geometry ──
// ── Kickout chart geometry: TRUE metric scale (shared verbatim by code-room.html and
// cohesion-graphics.js — test_ko_scale.js checks the two copies are identical) ──
// The chart shows the kicking goal line (top) to the far 45 m line (bottom), 84 m wide,
// drawn as a 140 m pitch (KO_DRAW_M): 13, 20, 45 and 65 m, then halfway (dashed) at 70 m,
// the far 65 at 75 m — the two 65s sit 5 m either side of halfway — and the far 45 at
// 95 m, the bottom edge (KO_VIEW_M). 100-wide viewBox, 1.2 margin.
// STORED POSITIONS: Y-KOs is "% of 137 from the kicking goal", i.e. metres = Y x 1.37.
// KO_UNIT_M = 137 is that UNIT — it is not the length of the drawn pitch, and it must not
// change (every stored kickout, length band and zone depends on it). A kickout plots at
// its stored metres on this picture; nothing is converted.
// KO_KY is the scale the chart has always had (86.6 units for 92 m), so everything from
// the goal line to the near 65 is exactly where it was; the box is simply 3 m taller.
const KO_PM=1.2, KO_VIEW_M=95, KO_UNIT_M=137, KO_DRAW_M=140, KO_WIDTH_M=84;
const KO_KY=86.6/92, KO_KX=(100-2*KO_PM)/KO_WIDTH_M;   // viewBox units per metre, down / across
const KO_VB_H=+(2*KO_PM+KO_VIEW_M*KO_KY).toFixed(2);   // viewBox height (91.82)
function koMY(m){ return KO_PM+m*KO_KY; }                                   // metres from the kicking goal -> viewBox y
function koMX(m){ return KO_PM+m*KO_KX; }                                   // metres from the left touchline -> viewBox x
function koPlotY(y){ return koMY(Math.max(0, Math.min(KO_VIEW_M, y*KO_UNIT_M/100))); }   // stored Y -> viewBox y (clamped to the view)
function koLabelToView(y){ return koPlotY(y)/KO_VB_H*100; }                 // stored Y -> % down the drawn chart
function koViewToLabel(v){ return Math.max(0, Math.min(KO_VIEW_M, (v*KO_VB_H/100-KO_PM)/KO_KY))*100/KO_UNIT_M; }   // % down the drawn chart -> stored Y
function koPitchArt(ext){   // ext = the 40 m arc runs to the end line (2027 trial — cohFullPitch.arcExt); the zones and the kickout rule are as they were
  const W='rgba(255,255,255,.92)', f=n=>(+n.toFixed(2)), c=KO_WIDTH_M/2, x0=KO_PM, x1=100-KO_PM, y0=koMY(0), y20=f(koMY(20));
  const ln=(m,o)=>'<line x1="'+x0+'" y1="'+f(koMY(m))+'" x2="'+x1+'" y2="'+f(koMY(m))+'" stroke="'+W+'" stroke-width="'+((o&&o.w)||.8)+'"'+(o&&o.dash?' stroke-dasharray="3.2,2.4"':'')+'/>';
  const arc=(r,half,w,y)=>'<path d="M '+f(koMX(c-half))+' '+(y==null?y20:y)+' A '+f(r*KO_KX)+' '+f(r*KO_KY)+' 0 0 0 '+f(koMX(c+half))+' '+(y==null?y20:y)+'" fill="none" stroke="'+W+'" stroke-width="'+w+'"/>';
  let s=''; const band=KO_VIEW_M*KO_KY/9;
  for(let i=0;i<9;i++) s+='<rect x="'+x0+'" y="'+f(y0+i*band)+'" width="'+f(x1-x0)+'" height="'+f(band)+'" fill="'+(i%2?'#2e7a24':'#35862a')+'"/>';
  s+='<rect x="'+x0+'" y="'+y0+'" width="'+f(x1-x0)+'" height="'+f(KO_VIEW_M*KO_KY)+'" fill="none" stroke="'+W+'" stroke-width="1"/>'
    +'<line x1="'+f(koMX(c-9.5))+'" y1="'+y0+'" x2="'+f(koMX(c-9.5))+'" y2="'+f(koMY(13))+'" stroke="'+W+'" stroke-width=".8"/>'      // large rectangle: 19 m x 13 m
    +'<line x1="'+f(koMX(c+9.5))+'" y1="'+y0+'" x2="'+f(koMX(c+9.5))+'" y2="'+f(koMY(13))+'" stroke="'+W+'" stroke-width=".8"/>'
    +'<rect x="'+f(koMX(c-7))+'" y="'+y0+'" width="'+f(14*KO_KX)+'" height="'+f(4.5*KO_KY)+'" fill="none" stroke="'+W+'" stroke-width=".8"/>'   // small rectangle: 14 m x 4.5 m
    +'<circle cx="'+f(koMX(c))+'" cy="'+f(koMY(11))+'" r=".7" fill="'+W+'"/>'                                                        // penalty spot: 11 m
    +ln(13)+ln(20)
    +arc(13, 13, .9)                                                                                                                  // the D: 13 m radius on the 20 m line
    +(ext?arc(40, 40, 1, y0):arc(40, Math.sqrt(40*40-20*20), 1))                                                                      // 40 m arc, centred on the goal, from the 20 m line (ext: from the end line)
    +ln(45)+ln(65)+ln(KO_DRAW_M/2, {w:1, dash:true})+ln(KO_DRAW_M-65);   // near 65, halfway 70 (dashed), far 65 at 75
  return s;
}
// ── end kickout chart geometry ──
  var OUTCOMES=[['1 POINT','#ffffff','1 point'],['2 POINT','#f97316','2 point'],['GOAL','#ffd700','Goal'],['WIDE','#ef4444','Wide'],['SHORT','#f472b6','Short'],['BLOCKED','#a855f7','Blocked'],
    ['SAVE','#38bdf8','Saved'],['WOODWORK','#8b5a2b','Woodwork'],['45','#14b8a6','45']];
  function keyOf(o){ o=String(o||'').toUpperCase().trim(); if(/^SAVE/.test(o)) return 'SAVE'; if(/WOODWORK|POST|CROSSBAR/.test(o)) return 'WOODWORK'; if(/^.?45$/.test(o)) return '45'; return o; }
  function colourOf(o){ var k=keyOf(o); for(var i=0;i<OUTCOMES.length;i++) if(OUTCOMES[i][0]===k) return OUTCOMES[i][1]; return '#9ca3af'; }
  function nameOf(o){ var k=keyOf(o); for(var i=0;i<OUTCOMES.length;i++) if(OUTCOMES[i][0]===k) return OUTCOMES[i][2]; return String(o||'').toLowerCase().replace(/\b[a-z]/g,function(c){ return c.toUpperCase(); }); }
  function glyph(x, y, deadball, fill, ring, r, sw){ r=r||1.25; sw=sw||.45;
    return deadball?'<rect x="'+(x-r*.92).toFixed(2)+'" y="'+(y-r*.92).toFixed(2)+'" width="'+(r*1.84).toFixed(2)+'" height="'+(r*1.84).toFixed(2)+'" fill="'+fill+'" stroke="'+ring+'" stroke-width="'+sw+'"/>'
                   :'<circle cx="'+x.toFixed(2)+'" cy="'+y.toFixed(2)+'" r="'+r+'" fill="'+fill+'" stroke="'+ring+'" stroke-width="'+sw+'"/>'; }
  function shotSvg(shots, o){ o=o||{};
    var marks=(shots||[]).filter(function(s){ return s.x!=null&&s.y!=null; }).map(function(s){ var ring=o.ring?o.ring(s):'#111';
      return '<g class="shot" data-id="'+String(s.id).replace(/"/g,'')+'" style="cursor:pointer">'+glyph(+s.x, +s.y*0.75, s.deadball, colourOf(s.outcome), ring, 1.25, o.ring?.6:.4)+'</g>'; }).join('');
    return '<svg id="shotSvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 '+SHOT_VB_H+'" style="width:100%;height:100%;background:#256e17;border-radius:10px;display:block">'+shotPitchArt(!!o.ext)+'<g id="shotMarks">'+marks+'</g></svg>'; }
  // 🥅 the kickout landing map: green = the kicking team kept it, red = lost it. The kicking goal is at the top; a landing
  // past the far 45 sits on the bottom edge (the chart's own rule). The faint dashed lines are the thirds of the width.
  var KO_WON='#22c55e', KO_LOST='#ef4444';
  function koSvg(kos, o){ o=o||{}; var f=function(n){ return (+n).toFixed(2); }, y0=koMY(0), y1=koMY(KO_VIEW_M);
    var guide=[33.3,66.7].map(function(x){ return '<line x1="'+x+'" y1="'+f(y0)+'" x2="'+x+'" y2="'+f(y1)+'" stroke="rgba(255,255,255,.3)" stroke-width=".35" stroke-dasharray="1.2 1.4"/>'; }).join('');
    var marks=(kos||[]).filter(function(k){ return k.x!=null&&k.y!=null; }).map(function(k){ var ring=o.ring?o.ring(k):'#111';
      return '<g class="shot ko" data-id="'+String(k.id).replace(/"/g,'')+'" style="cursor:pointer">'+glyph(+k.x, koPlotY(+k.y), false, k.won?KO_WON:KO_LOST, ring, 1.25, o.ring?.6:.4)+'</g>'; }).join('');
    return '<svg id="koSvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 '+KO_VB_H+'" style="width:100%;height:100%;background:#256e17;border-radius:10px;display:block">'+koPitchArt(!!o.ext)+guide+'<g id="koMarks">'+marks+'</g></svg>'; }
  // 🗺 the FULL pitch (cohesion-fullpitch.js): turnovers or sources, OUR team always attacking to the right — so a spot of
  // the other team (stored in its own frame) is turned round onto the same pitch. o.fill(item) / o.ring(item) / o.hollow(item).
  function fullSvg(items, o){ o=o||{}; var FP=root.cohFullPitch; if(!FP) return '';
    var marks=(items||[]).filter(function(k){ return k.x!=null&&k.y!=null; }).map(function(k){ var p=FP.toScreen(k.x, k.y, !k.ours), x=p.sx*FP.LEN/100, y=p.sy*FP.WID/100, fill=o.fill?o.fill(k):'#fff', ring=o.ring?o.ring(k):'#111', hol=o.hollow&&o.hollow(k);
      return '<g class="shot fp" data-id="'+String(k.id).replace(/"/g,'')+'" style="cursor:pointer">'+(o.square&&o.square(k)
        ?'<rect x="'+(x-1.7).toFixed(2)+'" y="'+(y-1.7).toFixed(2)+'" width="3.4" height="3.4" fill="'+(hol?'none':fill)+'" stroke="'+(hol?fill:ring)+'" stroke-width="'+(hol?1:.6)+'"/>'
        :'<circle cx="'+x.toFixed(2)+'" cy="'+y.toFixed(2)+'" r="1.9" fill="'+(hol?'rgba(0,0,0,.25)':fill)+'" stroke="'+(hol?fill:ring)+'" stroke-width="'+(hol?1:.6)+'"/>')+'</g>'; }).join('');
    var lab=o.label?'<text x="'+(FP.LEN/2)+'" y="6" text-anchor="middle" font-size="4.2" font-weight="800" fill="#fff" fill-opacity=".8" font-family="Barlow Condensed,sans-serif" letter-spacing=".4">'+o.label+'</text>':'';
    return '<svg id="'+(o.id||'fpSvg')+'" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+FP.LEN+' '+FP.WID+'" style="width:100%;height:100%;background:#256e17;border-radius:10px;display:block">'+FP.art({thirds:!!o.thirds, ext:!!o.ext})+lab+'<g id="'+(o.marks||'fpMarks')+'">'+marks+'</g></svg>'; }
  root.cohCoachMaps={fullSvg:fullSvg, KO_WON:KO_WON, KO_LOST:KO_LOST, koSvg:koSvg, KO_VB_H:KO_VB_H, OUTCOMES:OUTCOMES, keyOf:keyOf, colourOf:colourOf, nameOf:nameOf, glyph:glyph, shotSvg:shotSvg, shotMY:shotMY, shotMX:shotMX};
})(typeof window!=='undefined'?window:globalThis);
