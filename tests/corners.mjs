// node tests/corners.mjs: corners found from noisy samples of the walls, furniture ignored
import { Walls, rigid } from '../js/corners.js';
let bad = 0; const ok = (n, c, x = '') => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', n, x); };
let sd = 9; const rnd = () => { let s = 0; for (let i = 0; i < 12; i++) s += (sd = (sd * 16807) % 2147483647) / 2147483647; return s - 6; };
const room = [[0, 0], [5, 0], [5, 3], [2, 3], [2, 4.5], [0, 4.5]], W = new Walls(), see = (a, b, from, to, n) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], m = [-u[1], u[0]]; for (let i = 0; i < n; i++) { const s = L * (from + (to - from) * (i + 0.5) / n), e = rnd() * 0.012, t = rnd() * 0.08; W.add(a[0] + u[0] * s + m[0] * e, a[1] + u[1] * s + m[1] * e, m[0] + t * u[0], m[1] + t * u[1], 1); } };
room.forEach((a, i) => see(a, room[(i + 1) % 6], 0.1, i === 2 ? 0.75 : 0.9, 30)); see([3.5, 1.8], [4.1, 1.8], 0, 1, 10); // a wall seen only in part, and the side of a fridge
const C = W.update(), err = room.map(p => Math.min(...C.map(c => Math.hypot(c.p[0] - p[0], c.p[1] - p[1]))));
ok('six corners found', err.every(e => e < 0.03) && C.length === 6, err.map(e => (e * 100).toFixed(1) + ' cm').join(' ') + ` | ${W.list.length} walls, ${C.length} corners`);
const A = [[0, 0], [4, 0], [4, 3]], t = 0.3, B = A.map(p => [p[0] * Math.cos(t) - p[1] * Math.sin(t) + 1, p[0] * Math.sin(t) + p[1] * Math.cos(t) - 2]), T = rigid(A, B); ok('rigid fit', Math.abs(T.rot - t) < 1e-9 && Math.abs(T.off[0] - 1) < 1e-9 && Math.abs(T.off[1] + 2) < 1e-9);
console.log(bad ? bad + ' failed' : 'all good'); process.exit(bad ? 1 : 0);
