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
export const newProject = () => ({ app: 'planscan', version: 1, name: 'My house', ext: 0.25, part: 0.1, levels: [{ id: 'l0', name: 'Ground floor', z: 0 }], rooms: [], links: [] });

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
// Main wall direction modulo 90 degrees, in (-45, 45]
export function mainAngle(P) { let c = 0, s = 0; for (let i = 0; i < P.length; i++) { const e = edge(P, i), a = 4 * Math.atan2(e.u[1], e.u[0]); c += e.L * Math.cos(a); s += e.L * Math.sin(a); } return Math.atan2(s, c) / 4; }

export function makeRoom(pts, o = {}) {
  let P = pts.map(p => [...p]), ops = (o.openings || []).map(q => ({ ...q })), n = P.length;
  if (area(P) < 0) { P.reverse(); ops.forEach(q => { q.i = (2 * n - 2 - q.i) % n; q.s = 1 - q.s; }); }
  return { id: newId('r'), name: 'Room', level: 'l0', ses: 'manual', h: 2.5, hM: null, square: true, measures: [], closure: null, ...o, openings: ops, scan: clone(P), raw: P };
}

// ---------------------------------------------------------------- adjustment
function solveLinear(A, b) { // Cholesky, A symmetric positive definite
  const n = b.length;
  for (let j = 0; j < n; j++) { let d = A[j][j]; for (let k = 0; k < j; k++) d -= A[j][k] ** 2; d = Math.sqrt(Math.max(d, 1e-12)); A[j][j] = d; for (let i = j + 1; i < n; i++) { let s = A[i][j]; for (let k = 0; k < j; k++) s -= A[i][k] * A[j][k]; A[i][j] = s / d; } }
  for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) b[i] -= A[i][k] * b[k]; b[i] /= A[i][i]; }
  for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) b[i] -= A[k][i] * b[k]; b[i] /= A[i][i]; }
  return b;
}
// Least squares: keep the scanned shape, square the walls close to a right angle, and honour the tape measures.
export function solveRoom(room, scale) {
  const n = room.raw.length; let Q = room.raw.map(p => [p[0] * scale, p[1] * scale]), axis = 0;
  if (room.square) { const t = mainAngle(Q); axis = Math.abs(t) < 7 * DEG ? 0 : t; Q = rotate(Q, axis - t, centroid(Q)); }
  const E = Q.map((_, i) => edge(Q, i)), ortho = E.map(e => { if (!room.square || e.L < 0.05) return null; const a = Math.atan2(e.u[1], e.u[0]) - axis, k = Math.round(a / (Math.PI / 2)), dev = Math.abs(a - k * Math.PI / 2); return dev < 12 * DEG ? axis + k * Math.PI / 2 : null; });
  let X = Q.map(p => [...p]); const M = room.measures.filter(m => m.a < n && m.b < n && m.a !== m.b);
  if (!M.length && !ortho.some(v => v !== null)) return { pts: X, err: [] };
  for (let it = 0; it < 12; it++) {
    const N = 2 * n, A = Array.from({ length: N }, () => new Float64Array(N)), g = new Float64Array(N);
    const row = (idx, c, r, w) => { for (let i = 0; i < idx.length; i++) { g[idx[i]] -= w * c[i] * r; for (let j = 0; j < idx.length; j++) A[idx[i]][idx[j]] += w * c[i] * c[j]; } };
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n; for (const k of [0, 1]) { row([2 * i + k], [1], X[i][k] - Q[i][k], 1); row([2 * j + k, 2 * i + k], [1, -1], X[j][k] - X[i][k] - Q[j][k] + Q[i][k], 1 / (0.02 + 0.01 * E[i].L) ** 2); }
      if (ortho[i] !== null) { const c = [-Math.sin(ortho[i]), Math.cos(ortho[i])]; row([2 * j, 2 * j + 1, 2 * i, 2 * i + 1], [c[0], c[1], -c[0], -c[1]], (X[j][0] - X[i][0]) * c[0] + (X[j][1] - X[i][1]) * c[1], 1e5); }
    }
    for (const m of M) { const d = sub(X[m.b], X[m.a]), L = Math.hypot(...d) || 1e-6, c = [d[0] / L, d[1] / L]; row([2 * m.b, 2 * m.b + 1, 2 * m.a, 2 * m.a + 1], [c[0], c[1], -c[0], -c[1]], L - m.L, 4e6); }
    const dx = solveLinear(A, g); let mx = 0; for (let i = 0; i < n; i++) for (const k of [0, 1]) { X[i][k] += dx[2 * i + k]; mx = Math.max(mx, Math.abs(dx[2 * i + k])); } if (mx < 1e-6) break;
  }
  if (!X.every(p => p.every(Number.isFinite)) || area(X) <= 0) return { pts: Q, err: M.map(m => ({ m, e: dist(Q[m.a], Q[m.b]) - m.L })), failed: true };
  return { pts: X, err: M.map(m => ({ m, e: dist(X[m.a], X[m.b]) - m.L })) };
}
// Scale of each scan session from its tape measures; sessions without any use the overall value
export function scales(P) {
  const acc = {}, all = [0, 0, 0]; for (const r of P.rooms) if (r.ses !== 'manual') for (const m of r.measures) { if (!r.raw[m.a] || !r.raw[m.b]) continue; const d = dist(r.raw[m.a], r.raw[m.b]), s = acc[r.ses] ||= [0, 0, 0]; for (const q of [s, all]) { q[0] += d * m.L; q[1] += d * d; q[2]++; } }
  const f = q => q && q[1] ? clamp(q[0] / q[1], 0.8, 1.25) : null, g = f(all) || 1, out = { manual: 1 };
  for (const r of P.rooms) if (r.ses !== 'manual') out[r.ses] = f(acc[r.ses]) || g;
  return { by: out, all: g, n: all[2] };
}

// ---------------------------------------------------------------- whole plan
export function layout(P) {
  const S = scales(P), R = {}, O = {};
  for (const r of P.rooms) { const s = S.by[r.ses], q = solveRoom(r, s); R[r.id] = { r, s, pts: q.pts, err: q.err, failed: q.failed, h: r.hM || r.h * s }; }
  const place = (g, q) => { const e = edge(g.pts, q.i), w = Math.min(q.m?.w ? q.w : q.w * g.s, e.L), c = clamp(q.s * e.L, w / 2, e.L - w / 2); return { e, w, c, p: [e.a[0] + e.u[0] * c, e.a[1] + e.u[1] * c] }; };
  // Doors joined together: the second room is moved so that both doors face each other across the wall
  const op = (rid, oid) => R[rid]?.r.openings.find(o => o.id === oid), done = new Set(), used = new Set();
  for (const r0 of P.rooms) { if (done.has(r0.id)) continue; done.add(r0.id); const queue = [r0.id];
    while (queue.length) { const id = queue.shift(); for (const l of P.links) { const [A, B] = l.a[0] === id ? [l.a, l.b] : l.b[0] === id ? [l.b, l.a] : []; if (!A || done.has(B[0]) || !R[B[0]]) continue; const oa = op(...A), ob = op(...B); if (!oa || !ob || R[A[0]].r.level !== R[B[0]].r.level) continue;
      const pa = place(R[A[0]], oa), pb = place(R[B[0]], ob), na = pa.e.n, nb = pb.e.n, rot = Math.atan2(-na[1], -na[0]) - Math.atan2(nb[1], nb[0]), q = rotate(R[B[0]].pts, rot, pb.p), t = [pa.p[0] + na[0] * l.gap - pb.p[0], pa.p[1] + na[1] * l.gap - pb.p[1]];
      R[B[0]].pts = q.map(p => [p[0] + t[0], p[1] + t[1]]); done.add(B[0]); used.add(l); queue.push(B[0]); } } }
  const rooms = Object.values(R); for (const g of rooms) { g.area = area(g.pts); g.label = labelPoint(g.pts); g.edges = g.pts.map((_, i) => edge(g.pts, i)); }
  // Openings: size, position, and depth of the wall behind them
  for (const g of rooms) for (const q of g.r.openings) {
    const k = place(g, q), o = { q, g, i: q.i, u: k.e.u, n: k.e.n, p: k.p, c: k.c, w: k.w, h: q.m?.h ? q.h : q.h * g.s, sill: q.m?.sill ? q.sill : q.sill * g.s, t: P.ext, twin: null }; o.h = Math.min(o.h, g.h - o.sill);
    for (const f of rooms) if (f !== g && f.r.level === g.r.level) for (const e of f.edges) { const den = dot(o.n, e.n); if (den > -0.9) continue; const d = dot(sub(e.a, o.p), e.n) / den, x = [o.p[0] + o.n[0] * d, o.p[1] + o.n[1] * d], a = dot(sub(x, e.a), e.u); if (d > -0.05 && d < 0.6 && a > -0.01 && a < e.L + 0.01 && (o.next === undefined || d < o.t)) { o.t = Math.max(d, 0.03); o.next = f.r.id; } }
    O[q.id] = o;
  }
  const L = Object.values(O); for (const o of L) for (const v of L) if (v.g !== o.g && v.g.r.level === o.g.r.level && dot(v.n, o.n) < -0.9 && dist(v.p, o.p) < 0.65 && !o.twin) o.twin = v;
  const order = new Map(L.map((o, i) => [o, i])); for (const o of L) o.hidden = !!o.twin && order.get(o.twin) < order.get(o);
  return { P, R, O, rooms, S, used };
}
export function bbox(G, level) { const p = G.rooms.filter(g => !level || g.r.level === level).flatMap(g => g.pts); if (!p.length) return null; const x = p.map(q => q[0]), y = p.map(q => q[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; }
export function linked(P, id) { const s = new Set([id]); for (let k = 0; k !== s.size;) { k = s.size; for (const l of P.links) if (s.has(l.a[0]) || s.has(l.b[0])) { s.add(l.a[0]); s.add(l.b[0]); } } return s; }
export function moveRooms(P, G, ids, dx, dy) { for (const r of P.rooms) if (ids.has(r.id)) { const s = G.R[r.id].s; r.raw = r.raw.map(p => [p[0] + dx / s, p[1] + dy / s]); } }
// Doors of a room that face a door already scanned in the same session get joined
export function autoJoin(P, room) {
  const G = layout(P), got = []; for (const q of room.openings) { if (q.type === 'window') continue; const o = G.O[q.id], v = o.twin; if (!v || v.q.type === 'window' || v.g.r.ses !== room.ses || P.links.some(l => l.a[1] === v.q.id || l.b[1] === v.q.id)) continue; const d = Math.abs(dot(sub(v.p, o.p), o.n)); P.links.push({ id: newId('j'), a: [v.g.r.id, v.q.id], b: [room.id, q.id], gap: clamp(d, 0.06, 0.5) }); got.push(v.g.r.name); }
  return got;
}
export function removeRoom(P, id) { P.rooms = P.rooms.filter(r => r.id !== id); P.links = P.links.filter(l => l.a[0] !== id && l.b[0] !== id); }
export function removeOpening(P, room, id) { room.openings = room.openings.filter(o => o.id !== id); P.links = P.links.filter(l => l.a[1] !== id && l.b[1] !== id); }
export function removeCorner(P, room, i) { // the two walls meeting there become one
  const n = room.raw.length; if (n < 4) return false; const p = (i + n - 1) % n, drop = room.openings.filter(o => o.i === i || o.i === p); drop.forEach(o => removeOpening(P, room, o.id));
  room.raw.splice(i, 1); room.measures = room.measures.filter(m => m.a !== i && m.b !== i).map(m => ({ ...m, a: m.a - (m.a > i), b: m.b - (m.b > i) })); room.openings.forEach(o => { if (o.i > i) o.i--; }); return true;
}
export function splitEdge(P, room, i) {
  const n = room.raw.length, a = room.raw[i], b = room.raw[(i + 1) % n]; room.raw.splice(i + 1, 0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  room.measures = room.measures.map(m => ({ ...m, a: m.a + (m.a > i), b: m.b + (m.b > i) })); room.openings.forEach(o => { if (o.i > i) o.i++; else if (o.i === i) { if (o.s > 0.5) { o.i++; o.s = o.s * 2 - 1; } else o.s *= 2; } });
}
export function load(o) { // tolerant reader
  if (!o || o.app !== 'planscan' || !Array.isArray(o.rooms)) throw new Error('This file is not a PlanScan project.');
  const P = { ...newProject(), ...o }; if (!P.levels?.length) P.levels = newProject().levels; const ok = p => Array.isArray(p) && p.length >= 3 && p.every(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite));
  P.rooms = P.rooms.filter(r => r && ok(r.raw)).map(r => ({ ...makeRoom(r.raw), ...r, scan: ok(r.scan) ? r.scan : clone(r.raw), measures: (r.measures || []).filter(m => m.L > 0), openings: (r.openings || []).filter(q => TYPES[q.type] && q.i < r.raw.length), level: P.levels.some(l => l.id === r.level) ? r.level : P.levels[0].id }));
  P.links = (P.links || []).filter(l => l && l.a && l.b && l.gap >= 0); return P;
}
// Example: a small flat as the scan would give it, with scale error and hand shake
export function example() {
  const P = newProject(); P.name = 'Example flat'; let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647 - 0.5, K = 0.985, j = p => [p[0] * K + rnd() * 0.05, p[1] * K + rnd() * 0.05];
  const add = (name, pts, ops) => { const r = makeRoom(pts.map(j), { name, ses: 's-example', h: 2.5 * K, closure: 0.02 + Math.abs(rnd()) * 0.03, openings: ops.map(([type, i, s, w]) => ({ id: newId('o'), type, i, s, w: w * K, h: TYPES[type].h * K, sill: TYPES[type].sill * K })) }); P.rooms.push(r); autoJoin(P, r); return r; };
  const a = add('Living room', [[0, 0], [5.2, 0], [5.2, 4.1], [0, 4.1]], [['window', 0, 0.3, 1.4], ['window', 3, 0.5, 1.8], ['door', 1, 0.82, 0.8], ['passage', 1, 0.3, 1.2]]);
  add('Kitchen', [[5.3, 0], [8.6, 0], [8.6, 2.6], [5.3, 2.6]], [['window', 0, 0.5, 1.2], ['passage', 3, 0.527, 1.2]]);
  add('Hall', [[5.3, 2.7], [8.6, 2.7], [8.6, 4.1], [5.3, 4.1]], [['door', 3, 0.527, 0.8], ['door', 2, 0.5, 0.8], ['door', 1, 0.5, 0.9]]);
  add('Bedroom', [[3.9, 4.2], [8.6, 4.2], [8.6, 7.6], [4.9, 7.6], [4.9, 6.8], [3.9, 6.8]], [['door', 0, 0.649, 0.8], ['window', 1, 0.5, 1.4]]);
  a.measures.push({ id: newId('m'), a: 0, b: 1, L: 5.2 }); return P;
}
