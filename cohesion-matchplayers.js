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
          shotAst:0, scoreAst:0, cards:[], gi:{}, giRows:0, tagged:false}; P.set(k, p); out.players.push(p); } return p; };
      rows.forEach(function(r){ var p=get(r.name); if(!p) return; if(!p.onSheet){ p.onSheet=true; p.no=r.no===''||r.no==null?'':String(r.no); p.role=r.role||''; p.started=r.role==='start'; } });
      var mine=events.filter(function(e){ return e&&UP(e.playerTeam||e.team)===T; });
      var who=function(e){ var n=rowPl?rowPl(e, T, meta):''; return tidy(n||e.player||''); };
      // ── his own tags ──
      mine.forEach(function(e){ if(!e.playerRow) return; var v=giOf(e); if(!v.length) return; var p=get(e.player||e.code); if(!p) return;
        p.giRows++; p.tagged=true; out.hasGI=true; v.forEach(function(x){ x=tidy(x); p.gi[x]=(p.gi[x]||0)+1; }); });
      // ── shots / scores ──
      var shotRows=mine.filter(function(e){ return !e.playerRow&&isShot&&isShot(e); }), named=shotRows.filter(function(e){ return !!who(e); });
      var addScore=function(p, out0){ if(out0==='GOAL'){ p.goals++; p.pts+=3; p.scores++; } else if(out0==='2 POINT'){ p.twos++; p.pts+=2; p.scores++; } else if(out0==='1 POINT'||out0==='POINT'){ p.ones++; p.pts+=1; p.scores++; } };
      if(named.length){ out.shotsFrom='team';
        named.forEach(function(e){ var p=get(who(e)); if(!p) return; p.tagged=true; p.shots++; var dd=/DEAD/i.test(e.code), was=p.scores; if(dd) p.dead++; else p.open++;
          addScore(p, UP((lval&&lval(e,'Shot Outcomes'))||e.outcome)); if(p.openSc==null){ p.openSc=0; p.deadSc=0; } if(p.scores>was){ if(dd) p.deadSc++; else p.openSc++; } });
      } else if(out.hasGI){ var any=false;
        out.players.forEach(function(p){ var g=p.gi, op=g['Shot Open Play']||0, dd=g['Shot Deadball']||0; if(op||dd||g['1 Point']||g['2 Point']||g['Goal']) any=true;
          p.open=op; p.dead=dd; p.shots=op+dd; p.ones=g['1 Point']||0; p.twos=g['2 Point']||0; p.goals=g['Goal']||0; p.scores=p.ones+p.twos+p.goals; p.pts=p.ones+2*p.twos+3*p.goals; });
        if(any) out.shotsFrom='own'; }
      // ── assists ── the team SHOT ASSIST / SCORE ASSIST rows that name him AND his own Shot Assist / Score Assist tags
      // (Barry, 8 Dec 2026). The same assist tagged both ways — a team row inside his own row's clip — counts ONCE.
      var astRows=mine.filter(function(e){ return !e.playerRow&&isAssist&&isAssist(e)&&!!who(e); }), astUsed=[];
      astRows.forEach(function(e){ var p=get(who(e)); if(!p) return; p.tagged=true; if(/SCORE/i.test(e.code)) p.scoreAst++; else p.shotAst++; });
      mine.forEach(function(e){ if(!e.playerRow) return; var p=get(e.player||e.code); if(!p) return; var s0=(+e.start||0)-1, e0=(e.end!=null?+e.end:(+e.start||0))+1;
        giOf(e).forEach(function(v){ v=tidy(v); if(v!=='Shot Assist'&&v!=='Score Assist') return; var sc=v==='Score Assist';
          var dup=astRows.find(function(x){ return astUsed.indexOf(x)<0&&/SCORE/i.test(x.code)===sc&&nk(who(x))===p.key&&tOf(x)>=s0&&tOf(x)<=e0; });
          if(dup){ astUsed.push(dup); return; } if(sc) p.scoreAst++; else p.shotAst++; }); });
      out.assistsFrom=(astRows.length||out.hasGI)?'both':'';   // the assist boxes show when the team has assist rows or player tags
      // ── the outcomes on the team TACKLE rows that name him (the card's extra row; his tackle NUMBERS stay his own tags) ──
      var isTk=F('cohIsTackleTeamRow'), tkVals=F('cohTackleVals'); out.hasTko=false;
      if(isTk&&tkVals) mine.forEach(function(e){ if(!isTk(e)||!who(e)) return; var p=get(who(e)); if(!p) return; p.tagged=true; out.hasTko=true;
        p.tko=p.tko||{rows:0,'CONTACT':0,'CHANGE OF DIRECTION':0,'FOUL CONCEDED':0,'MISSED TACKLE':0}; p.tko.rows++; tkVals(e).forEach(function(v){ if(p.tko[v]!=null) p.tko[v]++; }); });
      // ── cards ──
      var cardRows=mine.filter(function(e){ return !e.playerRow&&/(^|\s)CARDS?\s*$/i.test(String(e.code||''))&&!!who(e); });
      cardRows.forEach(function(e){ var p=get(who(e)); if(!p) return; p.tagged=true; var kd=UP((lval&&(lval(e,'Card Outcomes')||lval(e,'Card Outcome')))||e.outcome);
        p.cards.push(/RED/.test(kd)?'red':/BLACK/.test(kd)?'black':/YELLOW/.test(kd)?'yellow':'card'); });
      if(!cardRows.length) out.players.forEach(function(p){ for(var i=0;i<(p.gi['Card']||0);i++) p.cards.push('card'); });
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
    var c=[], gi=S.hasGI, sh=!!S.shotsFrom, as=!!S.assistsFrom, add=function(g,k,l,f){ c.push({g:g, k:k, l:l, v:f}); }, s=function(k){ return function(p){ return p.s[k]; }; };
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

  // ── PLAYER CARD ──
  function pct(a, b){ return b>0?Math.round(100*a/b)+'%':''; }
  function cardBoxes(S, p){
    var s=p.s, gi=S.hasGI, L=[], R=[], of=function(a, b){ return (a+b)>0?a+' of '+(a+b)+' · '+pct(a, a+b):''; };
    if(S.shotsFrom){ L.push(['Score', (scoreTxt(p)||'0-0')+'  ('+p.pts+' pt'+(p.pts===1?'':'s')+')']);
      L.push(['Shots', p.scores+' from '+p.shots+(p.shots?'  ·  '+pct(p.scores, p.shots):'')]);
      if(p.openSc!=null){ L.push(['Open play', p.openSc+' from '+p.open+(p.open?'  ·  '+pct(p.openSc, p.open):'')]); L.push(['Dead ball', p.deadSc+' from '+p.dead+(p.dead?'  ·  '+pct(p.deadSc, p.dead):'')]); }
      else { L.push(['Open play', p.open+' shot'+(p.open===1?'':'s')]); L.push(['Dead ball', p.dead+' shot'+(p.dead===1?'':'s')]); }
      L.push(['Goals / 2s / 1s', p.goals+' / '+p.twos+' / '+p.ones]); }
    if(gi) R.push({t:'row', items:[['Possessions', s.poss], ['Defensive Involvements', s.defInv]]});
    if(S.assistsFrom) R.push({t:'row', items:[['Shot Assist', p.shotAst], ['Score Assist', p.scoreAst]]});
    if(gi){ R.push({t:'row', items:[['Attack Involvements', s.attInv], ['Attacking Runs', s.attRun], ['Solo & Go', s.solo]]});
      R.push({t:'head', text:'Tackling'});
      R.push({t:'row', items:[['Tackle', s.tck], ['Change of Dir.', s.tckD], ['Tackle Missed', s.tckM]]});
      R.push({t:'row', items:[['Hits', s.hits], ['Block', s.blocks], ['Def. Shadowing', s.defTrk]]});
      R.push({t:'row', items:[['Fouls', s.fouls], ['Free Won', s.freeWon], ['Free Lost', s.freeLost]]}); }
    if(S.hasTko){ var k=p.tko||{rows:0,'CONTACT':0,'CHANGE OF DIRECTION':0,'FOUL CONCEDED':0,'MISSED TACKLE':0};
      R.push({t:'cap', text:'Outcomes on the team TACKLE rows that name him ('+k.rows+' row'+(k.rows===1?'':'s')+'):'});
      R.push({t:'row', items:[['Contact', k['CONTACT']], ['Chg of Dir.', k['CHANGE OF DIRECTION']], ['Foul Conc.', k['FOUL CONCEDED']], ['Missed', k['MISSED TACKLE']]]}); }
    if(gi){ R.push({t:'head', text:'On the ball'});
      R.push({t:'pm', items:[['Kick Pass', s.kpP, s.kpM, of(s.kpP, s.kpM)], ['Hand Pass', s.hpP, s.hpM, of(s.hpP, s.hpM)]]});
      R.push({t:'pm', items:[['Contest', s.conP, s.conM, of(s.conP, s.conM)], ['Kickouts', s.koP, s.koM, of(s.koP, s.koM)]]});
      R.push({t:'pm', items:[['Turnovers', s.toP, s.toM, ''], ['Break-Ball', s.brkW, null, '']]});
      if(s.gkP+s.gkM+s.gkSave+s.gkConc+s.gkFieldP+s.gkFieldM>0){ R.push({t:'head', text:'Goalkeeping'});
        R.push({t:'pm', items:[['Goalkeeper', s.gkP, s.gkM, of(s.gkP, s.gkM)], ['GK Fielding', s.gkFieldP, s.gkFieldM, of(s.gkFieldP, s.gkFieldM)]]}); R.push({t:'row', items:[['Shots Saved', s.gkSave], ['Shots Conceded', s.gkConc]]}); } }
    return {L:L, R:R};
  }
  function drawCard(model, sd, key, o){
    o=o||{}; var S=model[sd], p=S.players.find(function(x){ return x.key===key; });
    if(!p) return Promise.reject(new Error('That player is not in this game.'));
    return Promise.all([fontsReady(), o.noPhotos||!F('cohPhotoSrc')?null:Promise.resolve(F('cohPhotosReady')?root.cohPhotosReady([S.team]):true).catch(function(){}).then(function(){ var src=null; try{ src=root.cohPhotoSrc(S.team, p.name); }catch(_){ } return loadImg(src, true); })]).then(function(r){
      var img=r[1], B=cardBoxes(S, p), W=1600, LINE=64, lh=function(row){ return row.t==='cap'?40:LINE; }, hR=B.R.reduce(function(a,row){ return a+lh(row); }, 0), SM=o.shotMap&&o.shotMap.img?o.shotMap:null;
      var px=470, pw=290, phh=366, py=40, mapY=py+phh+26+36+124, mapW=380, mapH=SM?Math.round(mapW*SM.ratio):0, H=Math.max(760, 110+hR+70, SM?mapY+30+mapH+64:0), col=o.teamCol||'#1f8a4c';
      var cv=document.createElement('canvas'); cv.width=W; cv.height=H; var ctx=cv.getContext('2d');
      var g=ctx.createLinearGradient(0,0,0,H); g.addColorStop(0,'#111a33'); g.addColorStop(1,'#0a1022'); ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
      ctx.fillStyle=col; ctx.fillRect(0,0,W,10);
      var box=function(x, y, v, w){ w=w||54; ctx.fillStyle='#fff'; rr(ctx, x, y-30, w, 40, 5); ctx.fill(); ctx.fillStyle='#0a1022'; ctx.textAlign='center'; ctx.font='800 27px '+FONT; ctx.fillText(String(v), x+w/2, y); ctx.textAlign='left'; };
      // left column: who he is, his scores
      var x0=44, y=74; ctx.textAlign='left';
      ctx.fillStyle='#b6c2d9'; ctx.font='700 24px '+FONT2; ctx.fillText('Name', x0, y);
      ctx.fillStyle='#fff'; var words=p.name.split(' '), l1=words.length>2?words.slice(0, Math.ceil(words.length/2)).join(' '):words[0], l2=words.length>2?words.slice(Math.ceil(words.length/2)).join(' '):words.slice(1).join(' ');
      var sz=Math.min(fit(ctx, l1, 330, 'italic 800', 46, FONT, 24), fit(ctx, l2||l1, 330, 'italic 800', 46, FONT, 24)); ctx.font='italic 800 '+sz+'px '+FONT; ctx.fillText(l1, x0+26, y+50); if(l2) ctx.fillText(l2, x0+26, y+50+sz+2);
      y+=50+(l2?sz+2:0)+44;
      ctx.fillStyle='#b6c2d9'; ctx.font='700 24px '+FONT2; ctx.fillText('No.', x0, y); ctx.fillStyle='#fff'; ctx.font='italic 800 44px '+FONT; ctx.fillText(p.no!==''?'#'+p.no:'—', x0+70, y+6);
      y+=52; var info=[]; if(S.minutesOk&&p.min!=null) info.push(['Minutes', Math.round(p.min)]);
      info.push(['Started', p.started?'Yes':'No']); if(p.on.length) info.push(['Came on', p.on.filter(Boolean).join(', ')||'Yes']); if(p.off.length) info.push(['Went off', p.off.filter(Boolean).join(', ')||'Yes']);
      if(p.cards.length) info.push(['Card', p.cards.map(function(k){ return k==='card'?'Yes':k[0].toUpperCase()+k.slice(1); }).join(', ')]);
      info.forEach(function(a){ ctx.fillStyle='#b6c2d9'; ctx.font='700 22px '+FONT2; ctx.fillText(a[0], x0, y); ctx.fillStyle='#fff'; ctx.font='800 26px '+FONT; ctx.fillText(String(a[1]), x0+140, y); y+=36; });
      y+=14; if(B.L.length){ ctx.fillStyle='#fff'; ctx.font='800 28px '+FONT2; ctx.fillText('Shooting:', x0, y); ctx.fillRect(x0, y+5, ctx.measureText('Shooting:').width, 2.5); y+=46; }
      B.L.forEach(function(a, i){ ctx.fillStyle='#b6c2d9'; ctx.font='700 21px '+FONT2; ctx.fillText(a[0], x0, y); ctx.fillStyle='#fff'; ctx.font='800 '+(i===0?34:27)+'px '+FONT; ctx.fillText(a[1], x0+170, y+(i===0?2:0)); y+=i===0?48:40; });
      // middle: his photo (or initials), the crests underneath
      ctx.save(); rr(ctx, px, py, pw, phh, 10); ctx.fillStyle='#e8ecf3'; ctx.fill(); ctx.clip();
      if(img){ var sc=Math.max(pw/img.width, phh/img.height), iw=img.width*sc, ih=img.height*sc; ctx.drawImage(img, px+(pw-iw)/2, py, iw, ih); }
      else { ctx.fillStyle=col; ctx.fillRect(px, py, pw, phh); ctx.fillStyle=lum(col)>150?'#111':'#fff'; ctx.textAlign='center'; ctx.font='900 130px '+FONT; ctx.fillText(initials(p.name), px+pw/2, py+phh/2+44); }
      ctx.restore(); ctx.textAlign='center';
      var crests=[[o.crestH, model.meta.homeTeam, o.hexH], [o.crestA, model.meta.awayTeam, o.hexA]], cy=py+phh+26;
      crests.forEach(function(c, i){ var cx=px+pw*(i?0.75:0.25); ctx.fillStyle=c[2]||'#334155'; rr(ctx, cx-66, cy, 132, 26, 3); ctx.fill(); ctx.fillStyle=lum(c[2]||'#334155')>150?'#111':'#fff'; ctx.font='800 17px '+FONT; ctx.fillText(UP(c[1]), cx, cy+19);
        if(c[0]){ var hh=110, ww=c[0].width*(hh/c[0].height); ctx.drawImage(c[0], cx-ww/2, cy+36, ww, hh); } });
      if(SM){ ctx.textAlign='left'; ctx.fillStyle='#b6c2d9'; ctx.font='700 20px '+FONT2; var mx=px+(pw-mapW)/2; ctx.fillText('His shots ('+SM.n+')  ·  goal at the top', mx, mapY+16); ctx.drawImage(SM.img, mx, mapY+30, mapW, mapH); }
      // right: the boxes
      var rx=850, rw=W-rx-40, ry=78; ctx.textAlign='left';
      B.R.forEach(function(row){
        if(row.t==='head'){ ctx.fillStyle='#fff'; ctx.font='800 30px '+FONT2; ctx.fillText(row.text+':', rx, ry); var w=ctx.measureText(row.text+':').width; ctx.fillRect(rx, ry+5, w, 2.5); ry+=LINE; return; }
        if(row.t==='cap'){ ctx.fillStyle='#b6c2d9'; ctx.font='600 19px '+FONT2; ctx.fillText(row.text, rx, ry-10); ry+=40; return; }
        var n=row.items.length, cw=rw/n;
        row.items.forEach(function(it, i){ var x=rx+i*cw; ctx.fillStyle='#fff'; var lab=it[0];
          if(row.t==='pm'){ var s2=fit(ctx, lab, cw-230, '600', 27, FONT2, 16); ctx.font='600 '+s2+'px '+FONT2; ctx.fillText(lab, x, ry-(it[3]?8:0));
            if(it[3]){ ctx.fillStyle='#8fd3ff'; ctx.font='700 17px '+FONT2; ctx.fillText(it[3], x, ry+15); ctx.fillStyle='#fff'; }
            if(it[2]==null){ box(x+cw-190, ry, it[1]); }
            else { ctx.font='800 26px '+FONT; ctx.fillText('+', x+cw-212, ry); box(x+cw-190, ry, it[1]); ctx.fillStyle='#fff'; ctx.font='800 26px '+FONT; ctx.fillText('−', x+cw-118, ry); box(x+cw-96, ry, it[2]); } }
          else { var s3=fit(ctx, lab, cw-90, '600', 27, FONT2, 15); ctx.font='600 '+s3+'px '+FONT2; ctx.fillText(lab, x, ry); box(x+Math.min(cw-74, ctx.measureText(lab).width+16), ry, it[1]); } });
        ry+=LINE; });
      if(!B.R.length&&!B.L.length){ ctx.fillStyle='#b6c2d9'; ctx.font='600 26px '+FONT2; ctx.fillText('No player tags for '+S.team+' in this game.', rx, ry); }
      var note=[]; if(S.shotsFrom==='own') note.push('scores from his own tags (the shot rows name nobody)'); if(!S.hasGI) note.push('no player tags for '+S.team+' in this game: only what the team rows give is shown');
      var meta=model.meta||{}; footer(ctx, W, H, [tidy(meta.title)||(tidy(meta.homeTeam)+' v '+tidy(meta.awayTeam)), o.dateTxt||''].concat(note).filter(Boolean).join('  ·  '), false);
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
    rows.forEach(function(p, r){
      if(r%2){ ctx.fillStyle=C.alt; ctx.globalAlpha=light?1:0.55; ctx.fillRect(x0, y, NAMEW, RH); ctx.globalAlpha=1; }
      ctx.strokeStyle=C.line; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(x0, y+RH+0.5); ctx.lineTo(W-40, y+RH+0.5); ctx.stroke();
      ctx.textAlign='left'; ctx.fillStyle=C.t; var nm=(p.no!==''?'#'+p.no+'  ':'')+p.name; var s=fit(ctx, nm, NAMEW-24, '700', 23, FONT, 15); ctx.font='700 '+s+'px '+FONT; ctx.fillText(nm, x0+14, y+31);
      cols.forEach(function(c, k){ var v=+c.v(p)||0; tot[k]+=v; ctx.textAlign='center'; ctx.fillStyle=v?C.t:C.faint; ctx.font=(v?'800 ':'500 ')+'24px '+FONT; ctx.fillText(String(v), gx+k*CW+CW/2, y+32); });
      y+=RH; });
    ctx.fillStyle=C.tot; ctx.fillRect(x0, y, W-80, RH); ctx.textAlign='left'; ctx.fillStyle=C.t; ctx.font='900 23px '+FONT; ctx.fillText('SQUAD TOTAL', x0+14, y+31);
    cols.forEach(function(c, k){ ctx.textAlign='center'; ctx.fillStyle=GC[c.g]; ctx.font='900 25px '+FONT; ctx.fillText(String(tot[k]), gx+k*CW+CW/2, y+32); });
    var note=['Sheet order: starters, then the rest'];
    if(S.hasGI) note.push('Tck(C) Tackle Made · Tck(D) Change of Direction · Tck(M) Tackle Missed, from each player’s own tags');
    if(S.shotsFrom) note.push('scores from '+(S.shotsFrom==='team'?'the team shot rows':'the players’ own tags'));
    if(!S.hasGI) note.push('no player tags for '+S.team+' in this game: the columns that need them are left out');
    footer(ctx, W, H, note.join('  ·  '), light);
    return cv;
  }

  var api={build:build, derive:derive, tableCols:tableCols, tableRows:tableRows, cardBoxes:cardBoxes, scoreTxt:scoreTxt, drawSheet:drawSheet, drawCard:drawCard, drawTable:drawTable, loadImg:loadImg, isCross:isCross, nk:nk};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  root.cohMP=api;
})(typeof window!=='undefined'?window:globalThis);
