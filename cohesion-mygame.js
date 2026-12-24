/* COHESION — MY LAST GAME: the players' own landing page (Barry, 22 Dec 2026)
 *
 *   analysis.html?my=game            the newest game RELEASED TO PLAYERS (gameAdmin 'release' → meta.released.at)
 *   analysis.html?my=game&g=<id>     that released game (the bell's "your clips are ready" line, "Your previous games")
 *
 * A signed-in person an admin linked to a county player (Admin › Team) lands here after sign-in (index.html). The page is
 * LOCKED to this pane, as MY CLUB GAMES is to the Player Dashboard: no Analysis tabs, no team box, no filters.
 *
 * BARRY'S ANSWERS (22 Dec 2026) — nothing here is a guess of mine unless marked DEFAULT:
 *   · a game shows only once an admin or analyst has pressed RELEASE TO PLAYERS on it (Library); it can be taken back;
 *   · he is told by a banner here and by the bell (netlify/functions/notifications.js 'release');
 *   · first screen: his clips playable at once, his numbers for that game, that game against his own season average,
 *     staff playlists for him. County games only — club games stay on MY CLUB GAMES;
 *   · clips are picked by category; inside one they play on, one after another, with a switch to turn that off;
 *   · categories: scores, shots, assists, TO+ / TO−, KP+ / KP−, HP+ / HP−, tackles, kickouts, attacks (the team attacks
 *     he is tagged in), fouls, cards; a goalkeeper also gets GK+ / GK−, fielding, shots saved / conceded, kickouts taken;
 *   · tiles also show cards, possessions, and tackles split into Contact and Change of Direction;
 *   · he did not play in the newest released game: a note, then the same page for his last game played;
 *   · no other game of his this season to average: the squad average FOR HIS POSITION, and the page says so.
 *
 * THE FIGURES are the Match Report PLAYER CARD's own (cohesion-matchplayers.js cohMP.build — his counting rules of
 * 7–8 Dec 2026), so a number here = the number on his card in the report, and the clips behind it are the same rows.
 * A game with no player tags for his team hides the tiles that need them (never a dash, never a 0), as the card does.
 * DEFAULT (mine): the banner is highlighted until he has opened that game here once (this browser), then it is a plain line.
 *
 * Pure helpers first (headlessly tested: cohesion-tests analysis/test_my_game.js), then the strings, then the wiring.
 * Globals are prefixed mg.
 */
const MG_ON=(()=>{ try{ return typeof location!=='undefined'&&new URLSearchParams(location.search||'').get('my')==='game'; }catch(_){ return false; } })();
const MG_WANT_GID=(()=>{ try{ return MG_ON?String(new URLSearchParams(location.search||'').get('g')||''):''; }catch(_){ return ''; } })();

// ═════ pure ═════
function mgReleased(meta){ const r=meta&&meta.released; return !!(r&&r.at); }
function mgT(e){ return +(e&&(e.driveT!=null?e.driveT:e.start))||0; }
function mgNk(s){ return (typeof cohMP!=='undefined'&&cohMP.nk)?cohMP.nk(s):String(s||'').toLowerCase().replace(/[^a-z0-9]/g,''); }
// the team's side of a built game, and the linked player on it (by name: letters only, as the card matches names)
function mgSideOf(model, T){ const U=s=>String(s||'').toUpperCase().trim(); return !model?null:U(model.home.team)===T?model.home:U(model.away.team)===T?model.away:null; }
function mgPlayerOf(S, link){ if(!S||!link) return null; const k=mgNk(link.player_name), k2=mgNk(link.player_key);
  return S.players.find(p=>p.key===k)||(k2?S.players.find(p=>p.key===k2):null)||null; }
// 1 = goalkeeper, 2–7 backs, 8–9 midfield, 10–15 forwards (the team sheet's position number)
const MG_LINES={GK:'goalkeepers', B:'backs', M:'midfielders', F:'forwards'};
function mgLineOfPos(n){ n=+n||0; return n===1?'GK':n>=2&&n<=7?'B':n===8||n===9?'M':n>=10&&n<=15?'F':''; }
// every figure a tile shows or averages, as plain numbers ({} = he has no row in that game)
function mgFigures(G){
  const p=G&&G.p; if(!p) return null; const s=p.s||{}, S=G.S, o={};
  if(S.shotsFrom){ o.pts=p.pts; o.scores=p.scores; o.shots=p.shots; }
  if(S.assistsFrom){ o.ast=p.shotAst+p.scoreAst; o.scoreAst=p.scoreAst; o.shotAst=p.shotAst; }
  if(S.hasGI){ ['poss','kpP','kpM','hpP','hpM','toP','toM','tck','tckD','tckM','koP','koM','fouls','freeLost','gkP','gkM','gkSave','gkConc','gkFieldP','gkFieldM','attInv'].forEach(k=>{ o[k]=s[k]||0; });
    o.tackles=o.tck+o.tckD; }
  o.cards=p.cards.length;
  if(S.minutesOk&&p.min!=null) o.min=Math.round(p.min);
  if(G.ko){ o.koTaken=G.ko.total; o.koTakenWon=G.ko.won; }
  o.atk=G.atk?G.atk.length:(S.hasGI?(s.attInv||0):undefined); if(o.atk===undefined) delete o.atk;
  return o;
}
// the mean of each figure over a list of figure maps (a figure missing from a game is left out of ITS mean, not counted 0)
function mgAvg(list){ const sum={}, n={}; (list||[]).forEach(f=>{ if(!f) return; Object.keys(f).forEach(k=>{ if(typeof f[k]!=='number'||!isFinite(f[k])) return; sum[k]=(sum[k]||0)+f[k]; n[k]=(n[k]||0)+1; }); });
  const out={}; Object.keys(sum).forEach(k=>{ out[k]=sum[k]/n[k]; }); return out; }
// clips in time order, the same moment once: a row within 2 s of the one before it (his own tag and the team row of one
// action) is folded into it and its words added
function mgFold(items){
  const L=(items||[]).filter(x=>x&&x.e).slice().sort((a,b)=>mgT(a.e)-mgT(b.e)), out=[];
  L.forEach(x=>{ const last=out[out.length-1];
    if(last&&(last.e===x.e||Math.abs(mgT(x.e)-mgT(last.e))<=2)){ (x.words||[]).forEach(w=>{ if(w&&last.words.indexOf(w)<0) last.words.push(w); }); if(x.tone&&!last.tone) last.tone=x.tone; return; }
    out.push({e:x.e, words:(x.words||[]).filter(Boolean).slice(), tone:x.tone||''}); });
  out.forEach(x=>{ if(x.words.length>1&&x.words[0]==='Possession'){ x.words.push(x.words.shift()); } });   // the action leads, "Possession" follows
  return out;
}
// THE CATEGORIES → [{k, l, items:[{e, words, tone}]}]; only the ones he has clips in, ALL first.
// G = {S (his team's side of cohMP.build), p (he), ko (the kickouts he took, a goalkeeper) | null, atk (team attack rows naming him) | null}
function mgCats(G){
  const p=G&&G.p; if(!p) return [];
  const E=p.ev||{}, gi=k=>(E['gi:'+k]||[]), it=(list, word, tone)=>(list||[]).map(e=>({e, words:[typeof word==='function'?word(e):word], tone:tone||''}));
  const shotWord=e=>{ const o=String((typeof cohLabelVal==='function'&&cohLabelVal(e,'Shot Outcomes'))||e.outcome||'').trim(); return (/DEAD/i.test(e.code||'')?'Shot · dead ball':'Shot · open play')+(o?' · '+o.toLowerCase():''); };
  const scored=new Set(E.scores||[]);
  const C=[
    ['scores','Scores', it(E.scores, shotWord, 'g')],
    ['shots','Shots', (E.shots||[]).map(e=>({e, words:[shotWord(e)], tone:scored.has(e)?'g':'r'}))],
    ['ast','Assists', it(E.scoreAst, 'Score assist', 'g').concat(it(E.shotAst, 'Shot assist'))],
    ['poss','Possessions', it(gi('Possession'), 'Possession')],
    ['kpP','KP+', it(gi('Kickpass Made'), 'Kick pass made', 'g')], ['kpM','KP−', it(gi('Kickpass Lost'), 'Kick pass lost', 'r')],
    ['hpP','HP+', it(gi('Handpass Made'), 'Hand pass made', 'g')], ['hpM','HP−', it(gi('Handpass Lost'), 'Hand pass lost', 'r')],
    ['toP','TO+', it(gi('Turnover For'), 'Turnover won', 'g')], ['toM','TO−', it(gi('Turnover Against'), 'Turnover lost', 'r')],
    ['tck','Tackles', it(gi('Tackle Made'), 'Tackle · contact', 'g').concat(it(gi('Change of Direction'), 'Tackle · change of direction', 'g'), it(gi('Tackle Missed'), 'Tackle missed', 'r'),
      it(E['tko:CONTACT'], 'Tackle · contact', 'g'), it(E['tko:CHANGE OF DIRECTION'], 'Tackle · change of direction', 'g'), it(E['tko:MISSED TACKLE'], 'Tackle missed', 'r'), it(E['tko:FOUL CONCEDED'], 'Tackle · foul conceded', 'r'))],
    G.ko?['kot','Kickouts taken', (G.ko.ev.all||[]).map(e=>({e, words:['Kickout taken · '+(G.ko.wonSet.has(e)?'won':'lost')], tone:G.ko.wonSet.has(e)?'g':'r'}))]
        :['ko','Kickouts', it(gi('Kickout Won'), 'Kickout won', 'g').concat(it(gi('Kickout Lost'), 'Kickout lost', 'r'))],
    ['atk','Attacks', G.atk?it(G.atk, 'Attack'):it(gi('Attack'), 'Attack')],
    ['fouls','Fouls', it(gi('Foul'), 'Foul', 'r').concat(it(gi('Free Conceded'), 'Free conceded', 'r'))],
    ['cards','Cards', it(E.cards, 'Card', 'r')],
    ['gkP','GK+', it(gi('Goalkeeper +'), 'Goalkeeper +', 'g')], ['gkM','GK−', it(gi('Goalkeeper -'), 'Goalkeeper −', 'r')],
    ['gkSave','Shots saved', it(gi('GK Shot Saved'), 'Shot saved', 'g')], ['gkConc','Shots conceded', it(gi('GK Shot Conceded'), 'Shot conceded', 'r')],
    ['gkField','Fielding', it(gi('GK Fielding +'), 'Fielding +', 'g').concat(it(gi('GK Fielding -'), 'Fielding −', 'r'))],
  ].map(c=>({k:c[0], l:c[1], items:mgFold(c[2])})).filter(c=>c.items.length);
  const all=mgFold(C.reduce((a,c)=>a.concat(c.items), []));
  return all.length?[{k:'all', l:'All', items:all}].concat(C):[];
}
// THE TILES → [{id, l, v, small, cat (the chip its clips are under), cmp:[figure keys], low (lower is better)}]
function mgTiles(G){
  const p=G&&G.p; if(!p) return []; const S=G.S, s=p.s||{}, T=[], gi=S.hasGI, keeper=!!G.ko;
  const pct=(a,b)=>b>0?Math.round(100*a/b)+'%':'';
  if(S.shotsFrom){ T.push({id:'score', l:'Scored', v:cohMP.scoreTxt(p)||'0-0', small:p.pts+' pt'+(p.pts===1?'':'s'), cat:'scores', cmp:['pts']});
    T.push({id:'shots', l:'Shots', v:String(p.shots), small:p.shots?p.scores+' scored · '+pct(p.scores, p.shots):'', cat:'shots', cmp:['shots']}); }
  if(S.assistsFrom) T.push({id:'ast', l:'Assists', v:String(p.shotAst+p.scoreAst), small:p.scoreAst+' score · '+p.shotAst+' shot', cat:'ast', cmp:['ast']});
  if(keeper){ T.push({id:'kot', l:'Kickouts taken', v:G.ko.won+'/'+G.ko.total, small:pct(G.ko.won, G.ko.total)+' won', cat:'kot', cmp:['koTakenWon','koTaken']}); }
  if(gi&&(keeper||s.gkSave+s.gkConc+s.gkP+s.gkM+s.gkFieldP+s.gkFieldM>0)){
    T.push({id:'gks', l:'Shots saved', v:String(s.gkSave), small:s.gkConc+' conceded', cat:'gkSave', cmp:['gkSave']});
    T.push({id:'gkf', l:'Fielding', v:'+'+s.gkFieldP+' / −'+s.gkFieldM, small:'won / lost', cat:'gkField', cmp:['gkFieldP','gkFieldM']});
    T.push({id:'gk', l:'Goalkeeper + / −', v:'+'+s.gkP+' / −'+s.gkM, small:'', cat:'gkP', cmp:['gkP','gkM']}); }
  if(gi){ T.push({id:'poss', l:'Possessions', v:String(s.poss), small:'', cat:'poss', cmp:['poss']});
    T.push({id:'kp', l:'Kick pass', v:'+'+s.kpP+' / −'+s.kpM, small:'made / lost', cat:'kpP', cmp:['kpP','kpM']});
    T.push({id:'hp', l:'Hand pass', v:'+'+s.hpP+' / −'+s.hpM, small:'made / lost', cat:'hpP', cmp:['hpP','hpM']});
    T.push({id:'to', l:'Turnovers', v:'+'+s.toP+' / −'+s.toM, small:'won / lost', cat:'toP', cmp:['toP','toM']});
    T.push({id:'tck', l:'Tackles', v:String(s.tck+s.tckD), small:'Contact '+s.tck+' · CoD '+s.tckD+(s.tckM?' · missed '+s.tckM:''), cat:'tck', cmp:['tackles']});
    if(!keeper) T.push({id:'ko', l:'Kickouts', v:'+'+s.koP+' / −'+s.koM, small:'won / lost', cat:'ko', cmp:['koP','koM']});
    T.push({id:'atk', l:'Attacks', v:String(G.atk?G.atk.length:s.attInv), small:G.atk?'team attacks you are tagged in':'your Attack tags', cat:'atk', cmp:['atk']});
    T.push({id:'fouls', l:'Fouls', v:String(s.fouls), small:s.freeLost?s.freeLost+' free'+(s.freeLost===1?'':'s')+' conceded':'', cat:'fouls', cmp:['fouls'], low:true}); }
  else if(G.atk&&G.atk.length) T.push({id:'atk', l:'Attacks', v:String(G.atk.length), small:'team attacks you are tagged in', cat:'atk', cmp:['atk']});
  T.push({id:'cards', l:'Cards', v:p.cards.length?p.cards.map(k=>k==='card'?'Card':k[0].toUpperCase()+k.slice(1)).join(', '):'0', small:'', cat:'cards', cmp:['cards'], low:true, wide:p.cards.length>1});
  if(S.minutesOk&&p.min!=null) T.push({id:'min', l:'Minutes', v:String(Math.round(p.min)), small:[p.started?'started':'', p.on.filter(Boolean).length?'on '+p.on.filter(Boolean).join(', '):'', p.off.filter(Boolean).length?'off '+p.off.filter(Boolean).join(', '):''].filter(Boolean).join(' · '), cat:'', cmp:['min']});
  return T;
}
// "avg 3.2" / "avg 6.1 / 1.2" for a tile, and ▲ ▼ ● for a one-figure tile (null when the average has none of it)
function mgCmp(tile, fig, avg){
  if(!avg||!fig) return null; const ks=tile.cmp||[]; if(!ks.length||ks.some(k=>avg[k]==null)) return null;
  const f1=v=>(Math.round(v*10)/10).toFixed(1), txt='avg '+ks.map(k=>f1(avg[k])).join(' / ');
  if(ks.length!==1||fig[ks[0]]==null) return {txt, dir:'', tone:''};
  const d=fig[ks[0]]-avg[ks[0]], dir=Math.abs(d)<0.05?'level':d>0?'up':'down';
  return {txt, dir, delta:f1(Math.abs(d)), tone:dir==='level'?'eq':((dir==='up')!==!!tile.low)?'up':'dn'};
}
// which released game to show: the one asked for (if it is released and his team's), else the newest released one;
// then, if he did not play in it, his last game played. → {shown, asked, note}
function mgPick(list, playedOf, wantId){
  const rel=(list||[]).filter(g=>mgReleased(g));
  if(!rel.length) return {shown:null, newest:null, rel};
  const asked=(wantId&&rel.find(g=>String(g.id)===String(wantId)))||rel[0];
  return {shown:asked, newest:rel[0], rel, playedOf};
}

// ═════ data (analysis.html's engine) ═════
const MG={link:null, club:null, T:'', games:[], rel:[], gid:'', G:null, cats:[], cat:'all', i:0, on:true, player:null, making:false, seq:0, iv:0, avg:null, basis:'', pls:null, err:'', loading:false, models:new Map(), seenNew:false};
function mgModelOf(gid){
  if(MG.models.has(gid)) return MG.models.get(gid);
  const b=BUNDLES.get(gid); if(!b||!b.meta) return null;
  const mins={}; ['home','away'].forEach(sd=>{ try{ mins[sd]=pfMinutes(b.meta, b.events, ssUC(sd==='home'?b.meta.homeTeam:b.meta.awayTeam)); }catch(_){ mins[sd]=null; } });
  const M=cohMP.build(b.meta, b.events, {minutes:mins}); MG.models.set(gid, M); return M;
}
// the kickouts HE took (the match report card's rule: 'Kickout Taken By', else the kickout index's takenBy)
function mgKeeperKos(b, T, pkey){
  try{ if(typeof tkGameKos!=='function') return null;
    const K=tkGameKos(b.meta, b.events), KI=(typeof cohKoIndexCached==='function')?cohKoIndexCached(b.events, b.meta):null;
    const kos=(K?K.kos:[]).filter(k=>{ if(k.team!==T) return false; const info=KI&&k.e?KI.get(k.e):null; return mgNk((k.e&&ssLblCI(k.e,['Kickout Taken By']))||(info&&info.takenBy)||'')===pkey; });
    if(!kos.length) return null; const won=kos.filter(k=>k.won);
    return {total:kos.length, won:won.length, lost:kos.length-won.length, ev:{all:kos.map(k=>k.e).filter(Boolean)}, wonSet:new Set(won.map(k=>k.e))};
  }catch(_){ return null; }
}
// the team ATTACK rows he is tagged in (the row's player, or its 'Attack Player 2'); null = the game has no team attack
// row naming anyone of his team (his own Attack tags are used instead)
function mgAttackRows(b, T, pkey){
  const rows=(b.events||[]).filter(e=>e&&!e.playerRow&&ssUC(e.team)===T&&/(^|\s)ATTACKS?\s*$/i.test(String(e.code||'')));
  const who=e=>{ const n=[]; try{ (typeof cohEventPlayers==='function'?cohEventPlayers(e, b.meta):[]).forEach(q=>{ if(ssUC(q.team||e.team)===T&&q.name) n.push(mgNk(q.name)); }); }catch(_){ }
    if(e.player) n.push(mgNk(e.player)); const p2=typeof cohLabelVal==='function'?cohLabelVal(e,'Attack Player 2'):''; if(p2) n.push(mgNk(p2)); return n; };
  const named=rows.filter(e=>who(e).length); if(!named.length) return null;
  return named.filter(e=>who(e).indexOf(pkey)>=0).sort((a,b2)=>mgT(a)-mgT(b2));
}
// name → position number (1–15) for one game: the team sheet's own placing (its stored position, else the order the
// starters were entered — cohTS.pitchLayout, what the report's team sheet draws). Subs have none.
const MG_POS=new Map();
function mgPosMap(gid){
  if(MG_POS.has(gid)) return MG_POS.get(gid);
  const b=BUNDLES.get(gid), out=new Map();
  try{ const TS=window.cohTS, sd=TS&&b&&TS.sideOf(b.meta, MG.T); if(sd){ const L=TS.pitchLayout(b.meta, sd); (L.lines||[]).forEach(l=>l.forEach(r=>{ if(r&&r.name&&r.pos) out.set(mgNk(r.name), r.pos); })); } }catch(_){ }
  if(b) MG_POS.set(gid, out); return out;
}
// everything about him in one loaded game → {gid, b, S, p, ko, atk, pos, line} (p null = not on the sheet / not tagged)
function mgGameOf(gid){
  const b=BUNDLES.get(gid), M=mgModelOf(gid), S=mgSideOf(M, MG.T); if(!b||!S) return null;
  const p=mgPlayerOf(S, MG.link), G={gid, b, S, p, ko:null, atk:null, pos:0, line:''};
  if(p){ G.ko=mgKeeperKos(b, MG.T, p.key); G.atk=mgAttackRows(b, MG.T, p.key);
    G.pos=mgPosMap(gid).get(p.key)||0;
    G.line=G.ko?'GK':mgLineOfPos(G.pos); }
  return G;
}
function mgPlayed(G){ return !!(G&&G.p&&G.p.played); }
// the line of every player of the team in one game (team sheet position), for the position average
function mgLinesOf(gid){
  const out=new Map(); mgPosMap(gid).forEach((pos, k)=>{ const l=mgLineOfPos(pos); if(l) out.set(k, l); });
  return out;
}
// THE COMPARISON: his other games of the season; none → the squad average for his position (all the season's games)
function mgBuildAvg(){
  const G=MG.G; if(!G||!G.p) return;
  const season=pdSeasonOf(G.b.meta), list=MG.games.filter(g=>pdSeasonOf(g)===season&&BUNDLES.has(g.id));
  const mine=list.filter(g=>g.id!==G.gid).map(g=>mgGameOf(g.id)).filter(mgPlayed);
  if(mine.length){ MG.avg=mgAvg(mine.map(mgFigures)); MG.basis={kind:'own', n:mine.length, season}; return; }
  // his line: this game's, else the newest game that gives him a position
  let line=G.line; const known=new Map();
  list.forEach(g=>{ mgLinesOf(g.id).forEach((l,k)=>{ if(!known.has(k)) known.set(k, l); }); });
  if(!line) line=known.get(G.p.key)||'';
  const figs=[]; list.forEach(g=>{ const M=mgModelOf(g.id), S=mgSideOf(M, MG.T); if(!S) return; const L=mgLinesOf(g.id), b=BUNDLES.get(g.id);
    S.players.forEach(q=>{ if(!q.played||q.key===G.p.key) return; const ko=mgKeeperKos(b, MG.T, q.key), ql=ko?'GK':(L.get(q.key)||known.get(q.key)||'');
      if(line&&ql!==line) return; figs.push(mgFigures({S, p:q, ko, atk:mgAttackRows(b, MG.T, q.key)})); }); });
  MG.avg=figs.length?mgAvg(figs):null; MG.basis={kind:figs.length?(line?'line':'squad'):'none', line, n:figs.length, season};
}

// ═════ strings ═════
function mgClockOf(e){ const h=String((e&&e.half)||'').trim(), c=String((e&&e.gameTime)||'').trim(); return {h:/^1/.test(h)?'1H':/^2/.test(h)?'2H':/ET/i.test(h)?'ET':h.slice(0,3).toUpperCase(), c}; }
function mgBasisTxt(){
  const B=MG.basis; if(!B) return 'season average loading…';
  if(B.kind==='own') return 'v your average in your other '+B.n+' game'+(B.n===1?'':'s')+' this season';
  if(B.kind==='line') return 'v the squad average for '+MG_LINES[B.line]+' this season';
  if(B.kind==='squad') return 'v the squad average this season';
  return 'no other game this season to compare with yet';
}
function mgBasisNote(){
  const B=MG.basis; if(!B) return '';
  if(B.kind==='own') return 'Green = better than your own average, red = below it. Only your own figures are used — no team-mates’. Tap a tile to play those clips.';
  if(B.kind==='line') return 'You have no other game this season yet, so each figure is set against the <b>squad average for '+MG_LINES[B.line]+'</b> — the per-game average of the other '+MG_LINES[B.line]+' in this season’s games — not against your own. Tap a tile to play those clips.';
  if(B.kind==='squad') return 'You have no other game this season yet, and the team sheets do not give your position, so each figure is set against the <b>average of the whole squad</b> this season — not against your own. Tap a tile to play those clips.';
  return 'There is no other game this season to compare with yet. Tap a tile to play those clips.';
}
function mgHeadHTML(V){
  const G=V.G, g=V.g, m=V.m, T=MG.T, L=MG.link, p=G.p;
  const title=ssEsc(titleCase(T))+' v '+ssEsc(titleCase(m.opp)), sub=[g.competition, g.round, ovShortDate(g.date)].filter(Boolean).map(ssEsc).join(' · ');
  const who=[p&&p.no!==''?'No. '+ssEsc(p.no):'', G.pos?ssEsc(PD_POS[G.pos-1]):G.line==='GK'?'Goalkeeper':''].filter(Boolean).join(' · ');
  const sc=m.data?`<div class="mg-score">${m.team.g}-${m.team.p} <span>v</span> ${m.opposition.g}-${m.opposition.p}</div>`:'';
  return `<div class="mg-game"><div><h1>${title}</h1><p>${sub}${who?' · '+who:''}</p></div>${sc}</div>`;
}
function mgBannerHTML(V){
  const g=V.g, m=V.m, n=V.cats.length?V.cats[0].items.length:0, rel=g.released||{}, when=(()=>{ try{ const d=new Date(rel.at); if(isNaN(d)) return ''; const h=d.getHours();
    return ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][d.getDay()]+' '+d.getDate()+' '+OV_MONTHS[d.getMonth()].slice(0,3)+', '+(h%12||12)+':'+String(d.getMinutes()).padStart(2,'0')+(h<12?' am':' pm'); }catch(_){ return ''; } })();
  const fresh=V.fresh, name=ssEsc(titleCase(MG.T))+' v '+ssEsc(titleCase(m.opp));
  const line=V.played?(fresh?name+' has been tagged — your '+n+' clip'+(n===1?' is':'s are')+' ready':name+' · your '+n+' clip'+(n===1?'':'s')):name+' has been tagged';
  const min=V.G.S.minutesOk&&V.G.p&&V.G.p.min!=null?' · you played '+Math.round(V.G.p.min)+' minutes':'';
  return `<div class="mg-banner${fresh?' new':''}" id="mgBanner" role="status">${fresh?'<i class="dot" aria-hidden="true"></i>':''}<div class="tx"><b>${line}</b><span>Released by the analysis team${when?' · '+ssEsc(when):''}${min}</span></div>`
    +(n?'<button type="button" class="mg-btn go" data-mg="playall">▶ PLAY MY CLIPS</button>':'')
    +`<a class="mg-btn" id="mgWhole" href="dashboard.html?game=${encodeURIComponent(g.id)}">VIEW WHOLE GAME</a></div>`;
}
function mgNoteHTML(V){
  if(!V.skipped) return '';
  const s=V.skipped; return `<div class="mg-note" id="mgNote" role="note"><b>You did not feature in ${ssEsc(titleCase(MG.T))} v ${ssEsc(titleCase(s.opp))}</b> (${ssEsc(ovShortDate(s.date))}), the latest game released — there are no clips or figures of yours in it. Below is your last game played. <a href="dashboard.html?game=${encodeURIComponent(s.id)}">View ${ssEsc(titleCase(s.opp))} game</a></div>`;
}
function mgChipsHTML(){ return MG.cats.map(c=>`<button type="button" class="mg-chip${c.k===MG.cat?' on':''}" data-mgcat="${c.k}" aria-pressed="${c.k===MG.cat}">${ssEsc(c.l.toUpperCase())}<b>${c.items.length}</b></button>`).join(''); }
function mgCur(){ return MG.cats.find(c=>c.k===MG.cat)||MG.cats[0]||null; }
function mgListHTML(){
  const c=mgCur(); if(!c) return '<div class="mg-empty">No clips of yours are tagged in this game.</div>';
  return c.items.map((x,i)=>{ const k=mgClockOf(x.e), has=!!mgClipOf(x);
    return `<button type="button" class="mg-clip${i===MG.i?' now':''}${has?'':' nov'}" data-mgclip="${i}"${has?'':' title="No video linked to this game"'}><span class="tm">${ssEsc(k.h||'–')}<small>${ssEsc(k.c||'')}</small></span><span class="ds"><b>${ssEsc(x.words[0]||'Clip')}</b><span>${ssEsc(x.words.slice(1).join(' · '))}</span></span>${x.tone?`<span class="mg-tag ${x.tone}">${x.tone==='g'?'+':'−'}</span>`:''}</button>`; }).join('');
}
function mgTilesHTML(V){
  const T=mgTiles(V.G), fig=mgFigures(V.G), has=new Set(MG.cats.map(c=>c.k));
  if(!T.length) return '';
  const tiles=T.map(t=>{ const c=mgCmp(t, fig, MG.avg), can=t.cat&&has.has(t.cat);
    return `<${can?'button type="button"':'div'} class="mg-tile${t.wide?' wide':''}" data-tile="${t.id}"${can?' data-mgcat="'+t.cat+'" title="Play these clips"':''}><span class="l">${ssEsc(t.l)}</span><span class="v">${ssEsc(t.v)}${t.small?`<small>${ssEsc(t.small)}</small>`:''}</span>`
      +`<span class="d">${c?(c.dir?`<i class="${c.tone}">${c.dir==='level'?'● level':(c.dir==='up'?'▲ ':'▼ ')+c.delta}</i> `:'')+ssEsc(c.txt):(MG.basis?'':'…')}</span></${can?'button':'div'}>`; }).join('');
  const hid=!V.G.S.hasGI?`<div class="mg-key">This game has no player tags for ${ssEsc(titleCase(MG.T))}, so only what the team rows give is shown.</div>`:'';
  return `<div class="mg-box" id="mgNums"><div class="mg-bt">Your numbers · this game <small id="mgBasis">${ssEsc(mgBasisTxt())}</small></div><div class="mg-tiles">${tiles}</div><div class="mg-key" id="mgBasisNote">${mgBasisNote()}</div>${hid}</div>`;
}
function mgPrevHTML(V){
  const rows=MG.rel.map(g=>{ const m=ovMatch(g, null, null, MG.T), G=BUNDLES.has(g.id)?mgGameOf(g.id):null, on=g.id===V.g.id;
    const info=!G?'':(mgPlayed(G)?[(cohMP.scoreTxt(G.p)||''), (mgCats(G)[0]||{items:[]}).items.length+' clips'].filter(Boolean).join(' · '):'did not play');
    return `<a class="mg-pg${on?' on':''}" href="analysis.html?my=game&g=${encodeURIComponent(g.id)}" data-mggame="${ssEsc(g.id)}"><b>v ${ssEsc(titleCase(m.opp).toUpperCase())}</b><span>${ssEsc([ovShortDate(g.date).replace(/ \d{4}$/,''), info].filter(Boolean).join(' · '))}</span></a>`; }).join('');
  const club=MG.club?`<div class="mg-key" id="mgClub">Your club games are kept apart: <a href="analysis.html?mine=club#player-dash" style="color:var(--accent)">My club games</a></div>`:'';
  return `<div class="mg-box" id="mgPrev"><div class="mg-bt">Your games <small>every game released to the players</small></div><div class="mg-prev">${rows}</div>${club}</div>`;
}
function mgStaffHTML(){
  const P=MG.pls; let body;
  if(!P) body='<div class="mg-empty">Loading…</div>';
  else if(P.err) body='<div class="mg-empty">Could not load playlists: '+ssEsc(P.err)+'</div>';
  else { const row=(p, extra)=>`<a class="mg-pl" href="playlists.html?pl=${encodeURIComponent(p.id)}"><i aria-hidden="true">★</i><span><b>${ssEsc(p.name||'Playlist')} — ${(p.data&&p.data.items||[]).length} clips</b><span>${ssEsc(extra)}</span></span></a>`;
    const a=P.shared.map(p=>row(p, 'Shared with you'+(p.owner_name?' by '+p.owner_name:''))), ids=new Set(P.shared.map(p=>p.id));
    const b=P.clips.filter(p=>!ids.has(p.id)).map(p=>row(p, p._mine+' of your clips are in it'));
    body=a.concat(b).join('')||'<div class="mg-empty">Nothing shared with you yet.</div>'; }
  return `<div class="mg-box" id="mgStaff"><div class="mg-bt">From the staff, for you <small><a href="playlists.html">all playlists</a></small></div>${body}</div>`;
}
function mgNavHTML(){
  const L=MG.link||{}, q=new URLSearchParams({section:L.section||'county', team:L.team||'', player:L.player_key||'', pname:L.player_name||''}).toString();
  const a=(href, l, ic, on)=>`<a href="${href}"${on?' class="on" aria-current="page"':''}><i aria-hidden="true">${ic}</i>${l}</a>`;
  return `<nav class="mg-nav" id="mgNav" aria-label="My pages">${a('analysis.html?my=game', 'MY GAME', '▶', true)}${a('analysis.html?'+ssEsc(q)+'#player-dash', 'MY SEASON', '📊')}${a('playlists.html', 'PLAYLISTS', '🎞')}${a('library.html', 'LIBRARY', '🗂')}</nav>`;
}
function mgHTML(V){
  const left=`<div class="mg-box" id="mgClips">${mgHeadHTML(V)}`
    +(V.played&&V.cats.length?`<div class="mg-vwrap"><div class="mg-video" id="mgVid"><div class="mg-vhint" id="mgVhint"></div></div><div class="mg-cap" id="mgCap" aria-live="polite"></div>`
      +`<div class="mg-ctrl"><button type="button" class="mg-btn" data-mg="prev" id="mgPrevBtn">◀ BACK</button><button type="button" class="mg-btn" data-mg="next" id="mgNextBtn">NEXT ▶</button><button type="button" class="mg-btn" data-mg="replay">↺ REPLAY</button><button type="button" class="mg-btn coh-draw-btn" data-mg="draw" title="Draw on this clip right here: it freezes where it is, you draw, and Save keeps the clip and your drawing in a playlist of yours">✏ DRAW</button>`
      +`<label class="mg-sw"><input type="checkbox" id="mgOn"${MG.on?' checked':''}> Play on to the next clip</label></div></div>`
      +`<div class="mg-chips" id="mgChips" role="group" aria-label="Clip category">${mgChipsHTML()}</div><div class="mg-list" id="mgList">${mgListHTML()}</div><div class="mg-msg" id="mgMsg" role="status"></div>`
      :`<div class="mg-empty" id="mgNoClips">${V.played?'No clips of yours are tagged in this game yet.':'You have no clips or figures in this game.'}</div>`)+`</div>`;
  return mgNavHTML()+mgNoteHTML(V)+mgBannerHTML(V)+`<div class="mg-grid"><div class="mg-col">${left}${mgPrevHTML(V)}</div><div class="mg-col">${mgStaffHTML()}${V.played?mgTilesHTML(V):''}</div></div>`;
}

// ═════ the in-page player ═════
function mgClipOf(x){ const b=MG.G&&MG.G.b; return x&&b?ttClipOf({e:x.e}, b.meta):null; }
function mgSay(t){ const x=ssEl('mgMsg'); if(x) x.textContent=t||''; }
function mgShow(i, play){
  const c=mgCur(); if(!c||!c.items[i]) return;
  MG.i=i; const x=c.items[i], k=mgClockOf(x.e), clip=mgClipOf(x);
  const list=ssEl('mgList'); if(list){ list.querySelectorAll('.mg-clip').forEach((el,j)=>el.classList.toggle('now', j===i)); const cur=list.children[i]; if(cur&&cur.scrollIntoView&&play!=='init'){ try{ cur.scrollIntoView({block:'nearest'}); }catch(_){ } } }
  const cap=ssEl('mgCap'); if(cap) cap.innerHTML=`<b>Clip ${i+1} of ${c.items.length} · ${ssEsc(x.words.join(' · '))}</b><span>${ssEsc([k.h, k.c].filter(Boolean).join(' '))}</span>`;
  const pv=ssEl('mgPrevBtn'), nx=ssEl('mgNextBtn'); if(pv) pv.disabled=i<=0; if(nx) nx.disabled=i>=c.items.length-1;
  const hint=ssEl('mgVhint');
  if(!clip){ if(hint) hint.textContent='No video is linked to this game yet.'; mgSay('No video is linked to this game yet — the list and your numbers are still here.'); return; }
  if(hint) hint.textContent='';
  if(play===false||play==='init') { MG.armed=clip; if(hint&&!MG.player) hint.innerHTML='<button type="button" class="mg-play" data-mg="play" aria-label="Play this clip">▶</button>'; return; }
  mgLoad(clip);
  if(window.cohesionUsage){ try{ cohesionUsage.clip({gameId:MG.G.gid, label:['My game', x.words[0]].filter(Boolean).join(' · ')}); }catch(_){ } }
}
function mgLoad(clip){
  MG.armed=clip; MG.done=false;
  if(MG.player){ try{ MG.player.loadVideoById(cpArgs(clip)); }catch(_){ } return; }
  if(MG.making) return; MG.making=true;
  if(typeof cohesionCreatePlayer!=='function'){ mgSay('The video player could not be loaded — use View whole game.'); return; }
  const box=ssEl('mgVid'), mount='mgMount'+(++MG.seq), my=MG.seq; if(box) box.innerHTML='<div id="'+mount+'"></div>';
  try{ cohesionCreatePlayer({mount, playerVars:{rel:0, modestbranding:1, enablejsapi:1, playsinline:1, origin:location.origin},
      onReady:p=>{ if(my!==MG.seq){ try{ p.pauseVideo(); }catch(_){ } return; } MG.player=p; MG.making=false; if(MG.armed) mgLoad(MG.armed); },
      onStateChange:e=>{ if(e&&e.data===0) mgEnded(); },
      onError:()=>{ mgSay('This video could not be played here — try View whole game.'); } });
  }catch(e){ MG.making=false; mgSay('The video player could not be started — use View whole game.'); }
  clearInterval(MG.iv); MG.iv=setInterval(mgTick, 250);
}
function mgEnded(){ if(MG.done) return; MG.done=true; const c=mgCur(); if(MG.on&&c&&MG.i<c.items.length-1){ mgShow(MG.i+1, true); return; } try{ MG.player&&MG.player.pauseVideo(); }catch(_){ } }
function mgTick(){ const p=MG.player, clip=MG.armed; if(!p||!clip||MG.done) return; let t=0; try{ t=p.getCurrentTime()||0; }catch(_){ } if(t>cpArgs(clip).endSeconds+0.4) mgEnded(); }
function mgStop(){ clearInterval(MG.iv); MG.iv=0; try{ MG.player&&MG.player.pauseVideo(); }catch(_){ } MG.player=null; MG.making=false; MG.armed=null; MG.seq++; }
function mgSetCat(k, play){
  if(!MG.cats.some(c=>c.k===k)) return; MG.cat=k; MG.i=0;
  const ch=ssEl('mgChips'), li=ssEl('mgList'); if(ch) ch.innerHTML=mgChipsHTML(); if(li) li.innerHTML=mgListHTML();
  mgShow(0, play);
}

// ═════ wiring ═════
function mgSeenKey(gid){ return 'coh_mygame_seen|'+((MG.link&&MG.link.player_key)||'')+'|'+gid; }
function mgView(){
  const P=mgPick(MG.games, null, MG.gid||MG_WANT_GID); MG.rel=P.rel;
  if(!P.shown) return null;
  let g=P.shown, G=mgGameOf(g.id), skipped=null;
  // the newest released game, and he is not in it: his last game played (only when no particular game was asked for)
  if(!MG.gid&&!(MG_WANT_GID&&String(g.id)===MG_WANT_GID)&&!mgPlayed(G)){
    const alt=P.rel.find(x=>BUNDLES.has(x.id)&&mgPlayed(mgGameOf(x.id)));
    if(alt){ const m0=ovMatch(g, null, null, MG.T); skipped={id:g.id, opp:m0.opp, date:g.date}; g=alt; G=mgGameOf(g.id); } }
  const dr=(typeof tdRow==='function')?(()=>{ try{ return tdRow(MG.T, g, pdBundleOf); }catch(_){ return {}; } })():{}, m=ovMatch(g, dr.tT, dr.tO, MG.T);
  MG.G=G; MG.cats=mgCats(G); if(!MG.cats.some(c=>c.k===MG.cat)) MG.cat='all';
  let fresh=false; try{ fresh=!localStorage.getItem(mgSeenKey(g.id)); }catch(_){ }
  return {g, G, m, skipped, played:mgPlayed(G), cats:MG.cats, fresh};
}
function mgRender(){
  const body=ssEl('mgBody'); if(!body) return;
  mgStop();
  let V; try{ V=mgView(); }catch(e){ console.error('my game', e); body.innerHTML='<div class="mg-empty">Could not build your page: '+ssEsc(e.message)+'</div>'; return; }
  if(!V){ body.innerHTML=mgNavHTML()+'<div class="mg-box"><div class="mg-bt">My game</div><div class="mg-empty" id="mgNone">No game has been released to the players yet. When the analysis team releases one, your clips and numbers from it open here — and the bell tells you.</div></div>'+`<div class="mg-grid"><div class="mg-col">${mgStaffHTML()}</div><div class="mg-col"></div></div>`; return; }
  MG.V=V; MG.i=0;
  try{ const pane=ssEl('pane-my-game'), col=pdColours(MG.T); if(pane&&col){ pane.style.setProperty('--pa', col.a); pane.style.setProperty('--pp', col.primary); } }catch(_){ }
  body.innerHTML=mgHTML(V);
  if(V.played&&MG.cats.length) mgShow(0, 'init');
  try{ localStorage.setItem(mgSeenKey(V.g.id), '1'); }catch(_){ }
  if(window.cohesionUsage){ try{ cohesionUsage.game&&cohesionUsage.game({gameId:V.g.id, label:'My game'}); }catch(_){ } }
}
function mgRefreshNums(){ const V=MG.V; if(!V||!V.played) return; const old=ssEl('mgNums'); if(old){ const t=document.createElement('div'); t.innerHTML=mgTilesHTML(V); if(t.firstChild) old.replaceWith(t.firstChild); }
  const pv=ssEl('mgPrev'); if(pv){ const t=document.createElement('div'); t.innerHTML=mgPrevHTML(V); if(t.firstChild) pv.replaceWith(t.firstChild); } }
function mgRefreshStaff(){ const old=ssEl('mgStaff'); if(old){ const t=document.createElement('div'); t.innerHTML=mgStaffHTML(); old.replaceWith(t.firstChild); } }
async function mgLoadPlaylists(){
  const L=MG.link, email=(()=>{ try{ return String(sessionStorage.getItem('cohesion_user')||'').toLowerCase(); }catch(_){ return ''; } })();
  try{ const j=await cohesionAuthFetch('playlists', {action:'list', section:L.section||'county'}), lk=mgNk(L.player_name), shared=[], clips=[];
    (j.playlists||[]).forEach(p=>{ const own=!!p.owner&&String(p.owner).toLowerCase()===email; if(own) return;
      const via=p.sharedWithMe===true||p.shared_with_me===true||((p.visibility==='people'||p.visibility==='groups')&&!!p.owner); if(via) shared.push(p);
      const n=((p.data&&p.data.items)||[]).filter(it=>it&&it.player&&mgNk(it.player)===lk).length; if(n) clips.push(Object.assign({}, p, {_mine:n})); });
    MG.pls={shared, clips};
  }catch(e){ MG.pls={err:e.message||String(e), shared:[], clips:[]}; }
  mgRefreshStaff();
}
async function mgRun(){
  const st=ssEl('mgStatus'), body=ssEl('mgBody'); if(!MG.link||!body) return;
  MG.T=ssUC(MG.link.team); MG.games=pdTeamList(MG.T);
  const rel=MG.games.filter(mgReleased);
  if(!rel.length){ mgRender(); mgLoadPlaylists(); return; }
  try{
    // the game on show first — and, if he is not in the newest one, back through the released games to his last one played
    st.textContent='Loading your game…';
    const want=(MG.gid||MG_WANT_GID)&&rel.find(g=>String(g.id)===String(MG.gid||MG_WANT_GID));
    if(want) await fetchBundle(want.id);
    else for(const g of rel){ await fetchBundle(g.id); if(mgPlayed(mgGameOf(g.id))) break; }
    st.textContent=''; mgRender(); mgLoadPlaylists();
    // then the rest of the season, for the average and the list of games
    const V=MG.V; if(!V) return;
    const season=pdSeasonOf(V.g), need=MG.games.filter(g=>!BUNDLES.has(g.id)&&(pdSeasonOf(g)===season||mgReleased(g)));
    if(need.length) await ovLoad(need);
    if(MG.V!==V) return;
    mgBuildAvg(); mgRefreshNums();
  }catch(e){ st.textContent='Could not load your game: '+(e.message||e); }
}
function mgInit(){
  const pane=ssEl('pane-my-game'); if(!pane||!pane.addEventListener) return;
  try{ MG.on=localStorage.getItem('coh_mygame_playon')!=='0'; }catch(_){ }
  pane.addEventListener('click', ev=>{
    const c=s=>ev.target.closest?ev.target.closest(s):null; let x;
    if((x=c('[data-mgclip]'))){ mgShow(+x.dataset.mgclip, true); return; }
    if((x=c('[data-mgcat]'))){ mgSetCat(x.dataset.mgcat, x.classList.contains('mg-tile')); if(x.classList.contains('mg-tile')){ const v=ssEl('mgClips'); if(v&&v.scrollIntoView){ try{ v.scrollIntoView({behavior:'smooth', block:'start'}); }catch(_){ } } } return; }
    if((x=c('[data-mggame]'))){ ev.preventDefault(); MG.gid=x.dataset.mggame; MG.cat='all'; MG.avg=null; MG.basis='';
      try{ history.replaceState(null, '', '?my=game&g='+encodeURIComponent(MG.gid)); }catch(_){ }
      (async()=>{ try{ await fetchBundle(MG.gid); }catch(_){ } mgRender(); mgRefreshStaff(); mgBuildAvg(); mgRefreshNums(); try{ window.scrollTo(0,0); }catch(_){ } })(); return; }
    if((x=c('[data-mg]'))){ const k=x.dataset.mg, cur=mgCur();
      if(k==='draw'){                                    // ✏ draw on the clip, here (Barry, 24 Dec 2026; cohesion-draw.js)
        if(!window.cohesionDraw) return;
        if(!MG.player||!MG.armed){ alert('Press play on a clip first, then pause where you want to draw.'); return; }
        cohesionDraw.open({ box:ssEl('mgVid'), player:()=>MG.player, clip:()=>MG.armed||'There is no clip playing to draw on.',
          fetch:p=>cohesionAuthFetch('playlists',p), section:()=>(typeof cohesionSection==='function'?cohesionSection():undefined) });
        return; }
      if(window.cohesionDraw&&cohesionDraw.isOpen()) cohesionDraw.close();
      if(k==='prev') mgShow(MG.i-1, true); else if(k==='next') mgShow(MG.i+1, true); else if(k==='replay'||k==='play') mgShow(MG.i, true);
      else if(k==='playall'){ mgSetCat('all', true); const v=ssEl('mgClips'); if(v&&v.scrollIntoView){ try{ v.scrollIntoView({behavior:'smooth', block:'start'}); }catch(_){ } } }
      return; }
  });
  pane.addEventListener('change', ev=>{ if(ev.target&&ev.target.id==='mgOn'){ MG.on=!!ev.target.checked; try{ localStorage.setItem('coh_mygame_playon', MG.on?'1':'0'); }catch(_){ } } });
}
// analysis.html boot (MG_ON): who am I → the page's section; then the games load as usual and mgRun draws
async function mgWho(){
  const me=await cohesionAuthFetch('teamAdmin', {action:'me'}), L=me&&me.member&&me.member.link;
  MG.link=L&&L.team&&L.player_key?L:null; MG.club=(me&&me.member&&me.member.club_link)||null;
  if(MG.link&&MG.link.section&&typeof cohesionSetSection==='function') cohesionSetSection(MG.link.section);
  return MG.link;
}
if(typeof module!=='undefined'&&module.exports) module.exports={mgReleased, mgFold, mgAvg, mgCmp, mgLineOfPos, mgPick, mgCats, mgTiles, mgFigures};
