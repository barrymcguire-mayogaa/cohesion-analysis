/* COHESION — Compare › BENCHMARK, the page (Barry, 12 Dec 2026). Laid out as his "County Benchmark 2026" page: pick a team,
 * tick the competitions, and see where it ranks among every team with enough games — kickouts, shots and scores off each
 * kickout, scoring, turnover scores — then the players. The counting is cohesion-benchmark.js.
 *
 * THE GAMES: the Library's games under the page's own filters (each counted from its events as they are NOW, so an edited
 * or re-uploaded XML is followed), plus the COMPARE-ONLY XMLs (cohesion-benchmark-import.js, the compareXml function).
 * One match is counted ONCE: a Library game wins over a Compare-only copy of the same match (same two teams,
 * competition and round) — so when a video is added and the match becomes a game, the game takes over by itself.
 *
 *   cohBmUI.mount(el, {games:()=>[meta…], loadBundles:async(games, statusEl)=>[{meta, events}], section:()=>'county',
 *                      authFetch, canUpload:()=>bool, crest:(TEAM)=>src|null, nameKey:(name)=>key, myTeam:()=>TEAM})
 *   cohBmUI.show() / cohBmUI.refresh()
 */
(function(root){
  'use strict';
  var B=function(){ return root.cohBenchmark; }, I=function(){ return root.cohBmImport; }, ENGINE=1;
  var esc=function(s){ return String(s==null?'':s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
  var nice=function(n){ return String(n||'').toLowerCase().replace(/(^|[\s\-'’])([a-zà-ÿ])/g, function(_, a, b){ return a+b.toUpperCase(); }); };
  var O=null, EL=null, XR=new Map(), ROWS=new Map();   // ROWS: Library game id → {n: events counted, row}
  var S={team:'', off:{}, minG:3, perGame:true, metric:'pts', pMin:3, q:'', show:25, open:{}, flip:{}, xml:null, xmlErr:'', canWrite:false, data:null, busy:false, msg:''};
  try{ var sv=JSON.parse(localStorage.getItem('coh_bm')||'{}'); ['team','minG','perGame','metric','pMin'].forEach(function(k){ if(sv[k]!=null) S[k]=sv[k]; }); if(sv.off) S.off=sv.off; }catch(_){}
  function save(){ try{ localStorage.setItem('coh_bm', JSON.stringify({team:S.team, minG:S.minG, perGame:S.perGame, metric:S.metric, pMin:S.pMin, off:S.off})); }catch(_){} }

  function css(){ if(document.getElementById('bmCss')) return; var st=document.createElement('style'); st.id='bmCss'; st.textContent=[
    '.bm{display:flex;flex-direction:column;gap:14px;margin-top:12px}.bm *{box-sizing:border-box}.bm h2,.bm h3{margin:0;font-family:"Barlow Condensed",sans-serif;text-transform:uppercase;letter-spacing:.03em}',
    '.bm-bar{display:flex;flex-wrap:wrap;gap:12px 18px;align-items:flex-end;background:var(--panel);border:1px solid var(--border);border-radius:14px;padding:14px}',
    '.bm-bar .fg{min-width:0}.bm-bar select,.bm-bar input[type=number],.bm-bar input[type=search]{background:var(--card);border:1px solid var(--border);border-radius:8px;color:var(--t1);font:600 14px Barlow,sans-serif;padding:8px 10px}',
    '.bm-bar input[type=number]{width:70px}.bm-status{font:600 13px Barlow,sans-serif;color:var(--t2)}',
    '.bm-hero{display:flex;gap:18px;align-items:center;flex-wrap:wrap}.bm-hero .bm-cr{width:84px;height:84px;object-fit:contain}.bm-hero .bm-cr.none{font-size:24px}.bm-hero h2{font-size:44px;font-weight:800;line-height:1;color:var(--t1)}.bm-eye{font:700 12px "Barlow Condensed",sans-serif;letter-spacing:.14em;color:var(--t3);text-transform:uppercase}',
    '.bm-facts{display:flex;flex-wrap:wrap;gap:8px 26px;margin-top:10px}.bm-facts div{display:flex;flex-direction:column}.bm-facts b{font:700 26px "Barlow Condensed",sans-serif;line-height:1;color:var(--t1)}.bm-facts span{font:600 11px "Barlow Condensed",sans-serif;letter-spacing:.1em;color:var(--t3);text-transform:uppercase}',
    '.bm-two{display:grid;grid-template-columns:1fr 1fr;gap:12px}.bm-box{background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:12px 14px;min-width:0}.bm-box h3{font-size:14px;letter-spacing:.12em;color:var(--t3);margin-bottom:8px}',
    '.bm-chips{display:flex;flex-wrap:wrap;gap:6px}.bm-chip{font:500 13px Barlow,sans-serif;padding:4px 9px;border-radius:999px;background:var(--card);border:1px solid var(--border);color:var(--t1);white-space:nowrap}.bm-chip b{font:700 14px "Barlow Condensed",sans-serif;margin-right:5px}',
    '.bm-chip.good b{color:var(--green)}.bm-chip.weak b{color:var(--red)}',
    '.bm details{background:var(--panel);border:1px solid var(--border);border-radius:12px}.bm summary{cursor:pointer;padding:12px 16px;font:700 14px "Barlow Condensed",sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--t2)}',
    '.bm-glist{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:4px 20px;padding:0 16px 14px;font:500 13px Barlow,sans-serif}.bm-glist div{display:flex;justify-content:space-between;gap:10px;border-bottom:1px solid var(--border);padding:4px 0;min-width:0}',
    '.bm-glist .gn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--t2)}.bm-glist .res{font:700 14px "Barlow Condensed",sans-serif;white-space:nowrap;color:var(--t1)}.bm-glist .W{color:var(--green)}.bm-glist .L{color:var(--red)}.bm-glist .D{color:var(--amber)}.bm-glist .src{color:var(--t3);font-size:11px;margin-left:6px}',
    '.bm-ph{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:baseline;justify-content:space-between;margin-top:8px}.bm-ph h2{font-size:28px;color:var(--t1)}.bm-ph p{margin:0;color:var(--t3);font:500 13px Barlow,sans-serif}',
    '.bm-g{background:var(--panel);border:1px solid var(--border);border-radius:12px;overflow:hidden}.bm-g>header{display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:center;padding:11px 16px;background:var(--card);border-bottom:1px solid var(--border)}',
    '.bm-g>header h3{font-size:19px;color:var(--t1)}.bm-g>header span{font:500 12px Barlow,sans-serif;color:var(--t3)}.bm-flip{background:var(--panel);border:1px solid var(--border);border-radius:999px;padding:5px 12px;cursor:pointer;font:700 12px "Barlow Condensed",sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--t1);margin-left:10px}',
    '.bm-flip[aria-pressed=true]{background:var(--accent);color:#04222f;border-color:var(--accent)}',
    '.bm-row{display:grid;grid-template-columns:minmax(150px,1.2fr) 92px 74px minmax(180px,2.2fr) 14px;gap:14px;align-items:center;padding:9px 16px;border:0;border-top:1px solid var(--border);cursor:pointer;width:100%;background:none;text-align:left;color:var(--t1);font:500 14px Barlow,sans-serif}',
    '.bm-g>header+.bm-row{border-top:0}.bm-row:hover{background:var(--card)}.bm-row .t{font-weight:600}.bm-row .d{font-size:12px;color:var(--t3)}',
    '.bm-len{display:inline-block;font:700 11px "Barlow Condensed",sans-serif;letter-spacing:.1em;text-transform:uppercase;padding:1px 6px;border-radius:4px;border:1px solid var(--border);color:var(--t2);margin-right:6px}',
    '.bm-val{font:700 26px "Barlow Condensed",sans-serif;text-align:right;line-height:1}.bm-val small{display:block;font:500 11px Barlow,sans-serif;color:var(--t3);margin-top:3px}',
    '.bm-rank{justify-self:start;font:700 15px "Barlow Condensed",sans-serif;padding:3px 9px;border-radius:6px;min-width:58px;text-align:center;border:1px solid var(--border);color:var(--t1)}',
    '.bm-rank.good{border-color:var(--green);box-shadow:inset 0 -3px 0 var(--green)}.bm-rank.mid{border-color:var(--amber);box-shadow:inset 0 -3px 0 var(--amber)}.bm-rank.weak{border-color:var(--red);box-shadow:inset 0 -3px 0 var(--red)}',
    '.bm-strip{position:relative;height:30px;min-width:0}.bm-strip .track{position:absolute;left:0;right:0;top:50%;height:2px;background:var(--border)}.bm-strip .ends{position:absolute;left:0;right:0;bottom:-4px;display:flex;justify-content:space-between;font:500 10px Barlow,sans-serif;color:var(--t3)}',
    '.bm-strip .dot{position:absolute;top:50%;width:9px;height:9px;margin:-4.5px 0 0 -4.5px;border-radius:50%;background:var(--t3);opacity:.75}.bm-strip .dot.me{width:16px;height:16px;margin:-8px 0 0 -8px;background:var(--accent);opacity:1;box-shadow:0 0 0 3px var(--panel),0 0 0 4px var(--accent);z-index:2}',
    '.bm-det{padding:6px 16px 16px;background:var(--bg)}.bm-bars{display:grid;grid-template-columns:26px 26px minmax(80px,150px) 1fr 64px;gap:4px 10px;align-items:center;font:500 13px Barlow,sans-serif;color:var(--t1)}.bm-bars>div{display:contents}',
    '.bm-bars .bar{height:12px;border-radius:3px;background:var(--border)}.bm-bars .me{font-weight:700}.bm-bars .me .bar{background:var(--accent)}.bm-bars .rk{color:var(--t3);text-align:right;font-family:"Barlow Condensed",sans-serif}.bm-bars .v{text-align:right;font:600 14px "Barlow Condensed",sans-serif}',
    '.bm-cr{width:22px;height:22px;object-fit:contain;flex:none}.bm-cr.none{display:inline-grid;place-items:center;border-radius:50%;background:var(--card);border:1px solid var(--border);font:800 8px "Barlow Condensed",sans-serif;color:var(--t2)}',
    '.bm-wrap{overflow-x:auto}.bm table{width:100%;border-collapse:collapse;font:500 14px Barlow,sans-serif;color:var(--t1)}.bm th{font:600 11px "Barlow Condensed",sans-serif;text-transform:uppercase;letter-spacing:.1em;color:var(--t3);text-align:left;padding:8px 10px;border-bottom:1px solid var(--border);white-space:nowrap}',
    '.bm td{padding:7px 10px;border-bottom:1px solid var(--border);white-space:nowrap}.bm td.n,.bm th.n{text-align:right}.bm td.big{font:700 18px "Barlow Condensed",sans-serif}.bm td.rk{color:var(--t3);font:600 14px "Barlow Condensed",sans-serif;width:40px}',
    '.bm tr.me td{background:color-mix(in srgb,var(--accent) 16%,transparent)}.bm tr.me td:first-child{box-shadow:inset 3px 0 0 var(--accent)}.bm .pn{display:flex;align-items:center;gap:8px}',
    '.bm table.hm th.hc{text-align:center;vertical-align:bottom;white-space:normal;min-width:74px;line-height:1.2}.bm table.hm th.hc em{display:block;font-style:normal;text-transform:none;letter-spacing:0;color:var(--red);font-size:10px}',
    '.bm table.hm td.hc{text-align:center;font:700 16px "Barlow Condensed",sans-serif;line-height:1.05}.bm table.hm td.hc small{display:block;font:500 10px Barlow,sans-serif;color:var(--t2)}.bm table.hm td.hc i{display:block;height:3px;border-radius:2px;margin:3px auto 0;width:70%}',
    '.bm-pg{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(0,1.1fr);gap:16px;align-items:start}.bm-more{display:block;width:100%;padding:10px;background:none;border:0;border-top:1px solid var(--border);color:var(--t2);cursor:pointer;font:700 13px "Barlow Condensed",sans-serif;letter-spacing:.08em;text-transform:uppercase}',
    '.bm-notes{border-top:1px solid var(--border);padding-top:14px;color:var(--t3);font:500 13px Barlow,sans-serif;display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px 28px}.bm-notes h3{font-size:14px;letter-spacing:.12em;color:var(--t2);margin-bottom:4px}.bm-notes p{margin:0 0 6px}',
    '.bm-empty{padding:18px;color:var(--t3);font:500 14px Barlow,sans-serif}.bm-x{background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:14px}.bm-x h3{font-size:17px;color:var(--t1);margin-bottom:4px}.bm-x p{margin:0 0 10px;color:var(--t3);font:500 13px Barlow,sans-serif}',
    '.bm-x table input{background:var(--card);border:1px solid var(--border);border-radius:6px;color:var(--t1);font:500 13px Barlow,sans-serif;padding:5px 7px;width:100%;min-width:90px}.bm-x table input[data-f=competition]{min-width:150px}.bm-x td.st{white-space:normal;font-size:12px;color:var(--t2);min-width:200px}.bm-x td.st.err{color:var(--red)}.bm-x td.st.ok{color:var(--green)}',
    '.bm-btn{background:var(--card);border:1px solid var(--border);border-radius:8px;color:var(--t1);font:700 13px "Barlow Condensed",sans-serif;letter-spacing:.06em;text-transform:uppercase;padding:9px 14px;cursor:pointer}.bm-btn.pri{background:var(--accent);border-color:var(--accent);color:#04222f}.bm-btn:disabled{opacity:.5;cursor:default}',
    '@media (max-width:820px){.bm-pg,.bm-two{grid-template-columns:1fr}.bm-row{grid-template-columns:minmax(0,1fr) 78px 64px 14px;gap:10px}.bm-row .bm-strip{grid-column:1/-1;grid-row:2}}'
  ].join('\n'); document.head.appendChild(st); }

  function crest(T, cls){ var src=null; try{ src=O.crest?O.crest(T):null; }catch(_){ src=null; } return src?'<img class="bm-cr '+(cls||'')+'" src="'+esc(src)+'" alt="">':'<span class="bm-cr none '+(cls||'')+'">'+esc(String(T).slice(0,3))+'</span>'; }
  function compOf(g){ return String(g.competition||'').trim()||'No competition'; }

  // ── the games: Library (live) + Compare-only (stored figures), one match once ────────────────────────────────────
  async function loadXml(){ S.xmlErr=''; try{ var j=await O.authFetch('compareXml', {action:'list', section:O.section()}); S.xml=(j&&j.matches)||[]; S.canWrite=!!(j&&j.canWrite); }
    catch(e){ S.xml=[]; S.xmlErr=String(e&&e.message||e); S.canWrite=false; } }
  function sources(){ var lib=(O.games()||[]).map(function(g){ return {kind:'lib', id:g.id, key:I().matchKey(g), comp:compOf(g), name:(g.round?g.round+' · ':'')+nice(g.homeTeam)+' v '+nice(g.awayTeam), date:g.date||'', g:g}; });
    var seen={}; lib.forEach(function(x){ seen[x.key]=1; });
    var xml=(S.xml||[]).map(function(m){ return {kind:'xml', id:'x:'+m.id, key:m.match_key, comp:compOf(m), name:(m.round?m.round+' · ':'')+nice(m.home_team)+' v '+nice(m.away_team), date:m.game_date||'', m:m, shadow:!!seen[m.match_key]}; });
    return {lib:lib, xml:xml, all:lib.concat(xml.filter(function(x){ return !x.shadow; })), shadowed:xml.filter(function(x){ return x.shadow; })}; }
  async function build(){ var src=sources(), pick=src.all.filter(function(x){ return !S.off[x.comp]; }), st=EL.querySelector('#bmStatus');
    var libs=pick.filter(function(x){ return x.kind==='lib'; }), bundles=libs.length?await O.loadBundles(libs.map(function(x){ return x.g; }), st):[];
    var games=[], failed=[];
    libs.forEach(function(x, i){ var b=bundles[i]; if(!b||!b.events){ failed.push(x.name); return; } var c=ROWS.get(x.id);
      if(!c||c.ev!==b.events||c.n!==b.events.length){ try{ c={ev:b.events, n:b.events.length, row:B().gameRow(b.meta||x.g, b.events)}; ROWS.set(x.id, c); }catch(e){ failed.push(x.name+' ('+e.message+')'); return; } }
      games.push({id:x.id, name:x.name, comp:x.comp, date:x.date, row:c.row, kind:'lib'}); });
    // a Compare-only match keeps the figures counted when it was saved; one saved by an OLDER counting is re-counted from its stored events
    var xs=pick.filter(function(x){ return x.kind==='xml'; });
    for(var i=0;i<xs.length;i++){ var x=xs[i], r=x.m.summary;
      if((parseInt(x.m.engine, 10)||0)<ENGINE){ var c=XR.get(x.m.id+'|'+x.m.updated_at);
        if(!c){ try{ if(st) st.textContent='Re-counting '+x.name+'…'; var j=await O.authFetch('compareXml', {action:'events', id:x.m.id}); c=B().gameRow({homeTeam:x.m.home_team, awayTeam:x.m.away_team, section:O.section()}, j.events||[]); XR.set(x.m.id+'|'+x.m.updated_at, c); }catch(e){ c=null; } }
        if(c) r=c; }
      if(r&&r.rows) games.push({id:x.id, name:x.name, comp:x.comp, date:x.date, row:r, kind:'xml'}); else failed.push(x.name); }
    var A=B().aggregate(games), pool=Object.keys(A).filter(function(t){ return A[t].n>=S.minG; }).sort();
    if(st) st.textContent='';
    S.data={src:src, games:games, A:A, pool:pool, failed:failed, players:B().playerAgg(games, {key:O.nameKey})};
    if(pool.indexOf(S.team)<0){ var mine=String(O.myTeam&&O.myTeam()||'').toUpperCase(); S.team=pool.indexOf(mine)>=0?mine:(pool[0]||''); } }

  // ── drawing ─────────────────────────────────────────────────────────────────────────────────────────────────────
  function bar(){ var src=sources(), comps={}; src.all.forEach(function(x){ comps[x.comp]=(comps[x.comp]||0)+1; }); var d=S.data, pool=d?d.pool:[];
    return '<div class="bm-bar"><div class="fg"><label>TEAM</label><select id="bmTeam">'+pool.map(function(t){ return '<option value="'+esc(t)+'"'+(t===S.team?' selected':'')+'>'+esc(nice(t))+'</option>'; }).join('')+'</select></div>'
      +'<div class="fg" style="flex:1;min-width:260px"><label>COMPETITIONS <span class="fnote">· tick the ones to rank across</span></label><div class="chips" id="bmComps">'
      +Object.keys(comps).sort().map(function(c){ return '<button class="chip '+(S.off[c]?'':'on')+'" data-comp="'+esc(c)+'">'+esc(c)+' · '+comps[c]+'</button>'; }).join('')+'</div></div>'
      +'<div class="fg"><label>MIN GAMES</label><input type="number" id="bmMin" min="1" max="30" value="'+S.minG+'"></div>'
      +'<div class="fg"><label>SHOW</label><div class="seg"><button data-pg="1" class="'+(S.perGame?'on':'')+'">Per game</button><button data-pg="0" class="'+(S.perGame?'':'on')+'">Totals</button></div></div>'
      +'<div class="fg"><span class="bm-status" id="bmStatus">'+esc(S.msg)+'</span></div></div>'; }
  function hero(){ var d=S.data, a=d.A[S.team], K=B().K; if(!a) return ''; var W=0, Dr=0, L=0, pf=0, pa=0;
    var sc=function(s){ return s[K.g]+'-'+(s[K.p1]+2*s[K.p2]); };
    var rows=a.games.slice().sort(function(x, y){ return String(x.date).localeCompare(String(y.date))||String(x.name).localeCompare(String(y.name)); }).map(function(g){ var ms=g.me[K.pts], os=g.op[K.pts]; pf+=ms; pa+=os; var r=ms>os?'W':ms<os?'L':'D'; if(r==='W') W++; else if(r==='L') L++; else Dr++;
      var kind=(d.games.filter(function(x){ return x.id===g.id; })[0]||{}).kind;
      return '<div><span class="gn" title="'+esc(g.comp+' · '+g.name)+'">'+esc(g.comp)+' · '+esc(g.name)+(kind==='xml'?'<span class="src">XML only</span>':'')+'</span><span class="res"><span class="'+r+'">'+r+'</span> '+sc(g.me)+' v '+sc(g.op)+'</span></div>'; }).join('');
    var f=function(v, l){ return '<div><b>'+v+'</b><span>'+l+'</span></div>'; }, n=a.n, on=Object.keys((function(){ var c={}; d.games.forEach(function(g){ c[g.comp]=1; }); return c; })());
    return '<div class="bm-hero">'+crest(S.team)+'<div><div class="bm-eye">'+esc(on.length>3?on.length+' competitions':on.join(' + '))+'</div><h2>'+esc(nice(S.team))+'</h2><div class="bm-facts">'+f(n, 'Games')+f(W+'-'+Dr+'-'+L, 'W-D-L')+f(n?(pf/n).toFixed(1):'—', 'Scored / game')+f(n?(pa/n).toFixed(1):'—', 'Conceded / game')
      +f(n?(((pf-pa)/n)>0?'+':'')+((pf-pa)/n).toFixed(1):'—', 'Margin / game')+'</div></div></div>'
      +'<div class="bm-two" id="bmChips"></div><details id="bmGames"><summary>Games included ('+n+')</summary><div class="bm-glist">'+(rows||'<div class="bm-empty">No games.</div>')+'</div></details>'; }
  function kpis(){ var d=S.data, Bm=B(), all=[], pg=S.perGame;
    var html=Bm.groups().map(function(gr, gi){ var flip=!!S.flip[gi];
      var head='<header><h3>'+esc(gr.title)+'</h3><div><span>'+esc(flip?'Team-by-team grid · the bar under a figure is its rank: green top third, red bottom third':gr.note)+'</span><button class="bm-flip" data-flip="'+gi+'" aria-pressed="'+flip+'">'+(flip?'Back to ranking':'↻ Team grid')+'</button></div></header>';
      var rk=gr.rows.map(function(row){ var r=Bm.ranks(row, d.A, d.pool, pg), me=r.filter(function(x){ return x.t===S.team; })[0]; if(me) all.push({row:row, me:me, n:r.length}); return {row:row, r:r, me:me}; });
      if(flip) return '<div class="bm-g" data-g="'+gi+'">'+head+grid(rk)+'</div>';
      return '<div class="bm-g" data-g="'+gi+'">'+head+rk.map(function(x){ var row=x.row, r=x.r, me=x.me, n=r.length, vs=r.map(function(y){ return y.v; }), lo=Math.min.apply(null, vs), hi=Math.max.apply(null, vs), span=(hi-lo)||1;
        var dots=r.map(function(y){ return '<span class="dot'+(y.t===S.team?' me':'')+'" style="left:'+(((row.low?hi-y.v:y.v-lo)/span)*100).toFixed(2)+'%" title="'+esc(nice(y.t)+': '+Bm.fmt(row, y.v, pg))+'"></span>'; }).join('');
        var open=!!S.open[row.id], sub=row.sub&&me?row.sub(d.A[S.team]):(row.unit==='pts'?'points':'');
        var det=open?'<div class="bm-det"><div class="bm-bars">'+r.map(function(y){ return '<div class="'+(y.t===S.team?'me':'')+'"><span class="rk">'+(y.tie?'=':'')+y.r+'</span>'+crest(y.t)+'<span>'+esc(nice(y.t))+'</span><span class="bar" style="width:'+Math.max(2, y.v/(hi||1)*100).toFixed(1)+'%"></span><span class="v">'+Bm.fmt(row, y.v, pg)+'</span></div>'; }).join('')+'</div></div>':'';
        return '<button class="bm-row" data-id="'+row.id+'" aria-expanded="'+open+'"><div>'+(row.len?'<span class="bm-len">'+Bm.LEN[row.len]+'</span>':'')+'<span class="t">'+esc(row.label)+'</span>'+(row.desc?'<div class="d">'+esc(row.desc)+'</div>':'')+'</div>'
          +'<div class="bm-val">'+(me?Bm.fmt(row, me.v, pg):'—')+'<small>'+esc(sub||'')+'</small></div><span class="bm-rank '+(me?Bm.band(me.r, n):'')+'" title="'+(me?Bm.ord(me.r)+' of '+n:'')+'">'+(me?(me.tie?'=':'')+Bm.ord(me.r):'—')+'</span>'
          +'<div class="bm-strip"><span class="track"></span>'+dots+'<span class="ends"><span>'+(row.low?Bm.fmt(row, hi, pg):Bm.fmt(row, lo, pg))+'</span><span>'+(row.low?Bm.fmt(row, lo, pg):Bm.fmt(row, hi, pg))+'</span></span></div><span>›</span></button>'+det; }).join('')+'</div>'; }).join('');
    var lab=function(x){ return (x.row.len?Bm.LEN[x.row.len]+' · ':'')+x.row.label; }, best=all.slice().sort(function(a, b){ return a.me.r-b.me.r; }).slice(0, 5), worst=all.slice().sort(function(a, b){ return b.me.r-a.me.r; }).slice(0, 5);
    var chips='<div class="bm-box"><h3>Highest ranked</h3><div class="bm-chips">'+best.map(function(x){ return '<span class="bm-chip good"><b>'+Bm.ord(x.me.r)+'</b>'+esc(lab(x))+'</span>'; }).join('')+'</div></div>'
      +'<div class="bm-box"><h3>Lowest ranked</h3><div class="bm-chips">'+worst.map(function(x){ return '<span class="bm-chip weak"><b>'+Bm.ord(x.me.r)+'</b>'+esc(lab(x))+'</span>'; }).join('')+'</div></div>';
    return {html:html, chips:chips}; }
  function grid(rk){ var d=S.data, Bm=B(), pg=S.perGame, SH={ret:'Retention', kw:'Own KOs won', ow:'Opp KOs won', so:'Shots', po:'Scores', sp:'Shots', pp:'Scores', pts:'Total scoring', shots:'Total shots', p1:'1-pt scores', p2:'2-pt scores', g:'Goals', tw:'Scored off TO', tc:'Conceded off TO'};
    var cols=rk.map(function(x){ var m={}; x.r.forEach(function(y){ m[y.t]=y; }); return {row:x.row, m:m, n:x.r.length}; });
    var teams=d.pool.map(function(t){ var rs=cols.map(function(c){ return c.m[t]?c.m[t].r:null; }).filter(function(v){ return v!=null; }); return {t:t, avg:rs.length?rs.reduce(function(a, b){ return a+b; }, 0)/rs.length:99, n:d.A[t].n}; }).sort(function(a, b){ return a.avg-b.avg; });
    var col={good:'var(--green)', mid:'var(--amber)', weak:'var(--red)'};
    return '<div class="bm-wrap"><table class="hm"><thead><tr><th>#</th><th>Team</th><th class="n">GP</th>'+cols.map(function(c){ return '<th class="hc">'+(c.row.len?'<span class="bm-len">'+Bm.LEN[c.row.len]+'</span>':'')+'<span>'+esc(SH[c.row.id]||SH[c.row.id.slice(0,2)]||c.row.label)+'</span>'+(c.row.low?'<em>lower = better</em>':'')+'</th>'; }).join('')+'<th class="n">Avg rank</th></tr></thead><tbody>'
      +teams.map(function(x, i){ return '<tr class="'+(x.t===S.team?'me':'')+'"><td class="rk">'+(i+1)+'</td><td><span class="pn">'+crest(x.t)+'<span>'+esc(nice(x.t))+'</span></span></td><td class="n">'+x.n+'</td>'
        +cols.map(function(c){ var e=c.m[x.t]; return e?'<td class="hc" title="'+esc(nice(x.t)+' · '+(c.row.len?Bm.LEN[c.row.len]+' ':'')+c.row.label+': '+Bm.fmt(c.row, e.v, pg)+' ('+Bm.ord(e.r)+' of '+c.n+')')+'">'+Bm.fmt(c.row, e.v, pg)+'<small>'+Bm.ord(e.r)+'</small><i style="background:'+col[Bm.band(e.r, c.n)]+'"></i></td>':'<td class="hc">—</td>'; }).join('')
        +'<td class="n big">'+(x.avg<99?x.avg.toFixed(1):'—')+'</td></tr>'; }).join('')+'</tbody></table></div>'; }
  var MET={shots:'Shots', pts:'Scores (pts)', p1:'1-pointers', p2:'2-pointers', g:'Goals'};
  function players(){ var d=S.data, pg=S.perGame, pool=d.pool, all=d.players.filter(function(p){ return pool.indexOf(p.team)>=0; }), pv=function(p){ var v=p[S.metric]; return pg?v/p.gp:v; }, pf=function(v){ return pg?v.toFixed(2):String(v); };
    var list=all.filter(function(p){ return p.gp>=S.pMin&&p[S.metric]>0; }).sort(function(a, b){ return pv(b)-pv(a)||b[S.metric]-a[S.metric]||a.name.localeCompare(b.name); });
    var r=0, prev=null; list.forEach(function(p, i){ var v=pv(p); if(prev===null||Math.abs(v-prev)>1e-9){ r=i+1; prev=v; } p.r=r; });
    var q=S.q.trim().toLowerCase(), view=q?list.filter(function(p){ return p.name.toLowerCase().indexOf(q)>=0||p.team.toLowerCase().indexOf(q)>=0; }):list.slice(0, S.show), line=function(p){ return p.g+'-'+String(p.p1+2*p.p2).padStart(2,'0')+' ('+p.pts+')'; };
    var lb='<table><thead><tr><th>#</th><th>Player</th><th class="n">GP</th><th class="n">'+MET[S.metric]+(pg?' / game':'')+'</th><th class="n">Score line</th></tr></thead><tbody>'
      +(view.map(function(p){ return '<tr class="'+(p.team===S.team?'me':'')+'"><td class="rk">'+p.r+'</td><td><span class="pn">'+crest(p.team)+'<span>'+esc(p.name)+'</span></span></td><td class="n">'+p.gp+'</td><td class="n big">'+pf(pv(p))+'</td><td class="n">'+line(p)+'</td></tr>'; }).join('')||'<tr><td colspan="5" class="bm-empty">No players match.</td></tr>')+'</tbody></table>';
    var sq=all.filter(function(p){ return p.team===S.team&&(p[S.metric]>0); }).map(function(p){ return {p:p, r:list.indexOf(p)>=0?p.r:null}; }).sort(function(a, b){ return (a.r==null?1e9:a.r)-(b.r==null?1e9:b.r)||b.p[S.metric]-a.p[S.metric]; });
    var sqt='<table><thead><tr><th>Rank</th><th>Player</th><th class="n">GP</th><th class="n">'+(pg?'Per game':'Total')+'</th><th class="n">Total scores</th></tr></thead><tbody>'
      +(sq.map(function(x){ return '<tr><td class="rk">'+(x.r?B().ord(x.r):'<span title="Below the minimum games">—</span>')+'</td><td>'+esc(x.p.name)+'</td><td class="n">'+x.p.gp+'</td><td class="n big">'+pf(pv(x.p))+'</td><td class="n">'+x.p.g+'-'+String(x.p.p1+2*x.p.p2).padStart(2,'0')+' · '+x.p.pts+' pts</td></tr>'; }).join('')||'<tr><td colspan="5" class="bm-empty">No '+MET[S.metric].toLowerCase()+' tagged by player in these games.</td></tr>')+'</tbody></table>';
    return '<div class="bm-ph"><h2>Player standings</h2><p>Every player of the '+pool.length+' teams with at least one '+MET[S.metric].toLowerCase().replace(' (pts)','')+' · '+esc(nice(S.team))+' highlighted. Names are the ones tagged in the files.</p></div>'
      +'<div class="bm-bar"><div class="fg"><label>RANK BY</label><div class="seg" id="bmMet">'+Object.keys(MET).map(function(k){ return '<button data-m="'+k+'" class="'+(S.metric===k?'on':'')+'">'+(k==='pts'?'Scores':MET[k])+'</button>'; }).join('')+'</div></div>'
      +'<div class="fg"><label>MIN GAMES</label><input type="number" id="bmPMin" min="1" max="30" value="'+S.pMin+'"></div><div class="fg"><label>FIND</label><input type="search" id="bmQ" placeholder="Player or team" value="'+esc(S.q)+'"></div></div>'
      +'<div class="bm-pg"><div class="bm-g"><header><h3>Leaderboard</h3><span>'+list.length+' players · '+S.pMin+'+ games</span></header><div class="bm-wrap">'+lb+'</div>'+(!q&&S.show<list.length?'<button class="bm-more" id="bmMore">Show more ('+Math.min(25, list.length-S.show)+')</button>':'')+'</div>'
      +'<div class="bm-g"><header><h3>'+esc(nice(S.team))+' squad</h3><span>Rank among all players</span></header><div class="bm-wrap">'+sqt+'</div></div></div>'; }
  function notes(){ var d=S.data, K=B().K, lib=d.games.filter(function(g){ return g.kind==='lib'; }).length, xml=d.games.length-lib, a=d.A[S.team], out=Object.keys(d.A).filter(function(t){ return d.pool.indexOf(t)<0; });
    return '<div class="bm-notes"><div><h3>Data</h3><p><b>'+d.games.length+'</b> games: '+lib+' from the Library (counted from each game’s events as they are now) and '+xml+' Compare-only XML'+(xml===1?'':'s')+'.</p>'
      +(d.src.shadowed.length?'<p>'+d.src.shadowed.length+' Compare-only XML'+(d.src.shadowed.length===1?' is':'s are')+' not counted because the same match is a game in the Library: '+esc(d.src.shadowed.slice(0, 6).map(function(x){ return x.name; }).join('; '))+(d.src.shadowed.length>6?'…':'')+'.</p>':'')
      +(d.failed.length?'<p style="color:var(--red)">Could not be read, so left out: '+esc(d.failed.join('; '))+'.</p>':'')+'</div>'
      +'<div><h3>Who is ranked</h3><p>'+d.pool.length+' teams with at least '+S.minG+' game'+(S.minG===1?'':'s')+' in the ticked competitions. 1st = best.</p>'+(out.length?'<p>Not ranked (fewer games): '+esc(out.sort().map(nice).join(', '))+'. Their games still count for the teams they played.</p>':'')+'</div>'
      +'<div><h3>Definitions</h3><p><b>Kickout retention</b>: own kickouts won ÷ own kickouts taken. <b>Shots / scores off a kickout</b>: shots tagged as coming from a kickout, by the length of the last kickout before them. Scores are points value: goal 3, two-pointer 2, point 1.</p>'
      +(a?'<p>'+a.s[K.unlinked]+' of '+esc(nice(S.team))+'’s kickout shots could not be matched to a kickout length and appear only in totals.</p>':'')+'</div></div>'; }
  function xmlBox(){ if(!O.canUpload||!O.canUpload()) return ''; var list=S.xml||[];
    if(S.xmlErr) return '<div class="bm-x"><h3>Compare-only XMLs</h3><p style="color:var(--amber)">'+esc(S.xmlErr)+'</p><p>Until then the Benchmark uses the Library’s games only.</p></div>';
    return '<div class="bm-x" id="bmX"><h3>Compare-only XMLs · '+list.length+'</h3><p>XML files with no game or video behind them, used only here — they never appear in the Library. The competition, round and teams are read from each file’s name (e.g. “2026 - NFL D1 R3 - Donegal v Mayo.xml”) and you check them before saving. Uploading the same match again replaces it; once the match is a game in the Library, the game is used instead.</p>'
      +'<input type="file" id="bmFiles" accept=".xml,text/xml" multiple style="display:none"><button class="bm-btn pri" id="bmPick">＋ Add XML files</button> <span class="bm-status" id="bmXMsg"></span><div id="bmPend"></div>'
      +(list.length?'<details style="margin-top:12px"><summary>Stored files ('+list.length+')</summary><div class="bm-wrap"><table><thead><tr><th>Competition</th><th>Round</th><th>Match</th><th>File</th><th>Saved</th><th></th></tr></thead><tbody>'
        +list.map(function(m){ return '<tr><td>'+esc(m.competition)+'</td><td>'+esc(m.round)+'</td><td>'+esc(nice(m.home_team)+' v '+nice(m.away_team))+'</td><td>'+esc(m.file_name)+'</td><td>'+esc(String(m.updated_at||'').slice(0, 10))+'</td><td><button class="mini" data-del="'+esc(m.id)+'" data-nm="'+esc(nice(m.home_team)+' v '+nice(m.away_team))+'">Remove</button></td></tr>'; }).join('')+'</tbody></table></div></details>':'')+'</div>'; }

  function draw(){ css(); if(!EL) return; var d=S.data;
    if(!d){ EL.innerHTML='<div class="bm">'+bar()+'<div class="bm-empty">Loading the games…</div></div>'; return; }
    if(!d.games.length){ EL.innerHTML='<div class="bm">'+bar()+'<div class="bm-empty">No games in the ticked competitions. Tick a competition above'+(O.canUpload&&O.canUpload()?', or add Compare-only XML files below':'')+'.</div>'+xmlBox()+'</div>'; wire(); return; }
    if(!d.pool.length){ EL.innerHTML='<div class="bm">'+bar()+'<div class="bm-empty">No team has '+S.minG+' or more games in the ticked competitions — lower MIN GAMES.</div>'+xmlBox()+'</div>'; wire(); return; }
    var k=kpis();
    EL.innerHTML='<div class="bm">'+bar()+hero()+'<div class="bm-ph"><h2>Team ranking</h2><p>Rank among the '+d.pool.length+' teams. 1st = best. Tap any row for the full table.</p></div><div id="bmKpis" style="display:flex;flex-direction:column;gap:14px">'+k.html+'</div>'
      +'<div id="bmPlayers">'+players()+'</div>'+notes()+xmlBox()+'</div>';
    EL.querySelector('#bmChips').innerHTML=k.chips; wire(); }
  var PEND=[];
  function pendDraw(){ var box=EL.querySelector('#bmPend'); if(!box) return; if(!PEND.length){ box.innerHTML=''; return; }
    var comps={}; sources().all.forEach(function(x){ comps[x.comp]=1; }); var lib={}; sources().lib.forEach(function(x){ lib[x.key]=1; }); var have={}; (S.xml||[]).forEach(function(m){ have[m.match_key]=1; });
    box.innerHTML='<datalist id="bmCompList">'+Object.keys(comps).sort().map(function(c){ return '<option value="'+esc(c)+'">'; }).join('')+'</datalist><div class="bm-wrap" style="margin-top:10px"><table><thead><tr><th>File</th><th>Competition</th><th>Round</th><th>Home</th><th>Away</th><th>Date (optional)</th><th>Check</th></tr></thead><tbody>'
      +PEND.map(function(p, i){ var key=I().matchKey(p), st=p.done?['ok', 'Saved']:p.err?['err', p.err]:lib[key]?['', 'Reads. This match is already a game in the Library — it will be saved, but the Library game is the one counted.']:have[key]?['', 'Reads. Replaces the file already stored for this match.']:['ok', 'Reads: '+p.info];
        var inp=function(f, extra){ return '<input data-i="'+i+'" data-f="'+f+'" value="'+esc(p[f]||'')+'" '+(extra||'')+(p.done?' disabled':'')+'>'; };
        return '<tr><td title="'+esc(p.file)+'">'+esc(p.file.length>34?p.file.slice(0, 32)+'…':p.file)+'</td><td>'+inp('competition', 'list="bmCompList"')+'</td><td>'+inp('round')+'</td><td>'+inp('home')+'</td><td>'+inp('away')+'</td><td>'+inp('date', 'type="date"')+'</td><td class="st '+st[0]+'">'+esc(st[1])+'</td></tr>'; }).join('')
      +'</tbody></table></div><div style="margin-top:10px;display:flex;gap:8px"><button class="bm-btn pri" id="bmSave"'+(PEND.some(function(p){ return !p.err&&!p.done; })?'':' disabled')+'>Save '+PEND.filter(function(p){ return !p.err&&!p.done; }).length+' file(s)</button><button class="bm-btn" id="bmCancel">Clear list</button></div>'; }
  function pendCheck(p){ p.err=''; p.info=''; try{ if(!p.home||!p.away) throw new Error('Type both team names.'); if(!p.competition) throw new Error('Type the competition.');
      var r=I().toEvents(p.buf, p.home, p.away), row=B().gameRow({homeTeam:p.home, awayTeam:p.away, section:O.section()}, r.events), K=B().K, h=row.rows[row.home], a=row.rows[row.away];
      if(!row.has.shots&&!row.has.ko) throw new Error('No shots or kickouts were found for these two teams.');
      p.events=r.events; p.format=r.format; p.row=row; p.info=nice(row.home)+' '+h[K.g]+'-'+(h[K.p1]+2*h[K.p2])+' v '+a[K.g]+'-'+(a[K.p1]+2*a[K.p2])+' '+nice(row.away)+' · '+(h[K.shots]+a[K.shots])+' shots, '+(h[K.ko_taken]+a[K.ko_taken])+' kickouts';
    }catch(e){ p.err=String(e&&e.message||e); } }
  async function addFiles(files){ var known=Object.keys((function(){ var c={}; sources().all.forEach(function(x){ c[x.comp]=1; }); return c; })());
    for(var i=0;i<files.length;i++){ var f=files[i], buf=await f.arrayBuffer(), nm=I().parseName(f.name, known), p={file:f.name, buf:buf, competition:nm.competition, round:nm.round, home:nm.home, away:nm.away, date:''};
      if(!nm.home||!nm.away){ var t=I().teamsIn(I().textOf(buf)); p.home=p.home||t[0]||''; p.away=p.away||t[1]||''; } pendCheck(p); PEND.push(p); }
    pendDraw(); }
  async function savePend(){ var msg=EL.querySelector('#bmXMsg'), todo=PEND.filter(function(p){ return !p.err&&!p.done; }), n=0;
    for(var i=0;i<todo.length;i++){ var p=todo[i]; if(msg) msg.textContent='Saving '+(i+1)+' of '+todo.length+'…';
      try{ await O.authFetch('compareXml', {action:'save', section:O.section(), match:{home_team:p.row.home, away_team:p.row.away, competition:p.competition, round:I().roundName(p.round), game_date:p.date||null, file_name:p.file, format:p.format,
          match_key:I().matchKey(p), events:p.events, summary:p.row, engine:ENGINE}}); p.done=true; p.buf=null; p.events=null; n++; }
      catch(e){ p.err='Not saved: '+String(e&&e.message||e); } }
    await loadXml(); await build(); S.msg=''; draw(); PEND=PEND.filter(function(p){ return !p.done; }); pendDraw(); var m2=EL.querySelector('#bmXMsg'); if(m2) m2.textContent=n+' file'+(n===1?'':'s')+' saved.'+(PEND.length?' '+PEND.length+' not saved — see the list.':''); }
  function wire(){ var q=function(s){ return EL.querySelector(s); }, on=function(s, ev, fn){ var e=q(s); if(e) e.addEventListener(ev, fn); };
    on('#bmTeam', 'change', function(e){ S.team=e.target.value; S.open={}; save(); draw(); });
    on('#bmComps', 'click', function(e){ var b=e.target.closest('[data-comp]'); if(!b) return; var c=b.dataset.comp; if(S.off[c]) delete S.off[c]; else S.off[c]=1; save(); refresh(); });
    on('#bmMin', 'change', function(e){ S.minG=Math.max(1, parseInt(e.target.value, 10)||1); save(); refresh(); });
    EL.querySelectorAll('[data-pg]').forEach(function(b){ b.addEventListener('click', function(){ S.perGame=b.dataset.pg==='1'; save(); draw(); }); });
    on('#bmKpis', 'click', function(e){ var f=e.target.closest('[data-flip]'); if(f){ var gi=f.dataset.flip; if(S.flip[gi]) delete S.flip[gi]; else S.flip[gi]=1; draw(); return; }
      var r=e.target.closest('.bm-row'); if(!r) return; var id=r.dataset.id; if(S.open[id]) delete S.open[id]; else S.open[id]=1; var y=root.scrollY; draw(); try{ root.scrollTo(0, y); }catch(_){ } });
    var pl=function(){ var box=q('#bmPlayers'); if(box){ box.innerHTML=players(); wirePlayers(); } };
    function wirePlayers(){ on('#bmMet', 'click', function(e){ var b=e.target.closest('[data-m]'); if(!b) return; S.metric=b.dataset.m; S.show=25; save(); pl(); });
      on('#bmPMin', 'change', function(e){ S.pMin=Math.max(1, parseInt(e.target.value, 10)||1); save(); pl(); });
      on('#bmQ', 'input', function(e){ S.q=e.target.value; var pos=e.target.selectionStart; pl(); var n=q('#bmQ'); if(n){ n.focus(); try{ n.setSelectionRange(pos, pos); }catch(_){ } } });
      on('#bmMore', 'click', function(){ S.show+=25; pl(); }); }
    wirePlayers();
    on('#bmPick', 'click', function(){ var f=q('#bmFiles'); if(f) f.click(); });
    on('#bmFiles', 'change', function(e){ var fs=[].slice.call(e.target.files||[]); e.target.value=''; if(fs.length) addFiles(fs); });
    on('#bmX', 'click', async function(e){ var d=e.target.closest('[data-del]'); if(d){ if(!root.confirm('Remove the Compare-only XML for '+d.dataset.nm+'? It cannot be undone; the file can be uploaded again.')) return;
        try{ await O.authFetch('compareXml', {action:'delete', id:d.dataset.del}); }catch(err){ root.alert('Not removed: '+(err&&err.message||err)); return; } await loadXml(); await build(); draw(); return; }
      if(e.target.id==='bmSave'){ e.target.disabled=true; savePend(); } if(e.target.id==='bmCancel'){ PEND=[]; pendDraw(); } });
    on('#bmX', 'change', function(e){ var t=e.target; if(t.dataset&&t.dataset.f!=null){ var p=PEND[+t.dataset.i]; if(!p) return; p[t.dataset.f]=t.value; if(p.buf) pendCheck(p); pendDraw(); } });
    if(PEND.length) pendDraw(); }
  // one build at a time; a change made while one is running is picked up by one more run straight after it
  async function refresh(){ if(!EL) return; if(S.busy){ S.again=true; return; } S.busy=true;
    do{ S.again=false; S.msg=''; try{ if(S.xml===null) await loadXml(); if(!S.data) draw(); await build(); }catch(e){ S.msg='Could not load: '+String(e&&e.message||e); } }while(S.again);
    S.busy=false; draw(); }
  function mount(el, opts){ EL=el; O=opts; }
  function show(){ S.xml=null; S.data=null; return refresh(); }

  root.cohBmUI={mount:mount, show:show, refresh:refresh, state:S, ENGINE:ENGINE, _sources:sources, _addFiles:addFiles, _save:savePend, _pending:function(){ return PEND; }};
})(typeof window!=='undefined'?window:globalThis);
