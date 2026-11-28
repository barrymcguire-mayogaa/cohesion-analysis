/* COHESION — 📐 PITCH SET-UP in Code Room (Barry, Nov 2026).
 *
 * Once per game and camera angle, an admin or analyst lines the pitch up on a few moments of that camera (a camera that
 * never moves needs one). The line-ups are fitted together as ONE camera (cohesion-pitch.js cameraFit: where the camera
 * stands, the pitch's size, and per moment only where it pointed and how far it was zoomed) and saved with the game:
 *
 *   meta.pitchSetup = { <angle key>: { refs:[{t, pts:[{k,x,y}], ln?:[{l,x,y}]}], rev?:true,
 *                                       fit:{len, wid, cam:{x,y,z,roll,k?}, views:[{pan,tilt,f}], err, errs, n, lenKnown, at} } }
 *   angle key = the angle's video id (its YouTube / Bunny id), 'idx<n>' when it has none, 'local' for a local session.
 *   rev = the goal marked LEFT on this camera is the main camera's RIGHT goal.
 *   still = this camera never moves (stage 2: its set-up view is used for every moment, no search).
 *
 * It needs a video COHESION can READ a picture from — a Bunny Stream video, a local file, the desktop app. On a YouTube
 * angle the button is not shown at all (Barry: hidden completely, not greyed out). Stage 1 only saves the set-up; drawing
 * the lines by themselves on other moments is the next stage.
 *
 * Page needs: cohesion-pitch.js, and Code Room's GAME / YTP / crAngles() / crAngleIdx / cohesionRead / cohesionAuthFetch.
 */
(function () {
  'use strict';
  const C = () => window.CohPitch, FW = 1600, FH = 900;
  const E = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const G = () => (typeof GAME !== 'undefined' ? GAME : null), P = () => (typeof YTP !== 'undefined' ? YTP : null);
  const fmtT = t => { t = Math.max(0, Math.round(t || 0)); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
  let S = null;                       // the open set-up
  let readable = { src: null, ok: false };

  // ── which angle is on screen, and can its picture be read? ──
  function angleNow() {
    const g = G(); if (!g) return null;
    if (g._local) return { key: 'local', label: 'This video', idx: 0 };
    const A = typeof crAngles === 'function' ? crAngles() : [], i = typeof crAngleIdx === 'number' ? crAngleIdx : 0, a = A[i] || A[0] || {};
    return { key: a.youtubeId ? String(a.youtubeId) : 'idx' + i, label: a.label || (i ? 'Camera ' + (i + 1) : 'Main'), idx: i };
  }
  function videoEl() { const p = P(), v = p && p._el; return v && v.tagName === 'VIDEO' && v.videoWidth > 0 ? v : null; }
  function canRead() {
    const v = videoEl(); if (!v) return false;
    const src = v.currentSrc || v.src || ''; if (readable.src === src) return readable.ok;
    let ok = false; try { const c = document.createElement('canvas'); c.width = 4; c.height = 4; const x = c.getContext('2d'); x.drawImage(v, 0, 0, 4, 4); x.getImageData(0, 0, 1, 1); ok = true; } catch (_) { ok = false; }
    if (v.readyState >= 2) readable = { src, ok }; return ok;
  }
  function mayEdit() { try { return !!(G() && (G()._local || (window.cohesionCan && window.cohesionCan('edit')))); } catch (_) { return false; } }
  function available() { return !!(C() && G() && mayEdit() && canRead()); }
  function sync() {
    const b = document.getElementById('crPitchBtn'); if (!b) return;
    const on = available(); b.style.display = on ? '' : 'none'; if (!on) return;
    const a = angleNow(), e = a && G().pitchSetup && G().pitchSetup[a.key], n = e && e.refs ? e.refs.length : 0;
    b.textContent = '📐 Pitch set-up' + (n ? ' ✓' : ''); b.style.borderColor = n ? 'var(--green)' : '';
    b.title = n ? 'This camera has a pitch set-up (' + n + ' moment' + (n === 1 ? '' : 's') + ') — open to check or add to it' : 'Line the pitch up for this camera, once for the game';
  }
  function capture() { const v = videoEl(); if (!v) return null;
    try { const w = Math.min(1600, v.videoWidth), h = Math.round(w * v.videoHeight / v.videoWidth), c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(v, 0, 0, w, h); return c.toDataURL('image/jpeg', 0.86); } catch (_) { return null; } }
  function seek(t) { const p = P(), v = videoEl(); if (!p || !v) return Promise.resolve();
    return new Promise(res => { let done = false; const fin = () => { if (done) return; done = true; v.removeEventListener('seeked', fin); setTimeout(res, 120); };
      v.addEventListener('seeked', fin); try { p.pauseVideo(); p.seekTo(Math.max(0, t), true); } catch (_) {} setTimeout(fin, 4000); }); }

  // ── the fit of this camera (all saved moments, plus the one being lined up) ──
  const refOf = r => ({ pts: r.pts.map(q => ({ k: q.k, x: q.x, y: q.y })), ln: (r.ln || []).map(q => ({ l: q.l, x: q.x, y: q.y })) });
  // the pitch's size as another camera of this game has already found it (the one with the most clicks behind it)
  function gameSize() { const all = (G() && G().pitchSetup) || {}; let best = null;
    Object.keys(all).forEach(k => { const f = all[k] && all[k].fit; if (k === S.key || !f || !f.lenKnown || !(f.err < 6)) return; if (!best || f.n > best.n) best = f; });
    return best ? { len: best.len, wid: best.wid } : null; }
  function fitRefs(refs) {
    if (!refs.length || !C()) return null;
    const free = C().cameraFit(refs.map(refOf)), gs = gameSize(); if (!free) return null;
    if (!gs) return free;
    const fx = C().cameraFit(refs.map(refOf), { size: gs }); if (!fx) return free;
    // the game has one pitch: the size another camera found is used unless this camera's clicks plainly disagree with it
    // (a single wide shot pins the width only loosely, so a fit that is still fair at the game's size takes that size)
    if (!free.parts.lenKnown || fx.err < 10 || fx.err <= Math.max(free.err * 1.5, free.err + 3)) { fx.sizeFrom = 'game'; return fx; }
    free.sizeClash = gs; return free;
  }
  function draftOK(d) { return !!(d && C().model({ pts: d.pts, ln: d.ln })); }
  function refit() {
    const d = S.draft, others = S.refs.filter((_, i) => !d || i !== d.idx), use = d && draftOK(d) ? others.concat([d]) : others;
    S.live = fitRefs(use); S.liveView = S.live && d && draftOK(d) ? S.live.views[use.length - 1] : null;
    if (!d) S.fit = S.live;
  }
  function coverage(F, refs) {
    if (!F) return ''; const kp = C().keypoints(F.len, F.wid), hit = {};
    refs.forEach((r, i) => { const v = F.views[i]; if (!v) return;
      r.pts.forEach(q => { const K = kp[q.k]; if (K) hit[Math.min(2, Math.floor(K.X / (F.len / 3)))] = 1; });
      (r.ln || []).forEach(q => { const g = C().camGround(F.cam, v, q.x * FW, q.y * FH); if (g) hit[Math.max(0, Math.min(2, Math.floor(g[0] / (F.len / 3))))] = 1; }); });
    const miss = ['left end', 'middle', 'right end'].filter((_, i) => !hit[i]);
    return miss.length ? 'Nothing clicked at the ' + miss.join(' or the ') + ' yet — a moment looking there would firm that part up.' : 'Clicks at both ends and the middle.';
  }
  const rate = e => e < 4 ? ['good', '✓ Good'] : e < 10 ? ['fair', 'Fair'] : ['poor', '⚠ Poor'];

  // ── the window ──
  function css() { if (document.getElementById('cpsCss')) return; const st = document.createElement('style'); st.id = 'cpsCss';
    st.textContent = `.cps{position:fixed;inset:0;z-index:10020;background:rgba(8,9,13,.96);display:none;flex-direction:column;color:var(--t1,#f0f0f5);font:14px/1.45 Barlow,system-ui,sans-serif}
.cps-h{display:flex;align-items:center;gap:12px;padding:10px 16px;border-bottom:1px solid var(--border,#2c2c3a)}.cps-h b{font:800 18px 'Barlow Condensed',sans-serif;letter-spacing:.5px}.cps-h span{color:var(--t2,#a9a9bb);font-size:13px}.cps-h .x{margin-left:auto}
.cps-b{flex:1;display:flex;min-height:0}.cps-side{width:340px;flex:none;overflow:auto;padding:12px 14px;border-right:1px solid var(--border,#2c2c3a)}.cps-main{flex:1;min-width:0;display:flex;flex-direction:column;padding:12px 14px}
.cps-stage{position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center;background:#000;border-radius:10px;overflow:hidden}.cps-pic{position:relative;flex:none}
.cps-pic img{position:absolute;inset:0;width:100%;height:100%;display:block}.cps-pic svg{position:absolute;inset:0;width:100%;height:100%;touch-action:none}.cps-pic svg.edit{cursor:crosshair}
.cps-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding-top:10px}.cps-bar .t{font:800 15px 'Barlow Condensed',sans-serif;min-width:64px}
.cps button{font:700 12.5px 'Barlow Condensed',sans-serif;letter-spacing:.4px;color:var(--t1,#f0f0f5);background:var(--card,#1c1c26);border:1px solid var(--border,#2c2c3a);border-radius:8px;padding:8px 12px;cursor:pointer;min-height:34px}
.cps button.pri{background:#22c55e;border-color:#22c55e;color:#04240f}.cps button.blue{background:#4fc3f7;border-color:#4fc3f7;color:#04202d}.cps button:disabled{opacity:.45;cursor:default}.cps button.on{background:#4fc3f7;border-color:#4fc3f7;color:#04202d}
.cps h4{font:800 12px 'Barlow Condensed',sans-serif;letter-spacing:1px;text-transform:uppercase;color:var(--t2,#a9a9bb);margin:14px 0 6px}
.cps-box{background:var(--card,#1c1c26);border:1px solid var(--border,#2c2c3a);border-radius:9px;padding:9px 11px;margin-bottom:8px;font-size:13px}.cps-box.good{border-color:rgba(34,197,94,.6)}.cps-box.fair{border-color:rgba(255,214,0,.55)}.cps-box.poor{border-color:rgba(255,82,82,.7)}
.cps-box.warn{background:rgba(255,82,82,.13);border-color:rgba(255,82,82,.5)}.cps-box.note{background:rgba(79,195,247,.12);border-color:rgba(79,195,247,.45)}.cps-box.ask{background:rgba(255,214,0,.1);border-color:rgba(255,214,0,.45)}
.cps-ref{display:flex;align-items:center;gap:8px}.cps-ref .i{flex:1;min-width:0}.cps-ref .i b{display:block}.cps-ref small{color:var(--t2,#a9a9bb)}
.cps-step{font-weight:600;margin-bottom:6px}.cps-step b{color:#ffd600}.cps-seg{display:flex;gap:6px;margin-top:6px}.cps-seg button{flex:1}
.cps .cp-diag{display:block;margin:0 auto 6px}.cps .cp-kp{fill:#0b0d12;stroke:#fff;stroke-width:1.3;cursor:pointer}.cps .cp-kp:hover{fill:#4fc3f7}.cps .cp-kp.set{fill:#22c55e;stroke:#22c55e}.cps .cp-kp.sel{fill:#ffd600;stroke:#fff;stroke-width:2}
.cps .cp-ln{stroke:#ffb155;stroke-opacity:0;stroke-width:7;cursor:pointer}.cps .cp-ln:hover{stroke-opacity:.55}.cps .cp-ln.set{stroke-opacity:.45;stroke-width:3}.cps .cp-ln.sel{stroke:#ffd600;stroke-opacity:1;stroke-width:3.2}
.cps-loupe{position:fixed;z-index:10030;width:160px;height:160px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 2px #000,0 8px 22px rgba(0,0,0,.6);background-color:#000;background-repeat:no-repeat;pointer-events:none;display:none;overflow:hidden}
.cps-loupe i,.cps-loupe b{position:absolute;background:rgba(255,214,0,.9)}.cps-loupe i{left:50%;top:0;width:1px;height:100%}.cps-loupe b{top:50%;left:0;height:1px;width:100%}
.cps-tip{color:var(--t2,#a9a9bb);font-size:12px;margin-top:8px}`;
    document.head.appendChild(st); }
  function el() { let o = document.getElementById('cps'); if (o) return o; css();
    o = document.createElement('div'); o.id = 'cps'; o.className = 'cps'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', 'Pitch set-up');
    o.innerHTML = '<div class="cps-h"><b>📐 Pitch set-up</b><span id="cpsSub"></span><button type="button" class="x" data-a="close">✕ Close</button></div>'
      + '<div class="cps-b"><div class="cps-side" id="cpsSide"></div><div class="cps-main"><div class="cps-stage"><div class="cps-pic" id="cpsPic"><img id="cpsImg" alt=""><svg id="cpsSvg" xmlns="http://www.w3.org/2000/svg"></svg></div></div><div class="cps-bar" id="cpsBar"></div></div></div>';
    document.body.appendChild(o);
    const lp = document.createElement('div'); lp.id = 'cpsLoupe'; lp.className = 'cps-loupe'; lp.innerHTML = '<i></i><b></b>'; document.body.appendChild(lp);
    o.addEventListener('click', onClick);
    const sv = o.querySelector('#cpsSvg');
    sv.addEventListener('pointerdown', onDown); sv.addEventListener('pointermove', onMove); sv.addEventListener('pointerup', onUp); sv.addEventListener('pointerleave', () => loupe(null));
    window.addEventListener('resize', () => { if (S) paint(); });
    return o; }
  const frac = e => { const r = document.getElementById('cpsSvg').getBoundingClientRect(); return [(e.clientX - r.left) / (r.width || 1), (e.clientY - r.top) / (r.height || 1), r]; };
  function loupe(e) { const lp = document.getElementById('cpsLoupe'); if (!lp) return; const d = S && S.draft;
    if (!e || !d || !S.img || !(d.sel || d.selL || d.drag)) { lp.style.display = 'none'; return; }
    const [fx, fy, r] = frac(e), Z = 4, D = 160; if (lp._src !== S.img) { lp.style.backgroundImage = 'url("' + S.img + '")'; lp._src = S.img; }
    lp.style.backgroundSize = (r.width * Z) + 'px ' + (r.height * Z) + 'px'; lp.style.backgroundPosition = (D / 2 - fx * r.width * Z) + 'px ' + (D / 2 - fy * r.height * Z) + 'px';
    let x = e.clientX + 26, y = e.clientY - D - 26; if (x + D > innerWidth - 6) x = e.clientX - D - 26; if (y < 6) y = e.clientY + 26; lp.style.left = x + 'px'; lp.style.top = y + 'px'; lp.style.display = 'block'; }
  function onDown(e) { const d = S && S.draft; if (!d) return; e.preventDefault(); const [x, y, r] = frac(e), sv = e.currentTarget;
    const near = d.pts.concat(d.ln).find(q => Math.hypot((q.x - x) * r.width, (q.y - y) * r.height) <= 12);
    if (near) { d.drag = near; if (near.k) { d.sel = near.k; d.selL = null; } else { d.selL = near.l; d.sel = null; } }
    else if (d.selL) { if (d.ln.length >= 24) { S.msg = 'That is the most line clicks a line-up can hold (24).'; paint(); return; } const q = { l: d.selL, x, y, seq: ++d.seq }; d.ln.push(q); d.drag = q; }
    else if (d.sel) { let q = d.pts.find(t => t.k === d.sel); if (q) { q.x = x; q.y = y; } else { if (d.pts.length >= 30) { S.msg = 'That is the most points a line-up can hold (30).'; paint(); return; } q = { k: d.sel, x, y, seq: ++d.seq }; d.pts.push(q); } d.drag = q; }
    else { S.msg = 'Pick a point or a line on the little pitch first, then click it on the picture.'; paint(); return; }
    try { sv.setPointerCapture(e.pointerId); } catch (_) {} S.msg = ''; paint(true); loupe(e); }
  function onMove(e) { const d = S && S.draft; if (!d) return; loupe(e); if (!d.drag) return; const [x, y] = frac(e); d.drag.x = Math.max(-0.5, Math.min(1.5, x)); d.drag.y = Math.max(-0.5, Math.min(1.5, y)); paint(true); }
  function onUp() { const d = S && S.draft; if (!d || !d.drag) return; d.nudge = d.drag; if (d.drag.k) d.sel = null; d.drag = null; refit(); paint(); }
  // While the set-up is open NO key reaches Code Room (its tag / play shortcuts would act on the game behind the window):
  // this listener is added when the file loads — before Code Room's own — so it runs first.
  function onKey(e) { if (!S) return; e.stopImmediatePropagation();
    if (e.metaKey || e.ctrlKey) return;                       // (browser shortcuts still work)
    if (e.key === 'Escape') { e.preventDefault(); if (S.draft) { S.draft = null; refit(); paint(); } else close(); return; }
    if (e.key !== 'Tab' && e.key !== 'Enter') e.preventDefault();
    const d = S.draft; if (!d || !d.nudge || !/^Arrow/.test(e.key) || e.altKey) return;
    const r = document.getElementById('cpsSvg').getBoundingClientRect(), n = e.shiftKey ? 5 : 1;
    d.nudge.x += (e.key === 'ArrowLeft' ? -n : e.key === 'ArrowRight' ? n : 0) / (r.width || 1); d.nudge.y += (e.key === 'ArrowUp' ? -n : e.key === 'ArrowDown' ? n : 0) / (r.height || 1); refit(); paint(); }
  async function onClick(e) {
    const kp = e.target.closest && e.target.closest('.cp-kp'), ln = !kp && e.target.closest && e.target.closest('.cp-ln');
    if (S && S.draft && (kp || ln)) { if (kp) { S.draft.sel = kp.getAttribute('data-k'); S.draft.selL = null; } else { S.draft.selL = ln.getAttribute('data-l'); S.draft.sel = null; } S.msg = ''; paint(); return; }
    const b = e.target.closest && e.target.closest('[data-a]'); if (!b || !S) return; const a = b.dataset.a, d = S.draft;
    if (a === 'close') return close();
    if (a === 'step') { await goTo(S.t + (+b.dataset.d)); return; }
    if (a === 'new') { S.draft = { t: S.t, pts: [], ln: [], sel: 'A20a', selL: null, seq: 0, idx: -1 }; S.msg = ''; refit(); paint(); return; }
    if (a === 'open') { const i = +b.dataset.i, r = S.refs[i]; if (!r) return; await goTo(r.t); let q = 0; S.draft = { t: r.t, pts: r.pts.map(p => Object.assign({ seq: ++q }, p)), ln: (r.ln || []).map(p => Object.assign({ seq: ++q }, p)), sel: null, selL: null, seq: q, idx: i }; refit(); paint(); return; }
    if (a === 'del') { const i = +b.dataset.i; if (!S.refs[i] || !confirm('Remove the moment at ' + fmtT(S.refs[i].t) + ' from this camera’s set-up?')) return; S.refs.splice(i, 1); S.draft = null; refit(); await persist(); paint(); return; }
    if (a === 'undo' && d) { const all = d.pts.map(q => [q, d.pts]).concat(d.ln.map(q => [q, d.ln])); if (all.length) { const l = all.reduce((x, y) => ((y[0].seq || 0) >= (x[0].seq || 0) ? y : x)); l[1].splice(l[1].indexOf(l[0]), 1); d.nudge = null; refit(); paint(); } return; }
    if (a === 'reset' && d) { d.pts = []; d.ln = []; d.sel = 'A20a'; d.selL = null; d.nudge = null; refit(); paint(); return; }
    if (a === 'cancel') { S.draft = null; refit(); paint(); return; }
    if (a === 'save' && d) { if (!draftOK(d)) return; const r = { t: Math.round(d.t * 100) / 100, pts: d.pts.map(q => ({ k: q.k, x: Math.round(q.x * 10000) / 10000, y: Math.round(q.y * 10000) / 10000 })) };
      if (d.ln.length) r.ln = d.ln.map(q => ({ l: q.l, x: Math.round(q.x * 10000) / 10000, y: Math.round(q.y * 10000) / 10000 }));
      if (d.idx >= 0) S.refs[d.idx] = r; else S.refs.push(r); S.refs.sort((x, y) => x.t - y.t); S.draft = null; refit(); await persist(); paint(); return; }
    if (a === 'rev') { S.rev = b.dataset.v === '1'; await persist(); paint(); return; }
    if (a === 'still') { S.still = b.dataset.v === '1'; await persist(); paint(); return; }
  }
  async function goTo(t) { await seek(t); const p = P(); S.t = p && p.getCurrentTime ? p.getCurrentTime() : t; S.img = capture() || S.img; paint(); }

  // ── drawing ──
  function overlay(W, H, fast) {
    const d = S.draft; let o = '';
    if (d) {
      const M = C().model({ pts: d.pts, ln: d.ln }), kp = C().keypoints((S.live || M || {}).len, (S.live || M || {}).wid), LD = C().lineDefs((S.live || M || {}).len, (S.live || M || {}).wid);
      if (S.live && S.liveView) o += C().camLinesSvg(S.live, S.liveView, W, H, { color: '#7fe9ff', opacity: 0.9 }); else if (M) o += C().linesSvg(M, W, H, { color: '#7fe9ff', opacity: 0.9 });
      const short = t => String(t).replace(/^Left goal · /, 'L · ').replace(/^Right goal · /, 'R · ').replace(' line, camera side', ' cam side').replace(' line, far side', ' far').replace('Halfway line, ', 'Halfway ').replace('Sideline, camera side', 'Sideline cam side').replace('Sideline, far side', 'Sideline far');
      d.pts.forEach(q => { const x = q.x * W, y = q.y * H, on = q.k === d.sel || q === d.nudge, c = on ? '#ffd600' : '#22c55e';
        o += '<circle cx="' + x + '" cy="' + y + '" r="' + (on ? 9 : 7) + '" fill="' + c + '" fill-opacity=".35" stroke="' + c + '" stroke-width="2.4"/><circle cx="' + x + '" cy="' + y + '" r="1.8" fill="#fff"/>'
          + '<text x="' + (x + 11) + '" y="' + (y - 9) + '" font-family="Barlow Condensed,sans-serif" font-weight="800" font-size="13" fill="#fff" stroke="#000" stroke-width="3" paint-order="stroke">' + E(short((kp[q.k] || { label: q.k }).label)) + '</text>'; });
      d.ln.forEach(q => { const x = q.x * W, y = q.y * H, on = q.l === d.selL, c = on ? '#ffd600' : '#ff9f43';
        o += '<rect x="' + (x - 6) + '" y="' + (y - 6) + '" width="12" height="12" transform="rotate(45 ' + x + ' ' + y + ')" fill="' + c + '" fill-opacity=".35" stroke="' + c + '" stroke-width="2.2"/><circle cx="' + x + '" cy="' + y + '" r="1.6" fill="#fff"/>'
          + '<text x="' + (x + 11) + '" y="' + (y + 15) + '" font-family="Barlow Condensed,sans-serif" font-weight="700" font-size="12" fill="#ffe0b8" stroke="#000" stroke-width="3" paint-order="stroke">on ' + E(short((LD[q.l] || { label: q.l }).label)) + '</text>'; });
    } else if (S.fit) {                                   // not lining up: the saved moment on screen shows its lines
      const i = S.refs.findIndex(r => Math.abs(r.t - S.t) < 0.3); if (i >= 0 && S.fit.views[i]) o += C().camLinesSvg(S.fit, S.fit.views[i], W, H, { color: '#7fe9ff', opacity: 0.85 });
    }
    return o;
  }
  function paint(fast) {
    const o = el(), sv = o.querySelector('#cpsSvg'), img = o.querySelector('#cpsImg'), pic = o.querySelector('#cpsPic'); if (!S) return;
    if (S.img && img.getAttribute('src') !== S.img) img.src = S.img;
    // the picture keeps the video's 16:9 shape inside whatever room the window has
    { const st = pic.parentNode.getBoundingClientRect(), w = Math.max(160, Math.min(st.width, st.height * 16 / 9)); pic.style.width = Math.floor(w) + 'px'; pic.style.height = Math.floor(w * 9 / 16) + 'px'; }
    const r = pic.getBoundingClientRect(), W = Math.max(1, r.width), H = Math.max(1, r.height); sv.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    sv.classList.toggle('edit', !!S.draft); sv.innerHTML = overlay(W, H, fast); if (fast) return;
    const d = S.draft, F = d ? S.live : S.fit, a = S.angle;
    o.querySelector('#cpsSub').innerHTML = E((G().title || '') + ' · camera: ') + '<b style="font:800 14px Barlow Condensed,sans-serif;color:#4fc3f7">' + E(a.label) + '</b> <span>· to set up another camera, close this and switch to it in Code Room</span>';
    let h = '';
    if (d) {
      const M = C().model({ pts: d.pts, ln: d.ln }), n = d.pts.length, nl = d.ln.length, kp = C().keypoints((F || M || {}).len, (F || M || {}).wid), LD = C().lineDefs((F || M || {}).len, (F || M || {}).wid), sel = d.sel && kp[d.sel], selL = d.selL && LD[d.selL];
      const lc = {}; d.ln.forEach(t => { lc[t.l] = (lc[t.l] || 0) + 1; });
      const mine = F && S.liveView ? F.errs[F.errs.length - 1] : (M ? M.err : null), rt = mine != null ? rate(mine) : null;
      h += '<h4>' + (d.idx >= 0 ? 'Moment at ' + fmtT(d.t) : 'New moment at ' + fmtT(d.t)) + '</h4>'
        + '<div class="cps-step">' + (sel ? '<b>Now click: ' + E(sel.label) + '</b> on the picture' : selL ? '<b>Now click anywhere along: ' + E(selL.label) + '</b> — several clicks, spread along it, are best' : 'Pick a point (dot) or a line on the pitch below, then click it on the picture. Drag to adjust; ← ↑ → ↓ nudge.') + '</div>'
        + C().diagramSvg((F || M || {}).len, (F || M || {}).wid, 300, { sel: d.sel, placed: d.pts.map(t => t.k), lines: lc, selLine: d.selL })
        + (S.msg ? '<div class="cps-box warn">' + E(S.msg) + '</div>' : '')
        + '<div class="cps-box ' + (rt ? rt[0] : '') + '">' + n + ' point' + (n === 1 ? '' : 's') + (nl ? ' + ' + nl + ' line click' + (nl === 1 ? '' : 's') : '') + ' · '
          + (mine != null ? rt[1] + ' fit — the clicks sit ' + mine.toFixed(1) + ' px from the lines' : (n >= 4 ? '⚠ These points can’t pin the view down — spread them out (not all on one line)' : 'Place ' + Math.max(0, 4 - n) + ' more point' + (4 - n === 1 ? '' : 's') + ' (a line click can stand in for the 4th)')) + '</div>';
      if (M) { const ys = d.pts.map(q => (M.kp[q.k] || {}).Y).concat(d.ln.map(q => { const g = C().toGround(M, q.x, q.y); return g ? g[1] : null; })).filter(v => v != null), near = ys.filter(v => v < M.wid * 0.45).length, far = ys.filter(v => v > M.wid * 0.55).length;
        if (near < 2 || far < 2) h += '<div class="cps-box warn">⚠ Only ' + ((near < 2 ? near : far) ? 'one click is' : 'no clicks are') + ' on the ' + (near < 2 ? 'camera' : 'far') + ' side of the pitch, so the lines there are a guess. Add a point there, or pick a line and click along it on that side.</div>'; }
      if (F && F.cam && F.cam.k) h += '<div class="cps-box note">🔍 Wide lens: this camera bends straight lines, so the pitch lines are drawn with the same bend. Clicks near the left and right edges of the picture help most.</div>';
      h += '<div class="cps-bar" style="padding-top:2px"><button type="button" data-a="undo"' + (n + nl ? '' : ' disabled') + '>↶ Last point</button><button type="button" data-a="reset"' + (n + nl ? '' : ' disabled') + '>Reset</button><span style="flex:1"></span><button type="button" data-a="cancel">Cancel</button><button type="button" class="pri" data-a="save"' + (M ? '' : ' disabled') + '>✓ Save this moment</button></div>'
        + '<div class="cps-tip">Left / right goal and “camera side” are as THIS camera sees the pitch. When a line’s end is out of the picture, pick the line itself and click anywhere along it. A zoomed view follows the cursor.</div>';
    } else {
      h += '<h4>Moments lined up on this camera</h4>';
      if (!S.refs.length) h += '<div class="cps-box">None yet. Pause on a moment where the pitch lines are clear and press <b>＋ Line up this moment</b>. A camera that turns and zooms needs two to four moments looking at different parts of the pitch; a camera that never moves needs one.</div>';
      S.refs.forEach((r, i) => { const e = S.fit && S.fit.errs[i] != null ? S.fit.errs[i] : null, rt = e != null ? rate(e) : null;
        h += '<div class="cps-box cps-ref ' + (rt ? rt[0] : '') + '"><div class="i"><b>' + fmtT(r.t) + '</b><small>' + r.pts.length + ' point' + (r.pts.length === 1 ? '' : 's') + ((r.ln || []).length ? ' + ' + r.ln.length + ' line click' + (r.ln.length === 1 ? '' : 's') : '') + (e != null ? ' · ' + rt[1] + ' (' + e.toFixed(1) + ' px)' : '') + '</small></div><button type="button" data-a="open" data-i="' + i + '">Open</button><button type="button" data-a="del" data-i="' + i + '" aria-label="Remove this moment">🗑</button></div>'; });
      h += '<button type="button" class="blue" data-a="new" style="width:100%">＋ Line up this moment (' + fmtT(S.t) + ')</button>';
      if (S.fit) { const F2 = S.fit, rt = rate(F2.err);
        h += '<h4>This camera</h4><div class="cps-box ' + rt[0] + '"><b>' + rt[1] + '</b> — ' + F2.n + ' clicks over ' + S.refs.length + ' moment' + (S.refs.length === 1 ? '' : 's') + ' sit ' + F2.err.toFixed(1) + ' px from the lines.<br>'
          + (F2.parts.lenKnown ? 'Pitch <b>' + F2.len + ' × ' + F2.wid + ' m</b>' + (F2.sizeFrom === 'game' ? ' (the size another camera of this game found)' : ' (worked out from the clicks)') + '.' : '<b>Pitch length not known yet</b>: the clicks are all at one end. Line up a moment that shows the halfway line or the other end.')
          + '<br><small style="color:var(--t2,#a9a9bb)">Camera about ' + Math.round(Math.hypot(Math.min(Math.max(F2.cam.x, 0), F2.len) - F2.cam.x, Math.min(Math.max(F2.cam.y, 0), F2.wid) - F2.cam.y)) + ' m back from the pitch, ' + Math.round(F2.cam.z) + ' m up' + (F2.cam.k ? ' · wide lens' : '') + '.</small></div>'
          + '<div class="cps-box">' + E(coverage(F2, S.refs)) + '</div>'
          + (F2.sizeClash ? '<div class="cps-box warn">⚠ This camera’s clicks give a different pitch size (' + F2.len + ' × ' + F2.wid + ' m) from another camera of this game (' + F2.sizeClash.len + ' × ' + F2.sizeClash.wid + ' m). Check the points on both.</div>' : '');
        if (a.idx > 0) h += '<div class="cps-box ask">The goal marked as the <b>LEFT goal</b> on this camera: on the <b>main camera</b>, which goal is it?<div class="cps-seg"><button type="button" data-a="rev" data-v="0" class="' + (S.rev ? '' : 'on') + '">◀ Its left goal</button><button type="button" data-a="rev" data-v="1" class="' + (S.rev ? 'on' : '') + '">Its right goal ▶</button></div></div>';
      }
      // DOES THE CAMERA MOVE? A fixed wide camera (a "tactical" shot) shows the same view all match: its set-up view is then used
      // for every moment as it is. A camera that follows play is found afresh on each moment from the pitch lines in the picture.
      if (S.fit) h += '<div class="cps-box ask">Does this camera move during the match?<div class="cps-seg"><button type="button" data-a="still" data-v="0" class="' + (S.still ? '' : 'on') + '">It follows play</button><button type="button" data-a="still" data-v="1" class="' + (S.still ? 'on' : '') + '">It never moves</button></div>'
        + '<small style="color:var(--t2,#a9a9bb)">' + (S.still ? 'Every moment from this camera uses the ' + (S.refs.length > 1 ? 'first moment’s' : 'set-up’s') + ' view as it is.' : 'On each moment COHESION finds where the camera points from the pitch lines in the picture, and says so when it can’t.') + '</small></div>';
      h += '<div class="cps-tip" id="cpsSaved">' + E(S.saved || '') + '</div><div class="cps-tip">Saved with the game for this camera. In Playlists, 📐 on a clip from this camera lines the pitch up by itself.</div>';
    }
    o.querySelector('#cpsSide').innerHTML = h;
    const steps = [[-60, '« 1 min'], [-10, '‹ 10 s'], [-1, '‹ 1 s'], [1, '1 s ›'], [10, '10 s ›'], [60, '1 min »']];
    o.querySelector('#cpsBar').innerHTML = '<span class="t">' + fmtT(S.t) + '</span>' + steps.map(s => '<button type="button" data-a="step" data-d="' + s[0] + '"' + (d ? ' disabled title="Save or cancel this moment first"' : '') + '>' + s[1] + '</button>').join('')
      + '<span style="flex:1"></span><span style="color:var(--t2,#a9a9bb);font-size:12px">' + (d ? 'Lining up this picture' : 'Move to a moment where the pitch lines are clear') + '</span>';
  }

  // ── saving: with the game (re-read + merge, as ⇆ Direction); a local session keeps it in its backup ──
  async function persist() {
    const g = G(); if (!g) return; const F = S.fit;
    const entry = S.refs.length ? { refs: S.refs.map(r => Object.assign({ t: r.t }, refOf(r), (r.ln || []).length ? {} : { ln: undefined })) } : null;
    if (entry) { entry.refs.forEach(r => { if (!r.ln || !r.ln.length) delete r.ln; }); if (S.rev) entry.rev = true; if (S.still) entry.still = true;
      if (F) entry.fit = { len: F.len, wid: F.wid, cam: { x: +F.cam.x.toFixed(2), y: +F.cam.y.toFixed(2), z: +F.cam.z.toFixed(2), roll: +(F.cam.roll || 0).toFixed(5) }, views: F.views.map(v => ({ pan: +v.pan.toFixed(6), tilt: +v.tilt.toFixed(6), f: +v.f.toFixed(1) })),
        err: +F.err.toFixed(2), errs: F.errs.map(e => +e.toFixed(2)), n: F.n, lenKnown: !!F.parts.lenKnown, at: new Date().toISOString() };
      if (F && F.cam.k) entry.fit.cam.k = +F.cam.k.toFixed(4); }
    const merge = cur => { const all = Object.assign({}, cur || {}); if (entry) all[S.key] = entry; else delete all[S.key]; return all; };
    S.saved = 'Saving…';
    if (!g._local) {
      try { const j = await cohesionRead({ action: 'gameBundle', id: g.id }); let fresh = j && j.meta; if (typeof fresh === 'string') fresh = JSON.parse(fresh);
        if (!fresh || typeof fresh !== 'object') throw new Error('could not read the game');
        const all = merge(fresh.pitchSetup); await cohesionAuthFetch('gameAdmin', { action: 'updateMeta', gameId: g.id, meta: Object.assign({}, fresh, { pitchSetup: all }) }); g.pitchSetup = all;
      } catch (e) { S.saved = '⚠ Not saved: ' + (e.message || e); return; }
    } else { g.pitchSetup = merge(g.pitchSetup); try { if (typeof crBackup === 'function') crBackup(); } catch (_) {} }
    S.saved = entry ? '✓ Saved with the game.' : 'Set-up removed for this camera.'; sync();
  }
  async function open() {
    if (!available()) return; const a = angleNow(), p = P(), g = G(), saved = (g.pitchSetup && g.pitchSetup[a.key]) || null;
    try { p.pauseVideo(); } catch (_) {}
    S = { key: a.key, angle: a, refs: saved && Array.isArray(saved.refs) ? saved.refs.map(r => ({ t: +r.t || 0, pts: (r.pts || []).map(q => ({ k: q.k, x: q.x, y: q.y })), ln: (r.ln || []).map(q => ({ l: q.l, x: q.x, y: q.y })) })) : [],
      rev: !!(saved && saved.rev), still: !!(saved && saved.still), draft: null, fit: null, live: null, t: p.getCurrentTime ? p.getCurrentTime() : 0, img: capture(), msg: '', saved: '' };
    refit(); el().style.display = 'flex'; paint();
  }
  function close() { const o = document.getElementById('cps'); if (o) o.style.display = 'none'; loupe(null); S = null; sync(); }

  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', e => { if (S) e.stopImmediatePropagation(); }, true);
  window.cohPitchSetup = { open, close, sync, available, _state: () => S, _fit: refs => fitRefs(refs) };
  setInterval(() => { try { if (!S) sync(); } catch (_) {} }, 1500);
})();
