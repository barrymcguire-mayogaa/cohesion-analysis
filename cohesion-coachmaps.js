/* COHESION — the coaches' dashboard MAPS (coach.html): the shot map drawn for one team, the other, or both, every outcome
 * in its own colour. The pitch is the Match Dashboard's own true-scale shot map — the block between the two marker
 * comments is copied VERBATIM from cohesion-graphics.js (test_coach_dash.js checks the copies are identical), so a spot
 * is plotted exactly where the Dashboard and Code Room plot it: (X, Y × 0.75) in a 100 × 75 box, goal at the top.
 *
 *   cohCoachMaps.OUTCOMES                      the known outcomes, in order, with their colours
 *   cohCoachMaps.colourOf(outcome)             -> the marker colour (an outcome not in the list: grey)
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
function shotPitchArt(){
  const W='rgba(255,255,255,.92)', f=n=>(+n.toFixed(2)), x0=1.2, x1=98.8, y0=shotMY(0);
  const ln=m=>'<line x1="'+x0+'" y1="'+f(shotMY(m))+'" x2="'+x1+'" y2="'+f(shotMY(m))+'" stroke="'+W+'" stroke-width=".8"/>';
  const curve=(c,r,w)=>'<path d="M '+shotLocus(c,r,20).map(p=>p[0]+' '+p[1]).join(' L ')+'" fill="none" stroke="'+W+'" stroke-width="'+w+'"/>';
  const bands=[[1.2,7.15],[8.35,7.15],[15.5,7.4],[22.9,7.28],[30.17,7.28],[37.45,7.28],[44.73,7.28],[52,7.4],[59.4,7.4],[66.8,3.5],[70.3,3.5]];   // the mowing stripes, as they were
  let s=bands.map((b,i)=>'<rect x="'+x0+'" y="'+b[0].toFixed(2)+'" width="'+f(x1-x0)+'" height="'+b[1].toFixed(2)+'" fill="'+(i%2?'#2e7a24':'#35862a')+'"/>').join('');
  s+='<rect x="'+x0+'" y="'+y0+'" width="'+f(x1-x0)+'" height="72.6" fill="none" stroke="'+W+'" stroke-width="1"/>'
    +'<line x1="'+f(shotMX(-9.5))+'" y1="'+y0+'" x2="'+f(shotMX(-9.5))+'" y2="'+f(shotMY(13))+'" stroke="'+W+'" stroke-width=".8"/>'      // large rectangle: 19 m x 13 m
    +'<line x1="'+f(shotMX(9.5))+'" y1="'+y0+'" x2="'+f(shotMX(9.5))+'" y2="'+f(shotMY(13))+'" stroke="'+W+'" stroke-width=".8"/>'
    +'<rect x="'+f(shotMX(-7))+'" y="'+y0+'" width="'+f(14/SHOT_M_PER_X)+'" height="'+f(shotMY(4.5)-y0)+'" fill="none" stroke="'+W+'" stroke-width=".8"/>'   // small rectangle: 14 m x 4.5 m
    +'<circle cx="50" cy="'+f(shotMY(11))+'" r=".7" fill="'+W+'"/>'                                                                     // penalty spot: 11 m
    +ln(13)+ln(20)
    +curve(20, 13, .9)                                                                                                                   // the D: 13 m from the middle of the 20 m line
    +curve(0, SHOT_ARC_M, 1)                                                                                                             // 40 m arc, centred on the goal, from the 20 m line
    +ln(45);
  // the TWO-POINT AREA: beyond the 40 m arc (from the 20 m line out), lightly shaded (after the border, which stays exactly as it was) — the pitch from the 20 m line down
  // with the arc's inside cut out (even-odd)
  { const arcP=shotLocus(0, SHOT_ARC_M, 20), yb=f(y0+72.6), y20=f(shotMY(20));
    s+='<path d="M'+x0+' '+y20+'H'+x1+'V'+yb+'H'+x0+'Z M'+arcP.map(p=>p[0]+' '+p[1]).join(' L ')+'Z" fill="#ffffff" fill-opacity=".09" fill-rule="evenodd"/>'
      +'<text x="'+f(x0+1.6)+'" y="'+f(y0+70.6)+'" font-size="2.6" font-weight="700" fill="#ffffff" fill-opacity=".55" font-family="Barlow Condensed,sans-serif" letter-spacing=".2">2-POINT AREA</text>'; }
  return s;
}
// ── end shot map geometry ──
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
    return '<svg id="shotSvg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 '+SHOT_VB_H+'" style="width:100%;height:100%;background:#256e17;border-radius:10px;display:block">'+shotPitchArt()+'<g id="shotMarks">'+marks+'</g></svg>'; }
  root.cohCoachMaps={OUTCOMES:OUTCOMES, keyOf:keyOf, colourOf:colourOf, nameOf:nameOf, glyph:glyph, shotSvg:shotSvg, shotMY:shotMY, shotMX:shotMX};
})(typeof window!=='undefined'?window:globalThis);
