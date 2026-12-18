// Simulation results on a regular grid, in the axes of the plan file: x to the right, y upwards on the plan, z up.
// A results file is described in RESULTS.md. demoResults() makes a made-up one from a plan file, to try the AR view.
// Pure code: no WebXR, no DOM.

const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;

export function inPoly(P, x, y) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

// Rooms of a plan file with their level: outline in plan file coordinates, floor altitude, height
export function roomsOf(F) {
  const R = [];
  for (const l of F.levels || []) for (const r of l.plan?.rooms || []) {
    if (!r.outline?.length) continue;
    const xs = r.outline.map(p => p[0]), ys = r.outline.map(p => p[1]);
    R.push({ id: r.id, name: r.name, level: l.id, levelName: l.name, z: l.z, h: r.height || l.height || 2.5, outline: r.outline, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
  }
  return R;
}

// Room containing a point of the plan file (z: altitude above the lowest floor), or null
export function roomAt(R, x, y, z) {
  for (const r of R) if (z >= r.z - 0.05 && z <= r.z + r.h + 0.05 && x >= r.box[0] && x <= r.box[2] && y >= r.box[1] && y <= r.box[3] && inPoly(r.outline, x, y)) return r;
  return null;
}

// Windows of a plan file: centre, inward normal, width, sill and top, level altitude
function windowsOf(F, R) {
  const W = [];
  for (const l of F.levels || []) {
    const N = new Map((l.plan?.nodes || []).map(n => [n.id, n])), walls = new Map((l.plan?.walls || []).map(w => [w.id, w]));
    for (const o of l.plan?.openings || []) {
      if (o.type !== 'window') continue;
      const w = walls.get(o.wall), a = w && N.get(w.a), b = w && N.get(w.b);
      if (!a || !b) continue;
      const L = Math.hypot(b.x - a.x, b.y - a.y), u = [(b.x - a.x) / L, (b.y - a.y) / L], c = [a.x + u[0] * o.s, a.y + u[1] * o.s];
      let n = [-u[1], u[0]];
      const side = k => roomAt(R, c[0] + n[0] * k, c[1] + n[1] * k, l.z + 1);
      if (!side(0.4) && side(-0.4)) n = [-n[0], -n[1]];
      W.push({ c, n, u, w: o.w, sill: o.sill, top: o.sill + o.h, z: l.z });
    }
  }
  return W;
}

const HEAT = { radiator: 6.5, heater: 8, stove: 11, appliance: 2 }, JET = { vent: 'hot', fan: 'air', ac: 'cold' };

// A plausible but invented field: warm plumes over heaters, hot air from ceiling outlets, cold drafts under windows,
// warm air under the ceiling, cold air on the floor. It only shows what the AR view can display.
export function demoResults(F, step = 0.15) {
  const R = roomsOf(F);
  if (!R.length) throw new Error('The plan has no room.');
  const Wn = windowsOf(F, R), src = [];
  for (const o of F.objects || []) {
    const lv = (F.levels || []).find(l => l.id === o.level), z0 = lv ? lv.z : 0, room = R.find(r => r.id === o.room);
    const H = room ? room.h : 2.5, p = [o.pos[0], o.pos[1], o.pos[2] - z0];
    if (HEAT[o.element]) src.push({ kind: 'heat', p, A: HEAT[o.element], z: z0, H, room: o.room, half: (o.size?.[0] || 0.8) / 2 });
    else if (JET[o.element]) src.push({ kind: JET[o.element], p, dir: o.direction || [0, 0, -1], z: z0, H, room: o.room });
  }
  // A plan without heating gets one heater in its largest room, so that there is something to see
  if (!src.some(s => s.kind === 'heat' || s.kind === 'hot')) {
    const big = R.map(r => [(r.box[2] - r.box[0]) * (r.box[3] - r.box[1]), r]).sort((a, b) => b[0] - a[0])[0][1];
    let c = big.outline.reduce((s, p) => [s[0] + p[0] / big.outline.length, s[1] + p[1] / big.outline.length], [0, 0]);
    if (!inPoly(big.outline, c[0], c[1])) c = big.outline[0];
    src.push({ kind: 'heat', p: [c[0], c[1], 0.4], A: 6, z: big.z, H: big.h, room: big.id, half: 0.4 });
  }
  const x0 = Math.min(...R.map(r => r.box[0])), y0 = Math.min(...R.map(r => r.box[1])), x1 = Math.max(...R.map(r => r.box[2])), y1 = Math.max(...R.map(r => r.box[3]));
  const z1 = Math.max(...R.map(r => r.z + r.h)), zb = Math.min(...R.map(r => r.z));
  const o = [x0 + step / 2, y0 + step / 2, zb + step / 2], n = [Math.max(2, Math.round((x1 - x0) / step)), Math.max(2, Math.round((y1 - y0) / step)), Math.max(2, Math.round((z1 - zb) / step))];
  const size = n[0] * n[1] * n[2], T = new Array(size).fill(null), U = new Array(size).fill(null), V = new Array(size).fill(null), Wz = new Array(size).fill(null);
  const g = (d2, s) => Math.exp(-d2 / (2 * s * s));
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) {
    const x = o[0] + i * step, y = o[1] + j * step, z = o[2] + k * step, room = roomAt(R, x, y, z);
    if (!room) continue;
    const h = z - room.z, H = room.h;
    let t = 19.2 + 1.3 * (h - 1.2), u = 0, v = 0, w = 0;
    for (const s of src) {
      if (s.room && s.room !== room.id) continue;
      const dx = x - s.p[0], dy = y - s.p[1], r = Math.hypot(dx, dy) + 1e-6, er = [dx / r, dy / r];
      if (s.kind === 'heat') {
        const above = Math.max(0, h - s.p[2]), sig = Math.max(0.2, s.half * 0.6) + 0.22 * above, fade = 1 / (1 + 0.5 * above);
        t += s.A * g(r * r, sig) * fade * (h > s.p[2] - 0.4 ? 1 : 0.3);
        t += 1.8 * g(r * r + (h - s.p[2]) ** 2, 0.35);
        t += 2.2 * Math.exp(-r / 2.4) * g((H - h) ** 2, 0.4);
        w += 0.32 * g(r * r, sig) * (h > s.p[2] - 0.3 ? 1 : 0.2);
        const out = 0.16 * g((H - h) ** 2, 0.3) * (r / (r + 0.4)) * Math.exp(-r / 3.5), inn = -0.09 * Math.exp(-h / 0.35) * Math.exp(-r / 2.5) * (r / (r + 0.3));
        u += er[0] * (out + inn); v += er[1] * (out + inn);
      } else {
        const d = s.dir, down = d[2] < -0.5;
        if (down) {
          const dist = s.p[2] - h, sig = 0.12 + 0.18 * Math.max(0, dist), a = dist > -0.1 ? g(r * r, sig) / (1 + 0.6 * Math.max(0, dist)) : 0;
          t += (s.kind === 'hot' ? 5 : s.kind === 'cold' ? -5 : 0) * a;
          w -= 0.9 * a;
          const spread = 0.25 * Math.exp(-h / 0.3) * Math.exp(-r / 2) * (r / (r + 0.3));
          u += er[0] * spread; v += er[1] * spread;
          t += (s.kind === 'hot' ? 1.2 : s.kind === 'cold' ? -1.2 : 0) * Math.exp(-h / 0.4) * Math.exp(-r / 1.8);
        } else {
          const L = Math.hypot(d[0], d[1]) || 1, f = [d[0] / L, d[1] / L], along = dx * f[0] + dy * f[1], dz = h - s.p[2];
          const side = Math.hypot(dx - f[0] * along, dy - f[1] * along, dz), sig = 0.15 + 0.15 * Math.max(0, along);
          const a = along > -0.1 ? g(side * side, sig) / (1 + 0.4 * Math.max(0, along)) : 0;
          u += 1.2 * f[0] * a; v += 1.2 * f[1] * a;
          t += (s.kind === 'hot' ? 4 : s.kind === 'cold' ? -4 : -0.4) * a;
        }
      }
    }
    for (const q of Wn) {
      if (Math.abs(q.z - room.z) > 0.3) continue;
      const dx = x - q.c[0], dy = y - q.c[1], dn = dx * q.n[0] + dy * q.n[1], du = dx * q.u[0] + dy * q.u[1];
      if (dn < -0.05) continue;
      const span = g(Math.max(0, Math.abs(du) - q.w / 2) ** 2, 0.25), below = h < q.top + 0.2 ? 1 : g((h - q.top - 0.2) ** 2, 0.2);
      const pane = span * below * g(dn * dn, 0.22);
      t -= 5.5 * pane * (h > q.sill - 0.3 ? 1 : 0.6);
      w -= 0.22 * pane;
      const pool = span * Math.exp(-h / 0.28) * Math.exp(-dn / 1.4);
      t -= 2.6 * pool; u += q.n[0] * 0.14 * pool; v += q.n[1] * 0.14 * pool;
    }
    const c = (k * n[1] + j) * n[0] + i;
    T[c] = r2(t); U[c] = r3(u); V[c] = r3(v); Wz[c] = r3(w);
  }
  return {
    app: 'planscan-demo', kind: 'results', format: 1, name: `${F.name || 'Plan'}: demo simulation`, demo: true,
    units: { length: 'm', T: '°C', velocity: 'm/s' }, axes: F.axes || 'x to the right and y upwards on the plan, z up',
    grid: { origin: o.map(r3), step: [step, step, step], size: n, order: 'x fastest, then y, then z' },
    T, u: U, v: V, w: Wz
  };
}

// Check a results file and turn it into a sampler
export function makeField(D) {
  if (!D || D.kind !== 'results' || !D.grid) throw new Error('This file is not a simulation results file.');
  const n = D.grid.size, st = D.grid.step, o = D.grid.origin, N = n[0] * n[1] * n[2];
  if (!Array.isArray(D.T) || D.T.length !== N) throw new Error('The temperatures do not match the grid size.');
  const arr = a => { const f = new Float32Array(N); for (let i = 0; i < N; i++) f[i] = a && a[i] !== null && a[i] !== undefined ? a[i] : NaN; return f; };
  const T = arr(D.T), hasV = ['u', 'v', 'w'].every(k => Array.isArray(D[k]) && D[k].length === N), U = hasV ? arr(D.u) : null, V = hasV ? arr(D.v) : null, W = hasV ? arr(D.w) : null;
  const vals = []; for (let i = 0; i < N; i += Math.max(1, Math.floor(N / 20000))) if (!isNaN(T[i])) vals.push(T[i]);
  if (!vals.length) throw new Error('The file holds no temperature.');
  vals.sort((a, b) => a - b);
  const q = p => vals[Math.min(vals.length - 1, Math.floor(p * vals.length))];
  const lo = Math.floor(q(0.03) * 2) / 2, hi = Math.max(lo + 1, Math.ceil(q(0.97) * 2) / 2);
  // Trilinear interpolation that ignores the corners outside the house
  const sample = (A, x, y, z) => {
    const fx = (x - o[0]) / st[0], fy = (y - o[1]) / st[1], fz = (z - o[2]) / st[2];
    if (fx < -0.5 || fy < -0.5 || fz < -0.5 || fx > n[0] - 0.5 || fy > n[1] - 0.5 || fz > n[2] - 0.5) return NaN;
    const i0 = Math.max(0, Math.min(n[0] - 2, Math.floor(fx))), j0 = Math.max(0, Math.min(n[1] - 2, Math.floor(fy))), k0 = Math.max(0, Math.min(n[2] - 2, Math.floor(fz)));
    const a = Math.min(1, Math.max(0, fx - i0)), b = Math.min(1, Math.max(0, fy - j0)), c = Math.min(1, Math.max(0, fz - k0));
    let s = 0, ws = 0, near = -1, nw = 0;
    for (let dk = 0; dk < 2; dk++) for (let dj = 0; dj < 2; dj++) for (let di = 0; di < 2; di++) {
      const v = A[((k0 + dk) * n[1] + j0 + dj) * n[0] + i0 + di], wgt = (di ? a : 1 - a) * (dj ? b : 1 - b) * (dk ? c : 1 - c);
      if (wgt > nw) { nw = wgt; near = v; }
      if (!isNaN(v)) { s += v * wgt; ws += wgt; }
    }
    return isNaN(near) || ws < 1e-6 ? NaN : s / ws;
  };
  return {
    name: D.name || 'Simulation', demo: !!D.demo, lo, hi, hasV, grid: D.grid,
    T: (x, y, z) => sample(T, x, y, z),
    vel: (x, y, z) => hasV ? [sample(U, x, y, z), sample(V, x, y, z), sample(W, x, y, z)] : [0, 0, 0],
    // Cells, for clouds of points: position and temperature
    each(f) { for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) { const t = T[(k * n[1] + j) * n[0] + i]; if (!isNaN(t)) f(o[0] + i * st[0], o[1] + j * st[1], o[2] + k * st[2], t); } }
  };
}

// Thermal colours: blue, cyan, green, yellow, red
const STOPS = [[0.16, 0.32, 1], [0, 0.78, 1], [0.3, 0.88, 0.35], [1, 0.84, 0], [1, 0.22, 0.12]];
export function heat(t, lo, hi) {
  const s = Math.min(1, Math.max(0, (t - lo) / (hi - lo))) * (STOPS.length - 1), i = Math.min(STOPS.length - 2, Math.floor(s)), f = s - i, a = STOPS[i], b = STOPS[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}
export const heatCss = () => `linear-gradient(90deg,${STOPS.map(c => `rgb(${c.map(v => Math.round(v * 255)).join(',')})`).join(',')})`;

// Rigid move plan -> AR floor, as a 4x4 matrix (column major) from plan file coordinates to AR space.
// T: { rot, off } sends [x, -y] of the plan onto [x, z] of AR; floorY: AR height of the floor of the level at altitude z0.
export function planToAr(T, floorY, z0) {
  const c = Math.cos(T.rot), s = Math.sin(T.rot);
  return new Float32Array([c, 0, s, 0, s, 0, -c, 0, 0, 1, 0, 0, T.off[0], floorY - z0, T.off[1], 1]);
}
export const apply = (M, p) => [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]];
// AR point back to the plan file
export function arToPlan(T, floorY, z0, p) {
  const c = Math.cos(T.rot), s = Math.sin(T.rot), dx = p[0] - T.off[0], dz = p[2] - T.off[1];
  return [c * dx + s * dz, -(-s * dx + c * dz), p[1] - floorY + z0];
}
