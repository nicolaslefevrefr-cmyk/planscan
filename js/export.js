// Export of the plan as a wall graph, in the project format of Thermaison (wall axes at mid-thickness, y upwards).
import { layout, dist } from './model.js';
const dot = (a, b) => a[0] * b[0] + a[1] * b[1], r3 = v => Math.round(v * 1000) / 1000;

function cluster(values, tol) { // values closer than tol share their mean
  const s = [...values].sort((a, b) => a - b), map = new Map(); let g = [];
  const flush = () => { if (!g.length) return; const m = r3(g.reduce((a, b) => a + b, 0) / g.length); g.forEach(v => map.set(v, m)); g = []; };
  for (const v of s) { if (g.length && v - g[0] > tol) flush(); g.push(v); } flush(); return map;
}
export function wallGraph(G, level) {
  const P = G.P, rooms = G.rooms.filter(g => g.r.level === level), segs = [];
  for (const g of rooms) {
    const lines = g.edges.map(e => { // a room just behind the wall gives its thickness
      let t = P.ext, best = 0.1, shared = false; for (const f of rooms) if (f !== g) for (const q of f.edges) { if (dot(e.n, q.n) > -0.97) continue; const d = dot([q.a[0] - e.a[0], q.a[1] - e.a[1]], e.n), s = [q.a, q.b].map(p => dot([p[0] - e.a[0], p[1] - e.a[1]], e.u)), ov = Math.min(e.L, Math.max(...s)) - Math.max(0, Math.min(...s)); if (d > -0.05 && d < 0.5 && ov > best) { best = ov; t = Math.max(0.04, d); shared = true; } }
      return { e, t, shared, p: [e.a[0] + e.n[0] * t / 2, e.a[1] + e.n[1] * t / 2], q: [e.b[0] + e.n[0] * t / 2, e.b[1] + e.n[1] * t / 2] };
    }), n = lines.length;
    const nodes = lines.map((l, i) => { const k = lines[(i + n - 1) % n], D = k.e.u[0] * l.e.u[1] - k.e.u[1] * l.e.u[0]; if (Math.abs(D) < 0.1) return [(k.q[0] + l.p[0]) / 2, (k.q[1] + l.p[1]) / 2]; const s = ((l.p[0] - k.p[0]) * l.e.u[1] - (l.p[1] - k.p[1]) * l.e.u[0]) / D; return [k.p[0] + k.e.u[0] * s, k.p[1] + k.e.u[1] * s]; });
    lines.forEach((l, i) => segs.push({ a: nodes[i], b: nodes[(i + 1) % n], t: l.t, shared: l.shared, g }));
  }
  const pts = segs.flatMap(s => [s.a, s.b]), mx = cluster(pts.map(p => p[0]), 0.16), my = cluster(pts.map(p => p[1]), 0.16), N = [], node = p => { const q = [mx.get(p[0]), my.get(p[1])]; let i = N.findIndex(m => dist(m, q) < 0.02); if (i < 0) { N.push(q); i = N.length - 1; } return i; };
  let W = segs.map(s => ({ a: node(s.a), b: node(s.b), t: s.t, shared: s.shared })).filter(w => w.a !== w.b);
  for (let again = true; again;) { again = false; for (const w of W) { const a = N[w.a], b = N[w.b], L = dist(a, b), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; const k = N.findIndex((p, i) => { if (i === w.a || i === w.b) return false; const v = [p[0] - a[0], p[1] - a[1]], s = dot(v, u); return s > 0.02 && s < L - 0.02 && Math.abs(v[0] * u[1] - v[1] * u[0]) < 0.03; }); if (k >= 0) { W.push({ ...w, a: k }); w.b = k; again = true; break; } } }
  const seen = new Map(); for (const w of W) { const k = Math.min(w.a, w.b) + '_' + Math.max(w.a, w.b), o = seen.get(k); if (!o) seen.set(k, { ...w, n: 1 }); else { o.n++; o.t = Math.min(o.t, w.t); } }
  return { N, W: [...seen.values()] };
}
export function toThermaison(P) {
  const G = layout(P), used = P.levels.filter(l => G.rooms.some(g => g.r.level === l.id)).sort((a, b) => a.z - b.z), z0 = used.length && used[0].z;
  const levels = used.map((l, li) => {
    const { N, W } = wallGraph(G, l.id), rooms = G.rooms.filter(g => g.r.level === l.id), H = rooms.map(g => g.h).sort((a, b) => a - b);
    const plan = { height: r3(H[H.length >> 1] || 2.5), wall: { t: P.ext, material: 'framewall' }, partition: { t: P.part, material: 'plaster' }, nodes: N.map((p, i) => ({ id: `n${li}_${i}`, x: p[0], y: r3(-p[1]) })), walls: W.map((w, i) => ({ id: `w${li}_${i}`, name: `Wall ${i + 1}`, a: `n${li}_${w.a}`, b: `n${li}_${w.b}`, t: r3(w.n > 1 ? w.t : P.ext), material: w.n > 1 ? 'plaster' : 'framewall', faces: {} })), openings: [], rooms: [], dims: [] }, cnt = {};
    for (const o of Object.values(G.O)) if (o.g.r.level === l.id && !o.hidden) {
      const c = [o.p[0] + o.n[0] * o.t / 2, o.p[1] + o.n[1] * o.t / 2]; let b = null;
      W.forEach((w, i) => { const a = N[w.a], e = N[w.b], L = dist(a, e), u = [(e[0] - a[0]) / L, (e[1] - a[1]) / L], v = [c[0] - a[0], c[1] - a[1]], s = dot(v, u), d = Math.abs(v[0] * u[1] - v[1] * u[0]); if (Math.abs(dot(u, o.u)) > 0.95 && s > 0 && s < L && d < 0.35 && (!b || d < b.d)) b = { i, s, d, L }; });
      if (!b) continue; const type = o.q.type === 'passage' ? 'opening' : o.q.type, nm = { door: 'Door', window: 'Window', opening: 'Passage' }[type], w = Math.min(o.w, b.L - 0.1); cnt[nm] = (cnt[nm] || 0) + 1;
      plan.openings.push({ id: `d${li}_${plan.openings.length}`, type, wall: `w${li}_${b.i}`, s: r3(Math.min(b.L - w / 2, Math.max(w / 2, b.s))), w: r3(w), h: r3(o.h), sill: r3(o.sill), material: type === 'window' ? 'glass2' : 'door', open: false, flip: 0, faces: {}, name: `${nm} ${cnt[nm]}` });
    }
    return { id: `l${li}`, name: l.name, z: r3(l.z - z0), plan };
  });
  return { app: 'thermaison', version: 2, name: P.name, levels, level: levels[0]?.id, plan: levels[0]?.plan, groups: [], objects: [] };
}
