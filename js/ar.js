// Augmented reality session: camera pose, aiming ray, drawing over the camera image, on-screen controls.
import { Scan, median } from './scan.js';
import { TYPES, dist, area, newId } from './model.js';
const $ = s => document.querySelector(s);
export const NAMES = ['Living room', 'Kitchen', 'Bedroom', 'Bathroom', 'Toilet', 'Hall', 'Office', 'Stairs', 'Garage', 'Room'];

export async function support() {
  // A downloaded page (file: or content: address) may claim AR support, but Chrome then refuses to open the session
  if (!window.isSecureContext || !/^https?:$/.test(location.protocol)) return 'https'; if (!navigator.xr) return 'browser';
  try { return await navigator.xr.isSessionSupported('immersive-ar') ? 'ok' : 'device'; } catch { return 'blocked'; }
}
const YEL = [1, 0.77, 0, 1], WHITE = [1, 1, 1, 1], BLUE = [0.25, 0.65, 1, 1], RED = [1, 0.35, 0.25, 1], al = (c, a) => [c[0], c[1], c[2], a];

// onRoom(data) is called for each finished room and returns a short message
export async function startScan({ onRoom, onEnd, fmt }) {
  const root = $('#ar'), session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test', 'dom-overlay'], domOverlay: { root } });
  document.body.classList.add('in-ar');
  const cv = document.createElement('canvas'), gl = cv.getContext('webgl', { xrCompatible: true, alpha: true, antialias: true }); try { await gl.makeXRCompatible?.(); } catch { /* created compatible: the layer below reports a real problem */ }
  session.updateRenderState({ baseLayer: new XRWebGLLayer(session, gl) });
  const ref = await session.requestReferenceSpace('local'), viewer = await session.requestReferenceSpace('viewer'); let hits = null; try { hits = await session.requestHitTestSource({ space: viewer }); } catch { /* handled by the hint below */ }
  const draw = painter(gl), ses = { id: newId('s'), rot: null, done: [] };
  let scan = new Scan(), rays = [], aim = null, lost = 0, started = performance.now(), note = null, naming = false, over = false, vp = null;

  // ---- controls
  const ui = { tip: $('#ar-tip'), sub: $('#ar-sub'), go: $('#ar-go'), undo: $('#ar-undo'), alt: $('#ar-alt'), types: $('#ar-types'), live: $('#ar-live'), warn: $('#ar-warn'), name: $('#ar-name'), labels: $('#ar-labels'), dot: $('#ar-dot') };
  const say = (t, ms = 2600) => { note = { t, until: performance.now() + ms }; }, buzz = p => { try { navigator.vibrate?.(p); } catch { /* optional */ } };
  // The hand moves when it presses: aim with the poses recorded just before
  function steady() {
    const now = performance.now(), R = rays.filter(r => now - r.t > 60 && now - r.t < 420), use = R.length > 3 ? R : rays.slice(-3); if (!use.length) return null;
    const m = k => [0, 1, 2].map(i => median(use.map(r => r[k][i]))), spread = Math.max(...[0, 1, 2].map(i => Math.max(...use.map(r => r.d[i])) - Math.min(...use.map(r => r.d[i])))); return { o: m('o'), d: m('d'), spread };
  }
  const on = {
    go() { if (naming) return; const r = steady(); if (!r || lost) return buzz(60); if (scan.step !== 'floor' && r.spread > 0.06) { buzz([30, 40, 30]); return say('Hold still a moment before pressing'); }
      const a = scan.aim(r.o, r.d), k = scan.capture(a); if (!k) { buzz([30, 40, 30]); return say(scan.step === 'floor' ? 'Keep sweeping the floor' : scan.step === 'height' ? 'Aim straight above the corner you just marked' : scan.step === 'openings' ? (scan.pending ? 'Aim at the opposite corner of the same opening' : 'Aim at a wall of this room') : 'Aim at a corner, on the floor or the ceiling'); }
      buzz(k === 'closed' ? [40, 60, 40] : 25); if (k === 'closed') say(`Room closed, gap of ${fmt(scan.closure)} ${scan.closure > 0.12 ? 'is large: consider Undo' : 'spread over the corners'}`, 4200); if (k === 'height') say(`Ceiling at ${fmt(scan.H)}`); },
    undo() { if (naming) { naming = false; return; } scan.undo(); buzz(15); },
    alt() { if (naming) return; if (scan.step === 'height') scan.skipHeight(); else if (scan.step === 'corners' && scan.corners.length >= 3) { scan.close(null); buzz(25); } else if (scan.step === 'openings') { scan.pending = null; naming = true; } }
  };
  const save = name => {
    const C = scan.corners; if (C.length < 3 || Math.abs(area(C)) < 0.3) return null; const r = { name, corners: C, H: scan.H ?? 2.5, openings: scan.openings, closure: scan.closure, floorY: scan.floorY }; const msg = onRoom(r, ses); ses.done.push({ corners: C.map(p => [p[0] + scan.off[0], p[1] + scan.off[1]]), y: scan.floorY }); return msg;
  };
  const pick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.name) { const msg = save(b.dataset.name); scan = new Scan(null, scan.H); naming = false; started = performance.now(); buzz([30, 50, 30]); say(msg || 'Room saved', 4200); } };
  const type = e => { const b = e.target.closest('button'); if (b) { scan.type = b.dataset.type; } };
  const press = f => e => { e.preventDefault(); f(); }, L = [[ui.go, 'pointerdown', press(on.go)], [ui.undo, 'click', press(on.undo)], [ui.alt, 'click', press(on.alt)], [ui.types, 'click', type], [ui.name, 'click', pick], [$('#ar-exit'), 'click', () => session.end()]]; L.forEach(([el, ev, f]) => el.addEventListener(ev, f));
  ui.name.innerHTML = `<p>Which room is it?</p><div>${NAMES.map(n => `<button data-name="${n}">${n}</button>`).join('')}</div>`;

  ref.addEventListener?.('reset', () => { const kept = ses.done.length; scan = new Scan(null, scan.H); ses.id = newId('s'); ses.rot = null; ses.done = []; naming = false; say(`Position lost${kept ? ', saved rooms are safe' : ''}. Start this room again`, 6000); });
  session.addEventListener('end', () => {
    over = true; let msg = null; if (!naming && scan.step === 'corners' && scan.corners.length >= 3) scan.close(null); if (scan.step === 'openings') msg = save('Room');
    L.forEach(([el, ev, f]) => el.removeEventListener(ev, f)); document.body.classList.remove('in-ar'); ui.labels.textContent = ''; gl.getExtension('WEBGL_lose_context')?.loseContext(); onEnd(msg, ses.done.length);
  });

  // ---- frame loop
  const text = (el, t) => { if (el.textContent !== t) el.textContent = t; }, show = (el, v) => { if (el.hidden === v) el.hidden = !v; };
  function frame(time, f) {
    if (over) return; session.requestAnimationFrame(frame); const layer = session.renderState.baseLayer, pose = f.getViewerPose(ref), now = performance.now(); gl.bindFramebuffer(gl.FRAMEBUFFER, layer.framebuffer); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (!pose || pose.emulatedPosition) { lost ||= now; rays = []; aim = null; hud(now); return; } lost = 0;
    const v = pose.views[0], P = v.projectionMatrix, T = v.transform.matrix, q = layer.getViewport(v); vp = mul(P, v.transform.inverse.matrix);
    // Ray through the exact centre of the screen, whatever the lens offset
    const lx = P[8] / P[0], ly = P[9] / P[5], k = [0, 1, 2].map(i => T[i] * lx + T[4 + i] * ly - T[8 + i]), kl = Math.hypot(...k), o = [T[12], T[13], T[14]], d = k.map(x => x / kl); rays.push({ t: now, o, d }); while (rays.length && now - rays[0].t > 600) rays.shift();
    if (hits && scan.step === 'floor') for (const h of f.getHitTestResults(hits).slice(0, 1)) { const m = h.getPose(ref)?.transform.matrix; if (m && m[5] > 0.96) scan.floorHit(m[13], o[1]); }
    aim = naming ? null : scan.aim(o, d); gl.viewport(q.x, q.y, q.width, q.height); paint(o); hud(now);
  }
  function paint(cam) {
    const D = draw.begin(), y = scan.floorY, C = scan.corners, n = C.length, H = scan.H, tags = [], off = scan.off, at = p => [p[0] + off[0], p[1] + off[1]];
    for (const r of ses.done) r.corners.forEach((c, i) => D.line(c, r.corners[(i + 1) % r.corners.length], r.y, 0.02, al(WHITE, 0.45)));
    const closed = scan.step === 'openings', cur = aim?.kind === 'corner' ? aim.p : null;
    const wall = (a, b, c, solid) => { D.line(a, b, y, 0.025, c); if (H !== null) { D.quad(a, b, y, y + H, al(c, solid ? 0.1 : 0.06)); D.line(a, b, y + H, 0.02, al(c, 0.8)); } const l = dist(a, b); if (l > 0.15) tags.push({ p: [(a[0] + b[0]) / 2, y + Math.min(0.05, l), (a[1] + b[1]) / 2], t: fmt(l), hot: c === YEL }); };
    for (let i = 0; i < (closed ? n : n - 1); i++) wall(at(C[i]), at(C[(i + 1) % n]), WHITE, true); if (n && cur) wall(C[n - 1], aim.close ? C[0] : cur, YEL);
    C.forEach((c, i) => { const p = at(c); D.ring(p, y, i ? 0.035 : 0.06, i ? WHITE : YEL); if (H !== null) D.post(p, y, y + H, cam, al(WHITE, 0.7)); });
    if (cur) { D.ring(cur, aim.y, 0.09, aim.close ? BLUE : YEL); D.ring(cur, aim.y, 0.02, WHITE); if (H !== null) D.post(cur, y, y + H, cam, al(YEL, 0.9)); else D.post(cur, y, y + 2, cam, al(YEL, 0.5)); }
    if (aim?.kind === 'floor') D.ring([cam[0] + rays[rays.length - 1].d[0], cam[2] + rays[rays.length - 1].d[2]], aim.y, 0.3, YEL);
    if (scan.step === 'height') { const c = C[n - 1], h = aim ? Math.max(0.1, Math.min(6, aim.h)) : 2; D.post(c, y, y + h, cam, aim?.ok ? YEL : RED); D.ring(c, y + h, 0.1, aim?.ok ? YEL : RED); }
    if (closed) { const on = (i, s, h) => { const a = at(C[i]), b = at(C[(i + 1) % n]), l = dist(a, b); return [a[0] + (b[0] - a[0]) * s / l, y + h, a[1] + (b[1] - a[1]) * s / l]; }, rect = (i, s0, s1, y0, y1, c) => { const a = on(i, s0, 0), b = on(i, s1, 0); D.quad([a[0], a[2]], [b[0], b[2]], y + y0, y + y1, al(c, 0.35)); D.frame([a[0], a[2]], [b[0], b[2]], y + y0, y + y1, c); };
      for (const q of scan.openings) { const l = dist(C[q.i], C[(q.i + 1) % n]); rect(q.i, q.s * l - q.w / 2, q.s * l + q.w / 2, q.sill, q.sill + q.h, BLUE); tags.push({ p: on(q.i, q.s * l, q.sill + q.h / 2), t: `${TYPES[q.type].name} ${fmt(q.w)} × ${fmt(q.h)}` }); }
      if (aim?.kind === 'wall') { if (scan.pending) { const p = scan.pending; rect(p.i, Math.min(p.s, aim.s), Math.max(p.s, aim.s), scan.type === 'window' ? Math.min(p.y, aim.y) : 0, Math.max(p.y, aim.y), YEL); } else { D.post(on(aim.i, aim.s, 0).filter((_, k) => k !== 1), y, y + (H ?? 2.5), cam, al(YEL, 0.6)); const a = on(aim.i, 0, 0), b = on(aim.i, aim.L, 0); D.line([a[0], a[2]], [b[0], b[2]], y + aim.y, 0.01, al(YEL, 0.6)); } } }
    draw.end(vp); label(tags);
  }
  function label(tags) { // lengths written over the image
    const box = ui.labels; while (box.children.length < tags.length) box.append(document.createElement('span')); const W = innerWidth, Hh = innerHeight;
    [...box.children].forEach((el, i) => { const g = tags[i]; if (!g) { show(el, false); return; } const p = g.p, w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15], x = (vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12]) / w, y = (vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13]) / w, ok = w > 0 && Math.abs(x) < 0.95 && Math.abs(y) < 0.9; show(el, ok); if (ok) { text(el, g.t); el.className = g.hot ? 'hot' : ''; el.style.transform = `translate(${(x + 1) / 2 * W}px,${(1 - y) / 2 * Hh}px) translate(-50%,-50%)`; } });
  }
  function hud(now) {
    const s = scan.step, n = scan.corners.length; let tip, sub = '', live = '', go = 'Mark', alt = '';
    if (s === 'floor') { tip = scan.floorReady ? 'Floor found' : 'Sweep the phone slowly over the floor'; sub = scan.floorReady ? 'Aim at bare floor and confirm' : now - started > 12000 ? 'A lit, textured area works best. Avoid shiny tiles' : 'Keep moving sideways a little'; go = 'Confirm floor'; }
    else if (s === 'height') { tip = 'Tilt up to the same corner, at the ceiling'; sub = 'The pole must reach the ceiling'; go = 'Mark ceiling'; alt = 'Skip'; live = aim ? fmt(aim.h) : ''; }
    else if (s === 'corners') { tip = !n ? 'Aim at a first corner, on the floor' : aim?.close ? 'Back at the first corner' : 'Aim at the next corner along the wall'; sub = !n ? 'Stand within 2 m of it' : n < 3 ? (scan.H !== null ? 'Hidden corner? Aim at it on the ceiling' : '') : 'End by aiming at the first corner again'; go = aim?.close ? 'Close room' : 'Mark corner'; alt = n >= 3 ? 'Close now' : ''; if (aim) live = `± ${fmt(aim.sigma)}${aim.up ? ', on ceiling' : ''}`; if (aim?.sigma > 0.06) sub = 'Too far to be precise: get closer'; }
    else { const nm = TYPES[scan.type].name.toLowerCase(); tip = scan.pending ? `Now its opposite corner` : `Aim at one corner of a ${nm}`; sub = scan.pending ? 'Diagonally across the opening' : scan.openings.length ? `${scan.openings.length} marked` : 'Or finish if there is nothing to add'; go = scan.pending ? 'Mark 2nd corner' : 'Mark 1st corner'; alt = 'Finish room'; }
    const told = note && now < note.until; if (told) sub = note.t; ui.sub.classList.toggle('told', !!told); show(ui.warn, !!lost && now - lost > 400); text(ui.tip, tip); text(ui.sub, sub); text(ui.go, go); text(ui.alt, alt); show(ui.alt, !!alt && !naming); show(ui.types, s === 'openings' && !naming); show(ui.name, naming); show(ui.go, !naming); text(ui.live, live); show(ui.live, !!live && !naming); show(ui.dot, !naming); show(ui.undo, s !== 'floor');
    const cls = !aim ? 'off' : aim.ok === false || aim.sigma > 0.06 ? 'bad' : 'ok'; if (ui.dot.className !== cls) ui.dot.className = cls; ui.go.classList.toggle('ready', !!aim && aim.ok !== false); for (const b of ui.types.children) b.classList.toggle('on', b.dataset.type === scan.type);
  }
  session.requestAnimationFrame(frame); return session;
}

function mul(a, b) { const r = new Float32Array(16); for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) r[c * 4 + i] = a[i] * b[c * 4] + a[4 + i] * b[c * 4 + 1] + a[8 + i] * b[c * 4 + 2] + a[12 + i] * b[c * 4 + 3]; return r; }
// Minimal painter: coloured triangles in world space
function painter(gl) {
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; }, pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec3 p;attribute vec4 c;uniform mat4 m;varying vec4 v;void main(){v=vec4(c.rgb*c.a,c.a);gl_Position=m*vec4(p,1.);}')); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec4 v;void main(){gl_FragColor=v;}')); gl.linkProgram(pr);
  const buf = gl.createBuffer(), lp = gl.getAttribLocation(pr, 'p'), lc = gl.getAttribLocation(pr, 'c'), lm = gl.getUniformLocation(pr, 'm'); let V = [];
  const four = (a, b, c, d, k) => { for (const p of [a, b, c, a, c, d]) V.push(p[0], p[1], p[2], k[0], k[1], k[2], k[3]); };
  const D = {
    quad: (a, b, y0, y1, k) => four([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], k),
    line: (a, b, y, w, k) => { const l = dist(a, b); if (l < 1e-4) return; const x = -(b[1] - a[1]) / l * w / 2, z = (b[0] - a[0]) / l * w / 2; four([a[0] - x, y, a[1] - z], [b[0] - x, y, b[1] - z], [b[0] + x, y, b[1] + z], [a[0] + x, y, a[1] + z], k); },
    post: (p, y0, y1, cam, k) => { const dx = p[0] - cam[0], dz = p[1] - cam[2], l = Math.hypot(dx, dz) || 1, w = 0.004 + 0.003 * l; D.quad([p[0] - dz / l * w, p[1] + dx / l * w], [p[0] + dz / l * w, p[1] - dx / l * w], y0, y1, k); },
    ring: (p, y, r, k) => { for (let i = 0; i < 28; i++) { const a = i / 28 * 6.2832, b = (i + 1) / 28 * 6.2832, q = r * 0.78; four([p[0] + Math.cos(a) * q, y, p[1] + Math.sin(a) * q], [p[0] + Math.cos(b) * q, y, p[1] + Math.sin(b) * q], [p[0] + Math.cos(b) * r, y, p[1] + Math.sin(b) * r], [p[0] + Math.cos(a) * r, y, p[1] + Math.sin(a) * r], k); } },
    frame: (a, b, y0, y1, k) => { const l = dist(a, b) || 1, u = [(b[0] - a[0]) / l * 0.02, (b[1] - a[1]) / l * 0.02], a2 = [a[0] + u[0], a[1] + u[1]], b2 = [b[0] - u[0], b[1] - u[1]]; D.quad(a, a2, y0, y1, k); D.quad(b2, b, y0, y1, k); D.quad(a, b, y0, y0 + 0.02, k); D.quad(a, b, y1 - 0.02, y1, k); }
  };
  return { begin() { V = []; return D; }, end(m) { if (!V.length) return; gl.useProgram(pr); gl.uniformMatrix4fv(lm, false, m); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(lp); gl.vertexAttribPointer(lp, 3, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(lc); gl.vertexAttribPointer(lc, 4, gl.FLOAT, false, 28, 12); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLES, 0, V.length / 7); } };
}
