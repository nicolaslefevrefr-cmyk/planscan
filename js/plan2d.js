// Architect-style drawing of a level, as SVG markup. Coordinates are in pixels: metres times k.
import { bbox, TYPES } from './model.js';
export const fmt = v => { const a = Math.abs(v); return a < 0.995 ? `${Math.round(v * 100)} cm` : `${v.toFixed(2)} m`; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), f = v => v.toFixed(1);
const INK = '#1c2b33', SOFT = '#6f8089', YEL = '#ffc400', SEL = '#0a6cff';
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
  const text = (x, y, s, o = {}) => `<text x="${f(x)}" y="${f(y)}" ${FONT} font-size="${o.z || 12}" font-weight="${o.b || 400}" fill="${o.c || INK}" text-anchor="middle" dominant-baseline="central" ${o.r ? `transform="rotate(${f(o.r)} ${f(x)} ${f(y)})"` : ''} pointer-events="none">${esc(s)}</text>`;
  // Names and areas
  for (const g of rooms) { const [x, y] = g.label, w = (Math.max(...g.pts.map(p => p[0])) - Math.min(...g.pts.map(p => p[0]))) * k; if (w < 46) continue; const z = w < 110 ? 11 : 14, name = g.r.name.length * z * 0.56 > w - 34 ? g.r.name.slice(0, Math.max(2, Math.floor((w - 34) / z / 0.56))) + '.' : g.r.name; out.push(text(x * k, y * k - z * 0.6, name, { z, b: 600 }), text(x * k, y * k + z * 0.75, `${g.area.toFixed(1)} m²`, { z: z - 2, c: SOFT })); }
  // Inside length of each wall; yellow once checked with the tape
  for (const g of rooms) g.edges.forEach((e, i) => {
    const on = sel?.t === 'wall' && sel.id === g.r.id && sel.i === i, n = g.pts.length, m = g.r.measures.find(m => (m.a === i && m.b === (i + 1) % n) || (m.b === i && m.a === (i + 1) % n)), s = e.L.toFixed(2), w = s.length * 6.6 + 8;
    if (on) out.push(`<path d="M${at(e.a, e.u, 0)}L${at(e.a, e.u, e.L)}" stroke="${SEL}" stroke-width="5" stroke-linecap="round"/>`);
    if (!paper) out.push(`<path d="M${at(e.a, e.u, 0, e.n, 0.05)}L${at(e.a, e.u, e.L, e.n, 0.05)}" stroke="transparent" stroke-width="26" fill="none" data-hit="wall" data-id="${g.r.id}" data-i="${i}"/>`);
    const deep = Math.max(...g.pts.map(p => (e.a[0] - p[0]) * e.n[0] + (e.a[1] - p[1]) * e.n[1])) * k; if (e.L * k < w + 6 || (deep < (Math.abs(e.n[0]) > 0.7 ? 96 : 66) && !m && !on)) return; let r = Math.atan2(e.u[1], e.u[0]) * 180 / Math.PI; if (r > 90.5 || r < -89.5) r += 180; const x = (e.a[0] + e.b[0]) / 2 * k - e.n[0] * 12, y = (e.a[1] + e.b[1]) / 2 * k - e.n[1] * 12;
    out.push(`<rect x="${f(x - w / 2)}" y="${f(y - 8)}" width="${f(w)}" height="16" rx="3" fill="${m ? YEL : '#fff'}" opacity="${m ? 1 : 0.85}" transform="rotate(${f(r)} ${f(x)} ${f(y)})" pointer-events="none"/>`, text(x, y, s, { r, z: 11.5, b: m ? 700 : 500, c: on ? SEL : INK }));
  });
  if (!paper) for (const o of Object.values(G.O)) if (o.g.r.level === level) out.push(`<path d="M${at(o.p, o.u, -o.w / 2, o.n, o.hidden ? -0.04 : o.t / 2)}L${at(o.p, o.u, o.w / 2, o.n, o.hidden ? -0.04 : o.t / 2)}" stroke="transparent" stroke-width="${f(Math.max(24, o.t * k))}" data-hit="opening" data-id="${o.g.r.id}" data-oid="${o.q.id}"/>`);
  // Tape measures across the room
  for (const g of rooms) for (const m of g.r.measures) { const n = g.pts.length; if ((m.a + 1) % n === m.b || (m.b + 1) % n === m.a) continue; const a = g.pts[m.a], b = g.pts[m.b], x = (a[0] + b[0]) / 2 * k, y = (a[1] + b[1]) / 2 * k + 26; out.push(`<path d="M${at(a, [0, 0], 0)}L${at(b, [0, 0], 0)}" stroke="${YEL}" stroke-width="2"/><rect x="${f(x - 20)}" y="${f(y - 8)}" width="40" height="16" rx="3" fill="${YEL}"/>`, text(x, y, m.L.toFixed(2), { z: 11.5, b: 700 })); }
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
  return { W, H: h, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${f(W)}" height="${f(h)}" viewBox="0 0 ${f(W)} ${f(h)}"><rect width="100%" height="100%" fill="#fff"/><text x="30" y="36" ${FONT} font-size="20" font-weight="700" fill="${INK}">${esc(P.name)}, ${esc(l.name)}</text><text x="30" y="56" ${FONT} font-size="12" fill="${SOFT}">Inside area ${A.toFixed(1)} m². Lengths in metres, inside faces of walls.</text><g transform="translate(${f(tx)} ${f(ty)})">${drawPlan(G, { k, level, paper: true })}</g><path d="M30 ${f(h - 20)}h${2 * k}M30 ${f(h - 25)}v10M${30 + k} ${f(h - 25)}v10M${30 + 2 * k} ${f(h - 25)}v10" stroke="${INK}" stroke-width="1.5" fill="none"/><text x="${30 + 2 * k + 10}" y="${f(h - 16)}" ${FONT} font-size="12" fill="${INK}">2 m</text><text x="${f(W - 30)}" y="${f(h - 16)}" ${FONT} font-size="11" fill="${SOFT}" text-anchor="end">${n ? `Yellow: checked with a tape measure (${n})` : 'Not checked with a tape measure'}</text></svg>` };
}
