// node tests/model.mjs
import { layout, makeRoom, example, dist, edge, load, clone, removeCorner, splitEdge } from '../js/model.js';
import { toThermhouse } from '../js/export.js';
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', n, x); };
let sd = 3; const rnd = () => { let s = 0; for (let i = 0; i < 12; i++) s += (sd = (sd * 16807) % 2147483647) / 2147483647; return s - 6; };
const truth = [[0, 0], [5, 0], [5, 3], [3, 3], [3, 4.5], [0, 4.5]], P = q => ({ app: 'planscan', rooms: q, levels: [{ id: 'l0', name: 'G', z: 0 }], links: [], ext: 0.25, part: 0.1 });
let e0 = 0, e1 = 0, e3 = 0, sq = 0; const N = 200;
const rms = G => { const p = G.rooms[0].pts; let s = 0; truth.forEach((_, i) => { const j = (i + 1) % 6; s += (dist(p[i], p[j]) - dist(truth[i], truth[j])) ** 2; }); return Math.sqrt(s / 6); };
for (let k = 0; k < N; k++) { const r = makeRoom(truth.map(p => [p[0] * 0.98 + rnd() * 0.025, p[1] * 0.98 + rnd() * 0.025]), { ses: 's', square: false }); e0 += rms(layout(P([r]))); r.square = true; let G = layout(P([r])); e1 += rms(G); sq = Math.max(sq, ...G.rooms[0].edges.map(e => Math.min(Math.abs(e.u[0]), Math.abs(e.u[1])))); r.measures = [{ a: 0, b: 1, L: 5 }, { a: 5, b: 0, L: 4.5 }]; G = layout(P([r])); e3 += rms(G); if (G.rooms[0].err.some(q => Math.abs(q.e) > 0.001)) bad++; }
ok('wall error: scan > squared > 2 tape measures', e0 > e1 && e1 > e3, [e0, e1, e3].map(v => (v / N * 100).toFixed(1) + ' cm').join(' > ')); ok('right angles', sq < 4e-3, sq.toExponential(1));
const c = makeRoom([[0, 0], [4, 0], [4, 3], [0, 3]], { measures: [{ a: 0, b: 1, L: 4.0 }, { a: 2, b: 3, L: 4.04 }] }); ok('opposite walls of different lengths both honoured', layout(P([c])).rooms[0].err.every(q => Math.abs(q.e) < 0.003), layout(P([c])).rooms[0].err.map(q => q.e.toFixed(4)));
const rv = makeRoom([[0, 0], [0, 3], [4, 3], [4, 0]], { openings: [{ id: 'q', type: 'door', i: 0, s: 0.2, w: 0.8, h: 2, sill: 0 }] }), gv = layout(P([rv])); ok('reversed input keeps the door in place', dist(gv.O.q.p, [0, 0.6]) < 1e-6 && gv.O.q.n[0] < -0.99, gv.O.q.p);
const X = example(), G = layout(X); ok('example doors joined', X.links.length === 3, X.links.length); ok('joined doors face each other', X.links.every(l => Math.abs(dist(G.O[l.a[1]].p, G.O[l.b[1]].p) - l.gap) < 1e-6)); ok('areas', Math.abs(G.rooms[0].area - 21.32) < 0.5, G.rooms.map(g => g.area.toFixed(2)));
ok('reload', JSON.stringify(load(clone(X))) === JSON.stringify(X));
const T = toThermhouse(X).file, p = T.levels[0].plan, nd = Object.fromEntries(p.nodes.map(n => [n.id, n])); ok('Thermhouse walls on axis', p.walls.every(w => Math.abs(nd[w.a].x - nd[w.b].x) < 0.002 || Math.abs(nd[w.a].y - nd[w.b].y) < 0.002), p.walls.length + ' walls, ' + p.nodes.length + ' nodes');
ok('faces = rooms (Euler)', p.walls.length - p.nodes.length + 1 === 4, p.walls.length - p.nodes.length + 1); ok('one opening per door', p.openings.length === 8, p.openings.map(o => o.name).join());
const s = clone(X.rooms[0]); splitEdge(X, X.rooms[0], 1); ok('split keeps openings', layout(X).rooms[0].pts.length === 5); removeCorner(X, X.rooms[0], 2); ok('remove corner', X.rooms[0].raw.length === 4);
console.log(bad ? bad + ' failed' : 'all good'); process.exit(bad ? 1 : 0);
