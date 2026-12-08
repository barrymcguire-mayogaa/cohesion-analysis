/* COHESION — Match Reports: TEAM SHEET, PLAYER CARD and PLAYER TABLE for ONE game (Barry, 7 Dec 2026)
 *
 *   cohMP.build(meta, events, {minutes:{home, away}})  → {home:side, away:side}        (pure: no DOM)
 *   cohMP.drawSheet(model, sideKey, o) → Promise<{canvas, hits:[{x,y,w,h,key}]}>      the pitch formation (click a player)
 *   cohMP.drawCard(model, sideKey, playerKey, o) → Promise<canvas>                     one player's card
 *   cohMP.drawTable(model, sideKey, o) → canvas                                        the whole team, o.light = white
 *
 * THE COUNTING RULES (his answers — nothing here is a guess of mine unless marked DEFAULT):
 *   · SCORES / SHOTS: the team SHOT rows that name him (what the scoreboard is built from). Only when the team's shot rows
 *     name NOBODY in this game do his own tags count instead (Shot Open Play / Shot Deadball, 1 Point, 2 Point, Goal).
 *   · ASSISTS: the team SHOT ASSIST / SCORE ASSIST rows that name him AND his own Shot Assist / Score Assist tags; an
 *     assist tagged both ways at the same moment counts once.
 *   · TACKLES: HIS OWN TAGS ONLY — Tackle Made (C), Change of Direction (D), Tackle Missed (M). The team TACKLE rows are
 *     not read here.
 *   · DEFENSIVE INVOLVEMENTS = Defensive Shadowing + Tackle Made + Change of Direction + Block + Hit + Turnover For
 *     (not Contest Won: a contest can be an attacking one).   ATTACK INVOLVEMENTS = his 'Attack' tags.
 *   · CARDS: the team CARD rows that name him (their kind), else his own 'Card' tags.
 *   · SUBS / MINUTES: the page's minutes reading (cohesion-minutes.js) when it can read the game; else the SUB rows
 *     (who came on / went off, no minute).
 *   · A game with NO player tags for a team: the boxes and columns that need them are HIDDEN (never a dash, never a 0).
 *   · No team sheet for a team: a plain list of the names on its tags.
 */
(function(root){
  'use strict';
  var GI='Game Involvement Outcomes';
  var F=function(n){ return typeof root[n]==='function'?root[n]:null; };
  var UP=function(s){ return String(s==null?'':s).toUpperCase().trim(); };
  var tidy=function(s){ return String(s==null?'':s).replace(/\s+/g,' ').trim(); };
  // one player, one line: letters only — accents, apostrophes and spacing aside (as the coaches' sheets match names)
  var nk=function(s){ var t=String(s==null?'':s); try{ t=t.normalize('NFD').replace(/[̀-ͯ]/g,''); }catch(_){ } return t.toLowerCase().replace(/[^a-z0-9]/g,''); };
  var giOf=function(e){ var A=e.labelsAll&&e.labelsAll[GI], L=e.labels&&e.labels[GI]; return (Array.isArray(A)&&A.length)?A.slice():(L?[L]:[]); };
  var tOf=function(e){ return +(e.driveT!=null?e.driveT:e.start)||0; };

  // every number a card / table shows, from his own tags (g = {label → count})
  function derive(g){
    var n=function(k){ return g[k]||0; };
    var s={ poss:n('Possession'), attInv:n('Attack'), attRun:n('Attacking Run'), solo:n('Solo & Go'), brkW:n('Break-Ball'),
      tck:n('Tackle Made'), tckD:n('Change of Direction'), tckM:n('Tackle Missed'), hits:n('Hit'), blocks:n('Block'), defTrk:n('Defensive Shadowing'),
      fouls:n('Foul'), freeWon:n('Free Won'), freeLost:n('Free Conceded'),
      kpP:n('Kickpass Made'), kpM:n('Kickpass Lost'), hpP:n('Handpass Made'), hpM:n('Handpass Lost'),
      conP:n('Contest Won'), conM:n('Contest Lost'), koP:n('Kickout Won'), koM:n('Kickout Lost'), toP:n('Turnover For'), toM:n('Turnover Against'),
      gkP:n('Goalkeeper +'), gkM:n('Goalkeeper -'), gkSave:n('GK Shot Saved'), gkConc:n('GK Shot Conceded'), gkFieldP:n('GK Fielding +'), gkFieldM:n('GK Fielding -') };
    s.defInv=s.defTrk+s.tck+s.tckD+s.blocks+s.hits+s.toP;   // Contest Won is NOT in it: a contest can be an attacking one (Barry, 8 Dec 2026)
    return s;
  }

  function build(meta, events, o){
    meta=meta||{}; events=events||[]; o=o||{};
    var isShot=F('cohIsShotRow'), isAssist=F('cohIsAssistRow'), isSub=F('cohIsSubRow'), subIO=F('cohSubInOut'), sheetOf=F('cohSubSheet'), rowPl=F('cohRowPlayerOf'), lval=F('cohLabelVal'), evPl=F('cohEventPlayers');
    var TS=root.cohTS||null;
    function side(sd){
      var teamName=tidy(sd==='home'?meta.homeTeam:meta.awayTeam), T=UP(teamName);
      var rows=sheetOf?sheetOf(meta, sd):[];
      var out={side:sd, team:teamName, hasSheet:rows.length>0, hasGI:false, shotsFrom:'', assistsFrom:'', players:[], layout:null, minutesOk:false, minutesWhy:'', totals:null};
      var P=new Map();
      var get=function(name){ var k=nk(name); if(!k) return null; var p=P.get(k);
        if(!p){ p={key:k, name:tidy(name), no:'', started:false, onSheet:false, role:'', min:null, on:[], off:[], goals:0, twos:0, ones:0, pts:0, scores:0, shots:0, open:0, dead:0, openSc:null, deadSc:null, tko:null,
          shotAst:0, scoreAst:0, cards:[], gi:{}, giRows:0, tagged:false, ev:{}}; P.set(k, p); out.players.push(p); } return p; };
      rows.forEach(function(r){ var p=get(r.name); if(!p) return; if(!p.onSheet){ p.onSheet=true; p.no=r.no===''||r.no==null?'':String(r.no); p.role=r.role||''; p.started=r.role==='start'; } });
      var mine=events.filter(function(e){ return e&&UP(e.playerTeam||e.team)===T; });
      var note=function(p, k, e){ (p.ev[k]=p.ev[k]||[]).push(e); };   // p.ev: the tagged rows behind each number (the card plays their clips)
      var who=function(e){ var n=rowPl?rowPl(e, T, meta):''; return tidy(n||e.player||''); };
      // ── his own tags ──
      mine.forEach(function(e){ if(!e.playerRow) return; var v=giOf(e); if(!v.length) return; var p=get(e.player||e.code); if(!p) return;
        p.giRows++; p.tagged=true; out.hasGI=true; v.forEach(function(x){ x=tidy(x); p.gi[x]=(p.gi[x]||0)+1; note(p, 'gi:'+x, e); }); });
      // ── shots / scores ──
      var shotRows=mine.filter(function(e){ return !e.playerRow&&isShot&&isShot(e); }), named=shotRows.filter(function(e){ return !!who(e); });
      var addScore=function(p, out0){ if(out0==='GOAL'){ p.goals++; p.pts+=3; p.scores++; } else if(out0==='2 POINT'){ p.twos++; p.pts+=2; p.scores++; } else if(out0==='1 POINT'||out0==='POINT'){ p.ones++; p.pts+=1; p.scores++; } };
      if(named.length){ out.shotsFrom='team';
        named.forEach(function(e){ var p=get(who(e)); if(!p) return; p.tagged=true; p.shots++; var dd=/DEAD/i.test(e.code), was=p.scores, g0=p.goals, t0=p.twos; if(dd) p.dead++; else p.open++; note(p, 'shots', e); note(p, dd?'dead':'open', e);
          addScore(p, UP((lval&&lval(e,'Shot Outcomes'))||e.outcome)); if(p.openSc==null){ p.openSc=0; p.deadSc=0; } if(p.scores>was){ if(dd) p.deadSc++; else p.openSc++; note(p, 'scores', e); note(p, p.goals>g0?'goals':p.twos>t0?'twos':'ones', e); } });
      } else if(out.hasGI){ var any=false;
        out.players.forEach(function(p){ var g=p.gi, op=g['Shot Open Play']||0, dd=g['Shot Deadball']||0; if(op||dd||g['1 Point']||g['2 Point']||g['Goal']) any=true;
          p.open=op; p.dead=dd; p.shots=op+dd; p.ones=g['1 Point']||0; p.twos=g['2 Point']||0; p.goals=g['Goal']||0; p.scores=p.ones+p.twos+p.goals; p.pts=p.ones+2*p.twos+3*p.goals;
          var E=p.ev, c=function(ks){ return ks.reduce(function(a, k){ return a.concat(E['gi:'+k]||[]); }, []); }; E.open=c(['Shot Open Play']); E.dead=c(['Shot Deadball']); E.shots=E.open.concat(E.dead); E.scores=c(['1 Point','2 Point','Goal']); E.ones=c(['1 Point']); E.twos=c(['2 Point']); E.goals=c(['Goal']); });
        if(any) out.shotsFrom='own'; }
      // ── assists ── the team SHOT ASSIST / SCORE ASSIST rows that name him AND his own Shot Assist / Score Assist tags
      // (Barry, 8 Dec 2026). The same assist tagged both ways — a team row inside his own row's clip — counts ONCE.
      var astRows=mine.filter(function(e){ return !e.playerRow&&isAssist&&isAssist(e)&&!!who(e); }), astUsed=[];
      astRows.forEach(function(e){ var p=get(who(e)); if(!p) return; p.tagged=true; if(/SCORE/i.test(e.code)){ p.scoreAst++; note(p, 'scoreAst', e); } else { p.shotAst++; note(p, 'shotAst', e); } });
      mine.forEach(function(e){ if(!e.playerRow) return; var p=get(e.player||e.code); if(!p) return; var s0=(+e.start||0)-1, e0=(e.end!=null?+e.end:(+e.start||0))+1;
        giOf(e).forEach(function(v){ v=tidy(v); if(v!=='Shot Assist'&&v!=='Score Assist') return; var sc=v==='Score Assist';
          var dup=astRows.find(function(x){ return astUsed.indexOf(x)<0&&/SCORE/i.test(x.code)===sc&&nk(who(x))===p.key&&tOf(x)>=s0&&tOf(x)<=e0; });
          if(dup){ astUsed.push(dup); return; } if(sc){ p.scoreAst++; note(p, 'scoreAst', e); } else { p.shotAst++; note(p, 'shotAst', e); } }); });
      out.assistsFrom=(astRows.length||out.hasGI)?'both':'';   // the assist boxes show when the team has assist rows or player tags
      // ── the outcomes on the team TACKLE rows that name him (the card's extra row; his tackle NUMBERS stay his own tags) ──
      var isTk=F('cohIsTackleTeamRow'), tkVals=F('cohTackleVals'); out.hasTko=false;
      if(isTk&&tkVals) mine.forEach(function(e){ if(!isTk(e)||!who(e)) return; var p=get(who(e)); if(!p) return; p.tagged=true; out.hasTko=true;
        p.tko=p.tko||{rows:0,'CONTACT':0,'CHANGE OF DIRECTION':0,'FOUL CONCEDED':0,'MISSED TACKLE':0}; p.tko.rows++; tkVals(e).forEach(function(v){ if(p.tko[v]!=null){ p.tko[v]++; note(p, 'tko:'+v, e); } }); });
      // ── cards ──
      var cardRows=mine.filter(function(e){ return !e.playerRow&&/(^|\s)CARDS?\s*$/i.test(String(e.code||''))&&!!who(e); });
      cardRows.forEach(function(e){ var p=get(who(e)); if(!p) return; p.tagged=true; var kd=UP((lval&&(lval(e,'Card Outcomes')||lval(e,'Card Outcome')))||e.outcome);
        p.cards.push(/RED/.test(kd)?'red':/BLACK/.test(kd)?'black':/YELLOW/.test(kd)?'yellow':'card'); note(p, 'cards', e); });
      if(!cardRows.length) out.players.forEach(function(p){ for(var i=0;i<(p.gi['Card']||0);i++) p.cards.push('card'); p.ev.cards=(p.ev['gi:Card']||[]).slice(); });
      // ── anyone else named on the team's tags (a game with no sheet lists them) ──
      if(evPl) mine.forEach(function(e){ if(e.playerRow||(isSub&&isSub(e))) return; evPl(e, meta).forEach(function(q){ if(UP(q.team||e.team)===T&&q.name){ var p=get(q.name); if(p) p.tagged=true; } }); });
      // ── subs and minutes ──
      var M=o.minutes&&o.minutes[sd], mm=function(t){ return Math.floor(Math.max(0, t)/60)+'′'; };
      if(M&&M.ok){ out.minutesOk=true;
        (M.players||[]).forEach(function(q){ var p=get(q.name); if(!p) return; p.min=q.min; p.started=p.started||!!q.started;
          (q.cameOn||[]).forEach(function(c){ p.on.push(mm(c.t)); }); (q.wentOff||[]).forEach(function(c){ p.off.push(mm(c.t)); }); if((q.secs||0)>0) p.tagged=true; });
      } else { out.minutesWhy=(M&&M.reason)||'';
        if(isSub&&subIO) mine.filter(function(e){ return isSub(e); }).sort(function(a,b){ return tOf(a)-tOf(b); }).forEach(function(e){ var io=subIO(e, meta);
          if(io.in&&io.in.name){ var p=get(io.in.name); if(p){ if(!p.on.length) p.on.push(''); p.tagged=true; } } if(io.out&&io.out.name){ var q=get(io.out.name); if(q){ if(!q.off.length) q.off.push(''); q.tagged=true; } } }); }
      out.players.forEach(function(p){ p.s=derive(p.gi); p.played=p.started||p.on.length>0||p.tagged||(p.min||0)>0; });
      // sheet order: starters by number, then the rest by number, then names off the sheet
      var num=function(p){ return p.no===''?1e6:+p.no; };
      out.players.sort(function(a,b){ return (a.onSheet?0:1)-(b.onSheet?0:1)||(a.started?0:1)-(b.started?0:1)||num(a)-num(b)||a.name.localeCompare(b.name); });
      if(out.hasSheet&&TS&&typeof TS.pitchLayout==='function'){ try{ var L=TS.pitchLayout(meta, sd); out.layout={lines:L.lines.map(function(l){ return l.map(function(r){ return nk(r.name); }); }), bench:L.bench.map(function(r){ return nk(r.name); })}; }catch(_){ out.layout=null; } }
      return out;
    }
    return {meta:meta, home:side('home'), away:side('away')};
  }
  // "1-3" (goals - points, a two-pointer adds 2); '' when he did not score
  function scoreTxt(p){ return (p.goals||p.ones||p.twos)?p.goals+'-'+(p.ones+2*p.twos):''; }
  // the whole-team table's columns for this side: [group, key, label, value(p)] — columns the game cannot fill are left out
  function tableCols(S){
    var c=[], gi=S.hasGI, sh=!!S.shotsFrom, as=!!S.assistsFrom, EK={shots:'shots', scores:'scores', ones:'ones', twos:'twos', goals:'goals', atk:'gi:Attack', sa:'shotAst', sca:'scoreAst', blk:'gi:Block', tc:'gi:Tackle Made', td:'gi:Change of Direction', tm:'gi:Tackle Missed', hit:'gi:Hit', brk:'gi:Break-Ball', top:'gi:Turnover For', tom:'gi:Turnover Against', card:'cards',
      cp:'gi:Contest Won', cm:'gi:Contest Lost', poss:'gi:Possession', run:'gi:Attacking Run', dt:'gi:Defensive Shadowing', kpp:'gi:Kickpass Made', kpm:'gi:Kickpass Lost', hpp:'gi:Handpass Made', hpm:'gi:Handpass Lost', ko:'gi:Kickout Won'},   // ek: the p.ev list behind the column (the page plays its clips)
      add=function(g,k,l,f){ c.push({g:g, k:k, l:l, v:f, ek:EK[k]||''}); }, s=function(k){ return function(p){ return p.s[k]; }; };
    if(sh){ add('ATTACKING','shots','Shots',function(p){ return p.shots; }); add('ATTACKING','scores','Scores',function(p){ return p.scores; }); add('ATTACKING','ones','1 Pt',function(p){ return p.ones; });
      add('ATTACKING','twos','2 Pt',function(p){ return p.twos; }); add('ATTACKING','goals','Goals',function(p){ return p.goals; }); }
    if(gi) add('ATTACKING','atk','Atks',s('attInv'));
    if(as){ add('ASSISTING','sa','Sht Ast',function(p){ return p.shotAst; }); add('ASSISTING','sca','Scr Ast',function(p){ return p.scoreAst; }); }
    if(gi){ add('DEFENSIVE','blk','Blocks',s('blocks')); add('DEFENSIVE','tc','Tck(C)',s('tck')); add('DEFENSIVE','td','Tck(D)',s('tckD')); add('DEFENSIVE','tm','Tck(M)',s('tckM'));
      add('DEFENSIVE','hit','Hits',s('hits')); add('DEFENSIVE','brk','Brk W',s('brkW')); add('DEFENSIVE','top','TO+',s('toP')); add('TURNOVERS','tom','TO−',s('toM')); }
    add('TURNOVERS','card','Card',function(p){ return p.cards.length; });
    if(gi){ add('CONTESTS','cp','Con+',s('conP')); add('CONTESTS','cm','Con−',s('conM'));
      add('PERSONAL','poss','Poss',s('poss')); add('PERSONAL','run','Att Run',s('attRun')); add('PERSONAL','dt','Def Trk',s('defTrk')); add('PERSONAL','kpp','KP+',s('kpP')); add('PERSONAL','kpm','KP−',s('kpM'));
      add('PERSONAL','hpp','HP+',s('hpP')); add('PERSONAL','hpm','HP−',s('hpM')); add('PERSONAL','ko','KO Won',s('koP')); }
    return c;
  }
  function tableRows(S){ return S.players.filter(function(p){ return p.played; }); }

  // ═══ drawing (browser) ═══
  var FONT='"Barlow Condensed","Barlow",Arial,sans-serif', FONT2='"Barlow",Arial,sans-serif';
  var GCOL={ATTACKING:'#ff6b6b', ASSISTING:'#ffc53d', DEFENSIVE:'#4ade80', TURNOVERS:'#fb923c', CONTESTS:'#60a5fa', PERSONAL:'#c084fc'};
  var GCOL_L={ATTACKING:'#b91c1c', ASSISTING:'#a16207', DEFENSIVE:'#15803d', TURNOVERS:'#c2410c', CONTESTS:'#1d4ed8', PERSONAL:'#7e22ce'};
  function loadImg(src, cors){ return new Promise(function(res){ if(!src||typeof Image==='undefined') return res(null); var i=new Image(); if(cors) i.crossOrigin='anonymous';
    i.onload=function(){ res(i); }; i.onerror=function(){ res(null); }; i.src=src; setTimeout(function(){ res(null); }, 8000); }); }
  function isCross(src){ try{ return /^https?:/i.test(String(src||''))&&String(src).indexOf(root.location.origin)!==0; }catch(_){ return true; } }
  function initials(n){ if(F('cohPlayerInitials')) return root.cohPlayerInitials(n); var w=tidy(n).split(' ').filter(Boolean); return (w.length>1?w[0][0]+w[w.length-1][0]:String(w[0]||'?').slice(0,2)).toUpperCase(); }
  function lum(hex){ var m=/^#?([0-9a-f]{6})$/i.exec(String(hex||'').trim()); if(!m) return 128; var v=parseInt(m[1],16); return 0.299*(v>>16&255)+0.587*(v>>8&255)+0.114*(v&255); }
  function fit(ctx, text, maxW, weight, size, fam, min){ var sz=size; do{ ctx.font=weight+' '+sz+'px '+(fam||FONT); if(ctx.measureText(text).width<=maxW) break; sz-=1; }while(sz>(min||10)); return sz; }
  function rr(ctx, x, y, w, h, r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }
  // a player's face in a circle: his photo, else his initials on the team colour
  function face(ctx, img, cx, cy, r, col, name){
    ctx.save(); ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.closePath(); ctx.fillStyle=col; ctx.fill(); ctx.clip();
    if(img){ var s=Math.max(2*r/img.width, 2*r/img.height), w=img.width*s, h=img.height*s; ctx.drawImage(img, cx-w/2, cy-r, w, h); }
    else { ctx.fillStyle=lum(col)>150?'#111':'#fff'; ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.font='800 '+Math.round(r*0.85)+'px '+FONT; ctx.fillText(initials(name), cx, cy+r*0.04); }
    ctx.restore(); ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.strokeStyle='rgba(255,255,255,.9)'; ctx.lineWidth=Math.max(2, r*0.06); ctx.stroke(); ctx.textBaseline='alphabetic';
  }
  function photosFor(S, o){
    o=o||{}; if(o.noPhotos||!F('cohPhotoSrc')) return Promise.resolve(new Map());
    var ready=F('cohPhotosReady')?root.cohPhotosReady([S.team]):Promise.resolve(true);
    return Promise.resolve(ready).catch(function(){ return false; }).then(function(){
      return Promise.all(S.players.map(function(p){ var src=null; try{ src=root.cohPhotoSrc(S.team, p.name); }catch(_){ } return loadImg(src, true).then(function(im){ return [p.key, im]; }); }));
    }).then(function(a){ return new Map(a.filter(function(x){ return x[1]; })); });
  }
  function fontsReady(){ try{ if(root.document&&document.fonts&&document.fonts.load) return Promise.all(['700','800','900'].map(function(w){ return document.fonts.load(w+' 20px "Barlow Condensed"'); }).concat([document.fonts.load('600 20px "Barlow"')])).catch(function(){}); }catch(_){ } return Promise.resolve(); }
  function header(ctx, W, model, S, title, o, light){
    var meta=model.meta||{}, sub=[tidy(meta.title)||(tidy(meta.homeTeam)+' v '+tidy(meta.awayTeam)), o.dateTxt||'', tidy(meta.competition||'')].filter(Boolean).join('  ·  ');
    ctx.fillStyle=o.teamCol||'#22c55e'; ctx.fillRect(0,0,W,10);
    ctx.textAlign='left'; ctx.fillStyle=light?'#0f172a':'#fff'; ctx.font='900 46px '+FONT; ctx.fillText(UP(S.team)+'  ·  '+title, 40, 70);
    ctx.fillStyle=light?'#475569':'#b6c2d9'; ctx.font='600 22px '+FONT2; ctx.fillText(sub, 40, 104);
    if(o.crest){ var h=84, w=o.crest.width*(h/o.crest.height); ctx.drawImage(o.crest, W-40-w, 24, w, h); }
  }
  function footer(ctx, W, H, text, light){ ctx.textAlign='left'; ctx.fillStyle=light?'#64748b':'#8492ad'; var fs=fit(ctx, text, W-80-130, '500', 17, FONT2, 9); ctx.font='500 '+fs+'px '+FONT2; ctx.fillText(text, 40, H-22); ctx.textAlign='right'; ctx.font='800 17px '+FONT; ctx.fillText('COHESION', W-40, H-22); }

  // ── TEAM SHEET ──
  function drawSheet(model, sd, o){
    o=o||{}; var S=model[sd];
    return Promise.all([fontsReady(), photosFor(S, o)]).then(function(r){
      var ph=r[1], W=1600, by=new Map(S.players.map(function(p){ return [p.key, p]; })), hits=[], col=o.teamCol||'#1f8a4c';
      var lines=S.layout?S.layout.lines.map(function(l){ return l.map(function(k){ return by.get(k); }).filter(Boolean); }).filter(function(l){ return l.length; }):[];
      var onPitch=new Set(); lines.forEach(function(l){ l.forEach(function(p){ onPitch.add(p.key); }); });
      var rest=S.players.filter(function(p){ return !onPitch.has(p.key)&&(S.hasSheet?(p.onSheet||p.played):p.played); });
      var PER=8, ROWH=190, benchRows=Math.ceil(rest.length/PER), TOP=130, PITCH=lines.length?lines.length*ROWH+40:0, BEN=benchRows?70+benchRows*ROWH:0, H=TOP+PITCH+BEN+70;
      var cv=document.createElement('canvas'); cv.width=W; cv.height=H; var ctx=cv.getContext('2d');
      ctx.fillStyle='#0d1424'; ctx.fillRect(0,0,W,H);
      header(ctx, W, model, S, 'TEAM SHEET', o, false);
      var tile=function(p, cx, y, onGrass){
        var r=46, cy=y+r+6; face(ctx, ph.get(p.key), cx, cy, r, col, p.name);
        if(p.no!==''){ ctx.beginPath(); ctx.arc(cx-r*0.78, cy-r*0.72, 17, 0, Math.PI*2); ctx.fillStyle='#fff'; ctx.fill(); ctx.fillStyle='#111'; ctx.textAlign='center'; ctx.font='800 19px '+FONT; ctx.fillText(p.no, cx-r*0.78, cy-r*0.72+7); }
        p.cards.forEach(function(k, i){ ctx.fillStyle=k==='red'?'#ef4444':k==='black'?'#111':'#facc15'; ctx.strokeStyle='#fff'; ctx.lineWidth=1.5; rr(ctx, cx+r*0.55+i*16, cy-r-2, 14, 20, 2); ctx.fill(); ctx.stroke(); });
        ctx.textAlign='center'; ctx.fillStyle='#fff'; var sz=fit(ctx, p.name, 184, '800', 23, FONT, 14); ctx.font='800 '+sz+'px '+FONT;
        ctx.shadowColor='rgba(0,0,0,.6)'; ctx.shadowBlur=onGrass?4:0; ctx.fillText(p.name, cx, cy+r+26); ctx.shadowBlur=0;
        var bits=[]; var sc=scoreTxt(p); if(sc) bits.push({t:sc, c:'#fde047'});
        p.on.forEach(function(t){ bits.push({t:'▲ ON'+(t?' '+t:''), c:'#86efac'}); }); p.off.forEach(function(t){ bits.push({t:'▼ OFF'+(t?' '+t:''), c:'#fca5a5'}); });
        if(bits.length){ ctx.font='800 19px '+FONT; var gap=12, tw=bits.reduce(function(a,b){ return a+ctx.measureText(b.t).width; }, 0)+gap*(bits.length-1), x=cx-tw/2;
          ctx.textAlign='left'; bits.forEach(function(b){ ctx.fillStyle=b.c; ctx.fillText(b.t, x, cy+r+50); x+=ctx.measureText(b.t).width+gap; }); }
        hits.push({x:cx-96, y:y, w:192, h:ROWH-8, key:p.key, name:p.name});
      };
      var y=TOP;
      if(lines.length){
        var g=ctx.createLinearGradient(0,y,0,y+PITCH); g.addColorStop(0,'#1d7a34'); g.addColorStop(1,'#16622a'); ctx.fillStyle=g; rr(ctx, 40, y, W-80, PITCH, 18); ctx.fill();
        for(var i=0;i<lines.length;i++){ if(i%2){ ctx.fillStyle='rgba(255,255,255,.045)'; ctx.fillRect(40, y+20+i*ROWH, W-80, ROWH); } }
        ctx.strokeStyle='rgba(255,255,255,.35)'; ctx.lineWidth=3; rr(ctx, 52, y+12, W-104, PITCH-24, 12); ctx.stroke();
        // the forwards at the top: the team attacks up the page
        lines.slice().reverse().forEach(function(l, i){ var n=l.length, yy=y+26+i*ROWH; l.forEach(function(p, j){ tile(p, 40+(W-80)*(j+1)/(n+1), yy, true); }); });
        y+=PITCH;
      }
      if(rest.length){
        ctx.textAlign='left'; ctx.fillStyle='#b6c2d9'; ctx.font='800 24px '+FONT;
        ctx.fillText(S.hasSheet?'SUBSTITUTES':'PLAYERS NAMED ON THE TAGS  ·  no team sheet for '+S.team+' in this game', 40, y+46);
        rest.forEach(function(p, i){ tile(p, 40+(W-80)*((i%PER)+0.5)/PER, y+62+Math.floor(i/PER)*ROWH, false); });
      }
      if(!lines.length&&!rest.length){ ctx.textAlign='center'; ctx.fillStyle='#b6c2d9'; ctx.font='700 28px '+FONT; ctx.fillText('No team sheet and no named players for '+S.team+' in this game.', W/2, TOP+60); }
      footer(ctx, W, H, 'Yellow = score (goals-points)  ·  ▲ came on  ·  ▼ went off'+(S.minutesOk?'':'  ·  sub minutes not available'+(S.minutesWhy?' ('+S.minutesWhy+')':''))+'  ·  click a player for his card', false);
      return {canvas:cv, hits:hits};
    });
  }

  // ── PLAYER CARD ── (the COHESION dashboard look: panels of tiles, won / lost bars, the page's own pitch map)
  function pct(a, b){ return b>0?Math.round(100*a/b)+'%':''; }
  // what the card says, as data (the drawing below only lays it out). o.koMap: the kickouts he TOOK in this game
  // (the page works it out) — a player with any is that game's goalkeeper and gets the kickout map, not the shot map.
  function cardPanels(S, p, o){
    o=o||{}; var s=p.s, gi=S.hasGI, KO=o.koMap&&o.koMap.total>0?o.koMap:null, SM=o.shotMap&&o.shotMap.img?o.shotMap:null;
    var EV=p.ev||{}, KE=(KO&&KO.ev)||{};
    // ev(...keys): the rows behind a number, each once, in game order ('Label' = his own tag of that name)
    var ev=function(){ var out=[]; [].slice.call(arguments).forEach(function(k){ (EV[k]||EV['gi:'+k]||[]).forEach(function(e){ if(out.indexOf(e)<0) out.push(e); }); }); return out.sort(function(a, b){ return tOf(a)-tOf(b); }); };
    var T=function(l, v, sub, hi, e){ if(Array.isArray(sub)){ e=sub; sub=''; } else if(Array.isArray(hi)){ e=hi; hi=false; } return {l:l, v:v, sub:sub||'', hi:!!hi, ev:e||[]}; }, frac=function(a, n, e){ return T('', a+'/'+n, pct(a, n), false, e); };
    var B=function(l, a, b, ka, kb){ return {l:l, a:a, b:b, evA:ev(ka), evB:ev(kb)}; };
    var tiles=function(n, items){ return {t:'tiles', n:n, items:items}; }, lab=function(l, t){ t.l=l; return t; };
    var left=[], mid=[], right=[], head=[];
    // left: when he played, his discipline
    left.push({title:'Game time', blocks:[tiles(2, [T('Minutes', S.minutesOk&&p.min!=null?Math.round(p.min):'–'), T('Started', p.started?'Yes':'No'), T('Came on', p.on.length?(p.on.filter(Boolean).join(', ')||'Yes'):'–'), T('Went off', p.off.length?(p.off.filter(Boolean).join(', ')||'Yes'):'–')])]});
    var cards=p.cards.length?p.cards.map(function(k){ return k==='card'?'Yes':k[0].toUpperCase()+k.slice(1); }).join(', '):0;
    left.push({title:'Discipline', blocks:[gi?tiles(3, [T('Fouls', s.fouls, ev('Foul')), T('Frees lost', s.freeLost, ev('Free Conceded')), T('Cards', cards, ev('cards'))]):tiles(1, [T('Cards', cards, ev('cards'))])]});
    // the headline row
    if(S.shotsFrom) head.push(T('Score', scoreTxt(p)||'0-0', p.pts+' pt'+(p.pts===1?'':'s'), true, ev('scores')));
    if(KO) head.push(lab('Kickouts won', frac(KO.won, KO.total, KE.won)));
    if(gi){ if(KO) head.push(T('Shots saved', s.gkSave, ev('GK Shot Saved'))); head.push(T('Possessions', s.poss, ev('Possession'))); if(!KO){ head.push(T('Def. involvements', s.defInv, ev('Defensive Shadowing','Tackle Made','Change of Direction','Block','Hit','Turnover For'))); head.push(T('Attack involvements', s.attInv, ev('Attack'))); } }
    if(head.length) mid.push({title:'Headline', blocks:[tiles(head.length, head)]});
    // shooting (the map goes with it for an outfield player)
    var shooting=null;
    if(S.shotsFrom){ var st=[];
      if(p.openSc!=null){ st.push(lab('Open play', frac(p.openSc, p.open, ev('open')))); st.push(lab('Dead ball', frac(p.deadSc, p.dead, ev('dead')))); } else { st.push(T('Open play', p.open, 'shots', false, ev('open'))); st.push(T('Dead ball', p.dead, 'shots', false, ev('dead'))); }
      if(S.assistsFrom){ st.push(T('Shot assists', p.shotAst, ev('shotAst'))); st.push(T('Score assists', p.scoreAst, ev('scoreAst'))); }
      shooting={title:'Shooting', small:p.scores+' from '+p.shots+(p.shots?' · '+pct(p.scores, p.shots):'')+'  ·  goals '+p.goals+' · 2-pt '+p.twos+' · 1-pt '+p.ones, blocks:[tiles(st.length, st)]};
      if(!KO&&SM) shooting.blocks.push({t:'map', img:SM.img, ratio:SM.ratio, key:SM.key||[], dots:SM.dots||[], cap:'His shots ('+SM.n+') · goal at the top'});
    } else if(S.assistsFrom) shooting={title:'Assists', blocks:[tiles(2, [T('Shot assists', p.shotAst, ev('shotAst')), T('Score assists', p.scoreAst, ev('scoreAst'))])]};
    if(KO){ var kb=[tiles(4, [T('Won clean', KO.wonClean, KE.wonClean), T('Break won', KO.breakWon, KE.breakWon), T('Break lost', KO.breakLost, KE.breakLost), T('Lost clean', KO.lostClean, KE.lostClean)])];
      if(KO.img) kb.push({t:'map', img:KO.img, ratio:KO.ratio, key:KO.key||[], dots:KO.dots||[], cap:'Where his kickouts landed ('+KO.located+' of '+KO.total+' located) · his 20m line at the top'});
      else kb.push({t:'cap', text:'No landing spots tagged on his kickouts in this game, so there is no map.'});
      mid.push({title:'Kickouts taken', small:KO.won+' won · '+KO.lost+' lost · '+pct(KO.won, KO.total)+(KO.other?'  ·  '+KO.other+' free / sideline / untyped':''), blocks:kb}); }
    else if(shooting) mid.push(shooting);
    // right
    var gkAny=gi&&(s.gkP+s.gkM+s.gkSave+s.gkConc+s.gkFieldP+s.gkFieldM>0);
    if(gi&&(KO||gkAny)) right.push({title:'Goalkeeping', blocks:[tiles(3, [T('Shots saved', s.gkSave, ev('GK Shot Saved')), T('Shots conceded', s.gkConc, ev('GK Shot Conceded')), T('Fielding', s.gkFieldP, s.gkFieldM+' lost', false, ev('GK Fielding +'))]), {t:'bars', items:[B('Goalkeeper +/−', s.gkP, s.gkM, 'Goalkeeper +', 'Goalkeeper -')]}]});
    if(KO&&shooting) right.push(shooting);
    var tackling=null, carrying=null;
    if(gi){ tackling={title:'Tackling', small:'his own tags', blocks:[tiles(3, [T('Tackles', s.tck, ev('Tackle Made')), T('Change of dir.', s.tckD, ev('Change of Direction')), T('Missed', s.tckM, ev('Tackle Missed')), T('Hits', s.hits, ev('Hit')), T('Blocks', s.blocks, ev('Block')), T('Def. shadowing', s.defTrk, ev('Defensive Shadowing'))])]};
      carrying={title:'Carrying', blocks:[tiles(4, [T('Attacking runs', s.attRun, ev('Attacking Run')), T('Solo & go', s.solo, ev('Solo & Go')), T('Break-ball', s.brkW, ev('Break-Ball')), T('Frees won', s.freeWon, ev('Free Won'))])]}; }
    if(S.hasTko){ var k=p.tko||{rows:0,'CONTACT':0,'CHANGE OF DIRECTION':0,'FOUL CONCEDED':0,'MISSED TACKLE':0};
      var tb=[{t:'cap', text:'Outcomes on the team TACKLE rows that name him ('+k.rows+' row'+(k.rows===1?'':'s')+'):'}, tiles(4, [T('Contact', k['CONTACT'], ev('tko:CONTACT')), T('Chg of dir.', k['CHANGE OF DIRECTION'], ev('tko:CHANGE OF DIRECTION')), T('Foul conc.', k['FOUL CONCEDED'], ev('tko:FOUL CONCEDED')), T('Missed', k['MISSED TACKLE'], ev('tko:MISSED TACKLE'))])];
      if(tackling) tackling.blocks=tackling.blocks.concat(tb); else tackling={title:'Tackling', blocks:tb}; }
    var any=function(P){ return P.blocks.some(function(b){ return b.t==='tiles'&&b.items.some(function(i){ return +i.v>0; }); }); };
    if(tackling&&(!KO||any(tackling))) right.push(tackling);   // a goalkeeper's card keeps these two only when he has something in them
    if(gi){ var bars=[B('Kick pass', s.kpP, s.kpM, 'Kickpass Made', 'Kickpass Lost'), B('Hand pass', s.hpP, s.hpM, 'Handpass Made', 'Handpass Lost'), B('Contests', s.conP, s.conM, 'Contest Won', 'Contest Lost')]; if(!KO) bars.push(B('Kickouts', s.koP, s.koM, 'Kickout Won', 'Kickout Lost')); var tb2=B('Turnovers', s.toP, s.toM, 'Turnover For', 'Turnover Against'); tb2.nopct=true; bars.push(tb2);
      right.push({title:'On the ball', small:'won / lost', blocks:[{t:'bars', items:bars}]}); }
    if(carrying&&(!KO||any(carrying))) right.push(carrying);
    if(!gi) right.push({title:'Player tags', blocks:[{t:'cap', text:'No player tags for '+S.team+' in this game: only what the team rows give is shown.'}]});
    var foot=[]; if(S.shotsFrom) foot.push(S.shotsFrom==='own'?'Scores from his own tags (the shot rows name nobody)':'Scores from the team shot rows'); if(gi) foot.push('tackles from his own tags');
    if(KO) foot.push('he took '+KO.total+' kickout'+(KO.total===1?'':'s')+', so the kickout map takes the place of the shot map');
    return {keeper:!!KO, left:left, mid:mid, right:right, foot:foot.join('  ·  ')};
  }
  var BR={bg:'#0d0e13', panel:'#15161d', card:'#1b1c25', line:'#2a2b37', t1:'#ececf1', t2:'#a0a0ae', t3:'#6d6d7a', acc:'#4fc3f7', g:'#22c55e', r:'#ef4444'};
  function drawCard(model, sd, key, o){
    o=o||{}; var S=model[sd], p=S.players.find(function(x){ return x.key===key; });
    if(!p) return Promise.reject(new Error('That player is not in this game.'));
    return Promise.all([fontsReady(), o.noPhotos||!F('cohPhotoSrc')?null:Promise.resolve(F('cohPhotosReady')?root.cohPhotosReady([S.team]):true).catch(function(){}).then(function(){ var src=null; try{ src=root.cohPhotoSrc(S.team, p.name); }catch(_){ } return loadImg(src, true); })]).then(function(r){
      var img=r[1], P=cardPanels(S, p, o), K=1.5, W=1600, PAD=28, GAP=16, LW=330, CW=(W-2*PAD-LW-2*GAP)/2, HEAD=92, col=o.teamCol||'#1f8a4c';
      var sp=function(ctx, v){ try{ ctx.letterSpacing=v+'px'; }catch(_){ } };
      // heights first (the card is as tall as its tallest column)
      var tileH=function(b){ return b.items.some(function(i){ return i.sub; })?84:68; };
      var blockH=function(b, w){ if(b.t==='tiles') return Math.ceil(b.items.length/b.n)*(tileH(b)+10)-10; if(b.t==='bars') return b.items.length*32-4; if(b.t==='cap') return 18;
        if(b.t==='map') return Math.round((w-36)*b.ratio)+8+keyLines(b, w-36)*20+22; return 0; };
      var mctx=document.createElement('canvas').getContext('2d');
      var keyLines=function(b, w){ mctx.font='500 12.5px '+FONT2; var x=0, n=1; (b.key||[]).forEach(function(k){ var ww=18+mctx.measureText(k.l).width+16; if(x+ww>w&&x>0){ n++; x=0; } x+=ww; }); return (b.key&&b.key.length)?n:0; };
      var panelH=function(pn, w){ return 16+26+pn.blocks.reduce(function(a, b){ return a+blockH(b, w)+12; }, 0)+4; };
      var WHO=330, colH=function(list, w, extra){ return list.reduce(function(a, pn){ return a+panelH(pn, w)+GAP; }, extra||0)-GAP; };
      var bodyH=Math.max(colH(P.left, LW, WHO+GAP), colH(P.mid, CW), colH(P.right, CW), 400), H=HEAD+GAP+bodyH+GAP+38;
      var cv=document.createElement('canvas'); cv.width=W*K; cv.height=Math.round(H*K); var ctx=cv.getContext('2d'); ctx.scale(K, K);
      // what a click plays: {x,y,w,h (canvas pixels), label, ev (the tagged rows)} — the page turns a click into a clip queue
      var hits=[], hit=function(x, y, w, h, label, e){ if(e&&e.length) hits.push({x:x*K, y:y*K, w:w*K, h:h*K, label:label, ev:e}); }; cv.__hits=hits;
      ctx.fillStyle=BR.bg; ctx.fillRect(0,0,W,H);
      // the two teams' colours along the top, then the brand bar
      ctx.fillStyle=o.hexH||col; ctx.fillRect(0,0,W/2,8); ctx.fillStyle=o.hexA||col; ctx.fillRect(W/2,0,W/2,8);
      ctx.textAlign='left'; ctx.font='800 32px '+FONT; sp(ctx, 1.6); var lx=PAD;
      [['CO', BR.t1], ['HE', BR.acc], ['SION', BR.t1]].forEach(function(a){ ctx.fillStyle=a[1]; ctx.fillText(a[0], lx, 60); lx+=ctx.measureText(a[0]).width; });
      ctx.font='700 13px '+FONT; sp(ctx, 1.8); var tw=ctx.measureText('PLAYER CARD').width+24; ctx.strokeStyle=BR.acc; ctx.lineWidth=1; rr(ctx, lx+16, 39, tw, 24, 12); ctx.stroke(); ctx.fillStyle=BR.acc; ctx.fillText('PLAYER CARD', lx+28, 56);
      sp(ctx, 0.8); var meta=model.meta||{}, l1=UP(o.scoreTxt||tidy(meta.title)||(tidy(meta.homeTeam)+' v '+tidy(meta.awayTeam))), l2=[tidy(meta.competition||''), o.dateTxt||''].filter(Boolean).join(' · ');
      ctx.textAlign='right'; ctx.fillStyle=BR.t1; var s1=fit(ctx, l1, 900, '800', 26, FONT, 14); ctx.font='800 '+s1+'px '+FONT; ctx.fillText(l1, W-PAD, l2?48:58);
      sp(ctx, 0); if(l2){ ctx.fillStyle=BR.t2; ctx.font='600 17px '+FONT2; ctx.fillText(l2, W-PAD, 74); }
      ctx.fillStyle=BR.line; ctx.fillRect(0, HEAD, W, 1);
      var panel=function(x, y, w, h){ ctx.fillStyle=BR.panel; rr(ctx, x, y, w, h, 14); ctx.fill(); ctx.strokeStyle=BR.line; ctx.lineWidth=1; ctx.stroke(); };
      var drawTiles=function(b, x, y, w){ var th=tileH(b), cw=(w-(b.n-1)*10)/b.n;
        b.items.forEach(function(it, i){ var tx=x+(i%b.n)*(cw+10), ty=y+Math.floor(i/b.n)*(th+10);
          ctx.fillStyle=BR.card; rr(ctx, tx, ty, cw, th, 10); ctx.fill(); ctx.strokeStyle=it.hi?BR.acc:BR.line; ctx.lineWidth=1; ctx.stroke();
          ctx.textAlign='left'; ctx.fillStyle=BR.t2; sp(ctx, 0.9); var lab=UP(it.l), ls=fit(ctx, lab, cw-22, '600', 11.5, FONT2, 8); ctx.font='600 '+ls+'px '+FONT2; ctx.fillText(lab, tx+12, ty+22);
          sp(ctx, 0); ctx.fillStyle=it.hi?BR.acc:BR.t1; var v=String(it.v), vs=fit(ctx, v, cw-22, '800', 34, FONT, 16); ctx.font='800 '+vs+'px '+FONT; ctx.fillText(v, tx+12, ty+56);
          if(it.sub){ ctx.fillStyle=BR.t3; ctx.font='500 12px '+FONT2; ctx.fillText(it.sub, tx+12, ty+74); }
          hit(tx, ty, cw, th, it.l, it.ev); });
        return Math.ceil(b.items.length/b.n)*(th+10)-10; };
      var drawBars=function(b, x, y, w){ b.items.forEach(function(it, i){ var yy=y+i*32, n=it.a+it.b, bx=x+124, bw=w-124-140;
          ctx.textAlign='left'; ctx.fillStyle=BR.t1; ctx.font='600 16px '+FONT2; ctx.fillText(it.l, x, yy+19);
          ctx.fillStyle=n?'rgba(239,68,68,.55)':BR.line; rr(ctx, bx, yy+8, bw, 12, 6); ctx.fill();
          if(it.a>0){ ctx.save(); rr(ctx, bx, yy+8, bw, 12, 6); ctx.clip(); ctx.fillStyle=BR.g; ctx.fillRect(bx, yy+8, bw*it.a/n, 12); ctx.restore(); }
          ctx.font='800 20px '+FONT; ctx.textAlign='right'; var nx=x+w-56; ctx.fillStyle=BR.r; ctx.fillText(String(it.b), nx, yy+21); nx-=ctx.measureText(String(it.b)).width+4; ctx.fillStyle=BR.t3; ctx.fillText('/', nx, yy+21); nx-=ctx.measureText('/').width+4; ctx.fillStyle=BR.g; ctx.fillText(String(it.a), nx, yy+21);
          ctx.fillStyle=BR.t2; ctx.font='700 17px '+FONT; ctx.fillText(n&&!it.nopct?pct(it.a, n):'–', x+w, yy+20);
          // won = the green part of the bar and the green number; lost = the red part and the red number
          var split=n?bw*it.a/n:0, numL, slash;
          hit(bx, yy+2, split, 26, it.l+' won', it.evA); hit(bx+split, yy+2, bw-split, 26, it.l+' lost', it.evB);
          ctx.font='800 20px '+FONT; numL=x+w-56-ctx.measureText(it.b+'/'+it.a).width-22; slash=x+w-56-ctx.measureText(String(it.b)).width-8;
          hit(numL, yy+2, slash-numL, 26, it.l+' won', it.evA); hit(slash, yy+2, x+w-52-slash, 26, it.l+' lost', it.evB); });
        return b.items.length*32-4; };
      var drawMap=function(b, x, y, w){ var mh=Math.round(w*b.ratio); ctx.save(); rr(ctx, x, y, w, mh, 8); ctx.clip(); ctx.drawImage(b.img, x, y, w, mh); ctx.restore();
        var kx=x, ky=y+mh+22; ctx.font='500 12.5px '+FONT2; ctx.textAlign='left';
        (b.key||[]).forEach(function(k){ var ww=18+ctx.measureText(k.l).width+16; if(kx+ww>x+w&&kx>x){ kx=x; ky+=20; }
          if(k.shape==='ring'){ ctx.strokeStyle=k.c; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(kx+6, ky-4, 4.5, 0, Math.PI*2); ctx.stroke(); }
          else { ctx.fillStyle=k.c; if(k.shape==='sq') ctx.fillRect(kx+1, ky-9, 10, 10); else { ctx.beginPath(); ctx.arc(kx+6, ky-4, 5.5, 0, Math.PI*2); ctx.fill(); } }
          ctx.fillStyle=BR.t2; ctx.fillText(k.l, kx+18, ky); kx+=ww; });
        (b.dots||[]).forEach(function(d){ hit(x+d.fx*w-9, y+d.fy*mh-9, 18, 18, d.label||'', [d.e]); });
        var kl=keyLines(b, w); ky=y+mh+8+kl*20+16; ctx.fillStyle=BR.t3; ctx.font='500 12.5px '+FONT2; ctx.fillText(b.cap||'', x, ky);
        return mh+8+kl*20+22; };
      var drawPanel=function(pn, x, y, w){ var h=panelH(pn, w); panel(x, y, w, h);
        ctx.textAlign='left'; ctx.fillStyle=BR.acc; ctx.font='700 14px '+FONT; sp(ctx, 2.2); ctx.fillText(UP(pn.title), x+18, y+30); sp(ctx, 0);
        if(pn.small){ ctx.textAlign='right'; ctx.fillStyle=BR.t3; var ss=fit(ctx, pn.small, w-36-ctx.measureText(UP(pn.title)).width-60, '500', 12.5, FONT2, 9); ctx.font='500 '+ss+'px '+FONT2; ctx.fillText(pn.small, x+w-18, y+30); }
        var by=y+16+26;
        pn.blocks.forEach(function(b){ var bh=0;
          if(b.t==='tiles') bh=drawTiles(b, x+18, by, w-36); else if(b.t==='bars') bh=drawBars(b, x+18, by, w-36); else if(b.t==='map') bh=drawMap(b, x+18, by, w-36);
          else if(b.t==='cap'){ ctx.textAlign='left'; ctx.fillStyle=BR.t2; var cs=fit(ctx, b.text, w-36, '500', 13, FONT2, 9); ctx.font='500 '+cs+'px '+FONT2; ctx.fillText(b.text, x+18, by+13); bh=18; }
          by+=bh+12; });
        return h; };
      // left column: who he is
      var y0=HEAD+GAP, x=PAD, y=y0; panel(x, y, LW, WHO);
      var cx=x+LW/2, cy=y+26+95, R=95; ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI*2); ctx.closePath(); ctx.fillStyle=col; ctx.fill(); ctx.clip();
      if(img){ var sc=Math.max(2*R/img.width, 2*R/img.height), iw=img.width*sc, ih=img.height*sc; ctx.drawImage(img, cx-iw/2, cy-R, iw, ih); }
      else { ctx.fillStyle=lum(col)>150?'#111':'#fff'; ctx.textAlign='center'; ctx.font='900 84px '+FONT; ctx.fillText(initials(p.name), cx, cy+29); }
      ctx.restore(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI*2); ctx.strokeStyle=BR.t1; ctx.lineWidth=4; ctx.stroke();
      if(p.no!==''){ var bx=cx-R+23, bY=cy-R+33; ctx.beginPath(); ctx.arc(bx, bY, 29, 0, Math.PI*2); ctx.fillStyle=BR.t1; ctx.fill(); ctx.strokeStyle=BR.bg; ctx.lineWidth=3; ctx.stroke(); ctx.fillStyle=BR.bg; ctx.textAlign='center'; ctx.font='800 30px '+FONT; ctx.fillText(String(p.no), bx, bY+10.5); }
      ctx.textAlign='center'; ctx.fillStyle=BR.t1; sp(ctx, 0.8); var nm=UP(p.name), ns=fit(ctx, nm, LW-36, '800', 40, FONT, 20); ctx.font='800 '+ns+'px '+FONT; ctx.fillText(nm, cx, y+26+190+48);
      ctx.fillStyle=BR.t2; ctx.font='700 15px '+FONT; sp(ctx, 2.4); ctx.fillText(UP(S.team)+(P.keeper?' · GOALKEEPER':p.no!==''?' · #'+p.no:''), cx, y+26+190+76); sp(ctx, 0);
      y+=WHO+GAP; P.left.forEach(function(pn){ y+=drawPanel(pn, x, y, LW)+GAP; });
      x=PAD+LW+GAP; y=y0; P.mid.forEach(function(pn){ y+=drawPanel(pn, x, y, CW)+GAP; });
      x+=CW+GAP; y=y0; P.right.forEach(function(pn){ y+=drawPanel(pn, x, y, CW)+GAP; });
      ctx.textAlign='left'; ctx.fillStyle=BR.t3; var fs=fit(ctx, P.foot, W-2*PAD-220, '500', 13, FONT2, 9); ctx.font='500 '+fs+'px '+FONT2; ctx.fillText(P.foot, PAD, H-16);
      ctx.textAlign='right'; ctx.font='500 13px '+FONT2; ctx.fillText('cohesion-team-analysis', W-PAD, H-16);
      return cv;
    });
  }

  // ── WHOLE-TEAM TABLE ──
  function drawTable(model, sd, o){
    o=o||{}; var S=model[sd], light=!!o.light, cols=tableCols(S), rows=tableRows(S);
    var NAMEW=300, CW=Math.max(74, Math.min(96, Math.floor((2200-NAMEW-80)/Math.max(cols.length,1)))), W=Math.max(1300, 80+NAMEW+cols.length*CW), RH=46, TOP=130, HEADH=92, H=TOP+HEADH+(rows.length+1)*RH+76;
    if(cols.length&&80+NAMEW+cols.length*CW<W) CW=Math.min(130, Math.floor((W-80-NAMEW)/cols.length));
    var cv=document.createElement('canvas'); cv.width=W; cv.height=H; var ctx=cv.getContext('2d');
    var C=light?{bg:'#ffffff', t:'#0f172a', faint:'#cbd5e1', line:'#e2e8f0', alt:'#f8fafc', head:'#f1f5f9', tot:'#e2e8f0'}:{bg:'#0d1424', t:'#ffffff', faint:'#4b5a78', line:'#243149', alt:'#121b30', head:'#17223b', tot:'#1e2c4a'}, GC=light?GCOL_L:GCOL;
    ctx.fillStyle=C.bg; ctx.fillRect(0,0,W,H);
    header(ctx, W, model, S, 'PLAYER PERFORMANCE', o, light);
    var x0=40, y=TOP;
    ctx.fillStyle=C.head; ctx.fillRect(x0, y, W-80, HEADH);
    var gx=x0+NAMEW, i=0;
    while(i<cols.length){ var j=i; while(j<cols.length&&cols[j].g===cols[i].g) j++; var w=(j-i)*CW, cx=gx+i*CW;
      ctx.fillStyle=GC[cols[i].g]; ctx.globalAlpha=light?0.12:0.16; ctx.fillRect(cx, y, w, HEADH+(rows.length+1)*RH); ctx.globalAlpha=1;
      ctx.textAlign='center'; ctx.font='800 20px '+FONT; ctx.fillStyle=GC[cols[i].g]; var lab=cols[i].g; if(ctx.measureText(lab).width>w-6) lab=lab.slice(0,3)+'.'; ctx.fillText(lab, cx+w/2, y+32); i=j; }
    ctx.textAlign='left'; ctx.fillStyle=C.t; ctx.font='800 22px '+FONT; ctx.fillText('PLAYER', x0+14, y+74);
    cols.forEach(function(c, k){ ctx.textAlign='center'; ctx.fillStyle=GC[c.g]; var s=fit(ctx, c.l, CW-8, '800', 21, FONT, 13); ctx.font='800 '+s+'px '+FONT; ctx.fillText(c.l, gx+k*CW+CW/2, y+74); });
    y+=HEADH; var tot=cols.map(function(){ return 0; });
    // o.keepers = this game's goalkeepers (they took a kickout): a keeper's KO Won is the same kickout as the outfield player's win,
    // so his row keeps his number and the SQUAD TOTAL leaves it out
    var gk=o.keepers||[], gkOut=[], hits=[], totEv=cols.map(function(){ return []; });
    rows.forEach(function(p, r){
      if(r%2){ ctx.fillStyle=C.alt; ctx.globalAlpha=light?1:0.55; ctx.fillRect(x0, y, NAMEW, RH); ctx.globalAlpha=1; }
      ctx.strokeStyle=C.line; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(x0, y+RH+0.5); ctx.lineTo(W-40, y+RH+0.5); ctx.stroke();
      ctx.textAlign='left'; ctx.fillStyle=C.t; var nm=(p.no!==''?'#'+p.no+'  ':'')+p.name; var s=fit(ctx, nm, NAMEW-24, '700', 23, FONT, 15); ctx.font='700 '+s+'px '+FONT; ctx.fillText(nm, x0+14, y+31);
      cols.forEach(function(c, k){ var v=+c.v(p)||0, E=(v&&c.ek&&p.ev&&p.ev[c.ek])||[]; if(E.length) hits.push({x:gx+k*CW, y:y, w:CW, h:RH, who:p.name, label:c.l, ev:E.slice().sort(function(a, b){ return tOf(a)-tOf(b); })});
        if(c.k==='ko'&&gk.indexOf(p.key)>=0){ if(v) gkOut.push((p.no!==''?'#'+p.no:p.name)+' '+v); } else { tot[k]+=v; E.forEach(function(e){ if(totEv[k].indexOf(e)<0) totEv[k].push(e); }); } ctx.textAlign='center'; ctx.fillStyle=v?C.t:C.faint; ctx.font=(v?'800 ':'500 ')+'24px '+FONT; ctx.fillText(String(v), gx+k*CW+CW/2, y+32); });
      y+=RH; });
    ctx.fillStyle=C.tot; ctx.fillRect(x0, y, W-80, RH); ctx.textAlign='left'; ctx.fillStyle=C.t; ctx.font='900 23px '+FONT; ctx.fillText('SQUAD TOTAL', x0+14, y+31);
    cols.forEach(function(c, k){ ctx.textAlign='center'; ctx.fillStyle=GC[c.g]; ctx.font='900 25px '+FONT; ctx.fillText(String(tot[k]), gx+k*CW+CW/2, y+32);
      if(totEv[k].length) hits.push({x:gx+k*CW, y:y, w:CW, h:RH, who:S.team, label:c.l+' (squad)', ev:totEv[k].sort(function(a, b){ return tOf(a)-tOf(b); })}); });
    var note=['Sheet order: starters, then the rest'];
    if(S.hasGI) note.push('Tck(C) Tackle Made · Tck(D) Change of Direction · Tck(M) Tackle Missed, from each player’s own tags');
    if(S.shotsFrom) note.push('scores from '+(S.shotsFrom==='team'?'the team shot rows':'the players’ own tags'));
    cv.__tot={}; cols.forEach(function(c, k){ cv.__tot[c.k]=tot[k]; }); cv.__gkOut=gkOut; cv.__hits=hits;   // for the tests
    if(gkOut.length) note.push('KO Won total leaves out the goalkeeper'+(gkOut.length>1?'s':'')+' ('+gkOut.join(', ')+'): each is the same kickout as an outfield player’s win');
    if(!S.hasGI) note.push('no player tags for '+S.team+' in this game: the columns that need them are left out');
    footer(ctx, W, H, note.join('  ·  '), light);
    return cv;
  }

  var api={build:build, derive:derive, tableCols:tableCols, tableRows:tableRows, cardPanels:cardPanels, scoreTxt:scoreTxt, drawSheet:drawSheet, drawCard:drawCard, drawTable:drawTable, loadImg:loadImg, isCross:isCross, nk:nk};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  root.cohMP=api;
})(typeof window!=='undefined'?window:globalThis);
