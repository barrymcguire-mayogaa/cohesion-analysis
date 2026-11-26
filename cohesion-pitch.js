/* COHESION — 📐 lining a GAA pitch up with a video frame (Barry, Nov 2026).
 *
 * The analyst picks 4 or more known points of the pitch (where the 13 / 20 / 45 / 65 m lines meet the sidelines, the
 * rectangles' corners, the goalposts, the penalty spot, the halfway line…) and clicks the same spots on the paused
 * frame. A homography (the camera's view of the flat pitch) is fitted to those pairs; with it COHESION can:
 *   · draw every pitch line in perspective over the picture            linesSvg(model, W, H)
 *   · size a ring or spotlight so it lies on the grass                  groundEllipse(model, x, y, metres)
 *   · measure a distance on the grass                                   groundDist(model, a, b)
 *   · 👥 place the players at their spots and read the team shapes        positions / posMap / posFrameSvg
 *
 * PITCH COORDINATES (metres): X along the pitch from the LEFT goal's line (0, end A) to the RIGHT goal's (len, end B), as the
 * main camera sees them; Y across from the sideline nearest the camera (0) to the far one (wid). Markings follow COHESION's own true-scale pitch art (cohesion-graphics.js shotPitchArt):
 * 13, 20, 45, 65 m lines from each end; large rectangle 19 × 13 m; small rectangle 14 × 4.5 m; goal 6.5 m wide;
 * penalty spot 11 m; the D = 13 m from the middle of the 20 m line (beyond it); the 40 m two-point arc centred on the
 * goal, from the 20 m line out; halfway line. GAA pitches are 130–145 m × 80–90 m: the size is set per drawing.
 *
 * IMAGE COORDINATES: fractions (0–1) of the video's 16:9 picture, as the drawing engine stores shapes. The fit works
 * in a nominal 1600 × 900 frame, so it does not depend on the size the video is shown at.
 *
 * The calibration travels inside the drawing as a shape {type:'pitch', len, wid, pts:[{k, x, y}], show?}
 * (cohesion-tele.js renders it; netlify/lib/telestration.js whitelists it).
 */
(function (root) {
  'use strict';
  const FW = 1600, FH = 900;
  const DEF_LEN = 140, DEF_WID = 85;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ── the GAA pitch's known points ──
  // id → {X, Y, label}; end A ids start with A, end B with B, halfway with H. Each end's points mirror the other's.
  function keypoints(len, wid) {
    len = +len || DEF_LEN; wid = +wid || DEF_WID;
    const m = wid / 2, out = {};
    const end = (E, f) => {
      const X = d => E === 'A' ? d : len - d, nm = E === 'A' ? 'Left goal' : 'Right goal';   // as the camera sees the pitch
      const add = (id, d, y, label) => { out[E + id] = { X: X(d), Y: y, label: nm + ' · ' + label, end: E }; };
      add('c0', 0, 0, 'corner (camera side)'); add('c1', 0, wid, 'corner (far side)');
      [13, 20, 45, 65].forEach(d => { add(d + 'a', d, 0, d + ' m line, camera side'); add(d + 'b', d, wid, d + ' m line, far side'); });
      add('gp0', 0, m - 3.25, 'goalpost (camera side)'); add('gp1', 0, m + 3.25, 'goalpost (far side)');
      add('sr0', 0, m - 7, 'small rectangle, goal line (camera side)'); add('sr1', 0, m + 7, 'small rectangle, goal line (far side)');
      add('sf0', 4.5, m - 7, 'small rectangle, front (camera side)'); add('sf1', 4.5, m + 7, 'small rectangle, front (far side)');
      add('lr0', 0, m - 9.5, 'large rectangle, goal line (camera side)'); add('lr1', 0, m + 9.5, 'large rectangle, goal line (far side)');
      add('lf0', 13, m - 9.5, 'large rectangle, front (camera side)'); add('lf1', 13, m + 9.5, 'large rectangle, front (far side)');
      add('pen', 11, m, 'penalty spot');
      add('d0', 20, m - 13, 'D meets the 20 m line (camera side)'); add('d1', 20, m + 13, 'D meets the 20 m line (far side)'); add('dt', 33, m, 'top of the D');
      const a20 = Math.sqrt(40 * 40 - 20 * 20);
      add('ar0', 20, m - a20, '2-pt arc meets the 20 m line (camera side)'); add('ar1', 20, m + a20, '2-pt arc meets the 20 m line (far side)'); add('at', 40, m, 'top of the 2-pt arc');
    };
    end('A'); end('B');
    out.Hh0 = { X: len / 2, Y: 0, label: 'Halfway line, camera side', end: 'H' };
    out.Hh1 = { X: len / 2, Y: wid, label: 'Halfway line, far side', end: 'H' };
    out.Hc = { X: len / 2, Y: m, label: 'Centre of the pitch', end: 'H' };
    return out;
  }

  // ── small linear algebra ──
  function solve(A, b) {                       // Gaussian elimination with partial pivoting; null when singular
    const n = b.length, M = A.map((r, i) => r.concat([b[i]]));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-10) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) { if (r === c) continue; const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map((r, i) => r[n] / r[i]);
  }
  const mul3 = (A, B) => { const C = [0, 0, 0, 0, 0, 0, 0, 0, 0]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { let s = 0; for (let k = 0; k < 3; k++) s += A[i * 3 + k] * B[k * 3 + j]; C[i * 3 + j] = s; } return C; };
  function inv3(m) {
    const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
    if (Math.abs(det) < 1e-14) return null;
    return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det, B / det, (a * i - c * g) / det, -(a * f - c * d) / det, C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
  }
  // a normalising similarity (centroid to 0, mean distance √2) — keeps the fit well conditioned
  function norm(P) { const n = P.length, cx = P.reduce((s, p) => s + p[0], 0) / n, cy = P.reduce((s, p) => s + p[1], 0) / n;
    const d = P.reduce((s, p) => s + Math.hypot(p[0] - cx, p[1] - cy), 0) / n || 1, k = Math.SQRT2 / d; return [k, 0, -k * cx, 0, k, -k * cy, 0, 0, 1]; }
  const ap = (T, p) => [T[0] * p[0] + T[1] * p[1] + T[2], T[3] * p[0] + T[4] * p[1] + T[5]];

  // the homography taking pitch metres [X, Y] to frame pixels [x, y] (least squares over every pair); null when the
  // points do not pin the view down (fewer than 4, or (nearly) all on one line)
  function homography(src, dst) {
    if (src.length < 4) return null;
    const Ts = norm(src), Td = norm(dst), S = src.map(p => ap(Ts, p)), D = dst.map(p => ap(Td, p));
    const AtA = Array.from({ length: 8 }, () => new Array(8).fill(0)), Atb = new Array(8).fill(0);
    const row = (r, v) => { for (let i = 0; i < 8; i++) { Atb[i] += r[i] * v; for (let j = 0; j < 8; j++) AtA[i][j] += r[i] * r[j]; } };
    S.forEach((s, i) => { const [X, Y] = s, [x, y] = D[i]; row([X, Y, 1, 0, 0, 0, -x * X, -x * Y], x); row([0, 0, 0, X, Y, 1, -y * X, -y * Y], y); });
    const h = solve(AtA, Atb); if (!h) return null;
    const Tdi = inv3(Td); if (!Tdi) return null;
    let H = mul3(mul3(Tdi, h.concat([1])), Ts);
    const s = H[8]; if (Math.abs(s) < 1e-14) return null; H = H.map(v => v / s);
    // points (nearly) all on one line fit many views: refuse unless three of them span a real triangle (20 m² or more)
    let big = 0; for (let i = 0; i < src.length && big < 20; i++) for (let j = i + 1; j < src.length && big < 20; j++) for (let k = j + 1; k < src.length; k++) {
      const a = Math.abs((src[j][0] - src[i][0]) * (src[k][1] - src[i][1]) - (src[j][1] - src[i][1]) * (src[k][0] - src[i][0])) / 2; if (a > big) big = a; }
    if (big < 20) return null;
    return H;
  }
  // ── the pitch's straight LINES, for "on this line" clicks (Barry, Nov 2026) ──
  // In most frames a line is in view but its ends are not, so there is no named point to click. A click anywhere ALONG a
  // known line still pins the view: id → {X | Y (metres), label}. A/B = the left / right goal's end (as keypoints), 0 = the
  // goal line itself, H = halfway, S0 / S1 = the sideline nearest the camera / the far one.
  function lineDefs(len, wid) {
    len = +len || DEF_LEN; wid = +wid || DEF_WID; const out = {};
    ['A', 'B'].forEach(E => { const nm = E === 'A' ? 'Left goal' : 'Right goal';
      out[E + '0'] = { X: E === 'A' ? 0 : len, label: nm + ' · goal line' };
      [13, 20, 45, 65].forEach(d => { out[E + d] = { X: E === 'A' ? d : len - d, label: nm + ' · ' + d + ' m line' }; }); });
    out.H = { X: len / 2, label: 'Halfway line' };
    out.S0 = { Y: 0, label: 'Sideline, camera side' }; out.S1 = { Y: wid, label: 'Sideline, far side' };
    return out;
  }
  // The view from point pairs AND line clicks. Fitted the other way round (frame → pitch, G): "this click is on the line
  // X = c" is then ONE linear equation (the click's pitch X is c), as a point pair is two. H = G⁻¹. null when it cannot be solved.
  function homographyLines(P, L, len, wid) {       // P: [{X, Y, x, y}] · L: [{X | Y, x, y}] (x, y in frame px)
    const Ti = norm(P.map(p => [p.x, p.y]).concat(L.map(l => [l.x, l.y]))), k = 1 / 50, cx = len / 2, cy = wid / 2;
    const AtA = Array.from({ length: 8 }, () => new Array(8).fill(0)), Atb = new Array(8).fill(0);
    const row = (r, v) => { for (let i = 0; i < 8; i++) { Atb[i] += r[i] * v; for (let j = 0; j < 8; j++) AtA[i][j] += r[i] * r[j]; } };
    const eqX = (u, v, X) => row([u, v, 1, 0, 0, 0, -X * u, -X * v], X), eqY = (u, v, Y) => row([0, 0, 0, u, v, 1, -Y * u, -Y * v], Y);
    P.forEach(p => { const [u, v] = ap(Ti, [p.x, p.y]); eqX(u, v, (p.X - cx) * k); eqY(u, v, (p.Y - cy) * k); });
    L.forEach(l => { const [u, v] = ap(Ti, [l.x, l.y]); if (l.X != null) eqX(u, v, (l.X - cx) * k); else eqY(u, v, (l.Y - cy) * k); });
    const g = solve(AtA, Atb); if (!g || g.some(v => !Number.isFinite(v))) return null;
    const G = mul3(mul3([1 / k, 0, cx, 0, 1 / k, cy, 0, 0, 1], g.concat([1])), Ti), H = inv3(G); if (!H || Math.abs(H[8]) < 1e-14) return null;
    return H.map(v => v / H[8]);
  }
  // What a line-up's clicks say about the pitch. The 13 / 20 / 45 / 65 m lines are measured from each goal, so clicks at ONE
  // end say nothing about the pitch's length: where the halfway line and the other end's lines are is then unknown. The
  // length is known once two of the three groups have a click — the left end, the right end, the halfway line.
  // → {A, B, H: draw this part, lenKnown}
  function partsOf(p) {
    const ks = (p && Array.isArray(p.pts) ? p.pts : []).map(q => q && String(q.k || '')[0]).concat((p && Array.isArray(p.ln) ? p.ln : []).map(q => q && (/^[AB]/.test(q.l) ? q.l[0] : q.l === 'H' ? 'H' : '')));
    const A = ks.includes('A'), B = ks.includes('B'), H = ks.includes('H'), lenKnown = (A ? 1 : 0) + (B ? 1 : 0) + (H ? 1 : 0) >= 2;
    return lenKnown || (!A && !B) ? { A: true, B: true, H: true, lenKnown } : { A, B, H: false, lenKnown: false };
  }
  // ── lens bend: one number k ≥ 0, a FISHEYE (equidistant) lens. A point at true distance r from the picture's centre
  // (r = 1 at the corners) is shown at atan(k·r) / k: k = 0 is a straight lens; about 1 is an action-camera wide shot,
  // where straight lines bow more and more toward the edges. (A simple r·(1 + k·r²) bend was tried first, Nov 2026: on a
  // real wide shot it fitted the clicks but curled the pitch up at the picture's edge; the fisheye form stays sensible
  // out there.) dist = straight → as shown; undist = back.
  const LCX = FW / 2, LCY = FH / 2, LR = Math.hypot(FW, FH) / 2;
  function dist(p, k) { if (!k) return p; const x = (p[0] - LCX) / LR, y = (p[1] - LCY) / LR, ru = Math.hypot(x, y); if (ru < 1e-9) return p;
    const s = Math.atan(k * ru) / (k * ru); return [LCX + x * s * LR, LCY + y * s * LR]; }
  function undist(p, k) { if (!k) return p; const x = (p[0] - LCX) / LR, y = (p[1] - LCY) / LR, rd = Math.hypot(x, y); if (rd < 1e-9) return p;
    const s = Math.tan(Math.min(k * rd, 1.55)) / (k * rd); return [LCX + x * s * LR, LCY + y * s * LR]; }
  // pitch metres → where it is SHOWN on the picture (nominal px), through the model's view and its lens bend
  function projM(M, X, Y) { const r = proj(M.H, X, Y); return r && M.k ? dist(r, M.k) : r; }
  function proj(H, X, Y) { const w = H[6] * X + H[7] * Y + H[8]; if (!(w > 1e-9)) return null; return [(H[0] * X + H[1] * Y + H[2]) / w, (H[3] * X + H[4] * Y + H[5]) / w]; }

  // a calibration shape → its model {len, wid, H (metres → frame px), Hi, err (rms px of 1600), n, kp} or null
  const _cache = new Map();
  function model(p) {
    if (!p || !Array.isArray(p.pts)) return null;
    const key = JSON.stringify([p.len, p.wid, p.pts, p.ln || null, p.kfix == null ? null : p.kfix]);
    if (_cache.has(key)) return _cache.get(key);
    const len = clamp(+p.len || DEF_LEN, 100, 160), wid = clamp(+p.wid || DEF_WID, 60, 100), kp = keypoints(len, wid);
    const pairs = p.pts.filter(q => q && kp[q.k] && Number.isFinite(+q.x) && Number.isFinite(+q.y));
    const LD = lineDefs(len, wid), lns = (Array.isArray(p.ln) ? p.ln : []).filter(q => q && LD[q.l] && Number.isFinite(+q.x) && Number.isFinite(+q.y));
    let M = null;
    // with line clicks: 3 or more points and at least 9 equations (a point = 2, a line click = 1); without: 4 points, as ever
    const withLines = lns.length > 0 && pairs.length >= 3 && pairs.length * 2 + lns.length >= 9;
    // the fit for a given lens bend k (0 = a straight lens): the clicks are straightened first, the view is fitted to those,
    // and every error is measured where the click really is on the picture
    const fitK = k => {
      const U = q => undist([q.x * FW, q.y * FH], k);
      const H = withLines ? homographyLines(pairs.map(q => { const u = U(q); return { X: kp[q.k].X, Y: kp[q.k].Y, x: u[0], y: u[1] }; }), lns.map(q => { const u = U(q); return Object.assign({ x: u[0], y: u[1] }, LD[q.l].X != null ? { X: LD[q.l].X } : { Y: LD[q.l].Y }); }), len, wid)
        : homography(pairs.map(q => [kp[q.k].X, kp[q.k].Y]), pairs.map(q => U(q)));
      const Hi = H && inv3(H); if (!H || !Hi) return null;
      const errs = pairs.map(q => { const r0 = proj(H, kp[q.k].X, kp[q.k].Y), r = r0 && dist(r0, k); return r ? Math.hypot(r[0] - q.x * FW, r[1] - q.y * FH) : 1e4; });
      // a line click's error: how far it sits from the fitted line (measured on the straightened picture)
      const lerrs = withLines ? lns.map(q => { const d = LD[q.l], a = d.X != null ? proj(H, d.X, 0) : proj(H, 0, d.Y), b = d.X != null ? proj(H, d.X, wid) : proj(H, len, d.Y); if (!a || !b) return 1e4;
        const u = U(q), dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1; return Math.abs((u[0] - a[0]) * dy - (u[1] - a[1]) * dx) / n; }) : [];
      const all = errs.concat(lerrs);
      return { len, wid, H, Hi, k, n: pairs.length, nl: withLines ? lns.length : 0, kp, lines: LD, parts: partsOf(p), err: Math.sqrt(all.reduce((s, e) => s + e * e, 0) / all.length), errs, lerrs };
    };
    if (withLines || pairs.length >= 4) {
      M = fitK(0);
      // LENS BEND (Barry, Nov 2026): a very wide lens bows straight lines, and no straight-lens view can match that. With 7 or
      // more clicks, and a plain fit that is not already good, the bend that fits the clicks best is looked for; it is used
      // only when it fits them much better (a third less error, and 2 px), so an ordinary camera is never bent by noise.
      // p.kfix (a number) uses that bend without looking — for the editor's pitch-size search.
      if (typeof p.kfix === 'number' && Number.isFinite(p.kfix)) { if (p.kfix > 0) M = fitK(clamp(p.kfix, 0, 2.5)) || M; }
      else if (M && pairs.length + lns.length >= 7 && M.err >= 3) {
        let best = M;
        for (let k = 0.1; k <= 2.0001; k += 0.05) { const m = fitK(+k.toFixed(4)); if (m && m.err < best.err) best = m; }
        if (best !== M) for (let k = Math.max(0.02, best.k - 0.04); k <= best.k + 0.0401; k += 0.01) { const m = fitK(+k.toFixed(4)); if (m && m.err < best.err) best = m; }
        if (best !== M && best.err < M.err * 0.65 && M.err - best.err >= 2) { best.err0 = M.err; M = best; }
      }
      if (M && withLines && !(M.err < 400)) M = null;             // a wild answer: these clicks do not pin the view down
    }
    if (_cache.size > 50) _cache.clear();
    _cache.set(key, M);
    return M;
  }
  // frame fraction ↔ pitch metres
  function toFrame(M, X, Y) { const r = projM(M, X, Y); return r ? [r[0] / FW, r[1] / FH] : null; }
  function toGround(M, x, y) { const u = undist([x * FW, y * FH], M.k || 0), px = u[0], py = u[1], w = M.Hi[6] * px + M.Hi[7] * py + M.Hi[8]; if (Math.abs(w) < 1e-12) return null;
    const X = (M.Hi[0] * px + M.Hi[1] * py + M.Hi[2]) / w, Y = (M.Hi[3] * px + M.Hi[4] * py + M.Hi[5]) / w;
    return toFrame(M, X, Y) ? [X, Y] : null; }        // a point above the horizon is not on the grass
  function groundDist(M, a, b) { const g1 = toGround(M, a[0], a[1]), g2 = toGround(M, b[0], b[1]); return g1 && g2 ? Math.hypot(g2[0] - g1[0], g2[1] - g1[1]) : null; }
  // a circle of `metres` radius on the grass at frame point (x, y) → its ellipse on the picture {cx, cy, rx, ry, rot}
  // (rx, ry as fractions of the frame's width / height; rot in degrees) — from the projected circle's principal axes
  function groundEllipse(M, x, y, metres) {
    const g = toGround(M, x, y); if (!g) return null;
    const P = []; for (let i = 0; i < 48; i++) { const a = i / 48 * 2 * Math.PI, q = projM(M, g[0] + metres * Math.cos(a), g[1] + metres * Math.sin(a)); if (!q) return null; P.push(q); }
    const c = projM(M, g[0], g[1]); if (!c) return null;
    const mx = P.reduce((s, p) => s + p[0], 0) / P.length, my = P.reduce((s, p) => s + p[1], 0) / P.length;
    let sxx = 0, syy = 0, sxy = 0; P.forEach(p => { const dx = p[0] - mx, dy = p[1] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; });
    sxx /= P.length; syy /= P.length; sxy /= P.length;
    const tr = (sxx + syy) / 2, df = Math.sqrt(((sxx - syy) / 2) ** 2 + sxy * sxy), l1 = tr + df, l2 = Math.max(1e-9, tr - df);
    let rot = 0.5 * Math.atan2(2 * sxy, sxx - syy) * 180 / Math.PI;            // the long axis
    const a = Math.sqrt(2 * l1), b = Math.sqrt(2 * l2);                      // a uniform ring's semi-axes from its variance
    if (rot > 90) rot -= 180; if (rot < -90) rot += 180;
    return { cx: mx / FW, cy: my / FH, gx: c[0] / FW, gy: c[1] / FH, rx: a / FW, ry: b / FH, rot: Math.round(rot * 10) / 10, rpx: a, rpy: b };
  }

  // ── the pitch markings, as polylines in metres ──
  // parts {A, B, H} (optional): which of the pitch is KNOWN from the line-up (partsOf) — an end whose lines were never clicked,
  // and the halfway line when the pitch's length is not known, are left out instead of being drawn as a guess.
  function markings(len, wid, parts) {
    const m = wid / 2, L = [], line = (a, b) => L.push([a, b]);
    const P = parts || { A: true, B: true, H: true }, x0 = P.A ? 0 : Math.max(0, len - 72), x1 = P.B ? len : Math.min(len, 72);
    line([x0, 0], [x1, 0]); line([x1, wid], [x0, wid]);                          // the sidelines, as far as the pitch is known
    if (P.A) line([0, wid], [0, 0]); if (P.B) line([len, 0], [len, wid]);        // the goal lines
    if (P.H) line([len / 2, 0], [len / 2, wid]);
    [0, 1].forEach(e => {
      if (!(e ? P.B : P.A)) return;
      const X = d => e ? len - d : d, dir = e ? -1 : 1;
      // a curve centred on the centre line `cx` m out from this end, radius r, through angles ±t (0 = straight out)
      const curve = (cx, r, t) => { const pts = []; for (let i = 0; i <= 64; i++) { const a = -t + 2 * t * i / 64; pts.push([X(cx + r * Math.cos(a)), m + r * Math.sin(a)]); } L.push(pts); };
      [13, 20, 45, 65].forEach(d => line([X(d), 0], [X(d), wid]));
      L.push([[X(0), m - 9.5], [X(13), m - 9.5], [X(13), m + 9.5], [X(0), m + 9.5]]);      // large rectangle 19 × 13 m
      L.push([[X(0), m - 7], [X(4.5), m - 7], [X(4.5), m + 7], [X(0), m + 7]]);            // small rectangle 14 × 4.5 m
      curve(20, 13, Math.PI / 2);                                                          // the D, beyond the 20 m line
      curve(0, 40, Math.acos(20 / 40));                                                    // the 2-pt arc, from the 20 m line out
    });
    return L;
  }
  const spots = (len, wid, parts) => { const P = parts || { A: true, B: true, H: true }; return [P.A && [11, wid / 2], P.B && [len - 11, wid / 2], P.H && [len / 2, wid / 2]].filter(Boolean); };
  // straight runs are split, so a line crossing the horizon breaks instead of wrapping
  function sample(poly) { const out = []; for (let i = 0; i < poly.length - 1; i++) { const a = poly[i], b = poly[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
    for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } out.push(poly[poly.length - 1]); return out; }
  const f1 = v => (Math.round(v * 10) / 10).toString();
  // SVG of the lined-up pitch markings for a W × H picture
  function linesSvg(M, W, H, o) {
    if (!M) return '';
    o = o || {}; const col = o.color || '#ffffff', op = o.opacity != null ? o.opacity : 0.72, k = clamp(H / 480, 0.6, 2.4);
    let d = '';
    markings(M.len, M.wid, M.parts).forEach(poly => { let pen = false;
      sample(poly).forEach(p => { const r = projM(M, p[0], p[1]); const ok = r && r[0] > -FW && r[0] < 2 * FW && r[1] > -FH && r[1] < 2 * FH;
        if (!ok) { pen = false; return; } d += (pen ? 'L' : 'M') + f1(r[0] / FW * W) + ' ' + f1(r[1] / FH * H); pen = true; }); });
    let dots = '';
    spots(M.len, M.wid, M.parts).forEach(p => { const r = projM(M, p[0], p[1]); if (r) dots += '<circle cx="' + f1(r[0] / FW * W) + '" cy="' + f1(r[1] / FH * H) + '" r="' + f1(2.4 * k) + '" fill="' + col + '" fill-opacity="' + op + '"/>'; });
    // o.faint — the lined-up pitch as it is SHOWN on a drawing (Barry, Nov 2026): barely there, a thin light line with no dark
    // edge, so it reads as the pitch's own paint and never competes with the drawing. (Lining up itself keeps the bold lines.)
    if (o.faint) return '<g class="ct-pitch" pointer-events="none"><path d="' + d + '" fill="none" stroke="' + col + '" stroke-opacity="' + op + '" stroke-width="' + f1(1.1 * k) + '" stroke-linejoin="round"/></g>';
    return '<g class="ct-pitch" pointer-events="none"><path d="' + d + '" fill="none" stroke="#000" stroke-opacity="' + (op * 0.45) + '" stroke-width="' + f1(3.4 * k) + '" stroke-linejoin="round"/>'
      + '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-opacity="' + op + '" stroke-width="' + f1(1.7 * k) + '" stroke-linejoin="round"' + (o.dash ? ' stroke-dasharray="' + f1(7 * k) + ' ' + f1(5 * k) + '"' : '') + '/>' + dots + '</g>';
  }
  // the flat diagram used to pick points: an SVG of the pitch (len × wid scaled to w px wide) with every keypoint
  function diagramSvg(len, wid, w, o) {
    o = o || {}; len = +len || DEF_LEN; wid = +wid || DEF_WID;
    const pad = 8, s = (w - 2 * pad) / len, h = wid * s + 2 * pad + 10, X = v => pad + v * s, Y = v => pad + (wid - v) * s;   // the camera side at the bottom, as on the picture
    let d = ''; markings(len, wid).forEach(poly => { d += 'M' + poly.map(p => f1(X(p[0])) + ' ' + f1(Y(p[1]))).join('L'); });   // (the markings are symmetrical, so the flip changes nothing but the labels)
    const kp = keypoints(len, wid), placed = new Set(o.placed || []);
    const dots = Object.keys(kp).map(id => { const p = kp[id], on = id === o.sel, pl = placed.has(id);
      return '<circle class="cp-kp' + (on ? ' sel' : '') + (pl ? ' set' : '') + '" data-k="' + id + '" cx="' + f1(X(p.X)) + '" cy="' + f1(Y(p.Y)) + '" r="' + (on ? 5.2 : 4.2) + '"><title>' + p.label + '</title></circle>'; }).join('');
    // o.lines: every straight line can be picked too (a wide invisible stroke over it; the picked one is drawn bold) — {id: clicks placed}
    let lsvg = '';
    if (o.lines) { const LD = lineDefs(len, wid); Object.keys(LD).forEach(id => { const L = LD[id], a = L.X != null ? [L.X, 0] : [0, L.Y], b = L.X != null ? [L.X, wid] : [len, L.Y], on = id === o.selLine, n = (o.lines && o.lines[id]) || 0;
      lsvg += '<line class="cp-ln' + (on ? ' sel' : '') + (n ? ' set' : '') + '" data-l="' + id + '" x1="' + f1(X(a[0])) + '" y1="' + f1(Y(a[1])) + '" x2="' + f1(X(b[0])) + '" y2="' + f1(Y(b[1])) + '"><title>' + L.label + ' — click anywhere along it' + (n ? ' (' + n + ' placed)' : '') + '</title></line>'; }); }
    return '<svg class="cp-diag" viewBox="0 0 ' + w + ' ' + f1(h) + '" width="' + w + '" height="' + f1(h) + '"><rect x="' + pad + '" y="' + pad + '" width="' + f1(len * s) + '" height="' + f1(wid * s) + '" fill="#2f6b3a" rx="2"/>'
      + '<path d="' + d + '" fill="none" stroke="rgba(255,255,255,.75)" stroke-width="1"/>' + lsvg
      + '<text x="' + f1(X(0)) + '" y="' + f1(Y(0) + 9) + '" font-size="7.5" fill="#9aa0b4" font-family="Barlow,sans-serif">◀ LEFT GOAL</text><text x="' + f1(X(len / 2)) + '" y="' + f1(Y(0) + 9) + '" text-anchor="middle" font-size="7.5" fill="#9aa0b4" font-family="Barlow,sans-serif">📷 CAMERA SIDE</text><text x="' + f1(X(len)) + '" y="' + f1(Y(0) + 9) + '" text-anchor="end" font-size="7.5" fill="#9aa0b4" font-family="Barlow,sans-serif">RIGHT GOAL ▶</text>'
      + dots + '</svg>';
  }

  // ── COHESION's tagged locations → pitch metres ──
  // Shots: the shot chart (cohesion-graphics.js shotPitchArt) — x across, 0.878 m a unit from the goal's centre (50);
  // y = % down a 75-high chart whose lines sit at these heights: [metres from the goal line, chart y].
  // Kickouts: the kickout chart — y stored as metres from the kicking goal × 100 / 137 (KO_UNIT_M); x across an 84 m
  // chart, 1.2 units of margin each side (koMX). Both charts are drawn as if standing facing that goal.
  const SHOT_LINES = [[0, 1.2], [13, 15.5], [20, 22.9], [45, 52]], SHOT_M_PER_X = 0.878;
  const KO_PM = 1.2, KO_UNIT_M = 137, KO_WIDTH_M = 84, KO_KX = (100 - 2 * KO_PM) / KO_WIDTH_M;
  function shotChartToMetres(x, y) { const v = y * 0.75, A = SHOT_LINES; let i = 0; while (i < A.length - 2 && v > A[i + 1][1]) i++;
    const d = A[i][0] + (v - A[i][1]) * (A[i + 1][0] - A[i][0]) / (A[i + 1][1] - A[i][1]); return { depth: Math.max(0, d), lat: (x - 50) * SHOT_M_PER_X }; }
  function koChartToMetres(x, y) { return { depth: Math.max(0, y * KO_UNIT_M / 100), across: clamp((x - KO_PM) / KO_KX, 0, KO_WIDTH_M) }; }
  // a tagged location (kind 'shot' | 'ko', its chart x / y 0–100) → pitch metres [X, Y], at end 'A' | 'B'.
  // Facing the goal at end A (towards X = 0) your left is the near sideline (Y = 0); at end B it is the far one.
  // mirror swaps left and right (a game tagged the other way round).
  function chartToPitch(len, wid, kind, x, y, end, mirror) {
    const m = wid / 2; let depth, off;
    if (kind === 'shot') { const s = shotChartToMetres(x, y); depth = s.depth; off = s.lat; }
    else { const k = koChartToMetres(x, y); depth = k.depth; off = k.across / KO_WIDTH_M * wid - m; }
    let sg = end === 'B' ? -1 : 1; if (mirror) sg = -sg;
    return [end === 'B' ? len - depth : depth, clamp(m + sg * off, 0, wid)];
  }
  // ── DIRECTION OF PLAY (the game's meta.dirOfPlay, set once in Code Room ⇆ Direction) ──
  // {team: 'MAYO', h1: 'left'|'right', et1?: 'left'|'right'} = in the 1st half `team` attacks the goal on the left / right
  // of the main camera (so the other team attacks the other one). The 2nd half switches; extra time has its own 1st-half
  // answer (ends can be decided again) and its 2nd half switches. → the period of a half label: 'h1' | 'h2' | 'et1' | 'et2'.
  function periodOf(half) { const h = String(half || '').toUpperCase(); const et = /\bET\b|EXTRA/.test(h), two = /2ND|SECOND|\b2\b/.test(h), one = /1ST|FIRST|\b1\b/.test(h);
    return et ? (two ? 'et2' : one ? 'et1' : null) : (two ? 'h2' : one ? 'h1' : null); }
  // does `team` attack the LEFT goal in that period? true / false, or null when the direction is not known
  function attacksLeft(dir, team, half) {
    const p = periodOf(half); if (!dir || !p || !dir.team || !team) return null;
    const base = p === 'h1' || p === 'h2' ? dir.h1 : dir.et1; if (base !== 'left' && base !== 'right') return null;
    let left = base === 'left'; if (p === 'h2' || p === 'et2') left = !left;
    if (String(team).trim().toUpperCase() !== String(dir.team).trim().toUpperCase()) left = !left;
    return left;
  }
  // the end of a tagged spot: a shot is at the goal its team attacks; a kickout is taken from the goal its team defends
  function spotEnd(dir, team, half, kind) { const l = attacksLeft(dir, team, half); if (l == null) return null; return (kind === 'ko' ? !l : l) ? 'A' : 'B'; }
  // the end the line-up was made on: the end most of its points belong to
  function seenEnd(p) { let a = 0, b = 0; ((p && p.pts) || []).forEach(q => { if (/^A/.test(q.k)) a++; else if (/^B/.test(q.k)) b++; }); return b > a ? 'B' : 'A'; }

  // ── 👥 PLAYER POSITIONS (Nov 2026) ──
  // The drawing's players, clicked at their feet on the lined-up frame, as one shape (at most one a drawing):
  //   pos{ta:{name,color}, tb:{name,color}, pl:[{x, y, s:'a'|'b'|'ball', no?, nm?}], map:'off'|'tl'|'tr'|'bl'|'br',
  //       hull?, dots?:false, adef?:'A'|'B'}
  // x, y = frame fractions (the feet); no = the team sheet's jersey number; adef = the end team a defends (as the camera
  // sees it), for "behind the ball". positions() turns them into pitch metres and the shape figures below; posMap() draws
  // the top-down pitch with every player where he stands.
  function hullOf(P) {                        // convex hull (monotone chain) of [[X, Y]] → its corners, anticlockwise
    const p = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (p.length < 3) return p;
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], hi = [];
    p.forEach(q => { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); });
    for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
    return lo.slice(0, -1).concat(hi.slice(0, -1));
  }
  function areaOf(poly) { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; }
  // → {pl:[{…, X, Y, i, near:{i, d}}], ball:{X, Y}|null, off:n (clicks not on the grass), a:{…}, b:{…}}; per team:
  //   n (marked) · width (across, touchline to touchline) and depth (along the pitch) of the outfield players (a No. 1
  //   from the team sheet is left out) · area (m², the outfield shape) · line: the deepest and most advanced outfield
  //   player's distance from his own goal (with adef) · behind: players goal-side of the ball (with adef and a ball) ·
  //   ball: the nearest player to the ball {i, d}
  // a frame point → pitch metres when it is on (or just off) the pitch: null above the horizon, in the stand or far away
  function onGrass(M, x, y) { const g = toGround(M, x, y); return g && g[0] > -12 && g[0] < M.len + 12 && g[1] > -12 && g[1] < M.wid + 12 ? g : null; }
  function positions(M, pos) {
    const out = { pl: [], ball: null, off: 0, a: null, b: null }; if (!M || !pos || !Array.isArray(pos.pl)) return out;
    pos.pl.forEach((p, i) => { const g = p && onGrass(M, +p.x, +p.y);
      if (!g) { out.off++; return; }
      const q = Object.assign({}, p, { X: g[0], Y: g[1], i }); if (p.s === 'ball') { if (!out.ball) out.ball = q; } else out.pl.push(q); });
    const def = { a: pos.adef === 'A' || pos.adef === 'B' ? pos.adef : null }; def.b = def.a ? (def.a === 'A' ? 'B' : 'A') : null;
    const own = (s, X) => def[s] === 'A' ? X : def[s] === 'B' ? M.len - X : null;          // metres from his own goal line
    out.pl.forEach(q => { let best = null; out.pl.forEach(r => { if (r.s === q.s) return; const d = Math.hypot(r.X - q.X, r.Y - q.Y); if (!best || d < best.d) best = { i: r.i, d }; }); q.near = best; });
    ['a', 'b'].forEach(s => {
      const L = out.pl.filter(q => q.s === s); if (!L.length) return;
      const O = L.filter(q => String(q.no || '') !== '1'), xs = O.map(q => q.X), ys = O.map(q => q.Y);
      const T = { n: L.length, outfield: O.length };
      if (O.length >= 2) { T.width = Math.max.apply(null, ys) - Math.min.apply(null, ys); T.depth = Math.max.apply(null, xs) - Math.min.apply(null, xs); }
      if (O.length >= 3) { const H = hullOf(O.map(q => [q.X, q.Y])); T.area = H.length >= 3 ? areaOf(H) : 0; T.hull = H; }
      if (def[s] && O.length) { const d = O.map(q => own(s, q.X)); T.line = { deep: Math.min.apply(null, d), high: Math.max.apply(null, d) }; }
      if (out.ball) { if (def[s]) T.behind = L.filter(q => own(s, q.X) < own(s, out.ball.X)).length;
        let best = null; L.forEach(q => { const d = Math.hypot(q.X - out.ball.X, q.Y - out.ball.Y); if (!best || d < best.d) best = { i: q.i, d }; }); T.ball = best; }
      out[s] = T;
    });
    return out;
  }
  const escT = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const HEX6 = /^#[0-9a-f]{6}$/i, colT = (c, d) => HEX6.test(c || '') ? c : d;
  const lumT = hex => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; };
  const TEAM_DEF = { a: '#e53935', b: '#1e88e5' };
  function teamOf(pos, s) { const t = (pos && pos['t' + s]) || {}; return { name: String(t.name || (s === 'a' ? 'Team A' : 'Team B')).slice(0, 40), color: colT(t.color, TEAM_DEF[s]) }; }
  // the figures as short lines of text, one a team (+ the ball): for the map's caption and the panel
  function figureLines(R, pos) {
    const L = [], m = v => Math.round(v) + ' m';
    ['a', 'b'].forEach(s => { const T = R[s]; if (!T) return; const t = teamOf(pos, s), bits = [T.n + ' marked'];
      if (T.width != null) bits.push(m(T.width) + ' wide', m(T.depth) + ' deep');
      if (T.behind != null) bits.push(T.behind + ' behind the ball');
      L.push({ s, name: t.name, color: t.color, text: bits.join(' · ') }); });
    return L;
  }
  // the top-down map: the pitch (camera side at the bottom, left goal on the left — as the picture) with each player at his
  // spot; w px wide, at (x0, y0). o.hull = the team shapes; o.caption = the figures under it; o.sel = the picked index.
  // → {svg (a <g>), h}
  function posMap(M, pos, x0, y0, w, o) {
    o = o || {}; const len = M ? M.len : DEF_LEN, wid = M ? M.wid : DEF_WID, R = positions(M, pos);
    const pad = Math.max(5, w * 0.025), s = (w - 2 * pad) / len, ph = wid * s, k = w / 300;
    const X = v => x0 + pad + clamp(v, -4, len + 4) * s, Y = v => y0 + pad + (wid - clamp(v, -4, wid + 4)) * s;
    const caps = o.caption ? figureLines(R, pos) : [], lh = 13 * k, h = ph + 2 * pad + (caps.length ? caps.length * lh + 4 * k : 0);
    let d = ''; markings(len, wid).forEach(poly => { d += 'M' + poly.map(p => f1(X(p[0])) + ' ' + f1(Y(p[1]))).join('L'); });
    let g = '<rect x="' + f1(x0) + '" y="' + f1(y0) + '" width="' + f1(w) + '" height="' + f1(h) + '" rx="' + f1(6 * k) + '" fill="#0b0d12" fill-opacity="0.86" stroke="#ffffff" stroke-opacity="0.18"/>'
      + '<rect x="' + f1(X(0)) + '" y="' + f1(Y(wid)) + '" width="' + f1(len * s) + '" height="' + f1(ph) + '" fill="#2f6b3a"/>'
      + '<path d="' + d + '" fill="none" stroke="#ffffff" stroke-opacity="0.7" stroke-width="' + f1(Math.max(0.6, 0.9 * k)) + '"/>';
    if (o.hull) ['a', 'b'].forEach(t => { const T = R[t]; if (!T || !T.hull || T.hull.length < 3) return; const c = teamOf(pos, t).color;
      g += '<polygon points="' + T.hull.map(p => f1(X(p[0])) + ',' + f1(Y(p[1]))).join(' ') + '" fill="' + c + '" fill-opacity="0.18" stroke="' + c + '" stroke-width="' + f1(1.2 * k) + '" stroke-dasharray="' + f1(4 * k) + ' ' + f1(3 * k) + '"/>'; });
    const r = Math.max(3.2, 5.6 * k);
    R.pl.forEach(q => { const c = teamOf(pos, q.s).color, on = o.sel === q.i, ink = lumT(c) > 0.55 ? '#0b0d12' : '#ffffff';
      g += '<circle cx="' + f1(X(q.X)) + '" cy="' + f1(Y(q.Y)) + '" r="' + f1(on ? r * 1.35 : r) + '" fill="' + c + '" stroke="' + (on ? '#ffd600' : '#ffffff') + '" stroke-width="' + f1((on ? 2 : 1.1) * k) + '"/>';
      if (q.no) g += '<text x="' + f1(X(q.X)) + '" y="' + f1(Y(q.Y) + r * 0.42) + '" text-anchor="middle" font-family="\'Barlow Condensed\',sans-serif" font-weight="800" font-size="' + f1(r * 1.25) + '" fill="' + ink + '">' + escT(q.no) + '</text>'; });
    if (R.ball) g += '<circle cx="' + f1(X(R.ball.X)) + '" cy="' + f1(Y(R.ball.Y)) + '" r="' + f1(r * 0.62) + '" fill="#ffffff" stroke="#0b0d12" stroke-width="' + f1(1.2 * k) + '"' + (o.sel === R.ball.i ? ' style="stroke:#ffd600"' : '') + '/>';
    const room = w - 2 * pad - 12 * k, chars = Math.max.apply(null, caps.map(c => c.name.length + 1 + c.text.length).concat([1])), cfs = Math.min(10.5 * k, room / (chars * 0.5));   // the caption fits the box
    caps.forEach((c, i) => { const ty = y0 + ph + 2 * pad + i * lh + 10 * k;
      g += '<circle cx="' + f1(x0 + pad + 4 * k) + '" cy="' + f1(ty - 3.6 * k) + '" r="' + f1(3.6 * k) + '" fill="' + c.color + '" stroke="#fff" stroke-width="' + f1(0.8 * k) + '"/>'
        + '<text x="' + f1(x0 + pad + 11 * k) + '" y="' + f1(ty) + '" font-family="\'Barlow Condensed\',sans-serif" font-size="' + f1(cfs) + '" fill="#e6e7ee"><tspan font-weight="800">' + escT(c.name.toUpperCase()) + '</tspan> ' + escT(c.text) + '</text>'; });
    return { svg: '<g class="cp-posmap" pointer-events="none">' + g + '</g>', h, R };
  }
  // the players on the frame: a disc on the grass at each one's feet (1 m), his number beside it, the ball, the team shapes
  function posFrameSvg(M, pos, W, H, o) {
    o = o || {}; if (!M || !pos || !Array.isArray(pos.pl)) return '';
    const R = positions(M, pos), k = clamp(H / 480, 0.6, 2.4); let g = '';
    if (pos.hull) ['a', 'b'].forEach(t => { const T = R[t]; if (!T || !T.hull || T.hull.length < 3) return; const c = teamOf(pos, t).color;
      let d = '', pen = false; sample(T.hull.concat([T.hull[0]])).forEach(p => { const q = projM(M, p[0], p[1]); if (!q) { pen = false; return; } d += (pen ? 'L' : 'M') + f1(q[0] / FW * W) + ' ' + f1(q[1] / FH * H); pen = true; });
      g += '<path d="' + d + 'Z" fill="' + c + '" fill-opacity="0.16" stroke="' + c + '" stroke-width="' + f1(2 * k) + '" stroke-dasharray="' + f1(8 * k) + ' ' + f1(6 * k) + '" stroke-linejoin="round"/>'; });
    if (pos.dots !== false) {
      R.pl.forEach(q => { const e = groundEllipse(M, q.x, q.y, 1); if (!e) return; const c = teamOf(pos, q.s).color, on = o.sel === q.i;
        g += '<ellipse cx="' + f1(e.gx * W) + '" cy="' + f1(e.gy * H) + '" rx="' + f1(Math.max(4, e.rx * W)) + '" ry="' + f1(Math.max(2, e.ry * H)) + '" transform="rotate(' + e.rot + ' ' + f1(e.gx * W) + ' ' + f1(e.gy * H) + ')" fill="' + c + '" fill-opacity="0.8" stroke="' + (on ? '#ffd600' : '#ffffff') + '" stroke-width="' + f1((on ? 2.6 : 1.4) * k) + '"/>';
        if (q.no) { const fs = 11 * k, x = e.gx * W + Math.max(4, e.rx * W) + 3 * k, y = e.gy * H + fs * 0.35, ink = lumT(c) > 0.55 ? '#0b0d12' : '#ffffff', bw = (String(q.no).length * 0.62 + 0.6) * fs;
          g += '<rect x="' + f1(x) + '" y="' + f1(y - fs * 0.95) + '" width="' + f1(bw) + '" height="' + f1(fs * 1.25) + '" rx="' + f1(3 * k) + '" fill="' + c + '" stroke="#fff" stroke-width="' + f1(0.8 * k) + '"/>'
            + '<text x="' + f1(x + bw / 2) + '" y="' + f1(y) + '" text-anchor="middle" font-family="\'Barlow Condensed\',sans-serif" font-weight="800" font-size="' + f1(fs) + '" fill="' + ink + '">' + escT(q.no) + '</text>'; } });
      if (R.ball) { const e = groundEllipse(M, R.ball.x, R.ball.y, 0.6); if (e) g += '<ellipse cx="' + f1(e.gx * W) + '" cy="' + f1(e.gy * H) + '" rx="' + f1(Math.max(3, e.rx * W)) + '" ry="' + f1(Math.max(2, e.ry * H)) + '" transform="rotate(' + e.rot + ' ' + f1(e.gx * W) + ' ' + f1(e.gy * H) + ')" fill="#ffffff" fill-opacity="0.9" stroke="#0b0d12" stroke-width="' + f1(1.2 * k) + '"/>'; }
    }
    return '<g class="ct-pos" pointer-events="none">' + g + '</g>';
  }
  // the map's place on the frame (a corner), w = 26 % of the width
  function posMapOnFrame(M, pos, W, H) {
    const c = pos && pos.map; if (!M || !pos || !c || c === 'off' || !/^(tl|tr|bl|br)$/.test(c)) return '';
    const w = Math.round(W * 0.26), m = Math.round(W * 0.015), probe = posMap(M, pos, 0, 0, w, { caption: true, hull: pos.hull }).h;
    const x = c[1] === 'l' ? m : W - w - m, y = c[0] === 't' ? m : H - probe - m;
    return posMap(M, pos, x, y, w, { caption: true, hull: pos.hull }).svg;
  }

  const API = { DEF_LEN, DEF_WID, FW, FH, keypoints, lineDefs, partsOf, homography, model, toFrame, toGround, groundDist, groundEllipse, markings, linesSvg, diagramSvg,
    shotChartToMetres, koChartToMetres, chartToPitch, seenEnd, periodOf, attacksLeft, spotEnd,
    hullOf, areaOf, onGrass, positions, figureLines, posMap, posFrameSvg, posMapOnFrame, teamOf };
  root.CohPitch = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
