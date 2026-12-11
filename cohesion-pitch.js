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

  // A view's scale and SIGN: the clicked marks are in front of the camera, so their depth (the third row) must come out
  // positive, and is scaled to about 1. (Dividing by the bottom-right number, as until Nov 2026, flips the sign whenever
  // the pitch's own corner — X = 0, Y = 0 — is behind the camera, e.g. a sideline camera turned well to the right: every
  // mark then counted as "behind the camera" and a perfectly good line-up was refused.)
  function hNorm(H, pts) {
    const w = pts.map(p => H[6] * p[0] + H[7] * p[1] + H[8]).sort((a, b) => a - b); if (!w.length) return null;
    const m = w[Math.floor(w.length / 2)]; if (!(Math.abs(m) > 1e-14)) return null;
    return H.map(v => v / m);
  }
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
    H = hNorm(H, src); if (!H) return null;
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
    return hNorm(H, P.map(p => [p.X, p.Y]).concat(L.filter(l => l.X != null).map(l => [l.X, wid / 2]), L.filter(l => l.X == null).map(l => [len / 2, l.Y])));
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
    const fitK = (k, H0) => {
      const U = q => undist([q.x * FW, q.y * FH], k);
      const H = H0 ? H0 : withLines ? homographyLines(pairs.map(q => { const u = U(q); return { X: kp[q.k].X, Y: kp[q.k].Y, x: u[0], y: u[1] }; }), lns.map(q => { const u = U(q); return Object.assign({ x: u[0], y: u[1] }, LD[q.l].X != null ? { X: LD[q.l].X } : { Y: LD[q.l].Y }); }), len, wid)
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
      // MIDFIELD (Barry, Dec 2026): with every click on ONE sideline and on lines across the pitch, nothing says how far the
      // pitch comes toward the camera, and no view can be solved from the clicks alone. A real camera settles it (square
      // pixels, held level): the view such a camera would have is fitted instead. M.pin marks it.
      if (!M && withLines && typeof pinholeView === 'function') {
        const H = pinholeView(pairs.map(q => ({ X: kp[q.k].X, Y: kp[q.k].Y, x: q.x * FW, y: q.y * FH })), lns.map(q => Object.assign({ x: q.x * FW, y: q.y * FH }, LD[q.l].X != null ? { X: LD[q.l].X } : { Y: LD[q.l].Y })), len, wid, JSON.stringify([p.pts, p.ln || null]));
        const m = H && fitK(0, H); if (m && m.err < 25) { m.pin = true; M = m; }
      }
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

  // ══ ONE CAMERA, SEVERAL LINE-UPS (Pitch set-up, Barry, Nov 2026) ═══════════════════════════════════════════════════════
  // A camera that stays in one place and only turns and zooms is ONE camera position seen at several pans / tilts / zooms.
  // cameraFit(refs) fits that directly: the camera's position (3 numbers) and its small sideways lean (1), the pitch's size
  // (length, width), and for each line-up only where the camera pointed and how far it was zoomed (3). All the clicks of all
  // the line-ups pull on the same position and the same pitch, so a line-up made at one end helps the other end too — and no
  // picture matching is needed. Units: metres on the pitch (X along it, Y across from the camera-side sideline, Z up);
  // pictures in the nominal 1600 × 900 frame, the lens's centre taken as the picture's centre.
  //   refs: [{pts:[{k,x,y}], ln?:[{l,x,y}], len?, wid?}]   (each as a 📐 line-up shape)
  //   → {len, wid, cam:{x,y,z,roll}, views:[{pan,tilt,f}], err (rms px), errs:[per ref rms], n (clicks), parts} or null
  function camVec(v) { const cp = Math.cos(v.pan), sp = Math.sin(v.pan), ct = Math.cos(v.tilt), st = Math.sin(v.tilt);
    const f = [sp * ct, cp * ct, -st], r = [cp, -sp, 0], d = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
    return { f, r, d }; }
  // pitch metres (X, Y on the grass) → nominal px for camera `cam` pointing as `v`; null behind the camera
  function camProject(cam, v, X, Y) {
    const B = v._b || (v._b = camVec(v)), dx = X - cam.x, dy = Y - cam.y, dz = -cam.z;
    const zc = dx * B.f[0] + dy * B.f[1] + dz * B.f[2]; if (!(zc > 0.5)) return null;
    const xr = dx * B.r[0] + dy * B.r[1] + dz * B.r[2], yd = dx * B.d[0] + dy * B.d[1] + dz * B.d[2];
    const c = Math.cos(cam.roll || 0), s = Math.sin(cam.roll || 0), xc = c * xr + s * yd, yc = -s * xr + c * yd;
    const p = [FW / 2 + v.f * xc / zc, FH / 2 + v.f * yc / zc]; return cam.k ? dist(p, cam.k) : p; }
  // a view (pitch → px homography H) → the camera it implies: {cam:{x,y,z}, view:{pan,tilt,f}} or null
  function camFromH(H) {
    const T = [1, 0, -FW / 2, 0, 1, -FH / 2, 0, 0, 1], G = mul3(T, H), a = [G[0], G[3], G[6]], b = [G[1], G[4], G[7]], t = [G[2], G[5], G[8]];
    const c1 = -(a[0] * b[0] + a[1] * b[1]) / (a[2] * b[2]), c2 = (b[0] * b[0] + b[1] * b[1] - a[0] * a[0] - a[1] * a[1]) / (a[2] * a[2] - b[2] * b[2]);
    const cand = [c1, c2].filter(v => Number.isFinite(v) && v > 100 * 100 && v < 60000 * 60000); if (!cand.length) return null;
    const F = Math.sqrt(cand.reduce((s, v) => s + v, 0) / cand.length), K = v => [v[0] / F, v[1] / F, v[2]];
    let r1 = K(a), r2 = K(b), tt = K(t); const l = (Math.hypot(...r1) + Math.hypot(...r2)) / 2; if (!(l > 1e-12)) return null;
    r1 = r1.map(v => v / l); r2 = r2.map(v => v / l); tt = tt.map(v => v / l);
    let r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
    // camera centre C = −Rᵀ t  (R's columns are r1, r2, r3)
    let C = [-(r1[0] * tt[0] + r1[1] * tt[1] + r1[2] * tt[2]), -(r2[0] * tt[0] + r2[1] * tt[1] + r2[2] * tt[2]), -(r3[0] * tt[0] + r3[1] * tt[1] + r3[2] * tt[2])];
    if (C[2] < 0) { C[2] = -C[2]; r3 = r3.map(v => -v); }            // the camera is above the grass
    const fw = [r1[2], r2[2], r3[2]], n = Math.hypot(...fw) || 1;     // the camera's forward direction, in pitch axes (R's third row)
    return { cam: { x: C[0], y: C[1], z: C[2] }, view: { pan: Math.atan2(fw[0] / n, fw[1] / n), tilt: -Math.asin(clamp(fw[2] / n, -1, 1)), f: F } };
  }
  // Levenberg–Marquardt on a residual function (numeric Jacobian); small problems only
  function lmFit(res, x0, iters) {
    let x = x0.slice(), r = res(x), c = r.reduce((s, v) => s + v * v, 0), lam = 1e-3; const n = x.length;
    for (let it = 0; it < (iters || 60); it++) {
      const J = [], m = r.length;
      for (let j = 0; j < n; j++) { const h = 1e-6 * Math.max(1, Math.abs(x[j])), xj = x.slice(); xj[j] += h; const rj = res(xj); J.push(rj.map((v, i) => (v - r[i]) / h)); }
      const A = Array.from({ length: n }, () => new Array(n).fill(0)), g = new Array(n).fill(0);
      for (let i = 0; i < n; i++) { for (let k = 0; k < m; k++) g[i] += J[i][k] * r[k]; for (let j = i; j < n; j++) { let s = 0; for (let k = 0; k < m; k++) s += J[i][k] * J[j][k]; A[i][j] = A[j][i] = s; } }
      for (let i = 0; i < n; i++) if (!(A[i][i] > 1e-14)) { for (let j = 0; j < n; j++) A[i][j] = A[j][i] = 0; A[i][i] = 1; g[i] = 0; }   // a number nothing depends on (a fixed size, an unused bend) stays put
      let moved = false;
      for (let tries = 0; tries < 8; tries++) {
        const step = solve(A.map((row, i) => row.map((v, j) => i === j ? v * (1 + lam) + 1e-12 : v)), g.map(v => -v)); if (!step) { lam *= 10; continue; }
        const x2 = x.map((v, i) => v + step[i]), r2 = res(x2), c2 = r2.reduce((s, v) => s + v * v, 0);
        if (Number.isFinite(c2) && c2 < c) { const gain = c - c2; x = x2; r = r2; c = c2; lam = Math.max(1e-9, lam * 0.3); moved = gain > 1e-10 * (1 + c); break; }
        lam *= 6;
      }
      if (!moved) break;
    }
    return { x, cost: c, r };
  }
  // The view (pitch → px, H) of a LEVEL camera with square pixels that best puts the clicks where they were clicked — for
  // clicks that leave a plain view open (model). P: [{X, Y, x, y}] · L: [{X | Y, x, y}] (px). The camera stands on the camera
  // side (Y < 0), as the pitch's points are named. Many starts, the best few polished; null when none fits. The last answer
  // for the same clicks starts the next search (the editor tries many pitch sizes on one set of clicks).
  const _pinSeed = { key: null, x: null };
  function pinholeView(P, L, len, wid, key) {
    if (P.length < 2 || P.length * 2 + L.length < 7) return null;
    const un = x => ({ cam: { x: x[0], y: x[1], z: Math.max(0.5, x[2]) }, v: { pan: x[3], tilt: x[4], f: Math.exp(clamp(x[5], 4, 12)) } });
    const res = x => { const C = un(x), out = [];
      P.forEach(q => { const r = camProject(C.cam, C.v, q.X, q.Y); if (!r) { out.push(2000, 2000); return; } out.push(r[0] - q.x, r[1] - q.y); });
      L.forEach(q => { const a = q.X != null ? camProject(C.cam, C.v, q.X, 0) : camProject(C.cam, C.v, 0, q.Y), b = q.X != null ? camProject(C.cam, C.v, q.X, wid) : camProject(C.cam, C.v, len, q.Y);
        if (!a || !b) { out.push(2000); return; } const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1; out.push(((q.x - a[0]) * dy - (q.y - a[1]) * dx) / n); });
      return out; };
    const aim = C => { const dir = q => { const d = [q.X - C.x, q.Y - C.y, -C.z], n = Math.hypot(...d) || 1; return d.map(v => v / n); };
      let bi = 0, bj = 1, bd = -1; for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const d = Math.hypot(P[i].x - P[j].x, P[i].y - P[j].y); if (d > bd) { bd = d; bi = i; bj = j; } }
      const a = dir(P[bi]), b = dir(P[bj]), ang = Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1)), f = clamp(bd / (2 * Math.tan(Math.max(1e-4, ang) / 2)), 150, 60000);
      const m = P.reduce((s, q) => { const d = dir(q); return [s[0] + d[0], s[1] + d[1], s[2] + d[2]]; }, [0, 0, 0]), mx = P.reduce((s, q) => s + q.x, 0) / P.length, my = P.reduce((s, q) => s + q.y, 0) / P.length;
      return [C.x, C.y, C.z, Math.atan2(m[0], m[1]) - Math.atan((mx - FW / 2) / f), -Math.asin(clamp(m[2] / (Math.hypot(...m) || 1), -1, 1)) - Math.atan((my - FH / 2) / f), Math.log(f)]; };
    const rms = R => Math.sqrt(R.cost / Math.max(1, R.r.length));
    let runs = [];
    if (_pinSeed.key === key && _pinSeed.x) runs.push(lmFit(res, _pinSeed.x, 40));
    if (!runs.length || !(rms(runs[0]) < 6)) {
      const Xs = P.map(q => q.X).concat(L.filter(q => q.X != null).map(q => q.X)), mX = Xs.reduce((s, v) => s + v, 0) / Xs.length;
      [mX - 35, mX, mX + 35].forEach(x => [-6, -20, -45].forEach(y => [4, 10, 22].forEach(z => { runs.push(lmFit(res, aim({ x, y, z }), 25)); })));
      runs = runs.filter(R => Number.isFinite(R.cost)).sort((a, b) => a.cost - b.cost).slice(0, 4).map(R => lmFit(res, R.x, 120));
    }
    // a camera that could be at a match: above the grass, outside the far sideline's side, not a pinhole pressed to the turf
    const ok = runs.filter(R => { const C = un(R.x); return Number.isFinite(R.cost) && C.cam.z >= 1 && C.cam.z <= 80 && C.cam.y < wid * 0.5 && C.v.tilt > -0.2 && C.v.tilt < 1.5; }).sort((a, b) => a.cost - b.cost)[0];
    if (!ok) return null;
    _pinSeed.key = key; _pinSeed.x = ok.x.slice();
    const C = un(ok.x), Xs = P.map(q => q.X), x0 = Math.min(...Xs), x1 = Math.max(...Xs), a = x1 - x0 > 8 ? x0 : x0 - 10, b = x1 - x0 > 8 ? x1 : x0 + 10;
    const src = [[a, wid * 0.5], [b, wid * 0.5], [b, wid], [a, wid]], dst = src.map(g => camProject(C.cam, C.v, g[0], g[1])); if (dst.some(d => !d)) return null;
    return homography(src, dst);
  }
  // a spot on the picture (nominal px) → where it is on the grass, for camera `cam` pointing as `v` (null above the horizon)
  function camGround(cam, v, x, y) {
    const u = cam.k ? undist([x, y], cam.k) : [x, y], B = v._b || (v._b = camVec(v)), c = Math.cos(cam.roll || 0), s = Math.sin(cam.roll || 0);
    const xc = (u[0] - FW / 2) / v.f, yc = (u[1] - FH / 2) / v.f, xr = c * xc - s * yc, yd = s * xc + c * yc;       // undo the lean
    const d = [B.f[0] + xr * B.r[0] + yd * B.d[0], B.f[1] + xr * B.r[1] + yd * B.d[1], B.f[2] + xr * B.r[2] + yd * B.d[2]];
    if (!(d[2] < -1e-9)) return null; const t = cam.z / -d[2]; return [cam.x + t * d[0], cam.y + t * d[1]]; }
  // the pitch markings for a camera fit, as that view shows them (the same drawing as linesSvg)
  function camLinesSvg(F, v, W, H, o) {
    if (!F || !v) return '';
    o = o || {}; const col = o.color || '#ffffff', op = o.opacity != null ? o.opacity : 0.72, k = clamp(H / 480, 0.6, 2.4);
    let d = '';
    markings(F.len, F.wid, F.parts).forEach(poly => { let pen = false;
      sample(poly).forEach(p => { const r = camProject(F.cam, v, p[0], p[1]); const ok = r && r[0] > -FW && r[0] < 2 * FW && r[1] > -FH && r[1] < 2 * FH;
        if (!ok) { pen = false; return; } d += (pen ? 'L' : 'M') + f1(r[0] / FW * W) + ' ' + f1(r[1] / FH * H); pen = true; }); });
    return '<g class="ct-pitch" pointer-events="none"><path d="' + d + '" fill="none" stroke="#000" stroke-opacity="' + (op * 0.45) + '" stroke-width="' + f1(3.4 * k) + '" stroke-linejoin="round"/>'
      + '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-opacity="' + op + '" stroke-width="' + f1(1.7 * k) + '" stroke-linejoin="round"/></g>';
  }
  // ONE line-up on its own, at whichever usual pitch size suits it best (size {len, wid}: at that size only) → its model or null
  const SOLO_SIZES = [null, [130, 80], [137.5, 85], [145, 88], [152.5, 90], [145, 80], [137.5, 90]];
  function soloModel(R, size) { if (!R || !Array.isArray(R.pts)) return null; let b = null;
    (size && +size.len > 0 && +size.wid > 0 ? [[+size.len, +size.wid]] : SOLO_SIZES).forEach(sz => { const m = model(sz ? Object.assign({}, R, { len: sz[0], wid: sz[1] }) : R); if (m && (!b || m.err < b.err)) b = m; }); return b; }
  // The click that least agrees with the rest of a line-up (a wrong label, or a slip of the hand): each point is left out in
  // turn and the others are asked where it should be. → {k, off (px from where the others put it), err (the fit without it)}
  // or null when no single point stands out (needs 6+ points; the rest must fit at least twice as well without it).
  function oddClick(R, size) {
    const M = soloModel(R, size); if (!M || !(M.err >= 5) || R.pts.length < 6) return null; let best = null;
    R.pts.forEach((q, i) => { const m = model(Object.assign({}, R, { len: M.len, wid: M.wid, kfix: M.k || 0, pts: R.pts.filter((_, j) => j !== i) })); if (!m || !m.kp[q.k]) return;
      const r = toFrame(m, m.kp[q.k].X, m.kp[q.k].Y), off = r ? Math.hypot((r[0] - q.x) * FW, (r[1] - q.y) * FH) : 1e4; if (!best || m.err < best.err) best = { k: q.k, off, err: m.err }; });
    return best && best.err < M.err * 0.5 && best.off > 12 ? best : null;
  }
  // o.size {len, wid}: the pitch's size is already known (from another camera of the same game) — it is not fitted
  function cameraFit(refs, o) {
    refs = (refs || []).filter(R => R && Array.isArray(R.pts) && R.pts.length); if (!refs.length) return null;
    // every line-up must stand on its own first — at whichever pitch size suits it best (the default size can be far enough
    // off to turn a good line-up's own fit to nonsense; this fit only gives the search its starting point)
    const own = refs.map(R => soloModel(R));
    if (own.some(m => !m)) return null;
    const ks = own.map(m => m.k || 0).filter(k => k > 0).sort((a, b) => a - b), k0 = ks.length ? ks[Math.floor(ks.length / 2)] : 0;   // a wide lens: its bend is one more shared number
    const parts = partsOf({ pts: [].concat(...refs.map(R => R.pts)), ln: [].concat(...refs.map(R => R.ln || [])) });
    const best0 = own.reduce((a, b) => (b.err < a.err ? b : a)), ini = own.map(m => camFromH(m.H));
    const seed = ini.filter(Boolean); if (!seed.length) return null;
    // where a camera at C must point, and how far it is zoomed, to see a line-up's clicks where they were clicked (a start for the fit)
    const aim = (C, R, len, wid) => { const kp = keypoints(len, wid), P = R.pts.map(q => kp[q.k] && { X: kp[q.k].X, Y: kp[q.k].Y, x: q.x * FW, y: q.y * FH }).filter(Boolean); if (P.length < 2) return null;
      const dir = p => { const d = [p.X - C.x, p.Y - C.y, -C.z], n = Math.hypot(...d) || 1; return d.map(v => v / n); };
      let bi = 0, bj = 1, bd = -1; for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const d = Math.hypot(P[i].x - P[j].x, P[i].y - P[j].y); if (d > bd) { bd = d; bi = i; bj = j; } }
      const a = dir(P[bi]), b = dir(P[bj]), ang = Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1)), f = clamp(bd / (2 * Math.tan(Math.max(1e-4, ang) / 2)), 150, 60000);
      // the picture's centre looks along the clicks' mean direction, shifted by how far their mean sits from the centre
      const m = P.reduce((s, p) => { const d = dir(p); return [s[0] + d[0], s[1] + d[1], s[2] + d[2]]; }, [0, 0, 0]), mx = P.reduce((s, p) => s + p.x, 0) / P.length, my = P.reduce((s, p) => s + p.y, 0) / P.length;
      const pan0 = Math.atan2(m[0], m[1]), tilt0 = -Math.asin(clamp(m[2] / (Math.hypot(...m) || 1), -1, 1));
      return { pan: pan0 - Math.atan((mx - FW / 2) / f), tilt: tilt0 - Math.atan((my - FH / 2) / f), f }; };
    const obsN = refs.reduce((s, R) => s + R.pts.length + (R.ln || []).length, 0);
    const fitAt = (len0, wid0, freeLen, freeWid, C0, how) => {
      const x0 = [C0.x, C0.y, Math.max(1, C0.z), 0, len0, wid0];
      refs.forEach((R, i) => { const v = (how === 'aim' && aim(C0, R, len0, wid0)) || (ini[i] || seed[0]).view; x0.push(v.pan, v.tilt, Math.log(v.f)); });
      if (k0) x0.push(k0);            // (only a wide lens has this number: an unused one would stall the fit)
      const kAt = 6 + 3 * refs.length;
      const unpack = x => ({ cam: { x: x[0], y: x[1], z: Math.max(0.5, x[2]), roll: clamp(x[3], -0.2, 0.2), k: k0 ? clamp(x[kAt], 0, 2.5) : 0 }, len: freeLen ? clamp(x[4], 120, 160) : len0, wid: freeWid ? clamp(x[5], 70, 100) : wid0,
        views: refs.map((_, i) => ({ pan: x[6 + 3 * i], tilt: x[7 + 3 * i], f: Math.exp(clamp(x[8 + 3 * i], 4, 12)) })) });
      const res = x => { const P = unpack(x), kp = keypoints(P.len, P.wid), LD = lineDefs(P.len, P.wid), out = [];
        refs.forEach((R, i) => { const v = P.views[i];
          R.pts.forEach(q => { const K = kp[q.k]; if (!K) return; const p = camProject(P.cam, v, K.X, K.Y); if (!p) { out.push(2000, 2000); return; } out.push(p[0] - q.x * FW, p[1] - q.y * FH); });
          (R.ln || []).forEach(q => { const d = LD[q.l]; if (!d) return; const a = d.X != null ? camProject(P.cam, v, d.X, 0) : camProject(P.cam, v, 0, d.Y), b = d.X != null ? camProject(P.cam, v, d.X, P.wid) : camProject(P.cam, v, P.len, d.Y);
            if (!a || !b) { out.push(2000); return; } const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1; out.push(((q.x * FW - a[0]) * dy - (q.y * FH - a[1]) * dx) / n); }); });
        // a pitch far from any real one, and a camera leaning over, are gently held back (they should come from the clicks, not from noise)
        out.push((P.cam.roll || 0) * 40); return out; };
      const R1 = lmFit(res, x0, 80), P = unpack(R1.x), rr = res(R1.x).slice(0, -1);
      // per line-up rms, in clicks
      const errs = []; let at = 0; refs.forEach(R => { let s = 0, n = 0; R.pts.forEach(() => { s += rr[at] * rr[at] + rr[at + 1] * rr[at + 1]; at += 2; n++; }); (R.ln || []).forEach(() => { s += rr[at] * rr[at]; at++; n++; }); errs.push(Math.sqrt(s / Math.max(1, n))); });
      const tot = Math.sqrt(rr.reduce((s, v) => s + v * v, 0) / Math.max(1, obsN));
      return Object.assign(P, { err: tot, errs });
    };
    // the size: the length only when the clicks pin it (partsOf), from the best single line-up's own size; the width from three starts
    let best = null;
    const fixed = o && o.size && +o.size.len > 0 && +o.size.wid > 0 ? { len: +o.size.len, wid: +o.size.wid } : null;
    const len0 = fixed ? fixed.len : parts.lenKnown ? (own.filter(m => m.parts.lenKnown).sort((a, b) => a.err - b.err)[0] || best0).len : DEF_LEN;
    // starts: each line-up's own idea of where the camera is, the views either as that line-up saw them or aimed from there
    seed.forEach(sd => ['own', 'aim'].forEach(how => (fixed ? [fixed.wid] : [80, 85, 90]).forEach(w0 => { const f = fitAt(len0, w0, !fixed && parts.lenKnown, !fixed, sd.cam, how); if (f && Number.isFinite(f.err) && (!best || f.err < best.err)) best = f; })));
    if (!best) return null;
    best.len = Math.round(best.len * 2) / 2; best.wid = Math.round(best.wid * 2) / 2;
    best.views.forEach(v => { delete v._b; });
    return Object.assign(best, { n: obsN, parts: fixed ? { A: true, B: true, H: true, lenKnown: true } : parts, refs: refs.length, sizeFixed: !!fixed });
  }
  // ── PLACING A FRAME (stage 2, Nov 2026): where a set-up camera is pointing, from the white lines on the grass alone ──
  // The set-up (cameraFit) already knows where the camera stands, its lean and lens bend, and the pitch's size; a new moment
  // only needs its pan, tilt and zoom. Those three numbers are searched: the pitch's markings are drawn for each candidate
  // view and scored against the white-line pixels found in the frame. The answer is REFUSED (ok:false, with a reason) unless
  // enough of the markings lie on found lines, several different lines agree, and no clearly different view scores nearly as well.
  // Trialled on the four cameras of one match: a sideline camera placed 13 of 18 moments (each checked by eye, the two with a
  // hand line-up to 2–4 px) and refused the rest; a camera behind the goal zoomed to the far end is mostly refused (lines seen
  // edge-on are too thin to find); a very wide fixed camera is better marked "never moves" in the set-up.
  // img {w, h, data, ch (3 = RGB, 4 = RGBA)} → {w, h, grass, line, n}: a pixel clearly brighter than the grass either side of it
  function lineMask(img) {
    const w = img.w, h = img.h, d = img.data, ch = img.ch || 4, N = w * h, L = new Float32Array(N), G = new Uint8Array(N), M = new Uint8Array(N);
    for (let i = 0, p = 0; i < N; i++, p += ch) { const r = d[p], g = d[p + 1], b = d[p + 2]; L[i] = 0.3 * r + 0.6 * g + 0.1 * b; G[i] = (g > r * 1.06 && g > b * 1.12 && g > 30) ? 1 : 0; }
    const T = Math.max(2, Math.round(w / 200)); let n = 0;
    for (let y = T; y < h - T; y++) for (let x = T; x < w - T; x++) { const i = y * w + x, l = L[i]; if (l < 45) continue;
      const p = i * ch, g = d[p + 1]; if (Math.min(d[p], d[p + 2]) < 0.62 * g) continue;          // whitish, not just bright green
      const ok = (a, c) => G[a] && G[c] && l - L[a] > Math.max(9, 0.11 * L[a]) && l - L[c] > Math.max(9, 0.11 * L[c]);
      if (ok(i - T, i + T) || ok(i - T * w, i + T * w) || ok(i - T * w - T, i + T * w + T) || ok(i - T * w + T, i + T * w - T)) { M[i] = 1; n++; } }
    const k = Math.max(1, Math.round(w / 480)); if (k === 1) return { w, h, grass: G, line: M, n, det: 1 };
    // found at full detail, then pooled to about 480 px wide for the search
    const w2 = Math.floor(w / k), h2 = Math.floor(h / k), G2 = new Uint8Array(w2 * h2), M2 = new Uint8Array(w2 * h2); n = 0;
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { let g = 0, l = 0; for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) { const i = (y * k + a) * w + x * k + b; g |= G[i]; l |= M[i]; } G2[y * w2 + x] = g; M2[y * w2 + x] = l; n += l; }
    return { w: w2, h: h2, grass: G2, line: M2, n, det: k };
  }
  // distance (px, capped) from every pixel to the nearest line pixel
  function distMap(m, trunc) {
    const w = m.w, h = m.h, D = new Float32Array(w * h).fill(trunc);
    for (let i = 0; i < w * h; i++) if (m.line[i]) D[i] = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; D[i] = Math.min(D[i], D[i - 1] + 1, D[i - w] + 1, D[i - w - 1] + 1.414, D[i - w + 1] + 1.414); }
    for (let y = h - 2; y > 0; y--) for (let x = w - 2; x > 0; x--) { const i = y * w + x; D[i] = Math.min(D[i], D[i + 1] + 1, D[i + w] + 1, D[i + w + 1] + 1.414, D[i + w - 1] + 1.414); }
    return D;
  }
  // the markings as short pieces: [X, Y, metres, which marking, direction x, y]
  function placePieces(fit, step) {
    const out = [];
    markings(fit.len, fit.wid, fit.parts).forEach((poly, li) => { for (let i = 0; i < poly.length - 1; i++) { const a = poly[i], b = poly[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / step));
      for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * (k + 0.5) / n, a[1] + (b[1] - a[1]) * (k + 0.5) / n, L / n, li, (b[0] - a[0]) / (L || 1), (b[1] - a[1]) / (L || 1)]); } });
    return out;
  }
  // a view's score against a distance map: [share of the in-view markings (by length on the picture) on a found line, that length in px, in-view length]
  function placeScorer(fit, pcs, D, w, h, T, DET) {
    const cam = fit.cam, cr = Math.cos(cam.roll || 0), sr = Math.sin(cam.roll || 0), k = cam.k || 0, sx = w / FW, sy = h / FH;
    const n = pcs.length, DX = new Float64Array(n), DY = new Float64Array(n), ML = new Float64Array(n), TX = new Float64Array(n), TY = new Float64Array(n);
    for (let i = 0; i < n; i++) { DX[i] = pcs[i][0] - cam.x; DY[i] = pcs[i][1] - cam.y; ML[i] = pcs[i][2]; TX[i] = pcs[i][4]; TY[i] = pcs[i][5]; }
    return function (pan, tilt, f, detail) {
      const cp = Math.cos(pan), sp = Math.sin(pan), ct = Math.cos(tilt), st = Math.sin(tilt);
      const f0 = sp * ct, f1 = cp * ct, f2 = -st, r0 = cp, r1 = -sp, d0 = f1 * 0 - f2 * r1, d1 = f2 * r0 - f0 * 0, d2 = f0 * r1 - f1 * r0, dz = -cam.z;
      let tot = 0, hit = 0; const lines = detail ? {} : null;
      for (let i = 0; i < n; i++) {
        const dx = DX[i], dy = DY[i], zc = dx * f0 + dy * f1 + dz * f2; if (zc < 1) continue;
        const xr = dx * r0 + dy * r1, yd = dx * d0 + dy * d1 + dz * d2;
        let px = f * (cr * xr + sr * yd) / zc, py = f * (-sr * xr + cr * yd) / zc;          // from the picture's centre, nominal px
        if (k) { const ru = Math.hypot(px, py) / LR; if (ru > 1e-9) { const s = Math.atan(k * ru) / (k * ru); px *= s; py *= s; } }
        const u = (px + FW / 2) * sx, v = (py + FH / 2) * sy; if (u < 1 || v < 1 || u >= w - 1 || v >= h - 1) continue;
        // the piece's length on the picture, and how thick the painted line (about 9 cm) was to the detector: a far line seen
        // edge-on is thinner than a pixel, cannot be found, and so is not counted as missing
        const tz = TX[i] * f0 + TY[i] * f1, tx = TX[i] * r0 + TY[i] * r1, ty = TX[i] * d0 + TY[i] * d1, s = f * sx / zc;
        const len = ML[i] * s * Math.hypot(tx - xr / zc * tz, ty - yd / zc * tz);
        const qz = -TY[i] * f0 + TX[i] * f1, qx = -TY[i] * r0 + TX[i] * r1, qy = -TY[i] * d0 + TX[i] * d1;
        const thick = 0.09 * s * DET * Math.hypot(qx - xr / zc * qz, qy - yd / zc * qz), vis = thick <= 0.25 ? 0 : thick >= 0.6 ? 1 : (thick - 0.25) / 0.35; if (!vis) continue;
        const d = D[(v | 0) * w + (u | 0)], g = d >= T ? 0 : 1 - d / T; tot += len * vis; hit += len * vis * g;
        if (lines) { const Lq = lines[pcs[i][3]] || (lines[pcs[i][3]] = [0, 0]); Lq[0] += len * vis; Lq[1] += len * vis * g; }
      }
      return detail ? { P: tot ? hit / tot : 0, px: hit, tot, lines } : [tot > 0 ? hit / tot : 0, hit, tot];
    };
  }
  // camPlace(img, fit, o) → {ok, view:{pan,tilt,f}, score, lines, second, why?, ms}
  //   fit: a cameraFit result (cam, len, wid, views, parts) · o.still: this camera never moves — its set-up view is the answer
  function camPlaceLines(img, fit, o) {
    o = o || {}; const t0 = Date.now();
    if (!fit || !fit.cam || !Array.isArray(fit.views) || !fit.views.length) return { ok: false, why: 'no set-up' };
    if (o.still) { const v = fit.views[0]; return { ok: true, still: true, view: { pan: v.pan, tilt: v.tilt, f: v.f }, ms: 0 }; }
    const m = lineMask(img), w = m.w, h = m.h; if (m.n < 60) return { ok: false, why: 'no pitch lines found in this picture', n: m.n, ms: Date.now() - t0 };
    const fs = fit.views.map(v => v.f), fmin = Math.min(...fs) * 0.5, fmax = Math.max(...fs) * 3.2, cam = fit.cam;
    // the first sweep is coarse (steps of ~55 px, on a map that still feels a line 24 px away); sq is a quick look with a third of the pieces that rules most views out
    const Tw = w / 20, Dw = distMap(m, Tw), sw = placeScorer(fit, placePieces(fit, 3), Dw, w, h, Tw, m.det), sq = placeScorer(fit, placePieces(fit, 9), Dw, w, h, Tw, m.det);
    const Tc = w / 40, sc = placeScorer(fit, placePieces(fit, 3), distMap(m, Tc), w, h, Tc, m.det);
    const combine = (P, px) => { const R = Math.min(1, px / (m.n * 0.55)); return 2 * P * R / (P + R + 1e-9); };   // the markings on found lines AND the found lines explained
    // the directions from which the pitch can be seen at all
    const cs = [[0, 0], [fit.len, 0], [0, fit.wid], [fit.len, fit.wid], [fit.len / 2, 0], [fit.len / 2, fit.wid]].map(c => Math.atan2(c[0] - cam.x, c[1] - cam.y));
    const mx = Math.atan2(cs.reduce((s, a) => s + Math.sin(a), 0), cs.reduce((s, a) => s + Math.cos(a), 0)), rel = cs.map(a => Math.atan2(Math.sin(a - mx), Math.cos(a - mx)));
    const p0 = mx + Math.min(...rel), p1 = mx + Math.max(...rel), cands = [];
    if (!o.only) for (let lf = Math.log(fmin); lf <= Math.log(fmax) + 1e-9; lf += 0.09) { const f = Math.exp(lf), st = 55 / f;
      for (let tilt = 0.01; tilt < 1.2; tilt += st) { const sn = Math.sin(tilt), t = cam.z / sn, ct = Math.cos(tilt);
        for (let pan = p0; pan <= p1; pan += st) {
          const cx = cam.x + t * Math.sin(pan) * ct, cy = cam.y + t * Math.cos(pan) * ct; if (cx < -25 || cx > fit.len + 25 || cy < -25 || cy > fit.wid + 25) continue;   // the picture's centre is on or near the pitch
          const s0 = sq(pan, tilt, f); if (s0[2] < w * 0.4 || combine(s0[0], s0[1]) < 0.09) continue;
          const s = sw(pan, tilt, f); if (s[2] < w * 0.5) continue; const q = combine(s[0], s[1]); if (q > 0.12) cands.push([q, pan, tilt, lf]); } } }
    cands.sort((a, b) => b[0] - a[0]);
    const keep = []; for (const c of cands) { const f = Math.exp(c[3]); if (keep.every(k => Math.abs(k[1] - c[1]) * f > 60 || Math.abs(k[2] - c[2]) * f > 60 || Math.abs(k[3] - c[3]) > 0.12)) keep.push(c); if (keep.length >= 40) break; }
    fit.views.forEach(v => keep.push([0, v.pan, v.tilt, Math.log(v.f)]));        // the set-up's own moments are always tried (a camera that barely moves is usually at one of them)
    const fine = placePieces(fit, 1), Tf = Math.max(2.5, w / 160), sm = placeScorer(fit, fine, distMap(m, w / 80), w, h, w / 80, m.det), sf = placeScorer(fit, fine, distMap(m, Tf), w, h, Tf, m.det);
    const polish = (c, S, step0) => { let x = [c[1], c[2], c[3]]; const val = y => { const s = S(y[0], y[1], Math.exp(y[2])); return s[2] < w * 0.5 ? 0 : combine(s[0], s[1]); }; let best = val(x);
      for (let step = step0; step > 0.4; step *= 0.6) { let moved = true, guard = 0; while (moved && guard++ < 30) { moved = false; const f = Math.exp(x[2]), dd = [step / f, step / f, step / 800];
        for (let j = 0; j < 3; j++) for (const sg of [-1, 1]) { const y = x.slice(); y[j] += sg * dd[j]; const q = val(y); if (q > best + 1e-6) { best = q; x = y; moved = true; } } } }
      return [best, x[0], x[1], x[2]]; };
    // any other view (one found by matching the picture): tightened onto the lines a little, and how well the lines back it
    const near = v => { const c = polish([0, v.pan, v.tilt, Math.log(v.f)], sf, 4), nv = { pan: c[1], tilt: c[2], f: Math.exp(c[3]) }, d = sf(nv.pan, nv.tilt, nv.f, true);
      return { view: nv, score: c[0], lines: Object.keys(d.lines).filter(k => d.lines[k][1] > 12 && d.lines[k][1] / d.lines[k][0] > 0.5).length }; };
    if (o.only) return { ok: false, near, n: m.n, ms: Date.now() - t0 };
    // each neighbourhood is walked in on the wide map, the dozen best of those on the finer ones
    const done = keep.map(c => polish(polish(c, sw, 40), sc, 24)).sort((a, b) => b[0] - a[0]).slice(0, 14).map(c => polish(polish(c, sm, 16), sf, 6)).sort((a, b) => b[0] - a[0]);
    if (!done.length || !(done[0][0] > 0)) return { ok: false, near, why: 'no view of the pitch matches the lines in this picture', n: m.n, ms: Date.now() - t0 };
    const b = done[0], view = { pan: b[1], tilt: b[2], f: Math.exp(b[3]) }, det = sf(view.pan, view.tilt, view.f, true);
    const nl = Object.keys(det.lines).filter(k => det.lines[k][1] > 12 && det.lines[k][1] / det.lines[k][0] > 0.5).length;
    const other = done.slice(1).find(c => Math.abs(c[1] - b[1]) * view.f > 110 || Math.abs(c[2] - b[2]) * view.f > 110 || Math.abs(c[3] - b[3]) > 0.10), second = other ? other[0] : 0;
    const why = b[0] < PLACE_MIN ? 'too few of the pitch lines could be matched in this picture' : nl < 4 ? 'only ' + nl + ' pitch line' + (nl === 1 ? ' is' : 's are') + ' clear in this picture, which is not enough to be sure where the camera points'
      : b[0] - second < 0.12 ? 'two different views fit this picture almost equally well' : '';
    return { ok: !why, why, near, view, score: b[0], P: det.P, lines: nl, second, n: m.n, ms: Date.now() - t0 };
  }
  const PLACE_MIN = 0.6, LINES_SURE = 0.7;      // LINES_SURE: below it a line answer is worth a second opinion from the picture (camPlace's o.both)
  const MATCH_MIN = 0.85;        // a picture match taken on its own word (the trial's right answers scored 0.86–0.95; a repeating stand can reach the low 0.8s at the wrong place)

  // ── PLACING A FRAME BY MATCHING THE PICTURE (Nov 2026, for cameras behind a goal) ──
  // From behind a goal the lines across the pitch are seen edge-on and cannot be found, but the far stand, the posts and the
  // hoardings fill the picture and never move. The camera only turns and zooms, so a candidate view says exactly where each
  // spot of the new picture was in the picture of a set-up moment; the view whose spots agree best (brightness pattern,
  // whatever the overall light) is the answer. Needs the set-up moments' pictures (grabbed from the video by the page).
  // Trialled on one match: behind-goal camera that zooms 12 of 18 moments right by eye (the lines alone: 1), a hand-lined
  // moment placed from another 4–5 px from the hand line-up. A straight lens only (no bend).
  function grayOf(img) { const N = img.w * img.h, ch = img.ch || 4, d = img.data, g = new Float32Array(N); for (let i = 0, q = 0; i < N; i++, q += ch) g[i] = 0.3 * d[q] + 0.6 * d[q + 1] + 0.1 * d[q + 2]; return { w: img.w, h: img.h, g }; }
  function halfOf(a) { const w = a.w >> 1, h = a.h >> 1, g = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = 2 * y * a.w + 2 * x; g[y * w + x] = (a.g[i] + a.g[i + 1] + a.g[i + a.w] + a.g[i + a.w + 1]) / 4; } return { w, h, g }; }
  // a picture ready for matching: itself and four halvings (960 → 60 px wide)
  function matchPicture(img) { if (!img || !img.data || img.w < 320) return null; const out = [grayOf(img)]; for (let i = 1; i < 5; i++) out.push(halfOf(out[i - 1])); return out; }
  function rotOf(v, roll) { const B = camVec(v), c = Math.cos(roll || 0), s = Math.sin(roll || 0), r = B.r, d = B.d, f = B.f;
    return [c * r[0] + s * d[0], c * r[1] + s * d[1], c * r[2] + s * d[2], -s * r[0] + c * d[0], -s * r[1] + c * d[1], -s * r[2] + c * d[2], f[0], f[1], f[2]]; }
  function matchScorer(cam, refs, cur, lvl, GX, GY) {
    const C = cur[lvl], pts = []; for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) { const x = (i + 0.5) / GX, y = (j + 0.5) / GY; pts.push([x * FW - FW / 2, y * FH - FH / 2, C.g[Math.min(C.h - 1, Math.floor(y * C.h)) * C.w + Math.min(C.w - 1, Math.floor(x * C.w))]]); }
    const RR = refs.map(r => ({ R: rotOf(r.view, cam.roll), f: r.view.f, pyr: r.pic })), spacing = FW / GX;
    return function (pan, tilt, f, ri) { const A = rotOf({ pan, tilt }, cam.roll), B = RR[ri], R = B.R, M = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) M[a * 3 + b] = R[a * 3] * A[b * 3] + R[a * 3 + 1] * A[b * 3 + 1] + R[a * 3 + 2] * A[b * 3 + 2];   // new picture → direction → the set-up moment's picture
      const sc = spacing * B.f / f; let L = 0; while (L < B.pyr.length - 1 && FW / B.pyr[L].w * 1.5 < sc) L++; const P = B.pyr[L], kx = P.w / FW, ky = P.h / FH;
      let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
      for (let i = 0; i < pts.length; i++) { const q = pts[i], x = q[0] / f, y = q[1] / f, z = M[6] * x + M[7] * y + M[8]; if (z < 0.2) continue;
        const u = (B.f * (M[0] * x + M[1] * y + M[2]) / z + FW / 2) * kx - 0.5, v = (B.f * (M[3] * x + M[4] * y + M[5]) / z + FH / 2) * ky - 0.5; if (u < 0 || v < 0 || u >= P.w - 1 || v >= P.h - 1) continue;
        const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, k = y0 * P.w + x0, b = (P.g[k] * (1 - fx) + P.g[k + 1] * fx) * (1 - fy) + (P.g[k + P.w] * (1 - fx) + P.g[k + P.w + 1] * fx) * fy, a = q[2];
        n++; sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b; }
      if (n < pts.length * 0.3) return 0; const va = saa - sa * sa / n, vb = sbb - sb * sb / n; if (va < 1e-6 || vb < 1e-6) return 0;
      return Math.max(0, (sab - sa * sb / n) / Math.sqrt(va * vb)) * Math.sqrt(Math.min(1, n / pts.length / 0.7)); };       // agreement, marked down when little of the picture overlaps
  }
  // refs: [{pic (matchPicture of the set-up moment), view}] → {view, score (0–1), second, ref, ms} or null
  function camMatch(img, cam, refs) {
    // The zoom is searched from 0.6× to 5× the set-up moments' own (it was 3× until a tight shot of the same match, 4.2× the
    // set-up's zoom, was placed or refused by chance: the right answer lay outside the sweep and was only reached when the
    // walk happened to wander there. At 5× that moment, and one more of the trial's, are placed every time; +0.35 s).
    const t0 = Date.now(), cur = matchPicture(img); refs = (refs || []).filter(r => r && r.pic && r.view); if (!cur || !refs.length || (cam && cam.k)) return null;
    const fs = refs.map(r => r.view.f), fmin = Math.min(...fs) * 0.6, fmax = Math.max(...fs) * 5, cands = [], mc = matchScorer(cam, refs, cur, 3, 40, 22), mq = matchScorer(cam, refs, cur, 4, 24, 13);     // mq: the first, coarse sweep (the 60-px picture, steps of ~40 px)
    for (let lf = Math.log(fmin); lf <= Math.log(fmax) + 1e-9; lf += 0.08) { const f = Math.exp(lf), st = 40 / f;
      for (let ri = 0; ri < refs.length; ri++) { const rv = refs[ri].view, hp = Math.atan(800 / rv.f) + 0.02, ht = Math.atan(450 / rv.f) + 0.02;     // the new picture's centre lies inside the set-up moment's picture
        for (let tilt = rv.tilt - ht; tilt <= rv.tilt + ht; tilt += st) for (let pan = rv.pan - hp; pan <= rv.pan + hp; pan += st) { const s = mq(pan, tilt, f, ri); if (s > 0.3) cands.push([s, pan, tilt, lf, ri]); } } }
    cands.sort((a, b) => b[0] - a[0]);
    const keep = []; for (const c of cands) { const f = Math.exp(c[3]); if (keep.every(k => Math.abs(k[1] - c[1]) * f > 50 || Math.abs(k[2] - c[2]) * f > 50 || Math.abs(k[3] - c[3]) > 0.1)) keep.push(c); if (keep.length >= 30) break; }
    const mf = matchScorer(cam, refs, cur, 1, 96, 54);
    const polish = (c, S, step0) => { let x = [c[1], c[2], c[3]], best = S(x[0], x[1], Math.exp(x[2]), c[4]);
      for (let step = step0; step > 0.3; step *= 0.6) { let moved = true, g = 0; while (moved && g++ < 30) { moved = false; const f = Math.exp(x[2]), dd = [step / f, step / f, step / 800];
        for (let j = 0; j < 3; j++) for (const sg of [-1, 1]) { const y = x.slice(); y[j] += sg * dd[j]; const q = S(y[0], y[1], Math.exp(y[2]), c[4]); if (q > best + 1e-6) { best = q; x = y; moved = true; } } } }
      return [best, x[0], x[1], x[2], c[4]]; };
    // each neighbourhood is walked in on the coarse picture, the ten best on the finer ones — each of those from a few starts
    // around it too, since the walk can stop a couple of dozen px short on a camera that has hardly moved
    const around = c => { const f = Math.exp(c[3]), out = [c]; [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach(d => out.push([c[0], c[1] + d[0] * 24 / f, c[2] + d[1] * 24 / f, c[3] + d[2] * 0.025, c[4]])); return out; };
    const done = keep.map(c => polish(polish(c, mq, 30), mc, 14)).sort((a, b) => b[0] - a[0]).slice(0, 10).map(c => around(c).map(s => polish(polish(s, mc, 14), mf, 8)).sort((a, b) => b[0] - a[0])[0]).sort((a, b) => b[0] - a[0]); if (!done.length) return null;
    const b = done[0], f = Math.exp(b[3]), other = done.slice(1).find(c => Math.abs(c[1] - b[1]) * f > 110 || Math.abs(c[2] - b[2]) * f > 110 || Math.abs(c[3] - b[3]) > 0.1);
    return { view: { pan: b[1], tilt: b[2], f }, score: b[0], second: other ? other[0] : 0, ref: b[4], ms: Date.now() - t0 };
  }
  // how far apart two views draw the pitch (rms px over the part of the pitch the first one shows)
  function viewGap(fit, a, b) { let s = 0, n = 0; for (let X = 0; X <= fit.len; X += fit.len / 16) for (let Y = 0; Y <= fit.wid; Y += fit.wid / 8) { const p = camProject(fit.cam, { pan: a.pan, tilt: a.tilt, f: a.f }, X, Y), q = camProject(fit.cam, { pan: b.pan, tilt: b.tilt, f: b.f }, X, Y);
    if (p && q && p[0] > 0 && p[0] < FW && p[1] > 0 && p[1] < FH) { s += (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; n++; } } return n ? Math.sqrt(s / n) : 1e9; }
  // camPlace(img, fit, o) → {ok, view, how ('lines' | 'picture' | 'both' | 'still'), why?, ms}
  //   o.still: this camera never moves · o.refs: [{pic, view}] the set-up moments' pictures (for matching the picture)
  // The lines are tried first. When they are not enough and the set-up's pictures are to hand, the picture is matched; that
  // answer is taken when it is strong on its own, when the lines back it, or when both ways land on the same view.
  function camPlace(img, fit, o) {
    o = o || {}; const t0 = Date.now(), L = o.L || camPlaceLines(img, fit, o); if (L.still || (L.ok && !o.both)) return Object.assign({}, L, { how: L.still ? 'still' : 'lines', near: undefined, L: L.still ? undefined : L });
    const refs = (o.refs || []).filter(r => r && r.pic && r.view), M = refs.length && fit && fit.cam ? camMatch(img, fit.cam, refs) : null;
    const out = (ok, view, how, why) => ({ ok, view, how, why: ok ? '' : why, lines: L.lines, score: L.score, match: M ? M.score : null, L: ok || M ? undefined : L, ms: Date.now() - t0 });   // (L: the line search, to hand back in with o.refs instead of searching again)
    // the lines found a view, but only just (behind a goal two views a dozen px apart can suit the lines equally): when the
    // picture match is strong and lands on the same place, its view — tightened onto the lines — is the steadier answer
    if (L.ok) { if (M && L.score < LINES_SURE && M.score >= MATCH_MIN && viewGap(fit, M.view, L.view) < 40) { const N = L.near(M.view); return out(true, viewGap(fit, M.view, N.view) < 12 ? N.view : M.view, 'both'); }
      return out(true, L.view, 'lines'); }
    if (!M) return out(false, L.view, '', (L.why || 'this picture could not be matched') + (refs.length || !o.wantRefs ? '' : ' (the set-up moments’ pictures could not be loaded to match against)'));
    const N = L.near ? L.near(M.view) : null, backed = N && N.score >= 0.45 && N.lines >= 3 && viewGap(fit, M.view, N.view) < 25;
    if (L.view && viewGap(fit, M.view, L.view) < 40 && M.score >= 0.6) return out(true, backed ? N.view : M.view, 'both');          // both ways agree
    if (backed && M.score >= 0.6) return out(true, N.view, 'both');                                                             // the lines back the matched view
    if (M.score >= MATCH_MIN && M.score - M.second >= 0.025) return out(true, N && N.score >= 0.3 && viewGap(fit, M.view, N.view) < 12 ? N.view : M.view, 'picture');
    return out(false, M.view, '', M.score < MATCH_MIN ? 'this picture is too different from the moments lined up in the set-up (try adding a set-up moment like this one)' : 'two different views match this picture almost equally well');
  }
  // a placed view as an ordinary 📐 line-up shape, so everything that reads a line-up (the lines, the top view, 👥, 📍) works
  // unchanged and the points can still be dragged by hand: up to 10 named points (24 for a bent lens), those in the picture first, spread out
  function camPitchShape(fit, view, o) {
    const kp = keypoints(fit.len, fit.wid), P = fit.parts || { A: true, B: true, H: true }, all = [];
    Object.keys(kp).forEach(k => { if ((k[0] === 'A' && !P.A) || (k[0] === 'B' && !P.B) || (k[0] === 'H' && !P.H)) return; const r = camProject(fit.cam, view, kp[k].X, kp[k].Y); if (!r) return;
      const x = r[0] / FW, y = r[1] / FH; if (x < -0.45 || x > 1.45 || y < -0.45 || y > 1.45) return; all.push({ k, x, y, in: x >= 0.02 && x <= 0.98 && y >= 0.02 && y <= 0.98 }); });
    const pick = []; const far = q => pick.reduce((d, p) => Math.min(d, Math.hypot((p.x - q.x) * 16, (p.y - q.y) * 9)), 1e9);
    const most = fit.cam.k ? 24 : 10;                 // a straight lens is pinned exactly by a few points; a bent one needs many
    while (pick.length < most && all.length) { let bi = -1, bv = -1; all.forEach((q, i) => { const v = (pick.length ? far(q) : 1) * (q.in ? 3 : 1); if (v > bv) { bv = v; bi = i; } }); if (bv < 0.25 && pick.length >= 8) break; pick.push(all.splice(bi, 1)[0]); }
    if (pick.length < 4) return null;
    const shape = { type: 'pitch', len: fit.len, wid: fit.wid, man: true, pts: pick.map(q => ({ k: q.k, x: +q.x.toFixed(4), y: +q.y.toFixed(4) })) };
    if (o && o.rev) shape.rev = true; return model(shape) ? shape : null;
  }
  // ── SEVERAL CAMERA POSITIONS IN ONE VIDEO (Barry, Dec 2026) ──
  // TV coverage cuts between cameras: its moments are NOT one camera that turns and zooms, and fitting them as one puts every
  // line-up hundreds of px out (a Croke Park broadcast: a moment whose own clicks fitted to 3 px was shown "216 px, poor").
  // cameraGroups sorts the line-ups into camera positions: a line-up joins a position only when all of that position's
  // line-ups still fit together (8 px, or three times a line-up's own fit when its clicks are rough); otherwise it starts a
  // position of its own. A line-up that cannot be solved at all is listed in `bad` and never spoils the others.
  //   → {groups:[{idx:[ref numbers], fit (a cameraFit of those refs)}], own:[each ref's own model or null], bad:[ref numbers]}
  function cameraGroups(refs, o) {
    refs = refs || []; const own = refs.map(R => (R && Array.isArray(R.pts) && R.pts.length ? soloModel(R, o && o.size) || soloModel(R) : null)), groups = [], bad = [];
    const fits = (F, idx) => !!F && F.err <= 8 && F.errs.every((e, j) => e <= Math.max(8, 3 * own[idx[j]].err));
    refs.forEach((R, i) => { if (!own[i]) { bad.push(i); return; } let best = null;
      groups.forEach(g => { const idx = g.idx.concat([i]); let F = null; try { F = cameraFit(idx.map(j => refs[j]), o); } catch (_) {} if (fits(F, idx) && (!best || F.err < best.F.err)) best = { g, F, idx }; });
      if (best) { best.g.idx = best.idx; best.g.fit = best.F; return; }
      let F = null; try { F = cameraFit([R], o); } catch (_) {} if (F) groups.push({ idx: [i], fit: F }); else bad.push(i); });
    return { groups, own, bad };
  }
  // ── LAYING THE WHOLE PITCH OVER THE PICTURE BY HAND (Barry, Dec 2026) ──
  // A camera state is {cam:{x,y,z,roll,k?}, view:{pan,tilt,f}, len, wid}. camDefault gives a sensible first view of the left
  // end ('A'), the middle ('H') or the right end ('B') from a main-stand camera; camDrag then moves it so that each PIN — a
  // spot of the pitch {X, Y} the user dragged to a spot of the picture {x, y (fractions)} — lands where it was dropped. With one
  // pin the camera only turns; with two it also zooms; from three it may move as well: every number is held back toward where it
  // was when the drag began, loosely for the easy ones (turn, zoom) and firmly for the camera's position and lean, the more
  // pins the looser. o.fixCam: the camera's position is already known (another moment of the same camera) — it only turns and zooms.
  function camDefault(len, wid, part) {
    len = +len || DEF_LEN; wid = +wid || DEF_WID; const cam = { x: len / 2, y: -32, z: 16, roll: 0 }, tx = part === 'A' ? 24 : part === 'B' ? len - 24 : len / 2, ty = wid * 0.45;
    const dx = tx - cam.x, dy = ty - cam.y, d = Math.hypot(dx, dy);
    return { cam, view: { pan: Math.atan2(dx, dy), tilt: Math.atan2(cam.z, d), f: FW * Math.hypot(d, cam.z) / 78 }, len, wid };
  }
  function camDrag(st, pins, o) {
    pins = (pins || []).filter(p => p && Number.isFinite(p.X) && Number.isFinite(p.Y) && Number.isFinite(p.x) && Number.isFinite(p.y)); const n = pins.length; if (!st || !n) return st;
    const fix = !!(o && o.fixCam), k = st.cam.k || 0;
    const x0 = [st.cam.x, st.cam.y, st.cam.z, st.view.pan, st.view.tilt, Math.log(st.view.f), st.cam.roll || 0];
    // how firmly each number is held (px of misfit that one unit of change is worth): metres, radians, log-zoom
    const pos = fix || n < 3 ? 1e5 : n === 3 ? 4 : n === 4 ? 1.2 : 0.3, W = [pos, pos, pos * 1.5, 0, 0, n < 2 ? 1e6 : n === 2 ? 20 : 0, fix || n < 4 ? 1e6 : n < 6 ? 4000 : 1200];
    const un = x => ({ cam: { x: x[0], y: x[1], z: Math.max(1, x[2]), roll: clamp(x[6], -0.12, 0.12), k }, view: { pan: x[3], tilt: clamp(x[4], -0.15, 1.5), f: Math.exp(clamp(x[5], 4.5, 12)) } });
    const res = x => { const P = un(x), out = [];
      pins.forEach(p => { const r = camProject(P.cam, P.view, p.X, p.Y); if (!r) { out.push(2000, 2000); return; } out.push(r[0] - p.x * FW, r[1] - p.y * FH); });
      for (let j = 0; j < 7; j++) if (W[j]) out.push(W[j] >= 1e5 ? (x[j] - x0[j]) * 1e5 : W[j] * (x[j] - x0[j])); return out; };
    const R = lmFit(res, x0, 40), P = un(R.x), rr = res(R.x); let e = 0; for (let i = 0; i < 2 * n; i++) e += rr[i] * rr[i];
    if (!Number.isFinite(R.cost)) return st;
    return { cam: P.cam, view: P.view, len: st.len, wid: st.wid, err: Math.sqrt(e / n) };
  }
  // the spot of the pitch's MARKINGS drawn nearest a spot of the picture (x, y fractions): {X, Y, d (px away, nominal)} — for
  // grabbing a drawn line. null when nothing is drawn within `reach` px.
  function camNearest(st, x, y, reach) {
    let best = null; const px = x * FW, py = y * FH;
    markings(st.len, st.wid).forEach(poly => { for (let i = 0; i < poly.length - 1; i++) { const a = poly[i], b = poly[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nn = Math.max(1, Math.ceil(L / 0.5));
      for (let q = 0; q <= nn; q++) { const X = a[0] + (b[0] - a[0]) * q / nn, Y = a[1] + (b[1] - a[1]) * q / nn, r = camProject(st.cam, st.view, X, Y); if (!r) continue; const d = Math.hypot(r[0] - px, r[1] - py); if (!best || d < best.d) best = { X, Y, d }; } } });
    return best && best.d <= (reach || 1e9) ? best : null;
  }
  // which of the pitch a camera state SHOWS (so a saved line-up claims no more than was lined up): {A, B, H, lenKnown}
  function camSees(st) {
    const kp = keypoints(st.len, st.wid), see = { A: 0, B: 0, H: 0 };
    Object.keys(kp).forEach(k => { const r = camProject(st.cam, st.view, kp[k].X, kp[k].Y); if (r && r[0] >= 0 && r[0] <= FW && r[1] >= 0 && r[1] <= FH) see[k[0]]++; });
    const A = see.A >= 2, B = see.B >= 2, H = see.H >= 1, n = (A ? 1 : 0) + (B ? 1 : 0) + (H ? 1 : 0);
    return n >= 2 ? { A: true, B: true, H: true, lenKnown: true } : n === 1 && (A || B) ? { A, B, H: false, lenKnown: false } : { A: true, B: true, H: true, lenKnown: false };
  }
  // ── THE WHITE LINES IN THE PICTURE: a check, and a snap (Barry, Dec 2026) ──
  // lineCheck: how much of the pitch as DRAWN lies on white lines FOUND in the picture — a measure of a line-up that does not
  // depend on the clicks at all. → {P (0–1, by length on the picture), lines (different markings matched), score, n (line pixels found)}
  // or null when the picture has no lines to judge by. `mask` is a lineMask of the picture (made once per picture).
  const _snapScore = (P, px, n) => { const R = Math.min(1, px / (n * 0.55)); return 2 * P * R / (P + R + 1e-9); };
  function lineCheck(mask, st, parts) {
    if (!mask || !st || !(mask.n >= 60)) return null;
    const w = mask.w, h = mask.h, T = Math.max(2.5, w / 160), D = mask._Df || (mask._Df = distMap(mask, T));
    const d = placeScorer({ cam: st.cam }, placePieces({ len: st.len, wid: st.wid, parts: parts || st.parts }, 1), D, w, h, T, mask.det)(st.view.pan, st.view.tilt, st.view.f, true);
    return { P: d.P, tot: d.tot, lines: Object.keys(d.lines).filter(k => d.lines[k][1] > 12 && d.lines[k][1] / d.lines[k][0] > 0.5).length, score: _snapScore(d.P, d.px, mask.n), n: mask.n };
  }
  // camSnap: from a view that is ROUGHLY right (within a few dozen px), every number of the camera — where it stands, where it
  // points, its zoom and lean, and (o.freeWid) the pitch's width — is walked to where the drawn markings lie best on the white
  // lines found in the picture. o.fixCam: the camera's position is known — only pan, tilt and zoom move.
  //   → {ok, why?, st (the snapped state), before, after (lineCheck of each), moved (rms px the drawn pitch moved)}
  function camSnap(mask, st, o) {
    o = o || {}; if (!mask || !(mask.n >= 60)) return { ok: false, why: 'no white pitch lines could be found in this picture' };
    const w = mask.w, h = mask.h, parts = o.parts || st.parts, k = st.cam.k || 0, pcache = {};
    const pieces = (len, wid, step) => { const key = len + '|' + wid + '|' + step; return pcache[key] || (pcache[key] = placePieces({ len, wid, parts }, step)); };
    const unc = x => ({ cam: { x: x[3], y: x[4], z: Math.max(1, x[5]), roll: clamp(x[6], -0.12, 0.12), k }, view: { pan: x[0], tilt: clamp(x[1], -0.15, 1.5), f: Math.exp(clamp(x[2], 4.5, 12)) }, len: st.len, wid: o.freeWid ? clamp(x[7], 70, 100) : st.wid });
    const un = x => { const P = unc(x); P.wid = Math.round(P.wid * 2) / 2; return P; };
    const scorer = (T, step) => { const D = distMap(mask, T); return x => { const P = un(x), s = placeScorer({ cam: P.cam }, pieces(P.len, P.wid, step), D, w, h, T, mask.det)(P.view.pan, P.view.tilt, P.view.f); return s[2] < w * 0.4 ? 0 : _snapScore(s[0], s[1], mask.n); }; };
    const x0 = [st.view.pan, st.view.tilt, Math.log(st.view.f), st.cam.x, st.cam.y, st.cam.z, st.cam.roll || 0, st.wid];
    const free = o.fixCam ? [0, 1, 2] : o.freeWid ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 1, 2, 3, 4, 5, 6];
    const walk = (x, S, idx, step0, stop) => { let best = S(x);
      for (let step = step0; step > stop; step *= 0.6) { let moved = true, guard = 0; while (moved && guard++ < 40) { moved = false; const f = Math.exp(x[2]), dd = [step / f, step / f, step / 800, step / 25, step / 25, step / 40, step / 1500, step / 12];
        for (const j of idx) for (const sg of [-1, 1]) { const y = x.slice(); y[j] += sg * dd[j]; const q = S(y); if (q > best + 1e-6) { best = q; x = y; moved = true; } } } }
      return x; };
    const Sf = scorer(Math.max(2.5, w / 160), 1);
    // way 1: walk each number uphill on wider-then-finer maps
    let xa = walk(x0.slice(), scorer(w / 20, 3), [0, 1, 2], 30, 6); xa = walk(xa, scorer(w / 40, 3), free, 20, 4); xa = walk(xa, scorer(w / 80, 1), free, 10, 1.5); xa = walk(xa, Sf, free, 4, 0.4);
    // way 2: every short piece of the drawn markings looks ACROSS itself for the nearest white line (within R px), and the
    // camera is moved to close all those gaps at once (least squares, far-off pairs counting for less); repeated as R shrinks.
    // It pulls a whole line onto its white line even when only part of it began nearby, which the walk cannot.
    const samp = []; markings(st.len, st.wid, parts).forEach((poly, pi) => { for (let i = 0; i < poly.length - 1; i++) { const L = Math.hypot(poly[i + 1][0] - poly[i][0], poly[i + 1][1] - poly[i][1]), n = Math.max(1, Math.round(L / 1.5)); for (let q = 0; q < n; q++) samp.push([pi, i, (q + 0.5) / n]); } });
    const at = (M, s) => { const a = M[s[0]][s[1]], b = M[s[0]][s[1] + 1]; return [a[0] + (b[0] - a[0]) * s[2], a[1] + (b[1] - a[1]) * s[2], b[0] - a[0], b[1] - a[1]]; };
    const sx = w / FW, sy = h / FH, lit = (u, v) => u >= 0 && v >= 0 && u < w && v < h && mask.line[v * w + u] === 1;
    const pull = (x, R) => { const P = unc(x), M = markings(P.len, P.wid, parts), m = [];
      samp.forEach(s => { const g = at(M, s), p = camProject(P.cam, P.view, g[0], g[1]); if (!p) return; const L = Math.hypot(g[2], g[3]) || 1, p2 = camProject(P.cam, P.view, g[0] + g[2] / L * 0.5, g[1] + g[3] / L * 0.5); if (!p2) return;
        const tx = p2[0] - p[0], ty = p2[1] - p[1], tl = Math.hypot(tx, ty); if (tl < 1e-6) return; const nx = -ty / tl, ny = tx / tl, u = p[0] * sx, v = p[1] * sy; if (u < 1 || v < 1 || u >= w - 1 || v >= h - 1) return;
        let hit = null; for (let a = 0; a <= R && hit === null; a++) for (const sg of (a ? [1, -1] : [1])) { if (!lit(Math.round(u + sg * a * nx), Math.round(v + sg * a * ny))) continue;
          let b = a; while (b < a + 4 && lit(Math.round(u + sg * (b + 1) * nx), Math.round(v + sg * (b + 1) * ny))) b++; hit = sg * (a + b) / 2; break; }
        if (hit === null) return; m.push([s, p[0] + hit * nx / sx, p[1] + hit * ny / sy, nx, ny]); });
      if (m.length < 30) return null;
      const W = [0, 0, 0, o.fixCam ? 1e5 : 0.5, o.fixCam ? 1e5 : 0.5, o.fixCam ? 1e5 : 1, o.fixCam ? 1e5 : 1500, o.freeWid ? 1.5 : 1e5], c = 6, wt = Math.sqrt(60 / m.length);
      const res = y => { const Q = unc(y), MM = markings(Q.len, Q.wid, parts), out = [];
        m.forEach(q => { const g = at(MM, q[0]), r = camProject(Q.cam, Q.view, g[0], g[1]); if (!r) { out.push(50 * wt); return; } const d = (r[0] - q[1]) * q[3] + (r[1] - q[2]) * q[4], ad = Math.abs(d); out.push(wt * (ad < c ? d : Math.sign(d) * Math.sqrt(c * (2 * ad - c)))); });
        for (let j = 0; j < 8; j++) if (W[j]) out.push(W[j] * (y[j] - x0[j])); return out; };
      const F = lmFit(res, x, 12); return Number.isFinite(F.cost) ? F.x : null; };
    // tried from the view as given and from a few views a little to each side of it and a little closer / wider (a start that
    // is a line's width out can settle on the neighbouring line; the best of the tries is the answer)
    let xb = null, sb = -1; const f0 = Math.exp(x0[2]), nt = o.tries === 1 ? 1 : 7;
    [[0, 0, 0], [25, 0, 0], [-25, 0, 0], [0, 18, 0], [0, -18, 0], [0, 0, 0.04], [0, 0, -0.04]].slice(0, nt).forEach(d => { let y = x0.slice(); y[0] += d[0] / f0; y[1] += d[1] / f0; y[2] += d[2];
      for (const R of [w / 16, w / 16, w / 24, w / 24, w / 40, w / 40, w / 80, w / 80, 4, 4, 3, 3]) { const z = pull(y, Math.max(3, Math.round(R))); if (!z) break; y = z; }
      const q = Sf(y); if (q > sb) { sb = q; xb = y; } });
    xb = walk(xb, Sf, free, 3, 0.4);
    const x = Sf(xb) > Sf(xa) ? xb : xa;
    const st0 = { cam: st.cam, view: st.view, len: st.len, wid: st.wid }, before = lineCheck(mask, st0, parts);
    const P = un(x), after = lineCheck(mask, P, parts);
    let s = 0, n = 0; for (let X = 0; X <= st.len; X += st.len / 16) for (let Y = 0; Y <= st.wid; Y += st.wid / 8) { const a = camProject(st0.cam, st0.view, X, Y), b = camProject(P.cam, P.view, X * P.len / st.len, Y * P.wid / st.wid); if (a && b && a[0] > 0 && a[0] < FW && a[1] > 0 && a[1] < FH) { s += (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2; n++; } }
    const moved = n ? Math.sqrt(s / n) : 0;
    const why = !after || !before ? 'no white pitch lines could be found in this picture' : after.score <= before.score + 1e-4 ? 'the lines are already as close to the white lines as they can be put' : after.lines < 3 ? 'too few white lines are clear in this picture to snap to' : '';
    return { ok: !why, why, st: why ? st0 : P, before, after, moved, way: x === xb ? 'pull' : 'walk' };
  }
  const API = { DEF_LEN, DEF_WID, FW, FH, keypoints, lineDefs, partsOf, cameraFit, soloModel, oddClick, cameraGroups, camDefault, camDrag, camNearest, camSees, lineCheck, camSnap, camPlace, camPlaceLines, camMatch, LINES_SURE, matchPicture, camPitchShape, lineMask, camProject, camGround, camLinesSvg, camFromH, homography, model, toFrame, toGround, groundDist, groundEllipse, markings, linesSvg, diagramSvg,
    shotChartToMetres, koChartToMetres, chartToPitch, seenEnd, periodOf, attacksLeft, spotEnd,
    hullOf, areaOf, onGrass, positions, figureLines, posMap, posFrameSvg, posMapOnFrame, teamOf };
  root.CohPitch = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
