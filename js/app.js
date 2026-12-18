// Interface: plan view, property sheet, project drawer, storage.
import * as M from './model.js';
import { drawPlan, planSheet, fmt } from './plan2d.js';
import { startScan, startTape, support, NAMES } from './ar.js';
import { toFile } from './export.js';
import { startView } from './view.js';
import { demoResults, makeField } from './field.js';
import { palette } from './icons.js';
import { openHelp } from './help.js';
const $ = s => document.querySelector(s), KEY = 'planscan.project';
function h(tag, p = {}, ...ch) { const e = document.createElement(tag); for (const [k, v] of Object.entries(p)) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); } e.append(...ch.flat(9).filter(c => c !== null && c !== undefined && c !== false)); return e; }

let P = M.newProject(), G, level = 'l0', sel = null, mode = 'select', tape = null, want = null, undo = [], last = '', view = { k: 60, x: 0, y: 0 }, fitted = false, arState = 'checking';
try { const s = localStorage.getItem(KEY); if (s) P = M.load(JSON.parse(s)); } catch { /* unreadable or blocked storage: start empty */ }
level = P.levels[0].id; last = JSON.stringify(P);

// ---------------------------------------------------------------- state changes
function commit(fn) { const before = last; const r = fn?.(); refresh(); const now = JSON.stringify(P); if (now !== before) { undo.push(before); if (undo.length > 60) undo.shift(); last = now; store(); } draw(); sheet(); return r; }
function store() { try { localStorage.setItem(KEY, last); } catch { toast('This browser does not keep data: save the project to a file.'); } }
function refresh() { if (!P.levels.some(l => l.id === level)) level = P.levels[0].id; G = M.layout(P); if (sel && !P.rooms.some(r => r.id === sel.id)) sel = null; if (sel?.t === 'opening' && !G.O[sel.oid]) sel = null; if (sel?.t === 'item' && !G.I[sel.iid]) sel = null; }
function doUndo() { if (!undo.length) return; P = JSON.parse(undo.pop()); last = JSON.stringify(P); store(); sel = null; tape = null; refresh(); draw(); sheet(); drawer(); }
function open(p) { undo.push(last); P = p; last = JSON.stringify(P); store(); sel = null; mode = 'select'; level = P.levels[0].id; refresh(); fit(); draw(); sheet(); drawer(); }
const room = id => P.rooms.find(r => r.id === id), wallMeasure = (r, i) => { const n = r.raw.length, j = (i + 1) % n; return r.measures.find(m => (m.a === i && m.b === j) || (m.a === j && m.b === i)); };
let tt; function toast(t, ms = 4200) { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(tt); tt = setTimeout(() => { e.hidden = true; }, ms); }
// "4.12", "4,12", "412 cm", "412": metres
export function parse(s) { const m = /^\s*(\d+(?:[.,]\d*)?|[.,]\d+)\s*(mm|cm|m)?\s*$/i.exec(s); if (!m) return null; const v = parseFloat(m[1].replace(',', '.')), u = m[2]?.toLowerCase() || (v >= 30 ? 'cm' : 'm'); return v * { m: 1, cm: 0.01, mm: 0.001 }[u]; }

// ---------------------------------------------------------------- plan view
const svg = $('#plan'); let raf = 0;
function draw() { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const i = P.levels.findIndex(l => l.id === level), below = [...P.levels].sort((a, b) => a.z - b.z), g = below[below.findIndex(l => l.id === level) - 1]; svg.innerHTML = `<g transform="translate(${view.x.toFixed(1)} ${view.y.toFixed(1)})">${drawPlan(G, { k: view.k, level, sel, mode, tape, ghost: g?.id })}</g>`; chrome(i); }); }
function fit() { const b = M.bbox(G, level), W = svg.clientWidth, H = svg.clientHeight; if (!b || !W) return; const e = P.ext, k = Math.min((W - 96) / (b[2] - b[0] + 2 * e), (H - 270) / (b[3] - b[1] + 2 * e), 160); view.k = Math.max(8, k); view.x = W / 2 + 10 - (b[0] + b[2]) / 2 * view.k; view.y = (H - 60) / 2 - (b[1] + b[3]) / 2 * view.k; fitted = true; }
function chrome() {
  const empty = !P.rooms.length; $('#empty').hidden = !empty; $('#title').textContent = P.name; $('#undo').disabled = !undo.length; $('#tape').hidden = empty; $('#add').hidden = empty; $('#bar').classList.toggle('three', !empty); $('#tape').classList.toggle('on', mode === 'tape'); $('#fit').hidden = empty;
  const L = $('#levels'); L.hidden = P.levels.length < 2; L.replaceChildren(...[...P.levels].sort((a, b) => a.z - b.z).map(l => h('button', { className: l.id === level ? 'on' : '', onclick: () => { level = l.id; sel = null; fit(); draw(); sheet(); } }, l.name)));
  const tip = mode === 'tape' ? (tape ? 'Now tap the other corner' : 'Tap a wall, or two corners of a room') : mode === 'corners' ? 'Drag a corner, or tap it to remove it' : mode === 'join' ? 'Tap the door on the other side of the wall' : mode === 'put' ? `Tap the place of the ${M.ITEMS[want]?.name.toLowerCase() || want}` : ''; $('#tip').hidden = !tip; $('#tip-text').textContent = tip; $('#tip-x').textContent = mode === 'put' ? 'Cancel' : 'Done';
}
const setMode = m => { mode = m; tape = null; if (m === 'tape' || m === 'put') sel = null; if (m !== 'put') want = null; draw(); sheet(); };

const ptr = new Map(); let g0 = null;
const hit = e => { const t = e.target.closest?.('[data-hit]'); return t ? { t: t.dataset.hit, id: t.dataset.id, i: +t.dataset.i, oid: t.dataset.oid, iid: t.dataset.iid } : null; };
svg.addEventListener('pointerdown', e => { try { svg.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } ptr.set(e.pointerId, [e.clientX, e.clientY]); const q = hit(e);
  if (ptr.size === 1) g0 = { x: e.clientX, y: e.clientY, q, moved: false, act: mode === 'corners' && q?.t === 'corner' ? 'corner' : mode === 'select' && sel?.t === 'room' && q?.id === sel.id && q.t === 'room' ? 'room' : mode === 'select' && q?.t === 'item' && sel?.iid === q.iid ? 'item' : 'pan' }; else g0 = { ...g0, act: 'pinch', moved: true }; });
svg.addEventListener('pointermove', e => {
  const p = ptr.get(e.pointerId); if (!p || !g0) return; const dx = e.clientX - p[0], dy = e.clientY - p[1];
  if (ptr.size >= 2) { const [a, b] = [...ptr.values()], d0 = Math.hypot(a[0] - b[0], a[1] - b[1]), c0 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; ptr.set(e.pointerId, [e.clientX, e.clientY]); const [c, d] = [...ptr.values()], d1 = Math.hypot(c[0] - d[0], c[1] - d[1]), c1 = [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2]; view.x += c1[0] - c0[0]; view.y += c1[1] - c0[1]; zoom(c1, d1 / (d0 || 1)); draw(); return; }
  if (!g0.moved && Math.hypot(e.clientX - g0.x, e.clientY - g0.y) < 7) return; const ox = g0.moved ? dx : e.clientX - g0.x, oy = g0.moved ? dy : e.clientY - g0.y; g0.moved = true; ptr.set(e.pointerId, [e.clientX, e.clientY]);
  if (g0.act === 'pan') { view.x += ox; view.y += oy; } else if (g0.act === 'item') { const o = G.I[g0.q.iid], q = o.q; if (q.on === 'wall') { const e = o.g.edges[q.i]; q.s = Math.min(1, Math.max(0, q.s + (ox * e.u[0] + oy * e.u[1]) / view.k / e.L)); } else { const p = o.g.map.from([o.c[0] + ox / view.k, o.c[1] + oy / view.k]); q.c = p; } refresh(); } else if (g0.act === 'room') { M.moveRooms(P, G, M.linked(P, g0.q.id), ox / view.k, oy / view.k); refresh(); }
  else if (g0.act === 'corner') { const r = room(g0.q.id), g = G.R[r.id]; if (!g0.base) { M.setRaw(r, M.toRaw(G, g, g.pts)); g0.base = true; P.measures = P.measures.filter(m => !(m.a[0] === r.id && m.a[1] === g0.q.i) && !(m.b[0] === r.id && m.b[1] === g0.q.i)); r.measures = r.measures.filter(m => m.a !== g0.q.i && m.b !== g0.q.i); } const c = r.raw[g0.q.i]; c[0] += ox / view.k / g.s; c[1] += oy / view.k / g.s; const sq = r.square; r.square = false; refresh(); r.square = sq; }
  draw();
});
const up = e => {
  if (!ptr.delete(e.pointerId) || !g0) return; if (ptr.size) return; const g = g0; g0 = null; if (e.type === 'pointercancel') { if (g.moved) commit(); return; }
  if (g.moved) { if (g.act === 'room') commit(() => snapRoom(g.q.id)); else if (g.act === 'corner' || g.act === 'item') commit(); else draw(); return; } const bx = svg.getBoundingClientRect(); tap(g.q, [g.x - bx.left, g.y - bx.top]);
};
svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
svg.addEventListener('wheel', e => { e.preventDefault(); zoom([e.clientX, e.clientY], Math.exp(-e.deltaY * 0.0015)); draw(); }, { passive: false });
function zoom(c, f) { const b = svg.getBoundingClientRect(), x = c[0] - b.left, y = c[1] - b.top, k = Math.min(400, Math.max(6, view.k * f)), q = k / view.k; view.x = x - (x - view.x) * q; view.y = y - (y - view.y) * q; view.k = k; }
// A room dropped near another one settles at the thickness of a partition
function snapRoom(id) { const ids = M.linked(P, id); let best = null; for (const a of G.rooms) if (ids.has(a.r.id)) for (const b of G.rooms) if (!ids.has(b.r.id) && b.r.level === a.r.level) for (const e of a.edges) for (const f of b.edges) { const c = e.n[0] * f.n[0] + e.n[1] * f.n[1]; if (c > -0.995) continue; const d = (f.a[0] - e.a[0]) * e.n[0] + (f.a[1] - e.a[1]) * e.n[1], s = [f.a, f.b].map(p => (p[0] - e.a[0]) * e.u[0] + (p[1] - e.a[1]) * e.u[1]); if (Math.min(e.L, Math.max(...s)) - Math.max(0, Math.min(...s)) < 0.2) continue; const m = d - P.part; if (Math.abs(m) < 0.2 && (!best || Math.abs(m) < Math.abs(best.m))) best = { m, n: e.n }; } if (best) M.moveRooms(P, G, ids, best.n[0] * best.m, best.n[1] * best.m); }

const near = ([x, y]) => G.rooms.filter(g => g.r.level === level).flatMap(g => g.pts.map((p, i) => ({ id: g.r.id, i, d: Math.hypot(p[0] * view.k + view.x - x, p[1] * view.k + view.y - y) }))).filter(c => c.d < 24).sort((a, b) => a.d - b.d);
function tap(q, at) {
  if (mode === 'join') { const from = sel; if (q?.t === 'opening' && q.id !== from.id && G.O[q.oid].q.type !== 'window') { mode = 'select'; commit(() => { P.links = P.links.filter(l => l.a[1] !== from.oid && l.b[1] !== from.oid && l.a[1] !== q.oid && l.b[1] !== q.oid); P.links.push({ id: M.newId('j'), a: [q.id, q.oid], b: [from.id, from.oid], gap: P.part }); }); fit(); draw(); toast('Rooms joined by this door.'); } else toast('Tap a door or passage of another room.'); return; }
  if (mode === 'put') { // place an element or an opening by a tap
    const x = (at[0] - view.x) / view.k, y = (at[1] - view.y) / view.k, g = q && G.R[q.id] || G.rooms.find(g => g.r.level === level && M.inside(g.pts, x, y)); if (!g) return toast('Tap inside a room, or on one of its walls.'); const w = M.nearestWall(g, [x, y]), near = w.d * view.k < 26, t = want, T = M.ITEMS[t], r = g.r; if (!T && !near) return toast('Tap on a wall.'); mode = 'select'; want = null;
    if (!T) { const d = M.TYPES[t], id = M.newId('o'); commit(() => { r.openings.push({ id, type: t, i: w.i, s: w.s, w: Math.min(d.w, g.edges[w.i].L * 0.9) / g.s, h: d.h / g.s, sill: d.sill / g.s }); sel = { t: 'opening', id: r.id, oid: id }; }); return; }
    const on = near && T.on.includes('wall') ? 'wall' : T.on.find(k => k !== 'wall') || 'wall', e = g.edges[w.i]; addItem(r, t, on, on === 'wall' ? { i: w.i, s: w.s } : { c: g.map.from([x, y]), f: g.map.ang([-e.n[0], -e.n[1]]) }); return;
  }
  if (mode === 'tape') {
    if (q?.t === 'corner') { // corners of neighbouring rooms overlap on screen: keep all candidates, the second tap decides
      const c = near(at), was = tape; if (!was) { tape = { c }; if (sel) { sel = null; sheet(); } draw(); return; }
      let best = null; for (const u of was.c) for (const v of c) if (u.id === v.id && u.i !== v.i && (!best || u.d + v.d < best.d)) best = { id: u.id, a: u.i, b: v.i, d: u.d + v.d };
      if (best) { const n = room(best.id).raw.length, { id, a, b } = best; tape = null; sel = (a + 1) % n === b ? { t: 'wall', id, i: a } : (b + 1) % n === a ? { t: 'wall', id, i: b } : { t: 'diag', id, a, b }; sheet(true); } else { const same = was.c.some(u => c.some(v => v.id === u.id && v.i === u.i)); tape = null; if (!same) { sel = { t: 'cross', id: was.c[0].id, a: [was.c[0].id, was.c[0].i], b: [c[0].id, c[0].i] }; sheet(true); } }
      draw(); return;
    }
    if (q?.t === 'wall') { sel = { t: 'wall', id: q.id, i: q.i }; tape = null; draw(); sheet(true); reveal(at); return; } if (q?.t === 'opening') { sel = q; draw(); sheet(true); reveal(at); return; } return;
  }
  if (mode === 'corners') { if (q?.t === 'corner') { sel = q; draw(); sheet(); } return; }
  sel = q; draw(); sheet(); reveal(at);
}
// Keep the tapped element visible above the sheet
function reveal([, y]) { const s = $('#sheet'); if (s.hidden || innerWidth >= 760) return; const over = y - (s.getBoundingClientRect().top - 70); if (over > 0) { view.y -= over; draw(); } }

// ---------------------------------------------------------------- property sheet
const field = (label, ...c) => h('label', { className: 'f' }, h('span', {}, label), ...c), btn = (t, f, c = '') => h('button', { className: 'b ' + c, type: 'button', onclick: f }, t), row = (...c) => h('div', { className: 'row' }, c);
const text = (v, f, o = {}) => h('input', { value: v, ...o, onchange: e => f(e.target.value) });
// A length that can be replaced by a tape measure
function tapeField(label, now, scanned, done, set, clear, focus, cam) {
  const i = h('input', { inputMode: 'decimal', placeholder: now.toFixed(3).replace(/0$/, ''), value: done ? now.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') : '', 'aria-label': label, enterKeyHint: 'done' }), warn = h('p', { className: 'warn', hidden: true }); let forced = null;
  const go = () => { const v = parse(i.value); if (v === null || v < 0) { warn.hidden = false; warn.textContent = 'Type a length, for example 4.12 or 412 cm.'; return; } if (scanned > 0.3 && Math.abs(v / scanned - 1) > 0.12 && forced !== v) { forced = v; warn.hidden = false; warn.textContent = `The scan says ${fmt(scanned)}, you typed ${fmt(v)}. Check the value, then press Apply again to keep it.`; return; } set(v); };
  i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } }); if (focus) setTimeout(() => i.focus(), 60);
  return h('div', { className: 'tape' + (done ? ' done' : '') }, h('div', { className: 'th' }, h('span', {}, label), h('b', {}, fmt(now)), done ? h('em', { className: done === 'cam' ? 'cam' : '' }, done === 'cam' ? 'camera' : 'tape') : clear && h('em', { className: 'sc' }, 'scan')), h('div', { className: 'ti' }, i, h('i', {}, 'm'), btn('Apply', go, 'pri'), done && btn('Remove', clear)), cam && btn(done === 'cam' ? 'Measure again with the camera' : 'Measure with the camera', cam, 'wide'), warn);
}
function afterMeasure(before) { const s = G.S.all, d = (s - 1) * 100; if (Math.abs(s - before) > 5e-4) toast(`Scan scale corrected by ${d > 0 ? '+' : ''}${d.toFixed(1)}% from ${G.S.n} measure${G.S.n > 1 ? 's' : ''}.`); }
const setMeasure = (r, a, b, L, x = {}) => { const s = G.S.all; commit(() => { r.measures = r.measures.filter(m => !((m.a === a && m.b === b) || (m.a === b && m.b === a))); if (L) r.measures.push({ id: M.newId('m'), a, b, L, ...x }); }); if (L) afterMeasure(s); };
// Precise measure with the camera, for the wall or the distance on the sheet
async function camera(label, now, set) {
  const st = await support(); if (st !== 'ok') return why(st); const d = $('#cam'); $('#cam-err').hidden = true; d.showModal();
  $('#cam-go').onclick = async () => { const k = $('#cam-ref').value, ref = k === 'own' ? parse($('#cam-len').value) : +k || null; if (k === 'own' && !(ref > 0.3)) { $('#cam-err').hidden = false; return; } const free = $('#cam-free').checked; d.close(); let got = null;
    try { await startTape({ label, ref, free, fmt, onDone(r) { got = r; }, onEnd() { refresh(); draw(); sheet(); if (got && (Math.abs(got.L / now - 1) < 0.12 || confirm(`The camera found ${fmt(got.L)}, the plan says ${fmt(now)}. Is it the right ${label}? OK keeps the new value.`))) set(got.L, { src: 'cam', sd: Math.round(got.sd * 1e4) / 1e4 }); } }); } catch (e) { failed(e); } };
}
const failed = e => { document.body.classList.remove('in-ar'); if (e.name === 'NotSupportedError') return why('refused'); toast(e.name === 'NotAllowedError' ? 'Camera access was refused. Allow it in the Chrome settings of this site.' : `The camera view could not start: ${e.message}`, 7000); };
const addItem = (r, type, on, o) => commit(() => { const q = M.makeItem(type, on, o); r.items.push(q); sel = { t: 'item', id: r.id, iid: q.id }; }), pick = (label, v, opts, f) => field(label, h('select', { onchange: e => commit(() => f(e.target.value)) }, Object.entries(opts).map(([k, n]) => h('option', { value: k, selected: k === (v || '') }, n))));
function sheet(focus = false) {
  const el = $('#sheet'); if (!sel || mode === 'join') { el.hidden = true; el.replaceChildren(); return; } const r = room(sel.id), g = G.R[sel.id], close = h('button', { className: 'x', 'aria-label': 'Close', onclick: () => { sel = null; if (mode === 'corners') mode = 'select'; draw(); sheet(); } }, '×'); let c, title;
  if (sel.t === 'room') {
    title = r.name; c = [field('Name', text(r.name, v => commit(() => { r.name = v.trim() || 'Room'; }), { list: 'names' })), h('p', { className: 'facts' }, `${g.area.toFixed(2)} m², ceiling ${fmt(g.h)}`, r.closure !== null ? `, closing gap ${fmt(r.closure)}` : ''), tapeField('Ceiling height', g.h, r.h * g.s, !!r.hM, v => commit(() => { r.hM = v; }), () => commit(() => { r.hM = null; })),
      field('Level', h('select', { onchange: e => commit(() => { r.level = e.target.value; level = r.level; }) }, P.levels.map(l => h('option', { value: l.id, selected: l.id === r.level }, l.name)))), h('label', { className: 'ck' }, h('input', { type: 'checkbox', checked: r.square, onchange: e => commit(() => { r.square = e.target.checked; }) }), 'Square the walls close to 90°'), g.sq.some(v => !v) ? h('p', { className: 'facts' }, `${g.sq.filter(v => !v).length} wall${g.sq.filter(v => !v).length > 1 ? 's' : ''} kept as scanned, not at a right angle.`) : null,
      row(btn('Edit corners', () => setMode('corners')), btn('Rotate 90°', () => commit(() => M.setRaw(r, M.toRaw(G, g, M.rotate(g.pts, Math.PI / 2, M.centroid(g.pts))))))), row(btn('Back to the scan', () => commit(() => { if (r.scan.length === r.raw.length) { const a = M.centroid(r.scan), b = M.centroid(r.raw); M.setRaw(r, r.scan.map(p => [p[0] + b[0] - a[0], p[1] + b[1] - a[1]])); } else { r.raw = M.clone(r.scan); r.openings = []; r.items = r.items.filter(q => q.c); P.measures = P.measures.filter(m => m.a[0] !== r.id && m.b[0] !== r.id); P.links = P.links.filter(l => l.a[0] !== r.id && l.b[0] !== r.id); } r.measures = []; r.ang = []; })), btn('Delete room', () => { commit(() => M.removeRoom(P, r.id)); toast('Room deleted. Undo brings it back.'); }, 'dng')), h('p', { className: 'hint' }, 'Drag the room on the plan to move it.')];
  } else if (sel.t === 'wall') {
    const i = sel.i, n = r.raw.length, e = g.edges[i], m = wallMeasure(r, i); if (!e) { sel = null; return sheet(); } title = `${r.name}, wall ${i + 1}`;
    const err = g.err.find(q => q.m === m); c = [tapeField('Inside length', m ? m.L : e.L, M.dist(r.raw[i], r.raw[(i + 1) % n]), m ? m.src || 'tape' : false, v => setMeasure(r, i, (i + 1) % n, v), () => setMeasure(r, i, (i + 1) % n, 0), focus, () => camera('wall', e.L, (L, x) => setMeasure(r, i, (i + 1) % n, L, x))), m?.src === 'cam' ? h('p', { className: 'hint' }, `Camera measure, ± ${fmt(m.sd)}. A tape measure would be more precise.`) : null, err && Math.abs(err.e) > 0.01 ? h('p', { className: 'warn' }, `The plan draws ${fmt(e.L)}: this measure disagrees with the others of this room.`) : null,
      pick('Direction of this wall', r.ang?.[i] || '', { '': g.sq[i] ? 'Automatic: right angle' : 'Automatic: kept as scanned', sq: 'Right angle', free: 'As scanned' }, v => { r.ang = Array.from({ length: n }, (_, k) => r.ang?.[k] || ''); r.ang[i] = v; }), h('p', { className: 'lab' }, 'Add on this wall'), row(...Object.entries(M.TYPES).map(([t, d]) => btn(d.name, () => { const id = M.newId('o'), s = g.s; commit(() => { r.openings.push({ id, type: t, i, s: 0.5, w: Math.min(d.w, e.L * 0.9) / s, h: d.h / s, sill: d.sill / s }); sel = { t: 'opening', id: r.id, oid: id }; }); }))), row(...Object.entries(M.ITEMS).filter(([, T]) => T.on.includes('wall')).map(([t, T]) => btn(T.name, () => addItem(r, t, 'wall', { i, s: 0.5 })))), row(btn('Split this wall in two', () => commit(() => { M.splitEdge(P, r, i); sel = { t: 'room', id: r.id }; })))];
  } else if (sel.t === 'diag') { const m = r.measures.find(m => (m.a === sel.a && m.b === sel.b) || (m.a === sel.b && m.b === sel.a)); title = `${r.name}, corner to corner`; c = [tapeField('Distance', m ? m.L : M.dist(g.pts[sel.a], g.pts[sel.b]), M.dist(r.raw[sel.a], r.raw[sel.b]), m ? m.src || 'tape' : false, v => setMeasure(r, sel.a, sel.b, v), () => setMeasure(r, sel.a, sel.b, 0), focus, () => camera('distance', M.dist(g.pts[sel.a], g.pts[sel.b]), (L, x) => setMeasure(r, sel.a, sel.b, L, x)))];
  } else if (sel.t === 'cross') { const { a, b } = sel, same = m => [m.a, m.b].every(q => [a, b].some(k => k[0] === q[0] && k[1] === q[1])), m = P.measures.find(same), p = G.R[a[0]].pts[a[1]], q = G.R[b[0]]?.pts[b[1]]; if (!q) { sel = null; return sheet(); } title = `${r.name} to ${room(b[0]).name}`; const set = (L, x = {}) => commit(() => { P.measures = P.measures.filter(m => !same(m)); if (L) P.measures.push({ id: M.newId('m'), a, b, L, ...x }); }); c = [tapeField('Distance between the two corners', m ? m.L : M.dist(p, q), M.dist(p, q), m ? m.src || 'tape' : false, v => set(v), () => set(0), focus), h('p', { className: 'hint' }, 'Useful through a door, or along a corridor: all the rooms in between share the correction.')];
  } else if (sel.t === 'item') { const o = G.I[sel.iid], q = o.q, T = o.T, len = (l, k, min = 0.02) => field(`${l}, m`, text(q[k].toFixed(2), v => { const x = parse(v); if (x !== null && (x >= min)) commit(() => { q[k] = x; }); else sheet(); }, { inputMode: 'decimal' })); title = `${q.name || T.name}, ${r.name}`;
    c = [field('Name', text(q.name || '', v => commit(() => { q.name = v.trim() || undefined; }), { placeholder: T.name })), T.on.length > 1 ? h('div', { className: 'seg' }, T.on.map(k => h('button', { className: k === q.on ? 'on' : '', onclick: () => k !== q.on && commit(() => M.setSurface(G, q, k)) }, M.SURFACES[k]))) : null, h('div', { className: 'grid' }, len(q.type === 'stairs' ? 'Width of the steps' : 'Width', 'w'), len(q.type === 'stairs' ? 'Length on the floor' : 'Depth', 'd'), q.type === 'stairs' ? null : [len('Height', 'h'), len(q.on === 'ceil' ? 'Gap under the ceiling' : 'Above the floor', 'z', 0)]), q.type === 'stairs' ? h('p', { className: 'hint' }, 'The arrow goes up.') : null,
      row(q.on !== 'wall' && btn('Turn 90°', () => commit(() => { q.f += Math.PI / 2; })), btn('Delete', () => commit(() => { r.items = r.items.filter(x => x !== q); }), 'dng')), h('p', { className: 'hint' }, 'Drag it on the plan to move it.')];
  } else if (sel.t === 'corner') { title = `${r.name}, corner ${sel.i + 1}`; c = [r.raw.length > 3 ? btn('Remove this corner', () => { commit(() => { M.removeCorner(P, r, sel.i); sel = { t: 'room', id: r.id }; }); }, 'dng') : h('p', { className: 'hint' }, 'A room needs at least three corners.')];
  } else {
    const o = G.O[sel.oid], q = o.q, T = M.TYPES[q.type], e = o.g.edges[q.i], dim = (label, k) => tapeField(label, o[k], q[k] * (q.m?.[k] ? 1 : g.s), !!q.m?.[k], v => commit(() => { if (!q.m?.[k]) (q.keep ||= {})[k] = q[k]; q[k] = v; (q.m ||= {})[k] = 1; }), () => commit(() => { q[k] = q.keep?.[k] ?? q[k] / g.s; delete q.m[k]; })), link = P.links.find(l => l.a[1] === q.id || l.b[1] === q.id), other = link && room(link.a[1] === q.id ? link.b[0] : link.a[0]);
    title = `${T.name}, ${r.name}`; c = [h('div', { className: 'seg' }, Object.entries(M.TYPES).map(([t, d]) => h('button', { className: t === q.type ? 'on' : '', onclick: () => commit(() => { q.type = t; }) }, d.name))), dim('Width', 'w'), dim('Height', 'h'), q.type === 'window' ? dim('Sill above floor', 'sill') : null,
      tapeField('From the left corner, seen from inside', o.c - o.w / 2, 0, false, v => commit(() => { q.s = (v + o.w / 2) / e.L; }), null), q.type !== 'window' ? link ? h('div', {}, h('p', { className: 'facts' }, `Joined to ${other?.name}`), tapeField('Wall thickness here', link.gap, 0, false, v => commit(() => { link.gap = Math.min(1, v); }), null), row(btn('Separate the rooms', () => commit(() => { P.links = P.links.filter(l => l !== link); })))) : row(btn('Join to a door of another room', () => { mode = 'join'; draw(); sheet(); })) : null,
      row(q.type === 'door' ? btn('Flip hinges', () => commit(() => { q.hinge = !q.hinge; })) : null, btn('Delete', () => commit(() => M.removeOpening(P, r, q.id)), 'dng'))];
  }
  el.replaceChildren(h('header', {}, h('h2', {}, title), close), h('div', { className: 'body' }, c)); el.hidden = false;
}

// ---------------------------------------------------------------- drawer
function drawer() {
  const all = [...P.rooms.flatMap(r => r.measures.map(m => ({ m, n: r.name, err: G.R[r.id].err }))), ...P.measures.filter(m => room(m.a[0]) && room(m.b[0])).map(m => ({ m, n: `${room(m.a[0]).name} to ${room(m.b[0]).name}`, err: G.R[m.a[0]].err }))], A = G.rooms.reduce((s, g) => s + g.area, 0), sec = (t, ...c) => h('section', {}, h('h3', {}, t), c), len = (label, v, f) => field(label, text(v.toFixed(2), s => { const x = parse(s); if (x !== null) commit(() => f(x)); drawer(); }, { inputMode: 'decimal' }));
  $('#menu .body').replaceChildren(...[
    sec('Project', field('Name', text(P.name, v => commit(() => { P.name = v.trim() || 'My house'; }))), h('p', { className: 'facts' }, `${P.rooms.length} room${P.rooms.length === 1 ? '' : 's'}, ${A.toFixed(1)} m² inside`), row(btn('Open a file', () => $('#file').click()), btn('Save the plan (JSON)', () => P.rooms.length ? down(`${slug()}.json`, JSON.stringify(toFile(P), null, 1), 'application/json') : toast('Nothing to save yet.'), 'pri')), h('p', { className: 'hint' }, 'One file for everything: walls, openings, rooms and elements in metres. PlanScan reopens it, Thermhouse opens it too.'), row(btn('New project', () => { open(M.newProject()); toast('New project. Undo brings the previous one back.'); }), btn('Example', () => { open(M.example()); menu(false); }))),
    sec('Simulation in augmented reality', h('p', { className: 'hint' }, 'Temperatures and air movements over the camera image, in the real rooms. You aim at two corners to lay the plan on the room. Until Thermhouse exports its results, try it with a made-up simulation.'), row(btn('Try with a demo simulation', () => arView(null), 'pri'), btn('Open results', () => $('#res-file').click())), row(btn('Save the demo results (JSON)', () => { const d = demo(); if (d) down(`${slug()}-demo-results.json`, JSON.stringify(d), 'application/json'); })), h('p', { className: 'hint' }, 'The demo file shows the results format, described in RESULTS.md.')),
    sec('How to scan', row(btn('Watch the short animations', () => { menu(false); help('corners'); }))),
    sec('Drawing', row(btn('Image (PNG)', () => png()), btn('Vector (SVG)', () => { const s = planSheet(G, level); s ? down(`${slug()}-plan.svg`, s.svg, 'image/svg+xml') : toast('This level is empty.'); })), h('p', { className: 'hint' }, 'The level on screen, to print or share.')),
    sec('Accuracy', all.length ? [h('p', { className: 'facts' }, `Scale correction: ${((G.S.all - 1) * 100).toFixed(1)}%`), h('ul', {}, all.map(({ m, n, err }) => { const e = err.find(q => q.m === m)?.e || 0; return h('li', {}, h('span', {}, n), h('b', {}, fmt(m.L)), h('small', { className: Math.abs(e) > 0.01 ? 'bad' : '' }, Math.abs(e) > 0.01 ? `plan off by ${fmt(Math.abs(e))}` : `${m.src === 'cam' ? `camera, ± ${fmt(m.sd)}` : 'tape'}, respected`)); }))] : h('p', { className: 'hint' }, 'No tape measure yet. Two long walls per scan, one in each direction, already remove most of the error.')),
    G.loops.length ? sec('Rooms in a loop', h('ul', {}, G.loops.map(({ l, e, n }) => h('li', {}, h('span', {}, `${room(l.a[0]).name} to ${room(l.b[0]).name}`), h('b', {}, fmt(e)), h('small', {}, `gap spread over ${n} rooms`))))) : null,
    sec('Walls and levels', len('Outside wall thickness', P.ext, v => { P.ext = Math.min(1, Math.max(0.02, v)); }), len('Partition thickness', P.part, v => { P.part = Math.min(0.6, Math.max(0.02, v)); }), [...P.levels].sort((a, b) => a.z - b.z).map(l => h('div', { className: 'lv' }, text(l.name, v => commit(() => { l.name = v.trim() || l.name; }), { 'aria-label': 'Level name' }), text(l.z.toFixed(2), v => { const n = /^\s*-/.test(v), x = parse(v.replace(/^\s*-/, '')); if (x !== null) commit(() => { l.z = n ? -x : x; }); drawer(); }, { 'aria-label': 'Floor altitude in metres' }), h('i', {}, 'm'), P.levels.length > 1 && !P.rooms.some(r => r.level === l.id) ? h('button', { className: 'x', 'aria-label': 'Delete level', onclick: () => { commit(() => { P.levels = P.levels.filter(q => q !== l); }); drawer(); } }, '×') : null)), row(btn('Add a level', () => { commit(() => { const z = Math.max(...P.levels.map(l => l.z)) + 2.7; P.levels.push({ id: M.newId('l'), name: `Level ${P.levels.length}`, z }); level = P.levels[P.levels.length - 1].id; }); drawer(); }))),
    sec('Room without scanning', quick())].filter(Boolean));
}
function quick() { const n = text('Room', () => {}, { list: 'names', 'aria-label': 'Name' }), a = text('4.00', () => {}, { inputMode: 'decimal', 'aria-label': 'Width' }), b = text('3.00', () => {}, { inputMode: 'decimal', 'aria-label': 'Depth' }); return [field('Name', n), h('div', { className: 'lv' }, a, h('i', {}, '×'), b, h('i', {}, 'm')), row(btn('Add rectangle', () => { const w = parse(a.value), d = parse(b.value); if (!w || !d) return toast('Type two lengths.'); commit(() => { const B = M.bbox(G, level), x = B ? B[2] + 0.8 : 0, y = B ? B[1] : 0, r = M.makeRoom([[x, y], [x + w, y], [x + w, y + d], [x, y + d]], { name: n.value || 'Room', level }); P.rooms.push(r); sel = { t: 'room', id: r.id }; }); fit(); draw(); menu(false); }))]; }
const menu = v => { if (v) drawer(); $('#menu').classList.toggle('open', v); $('#veil').hidden = !v; $('#menu').inert = !v; };
const slug = () => P.name.normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'plan';
function down(name, data, type) { const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })), a = h('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000); toast(`${name} saved in your downloads.`); }
function png() { const s = planSheet(G, level); if (!s) return toast('This level is empty.'); const im = new Image(), q = Math.min(3, 6000 / Math.max(s.W, s.H)); im.onload = () => { const c = h('canvas', { width: s.W * q, height: s.H * q }); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); c.toBlob(b => down(`${slug()}-plan.png`, b), 'image/png'); }; im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s.svg); }
$('#file').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { open(M.load(JSON.parse(await f.text()))); menu(false); } catch (x) { toast(x instanceof SyntaxError ? 'This file is not valid JSON.' : x.message); } });

// ---------------------------------------------------------------- simulation in AR
const demo = () => { if (!P.rooms.length) { toast('Scan or draw a plan first.'); return null; } try { return demoResults(toFile(P)); } catch (e) { toast(e.message); return null; } };
async function arView(results) {
  if (!P.rooms.length) return toast('Scan or draw a plan first.');
  arState = await support(); if (arState !== 'ok') return why(arState);
  const R = results || demo(); if (!R) return; try { makeField(R); } catch (e) { return toast(e.message, 6000); }
  menu(false); mode = 'select'; sel = null; sheet();
  try { await startView({ plan: toFile(P), results: R, fmt, onEnd() { refresh(); draw(); } }); } catch (e) { failed(e); }
}
$('#res-file').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const d = JSON.parse(await f.text()); makeField(d); arView(d); } catch (x) { toast(x instanceof SyntaxError ? 'This file is not valid JSON.' : x.message, 6000); } });

// ---------------------------------------------------------------- scan
const WHY = { https: ['Open PlanScan from a web address', 'This page is a file opened from the phone. Chrome only allows augmented reality on an https address. Put the file on GitHub Pages and open that address.'], browser: ['Use Chrome on Android', 'This browser has no augmented reality for web pages. Safari on iPhone does not offer it.'], device: ['Augmented reality is not available here', 'Use an Android phone that supports ARCore, with Google Play Services for AR installed.'], refused: ['Chrome refused the augmented reality session', 'Check three things, then try again: in the site settings (icon left of the address), allow Camera and Augmented reality; update Google Play Services for AR in the Play Store; close other tabs using AR.'], blocked: ['Augmented reality is blocked', 'Open PlanScan in its own Chrome tab, not inside another app or page.'] };
const why = k => { const [t, m] = WHY[k]; $('#why-t').textContent = t; $('#why-m').textContent = m; $('#why').showModal(); };
async function scan() {
  arState = await support(); if (arState !== 'ok') return why(arState);
  const start = level; mode = 'select'; want = null; sel = null; sheet(); const before = last, k = () => G.S.fresh, lv = id => P.levels.find(l => l.id === id);
  const base = { level: start, z: lv(start).z, y0: null }, levelAt = y => { if (base.y0 === null) base.y0 = y; const z = base.z + y - base.y0; if (Math.abs(y - base.y0) < 0.6) return { l: lv(base.level) }; const l = P.levels.map(l => [Math.abs(l.z - z), l]).sort((a, b) => a[0] - b[0])[0]; return l[0] < 0.8 && l[1].id !== base.level ? { l: l[1] } : { z }; };
  const stored = pts => { const c = M.centroid(pts), q = k() / G.S.all; return pts.map(p => [p[0] - c[0] + c[0] * q, p[1] - c[1] + c[1] * q]); }; // session units to stored units
  const turn = (p, T) => { const q = M.rotate([p], T.rot)[0]; return [q[0] + T.off[0], q[1] + T.off[1]]; };
  try {
    await startScan({ fmt,
      known(s, sc) { const at = sc.floorY === null ? null : levelAt(sc.floorY).l; return at ? G.rooms.filter(g => g.r.level === at.id).map(g => ({ id: g.r.id, name: g.r.name, h: g.h / k(), pts: g.pts.map(p => p.map(v => v / k())) })) : []; },
      onRoom(d, s) {
        if (!s.T) { const C = M.area(d.corners) < 0 ? [...d.corners].reverse() : d.corners, rot = -M.mainAngle(C), q = M.rotate(C, rot), B = M.bbox(G, level); s.T = { rot, off: B ? [B[2] / k() + 1.2 - Math.min(...q.map(p => p[0])), B[1] / k() - Math.min(...q.map(p => p[1]))] : [-q[0][0], -q[0][1]] }; }
        // A floor much higher or lower than the first one of this scan is another level
        const f = levelAt(d.floorY); let l = f.l, fresh = ''; if (!l) { l = { id: M.newId('l'), name: f.z > base.z ? `Level ${P.levels.length}` : 'Basement', z: Math.round(f.z * 100) / 100 }; P.levels.push(l); fresh = ` on a new level at ${fmt(f.z)}`; }
        const n = P.rooms.filter(r => r.name === d.name || r.name.startsWith(d.name + ' ')).length, r = M.makeRoom(d.corners.map(p => turn(p, s.T)), { name: n ? `${d.name} ${n + 1}` : d.name, level: l.id, ses: s.id, h: d.H, closure: d.closure, openings: d.openings, items: d.items.map(q => q.c ? { ...q, c: turn(q.c, s.T), f: q.f + s.T.rot } : q) });
        M.setRaw(r, stored(r.raw)); r.scan = M.clone(r.raw); P.rooms.push(r); const j = M.autoJoin(P, r); level = l.id; refresh(); store0(); const sk = G.R[r.id].sq.filter(v => !v).length; return `${r.name} saved${fresh}${j.length ? `, joined to ${j.join(' and ')}` : ''}${sk ? `. ${sk} wall${sk > 1 ? 's' : ''} not at a right angle` : ''}`;
      },
      onItems(id, d, s) { const g = G.R[id], r = g.r; for (const q of d.openings) r.openings.push({ ...q, w: q.w * k() / g.s, h: q.h * k() / g.s, sill: q.sill * k() / g.s }); for (const q of d.items) r.items.push(q.c ? { ...q, c: g.map.from(turn(q.c, s.T).map(v => v * k())), f: g.map.ang([Math.cos(q.f + s.T.rot), Math.sin(q.f + s.T.rot)]) } : q); M.autoJoin(P, r); refresh(); store0(); },
      // A corner aimed at again: the others stay, and so do the doors and elements of the two walls
      onCorner(id, i, p, s) { const g = G.R[id], r = g.r, n = g.pts.length, q = turn(p, s.T).map(v => v * k()), pts = g.pts.map((c, j) => j === i ? q : c), on = [...r.openings.map(o => [o, G.O[o.id].p]), ...r.items.filter(o => o.on === 'wall').map(o => [o, G.I[o.id].c])].filter(([o]) => o.i === i || o.i === (i + n - 1) % n); M.setRaw(r, M.toRaw(G, g, g.pts)); r.raw = M.toRaw(G, g, pts); r.scan = M.clone(r.raw); for (const [o, c] of on) { const e = M.edge(pts, o.i); o.s = Math.min(1, Math.max(0, ((c[0] - e.a[0]) * e.u[0] + (c[1] - e.a[1]) * e.u[1]) / e.L)); } refresh(); store0(); },
      onEnd(msg) { const now = JSON.stringify(P); if (now !== before) { undo.push(before); last = now; store(); } refresh(); requestAnimationFrame(() => { fit(); draw(); sheet(); if (P.rooms.length && now !== before && !G.S.n) toast('Now check two long walls: tap Measure. With a tape, or with the camera.', 6000); }); } });
  } catch (e) { failed(e); }
}
const store0 = () => { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch { /* reported at the end of the scan */ } };

// ---------------------------------------------------------------- wiring
$('#names').replaceChildren(...NAMES.map(n => h('option', { value: n })));
$('#scan').onclick = scan; $('#undo').onclick = doUndo; $('#tape').onclick = () => setMode(mode === 'tape' ? 'select' : 'tape'); $('#fit').onclick = () => { fit(); draw(); }; $('#tip-x').onclick = () => { setMode('select'); };
const help = k => openHelp(document.body, k); $('#watch').onclick = () => help('corners');
$('#add').onclick = () => { $('#palette').showModal(); }; $('#pal').innerHTML = palette(); $('#pal').onclick = e => { const b = e.target.closest('button'); if (!b) return; want = b.dataset.v; $('#palette').close(); const w = want; mode = 'put'; setMode('put'); want = w; draw(); }; $('#palette-x').onclick = () => $('#palette').close();

 $('#cam-x').onclick = () => $('#cam').close(); $('#cam-ref').onchange = e => { $('#cam-own').hidden = e.target.value !== 'own'; }; $('#open-menu').onclick = () => menu(true); $('#close-menu').onclick = () => menu(false); $('#veil').onclick = () => menu(false); $('#try').onclick = () => open(M.example()); $('#why-x').onclick = () => $('#why').close(); $('#why-r').onclick = () => { $('#why').close(); menu(true); $('#menu section:last-child').scrollIntoView(); };
addEventListener('keydown', e => { if (e.key === 'Escape') { menu(false); if (mode !== 'select') setMode('select'); } if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !/INPUT/.test(e.target.tagName)) { e.preventDefault(); doUndo(); } });
new ResizeObserver(() => { if (!fitted || !sel) { fit(); draw(); } }).observe(svg);
let prompt = null; addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; $('#install').hidden = false; }); $('#install').onclick = async () => { prompt?.prompt(); await prompt?.userChoice; prompt = null; $('#install').hidden = true; }; addEventListener('appinstalled', () => { $('#install').hidden = true; });
refresh(); fit(); draw();
window.__app = { get P() { return P; }, get G() { return G; }, get view() { return view; } };
