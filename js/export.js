// Export of the plan as a wall graph, in the project format of Thermhouse (file marker: thermaison) (wall axes at mid-thickness, y upwards).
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
// Materials and seals of each level of insulation, with the names used by Thermhouse
export const QUALITY = { high: { name: 'High performance', wall: 'goodwall', window: 'glass3', door: 'door', slab: 'slab', roof: 'roof', leak: 'good' }, standard: { name: 'Standard insulation', wall: 'framewall', window: 'glass2', door: 'door', slab: 'slab', roof: 'roof', leak: 'average' }, old: { name: 'Old house', wall: 'poorwall', window: 'glass1', door: 'dooroldw', slab: 'slabold', roof: 'roofpoor', leak: 'poor' }, bad: { name: 'No insulation, draughty', wall: 'studold', window: 'glass1m', door: 'dooroldw', slab: 'slabold', roof: 'roofold', leak: 'bad' } };
export const GLAZING = { '': 'As the house', glass1m: 'Single, metal frame', glass1: 'Single', glass2: 'Double', glass3: 'Triple' }, SEALS = { '': 'As the house', none: 'Airtight', good: 'Good', average: 'Average', poor: 'Worn', bad: 'Very leaky' };
const deg = a => Math.round(a * 1800 / Math.PI) / 10, SOLID = { kind: 'solid', shape: 'box', material: 'steel', thermal: 'free', T: 55, P: 1000, hMode: 'auto', hVal: 10, T0: null, faces: {} }, FAN = { kind: 'fan', shape: 'box', speed: 1.5, az: 90, el: 0, tempOn: false, T: 16, dpMax: 100 };
const KIND = {
  radiator: q => ({ ...SOLID, thermal: 'temp', T: q.p.T, hMode: 'custom', hVal: 10 }), heater: q => ({ ...SOLID, thermal: 'power', P: q.p.P, material: 'heater' }), stove: q => ({ ...SOLID, thermal: 'power', P: q.p.P, material: 'heater' }), fridge: q => ({ ...SOLID, thermal: 'power', P: q.p.P, material: 'furniture' }), furniture: () => ({ ...SOLID, material: 'furniture' }),
  ac: q => ({ ...FAN, tempOn: true, T: q.p.T, speed: q.p.v, el: -20 }), wvent: q => ({ ...FAN, tempOn: true, T: q.p.T, speed: q.p.v }), cvent: q => ({ ...FAN, tempOn: true, T: q.p.T, speed: q.p.v, el: -90 }), cfan: q => ({ ...FAN, speed: q.p.v, el: -90 }), fan: q => ({ ...FAN, speed: q.p.v }),
  stairs: (q, up) => ({ kind: 'stairs', shape: 'box', material: 'wood', steps: 14, open: false, link: up, detail: 'simple', hMode: 'auto', hVal: 10, faces: {} })
};
// Returns { file, notes }: the Thermhouse project, and what the person should know about it
export function toThermhouse(P) {
  const G = layout(P), Q = QUALITY[P.quality] || QUALITY.standard, notes = [], used = P.levels.filter(l => G.rooms.some(g => g.r.level === l.id)).sort((a, b) => a.z - b.z), z0 = used.length && used[0].z, objects = [], names = {}, name = n => { names[n] = (names[n] || 0) + 1; return `${n} ${names[n]}`; };
  const levels = used.map((l, li) => {
    const { N, W } = wallGraph(G, l.id), rooms = G.rooms.filter(g => g.r.level === l.id), hs = rooms.map(g => g.h).sort((a, b) => a - b), med = hs[hs.length >> 1] || 2.5, next = used[li + 1], cnt = {}, node = i => `n${li}_${i}`;
    // Thermhouse takes the ceiling of a level from the altitude of the next one, less its floor
    const below = used[li - 1], hb = below && G.rooms.filter(g => g.r.level === below.id).map(g => g.h).sort((a, b) => a - b), slab = below ? Math.min(0.6, Math.max(0.05, l.z - below.z - hb[hb.length >> 1])) : 0.2, slabUp = next ? Math.min(0.6, Math.max(0.05, next.z - l.z - med)) : 0, H = next ? Math.max(0.5, next.z - l.z - slabUp) : med;
    if (hs.length && hs[hs.length - 1] - hs[0] > 0.15) notes.push(`${l.name}: ceilings from ${hs[0].toFixed(2)} to ${hs[hs.length - 1].toFixed(2)} m, all set to ${H.toFixed(2)} m.`);
    const plan = { height: r3(H), wall: { t: P.ext, material: Q.wall }, partition: { t: P.part, material: 'plaster' }, slab: { on: true, t: r3(slab), material: li ? 'floor' : Q.slab, faces: {} }, roof: { on: true, t: 0.25, material: Q.roof, faces: {} }, nodes: N.map((p, i) => ({ id: node(i), x: p[0], y: r3(-p[1]) })), walls: W.map((w, i) => ({ id: `w${li}_${i}`, name: `Wall ${i + 1}`, a: node(w.a), b: node(w.b), t: r3(w.n > 1 ? w.t : P.ext), h: null, material: w.n > 1 ? 'plaster' : Q.wall, hMode: 'auto', hVal: 10, faces: {} })), openings: [],
      rooms: rooms.map((g, i) => ({ id: `r${li}_${i}`, name: g.r.name, x: r3(g.label[0]), y: r3(-g.label[1]), floor: g.r.floorT ? { type: 'temp', T: g.r.floorT } : null, ceil: null, gain: 0 })), dims: [] };
    const nearest = (c, u, max) => { let b = null; W.forEach((w, i) => { const a = N[w.a], e = N[w.b], L = dist(a, e), v0 = [(e[0] - a[0]) / L, (e[1] - a[1]) / L], v = [c[0] - a[0], c[1] - a[1]], s = dot(v, v0), d = v[0] * v0[1] - v[1] * v0[0]; if (Math.abs(dot(v0, u)) > 0.95 && s > 0 && s < L && Math.abs(d) < max && (!b || Math.abs(d) < Math.abs(b.d))) b = { i, s, d, L, w, u: v0, t: w.n > 1 ? w.t : P.ext, ext: w.n < 2 }; }); return b; };
    for (const o of Object.values(G.O)) if (o.g.r.level === l.id && !o.hidden) {
      const b = nearest([o.p[0] + o.n[0] * o.t / 2, o.p[1] + o.n[1] * o.t / 2], o.u, 0.35); if (!b) { notes.push(`${o.g.r.name}: one ${o.q.type} could not be placed on a wall.`); continue; }
      let type = o.q.type === 'passage' ? 'opening' : o.q.type; if (type === 'opening' && b.ext) { type = 'door'; notes.push(`${o.g.r.name}: the passage on an outside wall became a closed door, otherwise the house would stay open to the outdoors.`); }
      const nm = { door: 'Door', window: 'Window', opening: 'Passage' }[type], w = Math.min(o.w, b.L - 0.1), seal = o.q.seal || (b.ext ? Q.leak : 'none'); cnt[nm] = (cnt[nm] || 0) + 1;
      plan.openings.push({ id: `d${li}_${plan.openings.length}`, type, wall: `w${li}_${b.i}`, s: r3(Math.min(b.L - w / 2, Math.max(w / 2, b.s))), w: r3(w), h: r3(Math.min(o.h, H - o.sill - 0.02)), sill: r3(o.sill), material: type === 'window' ? o.q.glaz || Q.window : b.ext ? Q.door : 'door', open: !!o.q.open, flip: 0, faces: {}, name: `${nm} ${cnt[nm]}`, ...(type === 'opening' ? {} : { leak: { mode: seal, where: 'frame' } }) });
    }
    for (const o of Object.values(G.I)) if (o.g.r.level === l.id) {
      let c = o.c; const on = o.T.on; if (on === 'wall') { const e = o.g.edges[o.q.i], b = nearest([c[0] + e.n[0] * (o.d / 2 + 0.03 + 0.05), c[1] + e.n[1] * (o.d / 2 + 0.03 + 0.05)], e.u, 0.45); if (b) { const a = N[b.w.a], k = -(b.t / 2 + o.d / 2 + (o.T.p.v ? 0.01 : 0.05)); c = [a[0] + b.u[0] * b.s + e.n[0] * k, a[1] + b.u[1] * b.s + e.n[1] * k]; } }
      const h = Math.min(o.h, H - 0.05), z = on === 'ceil' ? Math.max(0, H - h - o.q.z) : Math.min(o.z, H - h), st = o.q.type === 'stairs'; if (st && !next) notes.push(`${o.g.r.name}: the stairs lead to no scanned level.`);
      objects.push({ ...KIND[o.q.type](o.q, !!next), id: `e${li}_${objects.length}`, name: name(o.T.name), level: `l${li}`, pos: [r3(c[0]), r3(-c[1]), r3(z + h / 2)], rotZ: st ? deg(Math.atan2(-o.f[1], o.f[0])) : deg(Math.atan2(-o.f[0], -o.f[1])), axis: 'z', size: st ? [r3(o.d), r3(o.w), r3(h)] : [r3(o.w), r3(o.d), r3(h)] });
    }
    if (next && !Object.values(G.I).some(o => o.q.type === 'stairs' && o.g.r.level === l.id)) notes.push(`No stairs from ${l.name} to ${next.name}: no air will pass between them.`);
    return { id: `l${li}`, name: l.name, z: r3(l.z - z0), plan };
  });
  const B = levels.flatMap(l => l.plan.nodes), sp = k => B.length ? Math.max(...B.map(n => n[k])) - Math.min(...B.map(n => n[k])) : 4;
  return { file: { app: 'thermaison', version: 2, name: P.name, T0: 20, env: {}, domain: { mode: 'house', size: [r3(sp('x')), r3(sp('y')), 2.5] }, levels, level: levels[0]?.id, groups: [], objects, mesh: { level: 'medium' }, solver: {} }, notes };
}
