/* COHESION — video player seam.
 *
 * THE CONTRACT (audited Aug 2026: the complete set of player calls made
 * anywhere in the app — dashboard, Code Room, playlists):
 *
 *   getCurrentTime() -> seconds
 *   getDuration()    -> seconds
 *   seekTo(seconds, allowSeekAhead)
 *   playVideo() / pauseVideo()
 *   getPlayerState() -> 1 playing · 2 paused · 0 ended · -1 unknown
 *   loadVideoById({videoId, startSeconds, endSeconds})
 *   setPlaybackRate(rate)
 *
 * Every page keeps its player in a variable (YTP) and only ever calls these
 * eight methods. cohesionCreatePlayer() below is the ONLY place a concrete
 * provider is constructed. Adding a provider (Vimeo, …) means implementing
 * the contract IN THIS FILE and teaching the factory its name — no page
 * code changes. The YouTube provider hands back the YT.Player itself
 * (it natively implements the contract); other providers return a
 * hand-built adapter object.
 *
 *   cohesionCreatePlayer({
 *     provider: 'youtube' (default) | 'file',
 *     mount:    element id to build the player in,
 *     videoId:  (youtube) initial video — omit to construct empty and cue
 *               later via loadVideoById,
 *     url:      (file) object/blob URL of a local video file,
 *     playerVars: (youtube) passed through to the IFrame API,
 *     onReady(player): REQUIRED for youtube — the adapter arrives here
 *               (construction is async; the factory returns undefined).
 *               Optional for 'file', which ALSO returns the adapter
 *               synchronously.
 *     onStateChange(e): e.data uses the state codes above,
 *     onError(e): provider-specific error event.
 *   })
 */
(function(){
  'use strict';

  // ── YouTube IFrame API loader: single-flight, queue until ready ──
  let ytQueue=[], ytHooked=false;
  function withYT(fn){
    if(window.YT && window.YT.Player){ fn(); return; }
    ytQueue.push(fn);
    if(!ytHooked){
      ytHooked=true;
      const prev=window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady=function(){
        if(typeof prev==='function'){ try{ prev(); }catch(_){} }
        const q=ytQueue.slice(); ytQueue=[];
        q.forEach(f=>{ try{ f(); }catch(_){} });
      };
    }
    if(!document.querySelector('script[src*="youtube.com/iframe_api"]')){
      const s=document.createElement('script');
      s.src='https://www.youtube.com/iframe_api';
      document.head.appendChild(s);
    }
  }

  // ── 'file' provider: a native <video> wrapped in the contract ──
  // (moved here from Code Room's local-session player; behaviour identical)
  function fileAdapter(opts){
    const mount=document.getElementById(opts.mount);
    if(!mount) return null;
    mount.innerHTML='';
    const v=document.createElement('video');
    v.src=opts.url; v.controls=false; v.preload='auto';
    v.style.cssText='width:100%;height:100%;background:#000;object-fit:contain;';
    v.addEventListener('click',()=>{ if(v.paused) v.play(); else v.pause(); });
    if(opts.onError) v.addEventListener('error',opts.onError);
    if(opts.onStateChange){
      v.addEventListener('play', ()=>opts.onStateChange({data:1}));
      v.addEventListener('pause',()=>opts.onStateChange({data:2}));
      v.addEventListener('ended',()=>opts.onStateChange({data:0}));
    }
    mount.appendChild(v);
    const adapter={
      getCurrentTime:()=>v.currentTime||0,
      getDuration:()=>v.duration||0,
      seekTo:t=>{ try{ v.currentTime=Math.max(0,t); }catch(_){} },
      playVideo:()=>{ v.play().catch(()=>{}); },
      pauseVideo:()=>v.pause(),
      getPlayerState:()=>v.paused?2:1,
      setPlaybackRate:r=>{ v.playbackRate=r; },
      loadVideoById:()=>{},   // single local file — nothing to switch to
      _el:v
    };
    if(opts.onReady){ setTimeout(()=>opts.onReady(adapter),0); }
    return adapter;
  }

  // ── YouTube link → the 11-character video id ('' when it is not one) ──
  // Accepts youtube.com/watch?v= (any other params, &t= …), youtu.be/ID (?si=, ?t=), /live/ID, /shorts/ID,
  // /embed/ID, /v/ID, m. / music. / www. hosts, youtube-nocookie.com, with or without https://, or the bare id.
  function ytIdFromLink(raw){
    const s=String(raw==null?'':raw).trim(); if(!s) return '';
    const ID=/^[A-Za-z0-9_-]{11}$/;
    if(ID.test(s)) return s;
    let u; try{ u=new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s)?s:'https://'+s); }catch(_){ return ''; }
    if(!/^https?:$/i.test(u.protocol)) return '';
    const host=u.hostname.toLowerCase().replace(/^www\./,'');
    const parts=u.pathname.split('/').filter(Boolean);
    let id='';
    if(host==='youtu.be') id=parts[0]||'';
    else if(/^((m|music)\.)?youtube\.com$/.test(host)||host==='youtube-nocookie.com'){
      if(parts[0]==='watch') id=u.searchParams.get('v')||'';
      else if(['live','shorts','embed','v','e'].includes(parts[0])) id=parts[1]||'';
      else if(!parts.length) id=u.searchParams.get('v')||'';
    }
    return ID.test(id)?id:'';
  }
  window.cohesionYtIdFromLink=ytIdFromLink;

  // ── BUNNY STREAM (Nov 2026 trial) ─────────────────────────────────────────────
  // A game's video id is an 11-character YouTube id OR a Bunny Stream video GUID (8-4-4-4-12 hex). The GUID sits wherever
  // the YouTube id sits (GAME.youtubeId, angles[].youtubeId, a clip's videoId), so nothing else in the data changes; the
  // shape of the id picks the provider. Bunny plays as a plain <video> on the library's MP4 files
  // (https://<host>/<guid>/play_<quality>.mp4 — CORS-open, so a still of the frame can be drawn to a canvas).
  // window.COHESION_BUNNY = {host, quality} (quality: the first one tried; lower ones follow if it is missing).
  //
  // SEVERAL LIBRARIES (Barry, Nov 2026: one for games, one for training; Dec 2026: a third, Mayo GAA). Each Bunny library serves its files from its
  // own address, and COHESION stores only the video's id — so a video is looked for in each library in turn and the
  // one it plays from is remembered (on this device) for next time. TO ADD A LIBRARY: one line here, and the same
  // line in netlify/functions/bunnyThumb.js (and src/main.js BUNNY_HOSTS in the desktop app).
  const BUNNY_LIBS=[
    {id:'820929', host:'vz-328a2303-060.b-cdn.net', name:'Games'},
    {id:'825115', host:'vz-91e05972-2fa.b-cdn.net', name:'Training'},
    {id:'851918', host:'vz-f466905d-a71.b-cdn.net', name:'Mayo GAA'},   // Barry, 23 Dec 2026
    {id:'855996', host:'vz-ff183698-41f.b-cdn.net', name:'Library 855996'},   // Barry, 28 Dec 2026 (he gave no name; the name is not shown anywhere)
  ];
  const BUNNY=window.COHESION_BUNNY=Object.assign({host:BUNNY_LIBS[0].host, quality:'720p', libraries:BUNNY_LIBS}, window.COHESION_BUNNY||{});
  const BUNNY_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, BUNNY_Q=['1080p','720p','480p','360p','240p'];
  function isBunnyId(id){ return BUNNY_ID.test(String(id==null?'':id).trim()); }
  // a Bunny link (player.mediadelivery.net/play|embed/<library>/<guid>, iframe.mediadelivery.net/…, <zone>.b-cdn.net/<guid>/…) or the bare GUID → the GUID ('' when it is not one)
  function bunnyIdFromLink(raw){
    const s=String(raw==null?'':raw).trim(); if(!s) return '';
    if(BUNNY_ID.test(s)) return s.toLowerCase();
    let u; try{ u=new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s)?s:'https://'+s); }catch(_){ return ''; }
    // A Bunny id written as a YouTube address (…youtu.be/<bunny id>, …watch?v=<bunny id>): pages used to put a stored Bunny
    // id back into their link box that way, and it then read back as its first 11 characters — a Bunny game's main video
    // was cut short by any save (Barry, 29 Nov 2026). No real YouTube link contains a Bunny id, so it is that Bunny video.
    if(/^https?:$/i.test(u.protocol)&&/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i.test(u.hostname)){
      const g2=(u.pathname+' '+u.search).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i); return g2?g2[0].toLowerCase():''; }
    if(!/^https?:$/i.test(u.protocol)||!/(^|\.)(mediadelivery\.net|b-cdn\.net)$/i.test(u.hostname)) return '';
    const parts=u.pathname.split('/').filter(Boolean), g=parts.find(p=>BUNNY_ID.test(p));
    if(g){ // the link itself says which library the video is in (…/play/<library>/<guid>, or the library's own address): remember it
      const lib=bunnyLibs().find(l=>parts.indexOf(l.id)>=0||u.hostname.toLowerCase()===l.host); if(lib) bunnyHostSet(g, lib.host); }
    return g?g.toLowerCase():'';
  }
  // the libraries' addresses, the default first; which one a video was last found in (kept on this device)
  // (COHESION_BUNNY.host set to an address that is in no library — as the desktop tests do, and as it worked before
  //  there was a list — means "this one address only": the old single-library behaviour, exactly.)
  function bunnyLibs(){ const L=(Array.isArray(BUNNY.libraries)?BUNNY.libraries:[]).filter(l=>l&&l.host);
    if(BUNNY.host&&!L.some(l=>l.host===BUNNY.host)) return [{id:'', host:BUNNY.host}];
    return L.length?L:[{id:'', host:BUNNY.host}]; }
  let bunnyKnown=null;
  function bunnyKnownMap(){ if(!bunnyKnown){ bunnyKnown={}; try{ const o=JSON.parse(localStorage.getItem('coh_bunnyHost')||'{}'); if(o&&typeof o==='object') bunnyKnown=o; }catch(_){} } return bunnyKnown; }
  function bunnyHostOf(id){ const h=bunnyKnownMap()[String(id).toLowerCase()]; return h&&bunnyLibs().some(l=>l.host===h)?h:''; }
  function bunnyHostSet(id, host){ id=String(id).toLowerCase(); const m=bunnyKnownMap(); if(m[id]===host) return; m[id]=host;
    try{ const k=Object.keys(m); if(k.length>600) k.slice(0,k.length-600).forEach(x=>delete m[x]); localStorage.setItem('coh_bunnyHost', JSON.stringify(m)); }catch(_){} }
  // the addresses to try for a video: the one it was found in first, then the rest in the list's order
  function bunnyHosts(id){ const k=bunnyHostOf(id), all=bunnyLibs().map(l=>l.host); return k?[k].concat(all.filter(h=>h!==k)):all; }
  function bunnyQualities(){ let q=BUNNY.quality; try{ q=localStorage.getItem('coh_bunnyQ')||q; }catch(_){}
    const i=Math.max(0, BUNNY_Q.indexOf(q)); return BUNNY_Q.slice(i).concat(BUNNY_Q.slice(0,i).reverse()); }
  // (BUNNY.base — a full address in place of https://<host>: a test server playing the same files from this computer)
  function bunnyRoot(id, host){ return BUNNY.base?String(BUNNY.base).replace(/\/+$/,''):'https://'+(host||(id&&bunnyHostOf(id))||bunnyLibs()[0].host); }
  function bunnyUrl(id, q, host){ return bunnyRoot(id, host)+'/'+String(id).toLowerCase()+'/play_'+q+'.mp4'; }
  // every file to try for a video, in order: each quality in each library (the same quality in every library before a
  // lower one, so a video in the second library costs ONE miss, not one per quality). A test server (BUNNY.base): one address.
  function bunnyTries(id){ const hs=BUNNY.base?['']:bunnyHosts(id), out=[]; bunnyQualities().forEach(q=>hs.forEach(h=>out.push({q:q, host:h}))); return out; }
  window.cohesionBunnyHostOf=bunnyHostOf;
  window.cohesionIsBunnyId=isBunnyId;
  window.cohesionBunnyIdFromLink=bunnyIdFromLink;
  // any video link or id COHESION can play → its id ('' when it is neither)
  window.cohesionVideoIdFromLink=function(raw){ return bunnyIdFromLink(raw)||ytIdFromLink(raw); };
  window.cohesionVideoProvider=function(id){ return isBunnyId(id)?'bunny':ytIdFromLink(id)?'youtube':''; };
  // the picture for a game tile; the page a viewer can open the video on ('' for Bunny: there is none to send him to)
  window.cohesionVideoThumb=function(id){ return isBunnyId(id)?bunnyRoot(id)+'/'+String(id).toLowerCase()+'/thumbnail.jpg':id?'https://img.youtube.com/vi/'+id+'/hqdefault.jpg':''; };
  window.cohesionVideoWatchUrl=function(id, t){ return isBunnyId(id)||!id?'':'https://www.youtube.com/watch?v='+encodeURIComponent(id)+(t?'&t='+Math.round(t)+'s':''); };

  // ── YOUTUBE BACKUP for a Bunny video (Barry, 23 Dec 2026) ─────────────────────────────────────────────────────
  // If Bunny's credit runs out the games must still play. A game can hold, for each of its Bunny videos, the SAME FILE
  // put on YouTube (meta.videoBackups, netlify/lib/videobackup.js). This player then plays the YouTube copy in place of
  // the Bunny one — at the same times, since it is the same file — in two cases:
  //   · BY ITSELF: the Bunny video will not load (every library and quality failed, or nothing came in 15 s). That
  //     video is then taken from YouTube for the next 10 minutes in this tab, after which Bunny is tried again.
  //   · THE SWITCH: an admin has turned "play every game from its backup" on (Admin). No Bunny request is made at all.
  // The page is told nothing: it still holds the Bunny id and asks for it; only what is on screen differs (no <video>
  // element, so the tools that need the frame itself behave as they do for any YouTube game). A small label says so.
  // The list (Bunny id → YouTube id, and the switch) is one read — data 'videoBackups' — kept 5 minutes in this browser.
  const BK={map:{}, on:false, got:0, tried:0, asking:null, asked:false, failed:{}};
  const BK_KEY='coh_vbackup', BK_FRESH=5*60*1000, BK_RETRY=10*60*1000;
  try{ const o=JSON.parse(localStorage.getItem(BK_KEY)||'null'); if(o&&typeof o==='object'){ BK.map=o.map&&typeof o.map==='object'?o.map:{}; BK.on=o.on===true; BK.got=+o.t||0; } }catch(_){}
  try{ const o=JSON.parse(sessionStorage.getItem(BK_KEY+'_failed')||'null'); if(o&&typeof o==='object') BK.failed=o; }catch(_){}
  function bkSave(){ try{ localStorage.setItem(BK_KEY, JSON.stringify({t:BK.got, on:BK.on, map:BK.map})); }catch(_){} }
  function bkFresh(){ return Date.now()-BK.got<BK_FRESH; }
  function bkRecent(){ return bkFresh()||Date.now()-BK.tried<60000; }   // (a read that failed — the desktop app has none — is not asked again for a minute)
  // ask the server (at most once at a time; not again while the answer is fresh unless `force`) → a promise that never rejects
  function bkRefresh(force){
    if(BK.asking) return BK.asking;
    if(!force&&bkRecent()) return Promise.resolve(BK);
    let signed=false; try{ signed=!!sessionStorage.getItem('cohesion_auth'); }catch(_){}
    if(typeof window.cohesionRead!=='function'||!signed) return Promise.resolve(BK);
    BK.asking=Promise.resolve().then(()=>window.cohesionRead({action:'videoBackups'})).then(j=>{
      if(j&&typeof j==='object'&&j.map&&typeof j.map==='object'){ BK.map=j.map; BK.on=j.on===true; BK.got=Date.now(); bkSave(); } })
      .catch(()=>{}).then(()=>{ BK.asking=null; BK.asked=true; BK.tried=Date.now(); return BK; });
    return BK.asking;
  }
  function bkOf(id){ const y=BK.map[String(id==null?'':id).trim().toLowerCase()]; return typeof y==='string'&&/^[A-Za-z0-9_-]{11}$/.test(y)?y:''; }
  function bkFailed(id){ const t=+BK.failed[String(id).toLowerCase()]||0; return t>0&&Date.now()-t<BK_RETRY; }
  function bkMarkFailed(id){ BK.failed[String(id).toLowerCase()]=Date.now(); try{ sessionStorage.setItem(BK_KEY+'_failed', JSON.stringify(BK.failed)); }catch(_){} }
  // the YouTube id to play in place of this Bunny video right now ('' = play the Bunny video)
  function bkRoute(id){ if(!isBunnyId(id)) return ''; const y=bkOf(id); return y&&(BK.on||bkFailed(id))?y:''; }
  // the small label over the video while a backup is showing (why: 'switch' | 'failed')
  function bkNote(holder, why){
    if(!holder) return;
    let n=holder.querySelector(':scope > .coh-vbackup');
    if(!why){ if(n) n.style.display='none'; return; }
    if(!n){ n=document.createElement('div'); n.className='coh-vbackup';
      n.style.cssText='position:absolute;right:8px;top:8px;z-index:4;pointer-events:none;background:rgba(15,23,42,.82);color:#fde68a;border:1px solid rgba(253,230,138,.45);border-radius:6px;padding:4px 9px;font:700 11px \'Barlow Condensed\',Barlow,system-ui,sans-serif;letter-spacing:.8px;text-transform:uppercase;transition:opacity .6s;';
      try{ if(getComputedStyle(holder).position==='static') holder.style.position='relative'; }catch(_){}
      holder.appendChild(n); }
    n.textContent=why==='switch'?'▶ YouTube backup':'▶ YouTube backup — Bunny video not available';
    n.title='This is the same video played from YouTube. The tools that need the video frame itself are not available on it.';
    n.dataset.why=why; n.style.display='block'; n.style.opacity='1';
    clearTimeout(n._t); n._t=setTimeout(()=>{ n.style.opacity='.55'; }, 8000);
  }
  // one load request, with the Bunny id swapped for its YouTube backup (both call shapes: an object, or id + start)
  function bkArgs(a, y, rest){ return a&&typeof a==='object'?[Object.assign({}, a, {videoId:y})]:[{videoId:y, startSeconds:+rest[1]||0}]; }
  window.cohesionVideoBackupOf=bkOf;
  window.cohesionVideoBackupRefresh=bkRefresh;
  window.cohesionVideoBackupState=function(){ return {on:BK.on, known:Object.keys(BK.map).length, fresh:bkFresh(), failed:Object.keys(BK.failed).filter(bkFailed)}; };

  // a <video> on a Bunny file, in the contract (+ loadVideoById with start / end, as YouTube's). `el` is made by the caller.
  function bunnyCore(v, opts){
    let cur='', qs=[], at=null, endS=null, ended=false, want=null, loaded=false, playing=false, slow=null;
    const next=()=>{ at=qs.shift(); v.src=bunnyUrl(cur, at.q, at.host); v.load(); };
    // the video cannot be had from Bunny: the page's player may put its YouTube backup on instead (onFail → true = handled)
    const failed=()=>{ clearTimeout(slow); slow=null; const info={id:cur, t:want?want.t:(v.currentTime||0), play:want?!!want.play:playing, end:endS};
      cur=''; loaded=false; qs=[];   // (nothing of it is held: the same id asked for again is tried afresh)
      let done=false; if(opts.onFail) try{ done=opts.onFail(info)===true; }catch(_){}
      if(!done&&opts.onError) try{ opts.onError({data:'bunny', target:api}); }catch(_){} };
    const fire=d=>{ if(opts.onStateChange) try{ opts.onStateChange({data:d, target:api}); }catch(_){} };
    v.crossOrigin='anonymous'; v.controls=true; v.playsInline=true; v.setAttribute('playsinline',''); v.preload='metadata';
    v.addEventListener('playing',()=>{ ended=false; playing=true; fire(1); });
    v.addEventListener('pause',()=>{ playing=false; if(!ended&&!v.seeking) fire(2); });
    v.addEventListener('waiting',()=>fire(3));
    v.addEventListener('ended',()=>{ ended=true; fire(0); });
    v.addEventListener('loadedmetadata',()=>{ loaded=true; clearTimeout(slow); slow=null; if(at&&at.host) bunnyHostSet(cur, at.host);   // found: this is the video's library
      if(want){ const w=want; want=null; try{ v.currentTime=w.t; }catch(_){} if(w.play) v.play().catch(()=>{}); } });
    v.addEventListener('error',()=>{ if(qs.length){ const t=v.currentTime||0, play=!v.paused; if(!want) want={t:t, play:play}; loaded=false; next(); }   // not there: the next library, then the next quality
      else if(cur) failed(); });
    setInterval(()=>{ if(endS!=null&&!v.paused&&!ended&&v.currentTime>=endS){ ended=true; v.pause(); fire(0); } }, 80);   // the clip's end, as YouTube's endSeconds
    const src=(id, t, play)=>{ id=String(id).toLowerCase();
      if(id===cur&&loaded){ try{ v.currentTime=t; }catch(_){} if(play) v.play().catch(()=>{}); return; }
      cur=id; loaded=false; want={t:t, play:play}; qs=bunnyTries(id); next();
      clearTimeout(slow); slow=bkOf(id)?setTimeout(()=>{ if(cur===id&&!loaded){ failed(); try{ v.removeAttribute('src'); v.load(); }catch(_){} } }, BUNNY.slowMs||15000):null; };
    const api={
      getCurrentTime:()=>want&&!loaded?want.t:(v.currentTime||0),
      getDuration:()=>isFinite(v.duration)?v.duration:0,
      seekTo:t=>{ t=Math.max(0,+t||0); if(!loaded){ if(want) want.t=t; else want={t:t, play:false}; return; } try{ v.currentTime=t; }catch(_){} if(ended){ ended=false; v.play().catch(()=>{}); } },
      playVideo:()=>{ ended=false; if(!loaded&&want){ want.play=true; return; } v.play().catch(()=>{}); },
      pauseVideo:()=>{ if(!loaded&&want) want.play=false; v.pause(); },
      getPlayerState:()=>!cur?-1:ended?0:v.paused?2:1,
      setPlaybackRate:r=>{ v.playbackRate=r; },
      loadVideoById:a=>{ a=a||{}; endS=a.endSeconds!=null?+a.endSeconds:null; ended=false; fire(3); src(a.videoId, Math.max(0,+a.startSeconds||0), true); },
      cueVideoById:a=>{ a=a||{}; endS=null; ended=false; src(a.videoId, Math.max(0,+a.startSeconds||0), false); },
      stop:()=>{ try{ v.pause(); }catch(_){} endS=null; clearTimeout(slow); slow=null; if(!loaded){ qs=[]; cur=''; try{ v.removeAttribute('src'); v.load(); }catch(_){} } },
      _el:v, _bunny:true
    };
    return api;
  }
  const CONTRACT=['getCurrentTime','getDuration','seekTo','playVideo','pauseVideo','getPlayerState','setPlaybackRate'];
  // The player a page holds can play BOTH: `host` is the YouTube player (or null until one is needed), the Bunny <video>
  // sits where it sits and only one of them shows. The page's object keeps its identity; its contract methods follow
  // whichever is showing. A YouTube-only page never reaches any of this beyond the loadVideoById check.
  function bunnyVideoEl(){ const v=document.createElement('video'); v.style.cssText='width:100%;height:100%;background:#000;object-fit:contain;display:block;'; return v; }
  function hybridOverYT(p, opts){
    // p = the YT.Player the page already holds: give it a Bunny side, made on the first Bunny clip
    const yt={}; CONTRACT.concat(['loadVideoById','cueVideoById']).forEach(k=>{ if(typeof p[k]==='function') yt[k]=p[k].bind(p); });
    let b=null, on=false, seq=0;
    const frame=()=>{ try{ return p.getIframe(); }catch(_){ return null; } };
    const holder=()=>{ const f=frame(); return f&&f.parentNode; };
    // the Bunny video will not load: its YouTube backup, from the same moment (asking the server first if this browser has no list yet)
    const o2=Object.assign({}, opts, {onFail:function(info){ const mine=seq;
      const go=y=>{ if(mine!==seq) return; bkMarkFailed(info.id); show(false); bkNote(holder(), 'failed');
        const a={videoId:y, startSeconds:Math.max(0,+info.t||0)}; if(info.end!=null) a.endSeconds=info.end;
        (info.play||!yt.cueVideoById?yt.loadVideoById:yt.cueVideoById)(a); };
      const y=bkOf(info.id); if(y){ go(y); return true; }
      if(BK.asked&&bkRecent()) return false;
      bkRefresh(true).then(()=>{ if(mine!==seq) return; const y2=bkOf(info.id); if(y2) go(y2); else if(opts.onError) try{ opts.onError({data:'bunny', target:p}); }catch(_){} });
      return true; }});
    const show=bunny=>{ const f=frame(); if(!f) return;
      if(bunny&&!b){ const v=bunnyVideoEl(), cs=getComputedStyle(f);
        if(cs.position==='absolute'||cs.position==='fixed'){ v.style.position=cs.position; v.style.left=cs.left; v.style.top=cs.top; v.style.width=cs.width; v.style.height=cs.height; }
        f.parentNode.insertBefore(v, f.nextSibling); b=bunnyCore(v, o2); }
      if(bunny){ if(f.style.display!=='none'){ f._cohDisp=f.style.display; f.style.display='none'; } b._el.style.display='block'; p._el=b._el; try{ yt.pauseVideo(); }catch(_){} }
      else{ if(b){ b.stop(); b._el.style.display='none'; } f.style.display=f._cohDisp||''; delete p._el; }
      on=bunny; };
    CONTRACT.forEach(k=>{ p[k]=function(){ return (on&&b?b[k]:yt[k]).apply(null, arguments); }; });
    ['loadVideoById','cueVideoById'].forEach(k=>{ p[k]=function(a){ const id=a&&typeof a==='object'?a.videoId:a;
      seq++; const alt=bkRoute(id);
      if(isBunnyId(id)&&!alt){ bkNote(holder(), ''); show(true); return b[k](typeof a==='object'?a:{videoId:a, startSeconds:arguments[1]}); }
      if(on) show(false);
      bkNote(holder(), alt?(BK.on?'switch':'failed'):'');
      return yt[k].apply(null, alt?bkArgs(a, alt, arguments):arguments); }; });
    if(opts._bkStart) bkNote(holder(), opts._bkStart);   // the page's first video was already a backup (cohesionCreatePlayer)
    return p;
  }
  function hybridBunnyFirst(opts){
    // the page starts on a Bunny video: the <video> is built in the mount; a YouTube player joins it only if a YouTube id is loaded later
    const mount=document.getElementById(opts.mount); if(!mount) return null;
    mount.innerHTML=''; const v=bunnyVideoEl(); mount.appendChild(v);
    let yt=null, ytWait=null, ytBuilding=false, on='bunny', seq=0;
    const api={_el:v, _bunny:true};
    const b=bunnyCore(v, Object.assign({}, opts, {onFail:function(info){ const mine=seq;
      const go=y=>{ if(mine!==seq) return; bkMarkFailed(info.id); bkNote(mount, 'failed');
        const a={videoId:y, startSeconds:Math.max(0,+info.t||0)}; if(info.end!=null) a.endSeconds=info.end;
        toYT(info.play?'loadVideoById':'cueVideoById', [a]); };
      const y=bkOf(info.id); if(y){ go(y); return true; }
      if(BK.asked&&bkRecent()) return false;
      bkRefresh(true).then(()=>{ if(mine!==seq) return; const y2=bkOf(info.id); if(y2) go(y2); else if(opts.onError) try{ opts.onError({data:'bunny', target:api}); }catch(_){} });
      return true; }}));
    const act=()=>on==='yt'&&yt?yt:b;
    CONTRACT.forEach(k=>{ api[k]=function(){ const t=act(); return t[k].apply(t, arguments); }; });
    const toYT=(k, args)=>{ b.stop(); v.style.display='none'; on='yt'; delete api._el;
      if(yt){ const f=yt.getIframe&&yt.getIframe(); if(f) f.style.display=''; return yt[k].apply(yt, args); }
      ytWait=[k, args]; if(ytBuilding) return; ytBuilding=true;
      const d=document.createElement('div'); d.style.cssText='width:100%;height:100%;'; mount.appendChild(d);
      withYT(function(){ const ev={ onReady:function(e){ yt=e.target; const f=yt.getIframe&&yt.getIframe(); if(f){ f.style.width='100%'; f.style.height='100%'; if(on!=='yt') f.style.display='none'; }
          const w=ytWait; ytWait=null; if(on==='yt'&&w) yt[w[0]].apply(yt, w[1]); } };
        if(opts.onStateChange) ev.onStateChange=function(e){ if(on==='yt') opts.onStateChange(e); };
        if(opts.onError) ev.onError=opts.onError;
        new YT.Player(d, {playerVars:opts.playerVars||{rel:0,modestbranding:1,enablejsapi:1,origin:window.location.origin}, events:ev}); }); };
    ['loadVideoById','cueVideoById'].forEach(k=>{ api[k]=function(a){ const id=a&&typeof a==='object'?a.videoId:a;
      seq++; const alt=bkRoute(id);
      bkNote(mount, alt?(BK.on?'switch':'failed'):'');
      if(alt) return toYT(k, bkArgs(a, alt, arguments));
      if(!isBunnyId(id)) return toYT(k, arguments);
      if(on==='yt'){ try{ if(yt){ yt.pauseVideo(); const f=yt.getIframe&&yt.getIframe(); if(f) f.style.display='none'; } }catch(_){} ytWait=null; on='bunny'; v.style.display='block'; api._el=v; }
      return b[k](a); }; });
    const start=opts.playerVars&&+opts.playerVars.start||0;
    b.cueVideoById({videoId:opts.videoId, startSeconds:start});
    setTimeout(()=>{ if(opts.onReady) opts.onReady(api); },0);
    return api;
  }

  // ── A CAMERA WITH NO FOOTAGE YET ("pre-roll") ────────────────────────────────────────────────────────────────
  // An extra camera may have started recording after the session did (Barry, Nov 2026: Hi-Behind began 03:51 in). Its
  // start time is then NEGATIVE, and the pages ask this player for a negative time. The player answers with a black
  // screen and a countdown, keeps the clock running (play / pause / speed / seeking all work), and starts the video by
  // itself when the clock reaches 0. To the page it is simply a video whose time is below zero for a while.
  // Works the same over YouTube, Bunny Stream and a local file: it wraps the object the page holds.
  function prerollFor(opts){
    const rawState=opts.onStateChange, rawReady=opts.onReady;
    let pre=null, rate=1, timer=null, ov=null, P=null, o={};
    const now=()=>(window.performance&&performance.now?performance.now():Date.now());
    const emit=d=>{ if(rawState) try{ rawState({data:d, target:P}); }catch(_){} };
    const mmss=s=>{ s=Math.max(0,Math.ceil(s)); return Math.floor(s/60)+':'+String(s%60).padStart(2,'0'); };
    const elOf=()=>{ try{ return (P&&P._el)||(P&&P.getIframe&&P.getIframe())||document.getElementById(opts.mount); }catch(_){ return document.getElementById(opts.mount); } };
    const paint=()=>{ if(!ov||!pre) return; const t=ov.querySelector('.coh-pre-t'); if(t) t.textContent=pre.ended?'':'Starts in '+mmss(-pre.t)+(pre.playing?'':' — paused'); };
    const show=()=>{ const el=elOf(), par=el&&el.parentNode; if(!par) return;
      if(!ov){ ov=document.createElement('div'); ov.className='coh-preroll';
        ov.style.cssText='position:absolute;inset:0;z-index:3;background:#000;color:#cbd5e1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center;padding:16px;font:600 15px Barlow,system-ui,sans-serif;';
        ov.innerHTML='<div style="font-size:26px;line-height:1;">🎥</div><div>No footage from this camera yet</div><div class="coh-pre-t" style="font:700 20px \'Barlow Condensed\',Barlow,sans-serif;letter-spacing:.5px;color:#fff;"></div>';
        ov.addEventListener('click',()=>{ if(!pre) return; if(pre.playing) P.pauseVideo(); else P.playVideo(); }); }
      if(ov.parentNode!==par){ try{ if(getComputedStyle(par).position==='static') par.style.position='relative'; }catch(_){} par.appendChild(ov); }
      ov.style.display='flex'; paint(); };
    const hide=()=>{ if(ov) ov.style.display='none'; };
    const tick=()=>{ if(!pre){ clearInterval(timer); timer=null; return; }
      const n=now(); if(pre.playing&&!pre.ended) pre.t+=(n-pre.last)/1000*rate; pre.last=n;
      const end=pre.pend&&pre.pend.endSeconds!=null?+pre.pend.endSeconds:null;
      if(end!=null&&end<=0&&pre.t>=end&&!pre.ended){ pre.t=end; pre.ended=true; pre.playing=false; paint(); emit(0); return; }   // a clip that ends before the footage begins
      if(pre.t>=0&&!pre.ended){ leave(0); return; }
      paint(); };
    const enter=(t, playing, pend)=>{ pre={t:t, playing:!!playing, pend:pend||null, last:now(), ended:false}; show(); if(!timer) timer=setInterval(tick, 100); emit(playing?1:2); };
    // out of the black stretch, to time `t` of the video (>= 0): the video takes over, playing or paused as the clock was
    const leave=t=>{ const was=pre; pre=null; hide(); t=Math.max(0,+t||0);
      if(was.pend){ const a={videoId:was.pend.videoId, startSeconds:t}; if(was.pend.endSeconds!=null) a.endSeconds=was.pend.endSeconds;
        if(was.playing||!o.cueVideoById) o.loadVideoById(a); else o.cueVideoById(a); }
      else { o.seekTo(t, true); if(was.playing) o.playVideo(); else o.pauseVideo(); } };
    function attach(p){
      if(!p||p.__cohPre) return p; p.__cohPre=true; P=p;
      ['getCurrentTime','seekTo','playVideo','pauseVideo','getPlayerState','setPlaybackRate','loadVideoById','cueVideoById','stop'].forEach(k=>{ if(typeof p[k]==='function') o[k]=p[k].bind(p); });
      p.getCurrentTime=function(){ return pre?pre.t:o.getCurrentTime(); };
      p.getPlayerState=function(){ return pre?(pre.ended?0:pre.playing?1:2):o.getPlayerState(); };
      p.playVideo=function(){ if(pre){ if(pre.ended) return; pre.playing=true; pre.last=now(); paint(); emit(1); return; } return o.playVideo(); };
      p.pauseVideo=function(){ if(pre){ pre.playing=false; paint(); emit(2); return; } return o.pauseVideo(); };
      p.setPlaybackRate=function(r){ rate=+r>0?+r:1; return o.setPlaybackRate?o.setPlaybackRate(r):undefined; };
      p.seekTo=function(t){ t=+t||0;
        if(t<0){ if(pre){ pre.t=t; pre.last=now(); pre.ended=false; paint(); return; }
          let playing=false; try{ playing=o.getPlayerState()===1; }catch(_){}
          enter(t, playing, null); try{ o.pauseVideo(); }catch(_){} return; }
        if(pre){ leave(t); return; }
        return o.seekTo.apply(null, arguments); };
      const loader=(k, playing)=>function(a){ const st=a&&typeof a==='object'?+a.startSeconds:NaN;
        if(st<0){ enter(st, playing, {videoId:a.videoId, endSeconds:a.endSeconds});
          try{ (o.cueVideoById||o.loadVideoById)({videoId:a.videoId, startSeconds:0}); }catch(_){} try{ o.pauseVideo(); }catch(_){}   // the video gets ready behind the black screen
          return; }
        if(pre){ pre=null; hide(); }
        return o[k].apply(null, arguments); };
      if(o.loadVideoById) p.loadVideoById=loader('loadVideoById', true);
      if(o.cueVideoById) p.cueVideoById=loader('cueVideoById', false);
      if(o.stop) p.stop=function(){ if(pre){ pre=null; hide(); } return o.stop(); };
      p._preroll=()=>!!pre;
      return p;
    }
    const o2=Object.assign({}, opts);
    // while the screen is black the video underneath is being parked / got ready: its own play-state news is not the page's
    if(rawState) o2.onStateChange=function(e){ if(pre) return; return rawState.apply(this, arguments); };
    o2.onReady=function(p){ attach(p); if(rawReady) return rawReady.apply(this, arguments); };
    return {opts:o2, attach:attach};
  }
  window.cohesionCreatePlayer=function(opts){
    const PR=prerollFor(opts||{}); opts=PR.opts;
    if(opts.provider==='file') return PR.attach(fileAdapter(opts));
    // (a Bunny page with no fresh backup list waits for it, 1.5 s at most: with the admins' switch on, no Bunny request is made)
    if(isBunnyId(opts.videoId)&&!bkRecent()&&!opts._bkWaited){ const o=Object.assign({}, opts, {_bkWaited:true}); let done=false;
      const go=()=>{ if(done) return; done=true; build(o); }; setTimeout(go, 1500); bkRefresh().then(go); return undefined; }
    bkRefresh();
    return build(opts);
   function build(opts){
    if(isBunnyId(opts.videoId)){ const alt=bkRoute(opts.videoId);
      if(!alt){ hybridBunnyFirst(opts); return undefined; }   // (the page takes it in onReady, as YouTube's)
      opts=Object.assign({}, opts, {videoId:alt, _bkStart:BK.on?'switch':'failed'}); }   // its backup: a YouTube player from the start
    // default: youtube
    withYT(function(){
      let p=null;
      const events={
        // p is assigned right after construction; ev.target covers the
        // (theoretical) synchronous-onReady case so the adapter is never null
        onReady:function(ev){ const pl=p||(ev&&ev.target)||null; if(pl) try{ hybridOverYT(pl, opts); }catch(_){} if(opts.onReady) opts.onReady(pl, ev); }
      };
      if(opts.onStateChange) events.onStateChange=opts.onStateChange;
      if(opts.onError) events.onError=opts.onError;
      const cfg={
        playerVars:opts.playerVars||{rel:0,modestbranding:1,enablejsapi:1,origin:window.location.origin},
        events:events
      };
      if(opts.videoId) cfg.videoId=opts.videoId;
      p=new YT.Player(opts.mount, cfg);
    });
    return undefined;   // youtube constructs asynchronously — take it in onReady
   }
  };
})();
if(typeof module!=='undefined'&&module.exports&&typeof window!=='undefined') module.exports={cohesionYtIdFromLink:window.cohesionYtIdFromLink};
