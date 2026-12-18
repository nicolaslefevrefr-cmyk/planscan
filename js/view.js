// AR view of simulation results: the plan is laid on the real rooms by aiming at two or three corners,
// then temperatures and air movements are drawn over the camera image.
import { open, els, paintState, listen, press, buzz, feedWalls, mul } from './ar.js';
import { Walls, rigid } from './corners.js';
import { median } from './scan.js';
import { roomsOf, roomAt, makeField, heat, heatCss, planToAr, apply, arToPlan, inPoly } from './field.js';

const $ = s => document.querySelector(s);
const YEL = [1, 0.77, 0, 1], CYAN = [0.15, 0.85, 0.95, 1], GREEN = [0.3, 0.9, 0.4, 1], WHITE = [1, 1, 1, 1], al = (c, a) => [c[0], c[1], c[2], a];
const SPEED = 2; // air is shown faster than it moves, or it would hardly be seen

// opt: { plan (plan file), results (results file), fmt, onEnd(message) }
export async function startView(opt) {
  const F = opt.plan, field = makeField(opt.results), R = roomsOf(F), ui = els(), fmt = opt.fmt;
  const levels = (F.levels || []).filter(l => R.some(r => r.level === l.id)).sort((a, b) => a.z - b.z);
  if (!levels.length) throw new Error('The plan has no room.');
  const X = { map: $('#ar-map'), cv: $('#ar-map canvas'), lv: $('#ar-map button'), vis: $('#ar-vis'), rng: $('#ar-vis input'), hb: $('#ar-vis b'), leg: $('#ar-legend') };
  let S = null, step = 'floor', note = null, li = 0, sel = null, marks = [], T = null, fit = null, floorY = null, fkey = null, aim = null, room = null, last = 0, gpu = null;
  const fl = [], walls = new Walls(); let sugg = [], wallsAt = 0;
  const L = { slice: true, wall: false, cloud: false, flow: true, all: false }; let sliceH = 1.1, wall = null;
  const say = (t, ms = 3200) => { note = { t, until: performance.now() + ms }; };
  const level = () => levels[li], z0 = () => level().z, rooms = () => R.filter(r => r.level === level().id);
  // Corners of the level: what the plan shows, in plan file coordinates
  const corners = () => rooms().flatMap(r => r.outline.map((p, i) => ({ X: p[0], Y: p[1], room: r, i })));
  const M = () => T && floorY !== null ? planToAr(T, floorY, z0()) : null;

  // ---------------------------------------------------------------- legend, layers, map
  X.leg.querySelector('i').style.background = heatCss();
  const sp = X.leg.querySelectorAll('span'); sp[0].textContent = `${field.lo.toFixed(1)}`; sp[1].textContent = `${((field.lo + field.hi) / 2).toFixed(1)}`; sp[2].textContent = `${field.hi.toFixed(1)} °C`;
  const paintVis = () => { X.vis.querySelectorAll('[data-k]').forEach(b => { b.classList.toggle('on', !!L[b.dataset.k]); b.hidden = b.dataset.k === 'flow' && !field.hasV; }); X.rng.parentElement.hidden = !L.slice; X.hb.textContent = fmt(sliceH); };
  const maxH = () => Math.max(...rooms().map(r => r.h));
  X.rng.max = String(Math.round(maxH() * 20) / 20); X.rng.value = String(sliceH);
  const mapFit = () => { const C = corners(), xs = C.map(c => c.X), ys = C.map(c => -c.Y), W = X.cv.clientWidth || 150, H = X.cv.clientHeight || 150, k = Math.min((W - 24) / (Math.max(...xs) - Math.min(...xs) || 1), (H - 24) / (Math.max(...ys) - Math.min(...ys) || 1)); return { k, x: (W - k * (Math.max(...xs) + Math.min(...xs))) / 2, y: (H - k * (Math.max(...ys) + Math.min(...ys))) / 2, W, H }; };
  const drawMap = cam => {
    const c = X.cv, d = devicePixelRatio || 1, f = mapFit(); if (c.width !== Math.round(f.W * d)) { c.width = Math.round(f.W * d); c.height = Math.round(f.H * d); }
    const g = c.getContext('2d'), P = (x, y) => [f.x + x * f.k, f.y - y * f.k]; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, f.W, f.H);
    g.lineJoin = 'round'; for (const r of rooms()) { g.beginPath(); r.outline.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...P(p[0], p[1]))); g.closePath(); g.fillStyle = r === room ? 'rgba(10,108,255,.12)' : '#f4f7f8'; g.fill(); g.strokeStyle = '#1c2b33'; g.lineWidth = 1.6; g.stroke(); }
    corners().forEach((q, i) => { const [x, y] = P(q.X, q.Y), m = marks.some(k => k.i === i), s = sel === i; g.beginPath(); g.arc(x, y, s ? 7 : m ? 5.5 : 4, 0, 7); g.fillStyle = s ? '#ffc400' : m ? '#2fb84f' : '#fff'; g.fill(); g.strokeStyle = '#1c2b33'; g.lineWidth = s ? 2.4 : 1.4; g.stroke(); });
    if (cam) { const [x, y] = P(cam.p[0], cam.p[1]); g.beginPath(); g.moveTo(x, y); g.arc(x, y, 22, cam.a - 0.5, cam.a + 0.5); g.closePath(); g.fillStyle = 'rgba(10,108,255,.22)'; g.fill(); g.beginPath(); g.arc(x, y, 5, 0, 7); g.fillStyle = '#0a6cff'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
  };
  const mapTap = e => { e.preventDefault(); e.stopPropagation(); if (step !== 'align') return; const b = X.cv.getBoundingClientRect(), f = mapFit(), x = e.clientX - b.left, y = e.clientY - b.top; let best = null; corners().forEach((q, i) => { const d = Math.hypot(f.x + q.X * f.k - x, f.y - q.Y * f.k - y); if (d < 30 && (!best || d < best.d)) best = { i, d }; }); if (best) { sel = best.i; buzz(15); } };
  const nextLevel = e => { e.stopPropagation(); if (levels.length < 2) return; li = (li + 1) % levels.length; marks.forEach(m => S.drop(m.a)); marks = []; T = null; fit = null; sel = null; room = null; X.rng.max = String(Math.round(maxH() * 20) / 20); X.lv.textContent = level().name; buzz(15); };
  const visTap = e => { const b = e.target.closest('[data-k]'); if (!b) return; L[b.dataset.k] = !L[b.dataset.k]; if (b.dataset.k === 'wall' && L.wall) placeWall(); paintVis(); buzz(15); };

  // ---------------------------------------------------------------- alignment
  const solve = () => {
    if (marks.length < 2) { T = null; fit = null; return; }
    const A = marks.map(m => [m.q[0], -m.q[1]]), B = marks.map(m => m.a); T = rigid(A, B);
    const c = Math.cos(T.rot), s = Math.sin(T.rot), e = marks.map((m, i) => Math.hypot(c * A[i][0] - s * A[i][1] + T.off[0] - B[i][0], s * A[i][0] + c * A[i][1] + T.off[1] - B[i][1]));
    fit = marks.length > 2 ? Math.sqrt(e.reduce((a, b) => a + b * b, 0) / e.length) : null;
  };
  const span = () => { let d = 0; for (const a of marks) for (const b of marks) d = Math.max(d, Math.hypot(a.q[0] - b.q[0], a.q[1] - b.q[1])); return d; };
  // Where the centre of the screen meets the floor, or a corner found by the phone close to it
  const floorAim = f => {
    if (floorY === null || f.d[1] > -0.05) return null; const t = (floorY - f.o[1]) / f.d[1]; if (t <= 0 || t > 9) return null;
    const p = [f.o[0] + f.d[0] * t, f.o[2] + f.d[2] * t]; let best = null;
    for (const c of sugg) { const q = S.project([c.p[0], floorY, c.p[1]]); if (!q) continue; const k = Math.hypot(q[0] - innerWidth / 2, q[1] - innerHeight / 2); if (k < 60 && Math.hypot(c.p[0] - p[0], c.p[1] - p[1]) < 0.6 && (!best || k < best.k)) best = { c, k }; }
    return best ? { p: [...best.c.p], snap: true } : { p, snap: false };
  };
  const mark = () => {
    const C = corners(), q = C[sel]; if (!q || !aim) return;
    const old = marks.find(m => m.i === sel); if (old) { S.drop(old.a); marks = marks.filter(m => m !== old); }
    const a = [...aim.p], v0 = [...a], m = { i: sel, q: [q.X, q.Y], a }; marks.push(m);
    S.anchor(a, [a[0], floorY, a[1]], (dx, dy, dz) => { a[0] = v0[0] + dx; a[1] = v0[1] + dz; });
    solve(); buzz(25);
    if (marks.length === 2 && span() < 1.5) say('These two corners are close together: mark one farther away', 5000);
    else if (marks.length === 2) { const [p, r] = marks, dp = Math.hypot(p.q[0] - r.q[0], p.q[1] - r.q[1]), da = Math.hypot(p.a[0] - r.a[0], p.a[1] - r.a[1]); say(Math.abs(dp - da) > Math.max(0.25, 0.12 * dp) ? `The plan says ${fmt(dp)} between them, you aimed ${fmt(da)} apart. Check the corners` : 'Plan laid on the room. Check the lines, then press Show', 5000); }
    else if (fit !== null) say(`Corners agree within ${fmt(Math.max(0.01, fit))}`);
    // Next corner: the following one of the same room, not yet marked
    // Next corner: the one of the same room farthest from those marked
    sel = null; let far = 0; C.forEach((c, j) => { if (c.room !== q.room || marks.some(m => m.i === j)) return; const d = Math.min(...marks.map(m => Math.hypot(m.q[0] - c.X, m.q[1] - c.Y))); if (d > far) { far = d; sel = j; } });
  };

  // ---------------------------------------------------------------- GPU drawing
  const VS = 'attribute vec3 p;attribute vec4 c;attribute float s;uniform mat4 m;uniform float k;varying vec4 v;void main(){v=vec4(c.rgb*c.a,c.a);gl_Position=m*vec4(p,1.);gl_PointSize=clamp(s*k/gl_Position.w,1.,160.);}';
  const FT = 'precision mediump float;varying vec4 v;void main(){gl_FragColor=v;}', FP = 'precision mediump float;varying vec4 v;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;gl_FragColor=v*(1.-d*d);}';
  const setup = gl => {
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }, prog = fs => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(p, 0, 'p'); gl.bindAttribLocation(p, 1, 'c'); gl.bindAttribLocation(p, 2, 's'); gl.linkProgram(p); return { p, m: gl.getUniformLocation(p, 'm'), k: gl.getUniformLocation(p, 'k') }; };
    return { gl, tri: prog(FT), pts: prog(FP), cache: new Map(), dyn: gl.createBuffer() };
  };
  // Vertices: x y z r g b a size, in plan file coordinates
  const upload = (buf, arr) => { const gl = gpu.gl; gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW); };
  const mesh = (key, make) => { let e = gpu.cache.get(key); if (!e) { const a = make(); e = { buf: gpu.gl.createBuffer(), n: a.length / 8 }; upload(e.buf, a); gpu.cache.set(key, e); if (gpu.cache.size > 40) { const [k0, e0] = gpu.cache.entries().next().value; gpu.gl.deleteBuffer(e0.buf); gpu.cache.delete(k0); } } return e; };
  const draw = (prog, buf, n, mode, mvp, k) => {
    if (!n) return; const gl = gpu.gl; gl.useProgram(prog.p); gl.uniformMatrix4fv(prog.m, false, mvp); gl.uniform1f(prog.k, k); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 32, 28);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(mode, 0, n); gl.disableVertexAttribArray(2);
  };
  // Coloured grid of quads over a surface: at(a, b) gives the point of the plan file, or null outside the room
  const grid = (na, nb, at, alpha) => {
    const V = new Float32Array(na * nb * 3), ok = new Uint8Array(na * nb), C = new Float32Array(na * nb * 3), out = [];
    for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++) { const p = at(i, j), c = j * na + i; if (!p) continue; const t = field.T(...p); if (isNaN(t)) continue; ok[c] = 1; V.set(p, c * 3); C.set(heat(t, field.lo, field.hi), c * 3); }
    const put = c => out.push(V[c * 3], V[c * 3 + 1], V[c * 3 + 2], C[c * 3], C[c * 3 + 1], C[c * 3 + 2], alpha, 0);
    for (let j = 0; j < nb - 1; j++) for (let i = 0; i < na - 1; i++) { const a = j * na + i, b = a + 1, c = a + na + 1, d = a + na; if (ok[a] && ok[b] && ok[c] && ok[d]) [a, b, c, a, c, d].forEach(put); }
    return new Float32Array(out);
  };
  const G = 0.1;
  const slice = r => mesh(`s${r.id}|${sliceH}`, () => { const z = r.z + sliceH, na = Math.ceil((r.box[2] - r.box[0]) / G) + 1, nb = Math.ceil((r.box[3] - r.box[1]) / G) + 1; return grid(na, nb, (i, j) => { const x = Math.min(r.box[2], r.box[0] + i * G), y = Math.min(r.box[3], r.box[1] + j * G), e = 0.02, q = [Math.min(r.box[2] - e, Math.max(r.box[0] + e, x)), Math.min(r.box[3] - e, Math.max(r.box[1] + e, y))]; return inPoly(r.outline, ...q) ? [x, y, z] : null; }, 0.5); });
  const wallSlice = r => mesh(`w${r.id}|${wall.k}`, () => { const n = Math.ceil(20 / G), nz = Math.ceil(r.h / G) + 1; return grid(n, nz, (i, j) => { const s = -10 + i * G, x = wall.p[0] + wall.u[0] * s, y = wall.p[1] + wall.u[1] * s; return inPoly(r.outline, x, y) ? [x, y, r.z + Math.min(r.h - 0.02, Math.max(0.02, j * G))] : null; }, 0.42); });
  const cloud = r => mesh(`c${r.id}`, () => { const out = [], hot = field.lo + 0.72 * (field.hi - field.lo), cold = field.lo + 0.28 * (field.hi - field.lo), w = field.hi - field.lo; field.each((x, y, z, t) => { if (t > cold && t < hot) return; if (z < r.z || z > r.z + r.h || x < r.box[0] || x > r.box[2] || y < r.box[1] || y > r.box[3] || !inPoly(r.outline, x, y)) return; const k = Math.min(1, (t >= hot ? t - hot : cold - t) / (0.28 * w)), c = heat(t, field.lo, field.hi); const j = (a, b) => ((Math.sin(a * 12.9898 + b * 78.233 + z * 37.719) * 43758.5453) % 1) * 0.06; out.push(x + j(x, y), y + j(y, x), z + j(z, x + y), c[0], c[1], c[2], 0.08 + 0.34 * k, 0.12); }); return new Float32Array(out); });
  const placeWall = () => { const f = S?.rays[S.rays.length - 1]; if (!f || !T) { wall = null; return; } const p = arToPlan(T, floorY, z0(), [f.o[0] + f.d[0] * 1.4, f.o[1], f.o[2] + f.d[2] * 1.4]), q = arToPlan(T, floorY, z0(), [f.o[0] + f.d[0] * 1.4 + f.d[2], f.o[1], f.o[2] + f.d[2] * 1.4 - f.d[0]]), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; wall = { p, u: [(q[0] - p[0]) / l, (q[1] - p[1]) / l], k: performance.now() }; };

  // Particles carried by the air of the rooms shown
  let parts = [], partsFor = '';
  const spawn = (P, rs) => { const r = rs[Math.floor(Math.random() * rs.length)]; for (let n = 0; n < 30; n++) { const x = r.box[0] + Math.random() * (r.box[2] - r.box[0]), y = r.box[1] + Math.random() * (r.box[3] - r.box[1]), z = r.z + 0.05 + Math.random() * (r.h - 0.1); if (inPoly(r.outline, x, y) && !isNaN(field.T(x, y, z))) { P.p = [x, y, z]; P.r = r; P.h = [x, y, z, x, y, z, x, y, z, x, y, z, x, y, z, x, y, z, x, y, z, x, y, z]; P.age = 0; P.life = 4 + Math.random() * 6; P.at = 0; return; } } P.age = 1e9; };
  const flow = (rs, dt, now) => {
    const key = rs.map(r => r.id).join(); if (key !== partsFor) { partsFor = key; const n = Math.min(1600, Math.round(rs.reduce((s, r) => s + (r.box[2] - r.box[0]) * (r.box[3] - r.box[1]), 0) * 55)); parts = Array.from({ length: n }, () => { const P = {}; spawn(P, rs); P.age = Math.random() * P.life; return P; }); }
    const out = new Float32Array(parts.length * 9 * 8); let o = 0;
    for (const P of parts) {
      P.age += dt; if (P.age > P.life) spawn(P, rs); const v = field.vel(...P.p); if (isNaN(v[0])) { spawn(P, rs); continue; }
      const q = [P.p[0] + v[0] * dt * SPEED, P.p[1] + v[1] * dt * SPEED, P.p[2] + v[2] * dt * SPEED], r = P.r;
      if (q[2] < r.z + 0.02 || q[2] > r.z + r.h - 0.02 || !inPoly(r.outline, q[0], q[1])) { spawn(P, rs); continue; } P.p = q;
      if (now - P.at > 70) { P.at = now; P.h.splice(0, 0, ...q); P.h.length = 24; }
      const t = field.T(...q), c = heat(isNaN(t) ? field.lo : t, field.lo, field.hi), sp = Math.hypot(...v), fade = Math.min(1, P.age / 0.6, (P.life - P.age) / 0.6), a = (0.45 + Math.min(0.5, sp * 3)) * fade;
      out.set([q[0], q[1], q[2], c[0], c[1], c[2], a, 0.045], o); o += 8;
      for (let k = 0; k < 8; k++) { out.set([P.h[k * 3], P.h[k * 3 + 1], P.h[k * 3 + 2], c[0], c[1], c[2], a * (1 - k / 8) * 0.7, 0.03 * (1 - k / 12)], o); o += 8; }
    }
    return out.subarray(0, o);
  };

  // ---------------------------------------------------------------- frame
  const frame = (f, now) => {
    const dt = Math.min(0.06, last ? (now - last) / 1000 : 0.016); last = now;
    if (f) {
      if (!gpu) gpu = setup(f.gl);
      if (f.floor !== null && f.floor < f.o[1] - 0.5) { fl.push([now, f.floor]); while (fl.length > 40 || (fl.length && now - fl[0][0] > 1500)) fl.shift(); }
      feedWalls(walls, f, S); if (now - wallsAt > 300) { wallsAt = now; walls.update(now); sugg = walls.corners; }
      if (step !== 'floor') { solve(); aim = step === 'align' ? floorAim(f) : null; }
      const D = f.D, Mp = M(), tags = [], cam = Mp ? arToPlan(T, floorY, z0(), f.o) : null;
      if (cam) { const r = roomAt(rooms(), cam[0], cam[1], cam[2]); if (r) room = r; }
      if (step === 'align' && floorY !== null) {
        for (const c of sugg) D.diamond(c.p, floorY + 0.004, 0.07, al(CYAN, 0.8));
        if (aim) { D.ring(aim.p, floorY, aim.snap ? 0.1 : 0.06, sel === null ? al(WHITE, 0.6) : YEL); D.ring(aim.p, floorY, 0.025, sel === null ? al(WHITE, 0.6) : YEL); if (aim.snap) tags.push({ p: [aim.p[0], floorY + 0.25, aim.p[1]], t: 'Detected corner', cls: 'blue' }); }
        for (const m of marks) D.ring(m.a, floorY, 0.06, GREEN);
      }
      // The plan laid on the rooms: floor and ceiling lines, posts at the corners
      if (Mp) {
        const show = step === 'align' ? rooms() : room ? [room] : [], a = step === 'align' ? 0.95 : 0.4;
        for (const r of show) { const W = r.outline.map(p => apply(Mp, [p[0], p[1], r.z])); W.forEach((p, i) => { const q = W[(i + 1) % W.length]; D.line([p[0], p[2]], [q[0], q[2]], p[1] + 0.005, 0.02, al(CYAN, a)); D.line([p[0], p[2]], [q[0], q[2]], p[1] + r.h, 0.02, al(CYAN, a * 0.7)); if (step === 'align') D.post([p[0], p[2]], p[1], p[1] + r.h, f.o, al(CYAN, 0.8)); }); }
      }
      if (step === 'show' && Mp && gpu) {
        const gl = gpu.gl, mvp = mul(S.vp, Mp), k = f.vh * f.P[5] / 2, rs = L.all ? rooms() : room ? [room] : [];
        for (const r of rs) { if (L.slice) { const e = slice(r); draw(gpu.tri, e.buf, e.n, gl.TRIANGLES, mvp, k); } if (L.wall && wall) { const e = wallSlice(r); draw(gpu.tri, e.buf, e.n, gl.TRIANGLES, mvp, k); } if (L.cloud) { const e = cloud(r); draw(gpu.pts, e.buf, e.n, gl.POINTS, mvp, k); } }
        if (L.flow && field.hasV && rs.length) { const a = flow(rs, dt, now); upload(gpu.dyn, a); draw(gpu.pts, gpu.dyn, a.length / 8, gl.POINTS, mvp, k); }
        // Probe: the point aimed at on the slice, or 1.5 m ahead
        let t = 1.5; if (L.slice && room && Math.abs(f.d[1]) > 0.05) { const u = (floorY + sliceH - f.o[1]) / f.d[1]; if (u > 0.2 && u < 8) t = u; }
        const pw = [f.o[0] + f.d[0] * t, f.o[1] + f.d[1] * t, f.o[2] + f.d[2] * t], pp = arToPlan(T, floorY, z0(), pw), tv = field.T(...pp), v = field.vel(...pp);
        S.probe = isNaN(tv) ? null : { t: tv, v: Math.hypot(...v) };
      } else if (S) S.probe = null;
      drawMap(cam && { p: cam, a: Math.atan2(-Math.sin(T.rot) * f.d[0] + Math.cos(T.rot) * f.d[2], Math.cos(T.rot) * f.d[0] + Math.sin(T.rot) * f.d[2]) });
      S?.label(tags);
    } else aim = null;
    const told = note && now < note.until ? note.t : '', o = { qual: S?.quality, lost: S?.lost && now - S.lost > 400, told, state: 'off' };
    if (step === 'floor') { const ok = fl.length >= 12; Object.assign(o, { tip: ok ? 'Floor found' : 'Sweep the phone slowly over the floor', sub: ok ? 'Aim at bare floor and confirm' : 'Keep moving sideways a little', go: 'Confirm floor', state: ok ? 'ok' : 'off' }); }
    else if (step === 'align') { Object.assign(o, { tip: sel === null ? 'Tap on the map the corner you will aim at' : `Aim at the foot of the yellow corner`, sub: marks.length < 2 ? `${marks.length} of 2 corners, far apart. The map shows the plan` : 'Lines should follow the walls. A third corner makes it surer', go: sel === null ? '' : 'Mark corner', undo: marks.length > 0, alt: marks.length >= 2 ? 'Show' : '', state: sel !== null && aim ? 'ok' : 'off' }); }
    else Object.assign(o, { tip: field.demo ? 'Demo simulation: invented values' : field.name, sub: [L.slice && `Slice at ${fmt(sliceH)}`, L.flow && field.hasV && `air shown ${SPEED}× faster`, !room && !L.all && 'walk into a room of the plan'].filter(Boolean).join(', '), go: L.wall ? 'Move vertical slice here' : '', alt: '', undo: true, live: S?.probe ? `${S.probe.t.toFixed(1)} °C${field.hasV ? ` · ${Math.round(S.probe.v * 100)} cm/s` : ''}` : '', state: 'ok' });
    paintState(ui, o);
    ui.undo.textContent = step === 'show' ? 'Align' : 'Undo';
    X.map.hidden = step !== 'align'; X.vis.hidden = step !== 'show'; X.leg.hidden = step !== 'show'; X.lv.hidden = levels.length < 2;
  };

  const go = () => {
    if (step === 'floor') { if (fl.length < 12) return buzz(60); floorY = median(fl.slice(-20).map(q => q[1])); const at = S.rays[S.rays.length - 1]?.o || [0, 0, 0], y0 = floorY; fkey = {}; S.anchor(fkey, [at[0], y0, at[2]], (dx, dy) => { floorY = y0 + dy; }, true); step = 'align'; buzz(25); return say('Now lay the plan on the room: two corners are enough', 4500); }
    if (step === 'align') { if (sel === null) return buzz(60); if (!aim) { buzz([30, 40, 30]); return say('Aim at the floor, at the foot of the corner'); } const r = S.steady(); if (r && r.spread > 0.06) { buzz([30, 40, 30]); return say('Hold still a moment before pressing'); } return mark(); }
    if (step === 'show' && L.wall) { placeWall(); buzz(20); }
  };
  const alt = () => { if (step === 'align' && marks.length >= 2) { step = 'show'; room = null; buzz([30, 50, 30]); paintVis(); say(fit !== null && fit > 0.15 ? `Corners disagree by ${fmt(fit)}: re-align if the colours look shifted` : 'Turn around: the colours follow the room you are in', 4500); } };
  const back = () => { if (step === 'show') { step = 'align'; return buzz(15); } const m = marks.pop(); if (m) { S.drop(m.a); sel = m.i; solve(); buzz(15); } };
  const onRange = () => { sliceH = +X.rng.value; paintVis(); };
  X.lv.textContent = level().name; paintVis();
  const off = listen([[ui.go, 'pointerdown', press(go)], [ui.undo, 'click', press(back)], [ui.alt, 'click', press(alt)], [$('#ar-exit'), 'click', () => S.session.end()], [X.cv, 'pointerdown', mapTap], [X.lv, 'click', nextLevel], [X.vis, 'click', visTap], [X.rng, 'input', onRange]]);
  S = await open($('#ar'), frame, () => { off(); X.map.hidden = X.vis.hidden = X.leg.hidden = true; ui.undo.textContent = 'Undo'; opt.onEnd?.(); }, { scan: true });
  S.reset = () => { marks = []; T = null; fit = null; floorY = null; fl.length = 0; walls.clear(); sugg = []; step = 'floor'; room = null; say('Position lost. Find the floor again, then the corners', 6000); };
  window.__view = { select: i => { sel = i; }, get step() { return step; }, get T() { return T; }, get fit() { return fit; }, get room() { return room; }, get marks() { return marks; }, corners, L, get probe() { return S?.probe; }, field };
  return S.session;
}
