/* COHESION — COMPARE-ONLY XMLs (Barry, 12 Dec 2026): an XML with no game or video behind it, kept only for
 * Compare › Benchmark. This file reads one: its details from the FILE NAME (he confirms them before saving) and its
 * events from the XML, in the same shape a game's events are stored in.
 *
 *   cohBmImport.parseName('2026 - NFL D1 R3 - Donegal v Mayo (b).xml')
 *        → {year:'2026', competition:'NFL Div 1', round:'Round 3', home:'Donegal', away:'Mayo', ok:true}
 *   cohBmImport.formatOf(xmlText)            → 'gi' (Gaelic Insights) | 'giu' (its older layout) | 'sportscode'
 *   cohBmImport.toEvents(xmlText|ArrayBuffer, home, away) → {format, events}
 *   cohBmImport.matchKey({home, away, competition, round}) → the key two copies of one match share (teams in either order)
 *
 * The Gaelic Insights reading is the one the Add Game upload does (admin.html), followed by the same conversion
 * (cohesion-gi.js cohGiConvert). There is no video, so times stay on the file's own clock.
 */
(function(root){
  'use strict';
  var COMPS=[[/^NFL\s*D(?:IV(?:ISION)?)?\s*\.?\s*(\d)$/i, function(m){ return 'NFL Div '+m[1]; }], [/^AISFC$/i, 'All-Ireland SFC'], [/^CSFC$/i, 'Connacht SFC'], [/^USFC$/i, 'Ulster SFC'], [/^MSFC$/i, 'Munster SFC'],
    [/^L(?:SFC|FSC)$/i, 'Leinster SFC'], [/^TC$/i, 'Tailteann Cup'], [/^FBD$/i, 'FBD League'], [/^MCKENNA(?: CUP)?$/i, 'McKenna Cup']];
  var ROUND=/^(R(?:OUND|D)?\.?\s*\d+\s*[A-Z]?|QF|SF|FINAL|PRELIM(?:INARY)?|QUARTER[- ]FINAL|SEMI[- ]FINAL|REPLAY)$/i;
  function roundName(r){ var u=String(r||'').toUpperCase().replace(/\s+/g,' ').trim(), m;
    if((m=/^R(?:OUND|D)?\.?\s*(\d+)\s*([A-Z]?)$/.exec(u))) return 'Round '+m[1]+m[2];
    return u==='QF'||/^QUARTER/.test(u)?'Quarter-Final':u==='SF'||/^SEMI/.test(u)?'Semi-Final':u==='FINAL'?'Final':/^PRELIM/.test(u)?'Preliminary Round':u==='REPLAY'?'Replay':String(r||'').trim(); }
  function compName(c, known){ var s=String(c||'').replace(/\s+/g,' ').trim(), out=s;
    for(var i=0;i<COMPS.length;i++){ var m=COMPS[i][0].exec(s); if(m){ out=typeof COMPS[i][1]==='function'?COMPS[i][1](m):COMPS[i][1]; break; } }
    var hit=(known||[]).filter(function(k){ return norm(k)===norm(out)||norm(k)===norm(s); })[0]; return hit||out; }
  function norm(s){ return String(s==null?'':s).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim(); }
  // 'YYYY - COMPETITION ROUND - Home v Away (note).xml' — the year and the note are optional
  function parseName(file, known){ var base=String(file||'').replace(/^.*[\\/]/,'').replace(/\.xml$/i,''), note=(/\(([^)]*)\)\s*$/.exec(base)||[])[1]||'';
    var s=base.replace(/\([^)]*\)/g,' ').replace(/_/g,' ').replace(/\s+/g,' ').trim(), out={file:String(file||''), year:'', competition:'', round:'', home:'', away:'', note:note, ok:false};
    var y=/^((?:19|20)\d\d)\s*[-–]?\s*/.exec(s); if(y){ out.year=y[1]; s=s.slice(y[0].length); }
    var v=/^(.*?)\s*[-–]?\s*([^-–]+?)\s+v(?:s)?\.?\s+(.+)$/i.exec(s); if(!v){ out.competition=compName(s, known); return out; }
    var head=v[1].replace(/\s*[-–]\s*$/,'').trim(); out.home=v[2].trim(); out.away=v[3].trim();
    // "AISFC R1 - Monaghan v Mayo": the head may have swallowed nothing of the home team; "LSFC SF Dublin v Louth": it has not been split at all
    if(!head){ var w=out.home.split(' '), k=-1; for(var i=0;i<w.length;i++) if(ROUND.test(w[i])||ROUND.test(w.slice(i, i+2).join(' '))) k=ROUND.test(w.slice(i, i+2).join(' '))?i+1:i;
      if(k>=0&&k<w.length-1){ head=w.slice(0, k+1).join(' '); out.home=w.slice(k+1).join(' '); } }
    var t=head.split(' '), r='';
    if(t.length>1&&ROUND.test(t.slice(-2).join(' '))&&!/^D\d/i.test(t[t.length-2])) r=t.splice(-2).join(' '); else if(t.length>1&&ROUND.test(t[t.length-1])) r=t.pop();
    out.competition=compName(t.join(' '), known); out.round=roundName(r); out.ok=!!(out.home&&out.away&&out.competition); return out; }
  function matchKey(g){ var t=[norm(g.home||g.homeTeam), norm(g.away||g.awayTeam)].sort(); return t.join(' | ')+' | '+norm(compName(g.competition))+' | '+norm(roundName(g.round)); }   // 'AISFC' and 'All-Ireland SFC', 'SF' and 'Semi-Final' are one

  function tag(b, n){ var m=new RegExp('<'+n+'>([\\s\\S]*?)</'+n+'>').exec(b); return m?m[1].replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&apos;/g,"'").replace(/&quot;/g,'"').trim():''; }
  function textOf(x){ if(typeof x==='string') return x.replace(/^﻿/,''); var u=new Uint8Array(x), utf16=(u[0]===0xFF&&u[1]===0xFE)||(u[0]===0xFE&&u[1]===0xFF)||(u.length>3&&u[1]===0&&u[3]===0);
    return new TextDecoder(utf16?(u[0]===0xFE?'utf-16be':'utf-16le'):'utf-8').decode(u).replace(/^﻿/,''); }
  function formatOf(txt){ if(/<code>P\d START<\/code>|<code>[^<]* Shot \((?:P|F)\)<\/code>/.test(txt)) return 'giu';
    if(/<group>(?:PO_Result|Kickout_Length|turnover_zone)<\/group>/.test(txt)||/<code>[^<]* Turnover Won<\/code>/.test(txt)) return 'gi'; return 'sportscode'; }
  function halfName(h){ h=String(h||'').trim(); return /^ET ?1|^ET 1ST/i.test(h)?'ET 1st Half':/^ET ?2|^ET 2ND/i.test(h)?'ET 2nd Half':/^2/.test(h)?'2nd Half':'1st Half'; }
  function teamOf(code, home, away){ var c=String(code||'').toLowerCase(); return c.indexOf(home.toLowerCase())===0?home.toUpperCase():c.indexOf(away.toLowerCase())===0?away.toUpperCase():''; }
  function giEvents(txt, home, away){ var map={}, order=[];
    (txt.match(/<instance>[\s\S]*?<\/instance>/g)||[]).forEach(function(b){ var id=tag(b,'ID'), code=tag(b,'code'); if(!id||code==='NA Whistle') return;
      if(!map[id]){ map[id]={id:id, start:parseFloat(tag(b,'start')||0), end:parseFloat(tag(b,'end')||0), code:code, labels:{}}; order.push(id); }
      var l=/<label>[\s\S]*?<\/label>/.exec(b); if(l){ var g=tag(l[0],'group'), t=tag(l[0],'text'); if(g&&t) map[id].labels[g]=t; } });
    var cat=function(code){ var cu=code.toUpperCase(); return /SHOT/.test(cu)?'Shots & Scores':/KICKOUT/.test(cu)?'Kickouts':/TURNOVER/.test(cu)?'Turnovers':'Player Actions'; };
    return order.map(function(id){ return map[id]; }).sort(function(a, b){ return a.start-b.start; }).map(function(ev){ var L=ev.labels, c={};
      if(L.Assist) c.Assist=L.Assist; if(L.Description) c.Description=L.Description; if(L.Outcome) c.Outcome=L.Outcome; if(L.PO_Result) c.KickoutOutcome=L.PO_Result; if(L.Kickout_Length) c.KickoutLength=L.Kickout_Length;
      if(L.turnover_zone) c.TurnoverZone=L.turnover_zone; if(L.Source) c.Source=L.Source;
      return {id:ev.id, start:Math.round(ev.start), end:Math.round(ev.end), half:'1st Half', code:ev.code, team:teamOf(ev.code, home, away), player:L.Player||'', outcome:L.Outcome||'', subtype:L.Description||L.Kickout_Length||'',
        category:cat(ev.code), driveT:Math.max(0, Math.round(ev.start)-2), labels:c}; }); }
  function giuEvents(txt, home, away){ var out=[];
    var cat=function(code){ var cu=code.toUpperCase(); return /SHOT/.test(cu)?'Shots & Scores':/KICKOUT/.test(cu)?'Kickouts':/TURNOVER/.test(cu)?'Turnovers':/FOUL/.test(cu)?'Fouls':/TACKLE/.test(cu)?'Tackles':/POSS/.test(cu)?'Possession & Attack':'Player Actions'; };
    (txt.match(/<instance>[\s\S]*?<\/instance>/g)||[]).forEach(function(b){ var code=tag(b,'code'); if(/^P\d START$/.test(code)) return; var start=parseFloat(tag(b,'start')||0), end=parseFloat(tag(b,'end')||0), labels={};
      (b.match(/<label>[\s\S]*?<\/label>/g)||[]).forEach(function(l){ var g=tag(l,'group'), t=tag(l,'text'); if(g&&t) labels[g]=t; });
      out.push({id:tag(b,'ID')||String(out.length+1), start:Math.round(start), end:Math.round(end), half:halfName(labels.Half), code:code, team:teamOf(code, home, away), player:labels.Player||'',
        outcome:labels.ShotOutcome||labels.KickoutOutcome||labels.PossFrom||'', subtype:labels.KODistance||labels.PitchArea||'', category:cat(code), driveT:Math.max(0, Math.round(start)-2), labels:labels}); });
    return out; }
  // the two team names as the file's own codes spell them (so "Derry  Antrim" or a swapped order in the name still finds them)
  function teamsIn(txt){ var seen={}; (txt.match(/<code>([^<]*)<\/code>/g)||[]).forEach(function(c){ var m=/<code>(.+?) (?:Shot(?: \([PF]\))?|Kickout|Turnover(?: Won)?|Poss|Foul)<\/code>/.exec(c); if(m) seen[m[1].trim()]=(seen[m[1].trim()]||0)+1; });
    return Object.keys(seen).sort(function(a, b){ return seen[b]-seen[a]; }).slice(0, 2); }
  function toEvents(x, home, away){ var txt=textOf(x), f=formatOf(txt), GI=root.cohGiConvert?root:(typeof require!=='undefined'?require('./cohesion-gi.js'):null), events;
    if(f==='sportscode'){ var LB=root.cohScImport?root:(typeof require!=='undefined'?require('./cohesion-labels.js'):null); if(!LB||!LB.cohScImport) throw new Error('cohesion-labels.js is not loaded');
      var insts=LB.cohScInstances(typeof x==='string'?x:LB.cohScDecode(x)), r=LB.cohScImport(insts, {homeTeam:home, awayTeam:away}); if(r.error) throw new Error(r.error); return {format:f, events:r.events}; }
    events=f==='giu'?giuEvents(txt, home, away):giEvents(txt, home, away);
    if(!events.some(function(e){ return e.team; })) throw new Error('Neither “'+home+'” nor “'+away+'” is a team in this file'+(teamsIn(txt).length?' (it has '+teamsIn(txt).join(' and ')+')':''));
    [home, away].forEach(function(T){ if(!events.some(function(e){ return e.team===String(T).toUpperCase(); })) throw new Error('“'+T+'” is not a team in this file'+(teamsIn(txt).length?' (it has '+teamsIn(txt).join(' and ')+')':'')); });
    if(!GI||!GI.cohGiConvert) throw new Error('cohesion-gi.js is not loaded');
    return {format:f, events:events.concat(GI.cohGiConvert(events, {homeTeam:home, awayTeam:away}))}; }

  var api={parseName:parseName, compName:compName, roundName:roundName, matchKey:matchKey, formatOf:formatOf, toEvents:toEvents, teamsIn:teamsIn, textOf:textOf, norm:norm};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  root.cohBmImport=api;
})(typeof window!=='undefined'?window:globalThis);
