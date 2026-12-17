// Plan file. Walls form a graph: axes at mid-thickness, y upwards.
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
const deg = a => Math.round(a * 1800 / Math.PI) / 10, KIND = { vent: 'fan', ac: 'fan', fan: 'fan', stairs: 'stairs' }, MAT = { radiator: 'steel', heater: 'heater', stove: 'heater', stairs: 'wood' };
// The plan file: geometry only, in metres, for any tool. Described in FORMAT.md.
// levels[].plan (nodes, walls, openings, rooms) and objects[] are also what Thermhouse reads, so it opens the file as it is.
// planscan holds the editable scan, so that PlanScan reopens the same file.
export function toFile(P) {
  const G = layout(P), used = P.levels.filter(l => G.rooms.some(g => g.r.level === l.id)).sort((a, b) => a.z - b.z), z0 = used.length ? used[0].z : 0, objects = [], count = {}, nameOf = (n, own) => own || `${n} ${count[n] = (count[n] || 0) + 1}`, med = l => { const h = G.rooms.filter(g => g.r.level === l.id).map(g => g.h).sort((a, b) => a - b); return h[h.length >> 1]; };
  const levels = used.map((l, li) => {
    const { N, W } = wallGraph(G, l.id), rooms = G.rooms.filter(g => g.r.level === l.id), next = used[li + 1], gap = (a, b) => Math.min(0.6, Math.max(0.05, b.z - a.z - med(a))), cnt = {}, node = i => `n${li}_${i}`, H = next ? Math.max(0.5, next.z - l.z - gap(l, next)) : med(l);
    const plan = { height: r3(H), slab: { on: true, t: li ? r3(gap(used[li - 1], l)) : 0.2 }, nodes: N.map((p, i) => ({ id: node(i), x: p[0], y: r3(-p[1]) })), walls: W.map((w, i) => ({ id: `w${li}_${i}`, name: `Wall ${i + 1}`, a: node(w.a), b: node(w.b), t: r3(w.n > 1 ? w.t : P.ext), outside: w.n < 2, h: null, material: w.n > 1 ? 'plaster' : 'framewall', faces: {} })), openings: [],
      rooms: rooms.map((g, i) => ({ id: `r${li}_${i}`, name: g.r.name, x: r3(g.label[0]), y: r3(-g.label[1]), height: r3(g.h), area: r3(g.area), outline: g.pts.map(p => [r3(p[0]), r3(-p[1])]), floor: null, ceil: null, gain: 0 })), dims: [] };
    const nearest = (c, u, max) => { let b = null; W.forEach((w, i) => { const a = N[w.a], e = N[w.b], L = dist(a, e), v0 = [(e[0] - a[0]) / L, (e[1] - a[1]) / L], v = [c[0] - a[0], c[1] - a[1]], s = dot(v, v0), d = Math.abs(v[0] * v0[1] - v[1] * v0[0]); if (Math.abs(dot(v0, u)) > 0.95 && s > 0 && s < L && d < max && (!b || d < b.d)) b = { i, s, d, L, w, u: v0, t: w.n > 1 ? w.t : P.ext }; }); return b; };
    for (const o of Object.values(G.O)) if (o.g.r.level === l.id && !o.hidden) {
      const b = nearest([o.p[0] + o.n[0] * o.t / 2, o.p[1] + o.n[1] * o.t / 2], o.u, 0.35); if (!b) continue; const type = o.q.type === 'passage' ? 'opening' : o.q.type, nm = { door: 'Door', window: 'Window', opening: 'Passage' }[type], w = Math.min(o.w, b.L - 0.1); cnt[nm] = (cnt[nm] || 0) + 1;
      plan.openings.push({ id: `d${li}_${plan.openings.length}`, type, name: `${nm} ${cnt[nm]}`, wall: `w${li}_${b.i}`, s: r3(Math.min(b.L - w / 2, Math.max(w / 2, b.s))), w: r3(w), h: r3(Math.min(o.h, H - o.sill - 0.02)), sill: r3(o.sill), material: type === 'window' ? 'glass2' : 'door', open: false, flip: 0, faces: {} });
    }
    for (const o of Object.values(G.I)) if (o.g.r.level === l.id) {
      const on = o.q.on, st = o.q.type === 'stairs', kind = KIND[o.q.type] || 'solid'; let c = o.c; if (on === 'wall') { const e = o.g.edges[o.q.i], b = nearest([c[0] + e.n[0] * (o.d / 2 + 0.05), c[1] + e.n[1] * (o.d / 2 + 0.05)], e.u, 0.45); if (b) { const a = N[b.w.a], k = -(b.t / 2 + o.d / 2); c = [a[0] + b.u[0] * b.s + e.n[0] * k, a[1] + b.u[1] * b.s + e.n[1] * k]; } }
      const h = Math.min(o.h, H - 0.02), z = on === 'ceil' ? Math.max(0, H - h - o.q.z) : Math.min(o.z, H - h), dir = on === 'ceil' ? [0, 0, -1] : on === 'floor' && kind === 'fan' && o.q.type === 'vent' ? [0, 0, 1] : [r3(o.f[0]), r3(-o.f[1]), 0];
      objects.push({ id: `e${li}_${objects.length}`, name: nameOf(o.T.name, o.q.name), element: o.q.type, surface: on === 'ceil' ? 'ceiling' : on, level: `l${li}`, room: `r${li}_${rooms.indexOf(o.g)}`, pos: [r3(c[0]), r3(-c[1]), r3(z + h / 2)], size: st ? [r3(o.d), r3(o.w), r3(h)] : [r3(o.w), r3(o.d), r3(h)], rotZ: st ? deg(Math.atan2(-o.f[1], o.f[0])) : deg(Math.atan2(-o.f[0], -o.f[1])), direction: dir, kind, ...(kind === 'fan' ? { el: dir[2] * 90 } : { material: MAT[o.q.type] || 'furniture' }), ...(st ? { link: !!next } : {}) });
    }
    return { id: `l${li}`, name: l.name, z: r3(l.z - z0), height: r3(H), plan };
  });
  const B = levels.flatMap(l => l.plan.nodes), sp = k => B.length ? Math.max(...B.map(n => n[k])) - Math.min(...B.map(n => n[k])) : 4, top = levels[levels.length - 1];
  return { app: 'planscan', format: 3, units: 'm', axes: 'x to the right and y upwards on the plan, z up; angles in degrees, counterclockwise', name: P.name, domain: { mode: 'house', size: [r3(sp('x')), r3(sp('y')), r3(top ? top.z + top.height : 2.5)] }, levels, level: levels[0]?.id, groups: [], objects, planscan: P };
}
