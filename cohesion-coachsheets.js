/* COHESION — 📋 THE COACHES' DASHBOARD TEAM SHEETS (coach.html): who played for each team, and what each player did.
 *
 *   cohCoachSheets.build(meta, events, model) -> { us:Side, them:Side }        (model = cohCoach.compute's result)
 *   Side = { team, hasSheet, minutes:{ok, reason}, players:[Player], subs:[{at, on, off}],
 *            unnamed:{goals, twos, ones, total, tackles, cards}, tackles:{named, team} }
 *   Player = { no, name, started, min|null, on:[at], off:[at], goals, twos, ones, total, cards:[{kind, at}], tackles }
 *
 * THE RULES (agreed with Barry, 30 Nov 2026 — nothing is guessed):
 *   · WHO IS LISTED: the starters, then the subs who came on. With a team sheet (the game's meta.rosters, read through
 *     the shared cohSubSheet) the starters are the sheet's; a sub is listed when a sub tag names him coming on, or any
 *     tag of the team names him. With NO team sheet the players are the names on the team's tags, in the order they
 *     first appear, and nobody is marked as a starter. A JERSEY NUMBER comes only from the team sheet. A tagged name is
 *     matched to the sheet by its letters (accents, apostrophes and spaces aside); any other spelling is its own line.
 *   · MINUTES are cohesion-minutes.js's (the rule Analysis uses): they need the team sheet and every sub tag to name
 *     BOTH players. A game that cannot be read shows a dash for every player and says why; the sub times are still listed.
 *   · SCORES are the team's shot tags that name the player (goals, 2-pointers, points). A score with no name is on the
 *     NOT NAMED line, so each column adds up to the scoreboard.
 *   · CARDS are the team's card tags that name the player (yellow / black / red, with the time).
 *   · LINE (GK / B / M / F) and the TACKLE TARGET: a player's line is the one SET for him in this game (meta.coachLines,
 *     tapped on the tab by an admin or analyst); failing that the position the sheet records for a starter, else his
 *     jersey number as a suggestion (1 GK · 2–7 backs · 8–9 midfield · 10–15 forwards); a sub takes the line of the player
 *     he replaced when the sub tag names both. The line's target (🎯 Targets: tackles in a full game) is cut to the
 *     player's minutes (pro rata, rounded up); with no minutes a starter is judged on the full target and a sub is not
 *     judged. The goalkeeper is never judged. Only OUR team is coloured. No target typed = nothing coloured.
 *   · TACKLES are the tags that put a tackle against a NAME: a player row with "Tackle Made", or a team tackle tag that
 *     names its player (not a missed one, not one that gave away a free). Team tackle tags with no name cannot be given
 *     to anyone: the tab says how many of the team's contact tackles carry a name.
 */
(function(root){
  'use strict';
  var UP=function(s){ return String(s==null?'':s).toUpperCase().trim(); };
  var fn=function(n){ return typeof root[n]==='function'?root[n]:null; };
  var HT={'1st Half':'1H','2nd Half':'2H','ET 1st Half':'ET1','ET 2nd Half':'ET2'}, PER={'1st Half':'h1','2nd Half':'h2','ET 1st Half':'e1','ET 2nd Half':'e2'};
  var mm=function(c){ c=Math.max(0,Math.round(c)); return Math.floor(c/60)+':'+String(c%60).padStart(2,'0'); };
  function build(meta, events, model){
    meta=meta||{}; events=events||[];
    // one player, one line: a name is matched to the sheet by its letters only — accents, apostrophes and spacing aside
    // ("Seán Morahan" = "Sean Morahan", "Daniel O'Flaherty" = "Daniel Ó Flaherty"). A different spelling is a different line.
    var nk=function(s){ var t=String(s==null?'':s); try{ t=t.normalize('NFD').replace(/[\u0300-\u036f]/g,''); }catch(_){} return t.toLowerCase().replace(/[^a-z0-9]/g,''); };
    var starts=(model&&model.starts)||{}, tOf=function(e){ return +(e.driveT!=null?e.driveT:e.start)||0; };
    var clock=function(e){ return Math.max(0, tOf(e)-(+starts[e.half]||0)); }, at=function(e){ return (HT[e.half]||'')+' '+mm(clock(e)); };
    var clockOf=function(e){ var p=PER[e&&e.half]; return p?{p:p, secs:clock(e)}:null; };
    var isSub=fn('cohIsSubRow')||function(e){ return /(^|\s)SUB$/i.test(String(e.code||'')); }, io=fn('cohSubInOut'), sheetOf=fn('cohSubSheet'), mins=fn('cohMinutesGame');
    var HOME=UP(meta.homeTeam), AWAY=UP(meta.awayTeam);
    var baseOf=function(e, T){ var c=UP(e.code); return c.indexOf(T+' ')===0?c.slice(T.length+1):c; };
    var gio=function(e){ var A=e.labelsAll&&e.labelsAll['Game Involvement Outcomes'], L=e.labels&&e.labels['Game Involvement Outcomes']; return (Array.isArray(A)?A:[]).concat(L?[L]:[]).map(UP); };
    function side(T, ours){
      var sd=T===HOME?'home':T===AWAY?'away':'', rows=(sd&&sheetOf)?sheetOf(meta, sd):[], mine=events.filter(function(e){ return e&&UP(e.playerTeam||e.team)===T; });
      var out={team:T, hasSheet:rows.length>0, minutes:{ok:false, reason:''}, players:[], subs:[], unnamed:{goals:0, twos:0, ones:0, total:0, tackles:0, cards:0}, tackles:{named:0, team:null}};
      var P=new Map(), order=[];
      var get=function(name, make){ var k=nk(name); if(!k) return null; var p=P.get(k);
        if(!p&&make){ p={key:k, no:'', name:String(name).replace(/\s+/g,' ').trim(), started:false, onSheet:false, used:false, min:null, secs:null, line:'', lineFrom:'', auto:'', tkTarget:null, tkCol:'', on:[], off:[], goals:0, twos:0, ones:0, total:0, cards:[], tackles:0}; P.set(k, p); order.push(p); } return p||null; };
      rows.forEach(function(r){ var p=get(r.name, true); if(!p) return; p.onSheet=true; p.no=r.no||''; if(r.role==='start'){ p.started=true; p.used=true; } });
      var named=function(name){ var p=get(name, !out.hasSheet); if(!p&&name){ p=get(name, true); p.offSheet=true; } if(p) p.used=true; return p; };
      // subs: the times always; the names when the tag has them
      mine.filter(isSub).sort(function(a,b){ return tOf(a)-tOf(b); }).forEach(function(e){ var x=io?io(e, meta):{}, onN=x.in&&x.in.name||'', offN=x.out&&x.out.name||'';
        if(!onN&&!offN&&e.player) onN=e.player;                      // a sub tag with one name and no in / out labels: the player it names, shown as on the tag
        out.subs.push({at:at(e), on:onN, off:offN, one:!(x.in&&x.in.name)&&!(x.out&&x.out.name)&&!!e.player});
        if(x.in&&x.in.name){ var a=named(x.in.name); if(a) a.on.push(at(e)); } if(x.out&&x.out.name){ var b=named(x.out.name); if(b) b.off.push(at(e)); }
        if(!(x.in&&x.in.name)&&!(x.out&&x.out.name)&&e.player){ var c=named(e.player); if(c) c.subTag=at(e); } });
      // scores
      ((model&&model.shotList)||[]).filter(function(s){ return UP(s.team)===T&&s.scored; }).forEach(function(s){ var p=s.player?named(s.player):null, o=p||out.unnamed;
        if(s.pts===3) o.goals++; else if(s.pts===2) o.twos++; else o.ones++; o.total+=s.pts; });
      // cards and tackles
      // a tackle tagged in 👤 Player actions is on TWO rows (his own, and the team TACKLE row it makes): the team row is
      // the one that counts — its outcome decides — so his own row's "Tackle Made" at that moment is left out
      var tkRows=mine.filter(function(e){ return !e.playerRow&&e.player&&/^TACKLES?$/.test(baseOf(e, T)); });
      var dupTk=function(e){ var k=nk(e.player), s0=+e.start||0, e0=e.end!=null?+e.end:s0; return tkRows.some(function(x){ return nk(x.player)===k&&tOf(x)>=s0-0.5&&tOf(x)<=e0+0.5; }); };
      mine.forEach(function(e){ if(isSub(e)) return; var b=baseOf(e, T);
        if(b==='CARD'||b==='CARDS'){ var kind=UP((e.labels&&(e.labels['Card Outcomes']||e.labels['Card Outcome']))||e.outcome), k=/RED/.test(kind)?'red':/BLACK/.test(kind)?'black':/YELLOW/.test(kind)?'yellow':'card';
          var p=e.player?named(e.player):null; if(p) p.cards.push({kind:k, at:at(e)}); else out.unnamed.cards++; return; }
        var made=(e.playerRow&&gio(e).indexOf('TACKLE MADE')>=0&&!dupTk(e))||(b==='TACKLE'&&!!e.player&&!/MISSED|FREE CONCEDED|FOUL CONCEDED/.test(UP([e.outcome, e.labels&&e.labels['Tackle Outcomes']].concat((e.labelsAll&&e.labelsAll['Tackle Outcomes'])||[]).join(' | '))));
        if(made&&e.player){ var q=named(e.player); if(q){ q.tackles++; out.tackles.named++; } }
        else if(e.player&&!e.playerRow) named(e.player);
        else if(e.player&&e.playerRow){ var r=get(e.player, !out.hasSheet); if(r) r.used=true; else { r=get(e.player, true); r.offSheet=true; r.used=true; } } });
      var F=model&&model.full&&(ours?model.full.us:model.full.them); out.tackles.team=F&&F.contactTackles!=null?F.contactTackles:null;
      // minutes (the Analysis rule) — or the reason there are none
      if(!out.hasSheet) out.minutes.reason='no team sheet for this team';
      else if(!mins) out.minutes.reason='the minutes helper is not loaded';
      else { var M=null; try{ M=mins({meta:meta, events:events, team:T, clockOf:clockOf}); }catch(_){ M=null; }
        if(M&&M.ok){ out.minutes.ok=true; out.minutes.length=M.length; M.players.forEach(function(mp){ var p=P.get(nk(mp.name)); if(p&&(mp.started||mp.secs>0)){ p.min=Math.round(mp.secs/60); p.secs=mp.secs; p.used=true; if(mp.pos&&mp.started) p.pos=mp.pos; } }); }
        else out.minutes.reason=(M&&M.reason)||'the game could not be read'; }
      // lines: set for this game → the sheet's position → the jersey number (starters) → the player he replaced (subs)
      var setL=(meta.coachLines&&typeof meta.coachLines==='object'&&meta.coachLines[sd]&&typeof meta.coachLines[sd]==='object')?meta.coachLines[sd]:{};
      var byNo=function(n){ n=+n; return !Number.isInteger(n)?'':n===1?'GK':n>=2&&n<=7?'B':n>=8&&n<=9?'M':n>=10&&n<=15?'F':''; };
      // (auto = the line with nothing set for him: what a tap goes back to)
      var isL=function(L){ return /^(GK|B|M|F)$/.test(L||''); };
      order.forEach(function(p){ p.auto=''; p.autoFrom=''; if(p.started){ if(p.pos){ p.auto=byNo(p.pos); p.autoFrom='pos'; } else if(p.no!==''){ p.auto=byNo(p.no); p.autoFrom='number'; } }
        var L=setL[p.key]; if(isL(L)){ p.line=L; p.lineFrom='set'; } else if(p.auto){ p.line=p.auto; p.lineFrom=p.autoFrom; } });
      out.subs.forEach(function(x){ if(!x.on||!x.off||x.one) return; var a=P.get(nk(x.on)), b=P.get(nk(x.off)); if(!a||!b||a.started||!b.line) return;
        if(!a.auto){ a.auto=b.line; a.autoFrom='sub'; } if(a.lineFrom!=='set'){ a.line=a.auto; a.lineFrom='sub'; } });
      // the tackle target (our team only)
      var TG=(model&&model.targets)||{}, tv={B:TG.tkBacks&&TG.tkBacks.v, M:TG.tkMid&&TG.tkMid.v, F:TG.tkFwd&&TG.tkFwd.v};
      out.tkTargets=ours?{B:tv.B==null?null:+tv.B, M:tv.M==null?null:+tv.M, F:tv.F==null?null:+tv.F}:null;
      if(ours) order.forEach(function(p){ var v=out.tkTargets[p.line]; if(v==null||!isFinite(v)||!p.used) return; var t=null;
        if(out.minutes.ok&&p.secs!=null&&out.minutes.length>0) t=Math.ceil(v*p.secs/out.minutes.length-1e-9);
        else if(!out.minutes.ok&&p.started) t=Math.ceil(v-1e-9);
        if(t==null||t<=0) return; p.tkTarget=t; p.tkCol=p.tackles>=t?'g':'r'; });
      var used=order.filter(function(p){ return p.used; });
      // no team sheet: in the order the names first appear on the team's tags
      if(!out.hasSheet){ var first=new Map(); mine.forEach(function(e){ var names=[e.player]; if(isSub(e)&&io){ var x=io(e, meta); names.push(x.in&&x.in.name, x.out&&x.out.name); }
          names.forEach(function(n){ var k=n?nk(n):''; if(k&&(!first.has(k)||tOf(e)<first.get(k))) first.set(k, tOf(e)); }); });
        used.sort(function(a,b){ return (first.has(a.key)?first.get(a.key):1e12)-(first.has(b.key)?first.get(b.key):1e12); }); }
      out.players=out.hasSheet?used.filter(function(p){ return p.started; }).concat(used.filter(function(p){ return !p.started; })):used;
      return out;
    }
    var OUR=UP(model&&model.our)||HOME, OPP=OUR===HOME?AWAY:HOME;
    return {us:side(OUR, true), them:side(OPP, false)};
  }
  // the lines set for a game: re-reads the game's details and changes only coachLines (gameAdmin updateMeta — admins and analysts)
  async function saveLines(gameId, lines){
    if(typeof root.cohesionRead!=='function'||typeof root.cohesionAuthFetch!=='function') throw new Error('Not signed in.');
    var b=await root.cohesionRead({action:'gameBundle', id:gameId}), meta=b&&b.meta;
    if(typeof meta==='string'){ try{ meta=JSON.parse(meta); }catch(_){ meta=null; } }
    if(!meta||typeof meta!=='object') throw new Error('The game could not be re-read — nothing was changed.');
    meta=Object.assign({}, meta); var c=cleanLines(lines); if(c) meta.coachLines=c; else delete meta.coachLines;
    await root.cohesionAuthFetch('gameAdmin', {action:'updateMeta', gameId:gameId, meta:meta}); return c;
  }
  function cleanLines(l){ if(!l||typeof l!=='object') return null; var o={}, n=0; ['home','away'].forEach(function(sd){ var m=l[sd]; if(!m||typeof m!=='object') return; var x={}, k=0;
      Object.keys(m).forEach(function(key){ if(/^(GK|B|M|F)$/.test(m[key])&&/^[a-z0-9]{1,80}$/.test(key)){ x[key]=m[key]; k++; } }); if(k){ o[sd]=x; n+=k; } }); return n?o:null; }
  var api={build:build, saveLines:saveLines, cleanLines:cleanLines};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  root.cohCoachSheets=api;
})(typeof window!=='undefined'?window:globalThis);
