/* Aarani Boutique · site script
   Sections: utils · state · backend (AI try-on) · nav & search · router · runway · studio · editorial · products · quick view · shop · bag · account */
(() => {
const P = window.PRODUCTS, T = window.TYPES, C = window.COLLECTIONS, SHOP = window.SHOP, B = window.BACKEND;
const IMG = window.IMG, TRY = window.TRY;
const G = window.gsap, ST = window.ScrollTrigger;
if (G && ST) G.registerPlugin(ST);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- utils ---------- */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const inr = n => '₹' + Number(n).toLocaleString('en-IN');
const byId = id => P.find(p => p.id === id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2800); }
const ICON = {
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
  bag: '<svg viewBox="0 0 24 24"><path d="M5 8h14l-1.2 12H6.2L5 8Z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/></svg>',
  spark: '<svg viewBox="0 0 24 24"><path d="M12 3c.5 3.8 2.2 5.5 6 6-3.8.5-5.5 2.2-6 6-.5-3.8-2.2-5.5-6-6 3.8-.5 5.5-2.2 6-6Z"/></svg>',
  arrow: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
};
const sizesFor = p => p.g === 'w' ? ['XS', 'S', 'M', 'L', 'XL', 'XXL'] : ['S', 'M', 'L', 'XL', 'XXL', '3XL'];
const siblings = p => P.filter(x => x.type === p.type);

/* ---------- state ---------- */
let bag = load('aarani-bag', []), wish = load('aarani-wish', []), looks = load('aarani-looks', []).filter(l => /^data:image/.test(l.url));   // looks are kept on this device; server links expire
const S = { view: 'home', shop: 'all', sort: 'feat', qv: null, qvMode: 'rent', qvSize: {}, col: 'wedding', type: 'all', gid: null, person: null, file: null, fileURL: null, busy: false, lastHash: '' };
const bagCount = () => bag.reduce((n, it) => n + (it.qty || 1), 0);
function badge() { const b = $('#bagN'), w = $('#wishN'), n = bagCount(); b.textContent = n; b.hidden = !n; w.textContent = wish.length; w.hidden = !wish.length; }

/* ---------- backend: AI try-on (the Supabase function sends the photo only to our own GPU; results are private and expire) ---------- */
const FN = `${B.url}/functions/v1/tryon`;
async function rest(table, row) {
  const r = await fetch(`${B.url}/rest/v1/${table}`, { method: 'POST', headers: { apikey: B.key, Authorization: `Bearer ${B.key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(row) });
  if (!r.ok) throw new Error('save failed');
}
async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(b => r(new File([b], 'person.jpg', { type: 'image/jpeg' })), 'image/jpeg', .9));
  } catch (e) { return file; }
}
async function aiTryOn({ file, modelId, product, onTick }) {
  const base = { garment_url: TRY(product.img), product_id: product.id, description: product.name, category: T[product.type].vt };
  let r;
  if (file) { const fd = new FormData(); fd.append('person', await shrink(file)); for (const k in base) fd.append(k, base[k]); r = await fetch(FN, { method: 'POST', body: fd }); }
  else r = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...base, person_url: TRY(modelId) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'The fitting room could not start. Please try again.');
  if (j.status === 'done' && j.result_url) return j.result_url;
  const t0 = Date.now();
  while (Date.now() - t0 < 200000) {
    await sleep(1500); onTick && onTick((Date.now() - t0) / 1000);
    const s = await (await fetch(`${FN}?id=${j.id}`)).json().catch(() => ({}));
    if (s.status === 'done' && s.result_url) return s.result_url;
    if (s.status === 'failed') throw new Error(s.error || 'The AI could not finish this look.');
  }
  throw new Error('The AI is taking longer than usual. Please try again in a minute.');
}
// the finished look as a small picture kept on this device, so it still opens after the private server copy is deleted
async function keepLook(url) {
  const r = await fetch(url); if (!r.ok) throw new Error('look not loaded');
  const blob = await r.blob(), bmp = await createImageBitmap(blob), k = Math.min(1, 1100 / bmp.height), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return { full: URL.createObjectURL(blob), kept: c.toDataURL('image/jpeg', .82) };
}
function saveLooks() {   // the browser's space is small: drop the oldest looks until they fit
  for (let n = Math.min(8, looks.length); n >= 0; n--) { try { localStorage.setItem('aarani-looks', JSON.stringify(looks.slice(0, n))); return; } catch (e) {} }
}
let warmAt = 0;
function warmAI() { if (Date.now() - warmAt < 100000) return; warmAt = Date.now(); fetch(`${FN}?warm=1`).catch(() => {}); }

/* ---------- nav & search ---------- */
const nav = $('#nav');
function navState() { nav.classList.toggle('solid', S.view !== 'home' || scrollY > 40); }
addEventListener('scroll', navState, { passive: true });
$$('.dd > button').forEach(b => b.addEventListener('click', e => {
  if (b.hasAttribute('data-col-nav') && matchMedia('(hover: hover)').matches) { e.stopPropagation(); go('collections'); return; } const d = b.parentElement, o = !d.classList.contains('open'); $$('.dd').forEach(x => { x.classList.remove('open'); x.firstElementChild.setAttribute('aria-expanded', 'false'); }); d.classList.toggle('open', o); b.setAttribute('aria-expanded', o); e.stopPropagation(); }));
document.addEventListener('click', e => { if (!e.target.closest('.dd')) $$('.dd').forEach(x => x.classList.remove('open')); if (!e.target.closest('.search, #suggest, #searchBtn')) closeSuggest(); if (!e.target.closest('.pick-model')) { $('#modelList').hidden = true; $('#modelBtn').setAttribute('aria-expanded', 'false'); } });
$('#burger').addEventListener('click', () => openDrawer('#menu'));
$('#searchBtn').addEventListener('click', () => { nav.classList.toggle('searching'); if (nav.classList.contains('searching')) $('#q').focus(); });
const q = $('#q'); let sIdx = -1;
function closeSuggest() { $('#suggest').hidden = true; nav.classList.remove('searching'); sIdx = -1; }
const hay = p => [p.name, p.fabric, p.colour, p.weave, T[p.type].label, C[p.col]?.short].join(' ').toLowerCase();
function findP(t) { t = t.trim().toLowerCase(); if (!t) return []; return P.filter(p => hay(p).includes(t)).slice(0, 7); }
q.addEventListener('input', () => {
  const r = findP(q.value), box = $('#suggest'); sIdx = -1;
  if (!q.value.trim()) { box.hidden = true; return; }
  box.innerHTML = r.length ? r.map(p => `<a href="#p-${p.id}" data-pid="${p.id}"><img src="${IMG(p.img)}" alt=""><span>${esc(p.name)}<small>${T[p.type].one} · Rent ${inr(p.rent)}</small></span></a>`).join('') + `<a href="#shop-all" data-allq><span>See all results for “${esc(q.value)}”</span></a>` : `<p>No pieces match “${esc(q.value)}”. Try saree, gown or sherwani.</p>`;
  box.hidden = false;
});
q.addEventListener('keydown', e => {
  const items = $$('#suggest a'); if (!items.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sIdx = (sIdx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items.forEach((a, i) => a.classList.toggle('on', i === sIdx)); }
  if (e.key === 'Enter') { e.preventDefault(); (items[sIdx] || items[items.length - 1]).click(); }
  if (e.key === 'Escape') { closeSuggest(); q.blur(); }
});
$('#suggest').addEventListener('click', e => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); if (a.dataset.pid) openQV(a.dataset.pid); else { S.query = q.value.trim(); go('shop-all'); } closeSuggest(); });

/* ---------- router ---------- */
function parseHash(h) {
  h = (h || '').replace(/^#/, '');
  if (h.startsWith('p-') && byId(h.slice(2))) return { view: null, qv: h.slice(2) };
  if (h.startsWith('shop-')) { const [shop, ...w] = h.slice(5).split('-'); return { view: 'shop', shop, weave: w.join('-') }; }
  if (h === 'tryon' || h === 'studio') return { view: 'tryon' };
  if (h === 'contact' || h === 'visit' || h === 'faq') return { view: 'contact' };
  if (['categories', 'collections', 'pieces', 'weaves', 'bridal', 'him', 'motion', 'offers', 'reviews'].includes(h)) return { view: 'home', scroll: h };
  return { view: 'home' };
}
function navH() { return nav.getBoundingClientRect().height || 72; }
function scrollToSection(id, smooth) {
  const el = $('#' + id); if (!el) return;
  const y = () => Math.max(0, el.getBoundingClientRect().top + scrollY - navH() + (id === 'studio' ? 6 : 1));
  scrollTo({ top: y(), behavior: smooth && !reduce ? 'smooth' : 'instant' });
  // re-check once fonts and images settle so the section lands exactly under the bar
  setTimeout(() => { if (Math.abs(el.getBoundingClientRect().top - navH()) > 8 && S.view === 'home') scrollTo({ top: y(), behavior: 'instant' }); }, smooth ? 900 : 350);
}
function show(o) {
  if (o.qv) { if (!S.view || !$('#v-' + S.view) || $('#v-' + S.view).hidden) setView('home'); openQV(o.qv, false); return; }
  closeQV(false);
  if (o.view === 'shop') { S.shop = o.shop; S.weave = o.weave || ''; if (S.shop !== 'all') S.query = ''; setView('shop'); renderShop(); scrollTo({ top: 0, behavior: 'instant' }); }
  else if (o.view === 'tryon' || o.view === 'contact') { setView(o.view); document.title = (o.view === 'tryon' ? 'AI Try-On' : 'Contact') + ' · Aarani Boutique'; scrollTo({ top: 0, behavior: 'instant' }); if (o.view === 'tryon') { setTimeout(() => loadPose().catch(() => {}), 1500); } }
  else { const was = S.view; setView('home'); if (o.scroll) requestAnimationFrame(() => scrollToSection(o.scroll, was === 'home')); else if (was !== 'home') scrollTo({ top: 0, behavior: 'instant' }); }
}
const HOME_TITLE = document.title;
function setView(v) { S.view = v; if (v === 'home') document.title = HOME_TITLE; $$('.view').forEach(x => x.hidden = x.id !== 'v-' + v); navState(); if (ST) setTimeout(() => ST.refresh(), 60); }
function go(h) { closeDrawers(); if ('#' + h === location.hash) { show(parseHash(h)); return; } history.pushState(null, '', h ? '#' + h : location.pathname); lastShown = location.hash; show(parseHash(h)); }
let lastShown = null;
const route = () => { if (lastShown === location.hash) return; lastShown = location.hash; show(parseHash(location.hash)); };
addEventListener('popstate', route); addEventListener('hashchange', route);
document.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#"]');
  const sc = e.target.closest('[data-scroll]');
  if (sc) { e.preventDefault(); go(sc.dataset.scroll); return; }
  const tr = e.target.closest('[data-trial]'); if (tr) { e.preventDefault(); go('tryon'); setMode('trial'); return; }
  if (a && !a.hasAttribute('data-pid') && !a.closest('#suggest')) { const h = a.getAttribute('href').slice(1); if (h === '' || h.startsWith('shop-') || h.startsWith('p-') || ['studio', 'tryon', 'contact'].includes(h)) { e.preventDefault(); go(h === 'studio' ? 'tryon' : h); } }
  const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); go(g.dataset.go === 'home' ? '' : g.dataset.go); }
});

/* ---------- runway ---------- */
const RW = window.RUNWAY; let rwI = 0, rwT0 = 0, rwPaused = false, rwVisible = true, rwRaf;
const RW_MS = 9000;
const small = () => innerWidth < 900 || (navigator.connection && navigator.connection.saveData);
/* light (≈1280px) version of a clip for small screens: an uploaded banner names its own; generated ones sit beside the full file */
const clip = (v, light, vm) => { if (!(light || small())) return v; if (vm) return vm; return /^assets\/gen\/.+\.mp4$/.test(v) ? v.replace(/\.mp4$/, '-m.mp4') : v; };
function buildRunway() {
  $('#stage').innerHTML = RW.map((s, i) => `<div class="scene" data-i="${i}" style="--fx:${Number(s.focusX ?? 50)}%"><div class="walk">${s.video ? `<video src="${clip(s.video, false, s.videoM)}" poster="${IMG(s.img)}" muted playsinline preload="${i ? 'metadata' : 'auto'}" aria-label="${s.name} collection: models walking the runway"></video>` : `<img src="${IMG(s.img)}" alt="${s.name} collection: models on the runway" ${i ? 'loading="lazy"' : 'fetchpriority="high"'}>`}</div></div>`).join('');
  $('#rwPick').innerHTML = RW.map((s, i) => `<button role="tab" aria-selected="false" data-rw="${i}"><img src="${IMG(s.img)}" alt=""><span>${s.name} collection<small>${C[s.id].line.split(',')[0]}</small></span><i></i></button>`).join('');
  $('#rwDots').innerHTML = RW.map(() => '<i></i>').join('');
  $('#rwPick').addEventListener('click', e => { const b = e.target.closest('[data-rw]'); if (b) rwGo(+b.dataset.rw); });
  $('#rwPrev').addEventListener('click', () => rwGo(rwI - 1));
  $('#rwNext').addEventListener('click', () => rwGo(rwI + 1));
  const rw = $('#runway');
  rw.addEventListener('mouseenter', () => rwPaused = true); rw.addEventListener('mouseleave', () => { rwPaused = false; });
  rw.addEventListener('keydown', e => { if (e.key === 'ArrowRight') rwGo(rwI + 1); if (e.key === 'ArrowLeft') rwGo(rwI - 1); });
  let x0 = null; rw.addEventListener('touchstart', e => x0 = e.touches[0].clientX, { passive: true });
  rw.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 45) rwGo(rwI + (dx < 0 ? 1 : -1)); x0 = null; });
  new IntersectionObserver(([en]) => { rwVisible = en.isIntersecting; $$('#stage video').forEach(v => rwVisible && v.closest('.scene.on') ? v.play().catch(() => {}) : v.pause()); }, { threshold: .2 }).observe(rw);
  $$('#stage video').forEach(v => { v.addEventListener('ended', () => { if (!v.closest('.scene.on')) return; if (rwPaused) { v.currentTime = 0; v.play().catch(() => {}); } else rwGo(rwI + 1); }); });
  $('#rwCopy').addEventListener('click', e => { const t = e.target.closest('[data-rwtry]'); if (t) tryInStudio(t.dataset.rwtry); });
  rwGo(0, true); tick();
}
const RATE = .85; // a slightly slower, more graceful runway walk
let rwBusy = false;
function rwGo(i, first) {
  const next = (i + RW.length) % RW.length;
  if (!first && (next === rwI || rwBusy)) return;
  const prevI = rwI; rwI = next; rwT0 = performance.now();
  const s = RW[rwI], scenes = $$('.scene');
  scenes.forEach((sc, k) => {
    const on = k === rwI, was = k === prevI && !first;
    sc.classList.toggle('on', on); sc.classList.toggle('prev', was); sc.classList.remove('wipe');
    const w = sc.querySelector('.walk'); if (on) w.classList.remove('anim');
    const v = sc.querySelector('video');
    if (v) { if (on && !reduce) { v.currentTime = 0; v.playbackRate = RATE; v.play().catch(() => {}); } else if (!was) v.pause(); }
    if (on && !reduce && !v) { void w.offsetWidth; w.classList.add('anim'); }
    if (on && !first && !reduce) { void sc.offsetWidth; sc.classList.add('wipe'); }
  });
  if (!first) { rwBusy = true; setTimeout(() => { rwBusy = false; scenes.forEach((sc, k) => { if (k !== rwI) { sc.classList.remove('prev'); const v = sc.querySelector('video'); v && v.pause(); } }); }, reduce ? 0 : 1150); setTimeout(() => scenes[rwI].classList.remove('wipe'), reduce ? 0 : 1650); }
  $$('#rwPick button').forEach((b, k) => b.setAttribute('aria-selected', k === rwI));
  $$('#rwDots i').forEach((d, k) => d.classList.toggle('on', k === rwI));
  const c = $('#rwCopy'); c.classList.remove('in');
  const target = s.id === 'casual' ? 'casualcol' : s.id, worn = s.worn.map(byId);
  const fill = () => {
    c.innerHTML = `<p class="rw-name">${s.name} collection</p>
      <h1>${s.title.map(t => `<span class="ln"><span>${t}</span></span>`).join('')}</h1>
      <p class="line">${s.line}</p>
      <div class="rw-ctas"><a class="btn-solid" href="#shop-${target}">${s.cta}</a><button class="btn-ghost" data-rwtry="${worn[1].id}">Try it on with AI</button></div>
      <div class="worn"><span>Worn on the runway</span>${worn.map(p => `<a href="#p-${p.id}" data-pid="${p.id}"><img src="${IMG(p.img)}" alt=""><span>${esc(p.name)}<small>Rent ${inr(p.rent)}</small></span></a>`).join('')}</div>`;
    void c.offsetWidth; c.classList.add('in');
  };
  first || reduce ? fill() : setTimeout(fill, 380);
}
function tick() {
  if (rwPaused || !rwVisible || document.hidden) rwT0 += 16; // hold the timer while paused
  const v = $(`.scene[data-i="${rwI}"] video`);
  const vOk = v && !reduce && v.duration > 0 && !v.error;
  const p = vOk ? v.currentTime / v.duration : Math.min(1, (performance.now() - rwT0) / RW_MS);
  const btn = $(`#rwPick button[data-rw="${rwI}"] i`); if (btn) btn.style.setProperty('--p', p);
  if (!vOk && p >= 1 && !reduce && !(v && !v.error && v.readyState < 1 && performance.now() - rwT0 < RW_MS + 4000)) rwGo(rwI + 1);
  rwRaf = requestAnimationFrame(tick);
}

/* ---------- studio ---------- */
const STUDIO_COLS = [
  { k: 'wedding', label: 'Wedding Collection', sub: 'Bridal & groom', f: p => p.col === 'wedding' },
  { k: 'casual', label: 'Casual Collection', sub: 'Everyday ease', f: p => p.col === 'casual' },
  { k: 'party', label: 'Party Collection', sub: 'Evening edit', f: p => p.col === 'party' },
  { k: 'women', label: "Women's Wear", sub: 'All women', f: p => p.g === 'w' },
  { k: 'men', label: "Men's Wear", sub: 'All men', f: p => p.g === 'm' },
  { k: 'saree', label: 'Sarees', sub: 'Kanjivaram, Banarasi', f: p => p.type === 'saree' },
  { k: 'lehenga', label: 'Lehengas', sub: 'Bridal & festive', f: p => p.type === 'lehenga' },
  { k: 'gown', label: 'Gowns', sub: 'Evening & Indo-western', f: p => p.type === 'gown' },
  { k: 'suit', label: 'Suits', sub: 'Tuxedos & bandhgalas', f: p => p.type === 'suit' },
  { k: 'kurti', label: 'Kurtis', sub: 'Sets & anarkalis', f: p => p.type === 'kurti' }
];
const canTry = p => p.tryon !== false || p.type === 'saree';   // sarees with half-length photos are completed by the edit model
const colPool = () => P.filter(p => canTry(p) && STUDIO_COLS.find(c => c.k === S.col).f(p));
function renderStudioCols() {
  $('#stCols').innerHTML = STUDIO_COLS.map(c => { const p = P.find(x => canTry(x) && c.f(x)); return `<button class="col-btn" role="option" aria-selected="${c.k === S.col}" data-col="${c.k}"><img src="${IMG(p.img)}" alt="" loading="lazy"><span>${c.label}<small>${c.sub}</small></span></button>`; }).join('');
}
function renderTypes() {
  const pool = colPool(), types = [...new Set(pool.map(p => p.type))];
  if (!types.includes(S.type)) S.type = 'all';
  $('#stTypes').innerHTML = (types.length > 1 ? [`<button class="chip" role="tab" aria-selected="${S.type === 'all'}" data-type="all">All</button>`] : []).concat(types.map(t => `<button class="chip" role="tab" aria-selected="${S.type === t || types.length === 1}" data-type="${t}">${T[t].one}</button>`)).join('');
  renderGarments();
}
function renderGarments() {
  const list = colPool().filter(p => S.type === 'all' || p.type === S.type);
  if (!list.find(p => p.id === S.gid)) S.gid = list[0]?.id;
  $('#stGarments').innerHTML = list.map(p => `<button class="g-thumb" role="option" aria-selected="${p.id === S.gid}" data-gid="${p.id}" title="${esc(p.name)}"><img src="${IMG(p.img)}" alt="${esc(p.name)}" loading="lazy"></button>`).join('');
  selectGarment(S.gid, true);
}
function selectGarment(id, quiet) {
  const p = byId(id); if (!p) return; S.gid = id;
  $$('#stGarments .g-thumb').forEach(b => b.setAttribute('aria-selected', b.dataset.gid === id));
  const sib = siblings(p);
  $('#gInfo').innerHTML = `<b>${esc(p.name)}</b><span class="pr">${inr(p.rent)} <small>/ 3 days</small></span><small>${esc(p.fabric)}</small><small>Buy ${inr(p.buy)}</small>
    <div class="sw">${sib.slice(0, 7).map(x => `<button class="dot" style="background:${x.hex}" aria-label="${esc(x.colour)} ${T[x.type].one.toLowerCase()}" aria-pressed="${x.id === id}" data-sw="${x.id}"></button>`).join('')}<span>${esc(p.colour)}</span></div>`;
  setRoom(p.g);
  if (!S.busy) showMirror(IMG(p.img), `${p.name}`, 'Outfit preview');
  const row = $('#stGarments'), b = $(`#stGarments [data-gid="${id}"]`); // scroll only the garment row, never the page
  if (b && (b.offsetLeft < row.scrollLeft || b.offsetLeft + b.offsetWidth > row.scrollLeft + row.clientWidth)) row.scrollTo({ left: b.offsetLeft - 8, behavior: quiet || reduce ? 'instant' : 'smooth' });
  readyCheck();
}
function setRoom(g) { $$('.room-bg').forEach(im => im.classList.toggle('on', im.dataset.room === g)); $('#room').classList.toggle('men', g === 'm'); }
function showMirror(src, cap, tag) {
  const img = $('#mImg'); $('#mBA').hidden = true; img.hidden = false; $('#mirror').classList.remove('zoom');
  if (img.getAttribute('src') !== src) { img.classList.add('swap'); setTimeout(() => { img.src = src; img.onload = () => img.classList.remove('swap'); }, reduce ? 0 : 220); }
  $('#mCap').textContent = cap; $('#roomCap').textContent = cap; const t = $('#roomTag'); t.textContent = tag; t.classList.toggle('ai', tag === 'AI try-on');
}
function showResult(before, after, cap) {
  $('#mImg').hidden = true; const ba = $('#mBA'); ba.querySelector('.ba-a').src = before; ba.querySelector('.ba-b img').src = after; ba.hidden = false;
  const r = ba.querySelector('input'); r.value = 50; ba.style.setProperty('--p', '50%');
  $('#mCap').textContent = cap; $('#roomCap').textContent = cap; const t = $('#roomTag'); t.textContent = 'AI try-on'; t.classList.add('ai');
  if (G && !reduce) G.fromTo(r, { value: 96 }, { value: 50, duration: 1.4, ease: 'power3.inOut', onUpdate: () => ba.style.setProperty('--p', r.value + '%') });
}
$('#mBA input').addEventListener('input', e => $('#mBA').style.setProperty('--p', e.target.value + '%'));
function personSrc() { return S.file ? S.fileURL : S.person ? IMG(S.person) : null; }
function readyCheck() {
  const p = byId(S.gid), ok = p && (S.file || S.person) && !S.busy; $('#tryBtn').disabled = !ok;
  const m = $('#stMsg'); m.classList.remove('err');
  if (S.busy) return;
  if (!p) m.textContent = 'Choose a garment.';
  else if (!S.file && !S.person) m.textContent = 'Now upload a full-length photo or choose a model.';
  else { const mg = S.person && window.MODELS.find(x => x.id === S.person).g; m.textContent = mg && mg !== p.g ? `Tip: ${p.name} is ${p.g === 'w' ? "women's" : "men's"} wear. Pick a matching model for the best fit.` : `Ready: ${p.name}.`; }
}
function renderModels() {
  $('#modelList').innerHTML = window.MODELS.map(m => `<button role="option" aria-selected="${S.person === m.id}" data-model="${m.id}"><img src="${IMG(m.id)}" alt="">${m.label}</button>`).join('');
}
function setPerson(id) {
  S.person = id; S.file = null; const m = window.MODELS.find(x => x.id === id);
  $('#modelT').textContent = m.label; const b = $('#modelBtn'); b.classList.add('has'); b.querySelector('.av')?.remove(); b.insertAdjacentHTML('afterbegin', `<img class="av" src="${IMG(id)}" alt="">`); b.querySelector('svg')?.remove();
  S.checkTok = (S.checkTok || 0) + 1; $('#pCheck').hidden = true; resetUpload(); $('#modelList').hidden = true; b.setAttribute('aria-expanded', 'false');
  if (!S.busy) showMirror(IMG(id), `${m.label}, ready for a fitting`, 'Your model'); renderModels(); readyCheck(); warmAI();
}
function resetUpload() { $('#drop').classList.remove('has'); $('#upT').textContent = 'Upload Your Photo'; $('#upS').textContent = 'Head to feet · JPG, PNG or WebP up to 10 MB'; $('#drop .thumb')?.remove(); }
/* ---------- photo check: runs on the shopper's phone before anything is uploaded ---------- */
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
let poseP = null;
function loadPose() {
  return poseP ||= (async () => {
    const v = await import(`${MP}/vision_bundle.mjs`);
    const fs = await v.FilesetResolver.forVisionTasks(`${MP}/wasm`);
    const opts = d => ({ baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task', delegate: d }, runningMode: 'IMAGE', numPoses: 3, minPoseDetectionConfidence: .5, minPosePresenceConfidence: .5 });
    try { return await v.PoseLandmarker.createFromOptions(fs, opts('GPU')); } catch { return await v.PoseLandmarker.createFromOptions(fs, opts('CPU')); }
  })().catch(e => { poseP = null; throw e; });
}
const decode = f => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('decode')); i.src = URL.createObjectURL(f); });
/* light, sharpness and size, measured on a copy at most 512 px long */
function pixelStats(img) {
  const k = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h); let sum = 0;
  for (let i = 0, j = 0; i < d.length; i += 4, j++) { g[j] = .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]; sum += g[j]; }
  let ls = 0, lq = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let xx = 1; xx < w - 1; xx++) { const j = y * w + xx, l = 4 * g[j] - g[j - 1] - g[j + 1] - g[j - w] - g[j + w]; ls += l; lq += l * l; n++; }
  const mean = ls / n;
  return { bright: sum / (w * h), sharp: lq / n - mean * mean, w: img.naturalWidth, h: img.naturalHeight };
}
/* returns { ok, level: 'good' | 'warn' | 'bad', title, tips[] } */
async function checkPhoto(f) {
  const img = await decode(f), st = pixelStats(img), bad = [], warn = [];
  if (Math.min(st.w, st.h) < 360) bad.push(['This photo is too small', `It is ${st.w} × ${st.h} px. Use a photo at least 600 px wide, straight from your camera.`]);
  if (st.bright < 55) bad.push(['This photo is too dark', 'Stand facing a window or a bright light and take it again.']);
  else if (st.bright > 232) warn.push(['This photo looks washed out', 'Move out of direct sun or a very bright background.']);
  if (st.bright < 55) {} else if (st.sharp < 18) bad.push(['This photo is blurry', 'Hold the phone steady, tap to focus and take it again.']);
  else if (st.sharp < 45) warn.push(['This photo is a little soft', 'A sharper photo gives a cleaner drape.']);
  if (st.w > st.h * 1.05) warn.push(['This photo is landscape', 'Turn the phone upright so you fill more of the frame.']);
  let pose = null;
  try { const pl = await Promise.race([loadPose(), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 20000))]); pose = pl.detect(img); } catch (e) { pose = null; }
  URL.revokeObjectURL(img.src);
  if (pose) {
    const people = (pose.landmarks || []).filter(lm => lm.filter(p => (p.visibility ?? 1) > .5).length >= 8);
    if (!people.length) bad.unshift(['We could not find a person', 'Use a clear photo of yourself standing, head to feet, facing the camera.']);
    else if (people.length > 1) bad.unshift(['There is more than one person', 'Use a photo with only you in it, or crop the others out.']);
    else {
      const L = people[0], vis = i => (L[i].visibility ?? 1) > .5 && L[i].y > -.02 && L[i].y < 1.02 && L[i].x > -.02 && L[i].x < 1.02;
      const head = vis(0) || vis(7) || vis(8), feet = (vis(27) || vis(28)) && (vis(29) || vis(30) || vis(31) || vis(32));
      S.fullBody = head && feet;
      if (!head && !feet) bad.unshift(['Your head is cut off', 'Step back so the photo shows your whole head, ideally down to your feet.']);
      else if (!head) bad.unshift(['Your head is cut off', 'Step back or tilt the phone so your whole head is in the photo.']);
      else if (!feet) warn.unshift(['Your feet are not in the photo', 'We will complete the rest of your body with AI, so height and shape are estimated. A head-to-feet photo gives the truest fit.']);
      else {
        const ys = [0, 27, 28, 29, 30].map(i => L[i].y), tall = Math.max(...ys) - Math.min(...ys);
        if (tall < .42) warn.unshift(['You are quite far away', 'Move closer so you fill most of the photo height.']);
        const hipY = (L[23].y + L[24].y) / 2, kneeY = (L[25].y + L[26].y) / 2, shY = (L[11].y + L[12].y) / 2;
        if (vis(25) && vis(26) && (kneeY - hipY) < .45 * (hipY - shY)) bad.unshift(['It looks like you are sitting', 'Stand up straight for the photo, arms by your sides.']);
        const shW = Math.abs(L[11].x - L[12].x), torso = Math.abs(hipY - shY);
        if (torso > 0 && shW / torso < .28) warn.push(['You are turned to the side', 'Face the camera straight on for the best fit.']);
      }
    }
  }
  if (bad.length) return { ok: false, level: 'bad', title: bad[0][0], tips: [bad[0][1], ...bad.slice(1).map(b => b[0] + '.'), ...warn.map(w => w[0] + '.')] };
  if (warn.length) return { ok: true, level: 'warn', title: warn[0][0], tips: warn.map(w => w[1]), checked: !!pose };
  return { ok: true, level: 'good', title: pose ? 'Great photo: one person, head to feet, good light' : 'Photo looks clear and well lit', tips: pose ? [] : ['Make sure it shows you from head to feet.'], checked: !!pose };
}
function showCheck(r, f) {
  const box = $('#pCheck'); box.hidden = false; box.className = 'pcheck ' + (r ? r.level : 'busy');
  if (!r) { box.innerHTML = '<span class="pc-spin" aria-hidden="true"></span><div><b>Checking your photo…</b><p>Looking for one person, head to feet, in good light. This stays on your phone.</p></div>'; return; }
  const ic = r.level === 'good' ? '<path d="m5 12.5 4.5 4.5L19 7.5"/>' : r.level === 'warn' ? '<path d="M12 4 2.8 20h18.4Z"/><path d="M12 10v4.5M12 17.3v.2"/>' : '<circle cx="12" cy="12" r="9"/><path d="m8.5 8.5 7 7M15.5 8.5l-7 7"/>';
  box.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ic}</svg><div><b>${esc(r.title)}</b>${r.tips.map(t => `<p>${esc(t)}</p>`).join('')}
    <div class="pc-act">${r.level !== 'good' ? '<button type="button" class="btn-line sm" data-pc-new>Choose another photo</button>' : ''}${r.level === 'warn' ? '' : ''}</div></div>`;
  $('#pGuide').open = r.level !== 'good';
}
function setFile(f) {
  if (!f) return;
  if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { toast('Please choose a JPG, PNG or WebP photo'); return; }
  if (f.size > 10 * 1024 * 1024) { toast('Please use a photo under 10 MB'); return; }
  const tok = S.checkTok = (S.checkTok || 0) + 1;
  S.file = null; readyCheck(); showCheck(null);
  checkPhoto(f).then(r => { if (tok !== S.checkTok) return; showCheck(r); if (r.ok) acceptFile(f); else { resetUpload(); $('#stMsg').textContent = 'Please choose another photo.'; } })
    .catch(() => { if (tok !== S.checkTok) return; showCheck({ ok: false, level: 'bad', title: 'We could not open this photo', tips: ['Try a JPG straight from your camera.'] }); });
}
function acceptFile(f) {
  S.file = f; S.person = null; S.fileURL && URL.revokeObjectURL(S.fileURL); S.fileURL = URL.createObjectURL(f);
  const d = $('#drop'); d.classList.add('has'); $('#upT').textContent = 'Your photo is ready'; $('#upS').textContent = f.name.length > 26 ? f.name.slice(0, 24) + '…' : f.name;
  d.querySelector('.thumb')?.remove(); d.querySelector('svg').insertAdjacentHTML('afterend', `<img class="thumb" src="${S.fileURL}" alt="">`);
  const mb = $('#modelBtn'); mb.classList.remove('has'); mb.querySelector('.av')?.remove(); if (!mb.querySelector('svg')) mb.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.6"/><path d="M5 20c1.2-3.4 3.9-5 7-5s5.8 1.6 7 5"/></svg>'); $('#modelT').textContent = 'Or Choose a Model';
  if (!S.busy) showMirror(S.fileURL, 'Your photo', 'Your photo'); renderModels(); readyCheck(); warmAI();
}
document.addEventListener('click', e => { if (e.target.closest('[data-pc-new]')) $('#file').click(); });

const STEPS = ['Uploading your photo…', 'Reading your pose…', 'Draping the fabric to fit you…', 'Matching light and shadow…', 'Adding the finishing touches…'];
async function runTryOn() {
  const p = byId(S.gid); if (!p || (!S.file && !S.person) || S.busy) return;
  S.busy = true; const before = personSrc(), btn = $('#tryBtn');
  btn.classList.add('busy'); btn.disabled = true; btn.querySelector('span').textContent = 'Dressing you…';
  showMirror(before, 'Fitting in progress', 'AI working'); $('#mLoad').hidden = false; $('#stMsg').textContent = 'Keep this page open. This takes about a minute.';
  const steps = $$('#mSteps span'); let t = 0;
  const upd = s => { t = s; const k = s < 3 ? 0 : s < 9 ? 1 : 2; steps.forEach((el, i) => { el.classList.toggle('on', i === k); el.classList.toggle('done', i < k); }); $('#mLoadT').textContent = STEPS[Math.min(STEPS.length - 1, Math.floor(s / 10))]; $('#mLoadS').textContent = Math.round(s) + ' s' + (s > 35 ? ' · warming up the fitting room' : ''); };
  const iv = setInterval(() => upd(t + 1), 1000); upd(0);
  try {
    const url = await aiTryOn({ file: S.file, modelId: S.person, product: p, onTick: upd });
    steps.forEach(el => { el.classList.remove('on'); el.classList.add('done'); });
    const pic = await keepLook(url).catch(() => null), shown = pic ? pic.full : url;
    await new Promise(r => { const i = new Image(); i.onload = i.onerror = r; i.src = shown; });
    $('#mLoad').hidden = true; showResult(before, shown, `${p.name} · drag to compare`);
    if (pic) { looks = [{ pid: p.id, url: pic.kept, before: S.person ? IMG(S.person) : null, t: Date.now() }, ...looks].slice(0, 8); saveLooks(); }
    renderLooks(0);
    $('#stMsg').innerHTML = `Your look is ready. <button class="retry" data-add="${p.id}">Add ${esc(p.name)} to bag</button>`;
  } catch (e) {
    $('#mLoad').hidden = true; showMirror(before, 'The fitting did not finish', 'Not finished');
    const m = $('#stMsg'); m.classList.add('err'); m.innerHTML = `${esc(e.message)} <button class="retry" id="retry">Retry</button>`;
  } finally {
    clearInterval(iv); S.busy = false; btn.classList.remove('busy'); btn.querySelector('span').textContent = 'Try On Now'; btn.disabled = !(S.file || S.person);
  }
}
function renderLooks(active) {
  const box = $('#looks'); box.hidden = !looks.length;
  $('#looksRow').innerHTML = looks.map((l, i) => `<button aria-pressed="${i === active}" data-look="${i}" title="${esc(byId(l.pid)?.name || 'Look')}"><img src="${l.url}" alt="AI look ${i + 1}"></button>`).join('');
}
function setMode(m) { $$('.seg button').forEach(b => b.setAttribute('aria-selected', b.dataset.mode === m)); $('#paneAI').hidden = m !== 'ai'; $('#paneTrial').hidden = m !== 'trial'; }
function initStudio() {
  renderStudioCols(); renderTypes(); renderModels();
  $('#stCols').addEventListener('click', e => { const b = e.target.closest('[data-col]'); if (!b) return; S.col = b.dataset.col; S.type = 'all'; $$('#stCols .col-btn').forEach(x => x.setAttribute('aria-selected', x === b)); renderTypes(); if (G && !reduce) G.from('#stGarments .g-thumb', { y: 14, opacity: 0, stagger: .04, duration: .45, ease: 'power2.out' }); });
  $('#stTypes').addEventListener('click', e => { const b = e.target.closest('[data-type]'); if (!b) return; S.type = b.dataset.type; $$('#stTypes .chip').forEach(x => x.setAttribute('aria-selected', x === b)); renderGarments(); });
  $('#stGarments').addEventListener('click', e => { const b = e.target.closest('[data-gid]'); if (b) selectGarment(b.dataset.gid); });
  $('#gInfo').addEventListener('click', e => { const b = e.target.closest('[data-sw]'); if (!b) return; const p = byId(b.dataset.sw); if (!$(`#stGarments [data-gid="${p.id}"]`)) { S.col = p.g === 'w' ? 'women' : 'men'; S.type = p.type; renderStudioCols(); renderTypes(); } selectGarment(p.id); });
  $$('.gx-arrow').forEach(b => b.addEventListener('click', () => $('#stGarments').scrollBy({ left: +b.dataset.gx * 250, behavior: 'smooth' })));
  $('#file').addEventListener('change', e => { setFile(e.target.files[0]); e.target.value = ''; });
  const d = $('#drop');
  ['dragenter', 'dragover'].forEach(t => d.addEventListener(t, e => { e.preventDefault(); d.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach(t => d.addEventListener(t, e => { e.preventDefault(); d.classList.remove('drag'); if (t === 'drop') setFile(e.dataTransfer.files[0]); }));
  $('#modelBtn').addEventListener('click', e => { e.stopPropagation(); const l = $('#modelList'); l.hidden = !l.hidden; e.currentTarget.setAttribute('aria-expanded', !l.hidden); });
  $('#modelList').addEventListener('click', e => { const b = e.target.closest('[data-model]'); if (b) setPerson(b.dataset.model); });
  $('#tryBtn').addEventListener('click', runTryOn);
  $('#stMsg').addEventListener('click', e => { if (e.target.id === 'retry') runTryOn(); const a = e.target.closest('[data-add]'); if (a) addToBag(byId(a.dataset.add), 'rent', 'M', $('#mirror')); });
  $('#looksRow').addEventListener('click', e => { const b = e.target.closest('[data-look]'); if (!b) return; const l = looks[+b.dataset.look], p = byId(l.pid); renderLooks(+b.dataset.look); if (l.before) showResult(l.before, l.url, `${p ? p.name : 'Look'} · drag to compare`); else showMirror(l.url, p ? p.name : 'Your look', 'AI try-on'); });
  $('#mZoom').addEventListener('click', () => $('#mirror').classList.toggle('zoom'));
  $('#mirror').addEventListener('click', e => { const m = $('#mirror'); if (!m.classList.contains('zoom') || e.target.matches('input')) return; const r = m.getBoundingClientRect(); m.style.setProperty('--zx', ((e.clientX - r.left) / r.width * 100) + '%'); m.style.setProperty('--zy', ((e.clientY - r.top) / r.height * 100) + '%'); });
  $('#mReset').addEventListener('click', () => { if (!S.busy) { const p = byId(S.gid); showMirror(IMG(p.img), p.name, 'Outfit preview'); } });
  $('#mFull').addEventListener('click', () => { const r = $('#room'); document.fullscreenElement ? document.exitFullscreen() : r.requestFullscreen?.().catch(() => toast('Full screen is not available here')); });
  $$('.seg button').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $('#trialForm').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target, m = $('#trialMsg'); m.textContent = 'Booking…';
    const items = S.gid ? [{ id: S.gid, name: byId(S.gid).name, mode: 'trial' }] : [];
    try { await rest('fitting_requests', { name: f.name.value.trim(), phone: f.phone.value.trim(), event_date: f.date.value, preference: 'Trial room · ' + f.occasion.value, items }); m.textContent = 'Requested. We will confirm your slot on WhatsApp.'; f.reset(); }
    catch (x) { m.textContent = 'Could not save right now. Please message us on WhatsApp.'; }
  });
  renderLooks(-1);
}
function tryInStudio(id) {
  const p = byId(id); if (!canTry(p)) { toast('This photo is not full length, so AI try-on is not available for it'); return; } closeQV(); closeDrawers();
  S.col = p.col === 'traditional' ? (p.g === 'w' ? 'women' : 'men') : p.col; S.type = p.type;
  renderStudioCols(); renderTypes(); selectGarment(id); setMode('ai');
  go('tryon'); toast(`${p.name} is in the dressing room`);
}

/* ---------- home: categories, collections, curated rail, weaves, for him ---------- */
const CATS_HOME = [
  { k: 'saree', t: 'Sarees', img: 'w-saree-temple' }, { k: 'lehenga', t: 'Lehengas', img: 'w-lehenga-maroon' },
  { k: 'gown', t: 'Gowns', img: 'w-gown-emerald' }, { k: 'kurti', t: 'Kurtis & sets', img: 'w-kurta-chikan' },
  { k: 'sherwani', t: 'Sherwanis', img: 'm-sherwani-ivory' }, { k: 'kurta', t: 'Kurtas', img: 'm-kurta-jacket' },
  { k: 'suit', t: 'Suits', img: 'm-suit-tux' }, { k: 'casual', t: 'Casual', img: 'm-casual-linen' }
];
const COLS_HOME = [
  { k: 'wedding', go: 'shop-wedding', img: 'edit-wedding', t: 'The wedding edit', d: 'Zardozi lehengas, Kanjivaram silks and ivory sherwanis for the muhurtham.' },
  { k: 'traditional', go: 'shop-traditional', img: 'edit-traditional', t: 'Traditional', d: 'Temple borders and kasavu, woven the old way.' },
  { k: 'party', go: 'shop-party', img: 'edit-party', t: 'Party', d: 'Sequin gowns and velvet tuxedos for nights that run late.' },
  { k: 'casual', go: 'shop-casualcol', img: 'edit-everyday', t: 'Everyday', d: 'Linen, chikankari and block prints for long Chennai days.' }
];
const PC_TABS = [
  ['new', 'New arrivals', p => p.tags.includes('new')], ['best', 'Bestsellers', p => p.tags.includes('bestseller')],
  ['bridal', 'Bridal', p => p.tags.includes('bridal') || p.col === 'wedding'], ['him', 'For him', p => p.g === 'm']
];
let pcTab = 'new';
function renderPieces(animate) {
  const f = PC_TABS.find(t => t[0] === pcTab)[2];
  let list = P.filter(f); if (list.length < 6) list = list.concat(P.filter(p => !list.includes(p) && p.g === (pcTab === 'him' ? 'm' : 'w')).slice(0, 8 - list.length));
  $('#pcTabs').innerHTML = PC_TABS.map(([k, l]) => `<button role="tab" aria-selected="${k === pcTab}" data-pc="${k}">${l}</button>`).join('');
  const tr = $('#pcTrack'); tr.innerHTML = list.slice(0, 12).map(p => card(p).replace('class="card rv"', 'class="card rv in" role="listitem"')).join(''); tr.scrollLeft = 0;
  if (animate && G && !reduce) G.from('#pcTrack .card', { y: 24, opacity: 0, stagger: .05, duration: .5, ease: 'power2.out' });
}
function renderHome() {
  const count = f => P.filter(f).length;
  $('#catRow').innerHTML = CATS_HOME.map(c => { const n = count(p => p.type === c.k); return n ? `<a class="cat rv" role="listitem" href="#shop-${c.k}"><span class="arch"><img src="${IMG(c.img)}" alt="" loading="lazy"></span><b>${c.t}</b><small>${n} ${n === 1 ? 'piece' : 'pieces'}</small></a>` : ''; }).join('');
  $('#colGrid').innerHTML = COLS_HOME.map((c, i) => { const n = count(p => p.col === c.k); return `<a class="colc rv c${i}" href="#${c.go}"><img src="${IMG(c.img)}" alt="" loading="lazy"><div class="colc-t"><h3>${c.t}</h3><p>${c.d}</p><span class="colc-n">${n} pieces <i aria-hidden="true"></i></span></div></a>`; }).join('');
  renderPieces();
  $('#pcTabs').addEventListener('click', e => { const b = e.target.closest('[data-pc]'); if (!b || b.dataset.pc === pcTab) return; pcTab = b.dataset.pc; renderPieces(true); });
  $$('[data-pcgo]').forEach(b => b.addEventListener('click', () => { const t = $('#pcTrack'); t.scrollBy({ left: +b.dataset.pcgo * t.clientWidth * .8, behavior: reduce ? 'auto' : 'smooth' }); }));
  // weaves: one tile per weave, its best photo first
  const sarees = P.filter(p => p.type === 'saree' && p.weave), wv = {};
  sarees.forEach(p => { (wv[p.weave] ||= []).push(p); });
  const order = Object.entries(wv).sort((a, b) => b[1].length - a[1].length).slice(0, 8);
  $('#wvAll').textContent = `All ${P.filter(p => p.type === 'saree').length} sarees`;
  $('#wvGrid').innerHTML = order.map(([w, ps]) => { const p = ps.find(x => !x.photo) || ps[0]; return `<a class="wvt rv" role="listitem" href="#shop-saree-${w.toLowerCase().replace(/\s+/g, "")}"><img src="${IMG(p.img)}" alt="" loading="lazy"${p.photo ? ' class="photo"' : ''}><span><b>${esc(w)}</b><small>${ps.length} ${ps.length === 1 ? 'saree' : 'sarees'}</small></span></a>`; }).join('');
  $('#himLinks').innerHTML = [['sherwani', 'Sherwanis'], ['kurta', 'Kurtas and veshti sets'], ['suit', 'Suits and tuxedos'], ['casual', 'Shirts and casual']].map(([k, l]) => `<li><a href="#shop-${k}"><span>${l}</span><small>${count(p => p.type === k)}</small></a></li>`).join('');
  if (G && ST && !reduce) {
    $$('.colc img').forEach(img => G.fromTo(img, { yPercent: -5 }, { yPercent: 5, ease: 'none', scrollTrigger: { trigger: img.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } }));
    G.fromTo('.him-img img', { scale: 1.12 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: '#him', start: 'top bottom', end: 'center center', scrub: true } });
  }
}

/* ---------- contact page ---------- */
function initContact() {
  const wa = `https://wa.me/${SHOP.phone}?text=${encodeURIComponent('Hello Aarani Boutique, I would like to book a trial.')}`;
  const ic = { call: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1"/>', wa: '<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7Z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2Z"/>', mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="1.5"/><path d="m4 6.5 8 6 8-6"/>', pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/>', time: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>' };
  const cardH = (k, t, v, href) => `<a class="ctc" ${href ? `href="${href}"${href.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}` : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ic[k]}</svg><span><small>${t}</small><b>${esc(v)}</b></span></a>`;
  $('#ctCards').innerHTML = cardH('call', 'Call', SHOP.phoneShow, `tel:+${SHOP.phone}`) + cardH('wa', 'WhatsApp', 'Chat with a stylist', wa) + cardH('mail', 'Email', SHOP.email || '', `mailto:${SHOP.email || ''}`)
    + cardH('time', 'Open', SHOP.hours, '') + cardH('pin', 'Fitting suite', SHOP.address, `https://maps.google.com/?q=${encodeURIComponent(SHOP.address)}`);
  $('#ctMap').dataset.src = `https://maps.google.com/maps?q=${encodeURIComponent(SHOP.address)}&z=15&output=embed`;
  new IntersectionObserver(([en], o) => { if (en.isIntersecting) { $('#ctMap').src = $('#ctMap').dataset.src; o.disconnect(); } }).observe($('#ctMap'));
  $('#ctForm').addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target, m = $('#ctMsg'), phone = f.phone.value.replace(/[^\d+]/g, '');
    if (f.name.value.trim().length < 2) { m.className = 'st-msg err'; m.textContent = 'Please add your name.'; f.name.focus(); return; }
    if (phone.replace(/\D/g, '').length < 10) { m.className = 'st-msg err'; m.textContent = 'Please add a 10-digit phone number.'; f.phone.focus(); return; }
    m.className = 'st-msg'; m.textContent = 'Sending…';
    try { await rest('fitting_requests', { name: f.name.value.trim(), phone, event_date: f.date.value || null, preference: `${f.topic.value}${f.msg.value.trim() ? ' · ' + f.msg.value.trim().slice(0, 500) : ''}`, items: [] }); m.textContent = 'Thank you. We will call or WhatsApp you within one working day.'; f.reset(); }
    catch (x) { m.className = 'st-msg err'; m.innerHTML = `Could not send right now. <a class="link" href="${wa}" target="_blank" rel="noopener">Message us on WhatsApp</a>`; }
  });
}

/* ---------- product cards ---------- */
const stockNote = p => p.stock == null ? '' : p.stock <= 0 ? 'Sold out' : p.stock <= 2 ? `Only ${p.stock} left` : '';
function card(p) {
  const st = stockNote(p), tag = st ? '' : p.tags.includes('new') ? 'New' : p.tags.includes('bestseller') ? 'Bestseller' : '';
  const sib = siblings(p).slice(0, 5);
  return `<article class="card rv" data-id="${p.id}">
    <div class="ph" data-qv="${p.id}" role="button" tabindex="0" aria-label="Quick view ${esc(p.name)}"><img src="${IMG(p.img)}" alt="${esc(p.name)}" loading="lazy"${p.photo ? ' class="photo"' : ''}>${tag ? `<span class="tag">${tag}</span>` : ''}${st ? `<span class="tag ${p.stock ? 'low' : 'out'}">${st}</span>` : ''}
      <div class="hov"><div class="sz">${sizesFor(p).map(s => `<span>${s}</span>`).join('')}</div><button data-qv="${p.id}">${ICON.eye}Quick view</button><button class="dark" data-add="${p.id}">${ICON.bag}Add to bag</button></div></div>
    <button class="icon-btn wish" data-wish="${p.id}" aria-pressed="${wish.includes(p.id)}" aria-label="Save ${esc(p.name)}">${ICON.heart}</button>
    <div class="meta">${p.weave ? `<p class="wv">${esc(p.weave)} weave</p>` : ''}<h3><a href="#p-${p.id}" data-pid="${p.id}">${esc(p.name)}</a></h3><div class="pr">${inr(p.rent)} <small>rent · 3 days</small><small>· Buy ${inr(p.buy)}</small></div>
      <div class="sws">${sib.map(x => `<button class="dot" style="background:${x.hex}" data-swap="${x.id}" aria-label="Show in ${esc(x.colour)}" aria-pressed="${x.id === p.id}"></button>`).join('')}</div>
      ${canTry(p) ? `<button class="try" data-try="${p.id}">${ICON.spark}Try this outfit</button>` : ''}</div></article>`;
}
document.addEventListener('click', e => {
  const sw = e.target.closest('[data-swap]'); if (sw) { const c = sw.closest('.card'), n = byId(sw.dataset.swap); c.outerHTML = card(n).replace('class="card rv"', 'class="card rv in"'); return; }
  const w = e.target.closest('[data-wish]'); if (w) { e.preventDefault(); e.stopPropagation(); toggleWish(w.dataset.wish); return; }
  const a = e.target.closest('[data-add]:not(.retry)'); if (a && a.closest('.card')) { e.stopPropagation(); const p = byId(a.dataset.add); addToBag(p, 'rent', 'M', a.closest('.card').querySelector('.ph')); return; }
  const t = e.target.closest('[data-try]'); if (t) { tryInStudio(t.dataset.try); return; }
  const qvb = e.target.closest('[data-qv]'); if (qvb) { openQV(qvb.dataset.qv); return; }
  const pl = e.target.closest('a[data-pid]'); if (pl && !pl.closest('#suggest')) { e.preventDefault(); openQV(pl.dataset.pid); }
});
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.ph[data-qv]')) { e.preventDefault(); openQV(e.target.dataset.qv); } });
function toggleWish(id) {
  wish = wish.includes(id) ? wish.filter(x => x !== id) : [id, ...wish]; save('aarani-wish', wish); badge();
  $$(`[data-wish="${id}"]`).forEach(b => b.setAttribute('aria-pressed', wish.includes(id)));
  if (S.qv === id) $('#qvWish').setAttribute('aria-pressed', wish.includes(id));
  toast(wish.includes(id) ? 'Saved to your wishlist' : 'Removed from your wishlist');
}
/* ---------- quick view / product detail ---------- */
const VIEWS = [['50% 20%', 1], ['50% 12%', 1.7], ['50% 78%', 1.7]];
function openQV(id, push = true) {
  const p = byId(id); if (!p) return; S.qv = id;
  if (push && location.hash !== '#p-' + id) { S.lastHash = location.hash; history.pushState(null, '', '#p-' + id); lastShown = location.hash; }
  $('#qvType').textContent = p.weave ? `${p.weave} saree, ${C[p.col].short.toLowerCase()} collection` : `${T[p.type].one}, ${C[p.col] ? C[p.col].short.toLowerCase() : ''} collection`;
  $('#qvName').textContent = p.name; $('#qvFab').textContent = p.fabric;
  $('#qvRent').textContent = inr(p.rent); $('#qvBuy').textContent = inr(p.buy); $('#qvCol').textContent = p.colour;
  const img = $('#qvImg'); img.src = IMG(p.img); img.alt = p.name; setQVView(0);
  $('#qvTry').hidden = !canTry(p);
  $('#qvStock').textContent = p.stock == null ? '' : p.stock <= 0 ? 'Sold out for now. Ask us on WhatsApp for the next free date.' : p.stock <= 3 ? `Only ${p.stock} left in the studio` : 'In stock, ready for a fitting';
  $('#qvStock').className = 'qv-stock' + (p.stock != null && p.stock <= 3 ? ' low' : '');
  $('#qvCredit').innerHTML = p.credit ? `Photo by <a href="${esc(p.credit.url)}" target="_blank" rel="noopener">${esc(p.credit.who)}</a> on Unsplash` : '';
  $('#qvThumbs').innerHTML = VIEWS.map((v, i) => `<button aria-pressed="${i === 0}" data-view="${i}" aria-label="${['Full look', 'Detail: neckline and drape', 'Detail: hem and border'][i]}"><img src="${IMG(p.img)}" alt="" style="object-position:${v[0]};transform:scale(${v[1]})"></button>`).join('')
    + looks.filter(l => l.pid === id).slice(0, 2).map(l => `<button aria-pressed="false" data-look-url="${l.url}" aria-label="Your AI look"><img src="${l.url}" alt=""></button>`).join('');
  $('#qvSw').innerHTML = siblings(p).map(x => `<button class="dot" style="background:${x.hex};width:28px;height:28px" data-qvsw="${x.id}" aria-pressed="${x.id === id}" aria-label="${esc(x.colour)}"></button>`).join('');
  S.qvSize[id] = S.qvSize[id] || 'M';
  $('#qvSz').innerHTML = sizesFor(p).map(s => `<button data-s="${s}" aria-pressed="${s === S.qvSize[id]}">${s}</button>`).join('');
  $('#qvWish').setAttribute('aria-pressed', wish.includes(id)); qvMode(S.qvMode);
  const qv = $('#qv'); if (qv.hidden) { qv.hidden = false; requestAnimationFrame(() => qv.classList.add('on')); document.body.style.overflow = 'hidden'; setTimeout(() => $('#qv .qv-x').focus(), 50); }
}
function setQVView(i, url) { const m = $('.qv-main'), img = $('#qvImg'); m.classList.remove('z'); if (url) { img.src = url; img.style.cssText = ''; } else { if (!img.src.includes(byId(S.qv)?.img)) img.src = IMG(byId(S.qv).img); img.style.objectPosition = VIEWS[i][0]; img.style.transform = `scale(${VIEWS[i][1]})`; } }
function qvMode(m) { S.qvMode = m; const p = byId(S.qv); $$('.price-sw button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); const out = p.stock != null && p.stock <= 0; $('#qvAdd').disabled = out; $('#qvAdd').textContent = out ? 'Sold out' : `${m === 'rent' ? 'Rent' : 'Buy'} for ${inr(m === 'rent' ? p.rent : p.buy)} · Add to bag`; $('#qvWa').href = `https://wa.me/${SHOP.phone}?text=${encodeURIComponent(`Hello ${SHOP.name}, is "${p.name}" available in size ${S.qvSize[p.id] || 'M'}? I'd like to ${m} it.`)}`; }
function closeQV(push = true) {
  const qv = $('#qv'); if (qv.hidden) return; qv.classList.remove('on'); S.qv = null; document.body.style.overflow = '';
  setTimeout(() => { if (!qv.classList.contains('on')) qv.hidden = true; }, 350);
  if (push && location.hash.startsWith('#p-')) { history.pushState(null, '', S.lastHash || location.pathname); lastShown = location.hash; }
}
$('#qvThumbs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $$('#qvThumbs button').forEach(x => x.setAttribute('aria-pressed', x === b)); b.dataset.lookUrl ? setQVView(0, b.dataset.lookUrl) : setQVView(+b.dataset.view); });
$('.qv-main').addEventListener('click', e => { const m = e.currentTarget, r = m.getBoundingClientRect(); $('#qvImg').style.transformOrigin = `${(e.clientX - r.left) / r.width * 100}% ${(e.clientY - r.top) / r.height * 100}%`; m.classList.toggle('z'); });
$('#qvSw').addEventListener('click', e => { const b = e.target.closest('[data-qvsw]'); if (b) openQV(b.dataset.qvsw, false); });
$('#qvSz').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; S.qvSize[S.qv] = b.dataset.s; $$('#qvSz button').forEach(x => x.setAttribute('aria-pressed', x === b)); qvMode(S.qvMode); });
$$('.price-sw button').forEach(b => b.addEventListener('click', () => qvMode(b.dataset.m)));
$('#qvAdd').addEventListener('click', () => addToBag(byId(S.qv), S.qvMode, S.qvSize[S.qv] || 'M', $('.qv-main')));
$('#qvWish').addEventListener('click', () => toggleWish(S.qv));
$('#qvTry').addEventListener('click', () => tryInStudio(S.qv));
$('#sizeGuide').addEventListener('click', () => { const s = $('#sg'); s.hidden = false; requestAnimationFrame(() => s.classList.add('on')); });
$$('.qv').forEach(m => m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-close]')) { if (m.id === 'qv') closeQV(); else { m.classList.remove('on'); setTimeout(() => m.hidden = true, 300); } } }));


/* ---------- bridal room (curved carousel) ---------- */
const BRIDAL = ['w-lehenga-maroon', 'm-sherwani-ivory', 'w-saree-temple', 'w-lehenga-champagne', 'm-sherwani-emerald', 'w-saree-patola', 'w-lehenga-emerald', 'm-sherwani-champagne', 'w-saree-aubergine', 'w-lehenga-ivory', 'm-sherwani-black', 'w-saree-teal'].map(byId);
let cfI = 0;
function initBridal() {
  $('#cfTrack').innerHTML = BRIDAL.map((p, i) => `<button class="cf-card" data-cf-i="${i}" aria-label="${esc(p.name)}"><img src="${IMG(p.img)}" alt="${esc(p.name)}" loading="lazy" draggable="false">${p.tags.includes('bestseller') ? '<span class="cf-tag">Most booked</span>' : p.tags.includes('new') ? '<span class="cf-tag">New</span>' : ''}</button>`).join('');
  $('#cfTrack').addEventListener('click', e => { const c = e.target.closest('[data-cf-i]'); if (!c) return; const i = +c.dataset.cfI; i === cfI ? openQV(BRIDAL[i].id) : cfGo(i); });
  $$('[data-cf]').forEach(b => b.addEventListener('click', () => cfGo(cfI + +b.dataset.cf)));
  $('#cfInfo').addEventListener('click', e => { const a = e.target.closest('[data-cfa]'); if (!a) return; const p = BRIDAL[cfI]; if (a.dataset.cfa === 'add') addToBag(p, 'rent', 'M', $('.cf-card.c')); if (a.dataset.cfa === 'try') tryInStudio(p.id); });
  let x0 = null; const cf = $('#cf');
  cf.addEventListener('pointerdown', e => x0 = e.clientX); addEventListener('pointerup', e => { if (x0 == null) return; const d = e.clientX - x0; if (Math.abs(d) > 50) cfGo(cfI + (d < 0 ? 1 : -1)); x0 = null; });
  cf.addEventListener('keydown', e => { if (e.key === 'ArrowRight') cfGo(cfI + 1); if (e.key === 'ArrowLeft') cfGo(cfI - 1); });
  cfGo(0);
}
function cfGo(i) {
  const n = BRIDAL.length; cfI = (i + n) % n;
  const wide = innerWidth > 820, step = wide ? 240 : 150;
  $$('.cf-card').forEach((c, k) => {
    let d = k - cfI; if (d > n / 2) d -= n; if (d < -n / 2) d += n; const a = Math.abs(d);
    c.classList.toggle('c', d === 0);
    c.style.transform = `translateX(${d * step - Math.sign(d) * Math.max(0, a - 1) * (step * .28)}px) translateZ(${-a * 160}px) rotateY(${-Math.sign(d) * Math.min(a, 2) * 24}deg)`;
    c.style.opacity = a > 3 ? 0 : 1 - a * .2; c.style.zIndex = 20 - a; c.style.filter = a ? `saturate(${1 - a * .18}) brightness(${1 - a * .1})` : '';
    c.tabIndex = d === 0 ? 0 : -1; c.setAttribute('aria-current', d === 0);
  });
  const p = BRIDAL[cfI];
  $('#cfInfo').innerHTML = `<h3>${esc(p.name)}</h3><p>${esc(p.fabric)}</p><p class="cf-pr"><b>${inr(p.rent)}</b> to rent · ${inr(p.buy)} to own</p><div class="cf-act"><button class="btn-solid" data-cfa="add">Add to bag</button><button class="btn-line" data-cfa="try">Try it on with AI</button><button class="icon-btn wish" data-wish="${p.id}" aria-pressed="${wish.includes(p.id)}" aria-label="Save ${esc(p.name)}">${ICON.heart}</button></div>`;
}
addEventListener('resize', () => { if ($('.cf-card')) cfGo(cfI); });

/* ---------- reels (3D arc): uploaded videos or Instagram links, managed in the admin panel ---------- */
let moI = 1, moPlaying = !reduce;
const igEmbed = u => { const m = String(u || '').match(/instagram\.com\/(?:[\w.]+\/)?(reel|reels|p|tv)\/([\w-]+)/); return m ? `https://www.instagram.com/${m[1] === 'reels' ? 'reel' : m[1]}/${m[2]}/embed` : null; };
function initMotion() {
  const films = (window.REELS || []).filter(r => r.video || igEmbed(r.instagram));
  if (SHOP.instagram) $('#igLink').href = SHOP.instagram;
  if (!films.length) { $('#motion').hidden = true; return; }
  moI = films.length > 2 ? 1 : 0;
  $('#arc').innerHTML = films.map((r, i) => `<figure class="reel${r.video ? '' : ' ig'}" data-mo-i="${i}" ${r.video ? '' : `data-ig="${esc(igEmbed(r.instagram))}"`}>${r.video
      ? `<video src="${esc(clip(r.video, true))}" data-full="${esc(r.video)}" ${r.poster ? `poster="${esc(IMG(r.poster))}"` : ''} muted playsinline loop preload="none"></video>`
      : `${r.poster ? `<img src="${esc(IMG(r.poster))}" alt="" loading="lazy">` : ''}<span class="ig-badge">Instagram reel</span>`}
    <figcaption><b>${esc(r.title)}</b><span>${esc(r.caption || '')}</span></figcaption><button class="reel-play" aria-label="Watch ${esc(r.title)}"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5-11-6.5Z"/></svg></button></figure>`).join('');
  $('#arc').addEventListener('click', e => { const r = e.target.closest('[data-mo-i]'); if (!r) return; const i = +r.dataset.moI; if (i !== moI) return moGo(i); r.dataset.ig ? openFilm(null, r.dataset.ig) : openFilm(clip(r.querySelector('video').dataset.full)); });
  $$('[data-mo]').forEach(b => b.addEventListener('click', () => moGo(moI + +b.dataset.mo)));
  $('#moPlay').addEventListener('click', () => { moPlaying = !moPlaying; moGo(moI); $('#moPlay').innerHTML = moPlaying ? '<svg viewBox="0 0 24 24"><path d="M9 6v12M15 6v12"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5-11-6.5Z"/></svg>'; $('#moPlay').setAttribute('aria-label', moPlaying ? 'Pause films' : 'Play films'); });
  new IntersectionObserver(([en]) => { $$('.reel video').forEach(v => { if (!en.isIntersecting) v.pause(); }); if (en.isIntersecting) moGo(moI); }, { threshold: .25 }).observe($('#motion'));
  moGo(moI);
}
function moGo(i) {
  const n = $$('.reel').length; moI = (i + n) % n;
  $$('.reel').forEach((r, k) => {
    let d = k - moI; if (d > n / 2) d -= n; if (d < -n / 2) d += n;
    r.classList.toggle('c', d === 0);
    r.style.transform = `translateX(${d * 64}%) translateZ(${-Math.abs(d) * 220}px) rotateY(${-d * 32}deg)`; r.style.zIndex = 10 - Math.abs(d);
    const v = r.querySelector('video'); if (!v) return; if (d === 0 && moPlaying) { v.preload = 'auto'; v.play().catch(() => {}); } else v.pause();
  });
}
function openFilm(src, ig) {
  const f = $('#film'), v = $('#filmV'), card = $('.film-card');
  let fr = $('#filmIG'); if (!fr) { fr = document.createElement('iframe'); fr.id = 'filmIG'; fr.title = 'Instagram reel'; fr.allow = 'autoplay; encrypted-media'; card.appendChild(fr); }
  card.classList.toggle('ig', !!ig); fr.hidden = !ig; v.hidden = !!ig;
  if (ig) { fr.src = ig; } else { v.src = src; v.muted = false; }
  f.hidden = false; requestAnimationFrame(() => f.classList.add('on')); if (!ig) v.play().catch(() => {}); document.body.style.overflow = 'hidden';
}
$('#film').addEventListener('click', e => { if (e.target.id === 'film' || e.target.closest('[data-close]')) { const f = $('#film'); $('#filmV').pause(); const fr = $('#filmIG'); if (fr) fr.src = 'about:blank'; f.classList.remove('on'); document.body.style.overflow = ''; setTimeout(() => f.hidden = true, 300); } });

/* ---------- shop ---------- */
const SHOPS = {
  all: { t: 'All pieces', f: () => true, crumb: 'Shop' }, new: { t: 'New Arrivals', f: p => p.tags.includes('new'), crumb: 'Shop' },
  w: { t: "Women's Wear", f: p => p.g === 'w', crumb: 'Women' }, m: { t: "Men's Wear", f: p => p.g === 'm', crumb: 'Men' },
  wedding: { t: 'The Wedding Collection', f: p => p.col === 'wedding', crumb: 'Collections' }, party: { t: 'The Party Collection', f: p => p.col === 'party', crumb: 'Collections' },
  casualcol: { t: 'The Casual Collection', f: p => p.col === 'casual', crumb: 'Collections' }, traditional: { t: 'The Traditional Collection', f: p => p.col === 'traditional', crumb: 'Collections' }
};
Object.entries(T).forEach(([k, v]) => SHOPS[k] = { t: v.label, f: p => p.type === k, crumb: v.g === 'w' ? 'Women' : 'Men', g: v.g });
function renderShop() {
  const sh = SHOPS[S.shop] || SHOPS.all; let list = P.filter(sh.f);
  if (S.query) list = P.filter(p => hay(p).includes(S.query.toLowerCase()));
  const slug = w => w.toLowerCase().replace(/\s+/g, '');
  const weaves = S.shop === 'saree' && !S.query ? [...new Set(list.map(p => p.weave).filter(Boolean))] : [];
  if (S.weave) list = list.filter(p => slug(p.weave || '') === S.weave);
  const so = $('#sort').value; if (so === 'lo') list.sort((a, b) => a.rent - b.rent); if (so === 'hi') list.sort((a, b) => b.rent - a.rent); if (so === 'new') list.sort((a, b) => b.tags.includes('new') - a.tags.includes('new'));
  $('#shopH').textContent = S.query ? `Results for “${S.query}”` : sh.t; $('#shopN').textContent = `${list.length} piece${list.length === 1 ? '' : 's'} to rent or own`;
  $('#crumbs').innerHTML = `<a href="#">Home</a> / ${sh.crumb} / <span>${S.query ? 'Search' : sh.t}</span>`;
  const g = sh.g || (S.shop === 'w' || S.shop === 'm' ? S.shop : null);
  const chips = g ? [[g, 'All'], ...Object.entries(T).filter(([, v]) => v.g === g).map(([k, v]) => [k, v.label])] : [['all', 'All'], ['new', 'New'], ['wedding', 'Wedding'], ['party', 'Party'], ['casualcol', 'Casual'], ['traditional', 'Traditional']];
  $('#shopChips').innerHTML = chips.map(([k, l]) => `<a class="chip" href="#shop-${k}" aria-pressed="${k === S.shop && !S.query && !S.weave}" style="display:inline-flex;align-items:center">${l}</a>`).join('');
  $('#weaveChips').hidden = !weaves.length;
  $('#weaveChips').innerHTML = weaves.length ? `<span>Weave</span>` + [['', 'All weaves'], ...weaves.map(w => [slug(w), w])].map(([k, l]) => `<a class="chip small" href="#shop-saree${k ? '-' + k : ''}" aria-pressed="${k === S.weave}">${l} <small>${k ? P.filter(p => slug(p.weave || '') === k).length : P.filter(p => p.type === 'saree').length}</small></a>`).join('') : '';
  if (S.weave) $('#shopH').textContent = `${weaves.find(w => slug(w) === S.weave) || ''} sarees`;
  $('#shopGrid').innerHTML = list.length ? list.map(card).join('') : '<p class="empty">Nothing here yet. Try another filter.</p>';
  reveal($('#shopGrid'));
  document.title = `${S.query ? 'Search' : sh.t} · Aarani Boutique`;
}
$('#sort').addEventListener('change', renderShop);

/* ---------- bag, checkout and bill ---------- */
let orders = load('aarani-orders', []), account = load('aarani-account', null);
const TAXR = () => ((window.TAX && window.TAX.rate) ?? 5) / 100;
const unit = it => { const p = byId(it.id); return p ? (it.mode === 'buy' ? p.buy : p.rent) : 0; };
function totals() {
  const sub = bag.reduce((n, it) => n + unit(it) * (it.qty || 1), 0);
  const o = S.promo ? (window.OFFERS || []).find(x => x.code && x.code.toUpperCase() === S.promo) : null;
  const disc = o && sub >= o.min_total ? Math.round(sub * o.pct / 100) : 0, tax = Math.round((sub - disc) * TAXR());
  return { sub, disc, tax, total: sub - disc + tax, o };
}
function addToBag(p, mode, size, fromEl) {
  if (!p) return;
  if (p.stock != null && p.stock <= 0) { toast(`${p.name} is sold out right now`); return; }
  const have = bag.filter(x => x.id === p.id).reduce((n, x) => n + (x.qty || 1), 0);
  if (p.stock != null && have >= p.stock) { toast(`Only ${p.stock} of this piece in the studio`); return; }
  const it = bag.find(x => x.id === p.id && x.mode === mode && x.size === size);
  if (it) it.qty = (it.qty || 1) + 1; else bag.push({ id: p.id, mode, size, qty: 1 });
  save('aarani-bag', bag); badge(); toast(`${p.name} is in your bag`);
  dropIntoBag(p, fromEl);
}
/* the garment flies up, drops into a paper shopping bag, and the bag tucks into the nav */
function dropIntoBag(p, fromEl) {
  const pop = () => G && G.fromTo('#bagBtn', { scale: 1.3 }, { scale: 1, duration: .5, ease: 'back.out(3)' });
  if (!G || reduce || !fromEl) { pop(); return; }
  const a = fromEl.getBoundingClientRect(), nb = $('#bagBtn').getBoundingClientRect(), W = 150, H = 172;
  const bx = Math.min(innerWidth - W - 14, Math.max(14, nb.left + nb.width / 2 - W / 2)), by = Math.min(innerHeight - H - 20, nb.bottom + 70);
  const fx = document.createElement('div'); fx.className = 'bagfx'; fx.setAttribute('aria-hidden', 'true');
  fx.style.cssText = `left:${bx}px;top:${by}px;width:${W}px;height:${H}px`;
  fx.innerHTML = `<svg class="bf-back" viewBox="0 0 150 172"><path d="M52 52V38a23 23 0 0 1 46 0v14" fill="none" stroke="#30241F" stroke-width="5" stroke-linecap="round"/><path d="M18 50h114l-4 18H22Z" fill="#4A3A32"/></svg>
    <div class="bf-item"><img src="${IMG(p.img)}" alt=""></div>
    <svg class="bf-front" viewBox="0 0 150 172"><path d="M14 62h122l-8 100a9 9 0 0 1-9 8H31a9 9 0 0 1-9-8Z" fill="#D5BE98"/><path d="M14 62h122" stroke="#B9A27A" stroke-width="3"/><text x="75" y="124" text-anchor="middle" font-family="Cormorant Garamond, serif" font-size="24" fill="#30241F">Aarani</text><text x="75" y="142" text-anchor="middle" font-family="Manrope, sans-serif" font-size="8" letter-spacing="2" fill="#4A3A32">BOUTIQUE</text></svg>`;
  document.body.appendChild(fx);
  const item = fx.querySelector('.bf-item'), w0 = Math.min(130, a.width * .5);
  G.set(item, { left: a.left - bx + a.width * .25, top: a.top - by + a.height * .12, width: w0, height: w0 * 1.35 });
  G.timeline({ onComplete: () => { fx.remove(); pop(); } })
    .fromTo(fx, { opacity: 0, scale: .5, y: 30 }, { opacity: 1, scale: 1, y: 0, duration: .4, ease: 'back.out(1.8)' }, 0)
    .to(item, { left: W / 2 - 34, top: -96, width: 68, height: 92, rotation: -10, duration: .7, ease: 'power2.inOut' }, .05)
    .to(item, { top: 72, rotation: 0, duration: .34, ease: 'power2.in' })
    .to(fx, { scaleY: .9, scaleX: 1.05, duration: .1, transformOrigin: '50% 100%' }, '-=.04')
    .to(fx, { scaleY: 1, scaleX: 1, duration: .45, ease: 'elastic.out(1.2, .45)' })
    .to(fx, { x: nb.left + nb.width / 2 - (bx + W / 2), y: nb.top + nb.height / 2 - (by + H / 2), scale: .14, opacity: 0, duration: .55, ease: 'power3.in' }, '+=.15');
}
function renderBag() {
  const step = S.step || 1, has = bag.length > 0;
  $('#bagH').textContent = step === 2 ? 'Your details' : 'Your bag';
  ['stp1', 'stp2', 'stp3'].forEach((id, i) => $('#' + id).toggleAttribute('aria-current', i + 1 === step));
  $('#bagBody').hidden = step !== 1; $('#checkout').hidden = step !== 2;
  $('#promoRow').hidden = step !== 1 || !has; $('#promoMsg').hidden = step !== 1;
  $('#bagBody').innerHTML = has ? bag.map((it, i) => {
    const p = byId(it.id); if (!p) return ''; const q = it.qty || 1;
    return `<div class="line-i"><img src="${IMG(p.img)}" alt=""><div><h4>${esc(p.name)}</h4><small>${it.mode === 'rent' ? 'Rent for 3 days' : 'Buy to keep'} · Size ${esc(it.size)}</small>
      <div class="qty" role="group" aria-label="Quantity"><button data-q="-1" data-i="${i}" aria-label="One fewer" ${q <= 1 ? 'disabled' : ''}>−</button><output>${q}</output><button data-q="1" data-i="${i}" aria-label="One more" ${p.stock != null && q >= p.stock ? 'disabled' : ''}>+</button></div></div>
      <div class="li-r"><b>${inr(unit(it) * q)}</b>${q > 1 ? `<small>${inr(unit(it))} each</small>` : ''}<button class="rm" data-rm="${i}">Remove</button></div></div>`;
  }).join('') : '<p class="dr-empty">Your bag is empty.<br>Find something you love, or try a look with AI first.</p>';
  const t = totals();
  $('#bagSum').innerHTML = has ? `<div><dt>Subtotal</dt><dd>${inr(t.sub)}</dd></div>${t.disc ? `<div class="disc"><dt>Offer ${esc(S.promo)}</dt><dd>−${inr(t.disc)}</dd></div>` : ''}<div><dt>${esc((window.TAX && window.TAX.label) || 'GST')} ${Math.round(TAXR() * 100)}%</dt><dd>${inr(t.tax)}</dd></div><div class="grand"><dt>Total</dt><dd>${inr(t.total)}</dd></div>` : '';
  $('#bagFoot').hidden = !has;
  $('#coBack').hidden = step !== 2;
  $('#coNext').textContent = step === 2 ? `Place order · ${inr(t.total)}` : 'Continue to your details';
  if (S.promo && t.o && t.sub < t.o.min_total) $('#promoMsg').textContent = `${S.promo} needs a bag of ${inr(t.o.min_total)} or more.`;
}
function openBag() { S.step = 1; renderBag(); openDrawer('#bag'); }
$('#bagBody').addEventListener('click', e => {
  const r = e.target.closest('[data-rm]'); if (r) { bag.splice(+r.dataset.rm, 1); }
  const q = e.target.closest('[data-q]'); if (q) { const it = bag[+q.dataset.i]; it.qty = Math.max(1, (it.qty || 1) + +q.dataset.q); }
  if (r || q) { save('aarani-bag', bag); badge(); renderBag(); }
});
function applyPromo(code) {
  code = String(code || '').trim().toUpperCase(); const m = $('#promoMsg');
  if (!code) { S.promo = null; m.textContent = ''; renderBag(); return; }
  const o = (window.OFFERS || []).find(x => x.code && x.code.toUpperCase() === code);
  if (!o) { m.textContent = `${code} is not a current offer code.`; m.className = 'st-msg err'; return; }
  S.promo = code; m.className = 'st-msg'; m.textContent = `${code} applied: ${o.pct}% off${o.min_total ? ` on bags over ${inr(o.min_total)}` : ''}.`; renderBag();
}
$('#promoBtn').addEventListener('click', () => applyPromo($('#promo').value));
$('#promo').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); applyPromo(e.target.value); } });
$$('#checkout .chip-row').forEach(row => row.addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; $$('.chip', row).forEach(x => x.setAttribute('aria-pressed', x === b)); }));
const chipVal = g => $(`#checkout [data-group="${g}"] .chip[aria-pressed="true"]`)?.dataset.v || null;
function fillAccount() {
  const f = $('#checkout'); if (!account) return;
  f.name.value = account.name || ''; f.phone.value = account.phone || ''; f.email.value = account.email || '';
  [['gender', account.gender], ['age', account.age_group]].forEach(([g, v]) => $$(`#checkout [data-group="${g}"] .chip`).forEach(x => x.setAttribute('aria-pressed', x.dataset.v === v)));
}
$('#coBack').addEventListener('click', () => { S.step = 1; renderBag(); });
$('#coNext').addEventListener('click', async () => {
  if ((S.step || 1) === 1) { S.step = 2; fillAccount(); renderBag(); setTimeout(() => $('#checkout').name.focus(), 50); return; }
  const f = $('#checkout'), m = $('#coMsg'), btn = $('#coNext');
  const c = { name: f.name.value.trim(), phone: f.phone.value.replace(/[^\d]/g, ''), email: f.email.value.trim(), gender: chipVal('gender'), age_group: chipVal('age') };
  const bad = c.name.length < 2 ? ['name', 'Enter your full name.'] : (c.phone.length < 10 || c.phone.length > 13) ? ['phone', 'Enter a 10-digit mobile number.']
    : c.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email) ? ['email', 'Check the email address, or leave it empty.'] : !c.gender ? [null, 'Choose a gender option.'] : !c.age_group ? [null, 'Choose your age group.'] : !f.date.value ? ['date', 'Pick a fitting date.'] : null;
  if (bad) { m.className = 'st-msg err'; m.textContent = bad[1]; if (bad[0]) f[bad[0]].focus(); return; }
  m.className = 'st-msg'; m.textContent = 'Placing your order…'; btn.disabled = true;
  try {
    const r = await fetch(`${B.url}/rest/v1/rpc/place_order`, { method: 'POST', headers: { apikey: B.key, Authorization: `Bearer ${B.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p: { customer: c, items: bag.map(({ id, mode, size, qty }) => ({ id, mode, size, qty: qty || 1 })), offer_code: S.promo || null } }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.message || 'We could not place the order.'), { soft: true });
    const o = { ...j, fitting: f.date.value };
    account = { ...c }; save('aarani-account', account); accLabel();
    orders = [o, ...orders].slice(0, 20); save('aarani-orders', orders);
    bag.forEach(it => { const p = byId(it.id); if (p && p.stock != null) p.stock = Math.max(0, p.stock - (it.qty || 1)); });
    bag = []; S.promo = null; save('aarani-bag', bag); badge(); m.textContent = '';
    S.step = 1; closeDrawers(); renderBag(); showBill(o);
  } catch (x) {
    m.className = 'st-msg err';
    m.innerHTML = x.soft ? esc(x.message) : `We could not reach the boutique. <a class="link" target="_blank" rel="noopener" href="https://wa.me/${SHOP.phone}?text=${encodeURIComponent(`Hello ${SHOP.name}, I'd like to order:\n` + bag.map(i => `• ${byId(i.id)?.name} ×${i.qty || 1} (${i.mode}, ${i.size})`).join('\n'))}">Send the order on WhatsApp</a>`;
  } finally { btn.disabled = false; }
});
$('#checkout').addEventListener('submit', e => { e.preventDefault(); $('#coNext').click(); });
function showBill(o) {
  const d = new Date(o.created_at || Date.now()), dt = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const c = o.customer || {}, tx = window.TAX || { rate: 5, label: 'GST' };
  $('#invCard').innerHTML = `<div class="inv-paper" id="invPaper">
    <header class="inv-h"><div><p class="inv-logo">Aarani</p><small>Boutique · ${esc(SHOP.address)}</small><small>${esc(SHOP.phoneShow)}${tx.gstin ? ` · GSTIN ${esc(tx.gstin)}` : ''}</small></div>
      <div class="inv-meta"><h2>Tax invoice</h2><dl><div><dt>Bill no.</dt><dd>${esc(o.number)}</dd></div><div><dt>Date</dt><dd>${dt}</dd></div>${o.fitting ? `<div><dt>Fitting</dt><dd>${new Date(o.fitting).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</dd></div>` : ''}</dl></div></header>
    <div class="inv-to"><small>Billed to</small><b>${esc(c.name || '')}</b><span>${esc(c.phone || '')}${c.email ? ' · ' + esc(c.email) : ''}</span></div>
    <table class="inv-t"><thead><tr><th>Item</th><th>Type</th><th>Size</th><th class="n">Qty</th><th class="n">Rate</th><th class="n">Amount</th></tr></thead>
      <tbody>${(o.items || []).map(l => `<tr><td>${esc(l.name)}</td><td>${l.mode === 'buy' ? 'Purchase' : 'Rental, 3 days'}</td><td>${esc(l.size)}</td><td class="n">${l.qty}</td><td class="n">${inr(l.price)}</td><td class="n">${inr(l.amount)}</td></tr>`).join('')}</tbody></table>
    <dl class="inv-sum"><div><dt>Subtotal</dt><dd>${inr(o.subtotal)}</dd></div>${o.discount ? `<div><dt>Offer ${esc(o.offer_code || '')}</dt><dd>−${inr(o.discount)}</dd></div>` : ''}<div><dt>${esc(tx.label || 'GST')} ${tx.rate ?? 5}%</dt><dd>${inr(o.tax)}</dd></div><div class="grand"><dt>Total due</dt><dd>${inr(o.total)}</dd></div></dl>
    <p class="inv-note">Demo bill for presentation only. No payment has been taken. Rentals carry a refundable 30% deposit, collected at the fitting.</p></div>
    <div class="inv-actions"><button class="btn-solid" data-print>Print or save as PDF</button><a class="btn-line" target="_blank" rel="noopener" href="https://wa.me/${SHOP.phone}?text=${encodeURIComponent(`Hello ${SHOP.name}, my order ${o.number} for ${inr(o.total)} is placed. Fitting on ${o.fitting || 'a date to confirm'}.`)}">Confirm on WhatsApp</a><button class="btn-line" data-close>Done</button></div>`;
  const v = $('#inv'); v.hidden = false; requestAnimationFrame(() => v.classList.add('on')); document.body.style.overflow = 'hidden';
  setTimeout(() => $('#inv [data-print]').focus(), 60);
}
$('#inv').addEventListener('click', e => {
  if (e.target.closest('[data-print]')) { window.print(); return; }
  if (e.target.id === 'inv' || e.target.closest('[data-close]')) { const v = $('#inv'); v.classList.remove('on'); document.body.style.overflow = ''; setTimeout(() => v.hidden = true, 300); }
});
function accountHTML() {
  if (!account && !orders.length) return '';
  return `<div class="acc-sec"><h4>Your account</h4>${account ? `<p class="acc-me"><b>${esc(account.name)}</b><span>${esc(account.phone)}${account.email ? ' · ' + esc(account.email) : ''}</span></p>` : ''}
    ${orders.length ? `<ul class="acc-orders">${orders.map(o => `<li><span><b>${esc(o.number)}</b><small>${new Date(o.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · ${(o.items || []).reduce((n, l) => n + l.qty, 0)} item(s)</small></span><span>${inr(o.total)}</span><button class="link" data-bill="${esc(o.number)}">View bill</button></li>`).join('')}</ul>` : ''}</div>`;
}

/* ---------- offers, reviews, FAQs (all edited in the admin panel) ---------- */
function renderOffers() {
  const O = window.OFFERS || []; if (!O.length) return;
  const end = O.map(o => o.ends_at).filter(Boolean).sort()[0];
  $('#offKick').textContent = end ? `Offers until ${new Date(end).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}` : 'Offers this season';
  $('#offList').innerHTML = O.slice(0, 4).map(o => { const dup = o.pct && o.title.includes(o.pct + '%'), main = dup && o.body ? o.body : o.title, sub = dup ? '' : o.body; return `<li><b>${o.pct ? `${o.pct}% off` : esc(o.title)}</b><span>${esc(main)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>${o.code ? `<button class="code" data-code="${esc(o.code)}" aria-label="Use code ${esc(o.code)}">${esc(o.code)}</button>` : ''}</li>`; }).join('');
}
$('#offList').addEventListener('click', e => {
  const b = e.target.closest('[data-code]'); if (!b) return; const code = b.dataset.code;
  try { navigator.clipboard.writeText(code); } catch (x) {}
  $('#promo').value = code; applyPromo(code); toast(`Code ${code} saved. It applies at checkout.`);
});
const starRow = n => `<span class="stars" role="img" aria-label="${n} out of 5">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= Math.round(n) ? 'on' : ''}">★</i>`).join('')}</span>`;
function renderReviews() {
  const R = window.REVIEWS || []; if (!R.length) return; $('#reviews').hidden = false;
  const g = window.GOOGLE;
  if (g && g.rating) $('#revSum').innerHTML = `${starRow(g.rating)} <b>${Number(g.rating).toFixed(1)}</b> from ${g.count} Google reviews${g.url ? ` · <a class="link" href="${esc(g.url)}" target="_blank" rel="noopener">Read them on Google</a>` : ''}`;
  const ago = t => { const d = Math.round((Date.now() - new Date(t)) / 864e5); return d < 1 ? 'today' : d < 30 ? `${d} days ago` : d < 60 ? 'a month ago' : `${Math.round(d / 30)} months ago`; };
  $('#revTrack').innerHTML = R.map(r => { const p = r.product_id && byId(r.product_id);
    return `<article class="rev" role="listitem">${starRow(r.rating)}<p>${esc(r.body)}</p>${p ? `<a class="rev-p" href="#p-${p.id}" data-pid="${p.id}"><img src="${IMG(p.img)}" alt="" loading="lazy">${esc(p.name)}</a>` : ''}
      <footer>${r.avatar ? `<img class="av" src="${esc(r.avatar)}" alt="" loading="lazy">` : `<span class="av">${esc(r.author.trim()[0] || '?')}</span>`}<span><b>${esc(r.author)}</b><small>${r.source === 'google' ? 'Google review' : 'Aarani customer'} · ${ago(r.created_at)}</small></span></footer></article>`; }).join('');
}
$$('[data-rv-go]').forEach(b => b.addEventListener('click', () => { const t = $('#revTrack'); t.scrollBy({ left: +b.dataset.rvGo * t.clientWidth * .8, behavior: reduce ? 'auto' : 'smooth' }); }));
let revStars = 5;
$('#starsIn').innerHTML = [1, 2, 3, 4, 5].map(i => `<button type="button" data-star="${i}" aria-label="${i} star${i > 1 ? 's' : ''}" aria-pressed="${i <= revStars}">★</button>`).join('');
$('#starsIn').addEventListener('click', e => { const b = e.target.closest('[data-star]'); if (!b) return; revStars = +b.dataset.star; $$('#starsIn button').forEach(x => x.setAttribute('aria-pressed', +x.dataset.star <= revStars)); });
$('#revWrite').addEventListener('click', () => { const d = $('#revDlg'); d.hidden = false; requestAnimationFrame(() => d.classList.add('on')); if (account) $('#revForm').author.value = account.name; setTimeout(() => $('#revForm').author.focus(), 60); });
$('#revDlg').addEventListener('click', e => { if (e.target.id === 'revDlg' || e.target.closest('[data-close]')) { const d = $('#revDlg'); d.classList.remove('on'); setTimeout(() => d.hidden = true, 300); } });
$('#revForm').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, m = $('#revMsg');
  try { await rest('reviews', { author: f.author.value.trim().slice(0, 60), rating: revStars, body: f.body.value.trim().slice(0, 800) }); m.textContent = 'Thank you. Your review will appear once the boutique approves it.'; f.body.value = ''; }
  catch (x) { m.textContent = 'Could not send right now. Please try again.'; }
});
function renderFaqs() {
  const F = window.FAQS || []; if (!F.length) return; $('#faq').hidden = false;
  $('#faqList').innerHTML = F.map((f, i) => `<details class="fq"${i === 0 ? ' open' : ''}><summary>${esc(f.q)}<i aria-hidden="true"></i></summary><p>${esc(f.a)}</p></details>`).join('');
}

/* ---------- drawers & account ---------- */
function openDrawer(sel) { closeDrawers(); $('#toast').classList.remove('on'); const d = $(sel); d.classList.add('on'); d.setAttribute('aria-hidden', 'false'); $('#scrim').classList.add('on'); setTimeout(() => d.querySelector('[data-close]')?.focus(), 60); }
function closeDrawers() { $$('.drawer').forEach(d => { d.classList.remove('on'); d.setAttribute('aria-hidden', 'true'); }); $('#scrim').classList.remove('on'); }
$('#scrim').addEventListener('click', closeDrawers);
$$('.drawer [data-close]').forEach(b => b.addEventListener('click', closeDrawers));
$$('#menu a').forEach(a => a.addEventListener('click', closeDrawers));
$('#bagBtn').addEventListener('click', openBag);
function accLabel() { const l = $('#accLbl'); if (l) l.textContent = account ? account.name.split(' ')[0] : 'Sign in'; $('#accBtn').setAttribute('aria-label', account ? `Your account, ${account.name}` : 'Sign in or create an account'); }
const signInHTML = () => `<div class="acc-sec signin"><h4>Sign in or create an account</h4><p class="st-msg">Use your mobile number. We keep your fittings, bills and wishlist together.</p>
  <form class="form" id="signinForm" novalidate>
    <label>Mobile number<input name="phone" inputmode="tel" autocomplete="tel" placeholder="10-digit mobile" maxlength="15" required></label>
    <label>Full name<input name="name" autocomplete="name" maxlength="60" required></label>
    <label>Email (optional)<input name="email" type="email" autocomplete="email"></label>
    <fieldset class="chips-f"><legend>Gender</legend><div class="chip-row" data-sg="gender">${['Woman', 'Man', 'Other', 'Prefer not to say'].map(v => `<button type="button" class="chip" data-v="${v}">${v}</button>`).join('')}</div></fieldset>
    <fieldset class="chips-f"><legend>Age group</legend><div class="chip-row" data-sg="age">${[['Under 18', 'Under 18'], ['18-24', '18 to 24'], ['25-34', '25 to 34'], ['35-44', '35 to 44'], ['45-54', '45 to 54'], ['55+', '55 and over']].map(([v, l]) => `<button type="button" class="chip" data-v="${v}">${l}</button>`).join('')}</div></fieldset>
    <button class="btn-solid full">Continue</button><p class="st-msg" id="signinMsg" role="status"></p>
  </form></div>`;
function renderAcc(focus) {
  const w = wish.map(byId).filter(Boolean);
  $('#accH').textContent = focus === 'wish' ? 'Your wishlist' : account ? `Hello, ${account.name.split(' ')[0]}` : 'Your Aarani';
  $('#accBody').innerHTML = `${focus === 'wish' ? '' : account ? accountHTML() + '<div class="acc-sec"><button class="link" data-signout>Sign out on this device</button></div>' : signInHTML()}
    <div class="acc-sec"><h4>Wishlist · ${w.length}</h4>${w.length ? `<div class="acc-grid">${w.map(p => `<button data-qv="${p.id}" aria-label="${esc(p.name)}"><img src="${IMG(p.img)}" alt=""></button>`).join('')}</div>` : '<p class="dr-empty">Tap the heart on any piece to save it here.</p>'}</div>
    <div class="acc-sec"><h4>Your AI looks · ${looks.length}</h4>${looks.length ? `<div class="acc-grid">${looks.map(l => `<button data-try="${l.pid}" aria-label="Open in the studio"><img src="${l.url}" alt=""></button>`).join('')}</div>` : '<p class="dr-empty">Looks you create in the AI Try-On Studio appear here.</p>'}</div>
    <div class="acc-sec"><h4>Fittings</h4><p class="st-msg">Reserve from your bag or book a trial room. We confirm every fitting on WhatsApp.</p><button class="btn-line full" data-trial>Book a trial room</button></div>
    <div class="acc-sec admin-in"><p>Run this boutique?</p><a class="btn-line full" href="admin.html">Store admin login</a></div>`;
  openDrawer('#acc');
}
$('#accBody').addEventListener('click', e => { const b = e.target.closest('[data-sg] .chip'); if (b) $$('.chip', b.parentElement).forEach(x => x.setAttribute('aria-pressed', x === b)); if (e.target.closest('[data-signout]')) { account = null; save('aarani-account', null); accLabel(); renderAcc('acc'); toast('Signed out on this device'); } });
$('#accBody').addEventListener('submit', async e => {
  if (e.target.id !== 'signinForm') return; e.preventDefault();
  const f = e.target, m = $('#signinMsg'), pick = g => $(`[data-sg="${g}"] .chip[aria-pressed="true"]`, f)?.dataset.v || null;
  const c = { name: f.name.value.trim(), phone: f.phone.value.replace(/[^\d]/g, ''), email: f.email.value.trim(), gender: pick('gender'), age_group: pick('age') };
  const bad = (c.phone.length < 10 || c.phone.length > 13) ? ['phone', 'Enter a 10-digit mobile number.'] : c.name.length < 2 ? ['name', 'Enter your full name.'] : c.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email) ? ['email', 'Check the email address, or leave it empty.'] : null;
  if (bad) { m.className = 'st-msg err'; m.textContent = bad[1]; f[bad[0]].focus(); return; }
  m.className = 'st-msg'; m.textContent = 'Signing you in…';
  try {
    const r = await fetch(`${B.url}/rest/v1/rpc/register_customer`, { method: 'POST', headers: { apikey: B.key, Authorization: `Bearer ${B.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ p: c }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.message || 'Could not sign in right now.');
    account = c; save('aarani-account', account); accLabel(); renderAcc('acc'); toast(j.created ? `Welcome to Aarani, ${c.name.split(' ')[0]}` : `Welcome back, ${c.name.split(' ')[0]}`);
  } catch (x) { m.className = 'st-msg err'; m.textContent = x.message; }
});
$('#wishBtn').addEventListener('click', () => renderAcc('wish'));
$('#accBtn').addEventListener('click', () => renderAcc('acc'));
$('#menu').addEventListener('click', e => { if (e.target.closest('[data-signin]')) renderAcc('acc'); });
$('#accBody').addEventListener('click', e => { const ob = e.target.closest('[data-bill]'); if (ob) { const o = orders.find(x => x.number === ob.dataset.bill); if (o) showBill(o); return; } if (e.target.closest('[data-qv],[data-try],[data-trial]')) closeDrawers(); });
addEventListener('keydown', e => { if (e.key === 'Escape') { $('#filmV').pause(); document.body.style.overflow = ''; closeDrawers(); closeQV(); $$('.qv:not(#qv)').forEach(m => { m.classList.remove('on'); m.hidden = true; }); } });

/* ---------- static bits ---------- */
$('#footAddr').innerHTML = `${esc(SHOP.address)}<br>${esc(SHOP.hours)}`;
$('#footTel').textContent = SHOP.phoneShow; $('#footTel').href = `tel:+${SHOP.phone}`;
$('#footMail').textContent = SHOP.email || ''; $('#footMail').href = `mailto:${SHOP.email || ''}`;
$('#news').addEventListener('submit', async e => { e.preventDefault(); const m = $('#newsMsg'); try { await rest('subscribers', { email: $('#newsE').value.trim() }); m.textContent = 'Thank you. You are on the list.'; $('#newsE').value = ''; } catch (x) { m.textContent = 'Could not save right now. Please try again.'; } });
const today = new Date().toISOString().slice(0, 10); $$('input[type="date"]').forEach(i => i.min = today);

/* reveal on scroll */
const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' }) : null;
function reveal(scope) { $$('.rv:not(.in)', scope).forEach((el, i) => { el.style.transitionDelay = (i % 4) * 70 + 'ms'; io ? io.observe(el) : el.classList.add('in'); }); }

/* ---------- boot ---------- */
buildRunway(); initStudio(); renderHome(); initBridal(); initContact(); initMotion(); renderOffers(); renderReviews(); renderFaqs(); badge(); accLabel(); reveal(document);
lastShown = location.hash; show(parseHash(location.hash)); navState();
/* a deep link to a section: scroll again once images have loaded and the layout is final */
const reScroll = () => { const o = parseHash(location.hash); if (o.scroll) scrollToSection(o.scroll); };
if (document.readyState === 'complete') setTimeout(reScroll, 300); else addEventListener('load', reScroll);
/* highlight the nav link of the section in view */
const spy = $$('[data-spy]');
if ('IntersectionObserver' in window) {
  const spyIO = new IntersectionObserver(es => es.forEach(en => spy.forEach(a => { if (a.dataset.spy === en.target.id) a.classList.toggle('here', en.isIntersecting); })), { rootMargin: '-45% 0px -50% 0px' });
  ['collections'].forEach(id => { const el = $('#' + id); el && spyIO.observe(el); });
}
})();
