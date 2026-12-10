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
let bag = load('aarani-bag', []), wish = load('aarani-wish', []), looks = load('aarani-looks', []);
const S = { view: 'home', shop: 'all', sort: 'feat', qv: null, qvMode: 'rent', qvSize: {}, col: 'wedding', type: 'all', gid: null, person: null, file: null, fileURL: null, busy: false, lastHash: '' };
function badge() { const b = $('#bagN'), w = $('#wishN'); b.textContent = bag.length; b.hidden = !bag.length; w.textContent = wish.length; w.hidden = !wish.length; }

/* ---------- backend: AI try-on (provider-agnostic; the Supabase function picks Modal FASHN, fal or the free model) ---------- */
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
  if (['studio', 'collections', 'rail', 'bridal', 'motion', 'offers', 'visit'].includes(h)) return { view: 'home', scroll: h };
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
  if (sc) { e.preventDefault(); go(sc.dataset.scroll); if (sc.dataset.scroll === 'studio' && e.target.closest('[data-trial]')) setMode('trial'); return; }
  const tr = e.target.closest('[data-trial]'); if (tr) { e.preventDefault(); go('studio'); setMode('trial'); return; }
  if (a && !a.hasAttribute('data-pid') && !a.closest('#suggest')) { const h = a.getAttribute('href').slice(1); if (h === '' || h.startsWith('shop-') || h.startsWith('p-') || h === 'studio') { e.preventDefault(); go(h); } }
  const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); go(g.dataset.go === 'home' ? '' : g.dataset.go); }
});

/* ---------- runway ---------- */
const RW = window.RUNWAY; let rwI = 0, rwT0 = 0, rwPaused = false, rwVisible = true, rwRaf;
const RW_MS = 9000;
const small = () => innerWidth < 900 || (navigator.connection && navigator.connection.saveData);
const clip = (v, light) => light || small() ? v.replace(/\.mp4$/, '-m.mp4') : v;
function buildRunway() {
  $('#stage').innerHTML = RW.map((s, i) => `<div class="scene" data-i="${i}"><div class="walk">${s.video ? `<video src="${clip(s.video)}" poster="${IMG(s.img)}" muted playsinline preload="${i ? 'metadata' : 'auto'}" aria-label="${s.name} collection: models walking the runway"></video>` : `<img src="${IMG(s.img)}" alt="${s.name} collection: models on the runway" ${i ? 'loading="lazy"' : 'fetchpriority="high"'}>`}</div></div>`).join('');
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
const colPool = () => P.filter(STUDIO_COLS.find(c => c.k === S.col).f);
function renderStudioCols() {
  $('#stCols').innerHTML = STUDIO_COLS.map(c => { const p = P.find(c.f); return `<button class="col-btn" role="option" aria-selected="${c.k === S.col}" data-col="${c.k}"><img src="${IMG(p.img)}" alt="" loading="lazy"><span>${c.label}<small>${c.sub}</small></span></button>`; }).join('');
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
  resetUpload(); $('#modelList').hidden = true; b.setAttribute('aria-expanded', 'false');
  if (!S.busy) showMirror(IMG(id), `${m.label}, ready for a fitting`, 'Your model'); renderModels(); readyCheck(); warmAI();
}
function resetUpload() { $('#drop').classList.remove('has'); $('#upT').textContent = 'Upload Your Photo'; $('#upS').textContent = 'Full length · JPG, PNG or WebP up to 10 MB'; $('#drop .thumb')?.remove(); }
function setFile(f) {
  if (!f) return;
  if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { toast('Please choose a JPG, PNG or WebP photo'); return; }
  if (f.size > 10 * 1024 * 1024) { toast('Please use a photo under 10 MB'); return; }
  S.file = f; S.person = null; S.fileURL && URL.revokeObjectURL(S.fileURL); S.fileURL = URL.createObjectURL(f);
  const d = $('#drop'); d.classList.add('has'); $('#upT').textContent = 'Your photo is ready'; $('#upS').textContent = f.name.length > 26 ? f.name.slice(0, 24) + '…' : f.name;
  d.querySelector('.thumb')?.remove(); d.querySelector('svg').insertAdjacentHTML('afterend', `<img class="thumb" src="${S.fileURL}" alt="">`);
  const mb = $('#modelBtn'); mb.classList.remove('has'); mb.querySelector('.av')?.remove(); if (!mb.querySelector('svg')) mb.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.6"/><path d="M5 20c1.2-3.4 3.9-5 7-5s5.8 1.6 7 5"/></svg>'); $('#modelT').textContent = 'Or Choose a Model';
  if (!S.busy) showMirror(S.fileURL, 'Your photo', 'Your photo'); renderModels(); readyCheck(); warmAI();
}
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
    await new Promise(r => { const i = new Image(); i.onload = i.onerror = r; i.src = url; });
    $('#mLoad').hidden = true; showResult(before, url, `${p.name} · drag to compare`);
    looks = [{ pid: p.id, url, before: S.person ? IMG(S.person) : null, t: Date.now() }, ...looks].slice(0, 12); save('aarani-looks', looks); renderLooks(0);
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
  new IntersectionObserver(([en]) => { if (en.isIntersecting) warmAI(); }, { threshold: .25 }).observe($('#studio'));
}
function tryInStudio(id) {
  const p = byId(id); closeQV(); closeDrawers();
  S.col = p.col === 'traditional' ? (p.g === 'w' ? 'women' : 'men') : p.col; S.type = p.type;
  renderStudioCols(); renderTypes(); selectGarment(id); setMode('ai');
  go('studio'); toast(`${p.name} is in the dressing room`);
}

/* ---------- editorial ---------- */
const EDITS = [
  { img: 'edit-wedding', n: '01', t: 'The Wedding Edit', d: 'Zardozi lehengas, Kanjivaram silks and ivory sherwanis for the muhurtham.', go: 'shop-wedding' },
  { img: 'edit-everyday', n: '02', t: 'Everyday Elegance', d: 'Linen, chikankari and block prints that keep their shape all day.', go: 'shop-casualcol' },
  { img: 'edit-party', n: '03', t: 'Party Wear', d: 'Sequin gowns and velvet tuxedos for nights that run late.', go: 'shop-party' },
  { img: 'edit-traditional', n: '04', t: 'Traditional Collection', d: 'Temple borders and kasavu, woven the old way.', go: 'shop-traditional' },
  { img: 'edit-men', n: '05', t: "Men's Collection", d: 'Bandhgalas, sherwanis and sharp suiting.', go: 'shop-m' },
  { img: 'edit-new', n: '06', t: 'New Arrivals', d: 'Fresh from the atelier this month.', go: 'shop-new' }
];
function renderEdit() {
  $('#editGrid').innerHTML = EDITS.map(e => `<a class="ed rv" href="#${e.go}"><img src="${IMG(e.img)}" alt="" loading="lazy"><div class="ed-c"><h3>${e.t}</h3><p>${e.d}</p></div></a>`).join('');
  if (G && ST && !reduce) $$('.ed img').forEach(img => G.fromTo(img, { yPercent: -4 }, { yPercent: 4, ease: 'none', scrollTrigger: { trigger: img.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } }));
  $('#ticker').innerHTML = Array(2).fill(['Wedding Edit', 'AI Try-On Studio', 'Kanjivaram Silks', 'Bridal Lehengas', 'Sherwanis & Bandhgalas', 'Party Gowns', 'Rent or Own', 'Free Alterations']).flat().map(t => `<span>${t}</span>`).join('');
}

/* ---------- product cards ---------- */
function card(p) {
  const tag = p.tags.includes('new') ? 'New' : p.tags.includes('bestseller') ? 'Bestseller' : '';
  const sib = siblings(p).slice(0, 5);
  return `<article class="card rv" data-id="${p.id}">
    <div class="ph" data-qv="${p.id}" role="button" tabindex="0" aria-label="Quick view ${esc(p.name)}"><img src="${IMG(p.img)}" alt="${esc(p.name)}" loading="lazy">${tag ? `<span class="tag">${tag}</span>` : ''}
      <div class="hov"><div class="sz">${sizesFor(p).map(s => `<span>${s}</span>`).join('')}</div><button data-qv="${p.id}">${ICON.eye}Quick view</button><button class="dark" data-add="${p.id}">${ICON.bag}Add to bag</button></div></div>
    <button class="icon-btn wish" data-wish="${p.id}" aria-pressed="${wish.includes(p.id)}" aria-label="Save ${esc(p.name)}">${ICON.heart}</button>
    <div class="meta">${p.weave ? `<p class="wv">${esc(p.weave)} weave</p>` : ''}<h3><a href="#p-${p.id}" data-pid="${p.id}">${esc(p.name)}</a></h3><div class="pr">${inr(p.rent)} <small>rent · 3 days</small><small>· Buy ${inr(p.buy)}</small></div>
      <div class="sws">${sib.map(x => `<button class="dot" style="background:${x.hex}" data-swap="${x.id}" aria-label="Show in ${esc(x.colour)}" aria-pressed="${x.id === p.id}"></button>`).join('')}</div>
      <button class="try" data-try="${p.id}">${ICON.spark}Try this outfit</button></div></article>`;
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
  $('#qvThumbs').innerHTML = VIEWS.map((v, i) => `<button aria-pressed="${i === 0}" data-view="${i}" aria-label="${['Full look', 'Detail: neckline and drape', 'Detail: hem and border'][i]}"><img src="${IMG(p.img)}" alt="" style="object-position:${v[0]};transform:scale(${v[1]})"></button>`).join('')
    + looks.filter(l => l.pid === id).slice(0, 2).map(l => `<button aria-pressed="false" data-look-url="${l.url}" aria-label="Your AI look"><img src="${l.url}" alt=""></button>`).join('');
  $('#qvSw').innerHTML = siblings(p).map(x => `<button class="dot" style="background:${x.hex};width:28px;height:28px" data-qvsw="${x.id}" aria-pressed="${x.id === id}" aria-label="${esc(x.colour)}"></button>`).join('');
  S.qvSize[id] = S.qvSize[id] || 'M';
  $('#qvSz').innerHTML = sizesFor(p).map(s => `<button data-s="${s}" aria-pressed="${s === S.qvSize[id]}">${s}</button>`).join('');
  $('#qvWish').setAttribute('aria-pressed', wish.includes(id)); qvMode(S.qvMode);
  const qv = $('#qv'); if (qv.hidden) { qv.hidden = false; requestAnimationFrame(() => qv.classList.add('on')); document.body.style.overflow = 'hidden'; setTimeout(() => $('#qv .qv-x').focus(), 50); }
}
function setQVView(i, url) { const m = $('.qv-main'), img = $('#qvImg'); m.classList.remove('z'); if (url) { img.src = url; img.style.cssText = ''; } else { if (!img.src.includes(byId(S.qv)?.img)) img.src = IMG(byId(S.qv).img); img.style.objectPosition = VIEWS[i][0]; img.style.transform = `scale(${VIEWS[i][1]})`; } }
function qvMode(m) { S.qvMode = m; const p = byId(S.qv); $$('.price-sw button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); $('#qvAdd').textContent = `${m === 'rent' ? 'Rent' : 'Buy'} for ${inr(m === 'rent' ? p.rent : p.buy)} · Add to bag`; $('#qvWa').href = `https://wa.me/${SHOP.phone}?text=${encodeURIComponent(`Hello ${SHOP.name}, is "${p.name}" available in size ${S.qvSize[p.id] || 'M'}? I'd like to ${m} it.`)}`; }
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

/* ---------- the rail (3D hangers) ---------- */
const RAIL_F = [['all', 'All pieces', () => true], ...Object.entries(T).map(([k, v]) => [k, v.label, p => p.type === k])];
let railF = 'all', railList = [], rdI = 0, rdView = 'hanger';
const HG = p => p.photo ? IMG(p.img) : IMG('hanger-cut-' + p.id);
function initRail() {
  $('#railChips').innerHTML = RAIL_F.map(([k, l, f]) => `<button class="chip" role="tab" aria-selected="${k === railF}" data-rf="${k}">${l} <small>${P.filter(f).length}</small></button>`).join('');
  $('#railChips').addEventListener('click', e => { const b = e.target.closest('[data-rf]'); if (!b) return; railF = b.dataset.rf; $$('#railChips .chip').forEach(x => x.setAttribute('aria-selected', x === b)); renderRail(true); });
  renderRail(false);
  const tr = $('#railTrack');
  tr.addEventListener('mouseover', e => { const h = e.target.closest('.hg'); if (h) railNow(byId(h.dataset.id)); });
  tr.addEventListener('focusin', e => { const h = e.target.closest('.hg'); if (h) railNow(byId(h.dataset.id)); });
  tr.addEventListener('click', e => { const h = e.target.closest('.hg'); if (h) openRD(railList.findIndex(p => p.id === h.dataset.id)); });
  $$('.rail-arrow').forEach(b => b.addEventListener('click', () => tr.scrollBy({ left: +b.dataset.rail * tr.clientWidth * .7, behavior: 'smooth' })));
  // drag to scroll, and a gentle 3D lean that follows the cursor
  let dx = null, sl = 0, moved = false;
  tr.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return; dx = e.clientX; sl = tr.scrollLeft; moved = false; });
  addEventListener('pointerup', () => { dx = null; setTimeout(() => moved = false, 0); });
  tr.addEventListener('pointermove', e => {
    if (dx != null) { const d = e.clientX - dx; if (Math.abs(d) > 4) moved = true; tr.scrollLeft = sl - d; }
    if (!reduce) { const r = tr.getBoundingClientRect(); tr.style.setProperty('--lean', (((e.clientX - r.left) / r.width) - .5) * 8 + 'deg'); }
  });
  tr.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); } }, true);
  tr.addEventListener('mouseleave', () => tr.style.setProperty('--lean', '0deg'));
  const rd = $('#railDetail');
  rd.addEventListener('click', e => {
    const b = e.target.closest('[data-rd]'); if (b) { b.dataset.rd === 'close' ? closeRD() : openRD(rdI + +b.dataset.rd); return; }
    const v = e.target.closest('[data-rv]'); if (v) { rdView = v.dataset.rv; paintRD(); }
    const z = e.target.closest('[data-s]'); if (z) { S.qvSize[railList[rdI].id] = z.dataset.s; $$('#rdSz button').forEach(x => x.setAttribute('aria-pressed', x === z)); }
    if (e.target === rd) closeRD();
  });
  $('#rdAdd').addEventListener('click', () => { const p = railList[rdI]; addToBag(p, 'rent', S.qvSize[p.id] || 'M', $('.rd-media')); });
  $('#rdWish').addEventListener('click', () => { toggleWish(railList[rdI].id); $('#rdWish').setAttribute('aria-pressed', wish.includes(railList[rdI].id)); });
  $('#rdTry').addEventListener('click', () => { const id = railList[rdI].id; closeRD(); tryInStudio(id); });
  $('#rdMore').addEventListener('click', () => { const id = railList[rdI].id; closeRD(); openQV(id); });
  addEventListener('keydown', e => { if (rd.hidden) return; if (e.key === 'Escape') closeRD(); if (e.key === 'ArrowRight') openRD(rdI + 1); if (e.key === 'ArrowLeft') openRD(rdI - 1); });
}
function renderRail(animate) {
  const f = RAIL_F.find(x => x[0] === railF)[2], tr = $('#railTrack');
  const draw = () => {
    railList = P.filter(f);
    tr.innerHTML = railList.map((p, i) => `<button class="hg${p.photo ? ' framed' : ''}" role="listitem" data-id="${p.id}" style="--i:${i};--sw:${(i % 5 - 2) * .6}deg" aria-label="${esc(p.name)}, rent ${inr(p.rent)}"><span class="hg-in">${p.photo ? '<i class="hook" aria-hidden="true"></i>' : ''}<img src="${HG(p)}" alt="" loading="lazy" draggable="false"></span></button>`).join('');
    tr.scrollLeft = 0; railNow(null);
    if (animate && !reduce) requestAnimationFrame(() => tr.classList.add('enter'));
  };
  if (animate && !reduce) { tr.classList.add('leave'); tr.classList.remove('enter'); setTimeout(() => { tr.classList.remove('leave'); draw(); }, 380); } else draw();
}
function railNow(p) { $('#railNow').innerHTML = p ? `<b>${esc(p.name)}</b> ${T[p.type].one} · rent ${inr(p.rent)} · buy ${inr(p.buy)}` : `${railList.length} pieces on the rail. Hover to read a tag, click to take one down.`; }
function openRD(i) {
  if (!railList.length) return; rdI = (i + railList.length) % railList.length; rdView = 'hanger';
  const rd = $('#railDetail'), first = rd.hidden; rd.hidden = false; $('#railStage').classList.add('blur'); $('#rail').classList.add('open'); paintRD();
  if (first) { requestAnimationFrame(() => rd.classList.add('on')); setTimeout(() => $('.rd-x').focus(), 60); }
}
function paintRD() {
  const p = railList[rdI], img = $('#rdImg');
  if (p.photo) rdView = 'model'; $('.rd-view').hidden = !!p.photo;
  img.classList.remove('drop'); void img.offsetWidth; img.classList.add('drop');
  img.src = rdView === 'hanger' ? HG(p) : IMG(p.img); img.alt = p.name + (rdView === 'hanger' ? ' on the hanger' : ' on the model');
  $('.rd-media').classList.toggle('model', rdView === 'model');
  $$('.rd-view button').forEach(b => b.setAttribute('aria-selected', b.dataset.rv === rdView));
  $('#rdType').textContent = p.weave ? `${p.weave} saree, ${C[p.col].short.toLowerCase()} collection` : `${T[p.type].one}, ${C[p.col] ? C[p.col].short.toLowerCase() : ''} collection`;
  $('#rdName').textContent = p.name; $('#rdFab').textContent = p.fabric;
  $('#rdRent').textContent = inr(p.rent); $('#rdBuy').textContent = `or buy for ${inr(p.buy)}`;
  S.qvSize[p.id] = S.qvSize[p.id] || 'M';
  $('#rdSz').innerHTML = sizesFor(p).map(z => `<button data-s="${z}" aria-pressed="${z === S.qvSize[p.id]}">${z}</button>`).join('');
  $('#rdWish').setAttribute('aria-pressed', wish.includes(p.id));
  railNow(p);
}
function closeRD() { const rd = $('#railDetail'); if (rd.hidden) return; rd.classList.remove('on'); $('#railStage').classList.remove('blur'); $('#rail').classList.remove('open'); setTimeout(() => { if (!rd.classList.contains('on')) rd.hidden = true; }, 350); const h = $(`.hg[data-id="${railList[rdI]?.id}"]`); h && h.focus({ preventScroll: true }); }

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

/* ---------- motion (3D arc of runway films) ---------- */
let moI = 1, moPlaying = !reduce;
function initMotion() {
  const films = [...RW.slice(1), RW[0]].filter(s => s.video), titles = { wedding: 'The wedding runway', casual: 'The daylight runway', party: 'The evening runway' };
  $('#arc').innerHTML = films.map((s, i) => `<figure class="reel" data-mo-i="${i}"><video src="${clip(s.video, true)}" data-full="${s.video}" poster="${IMG(s.img)}" muted playsinline loop preload="none"></video><figcaption><b>${titles[s.id]}</b><span>${s.line}</span></figcaption><button class="reel-play" aria-label="Watch ${titles[s.id]} full screen"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5-11-6.5Z"/></svg></button></figure>`).join('');
  $('#arc').addEventListener('click', e => { const r = e.target.closest('[data-mo-i]'); if (!r) return; const i = +r.dataset.moI; if (i === moI) openFilm(clip(r.querySelector('video').dataset.full)); else moGo(i); });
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
    const v = r.querySelector('video'); if (d === 0 && moPlaying) { v.preload = 'auto'; v.play().catch(() => {}); } else v.pause();
  });
}
function openFilm(src) { const f = $('#film'), v = $('#filmV'); v.src = src; v.muted = false; f.hidden = false; requestAnimationFrame(() => f.classList.add('on')); v.play().catch(() => {}); document.body.style.overflow = 'hidden'; }
$('#film').addEventListener('click', e => { if (e.target.id === 'film' || e.target.closest('[data-close]')) { const f = $('#film'); $('#filmV').pause(); f.classList.remove('on'); document.body.style.overflow = ''; setTimeout(() => f.hidden = true, 300); } });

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

/* ---------- bag ---------- */
function addToBag(p, mode, size, fromEl) {
  bag.push({ id: p.id, mode, size }); save('aarani-bag', bag); badge(); toast(`${p.name} added to your bag`);
  if (G && !reduce && fromEl) {
    const a = fromEl.getBoundingClientRect(), b = $('#bagBtn').getBoundingClientRect(), f = document.createElement('div');
    f.className = 'fly'; f.style.cssText = `left:${a.left + a.width * .3}px;top:${a.top + a.height * .2}px;width:${Math.min(140, a.width * .4)}px;height:${Math.min(190, a.height * .5)}px`;
    f.innerHTML = `<img src="${IMG(p.img)}" alt="">`; document.body.appendChild(f);
    G.to(f, { left: b.left, top: b.top, width: 36, height: 36, borderRadius: 18, duration: .8, ease: 'power3.inOut', onComplete: () => { f.remove(); G.fromTo('#bagBtn', { scale: 1.3 }, { scale: 1, duration: .5, ease: 'back.out(3)' }); } });
  }
}
function renderBag() {
  $('#bagBody').innerHTML = bag.length ? bag.map((it, i) => { const p = byId(it.id); if (!p) return ''; return `<div class="line-i"><img src="${IMG(p.img)}" alt=""><div><h4>${esc(p.name)}</h4><small>${it.mode === 'rent' ? 'Rent · 3 days' : 'Buy'} · Size ${it.size}</small><small>${inr(it.mode === 'rent' ? p.rent : p.buy)}</small></div><button class="rm" data-rm="${i}">Remove</button></div>`; }).join('') : '<p class="dr-empty">Your bag is empty.<br>Find something you love, or try a look with AI first.</p>';
  $('#bagTot').textContent = inr(bag.reduce((s, it) => { const p = byId(it.id); return s + (p ? (it.mode === 'rent' ? p.rent : p.buy) : 0); }, 0));
  $('#checkout').hidden = !bag.length;
}
$('#bagBody').addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (!b) return; bag.splice(+b.dataset.rm, 1); save('aarani-bag', bag); badge(); renderBag(); });
$('#checkout').addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target, m = $('#coMsg'); m.textContent = 'Reserving…';
  const items = bag.map(it => ({ ...it, name: byId(it.id)?.name }));
  let saved = true; try { await rest('fitting_requests', { name: f.name.value.trim(), phone: f.phone.value.trim(), event_date: f.date.value, preference: 'Bag reservation', items }); } catch (x) { saved = false; }
  const text = `Hello ${SHOP.name}, I'd like to reserve a fitting on ${f.date.value}:\n` + items.map(i => `• ${i.name} (${i.mode}, ${i.size})`).join('\n') + `\nName: ${f.name.value}`;
  window.open(`https://wa.me/${SHOP.phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  m.textContent = saved ? 'Reserved. We will confirm on WhatsApp.' : 'Opening WhatsApp to confirm your fitting.';
  bag = []; save('aarani-bag', bag); badge(); setTimeout(renderBag, 1500);
});

/* ---------- drawers & account ---------- */
function openDrawer(sel) { closeDrawers(); const d = $(sel); d.classList.add('on'); d.setAttribute('aria-hidden', 'false'); $('#scrim').classList.add('on'); setTimeout(() => d.querySelector('[data-close]')?.focus(), 60); }
function closeDrawers() { $$('.drawer').forEach(d => { d.classList.remove('on'); d.setAttribute('aria-hidden', 'true'); }); $('#scrim').classList.remove('on'); }
$('#scrim').addEventListener('click', closeDrawers);
$$('.drawer [data-close]').forEach(b => b.addEventListener('click', closeDrawers));
$$('#menu a').forEach(a => a.addEventListener('click', closeDrawers));
$('#bagBtn').addEventListener('click', () => { renderBag(); openDrawer('#bag'); });
function renderAcc(focus) {
  const w = wish.map(byId).filter(Boolean);
  $('#accH').textContent = focus === 'wish' ? 'Your wishlist' : 'Your Aarani';
  $('#accBody').innerHTML = `<div class="acc-sec"><h4>Wishlist · ${w.length}</h4>${w.length ? `<div class="acc-grid">${w.map(p => `<button data-qv="${p.id}" aria-label="${esc(p.name)}"><img src="${IMG(p.img)}" alt=""></button>`).join('')}</div>` : '<p class="dr-empty">Tap the heart on any piece to save it here.</p>'}</div>
    <div class="acc-sec"><h4>Your AI looks · ${looks.length}</h4>${looks.length ? `<div class="acc-grid">${looks.map(l => `<button data-try="${l.pid}" aria-label="Open in the studio"><img src="${l.url}" alt=""></button>`).join('')}</div>` : '<p class="dr-empty">Looks you create in the AI Try-On Studio appear here.</p>'}</div>
    <div class="acc-sec"><h4>Fittings</h4><p class="st-msg">Reserve from your bag or book a trial room. We confirm every fitting on WhatsApp.</p><button class="btn-line full" data-trial>Book a trial room</button></div>`;
  openDrawer('#acc');
}
$('#wishBtn').addEventListener('click', () => renderAcc('wish'));
$('#accBtn').addEventListener('click', () => renderAcc('acc'));
$('#accBody').addEventListener('click', e => { if (e.target.closest('[data-qv],[data-try],[data-trial]')) closeDrawers(); });
addEventListener('keydown', e => { if (e.key === 'Escape') { $('#filmV').pause(); document.body.style.overflow = ''; closeDrawers(); closeQV(); $$('.qv:not(#qv)').forEach(m => { m.classList.remove('on'); m.hidden = true; }); } });

/* ---------- static bits ---------- */
$('#visitAddr').textContent = `${SHOP.address}. Open ${SHOP.hours}.`;
$('#footAddr').innerHTML = `${esc(SHOP.address)}<br>${esc(SHOP.phoneShow)}<br>${esc(SHOP.hours)}`;
$('#visitWa').href = `https://wa.me/${SHOP.phone}?text=${encodeURIComponent('Hello Aarani Boutique, I would like to visit the fitting suite.')}`;
$('#visitCall').href = `tel:+${SHOP.phone}`;
$('#news').addEventListener('submit', async e => { e.preventDefault(); const m = $('#newsMsg'); try { await rest('subscribers', { email: $('#newsE').value.trim() }); m.textContent = 'Thank you. You are on the list.'; $('#newsE').value = ''; } catch (x) { m.textContent = 'Could not save right now. Please try again.'; } });
const today = new Date().toISOString().slice(0, 10); $$('input[type="date"]').forEach(i => i.min = today);

/* reveal on scroll */
const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' }) : null;
function reveal(scope) { $$('.rv:not(.in)', scope).forEach((el, i) => { el.style.transitionDelay = (i % 4) * 70 + 'ms'; io ? io.observe(el) : el.classList.add('in'); }); }

/* ---------- boot ---------- */
buildRunway(); initStudio(); renderEdit(); initRail(); initBridal(); initMotion(); badge(); reveal(document);
lastShown = location.hash; show(parseHash(location.hash)); navState();
/* a deep link to a section: scroll again once images have loaded and the layout is final */
addEventListener('load', () => { const o = parseHash(location.hash); if (o.scroll) scrollToSection(o.scroll); });
/* highlight the nav link of the section in view */
const spy = $$('[data-spy]');
if ('IntersectionObserver' in window) {
  const spyIO = new IntersectionObserver(es => es.forEach(en => spy.forEach(a => { if (a.dataset.spy === en.target.id) a.classList.toggle('here', en.isIntersecting); })), { rootMargin: '-45% 0px -50% 0px' });
  ['studio', 'collections', 'offers'].forEach(id => { const el = $('#' + id); el && spyIO.observe(el); });
}
})();
