/* ==========================================================================
   SEC 03 選ばれる理由 #reason — whip-pan (owner: H1)
   Desktop/tablet: the four panels sit on a horizontal dolly track that whips to
   the next panel by itself while it is on screen; the tabs jump, the button
   pauses, and touching a demo holds the current panel. Scrolling is never
   captured. Every panel carries a hands-on demo:
     board  — storyboard wiped into the finished shot (click a cut to replay)
     crop   — 9:16 / 1:1 / 16:9 reframe over one shot (drag / buttons)
     grade  — LOG ⇄ graded wipe (drag / range input)
     gen    — a still dissolves into the AI-generated clip (noise dissolve, pointer reveals)
   Mobile: stacked; each panel whips in sideways once as it enters.
   ========================================================================== */
import { qs, qsa, clamp, lerp } from '../core.js';

/* ---------- demos ---------- */
function boardDemo(el, ctx) {
  // the real storyboard of an award-winning short, wiped halfway into the finished shot
  const { gsap, reduced } = ctx;
  const cuts = qsa('.board__cut', el);
  const rest = (cut) => parseFloat(cut.style.getPropertyValue('--rest')) || 50;
  const set = (cut, v) => cut.style.setProperty('--w', `${v}%`);
  cuts.forEach((c) => set(c, rest(c)));
  if (reduced || !gsap) return { activate() {}, deactivate() {} };
  const running = new Map();
  const play = (cut, delay = 0) => {
    const o = { v: 100 };
    if (running.has(cut)) running.get(cut).kill();
    set(cut, 100);
    const tl = gsap.timeline({ delay, onUpdate: () => set(cut, o.v) })
      .to(o, { v: 0, duration: 1.1, ease: 'cut' }, 0.35)
      .to(o, { v: rest(cut), duration: 0.8, ease: 'cut' }, '+=0.45');
    running.set(cut, tl);
  };
  cuts.forEach((c) => { set(c, 100); c.addEventListener('click', () => play(c)); });
  return { activate() { cuts.forEach((c, i) => play(c, 0.1 + i * 0.4)); }, deactivate() {} };
}

function cropDemo(el, ctx) {
  const { gsap, reduced } = ctx;
  const stage = qs('.crop__stage', el);
  const frame = qs('.crop__frame', el);
  const ratioEl = qs('.crop__ratio', el);
  const media = qs('.crop__media', el);
  const btns = qsa('[data-ratio]', el);
  const video = qs('video', el);
  const NAMES = { '9:16': 'TikTok・Instagram・YouTube Shorts', '1:1': 'Instagram・Facebook', '16:9': 'YouTube・X' };
  const R = { '9:16': 9 / 16, '1:1': 1, '16:9': 16 / 9 };
  let ratio = '9:16', cx = 0.5, W = 0, H = 0, user = 0, timer = 0, active = false;
  const geo = (r = ratio) => {
    W = stage.clientWidth; H = stage.clientHeight;
    const w = Math.min(W, H * R[r]);
    const x = clamp(cx * W - w / 2, 0, W - w);
    return { w, x };
  };
  const place = (animate = true) => {
    const { w, x } = geo();
    const v = { width: w, x, height: H };
    if (animate && !reduced) gsap.to(frame, { ...v, duration: 0.55, ease: 'cut', overwrite: true });
    else gsap.set(frame, v);
  };
  const setRatio = (r, animate = true) => {
    ratio = r;
    btns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ratio === r)));
    ratioEl.textContent = r;
    media.textContent = NAMES[r];
    frame.dataset.ratio = r;
    place(animate);
  };
  btns.forEach((b) => b.addEventListener('click', () => { user = performance.now(); setRatio(b.dataset.ratio); }));
  // drag to reframe
  let dragging = false;
  const move = (e) => {
    if (!dragging) return;
    const r = stage.getBoundingClientRect();
    cx = clamp((e.clientX - r.left) / r.width, 0, 1);
    place(false);
  };
  stage.addEventListener('pointerdown', (e) => { dragging = true; user = performance.now(); stage.setPointerCapture(e.pointerId); move(e); });
  stage.addEventListener('pointermove', move);
  stage.addEventListener('pointerup', () => { dragging = false; });
  stage.addEventListener('pointercancel', () => { dragging = false; });
  ctx.onResize(() => place(false));
  requestAnimationFrame(() => setRatio('9:16', false));
  if (video) ctx.autoplayWhenVisible(video);
  const order = ['9:16', '1:1', '16:9'];
  const tick = () => {
    if (!active) return;
    if (performance.now() - user > 6000) {
      const next = order[(order.indexOf(ratio) + 1) % order.length];
      cx = next === '9:16' ? 0.3 + Math.random() * 0.4 : 0.5;
      setRatio(next);
    }
    timer = setTimeout(tick, 2600);
  };
  return {
    activate() { if (active || reduced) return; active = true; clearTimeout(timer); timer = setTimeout(tick, 1800); },
    deactivate() { active = false; clearTimeout(timer); }
  };
}

function gradeDemo(el, ctx) {
  const { gsap, reduced } = ctx;
  const stage = qs('.grade__stage', el);
  const range = qs('.grade__range', el);
  let touched = false, sweep = null;
  const set = (v) => { stage.style.setProperty('--x', `${v}%`); };
  range.addEventListener('input', () => { touched = true; set(range.value); });
  range.addEventListener('pointerdown', () => { touched = true; });
  return {
    activate() {
      if (reduced || touched) return;
      if (sweep) sweep.kill();
      // one demonstrative sweep so the wipe reads as draggable
      const o = { v: 50 };
      sweep = gsap.timeline({ delay: 0.25 })
        .to(o, { v: 16, duration: 0.7, ease: 'cut', onUpdate: () => !touched && (set(o.v), range.value = o.v) })
        .to(o, { v: 82, duration: 0.9, ease: 'cut', onUpdate: () => !touched && (set(o.v), range.value = o.v) })
        .to(o, { v: 50, duration: 0.6, ease: 'cut', onUpdate: () => !touched && (set(o.v), range.value = o.v) });
    },
    deactivate() {}
  };
}

function genDemo(el, ctx) {
  const { reduced } = ctx;
  const stage = qs('.gen__stage', el);
  const canvas = qs('.gen__canvas', el);
  const video = qs('video', el);
  const g = canvas.getContext('2d');
  const NW = 96, NH = 54;
  // value noise, 3 octaves
  const rnd = new Float32Array((NW + 1) * (NH + 1)).map(() => Math.random());
  const noise = new Float32Array(NW * NH);
  const sample = (x, y, s) => {
    const fx = x / s, fy = y / s, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const at = (a, b) => rnd[((b * 7 + a * 13) % rnd.length + rnd.length) % rnd.length];
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    return lerp(lerp(at(ix, iy), at(ix + 1, iy), sx), lerp(at(ix, iy + 1), at(ix + 1, iy + 1), sx), sy);
  };
  for (let y = 0; y < NH; y++) for (let x = 0; x < NW; x++) {
    noise[y * NW + x] = sample(x, y, 14) * 0.6 + sample(x + 31, y + 17, 6) * 0.3 + sample(x + 7, y + 3, 2.5) * 0.1;
  }
  const mask = document.createElement('canvas'); mask.width = NW; mask.height = NH;
  const mg = mask.getContext('2d');
  const md = mg.createImageData(NW, NH);
  const edge = document.createElement('canvas'); edge.width = NW; edge.height = NH;
  const eg = edge.getContext('2d');
  const ed = eg.createImageData(NW, NH);
  const still = new Image();
  let ready = false;
  still.onload = () => { ready = true; size(); paint(0.5); };
  let W = 0, H = 0;
  const size = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = stage.clientWidth; H = stage.clientHeight;
    canvas.width = Math.max(2, Math.round(W * dpr)); canvas.height = Math.max(2, Math.round(H * dpr));
  };
  const ptr = { x: -1, y: -1, a: 0 };
  const paint = (d) => {
    if (!ready || !W) return;
    const cw = canvas.width, ch = canvas.height;
    for (let y = 0; y < NH; y++) for (let x = 0; x < NW; x++) {
      const i = y * NW + x;
      let n = noise[i];
      if (ptr.a > 0) {
        const dx = (x / NW - ptr.x) * 1.78, dy = y / NH - ptr.y;
        n += Math.exp(-(dx * dx + dy * dy) * 26) * 0.75 * ptr.a;
      }
      const v = clamp((n - (1 - d)) / 0.05 + 0.5, 0, 1); // 1 = replaced by the generated clip
      md.data[i * 4 + 3] = v * 255;
      const e = clamp(1 - Math.abs(n - (1 - d)) / 0.022, 0, 1);
      ed.data[i * 4] = 255; ed.data[i * 4 + 1] = 61; ed.data[i * 4 + 2] = 189; ed.data[i * 4 + 3] = e * e * 200;
    }
    mg.putImageData(md, 0, 0);
    eg.putImageData(ed, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, cw, ch);
    // the still: a desaturated reference frame
    const s = Math.max(cw / still.naturalWidth, ch / still.naturalHeight);
    const iw = still.naturalWidth * s, ih = still.naturalHeight * s;
    g.drawImage(still, (cw - iw) / 2, (ch - ih) / 2, iw, ih);
    g.globalCompositeOperation = 'saturation';
    g.fillStyle = '#808080'; g.fillRect(0, 0, cw, ch);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = '#c9c4bb'; g.fillRect(0, 0, cw, ch);
    // punch holes where the generated clip takes over
    g.globalCompositeOperation = 'destination-out';
    g.imageSmoothingEnabled = true;
    g.drawImage(mask, 0, 0, cw, ch);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(edge, 0, 0, cw, ch);
  };
  still.src = (video && video.getAttribute('poster')) || '';
  ctx.onResize(() => { size(); paint(0.5); });
  if (reduced) { // static: half still, half generated
    return { activate() {}, deactivate() {} };
  }
  if (video) ctx.autoplayWhenVisible(video);
  const local = (e) => { const r = stage.getBoundingClientRect(); ptr.x = (e.clientX - r.left) / r.width; ptr.y = (e.clientY - r.top) / r.height; ptr.tgt = 1; };
  stage.addEventListener('pointermove', local, { passive: true });
  stage.addEventListener('pointerdown', local, { passive: true });
  stage.addEventListener('pointerleave', () => { ptr.tgt = 0; });
  let t0 = 0;
  ctx.loop(stage, (t) => {
    if (!t0) t0 = t;
    ptr.a = lerp(ptr.a, ptr.tgt || 0, 0.12);
    const d = 0.5 + 0.38 * Math.sin((t - t0) / 1800 - Math.PI / 2);
    paint(d);
  });
  return { activate() {}, deactivate() {} };
}

const DEMOS = { board: boardDemo, crop: cropDemo, grade: gradeDemo, gen: genDemo };

/* ---------- section ---------- */
export function init(ctx) {
  const { gsap, ScrollTrigger, reduced } = ctx;
  const section = qs('#reason');
  if (!section) return;
  const viewport = qs('.reason__viewport', section);
  const track = qs('.reason__track', section);
  const panels = qsa('.reason__panel', section);
  const demos = panels.map((p) => {
    const fn = DEMOS[p.dataset.demo];
    try { return fn ? fn(p, ctx) : null; } catch (e) { console.warn('[reason]', e); return null; }
  });
  let current = -1;
  const activate = (i) => {
    if (i === current) return;
    if (current >= 0 && demos[current]) demos[current].deactivate();
    current = i;
    panels.forEach((p, k) => p.classList.toggle('is-active', k === i));
    if (demos[i]) demos[i].activate();
  };
  if (reduced || !gsap) { panels.forEach((p) => p.classList.add('is-active')); return; }

  // horizontal motion blur for the whip (SVG filter, only applied while moving)
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  svg.innerHTML = '<filter id="reasonWhip" x="-10%" y="0" width="120%" height="100%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="0 0"/></filter>';
  section.appendChild(svg);
  const blurEl = svg.querySelector('feGaussianBlur');

  const mm = gsap.matchMedia();
  mm.add('(min-width: 768px)', () => {
    section.classList.add('is-pan');
    const N = panels.length, DWELL = 7000;
    const pan = document.createElement('div');
    pan.className = 'reason__pan';
    pan.setAttribute('role', 'group');
    pan.setAttribute('aria-label', '選ばれる理由の切り替え');
    pan.innerHTML = panels.map((p) => `<button type="button" class="reason__tab" aria-pressed="false"><span>${p.dataset.tab}</span><i aria-hidden="true"></i></button>`).join('') +
      '<button type="button" class="reason__toggle"><i aria-hidden="true"></i></button>';
    section.insertBefore(pan, viewport);
    const tabs = qsa('.reason__tab', pan), toggle = qs('.reason__toggle', pan);

    let blur = 0, filterOn = false;
    const setBlur = (b) => {
      blur = lerp(blur, b, 0.5);
      if (blur < 0.6) { if (filterOn) { track.style.filter = ''; filterOn = false; } return; }
      blurEl.setAttribute('stdDeviation', `${blur.toFixed(1)} 0`);
      if (!filterOn) { track.style.filter = 'url(#reasonWhip)'; filterOn = true; }
    };
    const cam = { pos: 0 };
    let lastPos = 0, move = null, spent = 0, hold = 0, playing = true;
    const place = () => gsap.set(track, { x: -cam.pos * viewport.clientWidth });
    const show = (i) => {
      spent = 0;
      tabs.forEach((t, k) => { t.setAttribute('aria-pressed', String(k === i)); t.style.setProperty('--p', 0); });
      panels.forEach((p, k) => { p.inert = k !== i; });
      if (move) move.kill();
      if (cam.pos === i) { place(); activate(i); return; }
      move = gsap.to(cam, { pos: i, duration: 0.75, ease: 'power4.inOut', onUpdate: place, onComplete: () => activate(i) });
    };
    const setPlaying = (on) => {
      playing = on;
      toggle.classList.toggle('is-paused', !on);
      toggle.setAttribute('aria-label', on ? '自動の切り替えを止める' : '自動で切り替える');
      const now = tabs.find((t) => t.getAttribute('aria-pressed') === 'true');
      if (now && !on) now.style.setProperty('--p', 1);
    };
    const shown = () => tabs.findIndex((t) => t.getAttribute('aria-pressed') === 'true');
    tabs.forEach((t, i) => t.addEventListener('click', () => { show(i); setPlaying(false); })); // a chosen panel stays
    toggle.addEventListener('click', () => { spent = 0; setPlaying(!playing); });

    // the visitor is using a demo: keep this panel a little longer
    const keep = () => { hold = 4000; };
    ['pointerdown', 'pointermove', 'input', 'keydown'].forEach((n) => track.addEventListener(n, keep, { passive: true }));

    let inView = false, started = false;
    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      if (inView && !started) { started = true; show(0); }
    }, { threshold: 0.45 });
    io.observe(viewport);
    const run = ctx.loop(viewport, (t, dt) => {
      const dv = Math.abs(cam.pos - lastPos) * viewport.clientWidth;
      lastPos = cam.pos;
      if (dv > 0 || blur > 0) setBlur(Math.min(28, dv * 0.22));
      if (!playing || !inView || !started) return;
      const step = Math.min(dt || 16, 100);
      if (hold > 0) { hold -= step; return; }
      spent += step;
      const i = shown();
      tabs[i].style.setProperty('--p', Math.min(1, spent / DWELL).toFixed(3));
      if (spent >= DWELL) show((i + 1) % N);
    });
    const ro = new ResizeObserver(place);
    ro.observe(viewport);
    setPlaying(true);
    return () => {
      if (move) move.kill();
      io.disconnect(); ro.disconnect(); run.kill(); pan.remove();
      ['pointerdown', 'pointermove', 'input', 'keydown'].forEach((n) => track.removeEventListener(n, keep));
      panels.forEach((p) => { p.inert = false; });
      section.classList.remove('is-pan'); gsap.set(track, { clearProps: 'x,filter' });
    };
  });
  mm.add('(max-width: 767px)', () => {
    // stacked: each panel whips in sideways (direction alternates) and wakes its demo
    const tws = panels.map((p, i) => {
      gsap.set(p, { xPercent: i % 2 ? 60 : -60, autoAlpha: 0 });
      return ScrollTrigger.create({
        trigger: p, start: 'top 82%', once: true,
        onEnter: () => {
          gsap.to(p, { xPercent: 0, autoAlpha: 1, duration: 0.42, ease: 'whip' });
          gsap.fromTo(p, { filter: 'blur(10px)' }, { filter: 'blur(0px)', duration: 0.42, ease: 'power2.in', clearProps: 'filter' });
          setTimeout(() => demos[i] && demos[i].activate(), 300);
        }
      });
    });
    return () => { tws.forEach((t) => t.kill()); gsap.set(panels, { clearProps: 'all' }); };
  });
}
