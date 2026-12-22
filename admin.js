/* Aarani Admin · store dashboard, orders, catalogue and storefront content.
   Talks to Supabase directly: GoTrue for sign-in, PostgREST for data, Storage for photos and videos.
   Row-level security only lets a user with app_metadata.role = 'admin' write. */
(() => {
const B = window.BACKEND, T = window.TYPES, COLS = window.COLLECTIONS;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const kfmt = n => n >= 1e7 ? '₹' + (n / 1e7).toFixed(2) + ' Cr' : n >= 1e5 ? '₹' + (n / 1e5).toFixed(2) + ' L' : inr(n);
const day = d => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const dayY = d => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const IMGU = v => !v ? '' : /^(https?:|data:|blob:)/.test(v) ? v : /\.(mp4|webm|mov)$/.test(v) ? v : `assets/gen/${v}.webp`;
const slug = s => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
let tt; const toast = (m, bad) => { const t = $('#toast'); t.textContent = m; t.className = 'toast on' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => t.className = 'toast', 3200); };

/* ---------- auth ---------- */
let sess = null; try { sess = JSON.parse(localStorage.getItem('aarani-admin')); } catch (e) {}
const keep = s => { sess = s; try { s ? localStorage.setItem('aarani-admin', JSON.stringify(s)) : localStorage.removeItem('aarani-admin'); } catch (e) {} };
async function auth(grant, body) {
  const r = await fetch(`${B.url}/auth/v1/token?grant_type=${grant}`, { method: 'POST', headers: { apikey: B.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error_description || j.msg || 'Sign-in failed');
  if (j.user?.app_metadata?.role !== 'admin') throw new Error('This account is not a store admin.');
  keep({ at: j.access_token, rt: j.refresh_token, exp: Date.now() + j.expires_in * 1000, email: j.user.email }); return sess;
}
async function token() {
  if (!sess) throw new Error('signed out');
  if (Date.now() > sess.exp - 60e3) { try { await auth('refresh_token', { refresh_token: sess.rt }); } catch (e) { keep(null); showLogin(); throw e; } }
  return sess.at;
}
async function api(path, { method = 'GET', body, prefer } = {}) {
  const h = { apikey: B.key, Authorization: `Bearer ${await token()}` };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (prefer) h.Prefer = prefer;
  const r = await fetch(`${B.url}/rest/v1/${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  if (r.status === 401) { keep(null); showLogin(); throw new Error('Your session ended. Sign in again.'); }
  const txt = await r.text(); const j = txt ? JSON.parse(txt) : null;
  if (!r.ok) throw new Error(j?.message || j?.hint || `Request failed (${r.status})`);
  return j;
}
const list = (t, q = '') => api(`${t}?select=*${q}`);
const insert = (t, row) => api(t, { method: 'POST', body: row, prefer: 'return=representation' }).then(r => r[0]);
const patch = (t, id, row, key = 'id') => api(`${t}?${key}=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body: row, prefer: 'return=representation' }).then(r => r[0]);
const del = (t, id, key = 'id') => api(`${t}?${key}=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
async function upload(file, folder) {
  const path = `${folder}/${Date.now().toString(36)}-${slug(file.name.replace(/\.[^.]+$/, ''))}.${(file.name.split('.').pop() || 'bin').toLowerCase()}`;
  const r = await fetch(`${B.url}/storage/v1/object/media/${path}`, { method: 'POST', headers: { apikey: B.key, Authorization: `Bearer ${await token()}`, 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'true' }, body: file });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.message || 'Upload failed'); }
  return `${B.url}/storage/v1/object/public/media/${path}`;
}

/* ---------- shell ---------- */
function showLogin() { $('#app').hidden = true; $('#login').hidden = false; setTimeout(() => $('#loginForm').password.focus(), 50); }
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, m = $('#loginMsg'); m.textContent = 'Signing in…'; m.className = 'msg';
  try { await auth('password', { email: f.email.value.trim(), password: f.password.value }); m.textContent = ''; boot(); }
  catch (x) { m.textContent = x.message === 'Invalid login credentials' ? 'That email and password do not match.' : x.message; m.className = 'msg bad'; }
});
$('#logout').addEventListener('click', () => { keep(null); showLogin(); });
$('#menuBtn').addEventListener('click', () => document.body.classList.toggle('nav-open'));
$('#nav').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) { location.hash = b.dataset.view; document.body.classList.remove('nav-open'); } });
addEventListener('hashchange', () => route());
function boot() { $('#login').hidden = true; $('#app').hidden = false; $('#who').textContent = sess.email; route(); }

const VIEWS = {};
let current = null;
async function route() {
  if (!sess) return showLogin();
  const v = (location.hash.slice(1) || 'dashboard').split('/')[0], view = VIEWS[v] ? v : 'dashboard';
  $$('#nav [data-view]').forEach(b => b.toggleAttribute('aria-current', b.dataset.view === view));
  current = view; const V = VIEWS[view];
  $('#title').textContent = V.title; $('#sub').textContent = V.sub || ''; $('#actions').innerHTML = ''; $('#filters').innerHTML = ''; $('#view').innerHTML = '<p class="loading">Loading…</p>';
  document.title = `${V.title} · Aarani Admin`;
  try { await V.render(); } catch (x) { $('#view').innerHTML = `<p class="empty bad">${esc(x.message)}</p>`; }
}

/* ---------- tooltip for charts ---------- */
document.addEventListener('pointermove', e => {
  const t = e.target.closest?.('[data-tip]'), tip = $('#tip');
  if (!t) { tip.hidden = true; return; }
  tip.innerHTML = t.dataset.tip; tip.hidden = false;
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.min(innerWidth - w - 8, Math.max(8, e.clientX - w / 2)) + 'px';
  tip.style.top = (e.clientY - h - 14 < 8 ? e.clientY + 18 : e.clientY - h - 14) + 'px';
});

/* ---------- modal & forms ---------- */
const HINTS = {
  product: 'Product photo: portrait 2:3, at least 1200 × 1800 px. JPG or WebP, under 5 MB. Full outfit visible, plain background.',
  productVideo: 'Product video (optional): vertical 9:16, 1080 × 1920 px. MP4 (H.264), 6 to 20 seconds, under 40 MB.',
  bannerImg: 'Banner poster: landscape 16:9, 1920 × 1080 px. JPG or WebP, under 5 MB. Shown before the video plays.',
  bannerVideo: 'One walking video for every screen: landscape 16:9, 1920 × 1080 px, MP4 (H.264), 8 to 15 seconds, no sound, under 40 MB. Phones show a tall slice of it, chosen with the focus slider below, so keep the models walking through the centre third of the frame.',
  reelVideo: 'Reel video: vertical 9:16, 1080 × 1920 px. MP4 (H.264), up to 60 seconds, under 50 MB.',
  reelPoster: 'Reel cover: vertical 9:16, 1080 × 1920 px. JPG or WebP, under 3 MB.',
  offerImg: 'Offer image (optional): portrait 4:5, 1200 × 1500 px. JPG or WebP, under 3 MB.',
};
const RATIO = { product: [2, 3], productVideo: [9, 16], bannerImg: [16, 9], bannerVideo: [16, 9], reelVideo: [9, 16], reelPoster: [9, 16], offerImg: [4, 5] };
const MAXMB = { image: 5, video: 50 };
function openModal(title, html, foot) {
  $('#mTitle').textContent = title; $('#mBody').innerHTML = html; $('#mFoot').innerHTML = foot || '';
  const m = $('#modal'); m.hidden = false; requestAnimationFrame(() => m.classList.add('on'));
  setTimeout(() => $('#mBody input:not([type=hidden]), #mBody textarea, #mBody select')?.focus(), 60);
}
function closeModal() { const m = $('#modal'); m.classList.remove('on'); setTimeout(() => m.hidden = true, 220); }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });

/* field types: text, textarea, number, money, bool, select, date, media (image|video with hint key), tags, products */
function fieldHTML(f, v) {
  const id = 'f_' + f.k, req = f.req ? 'required' : '', note = f.note ? `<small class="note">${esc(f.note)}</small>` : '';
  if (f.t === 'bool') return `<label class="sw"><input type="checkbox" name="${f.k}" ${v ?? f.def ? 'checked' : ''}><span></span>${esc(f.l)}</label>`;
  if (f.t === 'textarea') return `<label for="${id}">${esc(f.l)}${note}<textarea id="${id}" name="${f.k}" rows="${f.rows || 3}" ${req} maxlength="${f.max || 800}">${esc(v ?? '')}</textarea></label>`;
  if (f.t === 'select') return `<label for="${id}">${esc(f.l)}${note}<select id="${id}" name="${f.k}" ${req}>${(f.k === 'product_id' ? [['', 'None'], ...PRODS.map(p => [p.id, p.name])] : f.opts).map(([a, b]) => `<option value="${esc(a)}" ${String(v ?? f.def ?? '') === String(a) ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`;
  if (f.t === 'focus') return `<div class="focus-f"><span class="lbl">${esc(f.l)}</span><p class="ratio-hint">Phones are tall, so they show only a slice of the video. Drag the slider until the models sit inside the bright box.</p>
    <div class="focus-prev" id="focusPrev" style="--fx:${v ?? 50}"><div class="fp-media"></div><i class="fp-win"></i></div>
    <input type="range" name="${f.k}" min="0" max="100" value="${v ?? 50}" aria-label="Phone focus, left to right"><div class="fp-ends"><span>Left</span><span>Centre</span><span>Right</span></div></div>`;
  if (f.t === 'products') return `<fieldset class="pick"><legend>${esc(f.l)}</legend>${note}<div class="pick-list">${PRODS.map(p => `<label title="${esc(p.name)}"><input type="checkbox" name="${f.k}" value="${esc(p.id)}" ${(v || []).includes(p.id) ? 'checked' : ''}><img src="${esc(IMGU(p.img))}" alt=""><span>${esc(p.name)}</span></label>`).join('')}</div></fieldset>`;
  if (f.t === 'media') {
    const isV = f.kind === 'video';
    return `<div class="media-f" data-k="${f.k}" data-kind="${f.kind}" data-hint="${f.hint}"><span class="lbl">${esc(f.l)}</span>
      <div class="media-row"><div class="media-prev">${v ? (isV || /\.(mp4|webm|mov)(\?|$)/.test(v) ? `<video src="${esc(IMGU(v))}" muted playsinline></video>` : `<img src="${esc(IMGU(v))}" alt="">`) : '<span>No file</span>'}</div>
      <div class="media-ctl"><p class="ratio-hint">${esc(HINTS[f.hint])}</p>
        <label class="btn line small file-btn">Upload ${isV ? 'video' : 'photo'}<input type="file" accept="${isV ? 'video/mp4,video/webm,video/quicktime' : 'image/jpeg,image/png,image/webp,image/avif'}" hidden></label>
        <input class="url-in" name="${f.k}" value="${esc(v ?? '')}" placeholder="…or paste a link" aria-label="${esc(f.l)} link">
        <p class="media-check" role="status"></p></div></div></div>`;
  }
  const type = f.t === 'number' || f.t === 'money' ? 'number' : f.t === 'date' ? 'datetime-local' : 'text';
  const val = f.t === 'date' && v ? new Date(v).toISOString().slice(0, 16) : f.t === 'tags' ? (v || []).join(', ') : (v ?? f.def ?? '');
  return `<label for="${id}">${esc(f.l)}${note}<input id="${id}" name="${f.k}" type="${type}" value="${esc(val)}" ${req} ${f.t === 'money' || f.t === 'number' ? `min="${f.min ?? 0}" step="${f.step || 1}"` : ''} ${f.max && type === 'text' ? `maxlength="${f.max}"` : ''} ${f.ph ? `placeholder="${esc(f.ph)}"` : ''}></label>`;
}
function formHTML(fields, row = {}) { return `<form class="mform" id="mform" novalidate>${fields.map(f => f.row ? `<div class="frow">${f.row.map(x => fieldHTML(x, row[x.k])).join('')}</div>` : f.h ? `<h3 class="fh">${esc(f.h)}</h3>` : fieldHTML(f, row[f.k])).join('')}</form>`; }
const flat = fields => fields.flatMap(f => f.row || (f.k ? [f] : []));
function readForm(fields) {
  const f = $('#mform'), out = {};
  for (const x of flat(fields)) {
    if (x.t === 'bool') out[x.k] = f.elements[x.k].checked;
    else if (x.t === 'focus') out[x.k] = Math.round(+f.elements[x.k].value);
    else if (x.t === 'products') out[x.k] = $$(`input[name="${x.k}"]:checked`, f).map(i => i.value);
    else if (x.t === 'tags') out[x.k] = f.elements[x.k].value.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    else {
      const v = f.elements[x.k].value.trim();
      if (x.req && !v) throw new Error(`${x.l} is required.`);
      out[x.k] = x.t === 'number' || x.t === 'money' ? (v === '' ? (x.req ? 0 : null) : Number(v)) : x.t === 'date' ? (v ? new Date(v).toISOString() : null) : (v || (x.nullable === false ? '' : null));
    }
  }
  return out;
}
/* media inputs: check ratio and size as soon as a file is chosen, then upload it */
document.addEventListener('change', async e => {
  const inp = e.target; if (!(inp.type === 'file' && inp.closest('.media-f'))) return;
  const box = inp.closest('.media-f'), file = inp.files[0]; if (!file) return;
  const kind = box.dataset.kind, hint = box.dataset.hint, [rw, rh] = RATIO[hint], chk = $('.media-check', box), prev = $('.media-prev', box);
  const mb = file.size / 1048576, max = kind === 'video' ? (hint === 'reelVideo' ? 50 : 40) : MAXMB.image;
  if (mb > max) { chk.className = 'media-check bad'; chk.textContent = `This file is ${mb.toFixed(1)} MB. Keep it under ${max} MB.`; inp.value = ''; return; }
  const url = URL.createObjectURL(file);
  const dims = await new Promise(res => {
    if (kind === 'video') { const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true; v.onloadedmetadata = () => res([v.videoWidth, v.videoHeight, v.duration]); v.onerror = () => res([0, 0]); v.src = url; }
    else { const i = new Image(); i.onload = () => res([i.naturalWidth, i.naturalHeight]); i.onerror = () => res([0, 0]); i.src = url; }
  });
  prev.innerHTML = kind === 'video' ? `<video src="${url}" muted playsinline autoplay loop></video>` : `<img src="${url}" alt="">`;
  const [w, h, dur] = dims, ok = w && Math.abs(w / h - rw / rh) < .04;
  chk.className = 'media-check ' + (ok ? 'ok' : 'warn');
  chk.textContent = w ? `${w} × ${h} px${dur ? `, ${Math.round(dur)} s` : ''}, ${mb.toFixed(1)} MB. ${ok ? `Matches ${rw}:${rh}.` : `Recommended ratio is ${rw}:${rh}; this one is about ${(w / h).toFixed(2)}:1 and will be cropped.`} Uploading…` : 'Uploading…';
  box.classList.add('busy');
  try { const u = await upload(file, hint); $('.url-in', box).value = u; chk.textContent = chk.textContent.replace('Uploading…', 'Uploaded.'); }
  catch (x) { chk.className = 'media-check bad'; chk.textContent = x.message; }
  finally { box.classList.remove('busy'); }
});

/* the phone-crop preview follows the slider and whichever video or poster is in the form */
function syncFocus() {
  const fp = $('#focusPrev'); if (!fp) return;
  const f = $('#mform'), vid = f.elements.video?.value, img = f.elements.img?.value, box = $('.fp-media', fp);
  const want = vid ? `<video src="${esc(IMGU(vid))}" muted playsinline autoplay loop></video>` : img ? `<img src="${esc(IMGU(img))}" alt="">` : '';
  if (box.dataset.src !== (vid || img || '')) { box.innerHTML = want; box.dataset.src = vid || img || ''; }
  fp.style.setProperty('--fx', f.elements.focus_x.value);
}
document.addEventListener('input', e => { if (e.target.closest('#mform')) syncFocus(); });
new MutationObserver(() => syncFocus()).observe(document.getElementById('mBody'), { childList: true });
setInterval(syncFocus, 1500);   // picks up a finished upload, whose URL is set by script

/* ---------- data caches ---------- */
let PRODS = [], ORDERS = null, CUSTS = null;
async function loadProducts() { PRODS = await list('products', '&order=sort.asc,created_at.asc'); return PRODS; }
async function loadOrders(force) { if (!ORDERS || force) ORDERS = await list('orders', ',customers(id,name,phone,email,gender,age_group,city)&order=created_at.desc&limit=5000'); return ORDERS; }
async function loadCustomers(force) { if (!CUSTS || force) CUSTS = await list('customers', '&order=created_at.desc&limit=5000'); return CUSTS; }

/* ---------- filters (shared by every list) ---------- */
const F = { range: '30', from: '', to: '', cat: '', gender: '', channel: '', status: '', q: '', age: '', city: '', stock: '', active: '', source: '' };
const RANGES = [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last 12 months'], ['all', 'All time'], ['custom', 'Custom dates']];
const STATUSES = ['placed', 'confirmed', 'fitting', 'ready', 'delivered', 'returned', 'cancelled'];
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
function filterBar(keys, onChange) {
  const sel = (k, label, opts) => `<label class="fl"><span>${label}</span><select data-f="${k}"><option value="">All</option>${opts.map(([a, b]) => `<option value="${esc(a)}" ${F[k] === a ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>`;
  const parts = {
    range: `<label class="fl"><span>Date</span><select data-f="range">${RANGES.map(([a, b]) => `<option value="${a}" ${F.range === a ? 'selected' : ''}>${b}</option>`).join('')}</select></label>${F.range === 'custom' ? `<label class="fl"><span>From</span><input type="date" data-f="from" value="${F.from}"></label><label class="fl"><span>To</span><input type="date" data-f="to" value="${F.to}"></label>` : ''}`,
    cat: sel('cat', 'Category', Object.entries(T).map(([k, v]) => [k, v.label])),
    gender: sel('gender', 'Gender', [['Woman', 'Women'], ['Man', 'Men'], ['Other', 'Other'], ['Prefer not to say', 'Not said']]),
    age: sel('age', 'Age group', ['Under 18', '18-24', '25-34', '35-44', '45-54', '55+'].map(a => [a, a])),
    channel: sel('channel', 'Channel', [['website', 'Website'], ['whatsapp', 'WhatsApp'], ['walk-in', 'Walk-in']]),
    status: sel('status', 'Status', STATUSES.map(s => [s, cap(s)])),
    city: sel('city', 'City', [...new Set((CUSTS || []).map(c => c.city).filter(Boolean))].sort().map(c => [c, c])),
    stock: sel('stock', 'Stock', [['out', 'Sold out'], ['low', 'Low (3 or less)'], ['ok', 'In stock']]),
    active: sel('active', 'Visibility', [['1', 'Live on site'], ['0', 'Hidden']]),
    source: sel('source', 'Source', [['google', 'Google'], ['site', 'Website'], ['pending', 'Waiting for approval']]),
    q: `<label class="fl grow"><span>Search</span><input type="search" data-f="q" value="${esc(F.q)}" placeholder="${current === 'orders' ? 'Bill no, name, phone or piece' : current === 'customers' ? 'Name, phone or email' : 'Search by name'}"></label>`
  };
  $('#filters').innerHTML = keys.map(k => parts[k]).join('') + `<button class="link reset" id="fReset">Clear filters</button>`;
  $('#filters').oninput = e => { const k = e.target.dataset.f; if (!k) return; F[k] = e.target.value; if (k === 'range') { filterBar(keys, onChange); } if (k !== 'q' || e.type === 'input') onChange(); };
  $('#fReset').onclick = () => { Object.assign(F, { range: '30', from: '', to: '', cat: '', gender: '', channel: '', status: '', q: '', age: '', city: '', stock: '', active: '', source: '' }); filterBar(keys, onChange); onChange(); };
}
function window_() {
  const now = Date.now();
  if (F.range === 'all') return [0, now + 864e5, null];
  if (F.range === 'custom') { const a = F.from ? +new Date(F.from) : 0, b = F.to ? +new Date(F.to) + 864e5 : now + 864e5; return [a, b, a ? [a - (b - a), a] : null]; }
  const n = +F.range * 864e5; return [now - n, now + 1, [now - 2 * n, now - n]];
}
const matchQ = (s) => !F.q || s.toLowerCase().includes(F.q.toLowerCase());
function filterOrders(os, win) {
  const [a, b] = win;
  return os.filter(o => { const t = +new Date(o.created_at), c = o.customers || {};
    return t >= a && t < b && (!F.gender || c.gender === F.gender) && (!F.age || c.age_group === F.age) && (!F.channel || o.channel === F.channel) && (!F.status || o.status === F.status)
      && (!F.cat || o.items.some(l => l.type === F.cat)) && matchQ(`${o.number} ${c.name} ${c.phone} ${o.items.map(l => l.name).join(' ')}`); });
}
/* revenue of an order: the bill total, or with a category filter the share of its lines in that category */
const lineRev = (o, l) => o.subtotal ? l.amount * (o.total / o.subtotal) : l.amount;
const rev = o => o.status === 'cancelled' ? 0 : F.cat ? o.items.filter(l => l.type === F.cat).reduce((n, l) => n + lineRev(o, l), 0) : o.total;
const units = o => o.items.filter(l => !F.cat || l.type === F.cat).reduce((n, l) => n + l.qty, 0);
function csv(name, rows) {
  const s = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + s], { type: 'text/csv' })); a.download = name; a.click();
}

/* ---------- charts (hand-built SVG/HTML, hover tooltips) ---------- */
const SERIES = ['#2a6fb0', '#c8642a', '#1f9a8a', '#8a4f9e'];   // validated categorical order (light surface)
const MAIN = '#5E5D46';
function lineChart(points, { money = true } = {}) {
  if (!points.length) return '<p class="empty">No orders in this period.</p>';
  const W = 760, H = 240, L = 56, R = 14, Tp = 14, Bt = 28, max = Math.max(1, ...points.map(p => p.v));
  const nice = (() => { const e = Math.pow(10, Math.floor(Math.log10(max))), m = max / e; return (m <= 2 ? 2 : m <= 5 ? 5 : 10) * e; })();
  const x = i => L + (points.length === 1 ? (W - L - R) / 2 : i * (W - L - R) / (points.length - 1)), y = v => Tp + (H - Tp - Bt) * (1 - v / nice);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const grid = [0, .25, .5, .75, 1].map(g => `<line x1="${L}" x2="${W - R}" y1="${y(nice * g)}" y2="${y(nice * g)}" class="g"/><text x="${L - 8}" y="${y(nice * g) + 4}" text-anchor="end" class="ax">${money ? kfmt(nice * g).replace('₹', '₹') : Math.round(nice * g)}</text>`).join('');
  const step = Math.ceil(points.length / 7);
  const xl = points.map((p, i) => i % step === 0 || i === points.length - 1 ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="ax">${esc(p.l)}</text>` : '').join('');
  const bw = (W - L - R) / Math.max(1, points.length - 1);
  const hits = points.map((p, i) => `<g class="hit" data-tip="<b>${esc(p.full || p.l)}</b><br>${money ? inr(p.v) : p.v} · ${p.n} order${p.n === 1 ? '' : 's'}"><rect x="${x(i) - bw / 2}" y="${Tp}" width="${bw}" height="${H - Tp - Bt}"/><line x1="${x(i)}" x2="${x(i)}" y1="${Tp}" y2="${H - Bt}" class="cross"/><circle cx="${x(i)}" cy="${y(p.v)}" r="4.5" class="dot"/></g>`).join('');
  return `<svg class="chart line" viewBox="0 0 ${W} ${H}" role="img" aria-label="Revenue over time">${grid}<path d="${path}L${x(points.length - 1)},${H - Bt}L${x(0)},${H - Bt}Z" class="area"/><path d="${path}" class="ln"/>${xl}${hits}</svg>`;
}
function hbars(rows, { money = true, color = MAIN } = {}) {
  if (!rows.length) return '<p class="empty">Nothing to show for these filters.</p>';
  const max = Math.max(1, ...rows.map(r => r.v));
  return `<div class="hb">${rows.map(r => `<div class="hb-r" data-tip="<b>${esc(r.l)}</b><br>${money ? inr(r.v) : r.v}${r.sub ? ' · ' + esc(r.sub) : ''}"><span class="hb-l">${esc(r.l)}</span><span class="hb-t"><i style="width:${Math.max(1.5, r.v / max * 100)}%;background:${r.c || color}"></i></span><span class="hb-v">${money ? kfmt(r.v) : r.v}</span></div>`).join('')}</div>`;
}
function seg(parts, { money = false } = {}) {
  const tot = parts.reduce((n, p) => n + p.v, 0) || 1;
  return `<div class="seg"><div class="seg-bar">${parts.map((p, i) => p.v ? `<i style="flex:${p.v};background:${SERIES[i]}" data-tip="<b>${esc(p.l)}</b><br>${money ? inr(p.v) : p.v} · ${Math.round(p.v / tot * 100)}%"></i>` : '').join('')}</div>
    <ul class="legend">${parts.map((p, i) => `<li><i style="background:${SERIES[i]}"></i>${esc(p.l)} <b>${Math.round(p.v / tot * 100)}%</b> <small>${money ? kfmt(p.v) : p.v}</small></li>`).join('')}</ul></div>`;
}

/* ---------- dashboard ---------- */
VIEWS.dashboard = {
  title: 'Dashboard', sub: 'Sales, customers and stock at a glance',
  async render() {
    await Promise.all([loadOrders(true), loadProducts(), loadCustomers()]);
    $('#actions').innerHTML = `<button class="btn line" id="exp">Export orders CSV</button><a class="btn solid" href="./" target="_blank" rel="noopener">View shop</a>`;
    const draw = () => {
      const win = window_(), os = filterOrders(ORDERS, win), prev = win[2] ? filterOrders(ORDERS, win[2]) : null;
      const sum = a => a.reduce((n, o) => n + rev(o), 0), live = a => a.filter(o => o.status !== 'cancelled');
      const k = a => ({ rev: sum(a), n: live(a).length, aov: live(a).length ? sum(a) / live(a).length : 0, cust: new Set(live(a).map(o => o.customer_id)).size, units: live(a).reduce((n, o) => n + units(o), 0),
        rent: live(a).reduce((n, o) => n + o.items.filter(l => l.mode === 'rent' && (!F.cat || l.type === F.cat)).reduce((m, l) => m + l.qty, 0), 0),
        back: a.length ? a.filter(o => o.status === 'returned' || o.status === 'cancelled').length / a.length : 0, disc: live(a).reduce((n, o) => n + (o.discount || 0), 0) });
      const c = k(os), p = prev ? k(prev) : null;
      const delta = (a, b, inv) => { if (!p || !b) return ''; const d = (a - b) / b * 100; const up = d >= 0; return `<span class="dl ${up !== !!inv ? 'up' : 'down'}">${up ? '▲' : '▼'} ${Math.abs(d).toFixed(0)}%</span>`; };
      const kpis = [
        ['Revenue', kfmt(c.rev), delta(c.rev, p?.rev), 'After offers, with GST. Cancelled orders excluded.'],
        ['Orders', c.n, delta(c.n, p?.n), 'Orders not cancelled'],
        ['Average bill', inr(c.aov), delta(c.aov, p?.aov), 'Revenue ÷ orders'],
        ['Customers who ordered', c.cust, delta(c.cust, p?.cust), 'Unique phone numbers'],
        ['Pieces out', c.units, delta(c.units, p?.units), `${c.units ? Math.round(c.rent / c.units * 100) : 0}% rented, the rest sold`],
        ['Returned or cancelled', Math.round(c.back * 100) + '%', delta(c.back, p?.back, true), 'Share of all orders in the period'],
      ];
      // revenue over time: daily up to 45 days, else weekly
      const [a, b] = win, start = a || Math.min(...ORDERS.map(o => +new Date(o.created_at))), span = (Math.min(b, Date.now()) - start) / 864e5, wk = span > 45;
      const buckets = new Map();
      for (let t = new Date(new Date(start).toDateString()).getTime(); t <= Math.min(b, Date.now()); t += (wk ? 7 : 1) * 864e5) buckets.set(t, { v: 0, n: 0, t });
      const keys = [...buckets.keys()];
      os.forEach(o => { const t = +new Date(o.created_at); let kx = keys[0]; for (const kk of keys) { if (kk <= t) kx = kk; else break; } const bk = buckets.get(kx); if (bk && o.status !== 'cancelled') { bk.v += rev(o); bk.n++; } });
      const pts = [...buckets.values()].map(x => ({ v: Math.round(x.v), n: x.n, l: day(x.t), full: wk ? `Week of ${day(x.t)}` : dayY(x.t) }));
      // breakdowns
      const byCat = {}, byProd = {}, byAge = {}, byGender = {}, byChan = {}, byStatus = {};
      os.forEach(o => {
        const cu = o.customers || {}, r = rev(o);
        byStatus[o.status] = (byStatus[o.status] || 0) + 1;
        if (o.status === 'cancelled') return;
        o.items.forEach(l => { if (F.cat && l.type !== F.cat) return; const v = lineRev(o, l); byCat[l.type] = (byCat[l.type] || 0) + v; const bp = byProd[l.id] ||= { v: 0, q: 0, name: l.name, img: l.img }; bp.v += v; bp.q += l.qty; });
        byAge[cu.age_group || 'Not given'] = (byAge[cu.age_group || 'Not given'] || 0) + r;
        byGender[cu.gender || 'Not given'] = (byGender[cu.gender || 'Not given'] || 0) + r;
        byChan[o.channel] = (byChan[o.channel] || 0) + r;
      });
      const top = Object.entries(byProd).sort((x, y) => y[1].v - x[1].v).slice(0, 8);
      const low = PRODS.filter(p => p.active && p.stock <= 2).sort((x, y) => x.stock - y.stock).slice(0, 8);
      $('#view').innerHTML = `
        <div class="kpis">${kpis.map(([l, v, d, h]) => `<div class="kpi" title="${esc(h)}"><span>${l}</span><b>${v}</b>${d}<small>${p ? 'vs previous period' : esc(h)}</small></div>`).join('')}</div>
        <div class="grid g-2-1">
          <article class="panel"><header><h2>Revenue over time</h2><p>${wk ? 'Weekly' : 'Daily'} totals, ${RANGES.find(r => r[0] === F.range)[1].toLowerCase()}</p></header>${lineChart(pts)}</article>
          <article class="panel"><header><h2>Orders by status</h2><p>Every order in the period</p></header>${hbars(STATUSES.map(s => ({ l: cap(s), v: byStatus[s] || 0 })).filter(r => r.v), { money: false })}</article>
        </div>
        <div class="grid g-3">
          <article class="panel"><header><h2>Revenue by category</h2></header>${hbars(Object.entries(byCat).sort((x, y) => y[1] - x[1]).map(([kk, v]) => ({ l: T[kk]?.label || kk, v })))}</article>
          <article class="panel"><header><h2>Revenue by age group</h2></header>${hbars(['18-24', '25-34', '35-44', '45-54', '55+', 'Under 18', 'Not given'].filter(x => byAge[x]).map(x => ({ l: x.replace('-', ' to '), v: byAge[x] })))}</article>
          <article class="panel"><header><h2>Who buys, and where</h2></header>
            <p class="seg-h">By gender</p>${seg(['Woman', 'Man', 'Other', 'Prefer not to say'].map(g => ({ l: g === 'Woman' ? 'Women' : g === 'Man' ? 'Men' : g, v: Math.round(byGender[g] || 0) })).filter(x => x.v), { money: true })}
            <p class="seg-h">By channel</p>${seg([['website', 'Website'], ['whatsapp', 'WhatsApp'], ['walk-in', 'Walk-in']].map(([kk, l]) => ({ l, v: Math.round(byChan[kk] || 0) })), { money: true })}</article>
        </div>
        <div class="grid g-2">
          <article class="panel"><header><h2>Best-selling pieces</h2><a class="link" href="#products">All products</a></header>
            ${top.length ? `<table class="tbl compact"><thead><tr><th>Piece</th><th class="n">Pieces</th><th class="n">Revenue</th></tr></thead><tbody>${top.map(([, x]) => `<tr><td><span class="pc"><img src="${esc(IMGU(x.img))}" alt="">${esc(x.name)}</span></td><td class="n">${x.q}</td><td class="n">${inr(x.v)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No sales in this period.</p>'}</article>
          <article class="panel"><header><h2>Running low</h2><a class="link" href="#products">Restock</a></header>
            ${low.length ? `<table class="tbl compact"><thead><tr><th>Piece</th><th class="n">In stock</th></tr></thead><tbody>${low.map(x => `<tr><td><span class="pc"><img src="${esc(IMGU(x.img))}" alt="">${esc(x.name)}</span></td><td class="n"><span class="pill ${x.stock ? 'warn' : 'bad'}">${x.stock ? x.stock + ' left' : 'Sold out'}</span></td></tr>`).join('')}</tbody></table>` : '<p class="empty">Every piece has 3 or more in stock.</p>'}</article>
        </div>
        <article class="panel"><header><h2>Latest orders</h2><a class="link" href="#orders">All orders</a></header>${orderTable(os.slice(0, 8), true)}</article>`;
      $('#exp').onclick = () => exportOrders(os);
    };
    filterBar(['range', 'cat', 'gender', 'age', 'channel', 'status'], draw); draw();
  }
};
function exportOrders(os) { csv(`aarani-orders-${new Date().toISOString().slice(0, 10)}.csv`, [['Bill no', 'Date', 'Customer', 'Phone', 'Gender', 'Age group', 'City', 'Channel', 'Status', 'Items', 'Subtotal', 'Discount', 'Offer', 'GST', 'Total'], ...os.map(o => { const c = o.customers || {}; return [o.number, new Date(o.created_at).toISOString(), c.name, c.phone, c.gender, c.age_group, c.city, o.channel, o.status, o.items.map(l => `${l.name} x${l.qty} (${l.mode})`).join('; '), o.subtotal, o.discount, o.offer_code, o.tax, o.total]; })]); }

/* ---------- orders ---------- */
function orderTable(os, compact) {
  if (!os.length) return '<p class="empty">No orders match these filters.</p>';
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Bill</th><th>Date</th><th>Customer</th><th>Items</th><th>Channel</th><th>Status</th><th class="n">Total</th>${compact ? '' : '<th></th>'}</tr></thead><tbody>${os.map(o => { const c = o.customers || {}; return `<tr>
    <td><button class="link strong" data-bill="${o.id}">${esc(o.number)}</button></td><td>${day(o.created_at)}</td>
    <td>${esc(c.name || '')}<small>${esc(c.phone || '')}</small></td><td>${o.items.reduce((n, l) => n + l.qty, 0)} · ${esc(o.items[0]?.name || '')}${o.items.length > 1 ? ` +${o.items.length - 1}` : ''}</td><td>${cap(o.channel)}</td>
    <td>${compact ? `<span class="pill s-${o.status}">${cap(o.status)}</span>` : `<select class="st-sel s-${o.status}" data-status="${o.id}" aria-label="Status of ${esc(o.number)}">${STATUSES.map(s => `<option value="${s}" ${s === o.status ? 'selected' : ''}>${cap(s)}</option>`).join('')}</select>`}</td>
    <td class="n">${inr(o.total)}${o.discount ? `<small>${esc(o.offer_code || 'offer')} −${inr(o.discount)}</small>` : ''}</td>${compact ? '' : `<td class="n"><button class="icon sm" data-del-order="${o.id}" aria-label="Delete ${esc(o.number)}"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg></button></td>`}</tr>`; }).join('')}</tbody></table></div>`;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-bill]'); if (b) { const o = ORDERS?.find(x => x.id === b.dataset.bill); if (o) showBill(o); } });
function showBill(o) {
  const c = o.customers || {};
  openModal(`Bill ${o.number}`, `<div class="bill" id="billPaper"><header><div><p class="bill-logo">Aarani</p><small>Boutique · 12 Temple Car Street, Mylapore, Chennai 600004</small></div><dl><div><dt>Bill no.</dt><dd>${esc(o.number)}</dd></div><div><dt>Date</dt><dd>${dayY(o.created_at)}</dd></div><div><dt>Status</dt><dd>${cap(o.status)}</dd></div></dl></header>
    <p class="bill-to"><small>Billed to</small><b>${esc(c.name || '')}</b>${esc(c.phone || '')}${c.email ? ' · ' + esc(c.email) : ''}</p>
    <table class="tbl compact"><thead><tr><th>Item</th><th>Type</th><th>Size</th><th class="n">Qty</th><th class="n">Rate</th><th class="n">Amount</th></tr></thead><tbody>${o.items.map(l => `<tr><td>${esc(l.name)}</td><td>${l.mode === 'buy' ? 'Purchase' : 'Rental'}</td><td>${esc(l.size)}</td><td class="n">${l.qty}</td><td class="n">${inr(l.price)}</td><td class="n">${inr(l.amount)}</td></tr>`).join('')}</tbody></table>
    <dl class="bill-sum"><div><dt>Subtotal</dt><dd>${inr(o.subtotal)}</dd></div>${o.discount ? `<div><dt>Offer ${esc(o.offer_code || '')}</dt><dd>−${inr(o.discount)}</dd></div>` : ''}<div><dt>GST</dt><dd>${inr(o.tax)}</dd></div><div class="grand"><dt>Total</dt><dd>${inr(o.total)}</dd></div></dl>
    <p class="note">Demo bill. No payment collected.</p></div>`,
    `<button class="btn line" data-close>Close</button><button class="btn solid" id="printBill">Print bill</button>`);
  $('#printBill').onclick = () => { document.body.classList.add('printing'); window.print(); setTimeout(() => document.body.classList.remove('printing'), 500); };
}
VIEWS.orders = {
  title: 'Orders & bills', sub: 'Every order from the website, WhatsApp and the studio',
  async render() {
    await Promise.all([loadOrders(true), loadCustomers()]);
    let shown = [];
    $('#actions').innerHTML = `<button class="btn line" id="exp">Export CSV</button>`;
    const draw = () => { shown = filterOrders(ORDERS, window_()); $('#sub').textContent = `${shown.length} orders · ${inr(shown.reduce((n, o) => n + rev(o), 0))} revenue`; $('#view').innerHTML = `<article class="panel flush">${orderTable(shown)}</article>`; };
    $('#exp').onclick = () => exportOrders(shown);
    filterBar(['range', 'status', 'channel', 'cat', 'gender', 'q'], draw); draw();
    $('#view').onchange = async e => { const s = e.target.closest('[data-status]'); if (!s) return; try { const o = ORDERS.find(x => x.id === s.dataset.status); await patch('orders', o.id, { status: s.value }); o.status = s.value; s.className = `st-sel s-${s.value}`; toast(`${o.number} marked ${s.value}`); } catch (x) { toast(x.message, 1); } };
    $('#view').onclick = async e => { const d = e.target.closest('[data-del-order]'); if (!d) return; const o = ORDERS.find(x => x.id === d.dataset.delOrder); if (!confirmBox(`Delete bill ${o.number}? This cannot be undone.`)) return; try { await del('orders', o.id); ORDERS = ORDERS.filter(x => x !== o); draw(); toast('Order deleted'); } catch (x) { toast(x.message, 1); } };
  }
};
const confirmBox = m => window.confirm(m);

/* ---------- customers ---------- */
VIEWS.customers = {
  title: 'Customers', sub: 'Accounts created at checkout',
  async render() {
    await Promise.all([loadCustomers(true), loadOrders()]);
    const stats = {}; ORDERS.forEach(o => { const s = stats[o.customer_id] ||= { n: 0, v: 0, last: 0 }; if (o.status !== 'cancelled') { s.n++; s.v += o.total; } s.last = Math.max(s.last, +new Date(o.created_at)); });
    let shown = [];
    $('#actions').innerHTML = `<button class="btn line" id="exp">Export CSV</button><button class="btn solid" id="add">Add customer</button>`;
    const draw = () => {
      const [a, b] = window_();
      shown = CUSTS.filter(c => { const t = +new Date(c.created_at); return t >= a && t < b && (!F.gender || c.gender === F.gender) && (!F.age || c.age_group === F.age) && (!F.city || c.city === F.city) && matchQ(`${c.name} ${c.phone} ${c.email || ''}`); });
      $('#sub').textContent = `${shown.length} customers joined in this period`;
      $('#view').innerHTML = shown.length ? `<article class="panel flush"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Gender</th><th>Age</th><th>City</th><th class="n">Orders</th><th class="n">Spent</th><th>Last order</th><th></th></tr></thead><tbody>${shown.map(c => { const s = stats[c.id] || { n: 0, v: 0 }; return `<tr>
        <td><button class="link strong" data-cust="${c.id}">${esc(c.name)}</button><small>Joined ${day(c.created_at)}</small></td><td>${esc(c.phone)}</td><td>${esc(c.email || '')}</td><td>${esc(c.gender || '')}</td><td>${esc(c.age_group || '')}</td><td>${esc(c.city || '')}</td>
        <td class="n">${s.n}</td><td class="n">${inr(s.v)}</td><td>${s.last ? day(s.last) : ''}</td><td class="n nowrap"><button class="icon sm" data-edit-cust="${c.id}" aria-label="Edit ${esc(c.name)}"><svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/></svg></button><button class="icon sm" data-del-cust="${c.id}" aria-label="Delete ${esc(c.name)}"><svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg></button></td></tr>`; }).join('')}</tbody></table></div></article>` : '<p class="empty">No customers match these filters.</p>';
    };
    const FIELDS = [{ k: 'name', l: 'Name', req: 1, max: 60 }, { row: [{ k: 'phone', l: 'Phone', req: 1, max: 15 }, { k: 'email', l: 'Email (optional)' }] },
      { row: [{ k: 'gender', l: 'Gender', t: 'select', opts: [['', 'Not given'], ['Woman', 'Woman'], ['Man', 'Man'], ['Other', 'Other'], ['Prefer not to say', 'Prefer not to say']] }, { k: 'age_group', l: 'Age group', t: 'select', opts: [['', 'Not given'], ...['Under 18', '18-24', '25-34', '35-44', '45-54', '55+'].map(a => [a, a])] }] }, { k: 'city', l: 'City', def: 'Chennai' }];
    const edit = c => { openModal(c ? 'Edit customer' : 'Add customer', formHTML(FIELDS, c || {}), `<button class="btn line" data-close>Cancel</button><button class="btn solid" id="save">Save</button>`);
      $('#save').onclick = async () => { try { const row = readForm(FIELDS); row.phone = String(row.phone).replace(/\D/g, ''); const r = c ? await patch('customers', c.id, row) : await insert('customers', row); c ? Object.assign(c, r) : CUSTS.unshift(r); closeModal(); draw(); toast('Customer saved'); } catch (x) { toast(x.message, 1); } }; };
    $('#add').onclick = () => edit(null);
    $('#exp').onclick = () => csv('aarani-customers.csv', [['Name', 'Phone', 'Email', 'Gender', 'Age group', 'City', 'Joined', 'Orders', 'Spent'], ...shown.map(c => [c.name, c.phone, c.email, c.gender, c.age_group, c.city, c.created_at, stats[c.id]?.n || 0, stats[c.id]?.v || 0])]);
    $('#view').onclick = async e => {
      const v = e.target.closest('[data-cust]'); if (v) { const c = CUSTS.find(x => x.id === v.dataset.cust), os = ORDERS.filter(o => o.customer_id === c.id);
        openModal(c.name, `<dl class="facts"><div><dt>Phone</dt><dd>${esc(c.phone)}</dd></div><div><dt>Email</dt><dd>${esc(c.email || 'Not given')}</dd></div><div><dt>Gender</dt><dd>${esc(c.gender || 'Not given')}</dd></div><div><dt>Age group</dt><dd>${esc(c.age_group || 'Not given')}</dd></div><div><dt>City</dt><dd>${esc(c.city || '')}</dd></div><div><dt>Joined</dt><dd>${dayY(c.created_at)}</dd></div></dl><h3 class="fh">Orders</h3>${orderTable(os, true)}`, `<a class="btn line" href="https://wa.me/${c.phone.length === 10 ? '91' + c.phone : c.phone}" target="_blank" rel="noopener">Message on WhatsApp</a><button class="btn solid" data-close>Done</button>`); return; }
      const ed = e.target.closest('[data-edit-cust]'); if (ed) return edit(CUSTS.find(x => x.id === ed.dataset.editCust));
      const d = e.target.closest('[data-del-cust]'); if (d) { const c = CUSTS.find(x => x.id === d.dataset.delCust); if (!confirmBox(`Delete ${c.name} and all their orders? This cannot be undone.`)) return; try { await del('customers', c.id); CUSTS = CUSTS.filter(x => x !== c); ORDERS = ORDERS.filter(o => o.customer_id !== c.id); draw(); toast('Customer deleted'); } catch (x) { toast(x.message, 1); } }
    };
    filterBar(['range', 'gender', 'age', 'city', 'q'], draw); if (F.range === '30') { F.range = 'all'; filterBar(['range', 'gender', 'age', 'city', 'q'], draw); } draw();
  }
};

/* ---------- generic content lists (products, offers, banners, reels, reviews, FAQs) ---------- */
function crud({ table, key = 'id', fields, filters, filter, card, order = '&order=sort.asc', addLabel, defaults = {}, beforeSave, title }) {
  return async function render() {
    let rows = await list(table, order); await (PRODS.length ? null : loadProducts());
    $('#actions').innerHTML = `<button class="btn solid" id="add">${addLabel}</button>`;
    const draw = () => { const shown = rows.filter(filter); $('#sub').textContent = `${shown.length} of ${rows.length} shown`; $('#view').innerHTML = shown.length ? `<div class="cards">${shown.map(card).join('')}</div>` : '<p class="empty">Nothing here yet. Use the button above to add one.</p>'; };
    const edit = r => {
      openModal(r ? `Edit ${title}` : addLabel, formHTML(fields, r || defaults), `${r ? `<button class="btn line danger" id="delIt">Delete</button>` : ''}<span class="sp"></span><button class="btn line" data-close>Cancel</button><button class="btn solid" id="save">Save</button>`);
      $('#save').onclick = async () => {
        try { let row = readForm(fields); if (beforeSave) row = await beforeSave(row, r);
          const out = r ? await patch(table, r[key], row, key) : await insert(table, row);
          r ? Object.assign(r, out) : rows.push(out); closeModal(); draw(); toast(`${cap(title)} saved. The shop shows it on the next visit.`); }
        catch (x) { toast(x.message, 1); }
      };
      if (r) $('#delIt').onclick = async () => { if (!confirmBox(`Delete this ${title}? This cannot be undone.`)) return; try { await del(table, r[key], key); rows = rows.filter(x => x !== r); closeModal(); draw(); toast(`${cap(title)} deleted`); } catch (x) { toast(x.message, 1); } };
    };
    $('#add').onclick = () => edit(null);
    $('#view').onclick = async e => {
      const ed = e.target.closest('[data-edit]'); if (ed) return edit(rows.find(x => String(x[key]) === ed.dataset.edit));
      const tg = e.target.closest('[data-toggle]'); if (tg) { const r = rows.find(x => String(x[key]) === tg.dataset.toggle), f = tg.dataset.field; try { Object.assign(r, await patch(table, r[key], { [f]: !r[f] }, key)); draw(); toast(r[f] ? 'Now live on the shop' : 'Hidden from the shop'); } catch (x) { toast(x.message, 1); } return; }
      const mv = e.target.closest('[data-move]'); if (mv) { const i = rows.findIndex(x => String(x[key]) === mv.dataset.id), j = i + +mv.dataset.move; if (j < 0 || j >= rows.length) return; [rows[i], rows[j]] = [rows[j], rows[i]]; try { await Promise.all(rows.map((x, n) => x.sort !== n ? patch(table, x[key], { sort: n }, key).then(() => x.sort = n) : null)); draw(); } catch (x) { toast(x.message, 1); } return; }
    };
    $('#view').onchange = async e => { const s = e.target.closest('[data-stock]'); if (!s) return; const r = rows.find(x => x.id === s.dataset.stock); try { Object.assign(r, await patch(table, r.id, { stock: Math.max(0, +s.value || 0) })); toast(`Stock for ${r.name} set to ${r.stock}`); draw(); } catch (x) { toast(x.message, 1); } };
    filterBar(filters, draw); draw();
  };
}
const liveBtn = (r, key = 'id', f = 'active') => `<button class="sw-btn ${r[f] ? 'on' : ''}" data-toggle="${esc(r[key])}" data-field="${f}" aria-pressed="${!!r[f]}">${f === 'approved' ? (r[f] ? 'Approved' : 'Approve') : r[f] ? 'Live' : 'Hidden'}</button>`;
const moveBtns = r => `<span class="mv"><button class="icon sm" data-move="-1" data-id="${r.id}" aria-label="Move up"><svg viewBox="0 0 24 24"><path d="m6 14 6-6 6 6"/></svg></button><button class="icon sm" data-move="1" data-id="${r.id}" aria-label="Move down"><svg viewBox="0 0 24 24"><path d="m6 10 6 6 6-6"/></svg></button></span>`;

const PRODUCT_FIELDS = [
  { k: 'name', l: 'Name', req: 1, max: 80 },
  { row: [{ k: 'type', l: 'Category', t: 'select', opts: Object.entries(T).map(([k, v]) => [k, `${v.label} (${v.g === 'w' ? 'women' : 'men'})`]), req: 1 }, { k: 'col', l: 'Collection', t: 'select', opts: Object.entries(COLS).map(([k, v]) => [k, v.short || k]) }] },
  { row: [{ k: 'weave', l: 'Weave or style', ph: 'Kanjivaram, Banarasi…', nullable: false }, { k: 'colour', l: 'Colour name', nullable: false }, { k: 'hex', l: 'Swatch colour', ph: '#a3171e', nullable: false }] },
  { k: 'fabric', l: 'Fabric and details', t: 'textarea', rows: 2, nullable: false },
  { row: [{ k: 'rent', l: 'Rent for 3 days (₹)', t: 'money', req: 1 }, { k: 'buy', l: 'Buy price (₹)', t: 'money', req: 1 }, { k: 'stock', l: 'Stock quantity', t: 'number', req: 1 }] },
  { k: 'tags', l: 'Tags', t: 'tags', note: 'Comma separated. Use new, bestseller or bridal to show badges.' },
  { k: 'img', l: 'Product photo', t: 'media', kind: 'image', hint: 'product' },
  { k: 'video', l: 'Product video', t: 'media', kind: 'video', hint: 'productVideo' },
  { k: 'active', l: 'Show on the shop', t: 'bool', def: true }
];
VIEWS.products = {
  title: 'Products & stock', sub: '',
  render: crud({ table: 'products', fields: PRODUCT_FIELDS, title: 'product', addLabel: 'Add product', order: '&order=sort.asc,created_at.asc', filters: ['cat', 'stock', 'active', 'q'],
    defaults: { type: 'saree', col: 'wedding', stock: 5, active: true, hex: '#a3171e' },
    filter: p => (!F.cat || p.type === F.cat) && (!F.active || String(+p.active) === F.active) && (!F.stock || (F.stock === 'out' ? p.stock <= 0 : F.stock === 'low' ? p.stock > 0 && p.stock <= 3 : p.stock > 3)) && matchQ(`${p.name} ${p.weave} ${p.colour} ${p.id}`),
    card: p => `<article class="card prod ${p.active ? '' : 'off'}"><div class="ph"><img src="${esc(IMGU(p.img))}" alt="" loading="lazy">${p.video ? '<span class="badge">Video</span>' : ''}</div>
      <div class="cb"><p class="meta">${esc(T[p.type]?.one || p.type)}${p.weave ? ' · ' + esc(p.weave) : ''}</p><h3>${esc(p.name)}</h3><p class="price">${inr(p.rent)} rent · ${inr(p.buy)} buy</p>
      <div class="cf"><label class="stock ${p.stock <= 0 ? 'bad' : p.stock <= 3 ? 'warn' : ''}">Stock<input type="number" min="0" value="${p.stock}" data-stock="${esc(p.id)}" aria-label="Stock for ${esc(p.name)}"></label>${liveBtn(p)}<button class="btn line small" data-edit="${esc(p.id)}">Edit</button></div></div></article>`,
    beforeSave: async (row, r) => { row.g = T[row.type].g; row.photo = /^https?:/.test(row.img || ''); if (!row.img) throw new Error('Add a product photo.'); if (!r) row.id = `${row.g}-${row.type}-${slug(row.name)}-${Date.now().toString(36).slice(-3)}`; if (!r) row.sort = PRODS.length; return row; } })
};
VIEWS.offers = {
  title: 'Offers', sub: '',
  render: crud({ table: 'offers', title: 'offer', addLabel: 'Add offer', filters: ['active', 'q'],
    fields: [{ row: [{ k: 'code', l: 'Code', req: 1, max: 20, ph: 'DIWALI25' }, { k: 'pct', l: 'Discount %', t: 'number', req: 1 }, { k: 'min_total', l: 'Minimum bag (₹)', t: 'money' }] },
      { k: 'title', l: 'Headline', req: 1, max: 80 }, { k: 'body', l: 'Details', t: 'textarea', rows: 2, nullable: false },
      { row: [{ k: 'starts_at', l: 'Starts', t: 'date' }, { k: 'ends_at', l: 'Ends', t: 'date' }] },
      { k: 'img', l: 'Offer image', t: 'media', kind: 'image', hint: 'offerImg' }, { k: 'active', l: 'Live on the shop', t: 'bool', def: true }],
    defaults: { pct: 10, min_total: 0, active: true },
    beforeSave: row => { row.code = String(row.code).toUpperCase().replace(/\s+/g, ''); return row; },
    filter: o => (!F.active || String(+o.active) === F.active) && matchQ(`${o.code} ${o.title}`),
    card: o => `<article class="card row-card ${o.active ? '' : 'off'}"><div class="code-chip">${esc(o.code)}</div><div class="cb"><h3>${esc(o.title)}</h3><p class="meta">${o.pct}% off${o.min_total ? ` · bags over ${inr(o.min_total)}` : ''}${o.ends_at ? ` · ends ${day(o.ends_at)}` : ''}</p><p class="desc">${esc(o.body || '')}</p></div><div class="cf">${moveBtns(o)}${liveBtn(o)}<button class="btn line small" data-edit="${o.id}">Edit</button></div></article>` })
};
VIEWS.banners = {
  title: 'Runway banners', sub: '',
  render: crud({ table: 'banners', title: 'banner', addLabel: 'Post a banner', filters: ['active', 'q'],
    fields: [{ row: [{ k: 'collection', l: 'Collection', t: 'select', opts: Object.entries(COLS).map(([k, v]) => [k, v.short || k]), req: 1 }, { k: 'name', l: 'Short name', req: 1, max: 30, ph: 'Wedding' }] },
      { k: 'title', l: 'Headline (two lines, comma separated)', t: 'tags', note: 'For example: Wedding, Elegance' }, { k: 'line', l: 'Sentence under the headline', t: 'textarea', rows: 2, nullable: false }, { k: 'cta', l: 'Button text', nullable: false, def: 'Explore the edit' },
      { k: 'img', l: 'Poster image', t: 'media', kind: 'image', hint: 'bannerImg' }, { k: 'video', l: 'Walking video (one file for desktop and phones)', t: 'media', kind: 'video', hint: 'bannerVideo' },
      { k: 'focus_x', l: 'What phones show', t: 'focus' },
      { k: 'worn', l: 'Pieces worn in the video (shown as links)', t: 'products' }, { k: 'active', l: 'Live on the shop', t: 'bool', def: true }],
    defaults: { collection: 'wedding', active: true, cta: 'Explore the edit' },
    beforeSave: (row, r) => { row.title = (row.title || []).map(s => s.replace(/^./, c => c.toUpperCase())).slice(0, 2); if (!row.img && !row.video) throw new Error('Add a poster image or a video.');
      if (!r || row.video !== r.video) row.video_m = null;   // a new video replaces any old phone-only copy: phones crop the same file
      return row; },
    filter: b => (!F.active || String(+b.active) === F.active) && matchQ(`${b.name} ${b.line}`),
    card: b => `<article class="card wide ${b.active ? '' : 'off'}"><div class="ph wide">${b.video ? `<video src="${esc(b.video)}" poster="${esc(IMGU(b.img))}" muted playsinline loop preload="none" onmouseenter="this.play()" onmouseleave="this.pause()"></video>` : `<img src="${esc(IMGU(b.img))}" alt="">`}</div><div class="cb"><p class="meta">${esc(COLS[b.collection]?.short || b.collection)} collection</p><h3>${esc((b.title || []).join(' '))}</h3><p class="desc">${esc(b.line || '')}</p><div class="cf">${moveBtns(b)}${liveBtn(b)}<button class="btn line small" data-edit="${b.id}">Edit</button></div></div></article>` })
};
VIEWS.reels = {
  title: 'Reels', sub: '',
  render: crud({ table: 'reels', title: 'reel', addLabel: 'Add a reel', filters: ['active', 'q'],
    fields: [{ k: 'title', l: 'Title', req: 1, max: 60 }, { k: 'caption', l: 'Caption', nullable: false, max: 120 },
      { k: 'video', l: 'Reel video', t: 'media', kind: 'video', hint: 'reelVideo' },
      { k: 'instagram_url', l: 'Or an Instagram reel link', ph: 'https://www.instagram.com/reel/…', note: 'Paste a public reel or post link. Used when there is no uploaded video.' },
      { k: 'poster', l: 'Cover image', t: 'media', kind: 'image', hint: 'reelPoster' },
      { k: 'product_id', l: 'Piece shown', t: 'select', opts: [] }, { k: 'active', l: 'Live on the shop', t: 'bool', def: true }],
    defaults: { active: true },
    beforeSave: row => { if (!row.video && !row.instagram_url) throw new Error('Upload a video or paste an Instagram link.'); if (row.instagram_url && !/instagram\.com\/(?:[\w.]+\/)?(reel|reels|p|tv)\/[\w-]+/.test(row.instagram_url)) throw new Error('That does not look like an Instagram reel or post link.'); return row; },
    filter: r => (!F.active || String(+r.active) === F.active) && matchQ(`${r.title} ${r.caption}`),
    card: r => `<article class="card reel-c ${r.active ? '' : 'off'}"><div class="ph tall">${r.video ? `<video src="${esc(r.video)}" ${r.poster ? `poster="${esc(IMGU(r.poster))}"` : ''} muted playsinline loop preload="none" onmouseenter="this.play()" onmouseleave="this.pause()"></video>` : r.poster ? `<img src="${esc(IMGU(r.poster))}" alt="">` : ''}${r.instagram_url && !r.video ? '<span class="badge">Instagram</span>' : ''}</div><div class="cb"><h3>${esc(r.title)}</h3><p class="desc">${esc(r.caption || '')}</p><div class="cf">${moveBtns(r)}${liveBtn(r)}<button class="btn line small" data-edit="${r.id}">Edit</button></div></div></article>` })
};
VIEWS.faqs = {
  title: 'FAQs', sub: '',
  render: crud({ table: 'faqs', title: 'question', addLabel: 'Add a question', filters: ['active', 'q'],
    fields: [{ k: 'q', l: 'Question', req: 1, max: 140 }, { k: 'a', l: 'Answer', t: 'textarea', rows: 4, req: 1 }, { k: 'active', l: 'Live on the shop', t: 'bool', def: true }],
    defaults: { active: true },
    filter: f => (!F.active || String(+f.active) === F.active) && matchQ(`${f.q} ${f.a}`),
    card: f => `<article class="card row-card ${f.active ? '' : 'off'}"><div class="cb"><h3>${esc(f.q)}</h3><p class="desc">${esc(f.a)}</p></div><div class="cf">${moveBtns(f)}${liveBtn(f)}<button class="btn line small" data-edit="${f.id}">Edit</button></div></article>` })
};
VIEWS.reviews = {
  title: 'Reviews', sub: '',
  async render() {
    const base = crud({ table: 'reviews', title: 'review', addLabel: 'Add a review', order: '&order=created_at.desc', filters: ['source', 'q'],
      fields: [{ row: [{ k: 'author', l: 'Name', req: 1, max: 60 }, { k: 'rating', l: 'Stars (1 to 5)', t: 'number', req: 1 }] }, { k: 'body', l: 'Review', t: 'textarea', rows: 4, req: 1 },
        { row: [{ k: 'source', l: 'Source', t: 'select', opts: [['site', 'Website or studio'], ['google', 'Google']] }, { k: 'product_id', l: 'Piece reviewed', t: 'select', opts: [] }] }, { k: 'approved', l: 'Show on the shop', t: 'bool', def: true }],
      defaults: { rating: 5, source: 'site', approved: true },
      beforeSave: row => { row.rating = Math.min(5, Math.max(1, Math.round(row.rating))); return row; },
      filter: r => (!F.source || (F.source === 'pending' ? !r.approved : r.source === F.source)) && matchQ(`${r.author} ${r.body}`),
      card: r => `<article class="card row-card ${r.approved ? '' : 'off'}"><div class="cb"><p class="meta"><span class="stars">${'★'.repeat(r.rating)}<i>${'★'.repeat(5 - r.rating)}</i></span> · ${r.source === 'google' ? 'Google' : 'Website'} · ${day(r.created_at)}</p><h3>${esc(r.author)}</h3><p class="desc">${esc(r.body)}</p></div><div class="cf">${liveBtn(r, 'id', 'approved')}<button class="btn line small" data-edit="${r.id}">Edit</button></div></article>` });
    await base();
    const g = (await list('settings', '&key=eq.google'))[0]?.value || {};
    $('#actions').insertAdjacentHTML('afterbegin', `<span class="g-meta">${g.rating ? `Google ${g.rating}★ · ${g.count} reviews` : ''}${g.last_sync ? ` · synced ${day(g.last_sync)}` : ''}</span><button class="btn line" id="sync">Sync Google reviews</button>`);
    $('#sync').onclick = async () => {
      const b = $('#sync'); b.disabled = true; b.textContent = 'Syncing…';
      try { const r = await fetch(`${B.url}/functions/v1/reviews-sync`, { method: 'POST', headers: { apikey: B.key, Authorization: `Bearer ${await token()}` } }); const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'Sync failed'); if (!j.configured) { toast(j.message); location.hash = 'settings'; return; } toast(`Imported ${j.imported} Google reviews`); route(); }
      catch (x) { toast(x.message, 1); } finally { b.disabled = false; b.textContent = 'Sync Google reviews'; }
    };
  }
};
/* ---------- Model lab: test the try-on model on a Modal H100 (paid from Modal's free monthly credit) ---------- */
const LAB_FN = `${B.url}/functions/v1/lab`, H100_RATE = 0.001192;
const LAB = { person: null, garment: null, busy: false, runs: [] };
async function labCall(qs, body) {
  const r = await fetch(LAB_FN + qs, { method: body ? 'POST' : 'GET', headers: { apikey: B.key, Authorization: `Bearer ${await token()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Lab request failed (${r.status})`);
  return j;
}
/* any photo -> upright JPEG, longest side 1536, as base64 (keeps uploads small and fast) */
async function toJpeg(src) {
  const blob = src instanceof Blob ? src : await (await fetch(src, { mode: 'cors' })).blob();
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const k = Math.min(1, 1536 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', .9);
  return { b64: url.split(',')[1], url, w: bmp.width, h: bmp.height };
}
const usd = n => '$' + (Number(n) || 0).toFixed(n < 0.1 ? 3 : 2);
VIEWS.lab = {
  title: 'Model lab', sub: 'Test the try-on model on a fast H100 GPU with any photos',
  async render() {
    await loadProducts();
    const models = (window.MODELS || []).map(m => ({ label: m.label, src: `assets/gen/${m.id}.webp` }));
    $('#actions').innerHTML = `<span class="gpu-state" id="gpuState"><i></i>GPU off</span><button class="btn line" id="wake">Wake the GPU</button>`;
    $('#view').innerHTML = `
      <div class="lab">
        <div class="lab-in panel">
          <div class="drops">
            ${['person', 'garment'].map(k => `<div class="drop" data-drop="${k}" tabindex="0" role="button" aria-label="Choose the ${k} photo">
              <div class="drop-img" id="${k}Img"><span>${k === 'person' ? 'Person photo' : 'Garment photo'}<small>${k === 'person' ? 'Full length, facing the camera' : 'Worn by a model, or laid flat'}</small></span></div>
              <input type="file" accept="image/*" hidden data-file="${k}"><p class="drop-meta" id="${k}Meta">Drop a photo, tap to choose, or pick below</p></div>`).join('')}
          </div>
          <details class="pick-src"><summary>Use a sample person</summary><div class="mini">${models.map(m => `<button data-pick-person="${esc(m.src)}" title="${esc(m.label)}"><img src="${esc(m.src)}" alt=""><span>${esc(m.label)}</span></button>`).join('')}</div></details>
          <details class="pick-src"><summary>Use a garment from the shop</summary><input type="search" id="gq" placeholder="Search the catalogue" aria-label="Search the catalogue"><div class="mini" id="gList"></div></details>
          <h3 class="fh">Settings</h3>
          <label>Method<select id="sMode"><option value="tryon">FASHN try-on (redraws the outfit on the photo)</option><option value="catalogue">Catalogue look (shopper's face on the boutique photo, best for sarees)</option><option value="edit">Edit style (keeps the shopper's photo and background)</option><option value="extend_tryon">Half photo: extend to full length, then FASHN try-on</option><option value="extend_edit">Half photo: extend to full length, then edit style</option><option value="extend">Half photo: only extend to full length</option></select></label>
          <label>Our own model (edit style only)<select id="sLora"><option value="">Off: plain Qwen editor</option><option value="aarani_pilot1">Aarani pilot 1</option></select></label>
          <div class="frow">
            <label>Garment type<select id="sCat"><option value="one-pieces">Full outfit (saree, lehenga, gown, kurta set)</option><option value="tops">Top only</option><option value="bottoms">Bottom only</option></select></label>
            <label>Garment photo is<select id="sKind"><option value="model">Worn by a model</option><option value="flat-lay">Laid flat or on a hanger</option></select></label>
          </div>
          <label class="rng">Quality steps <b id="vSteps">30</b><input type="range" id="sSteps" min="10" max="60" step="5" value="30"><small>20 fast · 30 balanced · 50 best detail</small></label>
          <label class="rng">Garment strength <b id="vGuid">1.5</b><input type="range" id="sGuid" min="1" max="3" step="0.1" value="1.5"><small>How closely it copies the garment. 1.5 is the maker's default; higher looks shinier.</small></label>
          <label class="rng">Finish <b id="vSkip">Balanced</b><input type="range" id="sSkip" min="0" max="10" step="1" value="1"><small>Slide right for a more natural, less glossy fabric look.</small></label>
          <div class="frow">
            <label>Variations at once<select id="sN"><option>1</option><option selected>2</option><option>3</option><option>4</option></select></label>
            <label>Seed<span class="seed"><input id="sSeed" type="number" value="42"><button class="btn line small" id="rnd" type="button">Random</button></span></label>
          </div>
          <label class="sw"><input type="checkbox" id="sFree" checked><span></span>Keep the body shape (maskless mode)</label>
          <p class="note">Turn this off when a long saree or lehenga must fully replace a short outfit in the person photo.</p>
          <label class="sw"><input type="checkbox" id="sAcc"><span></span>Add headwear and accessories (second pass)</label>
          <div id="accBox" hidden><label>What to add <span class="opt">(optional)</span><input id="sAccP" maxlength="300" placeholder="e.g. the emerald green safa with a gold brooch from the garment photo"></label>
            <p class="note">Copies a turban, safa, cap, dupatta over the head or maang tikka from the garment photo. Adds about 10 s and $0.015 per image. The very first use loads a large model (about 2 minutes); press Wake the GPU first.</p></div>
          <div class="run-row"><button class="btn solid" id="runLab" disabled>Run test</button><p class="est" id="est"></p></div>
          <p class="msg" id="labMsg" role="status"></p>
        </div>
        <div class="lab-out">
          <div class="panel credit"><header><h2>Credit used</h2></header><div class="credit-row"><div><span>This session</span><b id="cSess">$0.00</b></div><div><span>This month</span><b id="cMonth">…</b></div><div><span>Tests this month</span><b id="cTests">…</b></div></div>
            <p class="note">Paid from Modal's free monthly credit, never your card. H100 time costs about $0.0012 a second. The GPU switches off one minute after your last test.</p></div>
          <div id="labRes"></div>
          <div class="panel"><header><h2>Earlier tests</h2><p>Mark results good or bad to build a test set for tuning.</p></header><div id="labHist"><p class="empty">Loading…</p></div></div>
        </div>
      </div>`;
    let session = 0;
    const est = () => { const n = +$('#sN').value, s = +$('#sSteps').value, sec = Math.round(3 + n * s * 0.17 + ($('#sAcc').checked ? n * 10 : 0)); $('#est').textContent = `About ${sec} s and ${usd(sec * H100_RATE)} once the GPU is warm${$('#gpuState').classList.contains('on') ? '' : ', plus about 30 s the first time'}.`; };
    const ready = () => { $('#runLab').disabled = LAB.busy || !LAB.person || !LAB.garment; est(); };
    const setGpu = (on, text) => { const g = $('#gpuState'); g.classList.toggle('on', on); g.lastChild.textContent = text; est(); };
    let offTimer; const gpuOn = () => { setGpu(true, 'GPU on'); clearTimeout(offTimer); offTimer = setTimeout(() => setGpu(false, 'GPU off'), 60e3); };
    const setImg = async (k, src, label) => {
      const m = $(`#${k}Meta`); m.textContent = 'Reading photo…';
      try { const j = await toJpeg(src); LAB[k] = j; $(`#${k}Img`).innerHTML = `<img src="${j.url}" alt="">`; m.textContent = `${label ? label + ' · ' : ''}${j.w} × ${j.h} px`;
        if (k === 'person' && j.w > j.h) m.textContent += '. Landscape photo: a full-length portrait works better.'; }
      catch (x) { m.textContent = 'Could not read that photo. Try a JPG or PNG.'; LAB[k] = null; }
      ready();
    };
    const drawG = () => { const q = ($('#gq').value || '').toLowerCase(); $('#gList').innerHTML = PRODS.filter(p => p.active && (!q || `${p.name} ${p.weave} ${p.type}`.toLowerCase().includes(q))).slice(0, 24).map(p => `<button data-pick-garment="${esc(IMGU(p.img))}" data-cat="${T[p.type]?.vt || 'one-pieces'}" title="${esc(p.name)}"><img src="${esc(IMGU(p.img))}" alt="" loading="lazy"><span>${esc(p.name)}</span></button>`).join(''); };
    drawG(); $('#gq').oninput = drawG;
    $('#view').onclick = async e => {
      const d = e.target.closest('[data-drop]'); if (d && !e.target.closest('input')) { $(`[data-file="${d.dataset.drop}"]`).click(); return; }
      const pp = e.target.closest('[data-pick-person]'); if (pp) return setImg('person', pp.dataset.pickPerson, pp.title);
      const pg = e.target.closest('[data-pick-garment]'); if (pg) { $('#sCat').value = pg.dataset.cat; return setImg('garment', pg.dataset.pickGarment, pg.title); }
      const rt = e.target.closest('[data-rate]'); if (rt) { const run = LAB.runs.find(x => x.id === rt.dataset.id); const v = run.rating === rt.dataset.rate ? null : rt.dataset.rate; try { await patch('lab_runs', run.id, { rating: v }); run.rating = v; drawHist(); drawLast(); } catch (x) { toast(x.message, 1); } return; }
      const re = e.target.closest('[data-reuse]'); if (re) { const run = LAB.runs.find(x => x.id === re.dataset.reuse); const s = run.settings; $('#sMode').value = s.mode || 'tryon'; $('#sLora').value = s.lora || ''; $('#sCat').value = s.category; $('#sKind').value = s.garment_photo_type; $('#sSteps').value = s.steps; $('#sGuid').value = s.guidance; $('#sN').value = s.samples; $('#sSeed').value = s.seed; $('#sFree').checked = s.segmentation_free; $('#sSkip').value = s.skip_cfg ?? 1; $('#sAcc').checked = !!s.accessory; $('#sAccP').value = s.accessory_prompt || ''; $('#accBox').hidden = !s.accessory; syncVals(); await Promise.all([setImg('person', run.person_url), setImg('garment', run.garment_url)]); scrollTo({ top: 0, behavior: 'smooth' }); toast('Loaded that test. Change a setting and run it again.'); }
    };
    $('#view').onchange = e => { const f = e.target.closest('[data-file]'); if (f && f.files[0]) setImg(f.dataset.file, f.files[0], f.files[0].name); };
    $$('[data-drop]').forEach(d => { d.ondragover = e => { e.preventDefault(); d.classList.add('over'); }; d.ondragleave = () => d.classList.remove('over'); d.ondrop = e => { e.preventDefault(); d.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) setImg(d.dataset.drop, f, f.name); }; d.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); d.click(); } }; });
    const finishName = v => v <= 0 ? 'Glossy' : v <= 2 ? 'Balanced' : v <= 5 ? 'Natural' : 'Matte';
    const syncVals = () => { $('#vSteps').textContent = $('#sSteps').value; $('#vGuid').textContent = (+$('#sGuid').value).toFixed(1); $('#vSkip').textContent = finishName(+$('#sSkip').value); est(); };
    ['#sSteps', '#sGuid', '#sN', '#sSkip'].forEach(s => $(s).oninput = syncVals);
    $('#rnd').onclick = () => { $('#sSeed').value = Math.floor(Math.random() * 99999); };
    $('#sAcc').onchange = () => { $('#accBox').hidden = !$('#sAcc').checked; est(); };
    $('#wake').onclick = async () => { const b = $('#wake'); b.disabled = true; setGpu(false, $('#sAcc').checked ? 'Loading both models…' : 'Starting…'); const t0 = Date.now();
      try { const j = await labCall('?warm=1' + ($('#sAcc').checked ? '&accessory=1' : '')); session += j.cost_usd; $('#cSess').textContent = usd(session); gpuOn(); toast(`GPU ready in ${Math.round((Date.now() - t0) / 1000)} s`); }
      catch (x) { setGpu(false, 'GPU off'); toast(x.message, 1); } finally { b.disabled = false; } };
    $('#runLab').onclick = async () => {
      const m = $('#labMsg'), b = $('#runLab'); LAB.busy = true; ready(); b.textContent = 'Running…'; m.className = 'msg';
      const t0 = Date.now(), tick = setInterval(() => { m.textContent = `Working on the H100… ${Math.round((Date.now() - t0) / 1000)} s`; }, 500);
      try {
        const run = await labCall('', { person_b64: LAB.person.b64, garment_b64: LAB.garment.b64, settings: { mode: $('#sMode').value, lora: $('#sLora').value || null, category: $('#sCat').value, garment_photo_type: $('#sKind').value, steps: +$('#sSteps').value, guidance: +$('#sGuid').value, samples: +$('#sN').value, seed: +$('#sSeed').value, segmentation_free: $('#sFree').checked, skip_cfg: +$('#sSkip').value, accessory: $('#sAcc').checked, accessory_prompt: $('#sAccP').value.trim() } });
        LAB.runs.unshift(run); session += +run.cost_usd; $('#cSess').textContent = usd(session); gpuOn();
        if (run.settings.accessory_error && (run.settings.mode || 'tryon') === 'tryon') toast('Headwear pass skipped: ' + run.settings.accessory_error, 1);
        m.textContent = `Done in ${Math.round(run.wall_seconds)} s (model ${run.seconds} s${run.cold_seconds ? `, start-up ${run.cold_seconds} s` : ''}), ${usd(run.cost_usd)}.`;
        drawLast(); drawHist(); totals();
      } catch (x) { m.className = 'msg bad'; m.textContent = /50[234]|timed? ?out|Failed to fetch/i.test(x.message) && $('#sAcc').checked ? 'The accessories model is still loading on the GPU. Wait a minute and press Run test again.' : x.message; }
      finally { clearInterval(tick); LAB.busy = false; b.textContent = 'Run test'; ready(); }
    };
    const MODE_NAME = { tryon: 'FASHN try-on', catalogue: 'Catalogue look', edit: 'Edit style', extend: 'Extended to full length', extend_tryon: 'Extend + FASHN', extend_edit: 'Extend + edit' };
    const setLine = s => (s.mode && s.mode !== 'tryon' ? `${MODE_NAME[s.mode]}${s.lora ? ' + own model' : ''} · seed ${s.seed}${s.accessory_error ? ' · ' + esc(s.accessory_error) : ''}` : '') || `${s.steps} steps · strength ${(+s.guidance).toFixed(1)} · ${finishName(s.skip_cfg ?? 1).toLowerCase()} finish · seed ${s.seed} · ${s.category === 'one-pieces' ? 'full outfit' : s.category === 'tops' ? 'top' : 'bottom'} · ${s.segmentation_free ? 'maskless' : 'masked'}${s.accessory ? ' · + headwear' : ''}`;
    const rateBtns = r => `<span class="rate"><button data-rate="good" data-id="${r.id}" aria-pressed="${r.rating === 'good'}">Good</button><button data-rate="bad" data-id="${r.id}" aria-pressed="${r.rating === 'bad'}">Bad</button></span>`;
    function drawLast() {
      const r = LAB.runs[0]; if (!r) return;
      $('#labRes').innerHTML = `<div class="panel"><header><h2>Latest result</h2><p>${setLine(r.settings)} · ${Math.round(r.seconds)} s on the ${esc(r.gpu)} · ${usd(r.cost_usd)}</p></header>
        <div class="res-grid"><figure><img src="${esc(r.person_url)}" alt=""><figcaption>Person</figcaption></figure><figure><img src="${esc(r.garment_url)}" alt=""><figcaption>Garment</figcaption></figure>
        ${r.results.map((u, i) => `<figure class="out"><a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="Result ${i + 1}"></a><figcaption>Result ${i + 1} · <a href="${esc(u)}" download>Save</a></figcaption></figure>`).join('')}</div>
        <div class="cf">${rateBtns(r)}<button class="btn line small" data-reuse="${r.id}">Adjust and run again</button></div></div>`;
    }
    function drawHist() {
      $('#labHist').innerHTML = LAB.runs.length ? `<div class="hist">${LAB.runs.slice(0, 40).map(r => `<div class="h-row ${r.rating || ''}"><span class="h-imgs"><img src="${esc(r.person_url)}" alt=""><img src="${esc(r.garment_url)}" alt="">${r.results.slice(0, 4).map(u => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt=""></a>`).join('')}</span>
        <span class="h-meta">${day(r.created_at)} · ${setLine(r.settings)}<small>${Math.round(r.seconds)} s · ${usd(r.cost_usd)}</small></span>${rateBtns(r)}<button class="link" data-reuse="${r.id}">Reuse</button></div>`).join('')}</div>` : '<p class="empty">No tests yet. Add two photos and run your first one.</p>';
    }
    function totals() {
      const m0 = new Date(); m0.setDate(1); m0.setHours(0, 0, 0, 0);
      const mon = LAB.runs.filter(r => new Date(r.created_at) >= m0);
      $('#cMonth').textContent = usd(mon.reduce((n, r) => n + (+r.cost_usd || 0), 0)); $('#cTests').textContent = mon.length;
    }
    try { LAB.runs = await labCall('?list=1'); } catch (x) { LAB.runs = []; }
    drawHist(); totals(); drawLast(); syncVals(); ready();
  }
};

/* ---------- settings ---------- */
VIEWS.settings = {
  title: 'Settings', sub: 'Shop details, tax and the Google reviews connection',
  async render() {
    const s = Object.fromEntries((await list('settings')).map(x => [x.key, x.value]));
    const shop = s.shop || {}, tax = s.tax || { rate: 5, label: 'GST' };
    let gk = '', gp = ''; try { gk = await api('rpc/admin_get_config', { method: 'POST', body: { k: 'google_places_key' } }) || ''; gp = await api('rpc/admin_get_config', { method: 'POST', body: { k: 'google_place_id' } }) || ''; } catch (e) {}
    $('#view').innerHTML = `<div class="grid g-2">
      <form class="panel set" id="sShop"><header><h2>Shop details</h2><p>Shown in the footer, the visit section and on bills.</p></header>
        <label>Shop name<input name="name" value="${esc(shop.name || 'Aarani Boutique')}"></label>
        <div class="frow"><label>WhatsApp number (with country code)<input name="phone" value="${esc(shop.phone || '')}" placeholder="919876543210"></label><label>Phone as shown<input name="phoneShow" value="${esc(shop.phoneShow || '')}"></label></div>
        <label>Address<input name="address" value="${esc(shop.address || '')}"></label>
        <label>Opening hours<input name="hours" value="${esc(shop.hours || '')}"></label>
        <label>Instagram profile link<input name="instagram" value="${esc(shop.instagram || '')}" placeholder="https://www.instagram.com/yourshop"></label>
        <button class="btn solid">Save shop details</button></form>
      <div class="stack">
        <form class="panel set" id="sTax"><header><h2>Tax on bills</h2></header><div class="frow"><label>Tax name<input name="label" value="${esc(tax.label || 'GST')}"></label><label>Rate %<input name="rate" type="number" min="0" max="28" step="0.5" value="${tax.rate ?? 5}"></label></div><label>GSTIN<input name="gstin" value="${esc(tax.gstin || '')}"></label><p class="note">Checkout and the order function use 5%. Change the database function too if you change the rate.</p><button class="btn solid">Save tax</button></form>
        <form class="panel set" id="sG"><header><h2>Google reviews</h2><p>Connect your Google Business listing to import its latest reviews.</p></header>
          <label>Google Places API key<input name="key" type="password" value="${esc(gk)}" autocomplete="off" placeholder="AIza…"></label>
          <label>Place ID<input name="place" value="${esc(gp)}" placeholder="ChIJ…"></label>
          <p class="note">Find the Place ID with Google's Place ID Finder. The key is stored privately and is never sent to the shop.</p>
          <button class="btn solid">Save connection</button></form>
      </div></div>`;
    const save = (key, val) => api('settings', { method: 'POST', body: { key, value: val }, prefer: 'resolution=merge-duplicates,return=minimal' });
    $('#sShop').onsubmit = async e => { e.preventDefault(); const f = e.target; try { await save('shop', { ...shop, name: f.name.value, phone: f.phone.value.replace(/\D/g, ''), phoneShow: f.phoneShow.value, address: f.address.value, hours: f.hours.value, instagram: f.instagram.value }); toast('Shop details saved'); } catch (x) { toast(x.message, 1); } };
    $('#sTax').onsubmit = async e => { e.preventDefault(); const f = e.target; try { await save('tax', { label: f.label.value, rate: +f.rate.value, gstin: f.gstin.value }); toast('Tax settings saved'); } catch (x) { toast(x.message, 1); } };
    $('#sG').onsubmit = async e => { e.preventDefault(); const f = e.target; try { await api('rpc/admin_set_config', { method: 'POST', body: { k: 'google_places_key', v: f.key.value.trim() } }); await api('rpc/admin_set_config', { method: 'POST', body: { k: 'google_place_id', v: f.place.value.trim() } }); toast('Google connection saved. Use Sync on the Reviews page.'); } catch (x) { toast(x.message, 1); } };
  }
};

/* ---------- start ---------- */
if (sess) boot(); else showLogin();
})();
