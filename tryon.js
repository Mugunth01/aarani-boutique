/* Live try-on mirror.
   1. Finds the model's shoulders and hips in the outfit photo (pose landmarker).
   2. Cuts the clothes out of that photo (multiclass selfie segmenter: category 4 = clothes, 5 = accessories).
   3. Tracks the shopper's shoulders and hips on camera or in a photo, and maps the cut-out onto them with an affine transform every frame.
   Everything runs in the browser. No image leaves the device. */
import { FilesetResolver, PoseLandmarker, ImageSegmenter } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const POSE = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const SEG = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';

let ui, cv, ctx, vid, poseI, poseV, seg, loading = null;
let stream = null, raf = 0, mode = null, user = null, userPts = null, smooth = null, lastSeen = 0;
let hidden = false, adj = { size: 1, y: 0, alpha: 1 };
const outfit = { url: null, cut: null, pts: null, ready: false, job: null };

export function init(o) { ui = o; cv = o.canvas; vid = o.video; ctx = cv.getContext('2d'); }

async function ensure() {
  if (seg) return;
  if (!loading) loading = (async () => {
    ui.status('Loading the body tracker…');
    const fs = await FilesetResolver.forVisionTasks(WASM);
    const mk = (m, d) => PoseLandmarker.createFromOptions(fs, { baseOptions: { modelAssetPath: POSE, delegate: d }, runningMode: m, numPoses: 1 });
    try { [poseI, poseV] = await Promise.all([mk('IMAGE', 'GPU'), mk('VIDEO', 'GPU')]); }
    catch (e) { [poseI, poseV] = await Promise.all([mk('IMAGE', 'CPU'), mk('VIDEO', 'CPU')]); }
    seg = await ImageSegmenter.createFromOptions(fs, { baseOptions: { modelAssetPath: SEG }, runningMode: 'IMAGE', outputCategoryMask: true, outputConfidenceMasks: false });
  })();
  try { await loading; } catch (e) { loading = null; ui.status('The body tracker could not load. Check your connection and try again.'); throw e; }
}

function loadImg(url) {
  return new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = url; });
}
function segment(source) {
  return new Promise(res => {
    let done = false;
    const take = r => { if (done || !r || !r.categoryMask) return; done = true; const m = r.categoryMask; const out = { w: m.width, h: m.height, a: m.getAsUint8Array().slice() }; if (r.close) r.close(); res(out); };
    const r = seg.segment(source, take);
    if (r) take(r);
    setTimeout(() => { if (!done) res(null); }, 4000);
  });
}

async function prepare() {
  const url = outfit.url; if (!url) return;
  outfit.ready = false; ui.status('Lifting the outfit off the model…');
  let im;
  try { im = await loadImg(url); } catch (e) { ui.status('This outfit photo could not be loaded for try-on.'); return; }
  const W = Math.min(720, im.naturalWidth), H = Math.round(im.naturalHeight * W / im.naturalWidth);
  const base = document.createElement('canvas'); base.width = W; base.height = H; base.getContext('2d').drawImage(im, 0, 0, W, H);
  let L, mask;
  try { const pr = poseI.detect(base); L = pr.landmarks && pr.landmarks[0]; mask = await segment(base); }
  catch (e) { ui.status('This photo cannot be used for try-on. Try another look, or use the boutique\'s own photos.'); return; }
  if (url !== outfit.url) return;
  if (!L || !mask) { ui.status('The model is not fully visible in this photo. Try another look.'); return; }
  const mc = document.createElement('canvas'); mc.width = mask.w; mc.height = mask.h;
  const mx = mc.getContext('2d'), id = mx.createImageData(mask.w, mask.h);
  // keep clothes and accessories, drop everything above the shoulders
  const neckY = Math.min(L[11].y, L[12].y) * mask.h - (Math.abs(L[11].x - L[12].x) * mask.w) * .18;
  for (let i = 0; i < mask.a.length; i++) { const c = mask.a[i], y = (i / mask.w) | 0; id.data[i * 4 + 3] = (c === 4 || c === 5) && y > neckY ? 255 : 0; }
  mx.putImageData(id, 0, 0);
  const cut = document.createElement('canvas'); cut.width = W; cut.height = H;
  const cx = cut.getContext('2d'); cx.drawImage(base, 0, 0); cx.globalCompositeOperation = 'destination-in'; cx.filter = 'blur(1.2px)'; cx.drawImage(mc, 0, 0, W, H); cx.filter = 'none'; cx.globalCompositeOperation = 'source-over';
  const p = i => ({ x: L[i].x * W, y: L[i].y * H });
  outfit.pts = { ls: p(11), rs: p(12), hip: mid(p(23), p(24)) }; outfit.cut = cut; outfit.ready = true;
  ui.status(mode === 'cam' ? 'Step back so your shoulders and hips are in view' : mode === 'photo' ? 'Fitted. Use the sliders to fine-tune' : 'Outfit ready');
  if (mode === 'photo') renderPhoto();
}

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
function affine(s, d) {
  const [x1, y1, x2, y2, x3, y3] = [s[0].x, s[0].y, s[1].x, s[1].y, s[2].x, s[2].y];
  const den = x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2); if (Math.abs(den) < 1e-6) return null;
  const f = k => [(d[0][k] * (y2 - y3) + d[1][k] * (y3 - y1) + d[2][k] * (y1 - y2)) / den, (d[0][k] * (x3 - x2) + d[1][k] * (x1 - x3) + d[2][k] * (x2 - x1)) / den, (d[0][k] * (x2 * y3 - x3 * y2) + d[1][k] * (x3 * y1 - x1 * y3) + d[2][k] * (x1 * y2 - x2 * y1)) / den];
  const [a, c, e] = f('x'), [b, dd, ff] = f('y'); return { a, b, c, d: dd, e, f: ff };
}
// target points from tracked landmarks; hips estimated from shoulders when they are not visible
function target(Lm, toPx) {
  const ls = toPx(Lm[11]), rs = toPx(Lm[12]);
  let hip;
  if ((Lm[23].visibility ?? 1) > .5 && (Lm[24].visibility ?? 1) > .5) hip = mid(toPx(Lm[23]), toPx(Lm[24]));
  else { const s = outfit.pts, sm = mid(s.ls, s.rs), v = { x: s.hip.x - sm.x, y: s.hip.y - sm.y }, k = Math.hypot(rs.x - ls.x, rs.y - ls.y) / Math.hypot(s.rs.x - s.ls.x, s.rs.y - s.ls.y), t = Math.atan2(rs.y - ls.y, rs.x - ls.x) - Math.atan2(s.rs.y - s.ls.y, s.rs.x - s.ls.x), dm = mid(ls, rs);
    hip = { x: dm.x + k * (v.x * Math.cos(t) - v.y * Math.sin(t)), y: dm.y + k * (v.x * Math.sin(t) + v.y * Math.cos(t)) }; }
  return { ls, rs, hip };
}
function drawOutfit(t) {
  if (!outfit.ready || hidden || !t) return;
  const s = outfit.pts, m = mid(t.ls, t.rs), dy = adj.y * cv.height;
  const d = [t.ls, t.rs, t.hip].map(p => ({ x: m.x + (p.x - m.x) * adj.size, y: m.y + (p.y - m.y) * adj.size + dy }));
  const M = affine([s.ls, s.rs, s.hip], d); if (!M) return;
  ctx.save(); ctx.globalAlpha = adj.alpha; ctx.setTransform(M.a, M.b, M.c, M.d, M.e, M.f);
  ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 12; ctx.drawImage(outfit.cut, 0, 0); ctx.restore(); ctx.setTransform(1, 0, 0, 1, 0, 0);
}
function fitCanvas() { const r = cv.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1), w = Math.round(r.width * k), h = Math.round(r.height * k); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } }
function cover(sw, sh) { const k = Math.max(cv.width / sw, cv.height / sh); return { k, dx: (cv.width - sw * k) / 2, dy: (cv.height - sh * k) / 2 }; }
const lerp = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });

function loop() {
  raf = requestAnimationFrame(loop);
  if (!vid.videoWidth) return;
  fitCanvas();
  const vw = vid.videoWidth, vh = vid.videoHeight, c = cover(vw, vh);
  ctx.save(); ctx.translate(cv.width, 0); ctx.scale(-1, 1); ctx.drawImage(vid, c.dx, c.dy, vw * c.k, vh * c.k); ctx.restore();
  if (!outfit.ready) return;
  let r; try { r = poseV.detectForVideo(vid, performance.now()); } catch (e) { return; }
  const L = r && r.landmarks && r.landmarks[0];
  if (L && (L[11].visibility ?? 1) > .4 && (L[12].visibility ?? 1) > .4) {
    const t = target(L, p => ({ x: cv.width - (c.dx + p.x * vw * c.k), y: c.dy + p.y * vh * c.k }));
    smooth = smooth ? { ls: lerp(smooth.ls, t.ls, .45), rs: lerp(smooth.rs, t.rs, .45), hip: lerp(smooth.hip, t.hip, .45) } : t;
    if (performance.now() - lastSeen > 1500) ui.status('Looking good. Tap the shutter to save a picture');
    lastSeen = performance.now();
  } else if (performance.now() - lastSeen > 1200) { smooth = null; ui.status('Step back so your shoulders and hips are in view'); }
  drawOutfit(smooth);
}

function renderPhoto() {
  if (mode !== 'photo' || !user) return;
  fitCanvas(); ctx.clearRect(0, 0, cv.width, cv.height);
  const c = cover(user.naturalWidth, user.naturalHeight);
  ctx.drawImage(user, c.dx, c.dy, user.naturalWidth * c.k, user.naturalHeight * c.k);
  if (!userPts) return;
  drawOutfit(target(userPts, p => ({ x: c.dx + p.x * user.naturalWidth * c.k, y: c.dy + p.y * user.naturalHeight * c.k })));
}

export function setOutfit(url) {
  if (!url || url === outfit.url) return;
  outfit.url = url; outfit.ready = false;
  if (seg) prepare();
}
export async function startCamera() {
  try { await ensure(); } catch (e) { return false; }
  stop();
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 1280 } }, audio: false });
  } catch (e) {
    ui.status(e && e.name === 'NotAllowedError' ? 'Camera access was blocked. Allow it in your browser, or use a photo instead.' : 'No camera was found. Use a photo instead.');
    return false;
  }
  vid.srcObject = stream; await vid.play().catch(() => {});
  mode = 'cam'; smooth = null; lastSeen = 0;
  if (!outfit.ready) prepare();
  loop(); return true;
}
export async function usePhoto(file) {
  try { await ensure(); } catch (e) { return; }
  stop();
  user = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  mode = 'photo'; ui.status('Finding your shoulders…');
  const r = poseI.detect(user); userPts = r.landmarks && r.landmarks[0];
  if (!userPts) ui.status('We could not find you in this photo. Try a full or half-body photo facing the camera.');
  if (!outfit.ready) await prepare(); else { ui.status('Fitted. Use the sliders to fine-tune'); }
  renderPhoto();
}
export function stop() {
  cancelAnimationFrame(raf); raf = 0;
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
  mode = null; user = null; userPts = null; smooth = null;
  if (ctx) ctx.clearRect(0, 0, cv.width, cv.height);
}
export function snapshot() { try { return cv.toDataURL('image/png'); } catch (e) { return null; } }
export function hide(v) { hidden = v; if (mode === 'photo') renderPhoto(); }
export function adjust(a) { adj = { ...adj, ...a }; if (mode === 'photo') renderPhoto(); }
addEventListener('resize', () => { if (mode === 'photo') renderPhoto(); });
