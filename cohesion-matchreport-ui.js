/* COHESION — the MATCH REPORT, built from a game in Analysis › Match Reports (Barry, 12 Dec 2026). Admins and analysts.
 *
 * The pages are cohesion-matchreport.js (cover · possession · attack & shooting); page 2 is the coaches' dashboard SPLITS
 * page in its light look, taken from coach.html itself so the two can never disagree. Each page is turned into a picture
 * here, in the browser: the page's own HTML + CSS + fonts go into an SVG <foreignObject>, which is drawn on a canvas.
 * From the canvases: one PNG per page and one PDF (jsPDF, A4 landscape).
 *
 * THE COVER: teams, competition, venue and date start from the game and can be typed over; a crest follows the team name;
 * a picture can be added. These change the COVER AND PAGE HEADINGS ONLY — never a figure. They are kept in THIS browser
 * (localStorage, per game): nothing is written to the database.
 *
 *   cohMrpUI.open({game, bundle:{meta, events}, opener, teams:[], comps:[], venues:[], crest:name=>src|null,
 *                  coachUrl:id=>url, save:(blob, name)=>{}, zip:files=>Uint8Array, stem:'file-name-stem'})
 */
(function(root){
  'use strict';
  // SHARPNESS (21 Dec 2026): a page is laid out 1754 × 1240 and drawn at PAGE_SCALE — 3508 × 2480, A4 at 300 dots per inch (it was
  // drawn at 1, 150 dpi, and the splits page's small figures came out soft). The splits picture is taken wide enough (SPL_W × SPL_SCALE
  // = 3520) that the page shows it at its own size or smaller instead of enlarging it.
  var W=1754, H=1240, PAGE_SCALE=2, SPL_W=1600, SPL_SCALE=2.2, SPL_FIT=.625;
  var FONT_URLS=['https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=Barlow:wght@400;500;600;700;800&display=swap'];
  var esc=function(s){ return String(s==null?'':s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
  var sleep=function(ms){ return new Promise(function(r){ setTimeout(r, ms); }); };
  var M=null;   // the open window

  // ── fonts: the two Barlow families as data: URLs, so the picture carries its own letters ─────────────────────────
  var FONTS=null;
  function b64(buf){ var u=new Uint8Array(buf), s='', i; for(i=0;i<u.length;i+=0x8000) s+=String.fromCharCode.apply(null, u.subarray(i, i+0x8000)); return btoa(s); }
  function fontsCss(){ if(FONTS) return FONTS;
    FONTS=(async function(){ var out='';
      for(var k=0;k<FONT_URLS.length;k++){ var css=await (await fetch(FONT_URLS[k])).text(), re=/\/\*\s*([a-z-]+)\s*\*\/\s*(@font-face\s*\{[^}]*\})/g, m, blocks=[];
        while((m=re.exec(css))) if(m[1]==='latin'||m[1]==='latin-ext') blocks.push(m[2]);
        if(!blocks.length) blocks=css.match(/@font-face\s*\{[^}]*\}/g)||[];
        for(var i=0;i<blocks.length;i++){ var b=blocks[i], u=/url\((https:[^)]+)\)/.exec(b); if(!u) continue;
          var buf=await (await fetch(u[1])).arrayBuffer(); out+=b.replace(u[1], 'data:font/woff2;base64,'+b64(buf))+'\n'; } }
      return out; })().catch(function(e){ FONTS=null; throw e; });
    return FONTS; }
  // a picture as a data: URL — fetched; if the browser will not fetch it, loaded as an image and redrawn
  function viaImage(src){ return new Promise(function(res, rej){ var im=new Image(); im.crossOrigin='anonymous';
    im.onload=function(){ try{ var cv=document.createElement('canvas'); cv.width=im.naturalWidth; cv.height=im.naturalHeight; cv.getContext('2d').drawImage(im, 0, 0); res(cv.toDataURL('image/png')); }catch(e){ rej(e); } };
    im.onerror=function(){ rej(new Error('could not load')); }; im.src=src; }); }
  function dataUrl(src){ if(!src) return Promise.resolve(''); if(/^data:/.test(src)) return Promise.resolve(src); return dataUrl0(src).catch(function(){ return viaImage(src); }); }
  function dataUrl0(src){
    return fetch(src).then(function(r){ if(!r.ok) throw new Error('HTTP '+r.status); return r.blob(); }).then(function(b){ return new Promise(function(res, rej){ var f=new FileReader(); f.onload=function(){ res(String(f.result)); }; f.onerror=rej; f.readAsDataURL(b); }); }); }

  // ── a piece of a page (well-formed XHTML) → a canvas ─────────────────────────────────────────────────────────────
  function xhtml(html){ var d=document.implementation.createHTMLDocument(''), X=new XMLSerializer(); d.body.innerHTML=html; return [].map.call(d.body.childNodes, function(n){ return X.serializeToString(n); }).join(''); }
  function xesc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  async function draw(inner, w, h, scale){ scale=scale||1;
    // The enlargement is done INSIDE the page (a scaled wrapper), not by the SVG's viewBox: Safari does not apply a viewBox to
    // positioned or clipped HTML in a foreignObject, so the page was drawn at its small size in the top-left quarter of the sheet
    // (Barry's PDF of 21 Dec 2026). Checked in Safari's engine and in Chrome.
    var SW=Math.round(w*scale), SH=Math.round(h*scale);
    var svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+SW+'" height="'+SH+'"><foreignObject x="0" y="0" width="'+SW+'" height="'+SH+'">'
      +(scale===1?inner:'<div xmlns="http://www.w3.org/1999/xhtml" style="width:'+w+'px;height:'+h+'px;overflow:hidden;transform:scale('+scale+');transform-origin:0 0">'+inner+'</div>')+'</foreignObject></svg>';
    var img=new Image(); img.decoding='sync';
    await new Promise(function(res, rej){ img.onload=res; img.onerror=function(){ rej(new Error('This browser could not draw the page')); }; img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg); });
    try{ if(img.decode) await img.decode(); }catch(_){ }
    var cv=document.createElement('canvas'); cv.width=Math.round(w*scale); cv.height=Math.round(h*scale); var cx=cv.getContext('2d');
    cx.drawImage(img, 0, 0); await sleep(60); cx.clearRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0);   // a second pass: pictures inside the page are sometimes not ready on the first
    cv.toDataURL('image/png').slice(0, 30);   // throws here, not later, if the browser will not let the picture be read
    return cv; }
  async function drawPage(html, fonts){ return draw('<div xmlns="http://www.w3.org/1999/xhtml"><style>'+xesc(fonts+root.cohMatchReport.css())+'</style>'+xhtml(html)+'</div>', W, H, PAGE_SCALE); }

  // ── page 2: the coaches' dashboard SPLITS page, light look, from coach.html itself ───────────────────────────────
  // columns nothing was tagged for in this game are taken out (every split shows "–"), with the gap beside an emptied group
  function dropEmptyCols(table){ var rows=[].filter.call(table.querySelectorAll('tr[data-row]'), function(r){ return r.dataset.row!=='kosum'&&r.dataset.row!=='targets'; }); if(!rows.length) return [];
    var n=rows[0].children.length, sp=[], empty=[], c;
    for(c=0;c<n;c++){ sp[c]=rows[0].children[c].classList.contains('sp'); empty[c]=!sp[c]&&c>0&&rows.every(function(r){ var td=r.children[c]; return td&&td.textContent.trim()==='–'; }); }
    if(!empty.some(Boolean)) return [];
    var gone=empty.slice(), start=1;   // a group whose every column went: its spacer goes too
    for(c=1;c<=n;c++){ if(c===n||sp[c]){ var all=true; for(var i=start;i<c;i++) if(!empty[i]) all=false; if(all&&c>start){ if(c<n) gone[c]=true; else if(start-1>0) gone[start-1]=true; } start=c+1; } }
    var names=[], hdr=table.querySelectorAll('tr')[2];
    if(hdr){ var at=0; [].forEach.call(hdr.children, function(th){ var s=th.colSpan||1; if(s===1&&empty[at]) names.push(th.innerHTML.replace(/<br\s*\/?>/gi,' ').replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim()); at+=s; }); }
    var cut=function(cells){ var at=0; [].slice.call(cells).forEach(function(el){ var s=el.colSpan||el.span||1, keep=0; for(var i=at;i<at+s;i++) if(!gone[i]) keep++; at+=s; if(!keep) el.remove(); else if(keep!==s){ if('colSpan' in el) el.colSpan=keep; else el.span=keep; } }); };
    [].forEach.call(table.querySelectorAll('tr'), function(tr){ cut(tr.children); }); var cg=table.querySelector('colgroup'); if(cg) cut(cg.children);
    return names; }
  // cut the empty margin off a picture, so what is on it can be shown as large as the page allows
  function edgeColour(d, w, h){ var n={}, best='', top=0; for(var y=3;y<h;y+=5){ [3, w-4].forEach(function(x){ var i=(y*w+x)*4; if(d[i+3]<250) return; var k=d[i]+','+d[i+1]+','+d[i+2]; n[k]=(n[k]||0)+1; if(n[k]>top){ top=n[k]; best=k; } }); }
    return best?best.split(',').map(Number):[d[0], d[1], d[2]]; }
  function trim(cv){ try{ var w=cv.width, h=cv.height, d=cv.getContext('2d').getImageData(0, 0, w, h).data, b=edgeColour(d, w, h), x0=w, y0=h, x1=-1, y1=-1;
      for(var y=0;y<h;y+=2){ var o=y*w*4; for(var x=0;x<w;x+=2){ var i=o+x*4; if(Math.abs(d[i]-b[0])+Math.abs(d[i+1]-b[1])+Math.abs(d[i+2]-b[2])>36){ if(x<x0) x0=x; if(x>x1) x1=x; if(y<y0) y0=y; if(y>y1) y1=y; } } }
      if(x1<0) return cv; var pad=10; x0=Math.max(0, x0-pad); y0=Math.max(0, y0-pad); x1=Math.min(w, x1+pad+2); y1=Math.min(h, y1+pad+2);
      if((x1-x0)>w*.97&&(y1-y0)>h*.97) return cv;
      var out=document.createElement('canvas'); out.width=x1-x0; out.height=y1-y0; var g=out.getContext('2d'); g.fillStyle='rgb('+b.join(',')+')'; g.fillRect(0, 0, out.width, out.height); g.drawImage(cv, -x0, -y0); out._bg='rgb('+b.join(',')+')'; return out;
    }catch(_){ return cv; } }
  async function splitsPicture(url, fonts, tick){ var fr=document.createElement('iframe'); fr.setAttribute('aria-hidden','true'); fr.tabIndex=-1;
    fr.style.cssText='position:fixed;left:-20000px;top:0;width:'+SPL_W+'px;height:900px;border:0;visibility:hidden;pointer-events:none'; fr.src=url; document.body.appendChild(fr);
    try{ var t0=Date.now(), doc=null, ok=false;
      while(Date.now()-t0<30000){ await sleep(250); try{ doc=fr.contentDocument; }catch(_){ doc=null; } if(!doc||!doc.getElementById) continue; var msg=doc.getElementById('msg'), tbl=doc.getElementById('tbl');
        if(msg&&tbl&&msg.style.display==='none'&&tbl.querySelectorAll('tr[data-row]').length>3){ ok=true; break; }
        if(msg&&/not found|could not|no access|sign in/i.test(msg.textContent||'')&&Date.now()-t0>4000) throw new Error('the coaches’ dashboard said: '+msg.textContent.trim()); if(tick) tick(); }
      if(!ok) throw new Error('the coaches’ dashboard did not load in time');
      try{ fr.contentWindow.eval('TAB="splits";showTab()'); }catch(_){ }
      doc.documentElement.dataset.skin='bright'; var top=doc.querySelector('.top'); if(top) top.style.display='none'; await sleep(350);
      var stage=doc.getElementById('stage'), pane=doc.getElementById('pSplits'), foot=doc.getElementById('foot'), sr=stage.getBoundingClientRect(), k=sr.width/SPL_W||1;
      var css0=[].map.call(doc.querySelectorAll('style'), function(s){ return s.textContent; }).join('\n'), dropped=[];
      var shoot=async function(scale, more){ var h=Math.ceil((pane.getBoundingClientRect().bottom-sr.top)/k)+(foot?34:10);
        var clone=stage.cloneNode(true); [].forEach.call(clone.querySelectorAll('.top,#msg,#warn,#pShoot,#pKo,#pTo,#pSrc,#pSheets,script'), function(n){ n.remove(); });
        dropped=dropEmptyCols(clone.querySelector('#tbl'));
        var extra='html,body{width:'+SPL_W+'px!important;height:'+h+'px!important;overflow:hidden!important;margin:0!important}#stage{transform:none!important;left:0!important;top:0!important;height:'+h+'px!important}.new{animation:none!important}.nlist{overflow:hidden!important}.now{display:none!important}.nrow.on{background:#fff!important}';
        var inner='<html xmlns="http://www.w3.org/1999/xhtml" data-skin="bright" data-theme="dark"><head><style>'+xesc(fonts+css0+extra+(more||''))+'</style></head><body>'+new XMLSerializer().serializeToString(clone)+'</body></html>';
        return trim(await draw(inner, SPL_W, h, scale)); };
      // the dashboard is made for a wide screen and the page is squarer: a small first picture shows how much of the page's height
      // it would leave empty, and the table's rows are then given that much more height
      var more='';
      try{ var small=await shoot(.5), rows=doc.getElementById('tbl').querySelectorAll('tr').length, spare=small.width*SPL_FIT-small.height, add=Math.max(0, Math.min(9, (spare/.5)*(SPL_W*.5/small.width)/(rows*2)));
        if(add>=.5){ more='#tbl td,#tbl th{padding-top:calc('+add.toFixed(2)+'px + 3px)!important;padding-bottom:calc('+add.toFixed(2)+'px + 3px)!important}#tbl th.kob{padding:0!important}#tbl th.kob .kobar{padding:'+(4+add).toFixed(2)+'px 4px!important}';
          var st=doc.createElement('style'); st.textContent=more; doc.head.appendChild(st); await sleep(150); more=''; css0+='\n'+st.textContent; } }catch(_){ }
      return {canvas:await shoot(SPL_SCALE), dropped:dropped};
    } finally { fr.remove(); } }

  // ── what is kept in this browser ─────────────────────────────────────────────────────────────────────────────────
  var FIELDS=['home','away','competition','venue','date','footer','focus'];
  function stored(id){ var o={}; try{ o=JSON.parse(localStorage.getItem('coh_mrp_'+id)||'{}')||{}; }catch(_){ o={}; } try{ o.image=localStorage.getItem('coh_mrp_img_'+id)||''; }catch(_){ o.image=''; } return o; }
  function keep(id, c){ var o={}; FIELDS.forEach(function(k){ if(c[k]!=null) o[k]=c[k]; }); try{ localStorage.setItem('coh_mrp_'+id, JSON.stringify(o)); }catch(_){ }
    try{ if(c.image) localStorage.setItem('coh_mrp_img_'+id, c.image); else localStorage.removeItem('coh_mrp_img_'+id); return true; }catch(_){ try{ localStorage.removeItem('coh_mrp_img_'+id); }catch(__){ } return false; } }
  // a chosen picture, made no bigger than the cover needs (so it fits in the browser's own store)
  function shrink(file){ return new Promise(function(res, rej){ var u=URL.createObjectURL(file), im=new Image();
    im.onload=function(){ var k=Math.min(1, 1500/Math.max(im.naturalWidth, im.naturalHeight)), cv=document.createElement('canvas'); cv.width=Math.round(im.naturalWidth*k); cv.height=Math.round(im.naturalHeight*k);
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u); res(cv.toDataURL('image/jpeg', .86)); };
    im.onerror=function(){ URL.revokeObjectURL(u); rej(new Error('That file is not a picture this browser can read')); }; im.src=u; }); }

  // ── the window ───────────────────────────────────────────────────────────────────────────────────────────────────
  function css(){ if(document.getElementById('mrpCss')) return; var st=document.createElement('style'); st.id='mrpCss'; st.textContent=[
    '.mrp-body{display:grid;grid-template-columns:300px minmax(0,1fr);gap:14px;align-items:start}.mrp-form{position:sticky;top:0;display:flex;flex-direction:column;gap:9px;background:var(--panel);border:1px solid var(--border);border-radius:10px;padding:12px}',
    '.mrp-form h4{margin:0;font:700 14px "Barlow Condensed",sans-serif;letter-spacing:.1em;color:var(--t2);text-transform:uppercase}.mrp-form label{display:flex;flex-direction:column;gap:3px;font:700 10px "Barlow Condensed",sans-serif;letter-spacing:.12em;color:var(--t3);text-transform:uppercase}',
    '.mrp-form input[type=text],.mrp-form input[type=date],.mrp-form select{background:var(--card);border:1px solid var(--border);border-radius:7px;color:var(--t1);font:600 14px Barlow,sans-serif;padding:7px 9px;width:100%;text-transform:none;letter-spacing:0}',
    '.mrp-form .row{display:flex;gap:6px;flex-wrap:wrap}.mrp-form button{background:var(--card);border:1px solid var(--border);border-radius:7px;color:var(--t1);font:700 12px "Barlow Condensed",sans-serif;letter-spacing:.06em;padding:7px 10px;cursor:pointer;text-transform:uppercase}',
    '.mrp-form p{margin:0;font:500 12px Barlow,sans-serif;color:var(--t3);line-height:1.35}.mrp-form p.warn{color:var(--amber)}',
    '.mrp-pages{display:flex;flex-direction:column;gap:14px;min-width:0}.mrp-pg{position:relative;background:#000;border-radius:6px;overflow:hidden}.mrp-pg canvas,.mrp-pg img{display:block;width:100%;height:auto}',
    '.mrp-pg .cap{position:absolute;left:8px;top:8px;display:flex;gap:6px;align-items:center}.mrp-pg .cap span{background:rgba(0,0,0,.7);color:#fff;font:700 12px "Barlow Condensed",sans-serif;letter-spacing:.08em;padding:4px 9px;border-radius:5px;text-transform:uppercase}',
    '.mrp-pg .cap button{background:rgba(0,0,0,.7);border:1px solid rgba(255,255,255,.4);color:#fff;font:700 12px "Barlow Condensed",sans-serif;letter-spacing:.08em;padding:3px 9px;border-radius:5px;cursor:pointer}',
    '.mrp-wait{padding:40px 12px;text-align:center;color:var(--t2);font:600 14px Barlow,sans-serif}',
    '@media (max-width:900px){.mrp-body{grid-template-columns:1fr}.mrp-form{position:static}}'
  ].join('\n'); document.head.appendChild(st); }
  function close(){ var m=M; if(!m) return; M=null; document.removeEventListener('keydown', m.onKey, true); m.el.remove(); document.body.classList.remove('mr-lock'); try{ if(m.o.opener&&m.o.opener.isConnected) m.o.opener.focus(); }catch(_){ } }
  function say(t, warn){ if(!M) return; var x=M.el.querySelector('.mr-mmsg'); if(x){ x.textContent=t||''; x.style.color=warn?'var(--amber)':''; } }
  function coverNow(m){ var c={}; FIELDS.forEach(function(k){ c[k]=m.cover[k]; }); c.image=m.cover.image||''; c.homeCrest=m.crests[m.cover.home]||''; c.awayCrest=m.crests[m.cover.away]||''; return c; }
  async function crestFor(m, name){ if(name in m.crests) return; var src=null; try{ src=m.o.crest?m.o.crest(name):null; }catch(_){ src=null; } m.crests[name]='';
    if(src){ try{ m.crests[name]=await dataUrl(src); }catch(_){ m.noCrest[name]=1; } } }
  async function build(m){ var seq=++m.seq, box=m.el.querySelector('.mrp-pages'); m.busy=true; buttons(m);
    try{ say('Building the pages…');
      var fonts=''; try{ fonts=await fontsCss(); }catch(_){ m.noFonts=true; }
      await crestFor(m, m.cover.home); await crestFor(m, m.cover.away); if(seq!==m.seq) return;
      if(m.splits===undefined){ m.splits=null;
        if(m.o.coachUrl){ say('Building the pages… fetching the splits page from the coaches’ dashboard'); try{ m.splitsErr=''; m.splits=await splitsPicture(m.o.coachUrl(m.o.game.id, m.cover.focus==='away'?'away':'home'), fonts); }catch(e){ m.splitsErr=String(e&&e.message||e); } } }
      if(seq!==m.seq||M!==m) return;
      var fc=m.cover.focus==='away'?'away':'home', R=m.R=m.Rs[fc]||(m.Rs[fc]=root.cohMatchReport.model(m.o.bundle.events, m.o.bundle.meta, {focus:fc}));
      var P=root.cohMatchReport.pages(R, coverNow(m), {splitsHtml:m.splits?'<img src="'+m.splits.canvas.toDataURL('image/png')+'" alt=""'+(m.splits.canvas._bg?' style="background:'+m.splits.canvas._bg+'"':'')+'>':''}), out=[];
      for(var i=0;i<P.length;i++){ say('Building the pages… '+(i+1)+' of '+P.length); out.push({key:P[i].key, title:P[i].title, canvas:await drawPage(P[i].html, fonts)}); if(seq!==m.seq||M!==m) return; }
      m.pages=out; box.innerHTML=''; out.forEach(function(p, i){ var d=document.createElement('div'); d.className='mrp-pg'; d.dataset.page=p.key; d.appendChild(p.canvas);
        var cap=document.createElement('div'); cap.className='cap'; cap.innerHTML='<span>'+(i+1)+' · '+esc(p.title)+'</span><button type="button" data-png="'+i+'" title="Download this page as an image">PNG</button>'; d.appendChild(cap); box.appendChild(d); });
      var notes=[];
      if(m.splitsErr) notes.push('The splits page could not be added ('+m.splitsErr+') — the report has '+out.length+' pages.');
      if(m.splits&&m.splits.dropped.length) notes.push('Left out of the splits page, not tagged in this game: '+m.splits.dropped.join(', ')+'.');
      if(m.noFonts) notes.push('The report’s fonts could not be fetched, so a stand-in font is used — check the connection and open the report again.');
      var nc=[m.cover.home, m.cover.away].filter(function(n){ return !m.crests[n]; }); if(nc.length) notes.push('No crest found for '+nc.join(' or ')+' — its initials are shown.');
      if(m.imgNotKept) notes.push('The cover picture is too big to keep in this browser: it is used now, but will need choosing again next time.');
      say(''); m.el.querySelector('.mrp-note').textContent=notes.join(' ');
    }catch(e){ if(M===m){ box.innerHTML='<div class="mrp-wait">The report could not be built: '+esc(e&&e.message||e)+'</div>'; say('', false); m.pages=null; } }
    finally{ if(seq===m.seq){ m.busy=false; buttons(m); } } }
  function buttons(m){ if(M!==m) return; [].forEach.call(m.el.querySelectorAll('.mr-mft button[data-m]'), function(b){ if(b.dataset.m!=='close') b.disabled=m.busy||!m.pages; }); }
  function stemOf(m){ return (m.o.stem||'match')+'_report'; }
  function blobOf(cv, type, q){ return new Promise(function(res, rej){ cv.toBlob(function(b){ b?res(b):rej(new Error('Could not create the image')); }, type, q); }); }
  async function act(m, a){ if(!m.pages) return; var names=m.pages.map(function(p, i){ return stemOf(m)+'_'+(i+1)+'_'+p.key+'.png'; });
    try{
      if(a==='pdf'){ var NS=root.jspdf||{}; if(!NS.jsPDF){ say('PDF library not loaded — check your connection and reload.', true); return; }
        var doc=new NS.jsPDF({orientation:'landscape', unit:'mm', format:'a4', compress:true});
        m.pages.forEach(function(p, i){ if(i) doc.addPage('a4', 'landscape'); doc.addImage(p.canvas.toDataURL('image/jpeg', .95), 'JPEG', 0, 0, 297, 210, undefined, 'FAST'); });
        m.o.save(doc.output('blob'), stemOf(m)+'.pdf'); say('PDF downloaded: '+m.pages.length+' pages.'); }
      else if(a==='pngs'){ var files=[]; for(var i=0;i<m.pages.length;i++) files.push({name:names[i], data:new Uint8Array(await (await blobOf(m.pages[i].canvas, 'image/png')).arrayBuffer())});
        m.o.save(new Blob([m.o.zip(files)], {type:'application/zip'}), stemOf(m)+'_images.zip'); say('Images downloaded: one ZIP with '+files.length+' PNG pages.'); }
      else if(/^png:/.test(a)){ var k=+a.slice(4); m.o.save(await blobOf(m.pages[k].canvas, 'image/png'), names[k]); say('Page '+(k+1)+' downloaded.'); }
    }catch(e){ say('Could not make the download: '+(e&&e.message||e), true); } }
  function open(o){ if(M) close(); css(); if(!root.cohMatchReport) throw new Error('cohesion-matchreport.js is not loaded');
    var g=o.game||{}, meta=o.bundle.meta||g, st=stored(g.id), cover={}, focus0=o.focus==='away'?'away':'home', UPn=function(s){ return String(s||'').trim().toUpperCase(); };
    // the first team on every page is the team of focus, so the game's details are read with that team first
    var baseFor=function(f){ var b=root.cohMatchReport.coverOf(root.cohMatchReport.metaFor(meta, f), {}); b.focus=f; return b; };
    var base=baseFor(st.focus==='away'||st.focus==='home'?st.focus:focus0);
    FIELDS.forEach(function(k){ cover[k]=st[k]!=null?st[k]:(base[k]||''); }); cover.image=st.image||'';
    // names kept the other way round (from before the team of focus went first, or typed over to swap the teams) are put back with their teams
    if(UPn(cover.home)===UPn(base.away)&&UPn(cover.away)===UPn(base.home)&&UPn(base.home)!==UPn(base.away)){ var sw=cover.home; cover.home=cover.away; cover.away=sw; }
    var el=document.createElement('div'); el.className='mr-modal'; el.setAttribute('role','dialog'); el.setAttribute('aria-modal','true'); el.setAttribute('aria-label','Match report');
    var dl=function(id, list){ return '<datalist id="'+id+'">'+(list||[]).map(function(v){ return '<option value="'+esc(v)+'">'; }).join('')+'</datalist>'; };
    var inp=function(k, label, list, type){ return '<label>'+label+'<input type="'+(type||'text')+'" data-f="'+k+'" value="'+esc(cover[k])+'"'+(list?' list="'+list+'"':'')+' autocomplete="off"></label>'; };
    el.innerHTML='<div class="mr-mcard mp"><div class="mr-mhd"><div class="mr-mt"><b>MATCH REPORT</b><span></span></div><button type="button" class="mr-mx" data-m="close" aria-label="Close">×</button></div>'
      +'<div class="mr-mbody"><div class="mrp-body"><div class="mrp-form"><h4>Team of focus</h4><label>The report is for<select data-f="focus"><option value="home"></option><option value="away"></option></select></label><p>The cover takes this team’s colours, and page 2 (the splits) is read from this team’s side.</p><h4>Cover</h4>'+inp('home', 'First team (the team of focus)', 'mrpTeams')+inp('away', 'Second team', 'mrpTeams')+inp('competition', 'Competition', 'mrpComps')+inp('venue', 'Venue', 'mrpVenues')+inp('date', 'Date', null, 'date')+inp('footer', 'Line at the foot of each page')
      +'<label>Cover picture<input type="file" data-f="image" accept="image/*" style="font:500 12px Barlow,sans-serif;color:var(--t2)"></label><div class="row"><button type="button" data-do="noimg">Remove picture</button><button type="button" data-do="reset">Back to the game’s details</button></div>'
      +'<p>The cover details change the cover and the page headings only — never a figure. All of this is kept in this browser, for this game.</p><p class="warn mrp-note"></p>'+dl('mrpTeams', o.teams)+dl('mrpComps', o.comps)+dl('mrpVenues', o.venues)+'</div>'
      +'<div class="mrp-pages"><div class="mrp-wait"><div class="mr-spin" style="margin:0 auto 12px"></div>Building the pages…</div></div></div></div>'
      +'<div class="mr-mft"><button type="button" class="primary" data-m="pdf" disabled>Download PDF</button><button type="button" data-m="pngs" disabled>Download images (PNG, one per page)</button><div class="mr-mmsg" role="status"></div></div></div>';
    el.querySelector('.mr-mt span').textContent=(g.title||((g.homeTeam||'?')+' v '+(g.awayTeam||'?')))+(g.date?' · '+g.date:'');
    var fsel=el.querySelector('select[data-f=focus]'), fnames=function(){ var aw=cover.focus==='away'; fsel.options[0].textContent=(aw?cover.away:cover.home)||'Home team'; fsel.options[1].textContent=(aw?cover.home:cover.away)||'Away team'; }; cover.focus=base.focus; fsel.value=cover.focus; fnames();
    var m=M={el:el, o:o, cover:cover, base:base, Rs:{}, crests:{}, noCrest:{}, seq:0, pages:null, splits:undefined, busy:false, t:0};
    m.onKey=function(ev){ if(ev.key==='Escape'){ ev.preventDefault(); ev.stopPropagation(); close(); } };
    var later=function(){ clearTimeout(m.t); m.t=setTimeout(function(){ if(M===m) build(m); }, 450); };
    el.addEventListener('click', function(ev){ var t=ev.target; if(t===el){ close(); return; } var b=t.closest('button'); if(!b) return;
      if(b.dataset.m==='close') close(); else if(b.dataset.m) act(m, b.dataset.m); else if(b.dataset.png!=null) act(m, 'png:'+b.dataset.png);
      else if(b.dataset.do==='noimg'){ m.cover.image=''; m.imgNotKept=false; keep(g.id, m.cover); el.querySelector('input[type=file]').value=''; later(); }
      else if(b.dataset.do==='reset'){ var was=m.cover.focus, base=baseFor(focus0); FIELDS.forEach(function(k){ m.cover[k]=base[k]||''; var i=el.querySelector('[data-f="'+k+'"]'); if(i) i.value=m.cover[k]; }); if(was!==m.cover.focus) m.splits=undefined; fnames(); keep(g.id, m.cover); later(); } });
    el.addEventListener('input', function(ev){ var t=ev.target, k=t.dataset&&t.dataset.f; if(!k||k==='image') return; if(k==='focus'&&t.value!==m.cover.focus){ m.splits=undefined; var x=m.cover.home; m.cover.home=m.cover.away; m.cover.away=x; el.querySelector('input[data-f=home]').value=m.cover.home; el.querySelector('input[data-f=away]').value=m.cover.away; }
      m.cover[k]=t.value; if(k==='home'||k==='away'||k==='focus') fnames(); keep(g.id, m.cover); later(); });
    el.addEventListener('change', async function(ev){ var t=ev.target; if(!t.dataset||t.dataset.f!=='image'||!t.files||!t.files[0]) return;
      try{ m.cover.image=await shrink(t.files[0]); m.imgNotKept=!keep(g.id, m.cover); later(); }catch(e){ say(String(e&&e.message||e), true); } });
    document.addEventListener('keydown', m.onKey, true); document.body.appendChild(el); document.body.classList.add('mr-lock'); try{ el.querySelector('.mr-mx').focus(); }catch(_){ }
    build(m); return m; }

  root.cohMrpUI={open:open, close:close, dropEmptyCols:dropEmptyCols, isOpen:function(){ return !!M; }, _m:function(){ return M; }};
})(typeof window!=='undefined'?window:globalThis);
