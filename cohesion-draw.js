/* COHESION — ✏ Draw from any clip player (Barry, 24 Dec 2026).
 *
 * The Dashboard, the Analysis clip window, the players' "My last game" page and Code Room each have a ✏ Draw button
 * under the clip. It freezes the video where it is, lays the drawing tools over the picture (the same favourites row
 * as Playlists — kept with the account — and the rest behind More) and, on Save, asks which playlist (the one used
 * last first, or a new one), puts the clip there and pins the drawing to that moment as the person's own. Nobody
 * leaves the page they are on. The drawing itself is the same engine and the same stored shapes as Playlists
 * (cohesion-tele.js; the server whitelists them), so it can be opened and changed there afterwards.
 *
 * The name tag offers the game's players (team sheet first) to pick from, or a typed name.
 *
 * NOT here (they need the Playlists page: a still of the frame, the pitch line-up): magnifier, distance, pitch
 * line-up, mark players, team styles, choosing favourites. Open the clip in Playlists to carry on with those.
 *
 *   cohesionDraw.open({
 *     box,                 // the positioned element the video sits in (the overlay is put inside it)
 *     player,              // () => the page's player (getCurrentTime, pauseVideo; _el / getIframe() for its place)
 *     clip,                // (t) => {videoId, gameId, gameTitle, driveT, start, end, label, code, player, eventId?, angle?}
 *                          //        for the moment t on the camera on screen, or a string saying why there is none
 *     videoEl,             // optional: () => the video's element, where the player cannot say (its mount)
 *     fetch,               // payload => the playlists function's answer (the page's own signed-in helper)
 *     section,             // () => the section a NEW playlist belongs to
 *     onClose })           // optional
 *   cohesionDraw.isOpen()
 */
(function () {
  'use strict';
  const IC = {
    select:'<path d="M6 3.5l12 7.2-5.3 1.2L10 18z"/>',
    free:'<path d="M3.5 16.5c2.5-5 4.6-8.4 6.6-6.2s1.6 6.3 4 4.8 3-6.3 6.4-7.6"/>',
    line:'<path d="M5 19L19 5"/>',
    arrow:'<path d="M5 19L18 6M10.5 5.5H18.5V13.5"/>',
    darrow:'<path d="M5 19l2-2M9.5 14.5l2-2M14 10l4-4M11 5.5h7.5V13"/>',
    carrow:'<path d="M4 19.5C5 11 10 7 18.5 6.5M14 3l4.6 3.6-3.7 4.6"/>',
    rect:'<rect x="4" y="6" width="16" height="12" rx="1.6"/>',
    ellipse:'<ellipse cx="12" cy="12" rx="8.5" ry="6"/>',
    poly:'<path d="M12 3.5l8.3 6.2-3.2 9.8H6.9L3.7 9.7z"/>',
    pen:'<path d="M12 2.8l5.6 8.3L12 21.2 6.4 11.1z"/><circle cx="12" cy="11.6" r="1.4"/><path d="M12 13v8"/>',
    spot:'<ellipse cx="12" cy="18.2" rx="8.2" ry="2.9"/><ellipse cx="12" cy="18.2" rx="4.4" ry="1.4"/><path d="M5.5 16.6L8.2 4h7.6l2.7 12.6" opacity=".55"/>',
    tag:'<rect x="8.5" y="3" width="12.5" height="7.5" rx="3.75"/><circle cx="12.3" cy="6.75" r="1.6"/><path d="M11 10.5L5 19"/><circle cx="4.8" cy="19.3" r="1.7"/>',
    focus:'<rect x="2.5" y="4" width="19" height="16" rx="2.5" opacity=".45"/><ellipse cx="12" cy="12" rx="5.2" ry="4.2"/>',
    link:'<circle cx="5" cy="17" r="2.1"/><circle cx="11.5" cy="5.5" r="2.1"/><circle cx="19" cy="14.5" r="2.1"/><path d="M6.1 15.2l4.3-7.8M13.3 6.9l4.3 5.9M7 16.6l10-1.7"/>',
    text:'<path d="M5 7V4.5h14V7M12 4.5v15M9 19.5h6"/>',
    undo:'<path d="M9 5L4 10l5 5"/><path d="M4 10h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    redo:'<path d="M15 5l5 5-5 5"/><path d="M20 10H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    del:'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    clear:'<circle cx="12" cy="12" r="8.5"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7"/>',
    beam:'<path d="M8 18.5L10 4h4l2 14.5"/><ellipse cx="12" cy="18.5" rx="5.2" ry="1.9"/>',
    ring:'<ellipse cx="12" cy="15" rx="9" ry="4.2"/><path d="M6.6 15.9a5.4 2.3 0 0 0 4.2 1.4M13.2 17.3a5.4 2.3 0 0 0 4.2-1.4M17.4 14.1a5.4 2.3 0 0 0-4.2-1.4M10.8 12.7a5.4 2.3 0 0 0-4.2 1.4"/>',
    mark:'<path d="M12 13.5L7 5h10z"/><circle cx="12" cy="19" r="2.4"/>'
  };
  const ico = n => '<svg viewBox="0 0 24 24" aria-hidden="true">' + (IC[n] || '') + '</svg>';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // the tools this bar has: [id, short name, what it does]
  const TOOLS = [['select', 'Select', 'click a shape, drag it or its handles'], ['arrow', 'Arrow', 'a run or a pass'], ['carrow', 'Curved', 'a run — drag its round handle to bend it'], ['darrow', 'Dashed', 'a pass'],
    ['line', 'Line', ''], ['free', 'Freehand', 'draw freely'], ['ring', 'Ring', 'click a player (drag to size)'], ['spot', 'Spotlight', 'click a player (drag to size)'], ['mark', 'Marker', 'click over each player'],
    ['tag', 'Name tag', 'click a player, type the name'], ['link', 'Link', 'click each player; click the first again to close'], ['text', 'Text', 'click to place; double-click to edit'],
    ['rect', 'Box', ''], ['ellipse', 'Ellipse', ''], ['poly', 'Polygon', 'click each corner; click the first point to close'], ['pen', 'Pen', 'click = corner, click-and-drag = curve'], ['focus', 'Focus', 'drag around the area to keep bright']];
  const NAME = {}, TIP = {}; TOOLS.forEach(t => { NAME[t[0]] = t[1]; TIP[t[0]] = t[1] + (t[2] ? ' — ' + t[2] : ''); });
  const FAV_DEF = ['select', 'arrow', 'carrow', 'ring', 'spot', 'tag', 'text'];
  const COLS = ['#ffd600', '#ff5252', '#4fc3f7', '#69f0ae', '#ff9100', '#b388ff', '#ffffff', '#0b0d12'];
  const LAST_KEY = 'coh_draw_last_pl';
  let S = null;     // the open drawing: {o, root, svg, ed, t, clip, tool, color, w, more, busy}
  let favs = null, favsAsked = false;

  function css() {
    if (document.getElementById('cdwCss')) return;
    const st = document.createElement('style'); st.id = 'cdwCss';
    st.textContent = `
.cdw{position:absolute!important;z-index:70;overflow:visible;font-family:Barlow,sans-serif;touch-action:none;}
.cdw svg.cdw-svg{position:absolute;display:block;cursor:crosshair;}
.cdw-bar{position:absolute;top:6px;left:50%;transform:translateX(-50%);display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:3px 0;max-width:calc(100% - 12px);width:max-content;background:rgba(10,12,18,.95);border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:4px 5px;box-shadow:0 12px 34px rgba(0,0,0,.55);z-index:2;}
.cdw-grp{display:flex;align-items:center;gap:2px;padding:0 5px;border-right:1px solid rgba(255,255,255,.1);} .cdw-grp:last-child{border-right:none;}
.cdw-bar:not(.more) .cdw-grp[data-more]{display:none;}
.cdw-t{min-width:30px;height:30px;border-radius:8px;border:1px solid transparent;background:transparent;color:#e6e7ee;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 3px;gap:1px;position:relative;flex:none;}
.cdw-t svg{width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;pointer-events:none;}
.cdw-t:hover{background:rgba(255,255,255,.09);} .cdw-t.on{background:#4fc3f7;color:#04121b;} .cdw-t:disabled{opacity:.3;cursor:default;}
.cdw-t.fav{min-width:42px;height:38px;} .cdw-t .nm{font:700 9.5px 'Barlow Condensed',sans-serif;letter-spacing:.3px;line-height:1;white-space:nowrap;}
.cdw-t .mo{font-size:17px;line-height:19px;height:19px;} .cdw-t .wl{display:block;width:16px;border-radius:3px;background:currentColor;}
.cdw-t .ts{font:800 11px 'Barlow Condensed',sans-serif;padding:1px 4px;border-radius:3px;}
.cdw-sw{width:18px;height:18px;border-radius:50%;cursor:pointer;border:1.5px solid rgba(255,255,255,.28);box-sizing:border-box;flex:none;margin:0 1px;padding:0;position:relative;}
.cdw-sw.on{box-shadow:0 0 0 2px #0a0c12,0 0 0 4px #fff;} .cdw-sw.auto::after{content:'';position:absolute;inset:3px;border-radius:50%;border:1.5px dashed rgba(0,0,0,.55);}
.cdw-act{position:absolute;left:50%;bottom:8px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;max-width:calc(100% - 12px);background:rgba(10,12,18,.95);border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:6px 8px;box-shadow:0 12px 34px rgba(0,0,0,.55);z-index:2;}
.cdw-who{font:800 11px 'Barlow Condensed',sans-serif;letter-spacing:.8px;text-transform:uppercase;color:#fff;white-space:nowrap;}
.cdw-act input{flex:1;min-width:120px;width:230px;padding:7px 9px;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:#171922;color:#fff;font:500 13px Barlow,sans-serif;outline:none;}
.cdw-b{padding:7px 12px;border-radius:8px;font:700 12px 'Barlow Condensed',sans-serif;letter-spacing:.5px;cursor:pointer;border:1px solid rgba(255,255,255,.22);background:#1c1f2a;color:#fff;white-space:nowrap;}
.cdw-b.go{background:#2e9d4f;border-color:#2e9d4f;} .cdw-b:disabled{opacity:.5;cursor:default;}
.cdw-txt{position:absolute;z-index:3;display:none;padding:3px 6px;border-radius:5px;border:1.5px solid #4fc3f7;background:#0a0c12;color:#fff;font-weight:700;font-family:Barlow,sans-serif;outline:none;}
.cdw-tp{position:absolute;z-index:4;flex-direction:column;background:rgba(10,12,18,.97);border:1px solid rgba(255,255,255,.16);border-radius:10px;box-shadow:0 12px 34px rgba(0,0,0,.6);overflow:hidden;}
.cdw-tpt{display:flex;gap:4px;padding:6px;border-bottom:1px solid rgba(255,255,255,.1);} .cdw-tpt input{flex:1;min-width:0;padding:6px 8px;border-radius:7px;border:1px solid rgba(255,255,255,.18);background:#171922;color:#fff;font:500 13px Barlow,sans-serif;outline:none;}
.cdw-tpx{border:none;background:transparent;color:#aab;cursor:pointer;font-size:13px;padding:0 6px;}
.cdw-tpl{overflow-y:auto;flex:1;min-height:0;} .cdw-tph{padding:6px 10px 3px;font:800 10px 'Barlow Condensed',sans-serif;letter-spacing:.8px;text-transform:uppercase;color:#8a8fa3;}
.cdw-tpi{padding:6px 10px;font:500 13px Barlow,sans-serif;color:#e6e7ee;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;} .cdw-tpi b{display:inline-block;min-width:22px;color:#8a8fa3;font-weight:700;}
.cdw-tpi:hover,.cdw-tpi.on{background:rgba(79,195,247,.22);color:#fff;}
.cdw-toast{position:absolute;left:50%;bottom:10px;transform:translateX(-50%);z-index:71;background:rgba(10,12,18,.95);color:#fff;border:1px solid rgba(255,255,255,.16);border-radius:10px;padding:8px 12px;font:600 12.5px Barlow,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.5);max-width:calc(100% - 16px);text-align:center;}
.cdw-toast a{color:#4fc3f7;font-weight:700;margin-left:8px;white-space:nowrap;}
.cdw.small .cdw-who,.cdw.small .cdw-act input{display:none;} .cdw.small .cdw-t.fav{min-width:36px;height:34px;} .cdw.small .cdw-t.fav .nm{font-size:8.5px;}
.cdw.small .cdw-bar{flex-wrap:nowrap;overflow-x:auto;justify-content:flex-start;scrollbar-width:none;} .cdw.small .cdw-bar.more{flex-wrap:wrap;overflow:visible;}
.coh-draw-btn{white-space:nowrap;}`;
    document.head.appendChild(st);
  }

  // where the picture is: the player's own element inside the box, and the 16:9 picture inside that
  function place() {
    if (!S) return;
    const box = S.o.box, p = S.o.player && S.o.player(); let el = null;
    try { el = (p && p._el) || (p && p.getIframe && p.getIframe()) || null; } catch (_) { el = null; }
    if (!el || !box.contains(el)) { el = typeof S.o.videoEl === 'function' ? S.o.videoEl() : S.o.videoEl; if (!el || !box.contains(el)) el = box; }
    const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
    const W = r.width || b.width, H = r.height || b.height;
    S.root.style.right = 'auto'; S.root.style.bottom = 'auto';        // (some pages stretch every child of the video box)
    S.root.style.left = (r.left - b.left + box.scrollLeft) + 'px'; S.root.style.top = (r.top - b.top + box.scrollTop) + 'px'; S.root.style.width = W + 'px'; S.root.style.height = H + 'px';
    const cw = Math.min(W, H * 16 / 9), ch = cw * 9 / 16;
    S.svg.style.left = ((W - cw) / 2) + 'px'; S.svg.style.top = ((H - ch) / 2) + 'px';
    S.svg.setAttribute('width', Math.round(cw)); S.svg.setAttribute('height', Math.round(ch)); S.svg.style.width = Math.round(cw) + 'px'; S.svg.style.height = Math.round(ch) + 'px';
    S.root.classList.toggle('small', W < 620);
    if (S.ed) S.ed.render();
  }

  function favList() { const a = (favs || FAV_DEF).filter(t => NAME[t]); return a.length ? a : FAV_DEF; }
  function loadFavs() {
    try { const a = JSON.parse(localStorage.getItem('coh_tele_favs') || 'null'); if (Array.isArray(a) && a.length) favs = a; } catch (_) {}
    if (favsAsked || !S) return; favsAsked = true;
    Promise.resolve().then(() => S.o.fetch({ action: 'teleFavs' })).then(j => { if (j && Array.isArray(j.favs) && j.favs.length) { favs = j.favs; try { localStorage.setItem('coh_tele_favs', JSON.stringify(favs)); } catch (_) {} if (S) bar(); } }).catch(() => { favsAsked = false; });
  }

  function bar() {
    if (!S) return;
    const b = (attrs, inner, tip, cls) => '<button type="button" class="cdw-t' + (cls ? ' ' + cls : '') + '" ' + attrs + ' title="' + esc(tip) + '" aria-label="' + esc(tip) + '">' + inner + '</button>';
    const fl = favList(), row = fl.concat(NAME[S.tool] && !fl.includes(S.tool) ? [S.tool] : []);
    let h = '<div class="cdw-grp">' + row.map(t => b('data-tool="' + t + '"', ico(t) + '<span class="nm">' + esc(NAME[t]) + '</span>', TIP[t], 'fav')).join('')
      + b('data-more-btn="1" aria-expanded="' + (S.more ? 'true' : 'false') + '"', '<span class="mo">⋯</span><span class="nm">More</span>', 'More tools', 'fav') + '</div>';
    h += '<div class="cdw-grp" data-opts="1" style="display:none"></div>';
    h += '<div class="cdw-grp" data-more="1">' + TOOLS.filter(t => !fl.includes(t[0])).map(t => b('data-tool="' + t[0] + '" data-pick="1"', ico(t[0]), TIP[t[0]])).join('') + '</div>';
    h += '<div class="cdw-grp">' + [null].concat(COLS).map(c => c ? '<button type="button" class="cdw-sw" data-c="' + c + '" style="background:' + c + '" title="Colour" aria-label="Colour ' + c + '"></button>'
      : '<button type="button" class="cdw-sw auto" data-c="" style="background:#4fc3f7" title="Your own colour in the playlist" aria-label="Your own colour in the playlist"></button>').join('') + '</div>';
    h += '<div class="cdw-grp">' + [2, 4, 7].map(w => b('data-w="' + w + '"', '<span class="wl" style="height:' + w * 0.7 + 'px"></span>', { 2: 'Thin', 4: 'Medium', 7: 'Thick' }[w])).join('') + '</div>';
    h += '<div class="cdw-grp">' + b('data-do="undo"', ico('undo'), 'Undo (⌘Z)') + b('data-do="redo"', ico('redo'), 'Redo (⇧⌘Z)') + b('data-do="del"', ico('del'), 'Delete the selected shape (⌫)') + b('data-do="clear"', ico('clear'), 'Clear the whole drawing') + '</div>';
    S.bar.innerHTML = h; S.bar.classList.toggle('more', !!S.more);
    paint();
  }
  function paint() {
    if (!S) return; const B = S.bar, ed = S.ed;
    B.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('on', x.dataset.tool === S.tool));
    B.querySelectorAll('[data-w]').forEach(x => x.classList.toggle('on', +x.dataset.w === S.w));
    B.querySelectorAll('.cdw-sw').forEach(x => x.classList.toggle('on', (x.dataset.c || null) === (S.color || null)));
    const mb = B.querySelector('[data-more-btn]'); if (mb) mb.classList.toggle('on', !!S.more);
    const q = k => B.querySelector('[data-do="' + k + '"]');
    if (ed) { const es = ed.state(); if (q('undo')) q('undo').disabled = !es.canUndo; if (q('redo')) q('redo').disabled = !es.canRedo; if (q('del')) q('del').disabled = !ed.selected(); if (q('clear')) q('clear').disabled = !ed.shapes().length; }
    // the options of the tool in hand: the text looks, the spotlight's beam
    const og = B.querySelector('[data-opts]'), sel = ed && ed.selected(), kind = (sel && sel.type) || S.tool;
    if (og) {
      if (kind === 'text') { og.style.display = ''; og.innerHTML = ['plain', 'dark', 'box'].map(ts => '<button type="button" class="cdw-t' + (S.textStyle === ts ? ' on' : '') + '" data-ts="' + ts + '" title="Text: ' + { plain: 'plain with shadow', dark: 'dark box', box: 'colour box' }[ts] + '"><span class="ts" style="' + (ts === 'plain' ? 'color:#fff;text-shadow:0 1px 3px #000;' : ts === 'dark' ? 'background:#0a0c12;color:#fff;border:1px solid #444;' : 'background:#4fc3f7;color:#06121a;') + '">Aa</span></button>').join(''); }
      else if (kind === 'spot') { og.style.display = ''; og.innerHTML = '<button type="button" class="cdw-t' + (S.beam ? ' on' : '') + '" data-beam="1" title="Spotlight light beam on / off">' + ico('beam') + '</button>'; }
      else { og.style.display = 'none'; og.innerHTML = ''; }
    }
    const sv = S.root.querySelector('.cdw-save'); if (sv) sv.disabled = !!S.busy;
  }
  function setTool(t) { if (!S || !NAME[t]) return; S.tool = t; S.ed.setTool(t); }
  function barClick(e) {
    if (!S || S.busy) return; const x = e.target.closest('button'); if (!x) return; const d = x.dataset, ed = S.ed;
    if (d.moreBtn) { S.more = !S.more; bar(); return; }
    if (d.tool) { setTool(d.tool); if (d.pick) S.more = false; bar(); return; }
    if (d.c !== undefined && x.classList.contains('cdw-sw')) { S.color = d.c || null; ed.set('color', S.color); paint(); return; }
    if (d.w) { S.w = +d.w; ed.set('w', S.w); paint(); return; }
    if (d.ts) { S.textStyle = d.ts; ed.set('textStyle', d.ts); if (!(ed.selected() && ed.selected().type === 'text')) setTool('text'); bar(); return; }
    if (d.beam) { S.beam = !S.beam; ed.set('beam', S.beam); paint(); return; }
    if (d.do === 'undo') ed.undo(); else if (d.do === 'redo') ed.redo(); else if (d.do === 'del') ed.del(); else if (d.do === 'clear') ed.clear();
    paint();
  }

  // the text label editor: an input over the label
  function editText(o) {
    const inp = S.txt, sv = S.svg; if (!inp) return o.done(null);
    inp.style.display = 'block'; inp.style.left = (parseFloat(sv.style.left) + o.box.x) + 'px'; inp.style.top = (parseFloat(sv.style.top) + o.box.y) + 'px';
    inp.style.fontSize = Math.max(13, Math.round(o.box.fs)) + 'px'; inp.style.width = Math.max(140, o.box.w + 40) + 'px';
    inp.value = o.isNew ? '' : (o.shape.text || ''); inp.placeholder = 'Type the label…';
    let done = false; const fin = v => { if (done) return; done = true; inp.style.display = 'none'; inp._key = null; inp.onblur = null; o.done(v); paint(); };
    inp._key = e => { if (e.key === 'Enter') { e.preventDefault(); fin(inp.value); } else if (e.key === 'Escape') { e.preventDefault(); fin(o.isNew ? null : o.shape.text); } };
    inp.onblur = () => fin(inp.value);
    setTimeout(() => { inp.focus(); inp.select(); }, 0);
  }
  // The name tag: the game's players (team sheet first, as in Playlists) to pick from, filtered as he types; a name that
  // is not on the list can still be typed and used (Barry, 24 Dec 2026).
  const SHEETS = new Map();     // gameId → Promise<[{team, players:[{name, no?}]}]>
  function sheetOf(s) {
    const g = String(s.clip.gameId);
    if (!SHEETS.has(g)) SHEETS.set(g, Promise.resolve().then(() => s.o.fetch({ action: 'players', gameId: g })).then(j => (j && j.teams) || []).catch(() => { SHEETS.delete(g); return []; }));
    return SHEETS.get(g);
  }
  let TP = null;
  function tpClose(v) { const t = TP; TP = null; if (!t) return; t.el.style.display = 'none'; t.resolve(v); }
  function tpDraw() {
    if (!TP) return; const inp = TP.el.querySelector('input'), raw = inp.value.trim(), q = raw.toLowerCase(), rows = [];
    TP.teams.forEach(T => (T.players || []).forEach(p => { if (!q || String(p.name).toLowerCase().includes(q) || (p.no != null && String(p.no) === q)) rows.push({ team: T.team, name: p.name, no: p.no }); }));
    if (raw && !rows.some(r => String(r.name).toLowerCase() === q)) rows.push({ team: '', name: raw.slice(0, 60), free: true });
    TP.rows = rows; TP.i = Math.max(0, Math.min(TP.i, rows.length - 1));
    let last = null;
    TP.el.querySelector('.cdw-tpl').innerHTML = rows.length ? rows.slice(0, 80).map((r, i) => { const hd = !r.free && r.team !== last ? '<div class="cdw-tph">' + esc(r.team) + '</div>' : ''; last = r.team;
      return hd + '<div class="cdw-tpi' + (i === TP.i ? ' on' : '') + '" data-i="' + i + '">' + (r.free ? 'Use “' + esc(r.name) + '”' : (r.no != null ? '<b>' + esc(r.no) + '</b>' : '') + esc(r.name)) + '</div>'; }).join('')
      : '<div class="cdw-tph">' + (TP.loading ? 'Loading players…' : 'No names for this game yet — type one') + '</div>';
    const on = TP.el.querySelector('.cdw-tpi.on'); if (on && on.scrollIntoView) on.scrollIntoView({ block: 'nearest' });
  }
  function pickPlayer(at) {
    return new Promise(resolve => {
      const s = S; if (!s) return resolve(null);
      tpClose(null);
      const el = s.root.querySelector('.cdw-tp'), rr = s.root.getBoundingClientRect(), inp = el.querySelector('input');
      TP = { el, resolve, teams: [], rows: [], i: 0, loading: true };
      el.style.display = 'flex';
      const w = Math.min(250, rr.width - 16), h = Math.min(280, rr.height - 16); el.style.width = w + 'px'; el.style.maxHeight = h + 'px';
      el.style.left = Math.max(8, Math.min(rr.width - w - 8, (at && at.clientX != null ? at.clientX - rr.left : rr.width / 2) + 12)) + 'px';
      el.style.top = Math.max(8, Math.min(rr.height - h - 8, (at && at.clientY != null ? at.clientY - rr.top : rr.height / 2) - 20)) + 'px';
      inp.value = ''; tpDraw(); setTimeout(() => inp.focus(), 0);
      const me = TP; sheetOf(s).then(teams => { if (TP !== me) return; TP.teams = teams; TP.loading = false; tpDraw(); });
    });
  }
  function tpWire(el) {
    const inp = el.querySelector('input');
    inp.addEventListener('input', () => { if (TP) { TP.i = 0; tpDraw(); } });
    el._key = e => { if (!TP) return;        // (called by the key guard below: it stops the event before it gets here)
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); TP.i = Math.max(0, Math.min(TP.rows.length - 1, TP.i + (e.key === 'ArrowDown' ? 1 : -1))); tpDraw(); }
      else if (e.key === 'Enter') { e.preventDefault(); const r = TP.rows[TP.i]; tpClose(r && r.name ? { name: r.name, team: r.team } : null); }
      else if (e.key === 'Escape') { e.preventDefault(); tpClose(null); } };
    el.querySelector('.cdw-tpl').addEventListener('click', e => { const x = e.target.closest('.cdw-tpi'); const r = x && TP && TP.rows[+x.dataset.i]; if (r) tpClose({ name: r.name, team: r.team }); });
    el.querySelector('.cdw-tpx').addEventListener('click', () => tpClose(null));
  }

  function unsaved() { try { return !!(S && S.ed && (S.ed.hasCurrent() || S.ed.shapes().length)); } catch (_) { return false; } }
  function close(silent) {
    if (!S) return; tpClose(null); const s = S; S = null;
    try { s.ed && s.ed.destroy(); } catch (_) {}
    try { s.ro && s.ro.disconnect(); } catch (_) {}
    window.removeEventListener('resize', place);
    if (s.root.parentNode) s.root.parentNode.removeChild(s.root);
    if (!silent && s.o.onClose) try { s.o.onClose(); } catch (_) {}
  }
  let asking = false;
  async function cancel() {
    if (!S || S.busy || asking) return;
    if (!unsaved()) return close();
    asking = true; let ch = 'back';
    try { ch = await window.cohesionModal({ title: 'Keep this drawing?', message: 'You have a drawing that is not saved yet.', buttons: [{ label: '✓ Keep it', value: 'keep', primary: true }, { label: 'Discard it', value: 'drop', danger: true }, { label: 'Go back to it', value: 'back' }] }); } catch (_) { ch = 'back'; }
    asking = false;
    if (ch === 'keep') return save(); if (ch === 'drop') return close();
  }

  // Save: which playlist (the one used last first, or a new one) → the clip goes in → the drawing is pinned to it
  async function save() {
    if (!S || S.busy) return; const s = S, o = s.o;
    if (s.ed.hasCurrent()) s.ed.finishCurrent();
    const shapes = s.ed.shapes();
    if (!shapes.length) { alert('Draw something first — or press Cancel.'); return; }
    const text = String((s.root.querySelector('.cdw-cap') || {}).value || '').trim();
    const clip = Object.assign({}, s.clip), t = s.t;
    if (t < clip.start) clip.start = Math.max(0, Math.round((t - 2) * 10) / 10);      // the clip must hold the moment drawn on; otherwise it is left as it is
    if (t > clip.end) clip.end = Math.round((t + 2) * 10) / 10;
    s.busy = true; paint();
    const fail = m => { s.busy = false; if (S === s) paint(); if (m) alert(m); };
    let lists = [];
    try { const j = await o.fetch({ action: 'list' }); lists = (j && j.playlists) || []; } catch (e) { return fail('Could not load playlists: ' + e.message); }
    let last = ''; try { last = localStorage.getItem(LAST_KEY) || ''; } catch (_) {}
    lists = lists.slice().sort((a, b) => (String(b.id) === last) - (String(a.id) === last));     // the one used last, first
    const c = await window.cohesionPlaylistPicker(lists, { title: 'Save this drawing to…', message: '“' + (clip.label || clip.code || 'Clip') + '”' + (clip.gameTitle ? ' · ' + clip.gameTitle : '') + '. The clip goes into the playlist with your drawing on it.' + (last && lists.some(p => String(p.id) === last) ? ' The playlist you used last is first.' : '') });
    if (c === 'cancel' || c == null) return fail();
    try {
      let plId, plName, cid = null;
      if (c === 'new') {
        const sec = o.section ? o.section() : undefined;
        const n = await window.cohesionAskNewPlaylist({ section: sec }); if (!n) return fail();
        const j = await o.fetch(Object.assign({ action: 'save', name: n.name, section: sec, data: { items: [clip], kind: n.kind } }, n.share));
        plId = j && j.id; plName = n.name; cid = j && j.items && j.items[0] && j.items[0].cid;
      } else {
        const target = lists.find(p => 'pl-' + p.id === c); if (!target) return fail();
        const j = await o.fetch({ action: 'append', id: target.id, items: [clip] });
        plId = target.id; plName = target.name; cid = j && j.clipIds && j.clipIds[0];
      }
      if (plId == null || !cid) throw new Error('the clip was added, but its place in the playlist did not come back — open the playlist to draw on it');
      const k = await o.fetch({ action: 'comment', id: plId, clipId: cid, text, t: Math.round(t * 10) / 10, vid: clip.videoId, drawing: { shapes } });
      if (k && k.drawingStored === false) throw new Error('drawings are not switched on yet on the server');
      try { localStorage.setItem(LAST_KEY, String(plId)); } catch (_) {}
      const box = o.box, vb = s.root.getBoundingClientRect(), bb = box.getBoundingClientRect(); close();
      toast(box, Math.max(0, bb.bottom - vb.bottom), 'Saved to “' + esc(plName) + '” ✓', 'playlists.html?pl=' + encodeURIComponent(plId) + '&cid=' + encodeURIComponent(cid) + (k && k.commentId ? '&cm=' + encodeURIComponent(k.commentId) : ''));
    } catch (e) { fail('Could not save the drawing: ' + e.message); }
  }
  function toast(box, up, html, url) {       // over the foot of the VIDEO (up = how far the video's foot is above the box's)
    css(); const old = box.querySelector('.cdw-toast'); if (old) old.remove();
    const d = document.createElement('div'); d.className = 'cdw-toast'; d.setAttribute('role', 'status'); d.style.cssText = 'top:auto;right:auto;left:50%;bottom:' + Math.round(up + 10) + 'px;width:max-content;height:auto;';
    d.innerHTML = html + (url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener">Open in Playlists ↗</a>' : '');
    box.appendChild(d); setTimeout(() => { if (d.parentNode) d.remove(); }, 9000);
  }

  function open(o) {
    if (S) return false;
    if (!window.CohTele) { alert('The drawing tools did not load. Reload the page and try again.'); return false; }
    const p = o.player && o.player();
    if (!p || !p.getCurrentTime) { alert('Play the clip first, then pause where you want to draw.'); return false; }
    try { p.pauseVideo && p.pauseVideo(); } catch (_) {}
    const t = Number(p.getCurrentTime()) || 0;
    const clip = o.clip ? o.clip(t) : null;
    if (!clip || typeof clip === 'string') { alert(clip || 'There is no clip here to draw on.'); return false; }
    if (!clip.videoId || !clip.gameId) { alert('This video cannot go into a playlist, so there is nowhere to keep a drawing on it.'); return false; }
    css();
    { const old = o.box.querySelector('.cdw-toast'); if (old) old.remove(); }      // the last "Saved" note would sit on the Save row
    const root = document.createElement('div'); root.className = 'cdw';
    root.innerHTML = '<svg class="cdw-svg" xmlns="http://www.w3.org/2000/svg"></svg><div class="cdw-bar" role="toolbar" aria-label="Drawing tools"></div><input class="cdw-txt" maxlength="80">'
      + '<div class="cdw-tp" style="display:none" role="dialog" aria-label="Name tag: choose a player"><div class="cdw-tpt"><input maxlength="60" placeholder="Player — pick or type…" aria-label="Player name"><button type="button" class="cdw-tpx" aria-label="Close">✕</button></div><div class="cdw-tpl"></div></div>'
      + '<div class="cdw-act"><span class="cdw-who">Your drawing</span><input class="cdw-cap" maxlength="1000" placeholder="Comment (optional)…"><button type="button" class="cdw-b go cdw-save">✓ Save drawing</button><button type="button" class="cdw-b cdw-cancel">Cancel</button></div>';
    o.box.appendChild(root);
    S = { o, root, svg: root.querySelector('svg'), bar: root.querySelector('.cdw-bar'), txt: root.querySelector('.cdw-txt'), t, clip, tool: 'arrow', color: null, w: 4, textStyle: 'dark', beam: true, more: false, busy: false };
    place();
    S.ed = window.CohTele.editor(S.svg, { color: null, layerColor: '#4fc3f7', w: 4, textStyle: 'dark', beam: true, shapes: [], pickPlayer, editText, onChange: () => paint(), onSelect: () => paint() });
    S.ed.setTool('arrow');
    S.bar.addEventListener('click', barClick); tpWire(root.querySelector('.cdw-tp'));
    root.querySelector('.cdw-save').onclick = () => save();
    root.querySelector('.cdw-cancel').onclick = () => cancel();
    ['click', 'dblclick', 'mousedown', 'pointerdown', 'touchstart'].forEach(ev => root.addEventListener(ev, e => e.stopPropagation()));   // the page under it (click-to-play, row picks) never sees these
    window.addEventListener('resize', place);
    if (typeof ResizeObserver === 'function') { S.ro = new ResizeObserver(() => place()); S.ro.observe(o.box); }
    loadFavs(); bar();
    return true;
  }

  // Keys while drawing: this listener is on the window in the capture phase and is registered when the file loads
  // (before the page's own), so the page's shortcuts — Space, arrows, Code Room's tagging keys, ⌘Z — never fire.
  window.addEventListener('keydown', e => {
    if (!S) return;
    const tg = e.target, typing = tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.isContentEditable);
    if (!S.root.contains(tg) && typing) return;                       // a dialog's own box (the picker, the new-playlist form)
    if (!S.root.contains(tg) && document.querySelector('.coh-share,.coh-prompt')) return;
    e.stopImmediatePropagation();
    if (typing) { const own = tg._key || (tg.closest('.cdw-tp') || {})._key; if (own) { own(e); return; }
      if (e.key === 'Enter' && tg.classList.contains('cdw-cap')) { e.preventDefault(); save(); } return; }
    if (S.busy) { e.preventDefault(); return; }
    const k = String(e.key || ''), mod = e.metaKey || e.ctrlKey, ed = S.ed;
    if (mod && k.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) ed.redo(); else ed.undo(); paint(); return; }
    if (mod && k.toLowerCase() === 'y') { e.preventDefault(); ed.redo(); paint(); return; }
    if (mod) return;
    if (k === 'Escape') { e.preventDefault(); if (ed.hasCurrent()) ed.cancelCurrent(); else if (ed.selected()) ed.deselect(); else cancel(); paint(); return; }
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); ed.del(); paint(); return; }
    if (k === 'Enter') { e.preventDefault(); if (ed.hasCurrent()) ed.finishCurrent(); paint(); return; }
    if (k === ' ' || k.startsWith('Arrow') || k.length === 1) e.preventDefault();
  }, true);
  ['keyup', 'keypress'].forEach(t => window.addEventListener(t, e => { if (S && !(e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA'))) e.stopImmediatePropagation(); }, true));

  window.cohesionDraw = { open, isOpen: () => !!S, close: () => close(), _state: () => S };
})();
