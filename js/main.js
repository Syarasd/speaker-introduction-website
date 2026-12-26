// The page: words, scrolling, the player, and handing all of it to the live picture.
import { NAME } from './wordmark.js';
import { WORLDS, clamp, mix, smooth } from './worlds.js';
import { Swell } from './type.js';
import { Sound, TRACKS } from './sound.js';

const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
const html = document.documentElement, body = document.body, calm = matchMedia('(prefers-reduced-motion: reduce)');
const topEl = $('.top'), themeEl = $('meta[name=theme-color]'), canvas = $('#gl'), plate = $('#plate'), plateIn = $('#plateIn'), dusk = $('#dusk'), wall = $('#wall'), leaves = $('#leaves');
html.classList.add('js'); $('#mark path').setAttribute('d', NAME.d);

const sound = new Sound(), L = { w: 0, h: 0 };
const scenes = $$('.scene').map((el, i) => ({ el, i, id: el.id, name: el.dataset.name, copy: $('.copy', el), extra: $$('.pin > .hint, .pin > footer', el), world: WORLDS[el.id], see: -1 }));
scenes.forEach((s) => { s.el.style.setProperty('--fg', s.world.ink); s.el.style.setProperty('--bg', s.world.bot); });
const last = scenes.length - 1, by = Object.fromEntries(scenes.map((s) => [s.id, s]));
let show = null, dirty = true, y = scrollY, then = 0, jump = null, current = -1, intro = -1;

/* ---------- words ---------- */
wall.innerHTML = '<span class="w1">Round</span><span class="w2">for a</span><span class="w3">reason</span>';
const paint = $$('span', wall).map((el) => new Swell(el, { rest: 300, gain: 560, speed: 1000 })), heads = scenes.slice(1).map((s) => { s.swell = new Swell($('h2', s.el), { rest: 300, gain: 430 }); return s.swell; });

/* ---------- what can be turned, pressed and slid ---------- */
// Values that glide to where they are told to be.
const glide = { cube: 0, one: 0, age: 0, power: 1, hover: 0, press: 0, metal: 1, cloth: 1, discs: 1 }, aim = { ...glide }, PACE = { cube: 3.6, one: 7, age: 7, power: 6, hover: 14, press: 9, metal: 7, cloth: 7, discs: 7 };
let key = [9, 9], solo = 'all', spin = 0, spinV = 0, drag = null;

const pick = (box, attr, fn) => { const bs = $$('button', box); bs.forEach((b) => b.addEventListener('click', () => { bs.forEach((o) => o.setAttribute('aria-pressed', o === b)); fn(b.dataset[attr]); dirty = true; })); };
pick($('#bands'), 'band', (v) => { solo = v; aim.metal = v === 'all' || v === 'high' ? 1 : 0; aim.cloth = v === 'all' || v === 'mid' ? 1 : 0; aim.discs = v === 'all' || v === 'low' ? 1 : 0; if (!sound.want) sound.play(); label(); });
pick($('#discs'), 'discs', (v) => { aim.one = v === '1' ? 1 : 0; });
pick($('#shapes'), 'shape', (v) => { aim.cube = v === 'box' ? 1 : 0; chart?.pick(v); });
const dial = $('#dial'), dialOut = $('#dialOut'), age = $('#age');
dial.addEventListener('input', () => sound.volume(dial.value / 100));
age.addEventListener('input', () => { aim.age = age.value / 100; const n = Math.round(age.value / 10); age.setAttribute('aria-valuetext', n === 0 ? 'New' : n === 1 ? 'One year' : n + ' years'); dirty = true; });

/* ---------- the player ---------- */
const player = $('#player'), playB = $('#play'), songEl = $('#song'), stateEl = $('#state'), arc = $('.arc', player);
let begun = false;
const press = (name) => { const K = { play: [0, 0], prev: [-0.345, 0], next: [0.345, 0], power: [0, -0.355], repeat: [0, 0.335] }[name]; key = K; glide.press = aim.press = 1; setTimeout(() => { aim.press = 0; dirty = true; }, 90); dirty = true; };
const act = {
  play() { press('play'); wake(); sound.toggle(); }, prev() { press('prev'); wake(); sound.next(-1); }, next() { press('next'); wake(); sound.next(1); },
  repeat() { press('repeat'); sound.repeat = !sound.repeat; label(); },
  power() { press('power'); if (aim.power) { aim.power = 0; sound.pause(); } else aim.power = 1; label(); },
};
const wake = () => { aim.power = 1; begun = true; };
$('#play').onclick = act.play; $('#prev').onclick = act.prev; $('#next').onclick = act.next;
const songs = $('#songs'); songs.innerHTML = TRACKS.map((t, i) => `<li><button type="button" data-i="${i}">${t.title} <i>0:${String(Math.round(t.len)).padStart(2, '0')}</i></button></li>`).join('');
$$('button', songs).forEach((b) => b.addEventListener('click', () => { const i = +b.dataset.i; wake(); if (i === sound.i) sound.toggle(); else sound.go(i); }));

const SPOTS = { play: 'Play', prev: 'Previous track', next: 'Next track', repeat: 'Repeat this track', power: 'Turn the speaker off' };
const spots = Object.fromEntries([['room', ['prev', 'play', 'next']], ['touch', ['power', 'prev', 'play', 'next', 'repeat']], ['evening', ['prev', 'play', 'next']]].map(([id, names]) => [id, names.map((n) => {
  const b = document.createElement('button'); b.type = 'button'; b.dataset.key = n; b.setAttribute('aria-label', SPOTS[n]); b.onclick = act[n];
  b.onpointerenter = b.onfocus = () => { key = { play: [0, 0], prev: [-0.345, 0], next: [0.345, 0], power: [0, -0.355], repeat: [0, 0.335] }[n]; aim.hover = 1; dirty = true; }; b.onpointerleave = b.onblur = () => { aim.hover = 0; dirty = true; };
  $('#spots' + id[0].toUpperCase() + id.slice(1)).append(b); return b;
})]));

function label() {
  const on = !!sound.want, only = by.inside.near ? { high: 'Metal only', mid: 'Cloth only', low: 'Discs only' }[solo] : null;
  player.classList.toggle('playing', on); playB.setAttribute('aria-label', on ? 'Pause' : 'Play'); songEl.textContent = sound.track.title;
  const text = sound.failed ? 'Did not load. Press play to retry' : sound.waiting ? 'Loading' : on ? only || (sound.repeat ? 'On repeat' : 'Playing') : !aim.power ? 'Switched off' : begun ? 'Paused' : 'Press play';
  if (stateEl.textContent !== text) stateEl.textContent = text;
  arc.style.strokeDasharray = `${(sound.vol * 100).toFixed(1)} 200`; const v = Math.round(sound.vol * 100); if (+dial.value !== v) dial.value = v; dialOut.textContent = v; dial.setAttribute('aria-valuetext', v + ' percent');
  $$('button', songs).forEach((b, i) => (i === sound.i && on ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
  for (const b of $$('.spots button')) { const n = b.dataset.key; if (n === 'play') b.setAttribute('aria-label', on ? 'Pause' : 'Play'); if (n === 'repeat') b.setAttribute('aria-pressed', sound.repeat); if (n === 'power') b.setAttribute('aria-label', aim.power ? 'Turn the speaker off' : 'Turn the speaker on'); }
  dirty = true;
}
sound.listeners.push(label);

/* ---------- how loud each voice is, `ago` seconds in the past ---------- */
// When nothing plays, the chapters about sound still need one: a slow, silent heartbeat.
const PULSE = 2.3; let demo = 0, demoGoal = 0;
const hush = (b, at) => { if (at < 0) return 0; const t = at % PULSE, hit = (d, a, k) => (t < d ? 0 : a * Math.min(1, (t - d) / 0.035) * Math.exp(-(t - d) * k)); return b === 0 ? hit(0.10, 0.85, 4.6) : b === 1 ? hit(0.10, 0.30, 3) + hit(0.72, 0.62, 2.4) : hit(0.72, 0.30, 7) + hit(1.18, 0.55, 5) + hit(1.52, 0.42, 6); };
const gains = [1, 1, 1];
const level = (b, ago = 0) => {
  let v = sound.level(b, ago); if (demo > 0.002) v += hush(b, now - ago) * demo * (1 - (sound.fade || 0));
  if (intro >= 0) { const t = now - intro - ago; if (t > 0) v += Math.min(1, t / 0.09) * Math.exp(-t * 2.1) * 0.95; }
  return Math.min(1, v * gains[b]);
};

/* ---------- layout ---------- */
function measure() {
  const c = canvas.getBoundingClientRect(); L.w = Math.round(c.width); L.h = Math.round(c.height); L.vh = $('.pin').offsetHeight; L.side = topEl.offsetLeft; L.tall = L.w / L.h < 0.9; html.classList.toggle('short', L.tall && L.vh < 720);
  L.sq = clamp((1.62 - L.w / L.h) / 0.35);       // 1 on a nearly square screen, where the words need the speaker to step aside
  L.k = L.tall ? Math.min(L.w * 1.6, L.vh * 0.74) : Math.min(L.h, L.w * mix(0.66, 0.60, L.sq));
  const z = plateIn.style.transform; plateIn.style.transform = 'none'; const p = plateIn.getBoundingClientRect(); plateIn.style.transform = z; L.s = p.width / 2000; L.ox = p.left; L.oy = p.top;
  chart?.draw(); for (const s of scenes) { s.top = s.el.offsetTop; s.len = Math.max(1, s.el.offsetHeight - L.vh); }
  [...paint, ...heads].forEach((h) => h.measure());
  // The stretch of screen that each chapter's words leave free above them.
  const lid = topEl.offsetTop + topEl.offsetHeight; L.free = Object.fromEntries(scenes.map((s) => [s.id, { y0: lid + (s.id === 'shape' ? 26 : 2), y1: s.copy.offsetTop }])); show?.resize(L); dirty = true;
}
const locate = (v) => { let i = last; while (i > 0 && v < scenes[i].top) i--; const s = scenes[i], d = v - s.top; return d <= s.len || i === last ? { i, u: clamp(d / s.len), t: 0 } : { i, u: 1, t: clamp((d - s.len) / L.vh) }; };
// How present a chapter's words are at scroll position v.
const presence = (s, v) => (html.classList.contains('flat') ? 1 : v < s.top ? (s.i ? smooth(0.60, 0.94, 1 - (s.top - v) / L.vh) : 1) : v <= s.top + s.len || s.i === last ? 1 : 1 - smooth(0.02, 0.32, (v - s.top - s.len) / L.vh));

/* ---------- moving between chapters ---------- */
const nav = $('#stitch'); nav.innerHTML = scenes.map((s) => `<a href="#${s.id}"><span>${s.name}</span></a>`).join(''); const links = $$('a', nav);
const landing = (s) => s.top + (s.i === 0 ? 0 : s.id === 'cloth' ? 0 : s.len * 0.12);
// A jump is a wave: the next world spreads from the speaker instead of rushing through everything in between.
function go(id, quick) {
  const s = by[id]; if (!s) return; const at = locate(y), from = at.t > 0.5 ? scenes[at.i + 1].id : scenes[at.i].id;
  if (show && !calm.matches && !quick && from !== id) jump = { a: from, from: { ...show.state }, b: id, t: 0 };
  scrollTo({ top: landing(s), behavior: 'instant' }); y = scrollY; dirty = true;
}
document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="#"]'); if (!a) return; const id = a.getAttribute('href').slice(1); if (!by[id]) return; e.preventDefault(); go(id); try { history.replaceState(null, '', '#' + id); } catch {} if (a.classList.contains('skip')) { const h = $('h2', by[id].el); h.tabIndex = -1; h.focus({ preventScroll: true }); } });
addEventListener('hashchange', () => go(location.hash.slice(1)));
// Tabbing into a chapter that is not on screen brings it on screen.
document.addEventListener('focusin', (e) => { const el = e.target.closest('.scene'); if (!el || !e.target.matches(':focus-visible')) return; const s = by[el.id]; if (presence(s, scrollY) < 0.99) go(s.id); });

/* ---------- hands on the speaker ---------- */
const at = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const over = (x, y2) => show && Math.hypot(x - show.center.x, (y2 - show.center.y + show.scale * 0.12)) < show.scale * 1.22;
const here = () => { const p = locate(y); return p.t < 0.02 && !jump ? scenes[p.i].id : ''; };
let lastA = 0;
canvas.addEventListener('pointermove', (e) => {
  if (!show) return; const [x, v] = at(e), id = here();
  if (drag) return; let c = '';
  if ((id === 'room' || id === 'evening') && over(x, v)) c = 'grab'; else if (id === 'touch') { const r = show.ringAt(x, v); if (r && r.r > 0.43 && r.r < 0.64) c = 'grab'; }
  body.classList.toggle('grab', !!c);
});
canvas.addEventListener('pointerdown', (e) => {
  if (!show || (e.button && e.pointerType === 'mouse')) return; const [x, v] = at(e), id = here();
  if ((id === 'room' || id === 'evening') && over(x, v)) { drag = { kind: 'turn', x, t: performance.now() }; spinV = 0; }
  else if (id === 'touch') { const r = show.ringAt(x, v); if (r && r.r > 0.42 && r.r < 0.66) { drag = { kind: 'dial' }; lastA = r.a; turnDial(r.a); } }
  else if (id === 'shape') { const p = show.poolAt(x, v); if (p) { show.pond.drop(p.x, p.z); body.classList.add('dropped'); dirty = true; } }
  if (drag) { canvas.setPointerCapture(e.pointerId); body.classList.add('grabbing'); }
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return; const [x, v] = at(e);
  if (drag.kind === 'turn') { const n = performance.now(), dx = (x - drag.x) / (show.scale * 1.05); spin += dx; spinV = mix(spinV, dx / Math.max(0.008, (n - drag.t) / 1000), 0.35); drag.x = x; drag.t = n; }
  else { const r = show.ringAt(x, v); if (r) turnDial(r.a); } dirty = true;
});
// A finger on the ring turns it instead of scrolling the page.
canvas.addEventListener('touchstart', (e) => { if (!show || here() !== 'touch') return; const t = e.touches[0], [x, v] = at(t), r = show.ringAt(x, v); if (r && r.r > 0.42 && r.r < 0.66) e.preventDefault(); }, { passive: false });
const turnDial = (a) => { if (Math.abs(a - lastA) > 0.5) a = lastA > 0.5 ? 1 : 0; lastA = a; if (!aim.power) wake(); sound.volume(a); };
for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { if (!drag) return; if (performance.now() - drag.t > 90) spinV = 0; drag = null; body.classList.remove('grabbing'); });

/* ---------- every frame ---------- */
let now = 0, plateSeen = '', ink = '', restT = 0, wasLate = false;
function frame(ms) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, Math.max(0.001, (ms - then) / 1000)); then = ms; now += dt; step(dt, true);
}
export function step(dt, real) {
  const goal = scrollY, still = calm.matches; y += (goal - y) * (still ? 1 : 1 - Math.exp(-dt * 8.5)); if (Math.abs(goal - y) < 0.4) y = goal;
  const moving = y !== goal; sound.tick(dt); const p = locate(y); if (still) { p.i = p.t > 0.5 ? p.i + 1 : p.i; if (p.t > 0) p.u = p.t > 0.5 ? 0 : 1; p.t = 0; }
  const A = scenes[p.i], B = p.t > 0 ? scenes[p.i + 1] : null, lead = p.t > 0.5 ? B : A;
  if (jump) { jump.t += dt / 1.15; if (jump.t >= 1) jump = null; dirty = true; }

  /* values that glide */
  let gliding = false; for (const k in glide) { const d = aim[k] - glide[k]; if (Math.abs(d) < 0.0015) glide[k] = aim[k]; else { glide[k] += d * (1 - Math.exp(-dt * PACE[k])); gliding = true; } }
  if (!drag) { if (Math.abs(spinV) > 0.02) { spin += spinV * dt; spinV *= Math.exp(-dt * 2.6); gliding = true; } if (!(lead.id === 'room' || lead.id === 'evening') || p.t > 0.1) { const home = Math.round(spin / (Math.PI * 2)) * Math.PI * 2; if (Math.abs(home - spin) > 1e-3) { spin += (home - spin) * (1 - Math.exp(-dt * 5)); spinV = 0; gliding = true; } else spin = home; } }
  const inside = by.inside, near = !jump && (lead === inside); if (near !== !!inside.near) { inside.near = near; label(); }
  const mute = near ? 1 : 0; gains[0] = mix(1, glide.discs, mute); gains[1] = mix(1, glide.cloth, mute); gains[2] = mix(1, glide.metal, mute);
  demoGoal = !still && aim.power && !sound.want && ['inside', 'balance', 'shape'].includes(lead.id) ? 1 : 0; demo += (demoGoal - demo) * (1 - Math.exp(-dt * 3)); if (demo < 0.002 && !demoGoal) demo = 0;
  if (intro >= 0 && now - intro > 4) intro = -1;
  const low = level(0), mid = level(1), high = level(2), loud = sound.fade > 0.001 || demo > 0 || intro >= 0;
  sound.set({ solo: near ? solo : 'all', dim: show?.state?.flood || 0, box: lead.id === 'shape' ? glide.cube : 0, kick: lead.id === 'balance' ? glide.one * low : 0 });

  /* words */
  for (const s of scenes) {
    let v = jump ? (jump.b === s.id ? smooth(0.55, 0.95, jump.t) : 0) : Math.min(presence(s, y), presence(s, goal)); if (s.id === 'cloth' && show && v > 0 && show.state) v *= jump ? 1 : lead === s && !B ? show.state.words : B && A === s ? 0 : 1;
    v = Math.round(v * 200) / 200; if (v !== s.see) { s.see = v; for (const el of [s.copy, ...s.extra]) { if (!el) continue; el.style.opacity = v; el.toggleAttribute('data-off', v <= 0.5); } if (spots[s.id]) spots[s.id].forEach((b) => { b.style.pointerEvents = v > 0.98 ? '' : 'none'; }); }
  }
  const late = A.id === 'shape' && (p.u > 0.5 || p.t > 0); if (late !== wasLate) { wasLate = late; body.classList.toggle('late', late); }
  const c = show ? show.center : { x: L.ox + 1001.86 * L.s, y: L.oy + 740.47 * L.s };
  if (!still) { if (A.id === 'room' && !jump) paint.forEach((h) => (loud ? h.update(c.x, c.y, level) : h.rested())); for (const s of scenes) if (s.swell) { if (s.see > 0.05 && loud) s.swell.update(c.x, c.y, level); else s.swell.rested(); } }

  /* the things that are always there */
  // The logo and the chapter thread change colour when the wavefront reaches them.
  const lit = (px, py) => { if (!show || !show.front) return lead.world.ink; const f = show.front; if ((show.state.flood || 0) > 0.42) return WORLDS.room.ink; return WORLDS[f.done >= 0.999 || (f.done > 0 && Math.hypot(px - c.x, py - c.y) < f.r) ? f.b : f.a].ink; };
  const i1 = lit(L.side + 74, 44), i2 = lit(L.w - 36, L.vh / 2), tone = i1 + i2 + lead.id; if (tone !== ink) { ink = tone; topEl.style.color = i1; nav.style.color = i2; themeEl.content = lead.world.top; }
  if (lead.i !== current) { current = lead.i; links.forEach((a, i) => (i === current ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'))); }
  const ca = jump ? jump.a : A.id, cb = jump ? jump.b : B?.id, ct = jump ? jump.t : p.t, pa = WORLDS[ca].plate, pb = cb && WORLDS[cb].plate;
  const need = pa || pb ? 'on' : 'off', dk = pa === 'dusk' ? (pb === 'noon' ? 1 - ct : 1) : pb === 'dusk' ? (pa === 'noon' ? ct : 1) : 0, seen = need + dk.toFixed(3);
  if (show && seen !== plateSeen) { plateSeen = seen; plate.style.visibility = need === 'on' ? 'visible' : 'hidden'; dusk.style.opacity = dk; wall.style.opacity = leaves.style.opacity = 1 - dk; plate.style.setProperty('--noon', 1 - dk); }

  /* the picture */
  if (!show) return; const wet = lead.id === 'shape' && show.pond.alive;
  if (!(dirty || moving || loud || gliding || wet || drag)) { restT = 0; return; }
  show.spin = spin;
  const cut = jump ? { a: jump.a, from: jump.from, b: jump.b, ub: locate(y).u, t: smooth(0, 1, jump.t) * 0.999 } : { a: A.id, ua: still ? 0.3 : p.u, b: B?.id, ub: 0, t: p.t };
  show.draw(cut, { low, mid, high, power: glide.power, light: 1, cube: glide.cube * (lead.id === 'shape' || (B && B.id === 'shape') || A.id === 'shape' ? 1 : 0), vol: sound.vol, key: [...key, glide.hover, glide.press], age: glide.age, one: glide.one, hum: sound.fade || 0, level }, now, dt);
  plateIn.style.transform = A.id === 'room' && !jump ? `scale(${(1 + 0.05 * (B ? 1 : p.u)).toFixed(4)})` : '';
  if (spots[lead.id] && !B && !jump) { const k = show.keySpots(); for (const b of spots[lead.id]) { const q = k[b.dataset.key]; b.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px)`; } }
  if (real && restT++ > 3) show.pace(dt * 1000); dirty = false;
}

/* ---------- start ---------- */
export const app = { get show() { return show; }, sound, glide, aim, L, by, scenes, measure, go, settle() { y = scrollY; jump = null; Object.assign(glide, aim); demo = demoGoal; dirty = true; }, touch() { dirty = true; }, get y() { return y; }, get now() { return now; }, set now(v) { now = v; } };
let chart = null, small = matchMedia('(max-width: 820px), (pointer: coarse)').matches;
label(); measure(); let rs = 0; addEventListener('resize', () => { cancelAnimationFrame(rs); rs = requestAnimationFrame(() => { if (small && innerWidth === L.w && Math.abs(innerHeight - L.h) < 130 && L.vh === $('.pin').offsetHeight) return; measure(); }); }); addEventListener('scroll', () => { dirty = true; }, { passive: true }); document.fonts?.ready.then(measure); document.fonts?.load('300 40px Savate').then(measure).catch(() => {});
if (location.hash && by[location.hash.slice(1)]) requestAnimationFrame(() => go(location.hash.slice(1), true));
requestAnimationFrame((t) => { then = t; requestAnimationFrame(frame); });

(async () => {
  try {
    const m = await import('./show.js'); await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
    const s = new m.Show(canvas, small); s.resize(L); await s.ready(); show = s; dirty = true;
    html.classList.add('live'); setTimeout(() => { if (!calm.matches && scrollY < 40) intro = now; }, 900);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); flat(); });
  } catch (e) { console.warn(e); flat(); }
})();
// No WebGL: the photo stays, and every chapter stands on its own colour.
function flat() { show = null; html.classList.remove('live'); html.classList.add('flat'); plate.style.visibility = 'visible'; for (const s of scenes) s.see = -1; measure(); }
import('./chart.js').then((m) => { chart = m.build($('#chart')); measure(); }).catch(() => {});
