// Architect-style drawing of a level, as SVG markup. Coordinates are in pixels: metres times k.
import { bbox, TYPES } from './model.js';
export const fmt = v => { const a = Math.abs(v); return a < 0.995 ? `${Math.round(v * 100)} cm` : `${v.toFixed(2)} m`; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), f = v => v.toFixed(1);
const INK = '#1c2b33', SOFT = '#6f8089', YEL = '#ffc400', CAM = '#a9d3ff', SEL = '#0a6cff';
const FONT = `font-family="system-ui,-apple-system,Roboto,'Segoe UI',sans-serif"`;

export function drawPlan(G, { k, level, sel = null, mode = 'select', tape = null, ghost = null, paper = false }) {
  const P = G.P, rooms = G.rooms.filter(g => g.r.level === level), out = [], path = p => 'M' + p.map(q => `${f(q[0] * k)} ${f(q[1] * k)}`).join('L') + 'Z', at = (p, u, s, n = [0, 0], d = 0) => `${f((p[0] + u[0] * s + n[0] * d) * k)} ${f((p[1] + u[1] * s + n[1] * d) * k)}`;
  if (ghost) for (const g of G.rooms) if (g.r.level === ghost) out.push(`<path d="${path(g.pts)}" fill="none" stroke="#b9c6cb" stroke-width="1.5" stroke-dasharray="5 4"/>`);
  // Walls: each room outline thickened outwards, then the inside painted
  for (const g of rooms) out.push(`<path d="${path(g.pts)}" fill="${INK}" stroke="${INK}" stroke-width="${f(2 * P.ext * k)}" stroke-linejoin="miter" stroke-miterlimit="6"/>`);
  for (const g of rooms) { const on = sel?.t === 'room' && sel.id === g.r.id; out.push(`<path d="${path(g.pts)}" fill="${on ? '#e6f0ff' : '#fff'}" data-hit="room" data-id="${g.r.id}"/>`); }
  // Doors, windows and passages
  for (const o of Object.values(G.O)) {
    if (o.g.r.level !== level || o.hidden) continue; const on = sel?.t === 'opening' && (sel.oid === o.q.id || sel.oid === o.twin?.q.id), c = on ? SEL : INK, a = -o.w / 2, b = o.w / 2, t = o.t, e = 0.6 / k, type = o.q.type, q = (s, d) => at(o.p, o.u, s, o.n, d);
    out.push(`<path d="M${q(a, -e)}L${q(b, -e)}L${q(b, t + e)}L${q(a, t + e)}Z" fill="${on ? '#e6f0ff' : '#fff'}"/><path d="M${q(a, 0)}L${q(a, t)}M${q(b, 0)}L${q(b, t)}" stroke="${c}" stroke-width="1.5"/>`);
    if (type === 'window') out.push(`<path d="M${q(a, 0)}L${q(b, 0)}M${q(a, t)}L${q(b, t)}" stroke="${c}" stroke-width="1"/><path d="M${q(a, t / 2)}L${q(b, t / 2)}" stroke="${c}" stroke-width="2"/>`);
    else if (type === 'door') { const h = o.q.hinge ? b : a, s = o.q.hinge ? a : b, sw = o.u[0] * o.n[1] - o.u[1] * o.n[0] > 0 ? 0 : 1; out.push(`<path d="M${q(h, 0)}L${q(h, -o.w)}" stroke="${c}" stroke-width="2"/><path d="M${q(h, -o.w)}A${f(o.w * k)} ${f(o.w * k)} 0 0 ${o.q.hinge ? sw : 1 - sw} ${q(s, 0)}" fill="none" stroke="${c}" stroke-width="1" opacity=".65"/>`); }
    else out.push(`<path d="M${q(a, 0)}L${q(b, 0)}M${q(a, t)}L${q(b, t)}" stroke="${c}" stroke-width="1" stroke-dasharray="4 3"/>`);
  }
  // Elements placed in the rooms
  for (const o of Object.values(G.I)) {
    if (o.g.r.level !== level) continue; const on = sel?.t === 'item' && sel.iid === o.q.id, c = on ? SEL : o.T.c, u = [-o.f[1], o.f[0]], K = (a, b) => `${f((o.c[0] + u[0] * a * o.w / 2 + o.f[0] * b * o.d / 2) * k)} ${f((o.c[1] + u[1] * a * o.w / 2 + o.f[1] * b * o.d / 2) * k)}`, box = `M${K(-1, -1)}L${K(1, -1)}L${K(1, 1)}L${K(-1, 1)}Z`, t = o.q.type;
    out.push(`<path d="${box}" fill="${c}" fill-opacity="${o.q.on === 'ceil' ? 0.06 : 0.16}" stroke="${c}" stroke-width="${on ? 2.5 : 1.5}" ${o.q.on === 'ceil' ? 'stroke-dasharray="4 3"' : ''}/>`);
    if (t === 'stairs') { let d = ''; for (let i = 1; i < 10; i++) d += `M${K(-1, -1 + i / 5)}L${K(1, -1 + i / 5)}`; out.push(`<path d="${d}" stroke="${c}" stroke-width="1" opacity=".6"/><path d="M${K(0, -0.9)}L${K(0, 0.9)}M${K(-0.3, 0.75)}L${K(0, 0.9)}L${K(0.3, 0.75)}" stroke="${c}" stroke-width="1.5" fill="none"/>`); }
    else if (o.q.on === 'ceil') out.push(`<path d="M${K(-1, -1)}L${K(1, 1)}M${K(1, -1)}L${K(-1, 1)}" stroke="${c}" stroke-width="1"/>`);
    else if (o.q.on === 'wall' && ['vent', 'ac', 'fan'].includes(t)) { const a = (s, e) => `${f((o.c[0] + u[0] * s + o.f[0] * e) * k)} ${f((o.c[1] + u[1] * s + o.f[1] * e) * k)}`, e = o.d / 2; for (const s of [-o.w / 4, o.w / 4]) out.push(`<path d="M${a(s, e + 0.04)}L${a(s, e + 0.3)}M${a(s - 0.06, e + 0.22)}L${a(s, e + 0.3)}L${a(s + 0.06, e + 0.22)}" stroke="${c}" stroke-width="1.3" fill="none"/>`); }
    if (!paper) out.push(`<path d="${box}" fill="transparent" stroke="transparent" stroke-width="${f(Math.max(0, 26 - Math.min(o.w, o.d) * k))}" data-hit="item" data-id="${o.g.r.id}" data-iid="${o.q.id}"/>`);
  }
  const text = (x, y, s, o = {}) => `<text x="${f(x)}" y="${f(y)}" ${FONT} font-size="${o.z || 12}" font-weight="${o.b || 400}" fill="${o.c || INK}" text-anchor="middle" dominant-baseline="central" ${o.r ? `transform="rotate(${f(o.r)} ${f(x)} ${f(y)})"` : ''} pointer-events="none"${o.halo ? ' stroke="#fff" stroke-width="4" stroke-linejoin="round" paint-order="stroke"' : ''}>${esc(s)}</text>`;
  // Names and areas
  for (const o of Object.values(G.I)) if (o.g.r.level === level) { const n = o.q.name || o.T.name, W = (Math.abs(o.f[1]) * o.w + Math.abs(o.f[0]) * o.d) * k; if (W < n.length * 5.6 + 4 && sel?.iid !== o.q.id) continue; if (Math.abs(o.c[0] - o.g.label[0]) * k < 45 && Math.abs(o.c[1] - o.g.label[1]) * k < 24) continue; const y = o.c[1] * k + (Math.abs(o.f[1]) * o.d + Math.abs(o.f[0]) * o.w) * k / 2, thin = (Math.abs(o.f[1]) * o.d + Math.abs(o.f[0]) * o.w) * k < 18; out.push(text(o.c[0] * k, thin ? y + 8 : o.c[1] * k, n, { z: 10.5, c: o.T.c, b: 600 })); }
  for (const g of rooms) { const [x, y] = g.label, w = (Math.max(...g.pts.map(p => p[0])) - Math.min(...g.pts.map(p => p[0]))) * k; if (w < 46) continue; const z = w < 110 ? 11 : 14, name = g.r.name.length * z * 0.56 > w - 34 ? g.r.name.slice(0, Math.max(2, Math.floor((w - 34) / z / 0.56))) + '.' : g.r.name; out.push(text(x * k, y * k - z * 0.6, name, { z, b: 600, halo: 1 }), text(x * k, y * k + z * 0.75, `${g.area.toFixed(1)} m²`, { z: z - 2, c: SOFT, halo: 1 })); }
  // Inside length of each wall; yellow once checked with the tape
  for (const g of rooms) g.edges.forEach((e, i) => {
    const on = sel?.t === 'wall' && sel.id === g.r.id && sel.i === i, n = g.pts.length, m = g.r.measures.find(m => (m.a === i && m.b === (i + 1) % n) || (m.b === i && m.a === (i + 1) % n)), s = e.L.toFixed(2), w = s.length * 6.6 + 8;
    if (on) out.push(`<path d="M${at(e.a, e.u, 0)}L${at(e.a, e.u, e.L)}" stroke="${SEL}" stroke-width="5" stroke-linecap="round"/>`);
    if (!paper) out.push(`<path d="M${at(e.a, e.u, 0, e.n, -9 / k)}L${at(e.a, e.u, e.L, e.n, -9 / k)}" stroke="transparent" stroke-width="26" fill="none" data-hit="wall" data-id="${g.r.id}" data-i="${i}"/>`);
    const deep = Math.max(...g.pts.map(p => (e.a[0] - p[0]) * e.n[0] + (e.a[1] - p[1]) * e.n[1])) * k; if (e.L * k < w + 6 || (deep < (Math.abs(e.n[0]) > 0.7 ? 96 : 66) && !m && !on)) return; let r = Math.atan2(e.u[1], e.u[0]) * 180 / Math.PI; if (r > 90.5 || r < -89.5) r += 180; const x = (e.a[0] + e.b[0]) / 2 * k - e.n[0] * 12, y = (e.a[1] + e.b[1]) / 2 * k - e.n[1] * 12;
    out.push(`<rect x="${f(x - w / 2)}" y="${f(y - 8)}" width="${f(w)}" height="16" rx="3" fill="${m ? (m.src === 'cam' ? CAM : YEL) : '#fff'}" opacity="${m ? 1 : 0.85}" transform="rotate(${f(r)} ${f(x)} ${f(y)})" pointer-events="none"/>`, text(x, y, s, { r, z: 11.5, b: m ? 700 : 500, c: on ? SEL : INK }));
  });
  if (!paper) for (const o of Object.values(G.O)) if (o.g.r.level === level) out.push(`<path d="M${at(o.p, o.u, -o.w / 2, o.n, o.hidden ? -0.04 : o.t / 2)}L${at(o.p, o.u, o.w / 2, o.n, o.hidden ? -0.04 : o.t / 2)}" stroke="transparent" stroke-width="${f(Math.max(24, o.t * k))}" data-hit="opening" data-id="${o.g.r.id}" data-oid="${o.q.id}"/>`);
  // Corners that are not right angles
  for (const g of rooms) g.pts.forEach((p, i) => { const a = g.angles[i], r = Math.round(a); if ([90, 180, 270].includes(r)) return; const e = g.edges[i], q = g.edges[(i + g.pts.length - 1) % g.pts.length]; if (Math.min(e.L, q.L) * k < 44) return; const v = [-e.n[0] - q.n[0], -e.n[1] - q.n[1]], l = Math.hypot(...v) || 1, x = p[0] * k + v[0] / l * 30, y = p[1] * k + v[1] / l * 30; out.push(text(x, y, `${r}°`, { z: 11, c: '#8a4b00', b: 600 })); });
  // Tape measures across the room
  for (const g of rooms) for (const m of g.r.measures) { const n = g.pts.length; if ((m.a + 1) % n === m.b || (m.b + 1) % n === m.a) continue; const a = g.pts[m.a], b = g.pts[m.b], x = (a[0] + b[0]) / 2 * k, y = (a[1] + b[1]) / 2 * k + 26; out.push(`<path d="M${at(a, [0, 0], 0)}L${at(b, [0, 0], 0)}" stroke="${m.src === 'cam' ? CAM : YEL}" stroke-width="2"/><rect x="${f(x - 20)}" y="${f(y - 8)}" width="40" height="16" rx="3" fill="${m.src === 'cam' ? CAM : YEL}"/>`, text(x, y, m.L.toFixed(2), { z: 11.5, b: 700 })); }
  for (const m of P.measures || []) { const A = G.R[m.a[0]], B = G.R[m.b[0]]; if (!A || !B || A.r.level !== level || !A.pts[m.a[1]] || !B.pts[m.b[1]]) continue; const a = A.pts[m.a[1]], b = B.pts[m.b[1]], x = (a[0] + b[0]) / 2 * k, y = (a[1] + b[1]) / 2 * k; out.push(`<path d="M${at(a, [0, 0], 0)}L${at(b, [0, 0], 0)}" stroke="${YEL}" stroke-width="2" stroke-dasharray="7 4"/><rect x="${f(x - 20)}" y="${f(y - 8)}" width="40" height="16" rx="3" fill="${YEL}"/>`, text(x, y, m.L.toFixed(2), { z: 11.5, b: 700 })); }
  // Corner handles
  if (mode === 'tape' || mode === 'corners') for (const g of rooms) { if (mode === 'corners' && sel?.id !== g.r.id) continue; g.pts.forEach((p, i) => { const on = (tape?.c.some(c => c.id === g.r.id && c.i === i)) || (sel?.t === 'corner' && sel.id === g.r.id && sel.i === i); const x = f((p[0]) * k), y = f((p[1]) * k); out.push(`<circle cx="${x}" cy="${y}" r="22" fill="transparent" data-hit="corner" data-id="${g.r.id}" data-i="${i}"/><circle cx="${x}" cy="${y}" r="7" fill="${on ? SEL : YEL}" stroke="${INK}" stroke-width="1.5" pointer-events="none"/>`); }); }
  // Overall dimensions, outside walls included
  const B = bbox(G, level); if (B) { const x0 = (B[0] - P.ext) * k, x1 = (B[2] + P.ext) * k, y0 = (B[1] - P.ext) * k, y1 = (B[3] + P.ext) * k, y = y1 + 22, x = x0 - 22, ln = d => `<path d="${d}" stroke="${SOFT}" stroke-width="1" fill="none"/>`;
    out.push(ln(`M${f(x0)} ${f(y)}H${f(x1)}M${f(x0)} ${f(y - 5)}v10M${f(x1)} ${f(y - 5)}v10M${f(x)} ${f(y0)}V${f(y1)}M${f(x - 5)} ${f(y0)}h10M${f(x - 5)} ${f(y1)}h10`), text((x0 + x1) / 2, y + 11, ((x1 - x0) / k).toFixed(2), { z: 11.5, c: SOFT }), text(x - 11, (y0 + y1) / 2, ((y1 - y0) / k).toFixed(2), { z: 11.5, c: SOFT, r: -90 })); }
  return out.join('');
}
// Stand-alone sheet: title, total area, scale bar
export function planSheet(G, level, k = 90) {
  const B = bbox(G, level); if (!B) return null; const P = G.P, m = 70, w = (B[2] - B[0] + 2 * P.ext) * k + 2 * m, h = (B[3] - B[1] + 2 * P.ext) * k + 2 * m + 60, W = Math.max(w, 420), tx = -(B[0] - P.ext) * k + m + (W - w) / 2, ty = -(B[1] - P.ext) * k + m + 20, l = P.levels.find(q => q.id === level), A = G.rooms.filter(g => g.r.level === level).reduce((s, g) => s + g.area, 0), n = G.S.n;
  return { W, H: h, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${f(W)}" height="${f(h)}" viewBox="0 0 ${f(W)} ${f(h)}"><rect width="100%" height="100%" fill="#fff"/><text x="30" y="36" ${FONT} font-size="20" font-weight="700" fill="${INK}">${esc(P.name)}, ${esc(l.name)}</text><text x="30" y="56" ${FONT} font-size="12" fill="${SOFT}">Inside area ${A.toFixed(1)} m². Lengths in metres, inside faces of walls.</text><g transform="translate(${f(tx)} ${f(ty)})">${drawPlan(G, { k, level, paper: true })}</g><path d="M30 ${f(h - 20)}h${2 * k}M30 ${f(h - 25)}v10M${30 + k} ${f(h - 25)}v10M${30 + 2 * k} ${f(h - 25)}v10" stroke="${INK}" stroke-width="1.5" fill="none"/><text x="${30 + 2 * k + 10}" y="${f(h - 16)}" ${FONT} font-size="12" fill="${INK}">2 m</text><text x="${f(W - 30)}" y="${f(h - 16)}" ${FONT} font-size="11" fill="${SOFT}" text-anchor="end">${n ? `Coloured lengths: measured on site (${n})` : 'Lengths from the scan only'}</text></svg>` };
}
