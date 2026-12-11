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
 * SEVERAL CAMERA POSITIONS (Dec 2026): TV coverage cuts between cameras, so the moments of one video are sorted into camera
 * positions (cohesion-pitch.js cameraGroups) and each position is fitted on its own; a moment is never judged against a
 * camera it was not filmed from. entry.fit is the position with the most moments; with more than one position
 * entry.cams = [{refs:[moment numbers], fit}] lists them all (Playlists tries each).
 * THREE QUICKER WAYS TO LINE A MOMENT UP (Dec 2026), beside clicking named points: ⚡ by itself (the white lines are found
 * and the pitch laid on them), ✋ drag the whole pitch onto the picture, ✨ snap a rough line-up onto the white lines.
 * All three end as ordinary named points, so nothing else changes. Each picture's line-up is also CHECKED against the
 * white lines found in it (how much of the drawn pitch lies on a white line) — a measure that does not depend on the clicks.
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
  // the picture as pixels (960 × 540) for finding its white lines; null when it cannot be read
  function grabPix() { const v = videoEl(); if (!v) return null;
    try { const c = document.createElement('canvas'); c.width = 960; c.height = 540; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(v, 0, 0, 960, 540); return { w: 960, h: 540, ch: 4, data: x.getImageData(0, 0, 960, 540).data }; } catch (_) { return null; } }
  function maskNow() { if (!S || !S.pix) return null; if (!S.mask) { try { S.mask = C().lineMask(S.pix); } catch (_) { S.mask = null; } } return S.mask; }
  const ALL = { A: true, B: true, H: true };
  const tick = () => new Promise(r => setTimeout(r, 30));
  function seek(t) { const p = P(), v = videoEl(); if (!p || !v) return Promise.resolve();
    return new Promise(res => { let done = false; const fin = () => { if (done) return; done = true; v.removeEventListener('seeked', fin); setTimeout(res, 120); };
      v.addEventListener('seeked', fin); try { p.pauseVideo(); p.seekTo(Math.max(0, t), true); } catch (_) {} setTimeout(fin, 4000); }); }

  // ── the fit of this camera (all saved moments, plus the one being lined up) ──
  const refOf = r => ({ pts: r.pts.map(q => ({ k: q.k, x: q.x, y: q.y })), ln: (r.ln || []).map(q => ({ l: q.l, x: q.x, y: q.y })) });
  // the pitch's size as another camera of this game has already found it (the one with the most clicks behind it)
  function gameSize() { const all = (G() && G().pitchSetup) || {}; let best = null;
    Object.keys(all).forEach(k => { const f = all[k] && all[k].fit; if (k === S.key || !f || !f.lenKnown || !(f.err < 6)) return; if (!best || f.n > best.n) best = f; });
    return best ? { len: best.len, wid: best.wid } : null; }
  // one camera position's fit, at the game's size when another camera (or this video's best position) has found it
  function sized(R, free, size, from) {
    if (!size || !free) return free; let fx = null; try { fx = C().cameraFit(R, { size }); } catch (_) {} if (!fx) return free;
    // the game has one pitch: that size is used unless these clicks plainly disagree with it (a single wide shot pins the
    // width only loosely, so a fit that is still fair at the game's size takes that size)
    // (a size borrowed from another camera POSITION of the same video is only a moment or two's estimate: it is taken only
    // while this position's own clicks still fit about as well)
    if (from === 'pos' ? fx.err <= Math.max(free.err * 1.5, free.err + 2) : (!free.parts.lenKnown || fx.err < 10 || fx.err <= Math.max(free.err * 1.5, free.err + 3))) { fx.sizeFrom = from; return fx; }
    if (from === 'game') free.sizeClash = size; return free;
  }
  function fitRefs(refs) { const G = fitGroups(refs), g = G && mainOf(G); return g ? g.fit : null; }      // (kept for the tests: the main position's fit)
  // the moments sorted into camera positions, each fitted on its own → {groups:[{idx, fit}], own, bad} or null
  function fitGroups(refs) {
    if (!refs.length || !C()) return null;
    const R = refs.map(refOf), G = C().cameraGroups(R), gs = gameSize(); if (!G) return null;
    let size = gs, from = 'game', keep = null;
    if (!size && G.groups.length > 1) { keep = G.groups.filter(g => g.fit.parts.lenKnown && g.fit.err < 6).sort((a, b) => b.fit.n - a.fit.n)[0] || null; if (keep) { size = { len: keep.fit.len, wid: keep.fit.wid }; from = 'pos'; } }
    if (size) G.groups.forEach(g => { if (g !== keep) g.fit = sized(g.idx.map(i => R[i]), g.fit, size, from); });
    return G;
  }
  const mainOf = G => (G && G.groups.length ? G.groups.slice().sort((a, b) => b.idx.length - a.idx.length || b.fit.n - a.fit.n)[0] : null);
  const whereOf = (G, i) => { if (!G) return null; for (let gi = 0; gi < G.groups.length; gi++) { const j = G.groups[gi].idx.indexOf(i); if (j >= 0) return { g: G.groups[gi], gi, j, view: G.groups[gi].fit.views[j], err: G.groups[gi].fit.errs[j] }; } return null; };
  function draftOK(d) { return !!(d && C().model({ pts: d.pts, ln: d.ln })); }
  function refit() {
    const d = S.draft, others = S.refs.filter((_, i) => !d || i !== d.idx), ok = d && draftOK(d), use = ok ? others.concat([d]) : others;
    let G = null; try { G = fitGroups(use); } catch (_) { G = null; }
    S.G = G; S.nOther = others.length;
    const w = ok ? whereOf(G, use.length - 1) : null;
    S.live = w ? w.g.fit : null; S.liveView = w ? w.view : null; S.liveErr = w ? w.err : null; S.liveAlone = !!(w && w.g.idx.length === 1 && G.groups.length > 1);
    if (!d) { const m = mainOf(G); S.fit = m ? m.fit : null; }
  }
  // the pitch's size to lay over a picture before anything is known from it
  // (fixed: another camera of the game found it · soft: this video's own moments so far give it — later moments are laid at the
  // same size so that they agree with one another, though the size buttons can still change it)
  function sizeNow() { const gs = gameSize(); if (gs) return { len: gs.len, wid: gs.wid, fixed: true, soft: true }; const others = S.G ? S.G.groups.filter(g => !(S.live && g.fit === S.live && g.idx.length === 1)) : [], m = mainOf({ groups: others });
    return m ? { len: m.fit.len, wid: m.fit.wid, fixed: false, soft: true } : { len: C().DEF_LEN, wid: C().DEF_WID, fixed: false, soft: false }; }
  // ── ✋ ✨ ⚡ the whole pitch laid over the picture (draft.ov = {st:{cam, view, len, wid}, pins:[{X,Y,x,y}], hist}) ──
  const stCopy = st => ({ cam: Object.assign({}, st.cam), view: { pan: st.view.pan, tilt: st.view.tilt, f: st.view.f }, len: st.len, wid: st.wid });
  // the laid pitch becomes the moment's ordinary named points (what is saved, and what every other page reads)
  function ovCommit() { const d = S.draft, o = d && d.ov; if (!o) return;
    let shape = null; try { const st = o.st; shape = C().camPitchShape({ cam: st.cam, len: st.len, wid: st.wid, parts: C().camSees(st) }, st.view); } catch (_) {}
    if (shape) { let q = 0; d.pts = shape.pts.map(p => Object.assign({ seq: ++q }, p)); d.ln = []; d.seq = q; d.sel = null; d.selL = null; o.thin = false; }
    else { d.pts = []; d.ln = []; o.thin = true; }
    refit(); }
  function ovStart(st, msg) { const d = S.draft; if (!d || !st) return; d.ov = { st: stCopy(st), pins: [], hist: [], msg: msg || '', from: d.pts.length ? { pts: d.pts.slice(), ln: d.ln.slice() } : null }; d.nudge = null; ovCommit(); }
  function ovSeed(part) { const d = S.draft, sz = sizeNow();
    if (!part && S.live && S.liveView) return { cam: S.live.cam, view: S.liveView, len: S.live.len, wid: S.live.wid };
    const m = mainOf(S.G), cam = m ? m.fit.cam : null, st = C().camDefault(sz.len, sz.wid, part || 'H');
    if (cam && !cam.k) { const tx = part === 'A' ? 24 : part === 'B' ? sz.len - 24 : sz.len / 2, dx = tx - cam.x, dy = sz.wid * 0.45 - cam.y, dd = Math.hypot(dx, dy);
      return { cam: { x: cam.x, y: cam.y, z: cam.z, roll: cam.roll || 0 }, view: { pan: Math.atan2(dx, dy), tilt: Math.atan2(cam.z, dd), f: FW * Math.hypot(dd, cam.z) / 78 }, len: sz.len, wid: sz.wid }; }
    return st; }
  function ovPush() { const o = S.draft.ov; o.hist.push({ st: stCopy(o.st), pins: o.pins.map(p => Object.assign({}, p)) }); if (o.hist.length > 40) o.hist.shift(); }
  function ovZoom(k, fx, fy) { const d = S.draft, o = d && d.ov; if (!o) return; const g = C().camGround(o.st.cam, o.st.view, fx * FW, fy * FH);
    if (!o.zooming) { ovPush(); o.zooming = true; }
    o.st.view = { pan: o.st.view.pan, tilt: o.st.view.tilt, f: Math.max(120, Math.min(60000, o.st.view.f * k)) }; o.pins = []; d.nudge = null;
    if (g) { const st = C().camDrag(o.st, [{ X: g[0], Y: g[1], x: fx, y: fy }]); if (st) o.st = stCopy(st); }           // the spot under the cursor stays under it
    paint(true); clearTimeout(o.zt); o.zt = setTimeout(() => { o.zooming = false; if (S && S.draft === d) { ovCommit(); paint(); } }, 260); }
  function check(st, parts) { const m = maskNow(); if (!m || !st) return null; try { return C().lineCheck(m, st, parts || C().camSees(st)); } catch (_) { return null; } }
  const rateP = P => P >= 0.7 ? ['good', '✓ Good'] : P >= 0.45 ? ['fair', 'Fair'] : ['poor', '⚠ Poor'];
  function snap() { const d = S.draft; if (!d) return; const m = maskNow();
    const st = d.ov ? d.ov.st : (S.live && S.liveView ? { cam: S.live.cam, view: S.liveView, len: S.live.len, wid: S.live.wid } : null);
    if (!st) { S.msg = 'Line the pitch up roughly first (a few points, or ✋ drag the pitch), then ✨ snaps it onto the white lines.'; return; }
    if (!m || !(m.n >= 60)) { S.msg = '✨ No white pitch lines could be found in this picture, so there is nothing to snap to.'; return; }
    let R = null; try { R = C().camSnap(m, Object.assign(stCopy(st), { parts: C().camSees(st) }), { freeWid: !sizeNow().soft }); } catch (_) {}
    if (!R || !R.ok) { S.msg = '✨ Not snapped: ' + ((R && R.why) || 'the white lines could not be matched') + '.'; return; }
    if (!d.ov) d.ov = { st: stCopy(st), pins: [], hist: [], msg: '', from: { pts: d.pts.slice(), ln: d.ln.slice() } };       // (one ↶ goes back to the points)
    else ovPush();
    d.ov.st = stCopy(R.st); d.ov.pins = []; d.nudge = null;
    d.ov.msg = '✨ Snapped onto the white lines: ' + Math.round(R.after.P * 100) + '% of the drawn pitch now lies on a white line (it was ' + Math.round(R.before.P * 100) + '%). Check it by eye; ↶ undoes it.';
    S.msg = ''; ovCommit(); }
  // ⚡ BY ITSELF: first from the camera positions this video already has (only where the camera points is searched), then
  // from eighteen usual main-stand positions; the best few are snapped onto the white lines and the best of those is shown.
  async function autoLine() { const d = S.draft; if (!d || S.busy) return; const m = maskNow();
    if (!S.pix || !m || !(m.n >= 60)) { S.msg = '⚡ No white pitch lines could be found in this picture. Move to a moment where the lines are clear, or line it up by hand.'; paint(); return; }
    const mine = S, sz = sizeNow(), cands = [], say = async t => { S.busy = t; paint(); await tick(); };
    const groups = (S.G ? S.G.groups : []).filter(g => !(S.live && g.fit === S.live && g.idx.length === 1));
    try {
      await say('⚡ Looking for the pitch lines…');
      for (const g of groups) { if (g.fit.cam.k) continue; const r = C().camPlaceLines(S.pix, { cam: g.fit.cam, len: g.fit.len, wid: g.fit.wid, views: g.fit.views, parts: g.fit.parts }, {});
        if (r && r.view) cands.push({ s: (r.score || 0) + (r.ok ? 0.5 : 0), st: { cam: g.fit.cam, view: r.view, len: g.fit.len, wid: g.fit.wid } }); await tick(); if (S !== mine || S.draft !== d) return; }
      if (!cands.some(c => c.s >= 1.1)) { const P = []; [sz.len / 2, sz.len / 2 - 25, sz.len / 2 + 25].forEach(x => [-20, -45].forEach(y => [10, 22, 34].forEach(z => P.push({ x, y, z, roll: 0 }))));
        for (let i = 0; i < P.length; i++) { await say('⚡ Looking for the pitch lines… ' + (i + 1) + ' of ' + P.length); if (S !== mine || S.draft !== d) return;
          const r = C().camPlaceLines(S.pix, { cam: P[i], len: sz.len, wid: sz.wid, views: [{ pan: 0, tilt: 0.3, f: 1400 }], parts: Object.assign({ lenKnown: true }, ALL) }, {});
          if (r && r.view) cands.push({ s: r.score || 0, st: { cam: P[i], view: r.view, len: sz.len, wid: sz.wid } }); } }
      await say('⚡ Laying the pitch on the lines…');
      let best = null; cands.sort((a, b) => b.s - a.s).slice(0, 5).forEach(c => { let R = null; try { R = C().camSnap(m, Object.assign(stCopy(c.st), { parts: ALL }), { freeWid: !sz.soft, tries: 1 }); } catch (_) {}
        const a = R && (R.after || R.before); if (a && (!best || a.score > best.a.score)) best = { st: R.st, a }; });
      if (S !== mine || S.draft !== d) return; S.busy = '';
      if (!best || best.a.score < 0.5 || best.a.lines < 3) { S.msg = '⚡ The pitch could not be found in this picture by itself' + (best ? ' (the best try only put ' + Math.round(best.a.P * 100) + '% of the pitch on white lines)' : '') + '. Use ✋ Drag the pitch, or click points, then ✨ Snap.'; paint(); return; }
      const sure = best.a.score >= 0.7 && best.a.lines >= 6;
      ovStart(best.st, (sure ? '⚡ Lined up by itself: ' : '⚡ A first try, not a sure one: ') + Math.round(best.a.P * 100) + '% of the drawn pitch lies on a white line, on ' + best.a.lines + ' different lines. ' + (sure ? 'Check it by eye' : 'Check it carefully — drag any line that is off, then ✨ Snap') + ' before you save.');
      S.msg = '';
    } catch (e) { S.busy = ''; S.msg = '⚡ Could not line this picture up by itself (' + (e.message || e) + ').'; }
    paint(); }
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
.cps-tip{color:var(--t2,#a9a9bb);font-size:12px;margin-top:8px}
.cps-ways{display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;margin:0 0 8px}.cps-ways button{padding:8px 4px;line-height:1.2;min-height:48px}.cps-ways button small{display:block;font:500 10.5px Barlow,sans-serif;letter-spacing:0;color:var(--t2,#a9a9bb);text-transform:none}
.cps-row{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:6px 0}.cps-row button{flex:1;min-width:0;padding:7px 6px}.cps-row span{font-size:12px;color:var(--t2,#a9a9bb)}
.cps-pic svg.grab{cursor:grab}.cps-pic svg.grabbing{cursor:grabbing}
.cps-busy{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(8,9,13,.55);font:800 20px 'Barlow Condensed',sans-serif;letter-spacing:.5px;color:#fff;z-index:3}
.cps-pos{font:800 12px 'Barlow Condensed',sans-serif;letter-spacing:.8px;text-transform:uppercase;color:#4fc3f7;margin:12px 0 5px}`;
    document.head.appendChild(st); }
  function el() { let o = document.getElementById('cps'); if (o) return o; css();
    o = document.createElement('div'); o.id = 'cps'; o.className = 'cps'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', 'Pitch set-up');
    o.innerHTML = '<div class="cps-h"><b>📐 Pitch set-up</b><span id="cpsSub"></span><button type="button" class="x" data-a="close">✕ Close</button></div>'
      + '<div class="cps-b"><div class="cps-side" id="cpsSide"></div><div class="cps-main"><div class="cps-stage"><div class="cps-pic" id="cpsPic"><img id="cpsImg" alt=""><svg id="cpsSvg" xmlns="http://www.w3.org/2000/svg"></svg></div><div class="cps-busy" id="cpsBusy" style="display:none"></div></div><div class="cps-bar" id="cpsBar"></div></div></div>';
    document.body.appendChild(o);
    const lp = document.createElement('div'); lp.id = 'cpsLoupe'; lp.className = 'cps-loupe'; lp.innerHTML = '<i></i><b></b>'; document.body.appendChild(lp);
    o.addEventListener('click', onClick);
    const sv = o.querySelector('#cpsSvg');
    sv.addEventListener('pointerdown', onDown); sv.addEventListener('pointermove', onMove); sv.addEventListener('pointerup', onUp); sv.addEventListener('pointerleave', () => loupe(null));
    sv.addEventListener('wheel', e => { const d = S && S.draft; if (!d || !d.ov || S.busy) return; e.preventDefault(); const [x, y] = frac(e); ovZoom(Math.exp(-Math.max(-80, Math.min(80, e.deltaY)) * 0.0022), x, y); }, { passive: false });
    window.addEventListener('resize', () => { if (S) paint(); });
    return o; }
  const frac = e => { const r = document.getElementById('cpsSvg').getBoundingClientRect(); return [(e.clientX - r.left) / (r.width || 1), (e.clientY - r.top) / (r.height || 1), r]; };
  function loupe(e) { const lp = document.getElementById('cpsLoupe'); if (!lp) return; const d = S && S.draft;
    if (!e || !d || !S.img || S.busy || !(d.ov ? d.drag : (d.sel || d.selL || d.drag))) { lp.style.display = 'none'; return; }
    const [fx, fy, r] = frac(e), Z = 4, D = 160; if (lp._src !== S.img) { lp.style.backgroundImage = 'url("' + S.img + '")'; lp._src = S.img; }
    lp.style.backgroundSize = (r.width * Z) + 'px ' + (r.height * Z) + 'px'; lp.style.backgroundPosition = (D / 2 - fx * r.width * Z) + 'px ' + (D / 2 - fy * r.height * Z) + 'px';
    let x = e.clientX + 26, y = e.clientY - D - 26; if (x + D > innerWidth - 6) x = e.clientX - D - 26; if (y < 6) y = e.clientY + 26; lp.style.left = x + 'px'; lp.style.top = y + 'px'; lp.style.display = 'block'; }
  function onDown(e) { const d = S && S.draft; if (!d || S.busy) return; e.preventDefault(); const [x, y, r] = frac(e), sv = e.currentTarget;
    if (d.ov) { const o = d.ov; clearTimeout(o.zt); o.zooming = false;
      // a pin already there is picked up again; otherwise the drawn line under the cursor is grabbed (or, on open grass, that spot of the pitch)
      let pin = o.pins.find(q => Math.hypot((q.x - x) * r.width, (q.y - y) * r.height) <= 12);
      if (!pin) { const near = C().camNearest(o.st, x, y, 18 * FW / (r.width || FW)), g = near ? [near.X, near.Y] : C().camGround(o.st.cam, o.st.view, x * FW, y * FH);
        if (!g || g[0] < -40 || g[0] > o.st.len + 40 || g[1] < -40 || g[1] > o.st.wid + 40) { S.msg = 'Take hold of a pitch line (or the grass inside the pitch) and drag it to where it belongs in the picture.'; paint(); return; }
        ovPush(); pin = { X: g[0], Y: g[1], x, y }; o.pins.push(pin); if (o.pins.length > 16) o.pins.shift(); } else ovPush();
      o.start = stCopy(o.st); o.msg = ''; d.drag = pin; try { sv.setPointerCapture(e.pointerId); } catch (_) {} S.msg = ''; paint(true); loupe(e); return; }
    const near = d.pts.concat(d.ln).find(q => Math.hypot((q.x - x) * r.width, (q.y - y) * r.height) <= 12);
    if (near) { d.drag = near; if (near.k) { d.sel = near.k; d.selL = null; } else { d.selL = near.l; d.sel = null; } }
    else if (d.selL) { if (d.ln.length >= 24) { S.msg = 'That is the most line clicks a line-up can hold (24).'; paint(); return; } const q = { l: d.selL, x, y, seq: ++d.seq }; d.ln.push(q); d.drag = q; }
    else if (d.sel) { let q = d.pts.find(t => t.k === d.sel); if (q) { q.x = x; q.y = y; } else { if (d.pts.length >= 30) { S.msg = 'That is the most points a line-up can hold (30).'; paint(); return; } q = { k: d.sel, x, y, seq: ++d.seq }; d.pts.push(q); } d.drag = q; }
    else { S.msg = 'Pick a point or a line on the little pitch first, then click it on the picture.'; paint(); return; }
    try { sv.setPointerCapture(e.pointerId); } catch (_) {} S.msg = ''; paint(true); loupe(e); }
  function ovSolve(from) { const o = S.draft.ov; let st = null; try { st = C().camDrag(from || o.st, o.pins); } catch (_) {} if (st && st.cam) o.st = stCopy(st); }
  function onMove(e) { const d = S && S.draft; if (!d || S.busy) return; loupe(e); if (!d.drag) return; const [x, y] = frac(e); d.drag.x = Math.max(-0.5, Math.min(1.5, x)); d.drag.y = Math.max(-0.5, Math.min(1.5, y)); if (d.ov) ovSolve(d.ov.start); paint(true); }
  function onUp() { const d = S && S.draft; if (!d || !d.drag) return; d.nudge = d.drag; if (d.drag.k) d.sel = null; d.drag = null; if (d.ov) ovCommit(); else refit(); paint(); }
  // While the set-up is open NO key reaches Code Room (its tag / play shortcuts would act on the game behind the window):
  // this listener is added when the file loads — before Code Room's own — so it runs first.
  function onKey(e) { if (!S) return; e.stopImmediatePropagation();
    if (e.metaKey || e.ctrlKey) return;                       // (browser shortcuts still work)
    if (e.key === 'Escape') { e.preventDefault(); if (S.busy) return; if (S.draft) { S.draft = null; refit(); paint(); } else close(); return; }
    if (e.key !== 'Tab' && e.key !== 'Enter') e.preventDefault();
    const d = S.draft; if (!d || S.busy || !d.nudge || !/^Arrow/.test(e.key) || e.altKey) return;
    const r = document.getElementById('cpsSvg').getBoundingClientRect(), n = e.shiftKey ? 5 : 1;
    d.nudge.x += (e.key === 'ArrowLeft' ? -n : e.key === 'ArrowRight' ? n : 0) / (r.width || 1); d.nudge.y += (e.key === 'ArrowUp' ? -n : e.key === 'ArrowDown' ? n : 0) / (r.height || 1);
    if (d.ov) { ovSolve(); ovCommit(); } else refit(); paint(); }
  async function onClick(e) {
    const kp = e.target.closest && e.target.closest('.cp-kp'), ln = !kp && e.target.closest && e.target.closest('.cp-ln');
    if (S && S.busy) { const c = e.target.closest && e.target.closest('[data-a="close"]'); if (c) close(); return; }
    if (S && S.draft && !S.draft.ov && (kp || ln)) { if (kp) { S.draft.sel = kp.getAttribute('data-k'); S.draft.selL = null; } else { S.draft.selL = ln.getAttribute('data-l'); S.draft.sel = null; } S.msg = ''; paint(); return; }
    const b = e.target.closest && e.target.closest('[data-a]'); if (!b || !S) return; const a = b.dataset.a, d = S.draft;
    if (a === 'close') return close();
    if (a === 'step') { await goTo(S.t + (+b.dataset.d)); return; }
    if (a === 'new') { S.draft = { t: S.t, pts: [], ln: [], sel: 'A20a', selL: null, seq: 0, idx: -1 }; S.msg = ''; refit(); paint(); return; }
    if (a === 'open') { const i = +b.dataset.i, r = S.refs[i]; if (!r) return; await goTo(r.t); let q = 0; S.draft = { t: r.t, pts: r.pts.map(p => Object.assign({ seq: ++q }, p)), ln: (r.ln || []).map(p => Object.assign({ seq: ++q }, p)), sel: null, selL: null, seq: q, idx: i }; refit(); paint(); return; }
    if (a === 'del') { const i = +b.dataset.i; if (!S.refs[i] || !confirm('Remove the moment at ' + fmtT(S.refs[i].t) + ' from this camera’s set-up?')) return; S.refs.splice(i, 1); S.draft = null; refit(); await persist(); paint(); return; }
    if (a === 'auto' && d) { await autoLine(); return; }
    if (a === 'snap' && d) { snap(); paint(); return; }
    if (a === 'lay' && d) { const part = b.dataset.p || ''; if (d.ov) { ovPush(); d.ov.st = stCopy(ovSeed(part || 'H')); d.ov.pins = []; d.ov.msg = ''; d.nudge = null; ovCommit(); } else ovStart(ovSeed(part), ''); S.msg = ''; paint(); return; }
    if (a === 'zoom' && d && d.ov) { ovZoom(+b.dataset.k, 0.5, 0.5); return; }
    if (a === 'size' && d && d.ov) { const o = d.ov; ovPush(); if (b.dataset.f === 'len') o.st.len = Math.max(120, Math.min(160, o.st.len + (+b.dataset.d))); else o.st.wid = Math.max(70, Math.min(100, o.st.wid + (+b.dataset.d))); o.pins = []; d.nudge = null; ovCommit(); paint(); return; }
    if (a === 'points' && d && d.ov) { d.ov = null; d.nudge = null; refit(); paint(); return; }
    if (a === 'undo' && d && d.ov) { const o = d.ov, h = o.hist.pop(); if (h) { o.st = h.st; o.pins = h.pins; o.msg = ''; d.nudge = null; ovCommit(); } else if (o.from) { d.pts = o.from.pts; d.ln = o.from.ln; d.ov = null; refit(); } else { d.ov = null; d.pts = []; d.ln = []; d.sel = 'A20a'; refit(); } paint(); return; }
    if (a === 'reset' && d && d.ov) { d.ov = null; d.pts = []; d.ln = []; d.sel = 'A20a'; d.selL = null; d.nudge = null; S.msg = ''; refit(); paint(); return; }
    if (a === 'undo' && d) { const all = d.pts.map(q => [q, d.pts]).concat(d.ln.map(q => [q, d.ln])); if (all.length) { const l = all.reduce((x, y) => ((y[0].seq || 0) >= (x[0].seq || 0) ? y : x)); l[1].splice(l[1].indexOf(l[0]), 1); d.nudge = null; refit(); paint(); } return; }
    if (a === 'reset' && d) { d.pts = []; d.ln = []; d.sel = 'A20a'; d.selL = null; d.nudge = null; refit(); paint(); return; }
    if (a === 'cancel') { S.draft = null; refit(); paint(); return; }
    if (a === 'save' && d) { if (!draftOK(d)) return; const r = { t: Math.round(d.t * 100) / 100, pts: d.pts.map(q => ({ k: q.k, x: Math.round(q.x * 10000) / 10000, y: Math.round(q.y * 10000) / 10000 })) };
      if (d.ln.length) r.ln = d.ln.map(q => ({ l: q.l, x: Math.round(q.x * 10000) / 10000, y: Math.round(q.y * 10000) / 10000 }));
      if (d.idx >= 0) S.refs[d.idx] = r; else S.refs.push(r); S.refs.sort((x, y) => x.t - y.t); S.draft = null; refit(); await persist(); paint(); return; }
    if (a === 'rev') { S.rev = b.dataset.v === '1'; await persist(); paint(); return; }
    if (a === 'still') { S.still = b.dataset.v === '1'; await persist(); paint(); return; }
  }
  async function goTo(t) { await seek(t); const p = P(); S.t = p && p.getCurrentTime ? p.getCurrentTime() : t; S.img = capture() || S.img; S.pix = grabPix(); S.mask = null; paint(); }

  // ── drawing ──
  function overlay(W, H, fast) {
    const d = S.draft; let o = '';
    if (d && d.ov) {                                      // the whole pitch laid over the picture, and the pins that hold it
      const st = d.ov.st; o += C().camLinesSvg({ cam: st.cam, len: st.len, wid: st.wid, parts: ALL }, { pan: st.view.pan, tilt: st.view.tilt, f: st.view.f }, W, H, { color: '#7fe9ff', opacity: 0.92 });
      d.ov.pins.forEach(q => { const x = q.x * W, y = q.y * H, on = q === d.drag || q === d.nudge, c = on ? '#ffd600' : '#ff9f43';
        o += '<circle cx="' + x + '" cy="' + y + '" r="' + (on ? 8 : 6) + '" fill="' + c + '" fill-opacity=".4" stroke="' + c + '" stroke-width="2.2"/><circle cx="' + x + '" cy="' + y + '" r="1.7" fill="#fff"/>'; });
      return o; }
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
    } else if (S.G) {                                     // not lining up: the saved moment on screen shows its lines
      const i = S.refs.findIndex(r => Math.abs(r.t - S.t) < 0.3), w = i >= 0 ? whereOf(S.G, i) : null; if (w && w.view) o += C().camLinesSvg(w.g.fit, w.view, W, H, { color: '#7fe9ff', opacity: 0.85 });
    }
    return o;
  }
  function paint(fast) {
    const o = el(), sv = o.querySelector('#cpsSvg'), img = o.querySelector('#cpsImg'), pic = o.querySelector('#cpsPic'); if (!S) return;
    if (S.img && img.getAttribute('src') !== S.img) img.src = S.img;
    // the picture keeps the video's 16:9 shape inside whatever room the window has
    { const st = pic.parentNode.getBoundingClientRect(), w = Math.max(160, Math.min(st.width, st.height * 16 / 9)); pic.style.width = Math.floor(w) + 'px'; pic.style.height = Math.floor(w * 9 / 16) + 'px'; }
    const r = pic.getBoundingClientRect(), W = Math.max(1, r.width), H = Math.max(1, r.height); sv.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    { const dd = S.draft, ov = !!(dd && dd.ov); sv.classList.toggle('edit', !!dd && !ov); sv.classList.toggle('grab', ov && !dd.drag); sv.classList.toggle('grabbing', ov && !!dd.drag); }
    sv.innerHTML = overlay(W, H, fast); if (fast) return;
    if (S.busy || (S.draft && S.draft.ov && !S.draft.drag) || !S.draft) loupe(null);
    { const bz = o.querySelector('#cpsBusy'); bz.style.display = S.busy ? 'flex' : 'none'; bz.textContent = S.busy || ''; }
    const d = S.draft, F = d ? S.live : S.fit, a = S.angle;
    o.querySelector('#cpsSub').innerHTML = E((G().title || '') + ' · camera: ') + '<b style="font:800 14px Barlow Condensed,sans-serif;color:#4fc3f7">' + E(a.label) + '</b> <span>· to set up another camera, close this and switch to it in Code Room</span>';
    let h = '';
    if (d && d.ov) {
      const ov = d.ov, st = ov.st, sz = sizeNow(), ck = check(st), rt = ck ? rateP(ck.P) : null, np = ov.pins.length;
      h += '<h4>' + (d.idx >= 0 ? 'Moment at ' + fmtT(d.t) : 'New moment at ' + fmtT(d.t)) + ' · the pitch laid over the picture</h4>'
        + '<div class="cps-step"><b>Drag any pitch line onto the same line in the picture.</b> The first drag slides the whole pitch; each one after pins that spot and the rest turns, zooms and tilts around your pins. Scroll to zoom. ← ↑ → ↓ nudge the last pin.</div>'
        + (ov.msg ? '<div class="cps-box note">' + E(ov.msg) + '</div>' : '') + (S.msg ? '<div class="cps-box warn">' + E(S.msg) + '</div>' : '')
        + (ov.thin ? '<div class="cps-box warn">⚠ Too little of the pitch is inside the picture to save this — zoom out or slide the pitch into view.</div>' : '')
        + '<div class="cps-box ' + (rt ? rt[0] : '') + '">' + (ck ? '<b>White-line check: ' + rt[1] + '</b> — ' + Math.round(ck.P * 100) + '% of the drawn pitch lies on a white line found in the picture' + (ck.P < 0.7 ? '. ✨ Snap usually tightens it once the lines are close.' : '.') : 'No white pitch lines could be found in this picture to check against — judge it by eye.')
          + '<br><small style="color:var(--t2,#a9a9bb)">' + np + ' pin' + (np === 1 ? '' : 's') + ' · pitch ' + st.len + ' × ' + st.wid + ' m' + (sz.fixed ? ' (the size another camera of this game found)' : '') + '</small></div>'
        + '<div class="cps-row"><button type="button" class="blue" data-a="snap">✨ Snap to the white lines</button></div>'
        + '<div class="cps-row"><button type="button" data-a="zoom" data-k="0.9">− Zoom out</button><button type="button" data-a="zoom" data-k="1.1111">＋ Zoom in</button></div>'
        + '<div class="cps-row"><span style="flex:none">Lay it again at the:</span><button type="button" data-a="lay" data-p="A">◀ Left</button><button type="button" data-a="lay" data-p="H">Middle</button><button type="button" data-a="lay" data-p="B">Right ▶</button></div>'
        + (sz.fixed ? '' : '<div class="cps-row"><span style="flex:none">Pitch size:</span><button type="button" data-a="size" data-f="len" data-d="-2.5">Shorter</button><button type="button" data-a="size" data-f="len" data-d="2.5">Longer</button><button type="button" data-a="size" data-f="wid" data-d="-1">Narrower</button><button type="button" data-a="size" data-f="wid" data-d="1">Wider</button></div>')
        + '<div class="cps-bar" style="padding-top:2px"><button type="button" data-a="undo">↶ Undo</button><button type="button" data-a="points" title="Go on with named points instead (the pitch stays where it is)">● Points</button><span style="flex:1"></span><button type="button" data-a="cancel">Cancel</button><button type="button" class="pri" data-a="save"' + (draftOK(d) ? '' : ' disabled') + '>✓ Save this moment</button></div>'
        + (S.liveAlone ? '<div class="cps-box note">📷 This moment is from a <b>different camera position</b> than the other ' + S.nOther + ' moment' + (S.nOther === 1 ? '' : 's') + ' (TV coverage cuts between cameras). It is kept as a camera position of its own.</div>' : '')
        + '<div class="cps-tip">Left / right goal are as THIS camera sees the pitch. It is saved as an ordinary line-up, so you can open it again and move single points.</div>';
    } else if (d) {
      const M = C().model({ pts: d.pts, ln: d.ln }), n = d.pts.length, nl = d.ln.length, kp = C().keypoints((F || M || {}).len, (F || M || {}).wid), LD = C().lineDefs((F || M || {}).len, (F || M || {}).wid), sel = d.sel && kp[d.sel], selL = d.selL && LD[d.selL];
      const lc = {}; d.ln.forEach(t => { lc[t.l] = (lc[t.l] || 0) + 1; });
      const mine = F && S.liveView ? S.liveErr : (M ? M.err : null), rt = mine != null ? rate(mine) : null;
      const ck = F && S.liveView ? check({ cam: F.cam, view: S.liveView, len: F.len, wid: F.wid }, F.parts) : null, rc = ck ? rateP(ck.P) : null;
      let odd = null; if (M && mine >= 5) { try { odd = C().oddClick({ pts: d.pts.map(q => ({ k: q.k, x: q.x, y: q.y })), ln: d.ln.map(q => ({ l: q.l, x: q.x, y: q.y })) }); } catch (_) {} }
      h += '<h4>' + (d.idx >= 0 ? 'Moment at ' + fmtT(d.t) : 'New moment at ' + fmtT(d.t)) + '</h4>'
        + '<div class="cps-ways"><button type="button" data-a="auto" title="COHESION finds the white lines in this picture and lays the pitch on them">⚡ By itself<small>finds the lines</small></button><button type="button" data-a="lay" title="The whole pitch is laid over the picture: drag its lines onto the real ones">✋ Drag the pitch<small>lay it over</small></button><button type="button" data-a="snap"' + (F && S.liveView ? '' : ' disabled') + ' title="A rough line-up is pulled onto the white lines in the picture">✨ Snap<small>onto the lines</small></button></div>'
        + '<div class="cps-step">' + (sel ? '<b>Now click: ' + E(sel.label) + '</b> on the picture' : selL ? '<b>Now click anywhere along: ' + E(selL.label) + '</b> — several clicks, spread along it, are best' : 'Or pick a point (dot) or a line on the pitch below, then click it on the picture. Drag to adjust; ← ↑ → ↓ nudge.') + '</div>'
        + C().diagramSvg((F || M || {}).len, (F || M || {}).wid, 300, { sel: d.sel, placed: d.pts.map(t => t.k), lines: lc, selLine: d.selL })
        + (S.msg ? '<div class="cps-box warn">' + E(S.msg) + '</div>' : '')
        + '<div class="cps-box ' + (rt ? rt[0] : '') + '">' + n + ' point' + (n === 1 ? '' : 's') + (nl ? ' + ' + nl + ' line click' + (nl === 1 ? '' : 's') : '') + ' · '
          + (mine != null ? rt[1] + ' fit — the clicks sit ' + mine.toFixed(1) + ' px from the lines' : (n >= 4 ? '⚠ These points can’t pin the view down — spread them out (not all on one line)' : 'Place ' + Math.max(0, 4 - n) + ' more point' + (4 - n === 1 ? '' : 's') + ' (a line click can stand in for the 4th)')) + '</div>';
      if (ck) h += '<div class="cps-box ' + rc[0] + '"><b>White-line check: ' + rc[1] + '</b> — ' + Math.round(ck.P * 100) + '% of the drawn pitch lies on a white line found in the picture' + (ck.P < 0.7 ? '. The clicks can fit and the far-off lines still be out: <b>✨ Snap</b> pulls them all onto the white lines.' : '.') + '</div>';
      if (odd) h += '<div class="cps-box warn">⚠ <b>' + E((kp[odd.k] || { label: odd.k }).label) + '</b> does not agree with the other points: they put it ' + Math.round(odd.off) + ' px from where it was clicked. Check that it is the right mark, or drag it.</div>';
      if (S.liveAlone) h += '<div class="cps-box note">📷 This moment is from a <b>different camera position</b> than the other ' + S.nOther + ' moment' + (S.nOther === 1 ? '' : 's') + ' (TV coverage cuts between cameras). It is judged on its own clicks and kept as a camera position of its own.</div>';
      if (M) { const ys = d.pts.map(q => (M.kp[q.k] || {}).Y).concat(d.ln.map(q => { const g = C().toGround(M, q.x, q.y); return g ? g[1] : null; })).filter(v => v != null), near = ys.filter(v => v < M.wid * 0.45).length, far = ys.filter(v => v > M.wid * 0.55).length;
        if (near < 2 || far < 2) h += '<div class="cps-box warn">⚠ Only ' + ((near < 2 ? near : far) ? 'one click is' : 'no clicks are') + ' on the ' + (near < 2 ? 'camera' : 'far') + ' side of the pitch, so the lines there are a guess. Add a point there, pick a line and click along it on that side — or press ✨ Snap.</div>'; }
      if (F && F.cam && F.cam.k) h += '<div class="cps-box note">🔍 Wide lens: this camera bends straight lines, so the pitch lines are drawn with the same bend. Clicks near the left and right edges of the picture help most.</div>';
      h += '<div class="cps-bar" style="padding-top:2px"><button type="button" data-a="undo"' + (n + nl ? '' : ' disabled') + '>↶ Last point</button><button type="button" data-a="reset"' + (n + nl ? '' : ' disabled') + '>Reset</button><span style="flex:1"></span><button type="button" data-a="cancel">Cancel</button><button type="button" class="pri" data-a="save"' + (M ? '' : ' disabled') + '>✓ Save this moment</button></div>'
        + '<div class="cps-tip">Left / right goal and “camera side” are as THIS camera sees the pitch. When a line’s end is out of the picture, pick the line itself and click anywhere along it. A zoomed view follows the cursor.</div>';
    } else {
      h += '<h4>Moments lined up on this camera</h4>';
      if (!S.refs.length) h += '<div class="cps-box">None yet. Pause on a moment where the pitch lines are clear and press <b>＋ Line up this moment</b> — then <b>⚡ By itself</b>, <b>✋ Drag the pitch</b> or click points. A camera that turns and zooms needs two to four moments looking at different parts of the pitch; a camera that never moves needs one.</div>';
      const G = S.G, NG = G ? G.groups.length : 0, order = G ? G.groups.slice().sort((x, y) => S.refs[x.idx[0]].t - S.refs[y.idx[0]].t) : [];
      const row = (i, e) => { const r = S.refs[i], rt = e != null ? rate(e) : null;
        return '<div class="cps-box cps-ref ' + (rt ? rt[0] : e === null ? 'poor' : '') + '"><div class="i"><b>' + fmtT(r.t) + '</b><small>' + r.pts.length + ' point' + (r.pts.length === 1 ? '' : 's') + ((r.ln || []).length ? ' + ' + r.ln.length + ' line click' + (r.ln.length === 1 ? '' : 's') : '') + (e != null ? ' · ' + rt[1] + ' (' + e.toFixed(1) + ' px)' : ' · ⚠ these clicks cannot be solved') + '</small></div><button type="button" data-a="open" data-i="' + i + '">Open</button><button type="button" data-a="del" data-i="' + i + '" aria-label="Remove this moment">🗑</button></div>'; };
      if (NG > 1) h += '<div class="cps-box note">📷 This video shows the pitch from <b>' + NG + ' camera positions</b> (TV coverage cuts between cameras). Each position is fitted from its own moments, so one never spoils another.</div>';
      order.forEach((g, n) => { const F2 = g.fit, rt = rate(F2.err), refsG = g.idx.map(i => S.refs[i]);
        if (NG > 1) h += '<div class="cps-pos">Camera position ' + (n + 1) + ' · ' + g.idx.length + ' moment' + (g.idx.length === 1 ? '' : 's') + '</div>';
        g.idx.slice().sort((a2, b2) => S.refs[a2].t - S.refs[b2].t).forEach(i => { h += row(i, F2.errs[g.idx.indexOf(i)]); });
        h += (NG > 1 ? '' : '<h4>This camera</h4>') + '<div class="cps-box ' + rt[0] + '"><b>' + rt[1] + '</b> — ' + F2.n + ' clicks over ' + g.idx.length + ' moment' + (g.idx.length === 1 ? '' : 's') + ' sit ' + F2.err.toFixed(1) + ' px from the lines.<br>'
          + (F2.parts.lenKnown ? 'Pitch <b>' + F2.len + ' × ' + F2.wid + ' m</b>' + (F2.sizeFrom === 'game' ? ' (the size another camera of this game found)' : F2.sizeFrom === 'pos' ? ' (the size another camera position of this video found)' : ' (worked out from the clicks)') + '.' : '<b>Pitch length not known yet</b>: the clicks are all at one end. Line up a moment that shows the halfway line or the other end.')
          + '<br><small style="color:var(--t2,#a9a9bb)">Camera about ' + Math.round(Math.hypot(Math.min(Math.max(F2.cam.x, 0), F2.len) - F2.cam.x, Math.min(Math.max(F2.cam.y, 0), F2.wid) - F2.cam.y)) + ' m back from the pitch, ' + Math.round(F2.cam.z) + ' m up' + (F2.cam.k ? ' · wide lens' : '') + '.</small></div>'
          + '<div class="cps-box">' + E(coverage(F2, refsG)) + '</div>'
          + (F2.sizeClash ? '<div class="cps-box warn">⚠ This camera’s clicks give a different pitch size (' + F2.len + ' × ' + F2.wid + ' m) from another camera of this game (' + F2.sizeClash.len + ' × ' + F2.sizeClash.wid + ' m). Check the points on both.</div>' : ''); });
      if (G && G.bad.length) { h += '<div class="cps-pos" style="color:#ff5252">Not solved</div>'; G.bad.forEach(i => { h += row(i, null); }); }
      h += '<button type="button" class="blue" data-a="new" style="width:100%;margin-top:6px">＋ Line up this moment (' + fmtT(S.t) + ')</button>';
      if (S.fit && a.idx > 0) h += '<div class="cps-box ask" style="margin-top:8px">The goal marked as the <b>LEFT goal</b> on this camera: on the <b>main camera</b>, which goal is it?<div class="cps-seg"><button type="button" data-a="rev" data-v="0" class="' + (S.rev ? '' : 'on') + '">◀ Its left goal</button><button type="button" data-a="rev" data-v="1" class="' + (S.rev ? 'on' : '') + '">Its right goal ▶</button></div></div>';
      // DOES THE CAMERA MOVE? A fixed wide camera (a "tactical" shot) shows the same view all match: its set-up view is then used
      // for every moment as it is. A camera that follows play is found afresh on each moment from the pitch lines in the picture.
      // (Not asked when the video cuts between camera positions: such a video never shows one unchanging view.)
      if (S.fit && NG === 1) h += '<div class="cps-box ask" style="margin-top:8px">Does this camera move during the match?<div class="cps-seg"><button type="button" data-a="still" data-v="0" class="' + (S.still ? '' : 'on') + '">It follows play</button><button type="button" data-a="still" data-v="1" class="' + (S.still ? 'on' : '') + '">It never moves</button></div>'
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
    const g = G(); if (!g) return; const F = S.fit, GR = S.G;
    const ser = f => { const o = { len: f.len, wid: f.wid, cam: { x: +f.cam.x.toFixed(2), y: +f.cam.y.toFixed(2), z: +f.cam.z.toFixed(2), roll: +(f.cam.roll || 0).toFixed(5) }, views: f.views.map(v => ({ pan: +v.pan.toFixed(6), tilt: +v.tilt.toFixed(6), f: +v.f.toFixed(1) })),
      err: +f.err.toFixed(2), errs: f.errs.map(e => +e.toFixed(2)), n: f.n, lenKnown: !!f.parts.lenKnown, at: new Date().toISOString() }; if (f.cam.k) o.cam.k = +f.cam.k.toFixed(4); return o; };
    const entry = S.refs.length ? { refs: S.refs.map(r => Object.assign({ t: r.t }, refOf(r), (r.ln || []).length ? {} : { ln: undefined })) } : null;
    if (entry) { entry.refs.forEach(r => { if (!r.ln || !r.ln.length) delete r.ln; }); if (S.rev) entry.rev = true; if (S.still && !(GR && GR.groups.length > 1)) entry.still = true;
      if (F) entry.fit = ser(F);
      // more than one camera position: all of them, each with the numbers of its moments (entry.fit stays the main one)
      if (GR && GR.groups.length > 1) entry.cams = GR.groups.map(q => ({ refs: q.idx.slice(), fit: ser(q.fit) })); }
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
      rev: !!(saved && saved.rev), still: !!(saved && saved.still), draft: null, fit: null, live: null, t: p.getCurrentTime ? p.getCurrentTime() : 0, img: capture(), pix: grabPix(), mask: null, busy: '', msg: '', saved: '' };
    refit(); el().style.display = 'flex'; paint();
  }
  function close() { const o = document.getElementById('cps'); if (o) o.style.display = 'none'; loupe(null); S = null; sync(); }

  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', e => { if (S) e.stopImmediatePropagation(); }, true);
  window.cohPitchSetup = { open, close, sync, available, _state: () => S, _fit: refs => fitRefs(refs), _groups: refs => fitGroups(refs) };
  setInterval(() => { try { if (!S) sync(); } catch (_) {} }, 1500);
})();
