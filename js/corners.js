// Walls and corners found by the phone itself, from the surfaces ARCore recognises. Pure geometry: no WebXR here.
// Samples are points of vertical surfaces seen from inside the room: [x, z] and the normal towards the viewer.
const pct = (a, q) => a[Math.min(a.length - 1, Math.max(0, Math.round(q * (a.length - 1))))];
export class Walls {
  constructor() { this.S = []; this.planes = []; this.list = []; this.corners = []; }
  add(x, z, nx, nz, t, w = 1) { const l = Math.hypot(nx, nz); if (l < 0.9) return; this.S.push({ x, z, nx: nx / l, nz: nz / l, t, w }); if (this.S.length > 1200) this.S.splice(0, this.S.length - 1200); }
  shift(dx, dz) { if (dx || dz) for (const q of this.S) { q.x += dx; q.z += dz; } }
  clear() { this.S = []; this.planes = []; this.list = []; this.corners = []; }
  // Walls from the samples: repeated search of the line that the most samples agree with
  fit() {
    let R = this.S; const W = [];
    for (let k = 0; k < 10 && R.length >= 8; k++) {
      let best = null; const step = Math.max(1, Math.floor(R.length / 80));
      for (let i = 0; i < R.length; i += step) { const s = R[i]; let w = 0; for (const q of R) if (q.nx * s.nx + q.nz * s.nz > 0.97 && Math.abs(s.nx * (q.x - s.x) + s.nz * (q.z - s.z)) < 0.05) w += q.w; if (!best || w > best.w) best = { s, w }; }
      if (best.w < 8) break; let n = [best.s.nx, best.s.nz], d = n[0] * best.s.x + n[1] * best.s.z, inl = [];
      for (let it = 0; it < 3; it++) { inl = R.filter(q => q.nx * n[0] + q.nz * n[1] > 0.97 && Math.abs(n[0] * q.x + n[1] * q.z - d) < 0.045); if (inl.length < 6) break; let a = 0, b = 0, W0 = 0; for (const q of inl) { a += q.nx * q.w; b += q.nz * q.w; W0 += q.w; } const l = Math.hypot(a, b); n = [a / l, b / l]; if (inl.length >= 10) { // direction from the points, which are more precise than the normals
        const mx = inl.reduce((s, q) => s + q.x, 0) / inl.length, mz = inl.reduce((s, q) => s + q.z, 0) / inl.length; let xx = 0, xz = 0, zz = 0; for (const q of inl) { xx += (q.x - mx) ** 2; xz += (q.x - mx) * (q.z - mz); zz += (q.z - mz) ** 2; } const t = 0.5 * Math.atan2(2 * xz, xx - zz), m = [-Math.sin(t), Math.cos(t)], sg = Math.sign(m[0] * n[0] + m[1] * n[1]) || 1; if (Math.abs(m[0] * n[0] + m[1] * n[1]) > 0.94) n = [m[0] * sg, m[1] * sg]; }
      d = inl.reduce((s, q) => s + (n[0] * q.x + n[1] * q.z) * q.w, 0) / W0; }
      const set = new Set(inl); R = R.filter(q => !set.has(q)); if (inl.length < 6) continue; const u = [-n[1], n[0]], S = inl.map(q => u[0] * q.x + u[1] * q.z).sort((a, b) => a - b), s0 = pct(S, 0.03), s1 = pct(S, 0.97);
      if (s1 - s0 >= 0.7) W.push({ n, d, u, s0, s1, w: inl.reduce((s, q) => s + q.w, 0) });
    }
    // Planes detected by the phone, when it offers them, are walls already
    for (const p of this.planes) { const twin = W.find(w => w.n[0] * p.n[0] + w.n[1] * p.n[1] > 0.98 && Math.abs(w.d - p.d) < 0.06); if (twin) { twin.s0 = Math.min(twin.s0, p.s0); twin.s1 = Math.max(twin.s1, p.s1); twin.w += p.w; } else if (p.s1 - p.s0 >= 0.7) W.push(p); }
    return this.list = W;
  }
  // Corners: where two walls that are not parallel meet, near the end of at least one of them
  update(now = 0) {
    // ARCore drifts slowly: older surfaces no longer line up
    if (now) this.S = this.S.filter(q => now - q.t < 15000); const W = this.fit(), C = [], out = (w, p) => { const s = w.u[0] * p[0] + w.u[1] * p[1]; return { far: Math.max(0, w.s0 - s, s - w.s1), end: Math.min(Math.abs(s - w.s0), Math.abs(s - w.s1)) }; };
    for (let i = 0; i < W.length; i++) for (let j = i + 1; j < W.length; j++) {
      const a = W[i], b = W[j], D = a.n[0] * b.n[1] - a.n[1] * b.n[0]; if (Math.abs(D) < 0.5) continue; const p = [(a.d * b.n[1] - b.d * a.n[1]) / D, (a.n[0] * b.d - b.n[0] * a.d) / D], A = out(a, p), B = out(b, p);
      if (A.far > 1 || B.far > 1 || Math.min(A.end, B.end) > 1) continue; const w = Math.min(a.w, b.w), twin = C.find(c => Math.hypot(c.p[0] - p[0], c.p[1] - p[1]) < 0.15); if (!twin) C.push({ p, w, ang: Math.acos(Math.min(1, Math.abs(a.n[0] * b.n[0] + a.n[1] * b.n[1]))) * 180 / Math.PI }); else if (w > twin.w) Object.assign(twin, { p, w });
    }
    return this.corners = C;
  }
}
// Rigid move (rotation and shift, no scale) that best sends the points A onto the points B
export function rigid(A, B) {
  const n = A.length, ca = [0, 1].map(k => A.reduce((s, p) => s + p[k], 0) / n), cb = [0, 1].map(k => B.reduce((s, p) => s + p[k], 0) / n); let S = 0, C = 0;
  A.forEach((p, i) => { const u = [p[0] - ca[0], p[1] - ca[1]], v = [B[i][0] - cb[0], B[i][1] - cb[1]]; S += u[0] * v[1] - u[1] * v[0]; C += u[0] * v[0] + u[1] * v[1]; });
  const rot = Math.atan2(S, C), c = Math.cos(rot), s = Math.sin(rot); return { rot, off: [cb[0] - (ca[0] * c - ca[1] * s), cb[1] - (ca[0] * s + ca[1] * c)] };
}
