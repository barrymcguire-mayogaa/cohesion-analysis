/* COHESION — 🎯 THE COACHES' DASHBOARD TARGETS: which numbers a game is judged against, and the box that changes them.
 *
 * A game's targets live in its details (meta.coachTargets = { defBreach:{v:5}, … } — the 12 the dashboard shows and the 9
 * numbers behind its 📌 events of note;
 * what each one means — fewer is better, per split, a percentage — is fixed in cohesion-coach.js). A game that has
 * none uses THIS DEVICE'S saved defaults ("Save as my defaults"), and failing those the built-in numbers.
 *
 *   cohCoachTargets.effective(meta)  -> { targets:{key:{v}}|null, from:'game'|'defaults'|'builtin' }
 *   cohCoachTargets.open({ game, save(targets|null) -> Promise, onDone(targets|null) })
 *        the box: the 12 targets, the 9 note numbers and the 3 tackle targets by line · Save for this game · Save as my defaults · Built-in numbers · Cancel.
 *        save(null) = this game goes back to the defaults. The page supplies save (it knows how the game is stored).
 *   cohCoachTargets.saveToGame(gameId, targets|null) -> Promise   re-reads the game's details and changes only
 *        coachTargets (gameAdmin updateMeta — admins and analysts; the server checks).
 */
(function(root){
  'use strict';
  var KEY='coh_coach_targets_default';
  var FIELDS=[
    ['Defence · work · attacking', [['defBreach','Def. breaches','fewer than, per split'], ['defFouls','Def. fouls','fewer than, per split'], ['contactTackles','Contact tackles','at least, per game'], ['shots','Shots','at least, per split']]],
    ['Our kickouts — % we win', [['koShort','Short','%'], ['koMedium','Medium','%'], ['koLong','Long','%'], ['koTotal','Total','%']]],
    ['Their kickouts — % we win', [['oppKoShort','Short','%'], ['oppKoMedium','Medium','%'], ['oppKoLong','Long','%'], ['oppKoTotal','Total','%']]],
    ['📌 Events of note — how many before it is noted', [['nScores','Scores in a row',''], ['nKoLost','Own kickouts lost in a row',''], ['nMisses','Shots missed in a row',''], ['nFrees','Frees in one attack',''], ['nAttNoShot','Attacks, no shot',''],
      ['nAttNoScore','Attacks, no score',''], ['nTurnovers','Turnovers lost…',''], ['nTurnoverMins','…within','minutes'], ['nScorelessMins','No score for','minutes']], 5],
    ['📋 Team sheets — tackles a player should make in a full game, by line (empty = not judged)', [['tkBacks','Backs','per game'], ['tkMid','Midfield','per game'], ['tkFwd','Forwards','per game']], 5]
  ];
  function B(){ return (root.cohCoach&&root.cohCoach.TARGETS)||root.COH_COACH_TARGETS||{}; }
  function isPct(k){ var t=B()[k]; return !!t&&/^pct/.test(t.kind); }
  function mayBeEmpty(k){ var t=B()[k]; return !!t&&t.kind==='line'; }   // a line's tackle target: no number = not judged
  // only known targets, whole numbers in range; null when nothing usable is left
  function clean(t){
    if(!t||typeof t!=='object') return null;
    var o={}, n=0;
    Object.keys(B()).forEach(function(k){ var v=t[k]&&typeof t[k]==='object'?t[k].v:t[k]; v=Math.round(+v);
      if(t[k]==null||t[k]===''||!isFinite(v)||v<0||v>(isPct(k)?100:999)) return; o[k]={v:v}; n++; });
    return n?o:null;
  }
  function defaults(){ try{ return clean(JSON.parse(localStorage.getItem(KEY)||'null')); }catch(_){ return null; } }
  function setDefaults(t){ try{ if(t) localStorage.setItem(KEY, JSON.stringify(t)); else localStorage.removeItem(KEY); return true; }catch(_){ return false; } }
  function effective(meta){
    var g=clean(meta&&meta.coachTargets); if(g) return {targets:g, from:'game'};
    var d=defaults(); if(d) return {targets:d, from:'defaults'};
    return {targets:null, from:'builtin'};
  }
  function valueOf(t,k){ var v=t&&t[k]?t[k].v:B()[k].v; return v==null?'':v; }

  async function saveToGame(gameId, targets){
    if(typeof root.cohesionRead!=='function'||typeof root.cohesionAuthFetch!=='function') throw new Error('Not signed in.');
    var b=await root.cohesionRead({action:'gameBundle', id:gameId}), meta=b&&b.meta;
    if(typeof meta==='string'){ try{ meta=JSON.parse(meta); }catch(_){ meta=null; } }
    if(!meta||typeof meta!=='object') throw new Error('The game could not be re-read — nothing was changed.');
    meta=Object.assign({}, meta);
    var c=clean(targets); if(c) meta.coachTargets=c; else delete meta.coachTargets;
    await root.cohesionAuthFetch('gameAdmin', {action:'updateMeta', gameId:gameId, meta:meta});
    return c;
  }

  function el(tag, css, txt){ var e=document.createElement(tag); if(css) e.style.cssText=css; if(txt!=null) e.textContent=txt; return e; }
  function open(o){
    o=o||{}; var game=o.game||{}, eff=effective(game), cur=eff.targets;
    var old=document.getElementById('cohTg'); if(old) old.remove();
    var ov=el('div','position:fixed;inset:0;z-index:9000;background:rgba(0,0,0,.62);display:flex;align-items:center;justify-content:center;padding:16px;font:600 14px Barlow,system-ui,sans-serif'); ov.id='cohTg';
    var bx=el('div','background:#1c1c26;color:#f1f5f9;border:1px solid #3a3a4a;border-radius:12px;width:min(760px,100%);max-height:100%;overflow:auto;padding:18px 20px;box-shadow:0 20px 60px rgba(0,0,0,.6)');
    bx.setAttribute('role','dialog'); bx.setAttribute('aria-label','Targets');
    bx.appendChild(el('div',"font:800 20px 'Barlow Condensed',sans-serif;letter-spacing:2px",'🎯 TARGETS — '+String(game.title||((game.homeTeam||'')+' v '+(game.awayTeam||''))).toUpperCase()));
    var from=el('div','color:#a8b0c0;margin:4px 0 12px;font-weight:400', eff.from==='game'?'This game has its own targets.':eff.from==='defaults'?'This game has none of its own yet: these are your saved defaults on this device.':'This game has none of its own yet: these are the built-in numbers.'); from.id='cohTgFrom'; bx.appendChild(from);
    var inputs={};
    FIELDS.forEach(function(g){
      bx.appendChild(el('div',"font:700 12px 'Barlow Condensed',sans-serif;letter-spacing:1.5px;color:#4fc3f7;text-transform:uppercase;margin:10px 0 5px",g[0]));
      var row=el('div','display:grid;grid-template-columns:repeat('+(g[2]||4)+',1fr);gap:8px');
      g[1].forEach(function(f){
        var lab=el('label','display:flex;flex-direction:column;justify-content:flex-end;gap:3px;font-size:12.5px;color:#d5dae3'); lab.appendChild(el('span','',f[1]));
        var i=el('input',"width:100%;font:800 20px 'Barlow Condensed',sans-serif;text-align:center;background:#fff;color:#111;border:2px solid #555;border-radius:6px;padding:4px 2px");
        i.type='number'; i.min=/^n[A-Z]/.test(f[0])?'1':'0'; i.max=isPct(f[0])?'100':'999'; i.step='1'; i.inputMode='numeric'; i.value=valueOf(cur,f[0]); i.dataset.k=f[0]; i.setAttribute('aria-label',g[0]+' '+f[1]);
        lab.appendChild(i); lab.appendChild(el('span','font-size:11px;color:#8a92a3;font-weight:400;min-height:13px',f[2])); row.appendChild(lab); inputs[f[0]]=i; });
      bx.appendChild(row); });
    var msg=el('div','min-height:20px;margin-top:10px;color:#fca5a5'); msg.id='cohTgMsg'; bx.appendChild(msg);
    var bar=el('div','display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;align-items:center');
    function btn(id, txt, css, title){ var b=el('button',"font:800 14px 'Barlow Condensed',sans-serif;letter-spacing:1px;border-radius:8px;padding:9px 14px;cursor:pointer;"+css, txt); b.id=id; b.type='button'; if(title) b.title=title; bar.appendChild(b); return b; }
    var bSave=btn('cohTgSave','💾 SAVE FOR THIS GAME','background:#16a34a;color:#fff;border:0');
    var bDef=btn('cohTgDef','SAVE AS MY DEFAULTS','background:transparent;color:#f1f5f9;border:1px solid #555','New games on this device start from these numbers. Does not change this game.');
    var bBuilt=btn('cohTgBuilt','BUILT-IN NUMBERS','background:transparent;color:#a8b0c0;border:1px solid #444','Fill the boxes with the built-in numbers (nothing is saved until you press Save).');
    var bClear=btn('cohTgClear','REMOVE THIS GAME’S OWN','background:transparent;color:#a8b0c0;border:1px solid #444','This game goes back to following the defaults.'); if(eff.from!=='game') bClear.style.display='none';
    var bX=btn('cohTgCancel','CANCEL','background:transparent;color:#a8b0c0;border:1px solid #444;margin-left:auto');
    bx.appendChild(bar); ov.appendChild(bx); document.body.appendChild(ov);
    function read(){ var t={}, bad=''; Object.keys(inputs).forEach(function(k){ var s=String(inputs[k].value).trim(), v=+s, max=isPct(k)?100:999;
      var min=/^n[A-Z]/.test(k)?1:0; if(s===''&&mayBeEmpty(k)){ inputs[k].style.borderColor='#555'; return; } if(s===''||!isFinite(v)||v<min||v>max||Math.round(v)!==v){ bad=bad||(inputs[k].getAttribute('aria-label')+': a whole number from '+min+' to '+max+'.'); inputs[k].style.borderColor='#ef4444'; } else { inputs[k].style.borderColor='#555'; t[k]={v:v}; } });
      if(bad){ msg.style.color='#fca5a5'; msg.textContent=bad; return null; } return t; }
    function close(){ ov.remove(); document.removeEventListener('keydown', key, true); }
    function key(e){ if(e.key==='Escape'){ e.stopPropagation(); close(); } }
    document.addEventListener('keydown', key, true);
    function busy(on){ [bSave,bDef,bBuilt,bClear].forEach(function(b){ b.disabled=on; b.style.opacity=on?.5:1; }); }
    async function doSave(t){ if(typeof o.save!=='function'){ msg.textContent='Targets cannot be saved here.'; return; }
      busy(true); msg.style.color='#a8b0c0'; msg.textContent='Saving…';
      try{ var saved=await o.save(t); close(); if(o.onDone) o.onDone(saved===undefined?t:saved); }
      catch(e){ busy(false); msg.style.color='#fca5a5'; msg.textContent='Not saved: '+((e&&e.message)||e); } }
    bSave.addEventListener('click', function(){ var t=read(); if(t) doSave(t); });
    bClear.addEventListener('click', function(){ doSave(null); });
    bDef.addEventListener('click', function(){ var t=read(); if(!t) return; var okd=setDefaults(t); msg.style.color=okd?'#86efac':'#fca5a5'; msg.textContent=okd?'Saved as your defaults on this device. This game is unchanged until you press Save for this game.':'This browser would not store them.'; });
    bBuilt.addEventListener('click', function(){ Object.keys(inputs).forEach(function(k){ inputs[k].value=B()[k].v==null?'':B()[k].v; inputs[k].style.borderColor='#555'; }); msg.style.color='#a8b0c0'; msg.textContent='Built-in numbers filled in — not saved yet.'; });
    bX.addEventListener('click', close);
    ov.addEventListener('mousedown', function(e){ if(e.target===ov) close(); });
    try{ inputs.defBreach.focus(); inputs.defBreach.select(); }catch(_){}
  }
  var api={effective:effective, defaults:defaults, setDefaults:setDefaults, clean:clean, open:open, saveToGame:saveToGame, FIELDS:FIELDS};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  root.cohCoachTargets=api;
})(typeof window!=='undefined'?window:globalThis);
