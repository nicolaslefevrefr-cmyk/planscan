// Guided scan of one room: pure geometry, no WebXR here, so that it can be tested alone.
// World axes of the AR session: y up, metres. Corners are [x, z] at floor level.
import { TYPES, area, dist, newId } from './model.js';
const ANG = 0.45 * Math.PI / 180; // assumed aiming error, for the quality hint

export class Scan {
  constructor(floorY = null, lastH = null) { Object.assign(this, { step: 'floor', floorY, lastH, H: null, corners: [], openings: [], pending: null, type: 'door', closure: null, off: [0, 0], cur: null, floors: [] }); if (floorY !== null) this.step = 'corners'; }
  get ceilY() { return this.H === null ? null : this.floorY + this.H; }
  // Horizontal plane seen by a phone held above it: candidate for the floor
  floorHit(y, camY) { if (this.step !== 'floor') return; const d = camY - y; if (d < 0.5 || d > 2.4) return; this.floors.push(y); if (this.floors.length > 45) this.floors.shift(); }
  get floorReady() { return this.floors.length >= 20; }
  // Where the centre of the screen points, for a ray o + t d
  aim(o, d) {
    if (this.step === 'floor') return this.floorReady ? { kind: 'floor', y: median(this.floors) } : null;
    if (this.step === 'height') { // closest point of the vertical line above the last corner
      const c = this.corners[this.corners.length - 1], rx = c[0] - o[0], rz = c[1] - o[2], h2 = d[0] * d[0] + d[2] * d[2]; if (h2 < 1e-4) return null; const t = (rx * d[0] + rz * d[2]) / h2; if (t <= 0) return null;
      const miss = Math.hypot(o[0] + d[0] * t - c[0], o[2] + d[2] * t - c[1]), h = o[1] + d[1] * t - this.floorY; return { kind: 'height', h, miss, ok: miss < 0.35 && h > 1.6 && h < 6, p: [...c], sigma: ANG * t * Math.hypot(...d) };
    }
    if (this.step === 'corners') {
      const up = d[1] > 0, y = up ? this.ceilY : this.floorY; if (y === null || Math.abs(d[1]) < 0.02) return null; const t = (y - o[1]) / d[1]; if (t <= 0) return null;
      const p = [o[0] + d[0] * t, o[2] + d[2] * t], r = Math.hypot(p[0] - o[0], p[1] - o[2]), v = Math.abs(y - o[1]), n = this.corners.length; if (r > 12) return null;
      return { kind: 'corner', p, up, y, sigma: (r * r + v * v) / Math.max(v, 0.1) * ANG, close: n >= 3 && dist(p, this.corners[0]) < 0.4, ok: !n || dist(p, this.corners[n - 1]) > 0.04 };
    }
    if (this.step === 'openings') { // first wall crossed from inside, or the wall already started
      let b = null; const n = this.corners.length, P = this.corners, sg = Math.sign(area(P)), ox = o[0] - this.off[0], oz = o[2] - this.off[1];
      for (let i = 0; i < n; i++) { if (this.pending && this.pending.i !== i) continue; const a = P[i], e = P[(i + 1) % n], L = dist(a, e), u = [(e[0] - a[0]) / L, (e[1] - a[1]) / L], m = [u[1] * sg, -u[0] * sg], den = d[0] * m[0] + d[2] * m[1]; if (den < 0.05 * Math.hypot(d[0], d[2])) continue;
        const t = ((a[0] - ox) * m[0] + (a[1] - oz) * m[1]) / den, s = (ox + d[0] * t - a[0]) * u[0] + (oz + d[2] * t - a[1]) * u[1], y = o[1] + d[1] * t - this.floorY; if (t < -0.3 || t < 0 || (!this.pending && (s < -0.1 || s > L + 0.1))) continue; if (!b || t < b.t) b = { kind: 'wall', i, t, s: Math.min(L, Math.max(0, s)), y: Math.min(this.H ?? 2.5, Math.max(0, y)), L, ok: true }; }
      if (b) { b.sigma = ANG * b.t * Math.hypot(...d); if (this.pending) b.ok = Math.abs(b.s - this.pending.s) > 0.25; } return b;
    }
    return null;
  }
  // Main button
  capture(a) {
    if (!a || a.ok === false) return null;
    if (a.kind === 'floor') { this.floorY = a.y; this.step = 'corners'; return 'floor'; }
    if (a.kind === 'height') { this.H = this.lastH = a.h; this.step = 'corners'; return 'height'; }
    if (a.kind === 'corner') { if (a.close) return this.close(a.p); this.corners.push(a.p); if (this.corners.length === 1 && this.H === null) this.step = 'height'; return 'corner'; }
    if (a.kind === 'wall') {
      if (!this.pending) { this.pending = { i: a.i, s: a.s, y: a.y }; return 'mark'; }
      const q = this.pending, floor = this.type !== 'window', y0 = floor ? 0 : Math.min(q.y, a.y), y1 = Math.max(q.y, a.y), w = Math.abs(a.s - q.s); this.pending = null;
      this.openings.push({ id: newId('o'), type: this.type, i: a.i, s: (a.s + q.s) / 2 / a.L, w, h: y1 - y0 < 0.3 ? TYPES[this.type].h : y1 - y0, sill: y0 }); return 'opening';
    }
  }
  // Aiming again at the first corner gives the closing error, spread along the corners as surveyors do
  close(p) { const C = this.corners, n = C.length, e = p ? [p[0] - C[0][0], p[1] - C[0][1]] : [0, 0]; this.closure = p ? Math.hypot(...e) : null; this.corners = C.map((c, i) => [c[0] - e[0] * i / n, c[1] - e[1] * i / n]); this.off = e; this.step = 'openings'; return 'closed'; }
  skipHeight() { this.H = this.lastH || 2.5; this.step = 'corners'; }
  undo() {
    if (this.step === 'openings') { if (this.pending) this.pending = null; else if (this.openings.length) this.openings.pop(); else { const n = this.corners.length; this.corners = this.corners.map((c, i) => [c[0] + this.off[0] * i / n, c[1] + this.off[1] * i / n]); this.off = [0, 0]; this.closure = null; this.step = 'corners'; } return; }
    if (this.step === 'height') { this.corners.pop(); this.step = 'corners'; return; }
    if (this.step === 'corners') { if (this.corners.length) { this.corners.pop(); if (!this.corners.length) this.H = null; } else { this.step = 'floor'; this.floors = []; } }
  }
}
export const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
