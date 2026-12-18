import { example } from '../js/model.js';
import { toFile } from '../js/export.js';
import { demoResults, makeField, roomsOf, planToAr, apply, arToPlan } from '../js/field.js';
import { rigid } from '../js/corners.js';
const ok = (c, m) => { if (!c) { console.log('FAIL', m); process.exitCode = 1; } };
const F = toFile(example()), D = demoResults(F), f = makeField(JSON.parse(JSON.stringify(D)));
ok(f.hi > f.lo + 2, 'range'); ok(isNaN(f.T(-3, 3, 1)), 'outside is empty'); ok(!isNaN(f.T(2.5, -2, 1.2)), 'inside has a value');
const rad = F.objects.find(o => o.element === 'radiator'); ok(f.T(rad.pos[0] + 0.15, rad.pos[1], 1.5) > f.T(2.6, -2, 1.5) + 0.5, 'warm above the radiator'); ok(f.vel(rad.pos[0] + 0.15, rad.pos[1], 1.2)[2] > 0.1, 'rising air');
ok(f.T(2.6, -2, 2.3) > f.T(2.6, -2, 0.2), 'warm under the ceiling');
// alignment round trip: corners aimed in AR give back the plan
const R = roomsOf(F), C = R[0].outline.slice(0, 3), T0 = { rot: 0.8, off: [1.5, -2] }, M = planToAr(T0, -1.3, 0), A = C.map(p => { const w = apply(M, [p[0], p[1], 0]); return [w[0], w[2]]; });
const T = rigid(C.map(p => [p[0], -p[1]]), A); ok(Math.abs(T.rot - 0.8) < 1e-6 && Math.hypot(T.off[0] - 1.5, T.off[1] + 2) < 1e-6, 'rigid alignment');
const w = apply(M, [3, -1, 1.2]), b = arToPlan(T, -1.3, 0, w); ok(Math.hypot(b[0] - 3, b[1] + 1, b[2] - 1.2) < 1e-6, 'AR to plan');
let bad = null; try { makeField({ kind: 'results', grid: { size: [2, 2, 2], step: [1, 1, 1], origin: [0, 0, 0] }, T: [1] }); } catch (e) { bad = e.message; } ok(bad, 'size checked');
if (!process.exitCode) console.log('all good');
