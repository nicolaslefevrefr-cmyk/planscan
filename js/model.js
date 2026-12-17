// Project data and geometry. Lengths in metres. Plan axes: x to the right, y downwards (top view).
// A room stores its corners as scanned ("scan"), as edited ("raw"), and the tape measures. Everything else is derived by layout().
let uid = 0;
export const newId = (p = 'r') => p + Date.now().toString(36) + (uid++).toString(36);
export const clone = o => JSON.parse(JSON.stringify(o));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const DEG = Math.PI / 180;

export const TYPES = { door: { name: 'Door', w: 0.8, h: 2.04, sill: 0 }, window: { name: 'Window', w: 1.2, h: 1.2, sill: 0.9 }, passage: { name: 'Passage', w: 1, h: 2.1, sill: 0 } };
// Elements to place in a room: pure geometry, no physical settings. on: surfaces allowed, the usual one first.
// w: width, d: depth, h: height, z: underside above the floor (gap under the ceiling when on the ceiling). Sizes may differ per surface. tall: its height is worth marking
export const ITEMS = {
  radiator: { name: 'Radiator', on: ['wall', 'floor'], w: 1, d: 0.1, h: 0.6, z: 0.12, floor: { z: 0 }, tall: true, c: '#c4401f' }, vent: { name: 'Air flow', on: ['ceil', 'wall', 'floor'], w: 0.35, d: 0.35, h: 0.15, z: 0, wall: { d: 0.15, h: 0.2, z: 0.2 }, c: '#0b7a75' },
  ac: { name: 'Air conditioner', on: ['wall', 'ceil'], w: 0.8, d: 0.2, h: 0.25, z: 2, ceil: { d: 0.8, z: 0 }, c: '#0b7a75' }, fan: { name: 'Fan', on: ['ceil', 'floor', 'wall'], w: 1.2, d: 1.2, h: 0.2, z: 0.2, floor: { w: 0.5, d: 0.2, h: 0.5, z: 0.8 }, wall: { w: 0.5, d: 0.2, h: 0.5, z: 1.6 }, c: '#0b7a75' },
  heater: { name: 'Heater', on: ['wall', 'floor'], w: 0.7, d: 0.1, h: 0.45, z: 0.15, floor: { z: 0 }, tall: true, c: '#c4401f' }, stove: { name: 'Stove', on: ['floor'], w: 0.5, d: 0.5, h: 1, z: 0, tall: true, c: '#c4401f' },
  appliance: { name: 'Appliance', on: ['floor', 'wall'], w: 0.6, d: 0.6, h: 0.9, z: 0, wall: { d: 0.35, h: 0.4, z: 1.5 }, tall: true, c: '#75634f' }, furniture: { name: 'Furniture', on: ['floor', 'wall'], w: 1.6, d: 0.8, h: 0.5, z: 0, wall: { d: 0.35, h: 0.7, z: 1.4 }, tall: true, c: '#75634f' },
  stairs: { name: 'Stairs', on: ['floor'], w: 0.9, d: 3, h: 2.5, z: 0, c: '#55636b' }, other: { name: 'Other', on: ['floor', 'wall', 'ceil'], w: 0.5, d: 0.5, h: 0.5, z: 0, wall: { d: 0.2, z: 1 }, tall: true, c: '#55636b' }
};
export const SURFACES = { wall: 'Wall', ceil: 'Ceiling', floor: 'Floor' };
export const usual = (type, on) => { const { w, d, h, z, [on]: o } = ITEMS[type]; return { w, d, h, z, ...o }; };
export const newProject = () => ({ app: 'planscan', version: 3, name: 'My house', ext: 0.25, part: 0.1, levels: [{ id: 'l0', name: 'Ground floor', z: 0 }], rooms: [], links: [], measures: [] });

export const area = P => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
export const centroid = P => { const n = P.length; return [P.reduce((s, p) => s + p[0], 0) / n, P.reduce((s, p) => s + p[1], 0) / n]; };
export function inside(P, x, y) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
// A point well inside the room, for its label
export function labelPoint(P) {
  const xs = P.map(p => p[0]), ys = P.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); const c = centroid(P); let best = c, bd = -1e9;
  for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) { const q = [x0 + (x1 - x0) * i / 16, y0 + (y1 - y0) * j / 16]; if (!inside(P, ...q)) continue; let d = 1e9; for (let k = 0; k < P.length; k++) d = Math.min(d, segDist(q, P[k], P[(k + 1) % P.length])); d -= 0.15 * dist(q, c); if (d > bd) { bd = d; best = q; } }
  return best;
}
export function segDist(q, a, b) { const u = sub(b, a), L2 = dot(u, u) || 1e-9, t = clamp(dot(sub(q, a), u) / L2, 0, 1); return dist(q, [a[0] + u[0] * t, a[1] + u[1] * t]); }
export const rotate = (P, a, c = [0, 0]) => { const C = Math.cos(a), S = Math.sin(a); return P.map(([x, y]) => [c[0] + (x - c[0]) * C - (y - c[1]) * S, c[1] + (x - c[0]) * S + (y - c[1]) * C]); };
// Edge i: ends, length, direction u, outward normal n (polygon area must be positive)
export function edge(P, i) { const a = P[i], b = P[(i + 1) % P.length], L = dist(a, b) || 1e-9, u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; return { a, b, L, u, n: [u[1], -u[0]] }; }
// Main wall direction modulo 90 degrees, in (-45, 45]: the one most wall length agrees with, so that a skewed wall does not bias it
const mod90 = a => a - Math.round(a / (Math.PI / 2)) * Math.PI / 2;
export function mainAngle(P) {
  const E = P.map((_, i) => { const e = edge(P, i); return { L: e.L, a: mod90(Math.atan2(e.u[1], e.u[0])) }; }); let best = 0, bs = -1;
  for (const c of E) { let t = 0, w = 0; for (const e of E) { const d = mod90(e.a - c.a), k = Math.max(0, 1 - Math.abs(d) / (4 * DEG)) * e.L; t += k * d; w += k; } if (w > bs) { bs = w; best = mod90(c.a + t / (w || 1)); } } return best;
}
// Deviation from a right angle that aiming errors alone can explain, for a wall of length L
export const squareTol = L => clamp(0.12 / L, 3.5 * DEG, 12 * DEG);

export function makeRoom(pts, o = {}) {
  let P = pts.map(p => [...p]), ops = (o.openings || []).map(q => ({ ...q })), its = (o.items || []).map(q => ({ ...q })), n = P.length;
  if (area(P) < 0) { P.reverse(); for (const q of [...ops, ...its]) if (q.i !== undefined) { q.i = (2 * n - 2 - q.i) % n; q.s = 1 - q.s; } }
  return { id: newId('r'), name: 'Room', level: 'l0', ses: 'manual', h: 2.5, hM: null, square: true, ang: [], measures: [], closure: null, ...o, openings: ops, items: its, scan: clone(P), raw: P };
}

// ---------------------------------------------------------------- adjustment
function solveLinear(A, b) { // Cholesky, A symmetric positive definite
  const n = b.length;
  for (let j = 0; j < n; j++) { let d = A[j][j]; for (let k = 0; k < j; k++) d -= A[j][k] ** 2; d = Math.sqrt(Math.max(d, 1e-12)); A[j][j] = d; for (let i = j + 1; i < n; i++) { let s = A[i][j]; for (let k = 0; k < j; k++) s -= A[i][k] * A[j][k]; A[i][j] = s / d; } }
  for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) b[i] -= A[i][k] * b[k]; b[i] /= A[i][i]; }
  for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) b[i] -= A[k][i] * b[k]; b[i] /= A[i][i]; }
  return b;
}
const ORTHO = 6e4, weight = m => 1 / (m.src === 'cam' ? Math.max(0.004, m.sd || 0.015) : 0.001) ** 2;
// First guess of one room: scaled, turned onto the axes of the plan when it is nearly parallel to them. ortho[i]: direction imposed on wall i, or null
function prepare(room, s, g) {
  const c0 = centroid(room.raw), c = [c0[0] * g, c0[1] * g]; let Q = room.raw.map(p => [c[0] + (p[0] - c0[0]) * s, c[1] + (p[1] - c0[1]) * s]), axis = 0, lock = true; const t = mainAngle(Q), any = room.square || (room.ang || []).includes('sq');
  if (any) { if (Math.abs(t) > 4 * DEG) { axis = t; lock = false; } Q = rotate(Q, axis - t, c); } else lock = false;
  const ortho = Q.map((_, i) => { const e = edge(Q, i), f = room.ang?.[i]; if (f === 'free' || e.L < 0.05 || (!room.square && f !== 'sq')) return null; const a = Math.atan2(e.u[1], e.u[0]) - axis, k = Math.round(a / (Math.PI / 2)); return f === 'sq' || Math.abs(a - k * Math.PI / 2) < squareTol(e.L) ? axis + k * Math.PI / 2 : null; });
  return { Q, ortho, lock };
}
// Least squares over a group of rooms: keep the scanned shapes, square the walls that should be, meet at the doors, honour the measures.
// links: { A, a, B, b, fa, fb, gap } doors at fraction fa of wall a of room A. cross: { A, a, B, b, m } corners of two rooms
function adjust(R, links = [], cross = []) {
  const X = [], at = new Map(); for (const g of R) { at.set(g, X.length); X.push(...g.Q.map(p => [...p])); } const X0 = clone(X), N = 2 * X.length, M = R.flatMap(g => g.r.measures.filter(m => m.a < g.Q.length && m.b < g.Q.length && m.a !== m.b).map(m => ({ i: at.get(g) + m.a, j: at.get(g) + m.b, m }))).concat(cross.map(c => ({ i: at.get(c.A) + c.a, j: at.get(c.B) + c.b, m: c.m })));
  const work = M.length || links.length || R.some(g => g.ortho.some(v => v !== null));
  for (let it = 0; work && it < 12; it++) {
    const A = Array.from({ length: N }, () => new Float64Array(N)), G = new Float64Array(N), row = (idx, c, r, w) => { for (let i = 0; i < idx.length; i++) { G[idx[i]] -= w * c[i] * r; for (let j = 0; j < idx.length; j++) A[idx[i]][idx[j]] += w * c[i] * c[j]; } };
    for (const g of R) {
      const o = at.get(g), n = g.Q.length, P = X.slice(o, o + n); let Q = g.Q, turn = 0; // rooms not tied to the axes may rotate as a whole
      if (!g.lock) { const c = centroid(P), q = centroid(Q); let S = 0, C = 0; P.forEach((p, i) => { const u = sub(Q[i], q), v = sub(p, c); S += u[0] * v[1] - u[1] * v[0]; C += dot(u, v); }); turn = Math.atan2(S, C); Q = rotate(Q, turn, q); }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, a = 2 * (o + i), b = 2 * (o + j), L = dist(Q[i], Q[j]); for (const k of [0, 1]) { row([a + k], [1], P[i][k] - X0[o + i][k], 1); row([b + k, a + k], [1, -1], P[j][k] - P[i][k] - Q[j][k] + Q[i][k], 1 / (0.02 + 0.01 * L) ** 2); }
        if (g.ortho[i] !== null) { const t = g.ortho[i] + turn, c = [-Math.sin(t), Math.cos(t)]; row([b, b + 1, a, a + 1], [c[0], c[1], -c[0], -c[1]], (P[j][0] - P[i][0]) * c[0] + (P[j][1] - P[i][1]) * c[1], ORTHO); }
      }
    }
    for (const { i, j, m } of M) { const d = sub(X[j], X[i]), L = Math.hypot(...d) || 1e-6, c = [d[0] / L, d[1] / L]; row([2 * j, 2 * j + 1, 2 * i, 2 * i + 1], [c[0], c[1], -c[0], -c[1]], L - m.L, weight(m)); }
    for (const l of links) { const n = l.A.Q.length, m = l.B.Q.length, ia = at.get(l.A) + l.a, ja = at.get(l.A) + (l.a + 1) % n, ib = at.get(l.B) + l.b, jb = at.get(l.B) + (l.b + 1) % m, u = sub(X[ja], X[ia]), L = Math.hypot(...u) || 1e-6, nn = [u[1] / L, -u[0] / L];
      for (const k of [0, 1]) row([2 * ib + k, 2 * jb + k, 2 * ia + k, 2 * ja + k], [1 - l.fb, l.fb, l.fa - 1, -l.fa], X[ib][k] * (1 - l.fb) + X[jb][k] * l.fb - X[ia][k] * (1 - l.fa) - X[ja][k] * l.fa - nn[k] * l.gap, 2500); }
    const dx = solveLinear(A, G); let mx = 0; for (let i = 0; i < X.length; i++) for (const k of [0, 1]) { X[i][k] += dx[2 * i + k]; mx = Math.max(mx, Math.abs(dx[2 * i + k])); } if (mx < 1e-6) break;
  }
  const ok = X.every(p => p.every(Number.isFinite)) && R.every(g => area(X.slice(at.get(g), at.get(g) + g.Q.length)) > 0), Y = ok ? X : X0;
  for (const g of R) { g.pts = Y.slice(at.get(g), at.get(g) + g.Q.length); g.err = []; g.failed = !ok; } for (const { i, j, m } of M) { const e = { m, e: dist(Y[i], Y[j]) - m.L }; for (const g of R) if (i >= at.get(g) && i < at.get(g) + g.Q.length) g.err.push(e); } return ok;
}
// Scale of each scan session from its measures. Without any, the overall value; without evidence, 1 give or take 3 %
export function scales(P) {
  const acc = {}, all = [0, 0, 0], at = Object.fromEntries(P.rooms.map(r => [r.id, r])), add = (A, a, B, b, m) => { if (!A || !B || A.ses !== B.ses || A.ses === 'manual' || !A.raw[a] || !B.raw[b]) return; const d = dist(A.raw[a], B.raw[b]), w = 1 / (0.03 ** 2 + (m.src === 'cam' ? m.sd || 0.015 : 0) ** 2 + (A === B ? 0 : 0.05 ** 2)); for (const q of [acc[A.ses] ||= [0, 0, 0], all]) { q[0] += w * d * m.L; q[1] += w * d * d; q[2]++; } };
  for (const r of P.rooms) for (const m of r.measures) add(r, m.a, r, m.b, m); for (const m of P.measures || []) add(at[m.a[0]], m.a[1], at[m.b[0]], m.b[1], m);
  const W = 1 / 0.03 ** 2, f = (q, s0) => q ? clamp((q[0] + W * s0) / (q[1] + W), 0.8, 1.25) : s0, g = f(all[2] ? all : null, 1), fresh = 1 + (g - 1) / 2, out = { manual: 1 }; // part of the error belongs to the phone, part to each session: one that was not measured takes half of the correction
  for (const r of P.rooms) if (r.ses !== 'manual') out[r.ses] = acc[r.ses] ? f(acc[r.ses], g) : fresh; return { by: out, all: g, fresh, n: all[2] };
}

// ---------------------------------------------------------------- whole plan
export function layout(P) {
  const S = scales(P), R = {}, O = {}, loops = [];
  for (const r of P.rooms) { const s = S.by[r.ses], g = R[r.id] = { r, s, h: r.hM || r.h * s, ...prepare(r, s, S.all) }; adjust([g]); g.Q0 = g.Q; }
  const place = (g, q) => { const e = edge(g.pts, q.i), w = Math.min(q.m?.w ? q.w : q.w * g.s, e.L), c = clamp(q.s * e.L, w / 2, e.L - w / 2); return { e, w, c, p: [e.a[0] + e.u[0] * c, e.a[1] + e.u[1] * c] }; };
  const op = (rid, oid) => R[rid]?.r.openings.find(o => o.id === oid), done = new Set(), used = new Set(), good = l => { const a = op(...l.a), b = op(...l.b); return a && b && R[l.a[0]].r.level === R[l.b[0]].r.level; }, links = P.links.filter(good), cross = (P.measures || []).filter(m => R[m.a[0]]?.Q[m.a[1]] && R[m.b[0]]?.Q[m.b[1]] && R[m.a[0]].r.level === R[m.b[0]].r.level);
  for (const r0 of P.rooms) {
    if (done.has(r0.id)) continue; done.add(r0.id); const queue = [r0.id], group = [R[r0.id]], shift = {};
    // First placement: from room to room through the doors
    while (queue.length) { const id = queue.shift();
      for (const l of links) { const [A, B] = l.a[0] === id ? [l.a, l.b] : l.b[0] === id ? [l.b, l.a] : []; if (!A || done.has(B[0])) continue; const ga = R[A[0]], gb = R[B[0]], pa = place(ga, op(...A)), pb = place(gb, op(...B)), na = pa.e.n, nb = pb.e.n; let rot = Math.atan2(-na[1], -na[0]) - Math.atan2(nb[1], nb[0]); if (ga.lock && gb.lock) rot = Math.round(rot / (Math.PI / 2)) * Math.PI / 2;
        const t = [pa.p[0] + na[0] * l.gap - pb.p[0], pa.p[1] + na[1] * l.gap - pb.p[1]], go = q => rotate(q, rot, pb.p).map(p => [p[0] + t[0], p[1] + t[1]]); gb.pts = go(gb.pts); gb.ortho = gb.ortho.map(v => v === null ? null : v + rot); gb.Q = gb.pts; done.add(B[0]); used.add(l); queue.push(B[0]); group.push(gb); }
      for (const m of cross) { const o = m.a[0] === id ? m.b[0] : m.b[0] === id ? m.a[0] : null; if (o && !done.has(o)) { done.add(o); queue.push(o); group.push(R[o]); } } }
    // Then everything at once: a loop of rooms that does not close, or a measure across rooms, is spread over all of them
    const inG = new Set(group.map(g => g.r.id)), L = links.filter(l => inG.has(l.a[0]) && inG.has(l.b[0])), C = cross.filter(m => inG.has(m.a[0]) && inG.has(m.b[0])), extra = L.filter(l => !used.has(l));
    if (extra.length || C.length) { for (const l of extra) { const a = place(R[l.a[0]], op(...l.a)), b = place(R[l.b[0]], op(...l.b)); loops.push({ l, e: dist(b.p, [a.p[0] + a.e.n[0] * l.gap, a.p[1] + a.e.n[1] * l.gap]), n: group.length }); }
      for (const g of group) if (g.Q !== g.pts) { const same = g.Q; g.Q = g.pts; if (same === g.Q0 && !g.lock) g.ortho = g.ortho.map((v, i) => v === null ? null : Math.atan2(edge(g.pts, i).u[1], edge(g.pts, i).u[0])); }
      adjust(group, L.map(l => { const A = R[l.a[0]], B = R[l.b[0]], a = op(...l.a), b = op(...l.b), pa = place(A, a), pb = place(B, b); return { A, B, a: a.i, b: b.i, fa: pa.c / pa.e.L, fb: pb.c / pb.e.L, gap: l.gap }; }), C.map(m => ({ A: R[m.a[0]], a: m.a[1], B: R[m.b[0]], b: m.b[1], m }))); }
  }
  const rooms = Object.values(R); for (const g of rooms) { g.area = area(g.pts); g.label = labelPoint(g.pts); g.edges = g.pts.map((_, i) => edge(g.pts, i)); g.sq = g.ortho.map(v => v !== null); g.angles = g.pts.map((_, i) => { const a = g.edges[(i + g.pts.length - 1) % g.pts.length].u, b = g.edges[i].u, t = Math.atan2(a[0] * b[1] - a[1] * b[0], dot(a, b)); return 180 - t / DEG; }); g.map = affine(g.r.raw, g.pts); }
  // Openings: size, position, and depth of the wall behind them
  for (const g of rooms) for (const q of g.r.openings) {
    const k = place(g, q), o = { q, g, i: q.i, u: k.e.u, n: k.e.n, p: k.p, c: k.c, w: k.w, h: q.m?.h ? q.h : q.h * g.s, sill: q.m?.sill ? q.sill : q.sill * g.s, t: P.ext, twin: null }; o.h = Math.min(o.h, g.h - o.sill);
    for (const f of rooms) if (f !== g && f.r.level === g.r.level) for (const e of f.edges) { const den = dot(o.n, e.n); if (den > -0.9) continue; const d = dot(sub(e.a, o.p), e.n) / den, x = [o.p[0] + o.n[0] * d, o.p[1] + o.n[1] * d], a = dot(sub(x, e.a), e.u); if (d > -0.05 && d < 0.6 && a > -0.01 && a < e.L + 0.01 && (o.next === undefined || d < o.t)) { o.t = Math.max(d, 0.03); o.next = f.r.id; } }
    O[q.id] = o;
  }
  const L = Object.values(O); for (const o of L) for (const v of L) if (v.g !== o.g && v.g.r.level === o.g.r.level && dot(v.n, o.n) < -0.9 && dist(v.p, o.p) < 0.65 && !o.twin) o.twin = v;
  const order = new Map(L.map((o, i) => [o, i])); for (const o of L) o.hidden = !!o.twin && order.get(o.twin) < order.get(o);
  // Elements: centre c, front direction f, size
  const I = {}; for (const g of rooms) for (const q of g.r.items || []) { const T = ITEMS[q.type]; if (!T) continue; let o;
    if (q.on === 'wall') { const e = g.edges[q.i]; if (!e) continue; const w = Math.min(q.w, e.L), c = clamp(q.s * e.L, w / 2, e.L - w / 2), b = q.d / 2; o = { c: [e.a[0] + e.u[0] * c - e.n[0] * b, e.a[1] + e.u[1] * c - e.n[1] * b], f: [-e.n[0], -e.n[1]], w, along: c }; }
    else { const M = g.map.M, f = [M[0] * Math.cos(q.f) + M[1] * Math.sin(q.f), M[2] * Math.cos(q.f) + M[3] * Math.sin(q.f)], l = Math.hypot(...f) || 1; let v = [f[0] / l, f[1] / l]; for (const e of g.edges) for (const n of [e.u, e.n]) { const k = dot(v, n); if (Math.abs(k) > 0.9976) { v = [n[0] * Math.sign(k), n[1] * Math.sign(k)]; break; } } // parallel to a wall within 4 degrees
      o = { c: g.map.to(q.c), f: v, w: q.w }; }
    I[q.id] = { ...o, q, g, T, d: q.d, h: q.h, z: q.on === 'ceil' ? Math.max(0, g.h - q.h - q.z) : q.z }; }
  return { P, R, O, I, rooms, S, loops };
}
// Best affine map between the stored corners and the drawn ones, for what stands inside the room
function affine(A, B) {
  const a = centroid(A), b = centroid(B); let s = [0, 0, 0], c = [0, 0, 0, 0]; A.forEach((p, i) => { const u = sub(p, a), v = sub(B[i], b); s[0] += u[0] * u[0]; s[1] += u[0] * u[1]; s[2] += u[1] * u[1]; c[0] += v[0] * u[0]; c[1] += v[0] * u[1]; c[2] += v[1] * u[0]; c[3] += v[1] * u[1]; });
  const D = s[0] * s[2] - s[1] * s[1] || 1e-9, M = [(c[0] * s[2] - c[1] * s[1]) / D, (c[1] * s[0] - c[0] * s[1]) / D, (c[2] * s[2] - c[3] * s[1]) / D, (c[3] * s[0] - c[2] * s[1]) / D], E = M[0] * M[3] - M[1] * M[2] || 1;
  return { M, to: p => { const u = sub(p, a); return [b[0] + M[0] * u[0] + M[1] * u[1], b[1] + M[2] * u[0] + M[3] * u[1]]; }, from: p => { const u = sub(p, b); return [a[0] + (M[3] * u[0] - M[1] * u[1]) / E, a[1] + (M[0] * u[1] - M[2] * u[0]) / E]; }, ang: f => Math.atan2(M[0] * f[1] - M[2] * f[0], M[3] * f[0] - M[1] * f[1]) };
}
// Give a room new corners (same number); its free-standing items follow
export function setRaw(room, raw) { if (raw.length === room.raw.length) { const T = affine(room.raw, raw); for (const q of room.items || []) if (q.c) { const f = [Math.cos(q.f), Math.sin(q.f)], M = T.M; q.c = T.to(q.c); q.f = Math.atan2(M[2] * f[0] + M[3] * f[1], M[0] * f[0] + M[1] * f[1]); } } room.raw = raw; }
// Corners as drawn, back in stored units
export const toRaw = (G, g, pts) => { const c = centroid(pts), k = G.S.all; return pts.map(p => [c[0] / k + (p[0] - c[0]) / g.s, c[1] / k + (p[1] - c[1]) / g.s]); };
export function bbox(G, level) { const p = G.rooms.filter(g => !level || g.r.level === level).flatMap(g => g.pts); if (!p.length) return null; const x = p.map(q => q[0]), y = p.map(q => q[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; }
export function linked(P, id) { const s = new Set([id]); for (let k = 0; k !== s.size;) { k = s.size; for (const l of P.links) if (s.has(l.a[0]) || s.has(l.b[0])) { s.add(l.a[0]); s.add(l.b[0]); } } return s; }
export function moveRooms(P, G, ids, dx, dy) { for (const r of P.rooms) if (ids.has(r.id)) setRaw(r, r.raw.map(p => [p[0] + dx / G.S.all, p[1] + dy / G.S.all])); }
// Doors of a room that face a door already scanned in the same session get joined
export function autoJoin(P, room) {
  const G = layout(P), got = []; for (const q of room.openings) { if (q.type === 'window') continue; const o = G.O[q.id], v = o.twin; if (!v || v.q.type === 'window' || (v.g.r.ses !== room.ses && !room.placed) || P.links.some(l => l.a[1] === v.q.id || l.b[1] === v.q.id)) continue; const d = Math.abs(dot(sub(v.p, o.p), o.n)); P.links.push({ id: newId('j'), a: [v.g.r.id, v.q.id], b: [room.id, q.id], gap: clamp(d, 0.06, 0.5) }); got.push(v.g.r.name); }
  return got;
}
export const makeItem = (type, on, o = {}) => ({ id: newId('e'), type, on, ...usual(type, on), ...o });
// Nearest wall of a room to a point: index, position along it from 0 to 1
export function nearestWall(g, p) { let b = null; g.edges.forEach((e, i) => { const d = segDist(p, e.a, e.b); if (!b || d < b.d) b = { i, d, s: clamp(dot(sub(p, e.a), e.u) / e.L, 0, 1) }; }); return b; }
// Move an element to another surface, with the usual size there
export function setSurface(G, q, on) { const o = G.I[q.id], g = o.g; Object.assign(q, usual(q.type, on), { on }); if (on === 'wall') { const { i, s } = nearestWall(g, o.c); delete q.c; delete q.f; Object.assign(q, { i, s }); } else if (!q.c) { q.c = g.map.from([o.c[0] + o.f[0] * 0.5, o.c[1] + o.f[1] * 0.5]); q.f = g.map.ang(o.f); delete q.i; delete q.s; } }
export function removeRoom(P, id) { P.rooms = P.rooms.filter(r => r.id !== id); P.links = P.links.filter(l => l.a[0] !== id && l.b[0] !== id); P.measures = P.measures.filter(m => m.a[0] !== id && m.b[0] !== id); }
export function removeOpening(P, room, id) { room.openings = room.openings.filter(o => o.id !== id); P.links = P.links.filter(l => l.a[1] !== id && l.b[1] !== id); }
export function removeCorner(P, room, i) { // the two walls meeting there become one
  const n = room.raw.length; if (n < 4) return false; const p = (i + n - 1) % n, drop = room.openings.filter(o => o.i === i || o.i === p); drop.forEach(o => removeOpening(P, room, o.id));
  room.raw.splice(i, 1); room.measures = room.measures.filter(m => m.a !== i && m.b !== i).map(m => ({ ...m, a: m.a - (m.a > i), b: m.b - (m.b > i) })); room.items = room.items.filter(o => o.i !== i && o.i !== p); [...room.openings, ...room.items].forEach(o => { if (o.i > i) o.i--; }); if (i === 0) { for (const o of [...room.openings, ...room.items]) if (o.i === n - 1) o.i = n - 2; } room.ang = Array.from({ length: n }, (_, k) => room.ang?.[k] || ''); room.ang[p] = ''; room.ang.splice(i, 1);
  P.measures = P.measures.filter(m => !(m.a[0] === room.id && m.a[1] === i) && !(m.b[0] === room.id && m.b[1] === i)); for (const m of P.measures) for (const k of ['a', 'b']) if (m[k][0] === room.id && m[k][1] > i) m[k][1]--; return true;
}
export function splitEdge(P, room, i) {
  const n = room.raw.length, a = room.raw[i], b = room.raw[(i + 1) % n]; room.raw.splice(i + 1, 0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  room.measures = room.measures.map(m => ({ ...m, a: m.a + (m.a > i), b: m.b + (m.b > i) })); room.ang = Array.from({ length: n }, (_, k) => room.ang?.[k] || ''); room.ang.splice(i + 1, 0, room.ang[i]); for (const m of P.measures) for (const k of ['a', 'b']) if (m[k][0] === room.id && m[k][1] > i) m[k][1]++;
  [...room.openings, ...room.items].forEach(o => { if (o.i > i) o.i++; else if (o.i === i) { if (o.s > 0.5) { o.i++; o.s = o.s * 2 - 1; } else o.s *= 2; } });
}
export function load(o) { // tolerant reader
  if (o?.planscan) o = o.planscan; // plan file: the editable project travels with it
  if (o && (o.app === 'thermaison' || (o.domain && o.objects))) throw new Error('This file was saved by another tool and no longer holds the scan. Open the file saved by PlanScan.');
  if (!o || o.app !== 'planscan' || !Array.isArray(o.rooms)) throw new Error('This file is not a PlanScan project.');
  const P = { ...newProject(), ...o, version: 3 }; delete P.quality; const OLD = { wvent: ['vent', 'wall'], cvent: ['vent', 'ceil'], cfan: ['fan', 'ceil'], fridge: ['appliance', 'floor'] };
  const item = ({ p, ...q }) => { const t = OLD[q.type]; return { ...q, type: t ? t[0] : q.type, on: q.on || (t ? t[1] : q.c ? 'floor' : 'wall') }; }; if (!P.levels?.length) P.levels = newProject().levels; const ok = p => Array.isArray(p) && p.length >= 3 && p.every(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite));
  P.rooms = P.rooms.filter(r => r && ok(r.raw)).map(r => ({ ...makeRoom(r.raw), ...r, scan: ok(r.scan) ? r.scan : clone(r.raw), measures: (r.measures || []).filter(m => m.L > 0), openings: (r.openings || []).filter(q => TYPES[q.type] && q.i < r.raw.length).map(({ glaz, seal, open, ...q }) => q), floorT: undefined, items: (r.items || []).filter(Boolean).map(item).filter(q => ITEMS[q.type] && (q.on === 'wall' ? q.i < r.raw.length : Array.isArray(q.c))), ang: r.ang || [], level: P.levels.some(l => l.id === r.level) ? r.level : P.levels[0].id }));
  P.links = (P.links || []).filter(l => l && l.a && l.b && l.gap >= 0); P.measures = (P.measures || []).filter(m => m && m.a && m.b && m.L > 0); return P;
}
// Example: a small flat as the scan would give it, with scale error and hand shake
export function example() {
  const P = newProject(); P.name = 'Example flat'; let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647 - 0.5, K = 0.985, j = p => [p[0] * K + rnd() * 0.05, p[1] * K + rnd() * 0.05];
  const add = (name, pts, ops) => { const r = makeRoom(pts.map(j), { name, ses: 's-example', h: 2.5 * K, closure: 0.02 + Math.abs(rnd()) * 0.03, openings: ops.map(([type, i, s, w]) => ({ id: newId('o'), type, i, s, w: w * K, h: TYPES[type].h * K, sill: TYPES[type].sill * K })) }); P.rooms.push(r); autoJoin(P, r); return r; };
  const a = add('Living room', [[0, 0], [5.2, 0], [5.2, 4.1], [0, 4.1]], [['window', 0, 0.3, 1.4], ['window', 3, 0.5, 1.8], ['door', 1, 0.82, 0.8], ['passage', 1, 0.3, 1.2]]);
  add('Kitchen', [[5.3, 0], [8.6, 0], [8.6, 2.6], [5.3, 2.6]], [['window', 0, 0.5, 1.2], ['passage', 3, 0.527, 1.2]]);
  add('Hall', [[5.3, 2.7], [8.6, 2.7], [8.6, 4.1], [5.3, 4.1]], [['door', 3, 0.527, 0.8], ['door', 2, 0.5, 0.8], ['door', 1, 0.5, 0.9]]);
  add('Bedroom', [[3.9, 4.2], [8.6, 4.2], [8.6, 7.6], [4.9, 7.6], [4.9, 6.8], [3.9, 6.8]], [['door', 0, 0.649, 0.8], ['window', 1, 0.5, 1.4]]);
  a.measures.push({ id: newId('m'), a: 0, b: 1, L: 5.2 }); const it = (r, type, on, o) => r.items.push(makeItem(type, on, o));
  it(a, 'radiator', 'wall', { i: 3, s: 0.5 }); it(a, 'vent', 'ceil', { c: [2.5 * K, 1 * K], f: Math.PI / 2 }); it(a, 'furniture', 'floor', { c: [2.4 * K, 3.4 * K], f: -Math.PI / 2, w: 2, d: 0.9 }); it(P.rooms[1], 'appliance', 'floor', { c: [8.2 * K, 2.2 * K], f: Math.PI, h: 1.8 }); it(P.rooms[3], 'radiator', 'wall', { i: 1, s: 0.5 }); return P;
}
