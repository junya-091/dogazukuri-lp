/* ==========================================================================
   SEC 01 HERO — showreel. The first screen plays our own published works
   (assets/reel, cut by scripts/build-reel.py). Desktop draws the video through
   WebGL so the picture still reacts to the pointer; the shot bar names what is
   on screen, links to it and jumps between works. Scrolling away drops the
   picture into its clip on the timeline HUD. (owner: F)
   ========================================================================== */
import { timecode, clamp, lerp, qs, qsa, videoFile } from '../core.js';
import { reelShots, reelDuration } from '../data/reel.js';

const FPS = 30;
const SIZE = { d: [1600, 900], m: [720, 960] };

/** AV1 only where the device decodes it in hardware (battery); H.264 everywhere else. */
async function pickSource(set) {
  const h264 = `assets/reel/reel-${set}.mp4`, av1 = `assets/reel/reel-${set}-av1.mp4`;
  try {
    const [width, height] = SIZE[set];
    const info = await navigator.mediaCapabilities.decodingInfo({
      type: 'file',
      video: { contentType: 'video/mp4; codecs="av01.0.08M.08"', width, height, bitrate: 1500000, framerate: FPS }
    });
    return info.supported && info.powerEfficient ? av1 : h264;
  } catch (_) { return h264; }
}

/* ---------- renderer ---------- */
const VERT = `#version 300 es
in vec2 position; out vec2 vUv;
void main(){ vUv = position * .5 + .5; gl_Position = vec4(position, 0., 1.); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D uTex;
uniform float uTime, uAmt, uScrollVel, uKick;
uniform vec2 uRes, uImg, uFocus, uMouse, uVel;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
vec2 cover(vec2 uv){
  float rs = uRes.x / uRes.y, ri = uImg.x / uImg.y;
  vec2 s = rs > ri ? vec2(1., ri / rs) : vec2(rs / ri, 1.);
  return uv * s + (1. - s) * uFocus;
}
vec3 samp(vec2 uv){ return texture(uTex, vec2(uv.x, 1. - uv.y)).rgb; }
void main(){
  vec2 uv = vUv;
  vec2 d = (uv - uMouse) * vec2(uRes.x / uRes.y, 1.);
  float fall = exp(-dot(d, d) * 9.);
  float sp = clamp(length(uVel) * 6., 0., 1.);
  vec2 q = uv * 5. + uTime * .15;
  vec2 nz = vec2(n(q), n(q + 7.3)) - .5;
  vec2 off = (nz * .05 * sp + uVel * .35) * fall * uAmt;
  vec2 dir = uVel * fall * 1.2 * uAmt + vec2(uKick * .012, uScrollVel * .00022);
  vec3 c = vec3(samp(cover(uv + off + dir)).r, samp(cover(uv + off)).g, samp(cover(uv + off - dir)).b);
  o = vec4(c, 1.);
}`;

function createGL(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false });
  if (!gl) return null;
  const sh = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'position');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  ['uTime', 'uAmt', 'uScrollVel', 'uKick', 'uRes', 'uImg', 'uFocus', 'uMouse', 'uVel'].forEach((k) => { U[k] = gl.getUniformLocation(prog, k); });
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  return {
    upload(src) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src); },
    draw({ w, h, img, focus, mouse, vel, time, amt, scrollVel, kick }) {
      gl.viewport(0, 0, w, h);
      gl.uniform1f(U.uTime, time); gl.uniform1f(U.uAmt, amt);
      gl.uniform1f(U.uScrollVel, scrollVel); gl.uniform1f(U.uKick, kick);
      gl.uniform2f(U.uRes, w, h); gl.uniform2f(U.uImg, img[0], img[1]);
      gl.uniform2f(U.uFocus, focus[0], focus[1]);
      gl.uniform2f(U.uMouse, mouse[0], mouse[1]); gl.uniform2f(U.uVel, vel[0], vel[1]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  };
}

/* ---------- shot bar: what is playing, and a way to jump ---------- */
function shotBar(section, { onJump, onToggle }) {
  const bar = qs('.reel', section);
  if (!bar) return null;
  const segs = qs('.reel__segs', bar), link = qs('.reel__now', bar), btn = qs('.reel__toggle', bar);
  const kind = qs('[data-reel-kind]', bar), title = qs('[data-reel-title]', bar);
  segs.innerHTML = reelShots.map((s, i) => `<li style="flex-grow:${(s.end - s.start).toFixed(2)}"><button type="button" data-i="${i}" aria-label="${s.title}（${s.kind}）を表示"><i></i></button></li>`).join('');
  const buttons = qsa('button', segs), fills = qsa('i', segs);
  let active = -1;
  segs.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) onJump(+b.dataset.i); });
  btn.addEventListener('click', onToggle);
  bar.hidden = false;
  return {
    set(t) {
      let i = reelShots.findIndex((s) => t < s.end - 0.001);
      if (i < 0) i = reelShots.length - 1;
      if (i !== active) {
        active = i;
        const s = reelShots[i];
        kind.textContent = s.kind; title.textContent = s.title; link.href = s.url;
        buttons.forEach((b, k) => b.toggleAttribute('aria-current', k === i));
        fills.forEach((f, k) => { f.style.transform = `scaleX(${k < i ? 1 : 0})`; });
      }
      const s = reelShots[i];
      fills[i].style.transform = `scaleX(${clamp((t - s.start) / (s.end - s.start), 0, 1).toFixed(3)})`;
    },
    playing(on) { bar.classList.toggle('is-paused', !on); btn.setAttribute('aria-label', on ? '映像を止める' : '映像を再生する'); }
  };
}

/* ---------- module ---------- */
export async function init(ctx) {
  const { gsap, ScrollTrigger, reduced, hud, registerLoad, ready, cutIn } = ctx;
  const section = qs('#top.hero');
  if (!section) return;
  const frameEl = qs('.hero__frame', section);
  const video = qs('.hero__video', section);
  const canvas = qs('.hero__canvas', section);
  const tcEl = qs('[data-hero-tc]', section);
  const telops = qsa('[data-telop]', section);
  const mobile = window.matchMedia('(max-width: 767px)').matches; // no pin, no WebGL
  const set = window.matchMedia('(max-width: 599px), (max-aspect-ratio: 1/1)').matches ? 'm' : 'd';

  /* ---- video ---- */
  let wanted = !reduced && !(navigator.connection && navigator.connection.saveData); // user can still press play
  let visible = true, loaded = false;
  const source = pickSource(set);
  let file = null;
  const load = () => (file ||= source.then(videoFile).then((src) => { video.src = src; loaded = true; }));
  const on = () => wanted && visible && !document.hidden;
  const sync = async () => {
    if (on()) { await load(); if (on()) video.play().catch(() => {}); } else if (loaded) video.pause();
  };
  const bar = shotBar(section, {
    onJump: async (i) => { await load(); video.currentTime = reelShots[i].start + 0.02; bar.set(reelShots[i].start + 0.02); kick = 1; dirty = true; section.classList.add('is-playing'); },
    onToggle: () => { wanted = video.paused; sync(); }
  });
  video.addEventListener('playing', () => { section.classList.add('is-playing'); bar && bar.playing(true); });
  video.addEventListener('pause', () => bar && bar.playing(false));
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }).observe(section);
  document.addEventListener('visibilitychange', sync);
  if (bar) { bar.set(0); bar.playing(wanted); }
  registerLoad(new Promise((r) => { video.addEventListener('canplay', r, { once: true }); setTimeout(r, 1300); }));

  /* ---- picture ---- */
  let r = null, W = 0, H = 0, dirty = true, fresh = false, kick = 0;
  const focus = [0.7, 0.5]; // narrow windows keep the first upright clip whole, clear of the headline
  const mouse = [0.7, 0.4], vel = [0, 0];
  let lastPX = null, lastPY = null, scrollVel = 0, amt = 1;
  if (!mobile && !reduced) {
    try { r = createGL(canvas); } catch (e) { console.warn('[hero] WebGL unavailable, showing the plain video', e.message); }
  }
  if (r) {
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = canvas.width = Math.max(2, Math.round(frameEl.offsetWidth * dpr));
      H = canvas.height = Math.max(2, Math.round(frameEl.offsetHeight * dpr));
      focus[0] = W / H >= 1.55 ? 0.7 : 0.14;
      dirty = true;
    };
    size();
    ctx.onResize(size);
    if ('requestVideoFrameCallback' in video) { const cb = () => { fresh = true; video.requestVideoFrameCallback(cb); }; video.requestVideoFrameCallback(cb); }
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); r = null; section.classList.remove('has-gl'); });
    frameEl.addEventListener('pointermove', (e) => {
      const rect = frameEl.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width, y = 1 - (e.clientY - rect.top) / rect.height;
      if (lastPX !== null) { vel[0] = lerp(vel[0], x - lastPX, 0.5); vel[1] = lerp(vel[1], y - lastPY, 0.5); }
      lastPX = x; lastPY = y; mouse[0] = x; mouse[1] = y;
    }, { passive: true });
    frameEl.addEventListener('pointerleave', () => { lastPX = lastPY = null; });
  }
  ctx.loop(section, (t) => {
    if (loaded && video.readyState >= 2) {
      if (bar) bar.set(video.currentTime % reelDuration);
      if (tcEl) tcEl.textContent = timecode(video.currentTime * FPS, FPS);
    }
    if (!r || video.readyState < 2) return;
    vel[0] *= 0.9; vel[1] *= 0.9; kick *= 0.8;
    scrollVel = lerp(scrollVel, clamp(ctx.lenis ? ctx.lenis.velocity : 0, -40, 40), 0.2);
    const newFrame = fresh || !('requestVideoFrameCallback' in video);
    const moving = Math.abs(vel[0]) + Math.abs(vel[1]) > 0.0004 || Math.abs(scrollVel) > 0.05 || kick > 0.01;
    if (!newFrame && !dirty && !moving) return;
    if (newFrame || dirty) r.upload(video);
    fresh = dirty = false;
    r.draw({ w: W, h: H, img: SIZE[set], focus, mouse, vel, time: t / 1000, amt, scrollVel, kick });
    section.classList.add('has-gl');
  });

  /* ---- words ---- */
  if (reduced || !gsap) { section.classList.add('is-live'); return; }
  section.classList.add('is-live'); // drop the CSS pre-hide first so GSAP doesn't parse it into `y`
  gsap.set(telops.map((l) => l.firstElementChild), { y: 0, yPercent: 105 });
  ready.then(() => cutIn(telops, { frames: 3, stagger: 0.1 }));
  if (mobile) return;

  /* ---- desktop / tablet: the picture leaves for its clip on the timeline ---- */
  const HOLD = 0.04;
  const chrome = qsa('.reel', section);
  const scrim = qs('.hero__scrim', section);
  let out = false, landing = null;
  const geo = () => {
    const vw = window.innerWidth, vh = window.innerHeight;
    const tr = hud.clipRect(section) || { left: vw / 2 - 40, top: vh - 30, width: 80, height: 22 };
    const w1 = Math.min(520, vw * 0.36), h1 = (w1 * vh) / vw;
    landing = { vw, vh, tr, w1, h1, x1: vw - w1 - Math.max(24, vw * 0.065), y1: vh * 0.48 - h1 / 2 };
  };
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const setDrop = (p) => {
    if (!landing) geo();
    const { vw, vh, tr, w1, h1, x1, y1 } = landing;
    let x = 0, y = 0, sx = 1, sy = 1;
    if (p > 0 && p < 0.62) { // shot shrinks to a thumbnail, clear of the words
      const t = ease(p / 0.62);
      x = lerp(0, x1, t); y = lerp(0, y1, t); sx = sy = lerp(1, w1 / vw, t);
    } else if (p >= 0.62) { // then drops and squashes into the clip
      const q = (p - 0.62) / 0.38; // down onto the timeline first, then along it: never across the buttons
      const t = ease(clamp(q / 0.8, 0, 1)), u = ease(clamp((q - 0.55) / 0.45, 0, 1));
      x = lerp(x1, tr.left, u); y = lerp(y1, tr.top, t);
      sx = lerp(w1 / vw, tr.width / vw, t); sy = lerp(h1 / vh, tr.height / vh, t);
    }
    // the scrim stays until the picture has cleared the words
    scrim.style.opacity = (1 - clamp((p - 0.4) / 0.16, 0, 1)).toFixed(3);
    gsap.set(frameEl, { x, y, scaleX: sx, scaleY: sy, opacity: p > 0.985 ? 0 : 1 });
    frameEl.classList.toggle('is-dropping', p > 0);
    const clip = hud.clipEl(section);
    if (clip) clip.classList.toggle('is-landed', p > 0.97);
  };
  ScrollTrigger.create({
    trigger: section,
    start: 'top top',
    end: () => `+=${Math.round(window.innerHeight * 0.6)}`,
    pin: true, pinSpacing: true, anticipatePin: 1, invalidateOnRefresh: true,
    onRefresh: () => { landing = null; },
    onUpdate: ({ progress: p }) => {
      const now = p > HOLD;
      if (now !== out) {
        out = now;
        section.classList.toggle('is-leaving', out);
        gsap.to(chrome, { autoAlpha: out ? 0 : 1, duration: 2 / 24, ease: 'steps(2)', overwrite: true });
      }
      setDrop(clamp((p - HOLD) / (1 - HOLD), 0, 1));
      amt = out ? 0.2 : 1;
      dirty = true;
    }
  });
}
