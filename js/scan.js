// Guided scan of one room, and precise measure of a length: pure geometry, no WebXR here, so that it can be tested alone.
// World axes of the AR session: y up, metres. Corners are [x, z] at floor level.
import { TYPES, ITEMS, area, dist, newId, inside, usual } from './model.js';
const ANG = 0.45 * Math.PI / 180; // assumed aiming error
export const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], dot = (a, b) => a[0] * b[0] + a[1] * b[1], crs = (a, b) => a[0] * b[1] - a[1] * b[0];
export const rot2 = (p, t) => [p[0] * Math.cos(t) - p[1] * Math.sin(t), p[0] * Math.sin(t) + p[1] * Math.cos(t)];

// Corner nobody can see: where the line through a1, a2 crosses the line through b1, b2. Null when the walls are nearly parallel.
export function crossing([a1, a2, b1, b2]) {
  const u = sub(a2, a1), v = sub(b2, b1), D = crs(u, v); if (Math.abs(D) < 0.26 * Math.hypot(...u) * Math.hypot(...v)) return null;
  const s = crs(sub(b1, a1), v) / D, p = [a1[0] + u[0] * s, a1[1] + u[1] * s]; return dist(p, a1) > 12 || dist(p, b1) > 12 ? null : p;
}

const fresh = p => ({ p, pts: [{ p, up: false, w: 1 }] });

export class Scan {
  constructor({ floorY = null, lastH = null, T = null } = {}) { Object.assign(this, { step: floorY === null ? 'floor' : 'corners', floorY, lastH, H: null, seq: [], corners: [], openings: [], items: [], pending: null, type: 'door', how: 'corner', closure: null, off: [0, 0], floors: [], T, into: null, edit: null, redo: null }); }
  get ceilY() { return this.H === null ? null : this.floorY + this.H; }
  get def() { return TYPES[this.type] ? { on: ['wall'], ...TYPES[this.type], opening: true } : ITEMS[this.type]; }
  // Recent heights only: the phone may have gone up the stairs since
  floorHit(y, camY, t = 0) { if (this.step !== 'floor') return; const d = camY - y; if (d < 0.5 || d > 2.4) return; this.floors.push({ y, t }); this.floors = this.floors.filter(f => t - f.t < 1500).slice(-45); }
  get floorReady() { return this.floors.length >= 20; }
  get closable() { return this.seq.length >= 3 && Math.abs(area(this.seq.map(e => e.p))) > 0.3; }
  update() { this.corners = this.seq.map(e => e.p); }
  // Point of the floor or of the ceiling the ray meets
  ground(o, d) {
    const up = d[1] > 0, y = up ? this.ceilY : this.floorY; if (y === null || Math.abs(d[1]) < 0.02) return null; const t = (y - o[1]) / d[1]; if (t <= 0) return null;
    const p = [o[0] + d[0] * t, o[2] + d[2] * t], r = Math.hypot(p[0] - o[0], p[1] - o[2]), v = Math.abs(y - o[1]); return r > 12 ? null : { p, up, y, t, sigma: (r * r + v * v) / Math.max(v, 0.1) * ANG };
  }
  aim(o, d) {
    if (this.edit) return this.editAim(o, d);
    if (this.step === 'floor') return this.floorReady ? { kind: 'floor', y: median(this.floors.slice(-20).map(f => f.y)) } : null;
    if (this.step === 'height') { // closest point of the vertical line above the first corner
      const c = this.hAt, rx = c[0] - o[0], rz = c[1] - o[2], h2 = d[0] * d[0] + d[2] * d[2]; if (h2 < 1e-4) return null; const t = (rx * d[0] + rz * d[2]) / h2; if (t <= 0) return null;
      const miss = Math.hypot(o[0] + d[0] * t - c[0], o[2] + d[2] * t - c[1]), h = o[1] + d[1] * t - this.floorY; return { kind: 'height', h, miss, ok: miss < 0.35 && h > 1.6 && h < 6, sigma: ANG * t * Math.hypot(...d) };
    }
    if (this.step === 'corners') {
      const g = this.ground(o, d); if (!g) return null; const last = this.seq[this.seq.length - 1], first = this.seq[0];
      if (this.how === 'hidden') { const h = this.pending?.h || [], k = h.length; return { ...g, kind: 'line', ok: !(k % 2) || dist(g.p, h[k - 1]) > 0.3, cross: k === 3 ? crossing([...h, g.p]) : null }; }
      const refine = last && !last.hidden && last.pts.length === 1 && last.pts[0].up !== g.up && dist(g.p, last.p) < 0.3;
      return { ...g, kind: 'corner', refine, close: !refine && this.closable && dist(g.p, first.p) < 0.4, ok: !last || refine || dist(g.p, last.p) > 0.04 };
    }
    if (this.step === 'openings') return this.surface(o, d);
    return null;
  }
  // Surface an element is drawn on: the first one the ray meets among those that suit it. Once started, it stays on the same one.
  surface(o, d) {
    const T = this.def, q = this.pending; if (T.opening) return this.wall(o, d);
    if (q?.b) { const c = [q.b[0] + this.off[0], q.b[1] + this.off[1]], h2 = d[0] * d[0] + d[2] * d[2]; if (h2 < 1e-4) return null; const t = ((c[0] - o[0]) * d[0] + (c[1] - o[2]) * d[2]) / h2; if (t <= 0) return null; const h = o[1] + d[1] * t - this.floorY; return { kind: 'top', h, t, ok: h > 0.03 && h <= (this.H ?? 3) + 0.05, sigma: ANG * t }; }
    const on = q ? [q.on] : T.on, c = []; if (on.includes('wall')) { const w = this.wall(o, d); if (w) c.push({ ...w, on: 'wall' }); }
    const g = this.ground(o, d); if (g) { const k = g.up ? 'ceil' : 'floor', p = [g.p[0] - this.off[0], g.p[1] - this.off[1]]; if (on.includes(k) && (q || inside(this.corners, ...p))) c.push({ ...g, p, kind: 'area', on: k, ok: inside(this.corners, ...p) && (!q || dist(p, q.p) > 0.1) }); }
    return c.sort((a, b) => a.t - b.t)[0] || null;
  }
  wall(o, d) { // first wall crossed from inside, or the wall already started
    let b = null; const n = this.corners.length, P = this.corners, sg = Math.sign(area(P)), ox = o[0] - this.off[0], oz = o[2] - this.off[1];
    for (let i = 0; i < n; i++) { if (this.pending && this.pending.i !== i) continue; const a = P[i], e = P[(i + 1) % n], L = dist(a, e), u = [(e[0] - a[0]) / L, (e[1] - a[1]) / L], m = [u[1] * sg, -u[0] * sg], den = d[0] * m[0] + d[2] * m[1]; if (den < 0.05 * Math.hypot(d[0], d[2])) continue;
      const t = ((a[0] - ox) * m[0] + (a[1] - oz) * m[1]) / den, s = (ox + d[0] * t - a[0]) * u[0] + (oz + d[2] * t - a[1]) * u[1], y = o[1] + d[1] * t - this.floorY; if (t < 0 || (!this.pending && (s < -0.1 || s > L + 0.1))) continue; if (!b || t < b.t) b = { kind: 'wall', i, t, s: Math.min(L, Math.max(0, s)), y: Math.min(this.H ?? 2.5, Math.max(0, y)), L, ok: true }; }
    if (b) { b.sigma = ANG * b.t * Math.hypot(...d); if (this.pending) b.ok = Math.abs(b.s - this.pending.s) > (this.def.opening ? 0.25 : 0.1); } return b;
  }
  capture(a) {
    if (!a || a.ok === false) return null;
    if (a.kind === 'edit') { this.edit.rays.push({ o: a.o, d: a.d, up: a.up }); this.edit.result = this.editSolve(); return 'edit'; }
    if (a.kind === 'floor') { this.floorY = a.y; this.step = 'corners'; return 'floor'; }
    if (a.kind === 'height') { this.H = this.lastH = a.h; this.step = 'corners'; return 'height'; }
    if (a.kind === 'line') { // two points on each of the two walls that meet at the hidden corner
      const h = (this.pending ||= { h: [] }).h; h.push(a.p); if (h.length < 4) return 'mark'; const p = crossing(h); if (!p) { h.length = 2; return 'parallel'; }
      this.pending = null; this.how = 'corner'; this.seq.push({ p, hidden: h, pts: [{ p, up: false, w: 1 }] }); this.update(); if (this.H === null) { this.hAt = a.p; this.step = 'height'; } return 'hidden';
    }
    if (a.kind === 'corner') {
      if (a.close) return this.close(a.p); const m = { p: a.p, up: a.up, w: 1 / a.sigma ** 2 };
      if (a.refine) { const e = this.seq[this.seq.length - 1], q = e.pts[0], w = q.w + m.w; e.pts.push(m); e.p = [0, 1].map(k => (q.p[k] * q.w + m.p[k] * m.w) / w); this.update(); return 'refined'; }
      this.seq.push({ p: a.p, pts: [m] }); this.update(); if (this.H === null) { this.hAt = a.p; this.step = 'height'; } return 'corner';
    }
    if (a.kind === 'area') { if (!this.pending) { this.pending = { p: a.p, on: a.on }; return 'mark'; } if (a.on === 'floor' && this.def.tall) { this.pending.b = a.p; return 'mark'; } this.place(this.pending.p, a.p); return 'opening'; }
    if (a.kind === 'top') { const q = this.pending; this.place(q.p, q.b, a.h); return 'opening'; }
    if (a.kind === 'wall') {
      if (!this.pending) { this.pending = { i: a.i, s: a.s, y: a.y, on: 'wall' }; return 'mark'; }
      const q = this.pending, T = this.def, floor = T.opening && this.type !== 'window', y0 = floor ? 0 : Math.min(q.y, a.y), y1 = Math.max(q.y, a.y), w = Math.abs(a.s - q.s), s = (a.s + q.s) / 2 / a.L; this.pending = null;
      if (T.opening) this.add('openings', { id: newId('o'), type: this.type, i: a.i, s, w, h: y1 - y0 < 0.3 ? T.h : y1 - y0, sill: y0 }); else { const U = usual(this.type, 'wall'), flat = y1 - y0 < 0.04; this.add('items', { ...U, on: 'wall', i: a.i, s, w, h: flat ? U.h : y1 - y0, z: flat ? Math.max(0, y1 - U.h / 2) : y0 }); } return 'opening';
    }
  }
  add(k, q) { this.pending = this.redo = null; this[k].push(k === 'items' ? { id: newId('e'), type: this.type, ...q } : q); (this.log ||= []).push(k); }
  // Usual size instead of a second point, or usual height instead of a third
  usual() { const q = this.pending, T = this.def; if (!q || this.step !== 'openings') return; if (q.on !== 'wall') return this.place(q.p, q.b); const L = dist(this.corners[q.i], this.corners[(q.i + 1) % this.corners.length]), s = q.s / L; if (T.opening) this.add('openings', { id: newId('o'), type: this.type, i: q.i, s, w: T.w, h: T.h, sill: T.sill }); else { const U = usual(this.type, 'wall'); this.add('items', { ...U, on: 'wall', i: q.i, s, z: Math.max(0, q.y - U.h / 2) }); } }
  // Footprint from two opposite corners, along the nearest wall, back towards it. Stairs climb from the first mark to the second.
  place(a, b = null, top = null) {
    const on = this.pending?.on || 'floor', T = usual(this.type, on), P = this.corners, sg = Math.sign(area(P)), c = b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : a; let best = null;
    P.forEach((p, i) => { const q = P[(i + 1) % P.length], L = dist(p, q), u = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], n = [u[1] * sg, -u[0] * sg], s = dot(sub(c, p), u), d = Math.abs(dot(sub(c, p), n)) + Math.max(0, -s, s - L); if (!best || d < best.d) best = { d, u, n }; });
    let f = [-best.n[0], -best.n[1]], w = T.w, d = T.d; if (b) { const v = sub(b, a), x = Math.abs(dot(v, best.u)), y = Math.abs(dot(v, best.n)); w = Math.max(0.1, x); d = Math.max(0.1, y); if (this.type === 'stairs') { const along = x > y; f = along ? best.u.map(k => k * Math.sign(dot(v, best.u))) : best.n.map(k => k * Math.sign(dot(v, best.n))); if (along) [w, d] = [d, w]; } }
    this.add('items', { on, c, f: Math.atan2(f[1], f[0]), w, d, h: top ? Math.max(0.03, top - T.z) : T.h, z: T.z });
  }
  // Hidden corner: after another hidden one, the wall they share is already known
  hide(on) { this.how = on ? 'hidden' : 'corner'; const l = this.seq[this.seq.length - 1]; this.pending = on && l?.hidden ? { h: l.hidden.slice(2), kept: true } : null; }

  // ---- correcting what is already marked. edit: { i } a corner of this room, or { id, i } a corner of a saved one
  startEdit(e, at) { this.pending = null; this.edit = { ...e, at, rays: [], result: null }; }
  editAim(o, d) { const g = this.ground(o, d), R = this.edit.rays; if (!g) return null; const step = R.length ? Math.min(...R.filter(r => r.up === g.up).map(r => Math.hypot(r.o[0] - o[0], r.o[2] - o[2])), 9) : 9; return { ...g, kind: 'edit', o, d, step, ok: step > 0.25 }; }
  // Rays from several places cross at the corner. Those aimed at the ceiling are lowered by the height of the room
  editSolve() { const R = this.edit.rays; if (!R.length) return null; const H = this.H ?? 0, q = locatePoint(R.map(r => ({ o: r.up ? [r.o[0], r.o[1] - H, r.o[2]] : r.o, d: r.d })), this.floorY); return q && { p: [q.x[0], q.x[2]], sd: Math.sqrt(Math.max(q.V[0][0], q.V[2][2])) }; }
  // Doors and elements on the walls keep their place in the room
  reshape(fn) { const C = this.corners, put = []; for (const q of [...this.openings, ...this.items]) if (q.i !== undefined) { const a = C[q.i], b = C[(q.i + 1) % C.length]; put.push([q, [a[0] + (b[0] - a[0]) * q.s, a[1] + (b[1] - a[1]) * q.s]]); } fn();
    const N = this.corners, n = N.length; for (const [q, p] of put) { let best = null; for (let i = 0; i < n; i++) { const a = N[i], v = sub(N[(i + 1) % n], a), s = Math.min(1, Math.max(0, dot(sub(p, a), v) / dot(v, v))), e = dist(p, [a[0] + v[0] * s, a[1] + v[1] * s]); if (!best || e < best.e - 0.02) best = { i, s, e }; } q.i = best.i; q.s = best.s; } }
  // Marks follow ARCore when it corrects its map (their points are moved by the anchors): rebuild what depends on them
  sync() {
    for (const e of this.seq) { if (e.hidden) { const p = crossing(e.hidden); if (p) e.p = p; } else if (e.pts.length > 1) { let w = 0, x = 0, z = 0; for (const q of e.pts) { w += q.w; x += q.p[0] * q.w; z += q.p[1] * q.w; } e.p = [x / w, z / w]; } else e.p = e.pts[0].p; }
    if (this.into) return; const n = this.seq.length; if (this.step === 'openings') this.corners = this.seq.map((e, i) => [e.p[0] - this.off[0] * i / n, e.p[1] - this.off[1] * i / n]); else this.update();
  }
  moveCorner(i, p) { const n = this.seq.length; if (this.step === 'openings') { const c = sub(p, this.off); this.reshape(() => { this.corners = this.corners.map((q, k) => k === i ? c : q); }); this.seq[i] = fresh([c[0] + this.off[0] * i / n, c[1] + this.off[1] * i / n]); } else { this.seq[i] = fresh(p); this.update(); } }
  canDelete(i) { return this.step === 'corners' || (this.step === 'openings' && this.corners.length > 3); }
  deleteCorner(i) { if (!this.canDelete(i)) return false; this.seq.splice(i, 1); if (this.step === 'openings') this.reshape(() => { this.corners = this.corners.filter((_, k) => k !== i); }); else { this.update(); if (!this.seq.length) this.H = null; } return true; }
  // Draw an opening or an element again: the old one comes back if the person gives up
  redraw(k, q) { this[k] = this[k].filter(x => x !== q); const i = (this.log || []).lastIndexOf(k); if (i >= 0) this.log.splice(i, 1); this.redo = { k, q }; this.type = q.type; this.pending = null; }
  // Complete an existing room, given its corners in session axes
  enter(id, pts, H) { Object.assign(this, { into: id, corners: pts, H, step: 'openings', seq: [], pending: null, openings: [], items: [], log: [] }); }
  // Aiming again at the first corner gives the closing error, spread along the corners as surveyors do
  close(p) { const C = this.seq.map(e => e.p), n = C.length; if (n < 3) return null; const e = p ? sub(p, C[0]) : [0, 0]; this.closure = p ? Math.hypot(...e) : null; this.corners = C.map((c, i) => [c[0] - e[0] * i / n, c[1] - e[1] * i / n]); this.off = e; this.step = 'openings'; this.pending = null; return 'closed'; }
  skipHeight() { this.H = this.lastH || 2.5; this.step = 'corners'; }
  undo() {
    if (this.edit) { if (this.edit.rays.length) { this.edit.rays.pop(); this.edit.result = this.editSolve(); } else this.edit = null; return; }
    if (this.pending?.h) { const h = this.pending.h; h.pop(); if (!h.length || (this.pending.kept && h.length < 2)) this.hide(false); return; } if (this.how === 'hidden') { this.hide(false); return; }
    if (!this.pending && this.redo) { const { k, q } = this.redo; this.add(k, q); return; }
    if (this.pending) { if (this.pending.b) delete this.pending.b; else this.pending = null; return; }
    if (this.step === 'openings') { const k = this.log?.pop(); if (k) this[k].pop(); else if (this.into) { this.into = null; this.corners = []; this.H = null; this.step = 'corners'; } else { this.off = [0, 0]; this.closure = null; this.step = 'corners'; this.update(); } return; }
    if (this.step === 'height') { this.seq.pop(); this.update(); this.step = 'corners'; return; }
    if (this.step === 'corners') { if (this.seq.length) { const e = this.seq[this.seq.length - 1]; if (!e.hidden && e.pts.length > 1) { e.pts.pop(); e.p = e.pts[0].p; } else this.seq.pop(); this.update(); if (!this.seq.length) { this.H = null; this.corners = []; } } else { this.step = 'floor'; this.floors = []; } }
  }
}

// ---------------------------------------------------------------- precise length between two points
// Every aim is a ray. Rays taken from different places cross at the target, so the result does not depend on the floor height alone.
export function locatePoint(rays, floorY) {
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0]; let x = null;
  const base = rays.map(r => { if (floorY !== null && Math.abs(r.d[1]) > 0.05) return Math.max(0.3, (floorY - r.o[1]) / r.d[1]); return 2; });
  for (let it = 0; it < 4; it++) {
    for (let i = 0; i < 3; i++) { A[i].fill(0); b[i] = 0; }
    rays.forEach((r, k) => { const L = x ? Math.max(0.3, (x[0] - r.o[0]) * r.d[0] + (x[1] - r.o[1]) * r.d[1] + (x[2] - r.o[2]) * r.d[2]) : base[k], w = 1 / (L * ANG * 0.7) ** 2; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const m = (i === j ? 1 : 0) - r.d[i] * r.d[j]; A[i][j] += w * m; b[i] += w * m * r.o[j]; } });
    if (floorY !== null) { const w = 1 / 0.012 ** 2; A[1][1] += w; b[1] += w * floorY; }
    const V = inv3(A); if (!V) return null; x = V.map(v => v[0] * b[0] + v[1] * b[1] + v[2] * b[2]); if (!x.every(Number.isFinite)) return null; x.V = V;
  }
  return { x: [...x], V: x.V };
}
function inv3(m) { const [a, b, c] = m, D = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); if (Math.abs(D) < 1e-6) return null; return [[b[1] * c[2] - b[2] * c[1], a[2] * c[1] - a[1] * c[2], a[1] * b[2] - a[2] * b[1]], [b[2] * c[0] - b[0] * c[2], a[0] * c[2] - a[2] * c[0], a[2] * b[0] - a[0] * b[2]], [b[0] * c[1] - b[1] * c[0], a[1] * c[0] - a[0] * c[1], a[0] * b[1] - a[1] * b[0]]].map(r => r.map(v => v / D)); }

export class Tape {
  // ref: known length of an object measured first to correct the scale, or null
  constructor({ ref = null } = {}) { Object.assign(this, { step: 'floor', floorY: null, floors: [], ref, free: false, marks: [], result: null, k: 1, kSd: 0.01 }); this.stage = ref ? 'ref' : 'main'; }
  floorHit(y, c, t) { Scan.prototype.floorHit.call(this, y, c, t); } get floorReady() { return this.floors.length >= 20; }
  aim(o, d) { if (this.step === 'floor') return this.floorReady ? { kind: 'floor', y: median(this.floors.slice(-20).map(f => f.y)) } : null; const r = { kind: 'ray', o, d, ok: true }, t = (this.floorY - o[1]) / d[1]; if (!this.free) { if (!(t > 0) || t > 12) return { ...r, ok: false }; r.p = [o[0] + d[0] * t, this.floorY, o[2] + d[2] * t]; r.far = t; }
    const prev = this.marks.filter((_, i) => i % 2 === this.marks.length % 2); if (prev.length) { const q = prev[prev.length - 1]; r.moved = Math.hypot(o[0] - q.o[0], o[2] - q.o[2]); r.ok = r.moved > 0.3; } return r; }
  capture(a) { if (!a || a.ok === false) return null; if (a.kind === 'floor') { this.floorY = a.y; this.step = 'ends'; return 'floor'; } this.marks.push({ o: a.o, d: a.d }); this.result = this.solve(); return this.marks.length % 2 ? 'endA' : 'endB'; }
  get passes() { return this.marks.length >> 1; }
  solve() { const n = this.passes; if (!n || (this.free && n < 2)) return null; const M = this.marks.slice(0, 2 * n), E = [0, 1].map(k => locatePoint(M.filter((_, i) => i % 2 === k), this.free ? null : this.floorY)); if (!E[0] || !E[1]) return null;
    const v = [0, 1, 2].map(i => this.free || i !== 1 ? E[1].x[i] - E[0].x[i] : 0), L = Math.hypot(...v), u = v.map(q => q / L), va = E.reduce((s, e) => s + [0, 1, 2].reduce((t, i) => t + u[i] * (e.V[i][0] * u[0] + e.V[i][1] * u[1] + e.V[i][2] * u[2]), 0), 0); return { L: L * this.k, sd: Math.hypot(Math.sqrt(Math.max(va, 0)) * this.k, this.stage === 'ref' ? 0 : this.kSd * L), aim: Math.sqrt(Math.max(va, 0)), a: E[0].x, b: E[1].x }; }
  // After the known object: scale of the camera, then the real measure
  next() { if (this.stage !== 'ref' || !this.result) return false; const raw = this.result.L; this.k = this.ref / raw; if (Math.abs(this.k - 1) > 0.15) { this.k = 1; this.marks = []; this.result = null; return 'bad'; } this.kSd = Math.min(0.01, Math.max(0.002, this.result.aim / raw)); this.stage = 'main'; this.marks = []; this.result = null; return true; }
  undo() { if (this.marks.length) { this.marks.pop(); this.result = this.solve(); } else { this.step = 'floor'; this.floors = []; } }
}
