/* COHESION — the coaches' dashboard: the numbers (Barry, Nov 2026).
 * One pure function turns a game's events into the splits table and its side panels. It is used by the page that shows a
 * stored game (coach.html) and, live, by the Mac's live session — the same code, so the live screen and the stored game agree.
 *
 *   cohCoach.compute(events, meta, opts) -> model
 *     events: the game's events as stored (code, team, half, driveT/start/end, outcome, labels)
 *     meta:   the game's meta (homeTeam, awayTeam, half1Start, half2Start, et1Start, et2Start)
 *     opts:   { our:'Mayo'            our team (default: the home team) — always the left / green side
 *               halfLen:35|30         minutes in a half: 35 = splits 0–12, 12–24, 24–35; 30 = 0–10, 10–20, 20–30;
 *                                     whatever is played after that in a half is its "Added time" row
 *               targets:{…}           this game's targets (see COH_COACH_TARGETS); each may be changed per game
 *               starts:{'1st Half':s} where each half starts on the events' own clock, when the meta does not say }
 *
 * THE CLOCK: splits follow COHESION's own continuous clock from the moment each half is started (Barry's choice) — it
 * does not stop when the referee's does, so late in a half the splits run ahead of the referee's watch.
 * NOTHING IS GUESSED: a figure whose tags are not in the game at all is null (shown as a dash), never 0.
 */
(function(root){
  'use strict';
  const UP=s=>String(s==null?'':s).trim().toUpperCase();
  const tc=s=>String(s||'').toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase());
  const HALVES=['1st Half','2nd Half','ET 1st Half','ET 2nd Half'];
  const TARGETS={   // kind: 'max' fewer is better (strictly under = green, equal = orange) · 'min' at least (reached = green)
                    //       'pct' a percentage, higher is better (±5 points of the target = orange) · 'pctLow' lower is better
                    // per: 'split' (× 3 for a half, × 6 for the game) · 'game' (÷ 2 for a half; splits not coloured) · 'any'
    defBreach:{kind:'max', v:5, per:'split', label:'< 5 / split'},
    defFouls:{kind:'max', v:2, per:'split', label:'< 2 / split'},
    contactTackles:{kind:'min', v:88, per:'game', label:'88'},
    shots:{kind:'min', v:5, per:'split', label:'5 / split'},
    koShort:{kind:'pct', v:100, per:'any'}, koMedium:{kind:'pct', v:82, per:'any'}, koLong:{kind:'pct', v:62, per:'any'}, koTotal:{kind:'pct', v:80, per:'any'},
    oppKoShort:{kind:'pct', v:30, per:'any'}, oppKoMedium:{kind:'pct', v:40, per:'any'}, oppKoLong:{kind:'pct', v:50, per:'any'}, oppKoTotal:{kind:'pct', v:40, per:'any'},
    // 📌 events of note (kind 'note': not a target — how many it takes before the note is written)
    nScores:{kind:'note', v:3}, nFrees:{kind:'note', v:3}, nKoLost:{kind:'note', v:3}, nTurnovers:{kind:'note', v:4}, nTurnoverMins:{kind:'note', v:5},
    nScorelessMins:{kind:'note', v:8}, nMisses:{kind:'note', v:3}, nAttNoShot:{kind:'note', v:3}, nAttNoScore:{kind:'note', v:3},
    // 📋 team sheets: the tackles a player of that line should make in a FULL game (kind 'line'; no built-in number —
    // nothing is coloured until one is typed; a player's own target is pro rata by his minutes: cohesion-coachsheets.js)
    tkBacks:{kind:'line', v:null}, tkMid:{kind:'line', v:null}, tkFwd:{kind:'line', v:null},
  };
  function splitsFor(halfLen){ const m=halfLen===30?[10,20,30]:[12,24,35]; return {mins:m, secs:m.map(x=>x*60)}; }
  // green / orange / red (or '' when there is nothing to judge)
  function colour(t, v, n){
    if(!t||v==null||!isFinite(v)) return '';
    if(t.kind==='pct'||t.kind==='pctLow'){ const d=t.kind==='pct'?v-t.v:t.v-v;
      if(t.kind==='pct'&&t.v>=100&&v>=100) return 'g';            // a 100% target is met at 100%: nothing can beat it by 5
      return d>5?'g':d>=-5?'o':'r'; }
    const mult=t.per==='split'?n:t.per==='game'?(n>=6?1:n>=3?0.5:null):1; if(mult==null) return '';
    const tv=t.v*mult;
    if(t.kind==='max') return v<tv?'g':v===tv?'o':'r';
    if(t.kind==='min') return v>=tv?'g':'r';
    return '';
  }
  function compute(events, meta, opts){
    opts=opts||{}; meta=meta||{};
    const HOME=UP(meta.homeTeam), AWAY=UP(meta.awayTeam);
    const OUR=opts.our&&UP(opts.our)===AWAY?AWAY:HOME, OPP=OUR===HOME?AWAY:HOME;
    const halfLen=opts.halfLen===30?30:35, SP=splitsFor(halfLen);
    const targets=Object.assign({}, TARGETS); Object.keys(opts.targets||{}).forEach(k=>{ if(TARGETS[k]&&opts.targets[k]) targets[k]=Object.assign({}, TARGETS[k], opts.targets[k]); });
    const tm=e=>UP(e.team), tOf=e=>+(e.driveT!=null?e.driveT:e.start)||0;
    const base=e=>{ const c=UP(e.code), t=tm(e); return t&&c.indexOf(t+' ')===0?c.slice(t.length+1):c; };   // "MAYO KO" → "KO"
    // a label by name, however this game's template spells it ("Turnover Location" / "Turnover Locations", any capitals)
    const norm=k=>String(k).toLowerCase().replace(/[^a-z0-9]/g,'').replace(/s$/,'');
    const lab=(e,k)=>{ const L=e.labels||{}; if(L[k]!=null) return UP(L[k]); const n=norm(k); for(const x in L){ if(norm(x)===n) return UP(L[x]); } return ''; };
    // where each half starts on the events' clock
    const metaStart={'1st Half':meta.half1Start,'2nd Half':meta.half2Start,'ET 1st Half':meta.et1Start,'ET 2nd Half':meta.et2Start};
    const starts={}, startFrom={};
    const isTI=e=>/THROW.?IN$/.test(UP(e.code));
    HALVES.forEach(h=>{ const inH=(events||[]).filter(e=>e&&e.half===h); if(!inH.length) return;
      const first=Math.min.apply(null, inH.map(tOf)), o=(opts.starts||{})[h], m=metaStart[h];
      if(o!=null&&isFinite(o)){ starts[h]=+o; startFrom[h]='given'; }
      // the game's own start time, when it fits its events. A start of 0 is "never set" (a game made in the desktop app has 0 for
      // every half), unless the events really do begin in the video's first minute
      else if(m!=null&&isFinite(m)&&m<=first+1&&first-m<600&&(+m>0||first<60)){ starts[h]=+m; startFrom[h]='meta'; }
      else { starts[h]=first; startFrom[h]='first event'; } });
    // A tag's half is what the Code Room's period button said when it was tagged, and until 21 Dec 2026 that button went back to
    // "1st Half" each time a game was opened — so a 2nd-half tag added in a later sitting could be stored as 1st Half, and landed in
    // the 1st half's added time (Mayo v Dublin, 20 Dec 2026: 20 tackles). Where a tag's time is at or after the start of a LATER
    // period, it is counted in that period. The stored event is not
    // changed here; halfMoved says how many were read this way.
    // A later period "has started" at its first tag that two more of its tags follow within two minutes — so one stray row (a hop
    // ball in 1st-half added time that the throw-in rule took for the restart) does not pull the added time after it into the 2nd half.
    const pStart={}; HALVES.forEach(h=>{ if(starts[h]==null) return; const ts=(events||[]).filter(e=>e&&e.half===h).map(tOf).sort((a,b)=>a-b);
      for(let i=0;i+2<ts.length;i++){ if(ts[i+2]-ts[i]<=120){ pStart[h]=ts[i]; break; } } });
    let halfMoved=0;
    const halfByTime=e=>{ const i=HALVES.indexOf(e.half), t=tOf(e); let to=e.half;
      for(let j=i+1;j<HALVES.length;j++){ const h=HALVES[j]; if(pStart[h]!=null&&t>=pStart[h]) to=h; }
      return to; };
    const E=(events||[]).filter(e=>e&&e.code&&HALVES.indexOf(e.half)>=0&&(tm(e)===HOME||tm(e)===AWAY)).map(e=>{ const h=halfByTime(e); if(h===e.half) return e; halfMoved++; return Object.assign({}, e, {half:h, halfStored:e.half}); });
    const played=HALVES.filter(h=>starts[h]!=null);
    const clock=e=>Math.max(0, tOf(e)-starts[e.half]);
    // the rows: splits and added time for the two halves, one row per extra-time period
    const rows=[]; let nSplit=0;
    ['1st Half','2nd Half'].forEach((h,hi)=>{ if(played.indexOf(h)<0) return;
      SP.secs.forEach((to,i)=>{ const from=i?SP.secs[i-1]:0; nSplit++; rows.push({key:'s'+nSplit, kind:'split', half:h, from:from, to:to, n:1, label:'Split '+nSplit, range:(i?SP.mins[i-1]:0)+'–'+SP.mins[i]}); });
      rows.push({key:'a'+(hi+1), kind:'added', half:h, from:SP.secs[2], to:Infinity, n:1, label:'Added time', range:SP.mins[2]+'+'});
      rows.push({key:'h'+(hi+1), kind:'half', half:h, from:0, to:Infinity, n:3, label:hi?'2nd Half':'1st Half', range:''}); });
    ['ET 1st Half','ET 2nd Half'].forEach((h,i)=>{ if(played.indexOf(h)>=0) rows.push({key:'e'+(i+1), kind:'et', half:h, from:0, to:Infinity, n:1, label:'Extra time '+(i+1), range:''}); });
    rows.push({key:'ft', kind:'full', half:null, from:0, to:Infinity, n:6, label:'Full time', range:''});
    const inRow=(r,e)=>(r.half==null||e.half===r.half)&&(r.half==null||(clock(e)>=r.from&&clock(e)<r.to));
    // which kinds of tag this game has at all (a figure with none of its tags anywhere is a dash, not a 0)
    const has={}; const mark=k=>{ has[k]=true; };
    E.forEach(e=>{ const b=base(e); if(b==='ATTACKS') mark('attacks'); if(b==='TACKLE') mark('tackles'); if(b==='HIT') mark('hits'); if(b==='TEAM POSSESSION') mark('possession');
      if(b==='KO') mark('kickouts'); if(b==='TOS') mark('turnovers'); if(b==='FOUL') mark('fouls'); if(/^SHOT (OPEN PLAY|DEADBALL)$/.test(b)) mark('shots'); if(b==='SCORE SOURCE') mark('sources'); if(b==='CARD') mark('cards'); });
    const SCORE={'1 POINT':1,'2 POINT':2,'GOAL':3};
    const isShot=e=>/^SHOT (OPEN PLAY|DEADBALL)$/.test(base(e));
    const koWon=e=>/WON/.test(UP(e.outcome||lab(e,'Kickout Outcomes')));
    const koLen=e=>{ const l=UP(e.subtype||lab(e,'Kickout Locations')); return /SHORT/.test(l)?'short':/MED|MID/.test(l)?'medium':/LONG/.test(l)?'long':'other'; };
    const third=s=>/DEF/.test(s)?'def':/MID/.test(s)?'mid':/ATT/.test(s)?'att':'';
    const scoringShots={}; [HOME,AWAY].forEach(T=>{ scoringShots[T]=E.filter(e=>tm(e)===T&&isShot(e)).map(e=>({start:e.start, end:e.end, p:SCORE[UP(e.outcome||lab(e,'Shot Outcomes'))]||0})).filter(x=>x.p); });
    function side(T, list){   // one team's figures over a list of events
      const mine=list.filter(e=>tm(e)===T), shots=mine.filter(isShot);
      const out={goals:0, ones:0, twos:0, wides:0, shorts:0, other:0, otherBy:{}, twoAtt:0, goalAtt:0, blockedShots:0};
      shots.forEach(e=>{ const o=UP(e.outcome||lab(e,'Shot Outcomes')), att=lab(e,'Shot Attempts');
        if(o==='GOAL') out.goals++; else if(o==='1 POINT') out.ones++; else if(o==='2 POINT') out.twos++; else if(o==='WIDE') out.wides++; else if(o==='SHORT') out.shorts++;
        else { out.other++; const k=o||'NOT GIVEN'; out.otherBy[k]=(out.otherBy[k]||0)+1; }
        if(/^2 POINT/.test(att)) out.twoAtt++; if(/^GOAL/.test(att)) out.goalAtt++; if(o==='BLOCKED') out.blockedShots++; });
      out.goalChanceRows=mine.filter(e=>/^GOAL (CHANCE|ATTEMPT)$/.test(base(e))).length;
      out.shots=has.shots?shots.length:null;
      out.scores=out.goals+out.ones+out.twos; out.points=out.ones+2*out.twos; out.total=3*out.goals+out.points;
      out.twoMissed=out.twoAtt-out.twos;
      const cnt=b=>mine.filter(e=>base(e)===b).length;
      out.attacks=has.attacks?cnt('ATTACKS'):null;
      // CONTACT TACKLES = the tackles whose Tackle Outcome is CONTACT or CHANGE OF DIRECTION (Barry, 12 Dec 2026, after a row-by-row check of
      // Mayo v Louth: 61 v 65). Only the row's TACKLE OUTCOMES are read — a player tag on the same row ("Free Conceded", "Turnover For") is not
      // the tackle's outcome. A tackle with no outcome tagged is not counted; one that also holds a negative outcome (missed / free conceded,
      // his rule of 6 Dec) is not counted either. A row with no Tackle Outcomes label falls back to its plain outcome (Tracker rows).
      out.contactTackles=has.tackles?mine.filter(e=>{ if(base(e)!=='TACKLE') return false; let o=[].concat((e.labelsAll&&e.labelsAll['Tackle Outcomes'])||[], lab(e,'Tackle Outcomes')||[]).filter(Boolean); if(!o.length) o=[e.outcome||''];
        const v=UP(o.join(' | ')); return /CONTACT|CHANGE OF DIRECTION/.test(v)&&!/MISSED|FREE CONCEDED|FOUL CONCEDED/.test(v); }).length:null;
      out.hits=has.hits?cnt('HIT'):null;
      const kos=mine.filter(e=>base(e)==='KO'); out.ko={short:[0,0], medium:[0,0], long:[0,0], other:[0,0], total:[0,0]};
      kos.forEach(e=>{ const l=koLen(e), w=koWon(e)?1:0; out.ko[l][0]+=w; out.ko[l][1]++; out.ko.total[0]+=w; out.ko.total[1]++; });
      if(!has.kickouts) out.ko=null;
      const fouls=mine.filter(e=>base(e)==='FOUL');
      out.fouls=has.fouls?fouls.length:null;
      out.defFouls=has.fouls?fouls.filter(e=>third(lab(e,'Foul Areas'))==='def').length:null;
      out.foulsNoArea=fouls.filter(e=>!third(lab(e,'Foul Areas'))).length;
      const tos=mine.filter(e=>base(e)==='TOS');
      out.turnovers=has.turnovers?tos.length:null; out.toBy={def:0, mid:0, att:0, none:0}; tos.forEach(e=>{ out.toBy[third(lab(e,'Turnover Location'))||'none']++; });
      out.cards=mine.filter(e=>base(e)==='CARD').map(e=>({player:e.player||'', card:lab(e,'Card Outcomes'), half:e.half, clock:clock(e)}));
      // where the scores came from: each SCORE SOURCE row and what its score was worth — from the row's own label when
      // the template has one, otherwise from the scoring shot that ends that passage of play (the row runs up to its score)
      out.sources={}; out.sourceUnmatched=0;
      mine.filter(e=>base(e)==='SCORE SOURCE').forEach(e=>{ const s=lab(e,'Score Source Outcomes')||'NOT GIVEN'; let p=SCORE[lab(e,'Score Source Score Outcomes')]||0;
        if(!p){ const end=+e.end||+e.start||0, st=+e.start||0; let best=null;
          scoringShots[T].forEach(x=>{ const t=+x.start||0; if(t>=st-2&&t<=end+5){ const d=Math.abs((+x.end||t)-end); if(!best||d<best.d) best={d:d, p:x.p}; } });
          if(best) p=best.p; else out.sourceUnmatched++; }
        const o=out.sources[s]||(out.sources[s]={scores:0, points:0}); o.scores++; o.points+=p; });
      return out;
    }
    // possession: how many, and how long — a possession is counted in the split it starts in; its time is shared out by the clock
    function poss(T, r){ if(!has.possession) return {n:null, secs:null};
      let n=0, secs=0; E.forEach(e=>{ if(tm(e)!==T||base(e)!=='TEAM POSSESSION') return; if(r.half!=null&&e.half!==r.half) return;
        const s0=clock(e), s1=s0+Math.max(0,(+e.end||0)-(+e.start||0));
        if(r.half==null){ n++; secs+=s1-s0; return; }
        if(s0>=r.from&&s0<r.to) n++; secs+=Math.max(0, Math.min(s1,r.to)-Math.max(s0,r.from)); });
      return {n:n, secs:secs}; }
    const pct=a=>a&&a[1]?Math.round(100*a[0]/a[1]):null, per10=(a,b)=>a!=null&&b?Math.round(1000*a/b)/100:null;
    rows.forEach(r=>{ const list=E.filter(e=>inRow(r,e)), us=side(OUR,list), them=side(OPP,list), pu=poss(OUR,r), pt=poss(OPP,r);
      us.possN=pu.n; us.possSecs=pu.secs; them.possN=pt.n; them.possSecs=pt.secs;
      us.blockDowns=has.shots?them.blockedShots:null; them.blockDowns=has.shots?us.blockedShots:null;      // a block is credited to the side that made it
      us.atkProd=per10(us.scores, us.attacks); us.possProd=per10(us.scores, us.possN); them.atkProd=per10(them.scores, them.attacks); them.possProd=per10(them.scores, them.possN);
      r.us=us; r.them=them; r.net=us.total-them.total;
      r.defBreach=them.attacks; r.any=list.length>0;
      const C=r.col={}; const n=r.n, judge=r.kind!=='et';
      C.usScore=!r.any?'':us.total>them.total?'g':us.total===them.total?'o':'r'; C.themScore=!r.any?'':them.total>us.total?'g':them.total===us.total?'o':'r';
      C.net=!r.any?'':r.net>0?'g':r.net===0?'o':'r';
      if(judge){ C.defBreach=colour(targets.defBreach, r.defBreach, n); C.defFouls=colour(targets.defFouls, us.defFouls, n);
        C.contactTackles=colour(targets.contactTackles, us.contactTackles, n); C.shots=colour(targets.shots, us.shots, n); }
      if(us.ko){ ['short','medium','long','total'].forEach(k=>{ C['ko_'+k]=colour(targets['ko'+k[0].toUpperCase()+k.slice(1)], pct(us.ko[k])); }); }
      if(them.ko){ const ret=pct(them.ko.total); C.oppKoPct=ret==null?'':colour({kind:'pctLow', v:100-targets.oppKoTotal.v}, ret); }   // their retention, judged from our side
    });
    const ft=rows[rows.length-1];
    // the summary line under the kickouts: OUR win rate on every box (ours, then theirs)
    const koSum={ours:null, theirs:null};
    if(ft.us.ko){ koSum.ours={}; ['short','medium','long','total'].forEach(k=>{ const v=pct(ft.us.ko[k]); koSum.ours[k]={v:v, col:colour(targets['ko'+k[0].toUpperCase()+k.slice(1)], v)}; }); }
    if(ft.them.ko){ koSum.theirs={}; ['short','medium','long','total'].forEach(k=>{ const a=ft.them.ko[k], v=a[1]?Math.round(100*(a[1]-a[0])/a[1]):null; koSum.theirs[k]={v:v, col:colour(targets['oppKo'+k[0].toUpperCase()+k.slice(1)], v)}; }); }
    let koShare=null; if(ft.us.ko&&ft.them.ko){ const all=ft.us.ko.total[1]+ft.them.ko.total[1], ours=ft.us.ko.total[0]+(ft.them.ko.total[1]-ft.them.ko.total[0]);
      koShare=all?{ours:Math.round(100*ours/all), theirs:100-Math.round(100*ours/all), oursN:ours, all:all}:null; }
    // ── 📌 EVENTS OF NOTE: things a coach would want pointed out, per team, newest first ─────────────────────────────
    // A run is counted inside one half (it does not carry over the break) and is ONE note that grows while it goes on
    // (3 scores in a row → 4 → 5). `on` = still going at the last tag of the game so far. `good` = good for OUR team.
    const HT={'1st Half':'1H','2nd Half':'2H','ET 1st Half':'ET1','ET 2nd Half':'ET2'};
    const N=k=>Math.max(1, +targets[k].v||TARGETS[k].v);
    const ord=e=>HALVES.indexOf(e.half)*1e7+clock(e);
    const S=E.slice().sort((a,b)=>ord(a)-ord(b));
    const lastHalf=played.length?played[played.length-1]:null, lastClock=S.length?Math.max.apply(null, S.filter(e=>e.half===lastHalf).map(clock)):0;
    const mm=c=>{ c=Math.max(0,Math.round(c)); return Math.floor(c/60)+':'+String(c%60).padStart(2,'0'); };
    const notes=[];
    const note=(T, type, half, c, text, goodForT, on, n)=>notes.push({team:T, ours:T===OUR, type:type, half:half, clock:c, at:(HT[half]||'')+' '+mm(c), text:text, good:(T===OUR)===!!goodForT, on:!!on, n:n||0,
      key:[T,type,half,Math.round(c)].join('|'), ord:HALVES.indexOf(half)*1e7+c});
    const outc=e=>UP(e.outcome||lab(e,'Shot Outcomes')), pts=e=>SCORE[outc(e)]||0;
    played.forEach(h=>{ const H=S.filter(e=>e.half===h), isLast=h===lastHalf;
      // 1. scores in a row (both teams' scores in order: a run ends when the other team scores)
      { const sc=H.filter(e=>isShot(e)&&pts(e)); let i=0; while(i<sc.length){ let j=i; while(j+1<sc.length&&tm(sc[j+1])===tm(sc[i])) j++;
          const n=j-i+1, T=tm(sc[i]); if(n>=N('nScores')){ let g=0,p=0; for(let k=i;k<=j;k++){ if(pts(sc[k])===3) g++; else p+=pts(sc[k]); }
            note(T,'scores',h,clock(sc[j]), n+' scores in a row ('+g+'-'+String(p).padStart(2,'0')+', from '+mm(clock(sc[i]))+')', true, isLast&&j===sc.length-1, n); }
          i=j+1; } }
      [HOME,AWAY].forEach(T=>{ const O=T===HOME?AWAY:HOME, mine=H.filter(e=>tm(e)===T);
        // 2. own kickouts lost in a row
        if(has.kickouts){ const k=mine.filter(e=>base(e)==='KO'); let i=0; while(i<k.length){ if(koWon(k[i])){ i++; continue; } let j=i; while(j+1<k.length&&!koWon(k[j+1])) j++;
            const n=j-i+1; if(n>=N('nKoLost')) note(T,'kickouts',h,clock(k[j]), n+' own kickouts lost in a row (from '+mm(clock(k[i]))+')', false, isLast&&j===k.length-1, n); i=j+1; } }
        // 3. shots missed in a row
        if(has.shots){ const k=mine.filter(isShot); let i=0; while(i<k.length){ if(pts(k[i])){ i++; continue; } let j=i; while(j+1<k.length&&!pts(k[j+1])) j++;
            const n=j-i+1; if(n>=N('nMisses')) note(T,'misses',h,clock(k[j]), n+' shots missed in a row (from '+mm(clock(k[i]))+')', false, isLast&&j===k.length-1, n); i=j+1; } }
        // 4. turnovers lost: so many inside so many minutes (one note while each new one still has that many in the window)
        if(has.turnovers){ const k=mine.filter(e=>base(e)==='TOS').map(clock), W=N('nTurnoverMins')*60, need=N('nTurnovers'); let cur=null;
          k.forEach((c,i)=>{ const inW=k.filter((x,xi)=>xi<=i&&x>c-W).length; if(inW>=need){ if(!cur) cur={n:0, c:c, from:c}; cur.c=c; if(inW>=cur.n){ cur.n=inW; cur.from=k[i-inW+1]; } }
            else if(cur){ note(T,'turnovers',h,cur.c, cur.n+' turnovers lost in '+N('nTurnoverMins')+' min (from '+mm(cur.from)+')', false, false, cur.n); cur=null; } });
          if(cur) note(T,'turnovers',h,cur.c, cur.n+' turnovers lost in '+N('nTurnoverMins')+' min (from '+mm(cur.from)+')', false, isLast&&lastClock-cur.c<W, cur.n); }
        // 5. frees conceded inside ONE opposition attack
        if(has.fouls&&has.attacks){ const fo=mine.filter(e=>base(e)==='FOUL');
          H.filter(e=>tm(e)===O&&base(e)==='ATTACKS').forEach(a=>{ const a0=clock(a), a1=a0+Math.max(0,(+a.end||0)-(+a.start||0)), inA=fo.filter(f=>clock(f)>=a0-2&&clock(f)<=a1+2);
            if(inA.length>=N('nFrees')) note(T,'frees',h,clock(inA[inA.length-1]), inA.length+' frees conceded in one '+tc(O)+' attack (from '+mm(a0)+')', false, false, inA.length); }); }
        // 6. attacks in a row with no shot / with no score (the second is written only when a shot was taken in the run)
        if(has.attacks&&has.shots){ const dur=e=>Math.max(0,(+e.end||0)-(+e.start||0)), sh=mine.filter(isShot).map(x=>({c:clock(x), end:clock(x)+dur(x), p:pts(x), used:false}));
          // an attack and a shot belong together when their times overlap (a shot's row starts a few seconds before the kick)
          const at=mine.filter(e=>base(e)==='ATTACKS').map(a=>{ const a0=clock(a), a1=a0+dur(a), inA=sh.filter(x=>x.c<=a1+2&&x.end>=a0-2); inA.forEach(x=>{ x.used=true; });
            return {c:a0, end:a1, shot:inA.length>0, score:inA.some(x=>x.p), atk:true}; });
          // a shot outside every attack (a long free, say) is not an attack, but it ends a run: any such shot ends "no shot", a score ends "no score"
          const seq=at.concat(sh.filter(x=>!x.used).map(x=>({c:x.c, end:x.end, shot:true, score:!!x.p, atk:false}))).sort((x,y)=>x.c-y.c);
          const run=(bad, need, type, txt, skip)=>{ let i=0; while(i<seq.length){ if(!seq[i].atk||!bad(seq[i])){ i++; continue; } let j=i, last=i, n=1;
              while(j+1<seq.length&&(seq[j+1].atk?bad(seq[j+1]):(type==='noscore'&&!seq[j+1].score))){ j++; if(seq[j].atk){ n++; last=j; } }
              const part=seq.slice(i,last+1).filter(x=>x.atk);
              if(n>=need&&!(skip&&skip(part))) note(T,type,h,seq[last].end, n+' attacks in a row with no '+txt+' (from '+mm(seq[i].c)+')', false, isLast&&j===seq.length-1, n); i=j+1; } };
          run(a=>!a.shot, N('nAttNoShot'), 'noshot', 'shot');
          run(a=>!a.score, N('nAttNoScore'), 'noscore', 'score', r=>r.every(a=>!a.shot)); }
        // 7. cards
        mine.filter(e=>base(e)==='CARD').forEach(e=>{ const c=lab(e,'Card Outcomes')||'CARD'; note(T,'card',h,clock(e), tc(c)+(/CARD/.test(c)?'':' card')+(e.player?' — '+e.player:''), false, false, 1); });
        // 8. no score for so long: only the drought going on now (it is cleared when they next score)
        if(isLast&&has.shots){ const sc=mine.filter(e=>isShot(e)&&pts(e)).map(clock), since=sc.length?sc[sc.length-1]:0, gap=lastClock-since;
          if(gap>=N('nScorelessMins')*60) note(T,'scoreless',h,lastClock, 'No score for '+Math.floor(gap/60)+' min (since '+(sc.length?mm(since):'the start of the half')+')', false, true, Math.floor(gap/60)); }
      }); });
    notes.sort((a,b)=>b.ord-a.ord);
    // ── 🎯 THE SHOOTING MAP: every shot once, with where it was struck from when the tag has a location ───────────────
    // A stored spot is X = % across, Y = % down the shot map's box (goal at the top), as the Match Dashboard plots it
    // (cohesion-graphics.js dashCoordOf / the shot map geometry): 0.878 m per X unit either side of the middle; down, the
    // goal line, 13, 20 and 45 m lines sit at fixed heights. opts.conv 'sportscode_rot' = an older timeline turned 90°.
    const SL=[[0,1.2],[13,15.5],[20,22.9],[45,52]];
    const depthOf=Y=>{ const v=Y*0.75; let i=0; while(i<SL.length-2&&v>SL[i+1][1]) i++; return SL[i][0]+(v-SL[i][1])*(SL[i+1][0]-SL[i][0])/(SL[i+1][1]-SL[i][1]); };
    const xyOf=e=>{ let x=null, y=null; if(e.x!=null&&e.y!=null){ x=+e.x; y=+e.y; }
      else { const L=e.labels||{}, ks=Object.keys(L); for(const k of ks){ const mk=/^x([-_ ].*)$/i.exec(k); if(!mk) continue; const yk=ks.find(k2=>/^y/i.test(k2)&&k2.slice(1).toLowerCase()===mk[1].toLowerCase()); if(!yk) continue;
          const a=parseFloat(L[k]), b=parseFloat(L[yk]); if(isFinite(a)&&isFinite(b)){ x=a; y=b; if(opts.conv==='sportscode_rot'){ x=100-b; y=100-a; } break; } } }
      if(x==null||!isFinite(x)||!isFinite(y)) return null; return {x:Math.max(0,Math.min(100,x)), y:Math.max(0,Math.min(100,y))}; };
    // THE 40 m ARC TO THE END LINE (2027 trial — cohesion-fullpitch.js cohFullPitch.arcExt, by the game's date; no date = today):
    // a shot 40 m or more from the goal is in the two-point area even inside the 20 m line (the strips by each touchline).
    const FPx=(typeof window!=='undefined'&&window.cohFullPitch)||(typeof cohFullPitch!=='undefined'?cohFullPitch:null);
    const ARC_EXT=opts.arcExt!=null?!!opts.arcExt:!!(FPx&&FPx.arcExt&&FPx.arcExt(meta&&meta.date));
    const shotList=S.filter(isShot).map(e=>{ const o=outc(e)||'NOT GIVEN', p=pts(e), xy=xyOf(e), db=/DEADBALL/.test(base(e)); let depth=null, dist=null, area=null;
      if(xy){ depth=Math.max(0,depthOf(xy.y)); const lat=(xy.x-50)*0.878; dist=Math.sqrt(lat*lat+depth*depth); area=(ARC_EXT&&dist>=40)?'arc':depth<20?'in20':dist<40?'mid':'arc'; }
      return {id:e.id, team:tm(e), ours:tm(e)===OUR, half:e.half, clock:clock(e), at:(HT[e.half]||'')+' '+mm(clock(e)), outcome:o, pts:p, scored:p>0, deadball:db, dbType:lab(e,'Deadball Shot Type'),
        attempt:lab(e,'Shot Attempts'), player:e.player||'', x:xy?xy.x:null, y:xy?xy.y:null, dist:dist==null?null:Math.round(dist), area:area}; });
    // ── 🥅 THE KICKOUTS MAP: every kickout once — who took it, kept or lost, how (clean / break / free / sideline), its
    // length as tagged, and where it landed when the tag has a location. A stored landing is X = % across (left of the
    // picture = 0, kicking goal at the top), Y = % of 137 m from the kicking goal (cohesion-graphics.js, the kickout chart
    // geometry); the side of the pitch is the picture's third, as Analysis counts its zones (x < 33.3 left, < 66.7 centre).
    // WHAT CAME FROM IT follows Analysis (its kickout chains): each SHOT SOURCE / SCORE SOURCE row tagged OWN KICKOUT or
    // OPP KICKOUT belongs to the last kickout before it (a row may start up to 5 s before its kickout; failing that, the kickout
    // that starts within the row's first 15 s) — when that kickout
    // agrees with the tag (own = the kicker kept it and is shooting; opp = the kicker lost it). One that does not is counted
    // in koSrc.unmatched, never guessed.
    const koTypeOf=o=>{ const K=UP(o); return /BREAK/.test(K)?'break':/FREE/.test(K)?'free':/SIDE\s*LINE|(^|\s)SL(\s|$)/.test(K)?'sideline':/CLEAN/.test(K)?'clean':'unspecified'; };
    const koList=S.filter(e=>base(e)==='KO').map(e=>{ const T=tm(e), o=UP(e.outcome||lab(e,'Kickout Outcomes')), xy=xyOf(e), len=koLen(e);
      return {id:e.id, team:T, ours:T===OUR, half:e.half, clock:clock(e), at:(HT[e.half]||'')+' '+mm(clock(e)), t:+e.start||0, won:koWon(e), type:koTypeOf(o), outcome:o||'NOT GIVEN', len:len,
        player:e.player||lab(e,'Kickout Taken By')||'', x:xy?xy.x:null, y:xy?xy.y:null, dist:xy?Math.round(xy.y*1.37):null, side:xy?(xy.x<33.3?'left':xy.x<66.7?'centre':'right'):null, follow:null}; });
    const srcRows=S.filter(e=>/^(SCORE|SHOT) SOURCE$/.test(base(e))), koSrc={tagged:srcRows.length>0, unmatched:0};
    if(koSrc.tagged){ koList.forEach(k=>{ k.follow={shots:0, scores:0, pts:0}; });
      srcRows.forEach(e=>{ const T=tm(e), c=UP(lab(e,'Score Source Outcomes')||lab(e,'Shot Source Outcomes')||lab(e,'Source')), own=/OWN K/.test(c), opp=/OPP K/.test(c); if(!T||(!own&&!opp)) return;
        const t=(+e.start||0)+5; let k=null; for(const q of koList){ if(q.half!==e.half) continue; if(q.t<=t) k=q; else break; }
        const fits=q=>!!q&&(q.won?q.team:(q.team===HOME?AWAY:HOME))===T&&own===q.won;
        // …a row logged a little earlier still (seen 6–8 s before its kickout): the kickout that starts inside the row's first 15 s
        if(!fits(k)){ const end=+e.end||t; k=koList.find(q=>q.half===e.half&&q.t>t&&q.t<=t+10&&q.t<end)||null; }
        if(!fits(k)){ koSrc.unmatched++; return; }
        k.follow.shots++;
        if(base(e)==='SCORE SOURCE'){ let p=SCORE[lab(e,'Score Source Score Outcomes')]||0;
          if(!p){ const end=+e.end||+e.start||0, st=+e.start||0; let best=null;
            scoringShots[T].forEach(x=>{ const tt=+x.start||0; if(tt>=st-2&&tt<=end+5){ const d=Math.abs((+x.end||tt)-end); if(!best||d<best.d) best={d:d, p:x.p}; } }); if(best) p=best.p; }
          if(p>0){ k.follow.scores++; k.follow.pts+=p; } } }); }   // a SCORE SOURCE tag with no score beside it (its shot missed) is a shot, not a score
    // ── 🗺 TURNOVERS AND SOURCES on the full pitch (cohesion-fullpitch.js) ─────────────────────────────────────────
    // toList: every turnover once (a TOs row = that team LOST the ball) — its type (forced / unforced: the label, else read
    // from its reason / outcome), its reason, its spot in the losing team's frame when located, its third (from the spot,
    // else its 'Turnover Locations' label) and WHAT IT COST: the shots, scores and points the other team's source rows tagged
    // FORCED / UNFORCED TURNOVER put on it — each such row belongs to the last turnover of the other team before it (a row
    // may start up to 5 s before its turnover; failing that the turnover that starts within the row's first 15 s). A source
    // row with no turnover before it in the half is counted in toSrc.unmatched, never guessed.
    // srcList: every SHOT SOURCE / SCORE SOURCE row once — its source, whether it was a score and what it was worth, and
    // its spot (where possession was won, in the shooting team's frame) when located.
    const FP=root.cohFullPitch||(typeof require==='function'?(function(){ try{ return require('./cohesion-fullpitch.js'); }catch(_){ return null; } })():null);
    const spotOf=e=>FP?FP.read(e):null;
    const toType=e=>{ const L={'Turnover Type':lab(e,'Turnover Type'), 'Turnover Reason':lab(e,'Turnover Reason'), 'Turnover Outcomes':UP(e.outcome||lab(e,'Turnover Outcomes'))};
      const t=L['Turnover Type']; if(t==='FORCED'||t==='UNFORCED') return t; const o=L['Turnover Reason']||L['Turnover Outcomes'];
      if(/^UNFORCED/.test(o)) return 'UNFORCED'; if(/^FORCED/.test(o)) return 'FORCED';
      return /^(TACKLE|INTERCEPTION|BLOCK|KICKOUT LOST)$/.test(o)?'FORCED':/^(HANDLING|KICK PASS ASTRAY|HAND PASS ASTRAY|OVERCARRY|SHOT ATTEMPT|FREE AGAINST)$/.test(o)?'UNFORCED':''; };
    const thirdName={def:'DEFENSIVE THIRD', mid:'MIDDLE THIRD', att:'ATTACKING THIRD'};
    const toList=S.filter(e=>base(e)==='TOS').map(e=>{ const T=tm(e), xy=spotOf(e), o=UP(e.outcome||lab(e,'Turnover Outcomes')), r=lab(e,'Turnover Reason')||(/^(FORCED|UNFORCED) TURNOVER$/.test(o)?'':o);
      const th=xy?FP.thirdOf(xy.y):(thirdName[third(lab(e,'Turnover Locations')||lab(e,'Turnover Location'))]||'');
      return {id:e.id, team:T, ours:T===OUR, half:e.half, clock:clock(e), at:(HT[e.half]||'')+' '+mm(clock(e)), t:+e.start||0, type:toType(e), reason:r, outcome:o, third:th,
        x:xy?xy.x:null, y:xy?xy.y:null, m:xy?FP.metres(xy.y):null, player:e.player||'', cost:null}; });
    const srcVal=e=>UP(lab(e,'Score Source Outcomes')||lab(e,'Shot Source Outcomes')||lab(e,'Source'));
    const srcPts=(e,T)=>{ if(base(e)!=='SCORE SOURCE') return 0; let p=SCORE[lab(e,'Score Source Score Outcomes')]||0;
      if(!p){ const end=+e.end||+e.start||0, st=+e.start||0; let best=null; scoringShots[T].forEach(x=>{ const tt=+x.start||0; if(tt>=st-2&&tt<=end+5){ const d=Math.abs((+x.end||tt)-end); if(!best||d<best.d) best={d:d, p:x.p}; } }); if(best) p=best.p; }
      return p; };
    const toSrc={tagged:srcRows.length>0, unmatched:0};
    if(toSrc.tagged){ toList.forEach(k=>{ k.cost={shots:0, scores:0, pts:0}; });
      srcRows.forEach(e=>{ const T=tm(e), c=srcVal(e); if(!T||!/TURNOVER/.test(c)) return; const L=T===HOME?AWAY:HOME, t=(+e.start||0)+5, end=+e.end||t;
        let k=null; for(const q of toList){ if(q.half!==e.half||q.team!==L) continue; if(q.t<=t) k=q; else break; }
        if(!k) k=toList.find(q=>q.half===e.half&&q.team===L&&q.t>t&&q.t<=t+10&&q.t<end)||null;
        if(!k){ toSrc.unmatched++; return; }
        k.cost.shots++; { const p=srcPts(e, T); if(p>0){ k.cost.scores++; k.cost.pts+=p; } } }); }
    // (a SCORE SOURCE tag with no score beside it — its shot missed — is a shot: scored false, mis true; srcMis counts them)
    // (a kickout source with no spot of its own is where its kickout landed — cohFullPitch.srcSpot; fromKo marks it)
    const srcList=srcRows.map(e=>{ const T=tm(e), xy=FP?(FP.srcSpot?FP.srcSpot(e, S, meta, opts):FP.read(e)):null, p=srcPts(e, T), sc=p>0;
      return {id:e.id, team:T, ours:T===OUR, half:e.half, clock:clock(e), at:(HT[e.half]||'')+' '+mm(clock(e)), source:srcVal(e)||'NOT GIVEN', scored:sc, mis:base(e)==='SCORE SOURCE'&&!sc, pts:p, goal:p===3,
        x:xy?xy.x:null, y:xy?xy.y:null, fromKo:!!(xy&&xy.ko), m:xy?FP.metres(xy.y):null, third:xy?FP.thirdOf(xy.y):''}; });
    return { notes:notes, shotList:shotList, koList:koList, koSrc:koSrc, toList:toList, toSrc:toSrc, srcList:srcList, srcMis:srcList.filter(x=>x.mis).length, our:OUR, opp:OPP, home:HOME, away:AWAY, halfLen:halfLen, splitMins:SP.mins, starts:starts, startFrom:startFrom, halfMoved:halfMoved, played:played, has:has, targets:targets,
      rows:rows, full:ft, koSum:koSum, koShare:koShare,
      momentum:rows.filter(r=>r.kind==='split'||r.kind==='added').map(r=>({key:r.key, label:r.kind==='added'?'Added':r.range, half:r.half, us:r.us.attacks, them:r.them.attacks})) };
  }
  const api={compute:compute, colour:colour, splitsFor:splitsFor, TARGETS:TARGETS};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  root.cohCoach=api; root.COH_COACH_TARGETS=TARGETS;
})(typeof window!=='undefined'?window:globalThis);
