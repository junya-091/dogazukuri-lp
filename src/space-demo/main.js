import { createEngine } from './engine';
import { callEngine, engineApi, telemetry } from './api';
import { ROOM_JUMPS } from './layout';
import { STUDIO_JUMPS } from './studio';
import { useApt } from './store';

const $ = (selector) => document.querySelector(selector);
const canvas = $('#space-canvas');
const stage = $('#space-wrap');
const wrap = $('#sd-frame'); // the 3D view itself; resized to the chosen aspect inside the stage
const status = $('#space-status');
const errorPanel = $('#space-error');
const errorText = errorPanel.querySelector('[data-error-text]');
const roomLabel = $('#room-label');
const floorPlan = $('#floor-plan');
const shotList = $('#sd-shots');
const touchControls = $('#touch-controls');
const map = $('#sd-map');
const mapImg = $('#sd-map-img');
const mapCam = $('#sd-map-cam');
const vf = {
  mode: $('#vf-mode'),
  strip: $('#vf-strip'),
  hdg: $('#vf-hdg'),
  mm: $('#vf-mm'),
  loc: $('#vf-loc'),
  tc: $('#vf-tc'),
  nearby: $('#interact'),
  ar: $('#vf-ar'),
  thirds: $('#vf-thirds'),
  flash: $('#vf-flash'),
  toast: $('#vf-toast'),
};
const stillList = $('#sd-stills');
const stillEmpty = $('#sd-stills-empty');
const touchDirections = new Set();
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let engine;

const SPACES = {
  apt: { label: '1LDK · 8 × 6 m', w: 8, d: 6, jumps: ROOM_JUMPS },
  studio: { label: '仮想スタジオ · 10 × 7 m', w: 10, d: 7, jumps: STUDIO_JUMPS },
};
const PAD = 0.3;
const MODE_LABEL = { orbit: '俯瞰', walk: '歩行', pano: '360°' };
const MODE_STATUS = { orbit: '俯瞰モード', walk: '歩行モード', pano: '360°モード' };

/* ---------- map ---------- */
let plan = null; // { url, width, depth, originX, originZ }
let planSpace = null;

function planGeometry(space) {
  if (plan && planSpace === space) return plan;
  const s = SPACES[space];
  return { width: s.w + PAD * 2, depth: s.d + PAD * 2, originX: -PAD, originZ: -PAD };
}
const toMap = (geo, x, z) => ({ u: (x - geo.originX) / geo.width, v: (z - geo.originZ) / geo.depth });

function renderPlan(space) {
  const { jumps, label } = SPACES[space];
  const geo = planGeometry(space);
  floorPlan.replaceChildren();
  shotList.replaceChildren();
  jumps.forEach((jump, index) => {
    const go = () => callEngine('teleport', jump.x, jump.z, jump.yaw);
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.textContent = String(index + 1);
    pin.title = jump.label;
    pin.dataset.jump = jump.id;
    pin.setAttribute('aria-label', `${jump.label}へ移動`);
    const { u, v } = toMap(geo, jump.x, jump.z);
    pin.style.left = `${u * 100}%`;
    pin.style.top = `${v * 100}%`;
    pin.addEventListener('click', go);
    floorPlan.append(pin);

    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.innerHTML = `<i>${index + 1}</i><span></span>`;
    button.querySelector('span').textContent = jump.label;
    button.setAttribute('aria-label', `${jump.label}へ移動`);
    button.addEventListener('click', go);
    li.append(button);
    shotList.append(li);
  });
  map.style.aspectRatio = `${geo.width} / ${geo.depth}`;
  if (roomLabel) roomLabel.textContent = label;
}

function refreshPlanImage(space) {
  const api = engineApi.current;
  if (!api || useApt.getState().space !== space) return;
  const next = api.capturePlan();
  if (!next) return;
  plan = next;
  planSpace = space;
  mapImg.src = next.url;
  mapImg.hidden = false;
  renderPlan(space);
}

let planTimers = [];
function schedulePlan(space) {
  planTimers.forEach(clearTimeout);
  mapImg.hidden = true;
  planTimers = [400, 1600].map((ms) => setTimeout(() => refreshPlanImage(space), ms));
}

function drawMapCam() {
  const rect = mapCam.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(rect.width * dpr);
  const h = Math.round(rect.height * dpr);
  if (!w || !h) return;
  if (mapCam.width !== w || mapCam.height !== h) {
    mapCam.width = w;
    mapCam.height = h;
  }
  const ctx = mapCam.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  if (!useApt.getState().ready || telemetry.view === 'pano') return;
  const geo = planGeometry(telemetry.space);
  const ppm = w / geo.width;
  const p = toMap(geo, telemetry.px, telemetry.pz);
  const x = p.u * w;
  const y = p.v * h;
  if (telemetry.view === 'walk') {
    const vfov = (telemetry.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * telemetry.aspect);
    const reach = 2.6 * ppm;
    const a = telemetry.heading - Math.PI / 2;
    const g = ctx.createRadialGradient(x, y, 0, x, y, reach);
    g.addColorStop(0, 'rgba(255,59,48,.55)');
    g.addColorStop(1, 'rgba(255,59,48,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, reach, a - hfov / 2, a + hfov / 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#ff3b30';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2 * dpr;
  ctx.beginPath();
  ctx.arc(x, y, 5 * dpr, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (telemetry.view === 'orbit') {
    // the orbit camera sits outside the room: show it as an arrow on the map edge, aimed at the room
    const c = toMap(geo, telemetry.x, telemetry.z);
    let cx = c.u * w;
    let cy = c.v * h;
    const m = 12 * dpr;
    cx = Math.min(w - m, Math.max(m, cx));
    cy = Math.min(h - m, Math.max(m, cy));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(telemetry.heading);
    ctx.fillStyle = '#f5d90a';
    ctx.beginPath();
    ctx.moveTo(0, -9 * dpr);
    ctx.lineTo(7 * dpr, 7 * dpr);
    ctx.lineTo(-7 * dpr, 7 * dpr);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

/* ---------- viewfinder ---------- */
const TAPE_PPD = 2; // px per degree
function buildTape() {
  const parts = [];
  const names = { 0: '北', 45: '北東', 90: '東', 135: '南東', 180: '南', 225: '南西', 270: '西', 315: '北西' };
  for (let d = -360; d <= 720; d += 15) {
    const x = (d + 360) * TAPE_PPD;
    const n = ((d % 360) + 360) % 360;
    const major = n % 45 === 0;
    parts.push(`<span class="${major ? 'is-major' : ''}" style="left:${x}px"></span>`);
    if (major) parts.push(`<b class="${n === 0 ? 'is-n' : ''}" style="left:${x}px">${names[n]}</b>`);
  }
  vf.strip.innerHTML = parts.join('');
  vf.strip.style.width = `${1080 * TAPE_PPD}px`;
}

const pad2 = (n) => String(n).padStart(2, '0');
const t0 = performance.now();
function timecode(now) {
  const frames = Math.floor(((now - t0) / 1000) * 24);
  const f = frames % 24;
  const s = Math.floor(frames / 24);
  return `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor(s / 60) % 60)}:${pad2(s % 60)}:${pad2(f)}`;
}
const focalMm = (vfovDeg) => Math.round(12 / Math.tan((vfovDeg * Math.PI) / 360));

let lastHud = '';
function tick(now) {
  const deg = ((((telemetry.heading * 180) / Math.PI) % 360) + 360) % 360;
  const tapeW = vf.strip.parentElement.clientWidth;
  vf.strip.style.transform = `translateX(${(tapeW / 2 - (deg + 360) * TAPE_PPD).toFixed(1)}px)`;
  vf.tc.textContent = timecode(now);
  const hud = `${Math.round(deg)}|${focalMm(telemetry.fov)}|${telemetry.px.toFixed(2)}|${telemetry.pz.toFixed(2)}`;
  if (hud !== lastHud) {
    lastHud = hud;
    vf.hdg.textContent = `${Math.round(deg) % 360}°`;
    vf.mm.textContent = `${focalMm(telemetry.fov)}mm`;
  }
  drawMapCam();
  requestAnimationFrame(tick);
}

/* aspect: the 3D view itself takes the chosen shape (16:9 / 9:16 / 1:1), letterboxed in the stage */
let guide = 'off';
function layoutGuide() {
  const W = stage.clientWidth;
  const H = stage.clientHeight;
  if (guide === 'off' || !W || !H) {
    wrap.style.width = '';
    wrap.style.height = '';
    vf.ar.hidden = true;
    return;
  }
  const [a, b] = guide.split(':').map(Number);
  const ar = a / b;
  let h = H;
  let w = h * ar;
  if (w > W) {
    w = W;
    h = w / ar;
  }
  wrap.style.width = `${Math.floor(w)}px`;
  wrap.style.height = `${Math.floor(h)}px`;
  vf.ar.textContent = guide;
  vf.ar.hidden = false;
}
function setGuide(next) {
  guide = next;
  document.querySelectorAll('[data-guide]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.guide === guide)));
  layoutGuide();
}
function toggleThirds(force) {
  const on = force ?? !vf.thirds.classList.contains('is-on');
  vf.thirds.classList.toggle('is-on', on);
  $('#thirds-toggle').setAttribute('aria-pressed', String(on));
}

/* stills */
let stillCount = 0;
let toastTimer;
function toast(text) {
  vf.toast.textContent = text;
  vf.toast.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => vf.toast.classList.remove('is-on'), 1600);
}
function takeStill() {
  const api = engineApi.current;
  const state = useApt.getState();
  if (!api || !state.ready) return;
  const url = api.capture('image/jpeg', 0.92);
  const img = new Image();
  img.onload = () => {
    const k = Math.min(1, 1920 / Math.max(img.width, img.height));
    const out = document.createElement('canvas');
    out.width = Math.round(img.width * k);
    out.height = Math.round(img.height * k);
    out.getContext('2d').drawImage(img, 0, 0, out.width, out.height);
    addStill(out.toDataURL('image/jpeg', 0.9), state);
  };
  img.src = url;
  if (!reduced) {
    vf.flash.classList.remove('is-on');
    void vf.flash.offsetWidth;
    vf.flash.classList.add('is-on');
  }
}
function addStill(url, state) {
  stillCount += 1;
  const no = pad2(stillCount);
  const where = state.floorName || (state.space === 'studio' ? 'スタジオ' : '1LDK');
  const li = document.createElement('li');
  const fig = document.createElement('figure');
  const img = document.createElement('img');
  img.src = url;
  img.alt = `スチル${no}：${where}`;
  const cap = document.createElement('figcaption');
  cap.textContent = `#${no} ${guide === 'off' ? '' : guide}`.trim();
  fig.append(img, cap);
  const meta = document.createElement('p');
  meta.className = 'sd-stills__meta';
  const label = document.createElement('span');
  label.textContent = `${where} · ${focalMm(telemetry.fov)}mm`;
  const save = document.createElement('a');
  save.href = url;
  save.download = `dogazukuri-still-${no}.jpg`;
  save.textContent = '保存';
  save.setAttribute('aria-label', `スチル${no}を保存`);
  meta.append(label, save);
  li.append(fig, meta);
  stillList.prepend(li);
  while (stillList.children.length > 6) stillList.lastElementChild.remove();
  stillEmpty.hidden = true;
  toast(`スチル ${no} を撮りました`);
}

/* ---------- state ---------- */
function renderState(state) {
  status.textContent = state.importError
    ? `空間データを読み込めませんでした：${state.importError}`
    : !state.ready
      ? '3D空間を準備しています…'
      : `${MODE_STATUS[state.view] ?? '俯瞰モード'} · ${state.floorName.replace(/^360° · /, '')}`;
  vf.mode.textContent = MODE_LABEL[state.view] ?? '俯瞰';
  vf.loc.textContent = state.floorName;
  if (state.nearby && state.view === 'walk') {
    vf.nearby.innerHTML = '<kbd>E</kbd><span></span>';
    vf.nearby.querySelector('span').textContent = `${state.nearby}を調べる`;
    vf.nearby.setAttribute('aria-label', `${state.nearby}を調べる`);
    vf.nearby.hidden = false;
  } else vf.nearby.hidden = true;
  document.querySelectorAll('[data-mode]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.mode === state.view));
  });
  document.querySelectorAll('[data-space]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.space === state.space));
  });
  if (state.space !== renderState.lastSpace) {
    renderState.lastSpace = state.space;
    renderPlan(state.space);
    if (state.ready) schedulePlan(state.space);
  }
  if (state.ready && !renderState.wasReady) schedulePlan(state.space);
  renderState.wasReady = state.ready;
}
renderState.lastSpace = null;
renderState.wasReady = false;

/* ---------- controls ---------- */
document.querySelectorAll('[data-mode]').forEach((button) => {
  button.addEventListener('click', () => callEngine('setView', button.dataset.mode));
});
document.querySelectorAll('[data-space]').forEach((button) => {
  button.addEventListener('click', () => callEngine('enterSpace', button.dataset.space));
});
document.querySelectorAll('[data-guide]').forEach((button) => {
  button.addEventListener('click', () => setGuide(button.dataset.guide));
});
$('#thirds-toggle').addEventListener('click', () => toggleThirds());
$('#interact').addEventListener('click', () => callEngine('toggleNearby'));
// keep the 3D view's drag/pointer-lock handler from also reacting to this button
$('#interact').addEventListener('pointerdown', (event) => event.stopPropagation());
$('#touch-interact').addEventListener('click', () => callEngine('toggleNearby'));
$('#still-button').addEventListener('click', takeStill);

window.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
  if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select')) return;
  const views = { Digit1: 'orbit', Digit2: 'walk', Digit3: 'pano' };
  if (views[event.code]) callEngine('setView', views[event.code]);
  else if (event.code === 'KeyG') toggleThirds();
  else if (event.code === 'KeyC') takeStill();
});

for (const button of document.querySelectorAll('[data-move]')) {
  const direction = button.dataset.move;
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    touchDirections.add(direction);
    updateTouch();
  });
  const release = () => {
    touchDirections.delete(direction);
    updateTouch();
  };
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
}

function updateTouch() {
  const x = Number(touchDirections.has('right')) - Number(touchDirections.has('left'));
  const y = Number(touchDirections.has('forward')) - Number(touchDirections.has('back'));
  callEngine('setTouch', x, y);
}

if (matchMedia('(pointer: coarse)').matches) touchControls.hidden = false;
new ResizeObserver(layoutGuide).observe(stage);
buildTape();
useApt.subscribe(renderState);
renderState(useApt.getState());
requestAnimationFrame(tick);

function showFatalError(error) {
  status.textContent = '3D空間を表示できませんでした';
  errorText.textContent = error instanceof Error ? error.message : String(error);
  errorPanel.hidden = false;
  canvas.hidden = true;
}

async function start() {
  errorPanel.hidden = true;
  canvas.hidden = false;
  try {
    engine?.dispose();
    engine = createEngine(canvas, wrap);
  } catch (error) {
    showFatalError(error);
  }
}

$('#retry-button').addEventListener('click', start);
window.addEventListener('pagehide', () => engine?.dispose(), { once: true });
start();
