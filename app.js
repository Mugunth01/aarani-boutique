(() => {
const P = window.PRODUCTS, C = window.CATS, E = window.EDITORIAL, SHOP = window.SHOP;
const G = window.gsap, ST = window.ScrollTrigger;
if (G && ST) G.registerPlugin(ST);
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const inr = n => '₹' + n.toLocaleString('en-IN');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dep = p => Math.round(p.rent * 1.5 / 100) * 100;
const byId = id => P.find(p => p.id === id);
const gName = g => g === 'w' ? 'Women' : 'Men';
const catName = (g, c) => (C[g].find(x => x[0] === c) || [, ''])[1];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let toastT; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2400); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- photos: Unsplash or the boutique's own ---------- */
const PH = {};
const src = (p, w = 900) => PH[p.id] || window.IMG(p.img, w);
const img = (p, w, alt, cls = '') => `<img src="${src(p, w)}" alt="${esc(alt || p.name)}" loading="lazy" decoding="async" class="${cls}">`;
document.addEventListener('error', e => {
  const t = e.target; if (t.tagName !== 'IMG' || t.dataset.failed) return; t.dataset.failed = 1;
  const d = document.createElement('div'); d.className = 'noimg'; d.textContent = t.alt || 'Photo coming soon'; t.replaceWith(d);
}, true);
let db = null;
function idb() { return new Promise(res => { try { const q = indexedDB.open('aarani-photos', 1); q.onupgradeneeded = () => q.result.createObjectStore('ph'); q.onsuccess = () => { db = q.result; const c = db.transaction('ph').objectStore('ph').openCursor(); c.onsuccess = e => { const r = e.target.result; if (r) { PH[r.key] = URL.createObjectURL(r.value); r.continue(); } else res(); }; c.onerror = () => res(); }; q.onerror = () => res(); } catch (e) { res(); } }); }
function savePh(id, blob) { PH[id] = URL.createObjectURL(blob); try { db && db.transaction('ph', 'readwrite').objectStore('ph').put(blob, id); } catch (e) {} }
function clearPh() { for (const k in PH) delete PH[k]; try { db && db.transaction('ph', 'readwrite').objectStore('ph').clear(); } catch (e) {} }

/* ---------- state ---------- */
const S = { view: 'home', g: 'w', cat: 'traditional', pid: null, mode: 'rent', size: {}, run: null, secF: 'all', lbF: 'all' };
let bag = []; try { bag = JSON.parse(localStorage.getItem('aarani-bag') || '[]').filter(b => byId(b.id)); } catch (e) {}
const saveBag = () => { try { localStorage.setItem('aarani-bag', JSON.stringify(bag)); } catch (e) {} $('#bagN').textContent = bag.length; $('#bagN').hidden = !bag.length; };

/* ---------- header ---------- */
const hdr = $('#hdr');
function hdrState() { const top = scrollY < innerHeight * .8; hdr.classList.toggle('solid', !(S.view === 'home' && top)); hdr.classList.toggle('onimg', S.view === 'home'); }
addEventListener('scroll', hdrState, { passive: true });
$('#menuBtn').addEventListener('click', () => { const on = !$('#sheet').classList.contains('on'); $('#sheet').classList.toggle('on', on); $('#menuBtn').setAttribute('aria-expanded', on); hdr.classList.add('solid'); });

/* ---------- routing ---------- */
const VIEWS = { home: 'v-home', women: 'v-sec', men: 'v-sec', room: 'v-room', tryon: 'v-tryon', lookbook: 'v-look', visit: 'v-visit' };
function hashFor(v) { return v === 'home' ? '' : v === 'room' ? `${S.g === 'w' ? 'women' : 'men'}-${S.cat}` : v; }
function setHash(h) { try { history.replaceState(null, '', h ? '#' + h : location.pathname + location.search); } catch (e) {} }
let busy = false;
async function wipe(fn) {
  if (!G || reduce) { await fn(); return; }
  const bars = $$('#wipe i');
  await G.to(bars, { scaleY: 1, transformOrigin: 'bottom', duration: .45, stagger: .05, ease: 'power3.in' });
  await fn();
  await G.to(bars, { scaleY: 0, transformOrigin: 'top', duration: .5, stagger: .05, ease: 'power3.out' });
}
async function curtain(fn) {
  if (!G || reduce) { await fn(); return; }
  const c = $$('#curtain i');
  await G.to(c, { scaleX: 1, duration: .5, ease: 'power3.inOut' });
  await fn();
  await G.to(c, { scaleX: 0, duration: .6, ease: 'power3.inOut', delay: .05 });
}
function show(v) {
  stopRun();
  $$('.view').forEach(x => x.classList.toggle('on', x.id === VIEWS[v]));
  $$('.nav button').forEach(b => b.classList.toggle('cur', b.dataset.go === v || (v === 'room' && b.dataset.go === (S.g === 'w' ? 'women' : 'men'))));
  S.view = v; scrollTo(0, 0); hdrState(); setHash(hashFor(v));
  if (v === 'women' || v === 'men') { S.g = v[0] === 'w' ? 'w' : 'm'; renderSec(); }
  if (v === 'room') renderRoom();
  if (v === 'tryon') renderTry();
  if (v === 'lookbook') renderLook();
  if (ST) requestAnimationFrame(() => ST.refresh());
}
async function go(v, o = {}) {
  if (busy) return; busy = true; $('#sheet').classList.remove('on');
  try {
    if (o.g) S.g = o.g; if (o.cat) S.cat = o.cat; if (o.pid) S.pid = o.pid;
    if (v === 'room' && !C[S.g].some(c => c[0] === S.cat)) S.cat = 'traditional';
    const fx = o.fx === 'curtain' ? curtain : o.fx === 'none' ? (f => f()) : wipe;
    await fx(async () => show(v));
  } finally { busy = false; }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-go]'); if (!b) return;
  const v = b.dataset.go;
  if (b.hasAttribute('data-panel') && G && !reduce) { expandPanel(b, v); return; }
  go(v);
});
async function expandPanel(panel, v) {
  if (busy) return; busy = true;
  const r = panel.getBoundingClientRect(), im = panel.querySelector('img');
  const cl = document.createElement('div'); cl.className = 'fly'; cl.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:0`;
  cl.innerHTML = `<img src="${im.src}" alt="">`; document.body.appendChild(cl);
  await G.to(cl, { left: 0, top: 0, width: innerWidth, height: innerHeight, duration: .8, ease: 'power3.inOut' });
  show(v); busy = false;
  await G.to(cl, { opacity: 0, duration: .6, delay: .15 }); cl.remove();
}
function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  const m = h.match(/^(women|men)-(traditional|modern|casual|party)$/);
  if (m) { S.g = m[1] === 'women' ? 'w' : 'm'; S.cat = m[2]; if (!C[S.g].some(c => c[0] === S.cat)) S.cat = 'traditional'; show('room'); return; }
  show(VIEWS[h] ? h : 'home');
}
addEventListener('hashchange', () => { if (!busy) route(); });

/* ---------- home ---------- */
function renderHome() {
  $('#hW').src = window.IMG(E.women, 1400); $('#hM').src = window.IMG(E.men, 1400);
  $('#stmtImg').src = window.IMG(E.couple.img, 1100);
  const pick = ['w05', 'm01', 'w19', 'w14', 'm15', 'w01', 'm02', 'w22', 'm13', 'w10'].map(byId).filter(Boolean);
  $('#hsTrack').innerHTML = pick.map(p => `<button class="hcard" type="button" data-pid="${p.id}"><span class="img">${img(p, 700)}</span><b>${esc(p.name)}</b><span>${gName(p.g)} · rent ${inr(p.rent)}</span></button>`).join('');
  const T = [['traditional', 'w05', 'Traditional', 'Silks, lehengas, sherwanis and veshtis'], ['modern', 'w14', 'Modern and casual', 'Co-ords, kurta sets, shirts and easy weekend wear'], ['party', 'w19', 'Party wear', 'Sequins, gowns, tuxedos and bandhgalas']];
  $('#tiles').innerHTML = T.map(([k, pid, n, d]) => `<div class="tile"><div class="img" data-par>${img(byId(pid), 900, n)}</div><div class="t"><h3>${n}</h3><p>${d}</p><div class="go"><button type="button" data-room="w:${k === 'modern' ? 'modern' : k}">Women</button><button type="button" data-room="m:${k === 'modern' ? 'casual' : k}">Men</button></div></div></div>`).join('');
  $('#phImg').src = src(byId('w14'), 600);
  $('#phChips').innerHTML = ['w14', 'w12', 'w13', 'w16', 'w17'].map(id => `<i>${img(byId(id), 160, '')}</i>`).join('');
  const steps = [['Pick and try on', 'Dress our models in the dressing rooms, then see the look on yourself in the live mirror.', 'w12'], ['Book a fitting', 'Choose your event date. We hold the outfit and confirm your slot on WhatsApp.', 'm01'], ['Fit and collect', 'Free alterations at your fitting. Collect the day before with ID and a refundable deposit.', 'w03'], ['Celebrate and return', 'Return it within three days, unwashed. Your deposit comes back the same day.', 'm15']];
  $('#stack').innerHTML = steps.map(([t, d, pid], i) => `<div class="scard"><div class="n">0${i + 1}</div><div><h3 style="font-size:clamp(26px,3vw,40px)">${t}</h3><p>${d}</p></div><div class="img">${img(byId(pid), 800, t)}</div></div>`).join('');
  $('#homeLook').innerHTML = ['w01', 'm02', 'w23', 'w07', 'm08', 'w15', 'm14', 'w04'].map(byId).map(p => lookCard(p)).join('');
  // statement words
  const st = $('#stmt'); st.innerHTML = st.textContent.split(' ').map(w => `<span class="w">${esc(w)}</span>`).join(' ');
}
const lookCard = p => `<button class="lk" type="button" data-pid="${p.id}"><span class="img">${img(p, 700)}</span><span class="cap"><b>${esc(p.name)}</b><span>${inr(p.rent)}</span></span></button>`;
document.addEventListener('click', e => {
  const r = e.target.closest('[data-room]'); if (r) { const [g, c] = r.dataset.room.split(':'); go('room', { g, cat: c, pid: null }); return; }
  const c = e.target.closest('[data-pid]'); if (c && !c.closest('#tPick')) { const p = byId(c.dataset.pid); go('room', { g: p.g, cat: p.cat, pid: p.id }); }
});
function homeMotion() {
  if (!G || reduce) { $$('.statement .w').forEach(w => w.style.opacity = 1); return; }
  G.from('.panel .lbl > *', { y: 60, opacity: 0, duration: 1, stagger: .08, ease: 'power3.out', delay: .9 });
  if (!ST) return;
  G.to('.statement .w', { opacity: 1, stagger: .06, ease: 'none', scrollTrigger: { trigger: '#stmt', start: 'top 80%', end: 'bottom 45%', scrub: true } });
  $$('[data-par]').forEach(el => G.fromTo(el.querySelector('img') || el, { yPercent: -6 }, { yPercent: 6, ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true } }));
  $$('.tile').forEach((t, i) => G.fromTo(t, { clipPath: 'inset(100% 0 0 0 round 18px)' }, { clipPath: 'inset(0% 0 0 0 round 18px)', duration: 1.2, ease: 'power3.out', delay: i * .12, scrollTrigger: { trigger: '#tiles', start: 'top 80%' } }));
  ST.batch('#homeLook .lk', { start: 'top 90%', onEnter: els => G.fromTo(els, { y: 60, opacity: 0 }, { y: 0, opacity: 1, stagger: .1, duration: 1, ease: 'power3.out' }) });
  G.fromTo('.phone', { rotate: -8, y: 80 }, { rotate: 0, y: 0, ease: 'none', scrollTrigger: { trigger: '.teaser', start: 'top bottom', end: 'center center', scrub: true } });
  G.matchMedia().add('(min-width: 701px)', () => {
    const track = $('#hsTrack');
    const dist = () => Math.max(0, track.scrollWidth - innerWidth + 40);
    G.to(track, { x: () => -dist(), ease: 'none', scrollTrigger: { trigger: '#hs', start: 'top top', end: () => '+=' + dist(), pin: true, scrub: .6, invalidateOnRefresh: true, onUpdate: s => $('#hsBar').style.width = (s.progress * 100) + '%' } });
  });
}

/* ---------- women / men ---------- */
function renderSec() {
  const g = S.g, F = g === 'w';
  $('#secEye').textContent = F ? 'For her' : 'For him';
  $('#secT').textContent = gName(g);
  $('#secP').textContent = F ? 'Kanjivaram silks and bridal lehengas, easy co-ords for the mehendi, and gowns for the reception. Step into a dressing room to see every look on our models.' : 'Sherwanis and silk kurtas for the muhurtham, sharp casual sets, and suits and tuxedos for the reception. Step into a dressing room to see every look.';
  $('#secImg').innerHTML = `<img src="${window.IMG(F ? E.couple3.img : E.couple2.img, 1200)}" alt="${F ? 'A bride in a red lehenga with her groom' : 'A groom in a white sherwani beside his bride'}">`;
  $('#doors').innerHTML = C[g].map(([k, n, d]) => { const list = P.filter(p => p.g === g && p.cat === k); return `<button class="door" type="button" data-door="${k}"><span class="arch">${img(list[0], 900, n)}<span class="cur l"></span><span class="cur r"></span></span><span class="meta"><h3>${n}</h3><span class="small muted">${list.length} looks</span></span><p>${d}. From ${inr(Math.min(...list.map(p => p.rent)))}.</p></button>`; }).join('');
  $('#allT').textContent = `All ${F ? "women's" : "men's"} looks`;
  const fs = [['all', 'All'], ...C[g].map(c => [c[0], c[1]])];
  if (!fs.some(f => f[0] === S.secF)) S.secF = 'all';
  $('#secF').innerHTML = fs.map(([k, n]) => `<button class="chip" type="button" data-sf="${k}" aria-pressed="${k === S.secF}">${n}</button>`).join('');
  $('#secGrid').innerHTML = P.filter(p => p.g === g && (S.secF === 'all' || p.cat === S.secF)).map(p => `<button class="pc" type="button" data-pid="${p.id}"><span class="img">${img(p, 600)}</span><b>${esc(p.name)}</b><span>${catName(p.g, p.cat)} · rent ${inr(p.rent)} · buy ${inr(p.buy)}</span></button>`).join('');
  if (G && !reduce) G.from('#doors .door', { y: 50, opacity: 0, duration: .9, stagger: .1, ease: 'power3.out', delay: .3 });
}
$('#secF').addEventListener('click', e => { const b = e.target.closest('[data-sf]'); if (b) { S.secF = b.dataset.sf; renderSec(); } });
$('#doors').addEventListener('click', async e => { const d = e.target.closest('.door'); if (!d || busy) return; d.classList.add('open'); await sleep(reduce ? 0 : 650); go('room', { cat: d.dataset.door, pid: null, fx: 'curtain' }); });

/* ---------- dressing room ---------- */
const stage = $('#stage');
function listNow() { return P.filter(p => p.g === S.g && p.cat === S.cat); }
function renderRoom() {
  const list = listNow(); if (!list.some(p => p.id === S.pid)) S.pid = list[0].id;
  $('#crumbG').textContent = gName(S.g); $('#crumbG').dataset.go = S.g === 'w' ? 'women' : 'men';
  $('#crumbC').textContent = catName(S.g, S.cat) + ' room';
  $('#cats').innerHTML = C[S.g].map(([k, n]) => `<button type="button" data-cat="${k}" aria-pressed="${k === S.cat}">${n}</button>`).join('');
  $('#railT').textContent = `${list.length} looks on the rail · tap one to dress the model`;
  $('#hangers').innerHTML = list.map(p => `<button class="hanger" type="button" role="option" data-h="${p.id}" aria-pressed="${p.id === S.pid}" aria-label="${esc(p.name)}"><svg viewBox="0 0 112 46" aria-hidden="true"><path d="M56 22c0-5 7-4.5 7-10a7 7 0 0 0-14 0" fill="none" stroke="#3a342d" stroke-width="2.2" stroke-linecap="round"/><path d="M56 22 6 42h100z" fill="none" stroke="#3a342d" stroke-width="2.2" stroke-linejoin="round"/></svg><span class="img">${img(p, 400)}</span><small>${esc(p.name)}</small><em>${inr(p.rent)}</em></button>`).join('');
  stage.querySelectorAll('.layer').forEach(l => l.remove());
  const l = document.createElement('div'); l.className = 'layer'; l.innerHTML = img(byId(S.pid), 1100); stage.prepend(l);
  details();
}
function details() {
  const p = byId(S.pid);
  $('#dCat').textContent = `${gName(p.g)} · ${catName(p.g, p.cat)}`; $('#dName').textContent = p.name; $('#dFab').textContent = p.fab;
  $('#dRent').textContent = inr(p.rent); $('#dBuy').textContent = inr(p.buy); $('#dDep').textContent = inr(dep(p));
  $$('.mode button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === S.mode));
  const sz = p.g === 'w' ? ['XS', 'S', 'M', 'L', 'XL', 'XXL'] : ['S', 'M', 'L', 'XL', 'XXL', '3XL'];
  S.size[p.id] = S.size[p.id] || 'M';
  $('#dSz').innerHTML = sz.map(s => `<button type="button" data-s="${s}" aria-pressed="${s === S.size[p.id]}">${s}</button>`).join('');
  $('#addBtn').textContent = S.mode === 'rent' ? `Rent for ${inr(p.rent)}` : `Buy for ${inr(p.buy)}`;
  $('#waBtn').href = `https://wa.me/${SHOP.phone}?text=${encodeURIComponent(`Hello ${SHOP.name}, is "${p.name}" available in size ${S.size[p.id]}? I'd like to ${S.mode} it.`)}`;
  $$('#hangers .hanger').forEach(h => h.setAttribute('aria-pressed', h.dataset.h === p.id));
  $('#tagT').textContent = S.run ? 'Runway mode' : 'On the model';
}
const FX = ['up', 'left', 'iris', 'right'];
let fxi = 0;
async function dress(pid, fx) {
  if (pid === S.pid && stage.querySelector('.layer')) { details(); return; }
  S.pid = pid; details();
  const l = document.createElement('div'); l.className = 'layer'; l.innerHTML = img(byId(pid), 1100); stage.insertBefore(l, stage.querySelector('.tag'));
  const old = [...stage.querySelectorAll('.layer')].filter(x => x !== l);
  if (!G || reduce) { old.forEach(o => o.remove()); return; }
  const kind = fx || FX[fxi++ % FX.length];
  const from = { up: 'inset(100% 0 0 0)', left: 'inset(0 0 0 100%)', right: 'inset(0 100% 0 0)', iris: 'circle(0% at 50% 45%)' }[kind];
  const to = kind === 'iris' ? 'circle(75% at 50% 45%)' : 'inset(0% 0 0 0)';
  G.fromTo(l, { clipPath: from }, { clipPath: to, duration: 1, ease: 'power3.inOut', onComplete: () => { old.forEach(o => o.remove()); l.style.clipPath = 'none'; } });
  G.fromTo(l.querySelector('img'), { scale: 1.18 }, { scale: 1.02, duration: 1.4, ease: 'power3.out', clearProps: 'scale' });
  old.forEach(o => G.to(o, { scale: .96, opacity: .6, duration: 1, ease: 'power3.inOut' }));
}
async function flyTo(fromEl) {
  if (!G || reduce || !fromEl) return;
  const a = fromEl.getBoundingClientRect(), b = stage.getBoundingClientRect();
  const f = document.createElement('div'); f.className = 'fly'; f.style.cssText = `left:${a.left}px;top:${a.top}px;width:${a.width}px;height:${a.height}px`;
  f.innerHTML = fromEl.innerHTML; document.body.appendChild(f);
  const tl = G.timeline();
  tl.to(f, { y: -60, rotation: -6, scale: 1.08, duration: .3, ease: 'power2.out' })
    .to(f, { left: b.left + b.width * .2, top: b.top + b.height * .15, width: b.width * .6, height: b.height * .7, rotation: 0, y: 0, duration: .55, ease: 'power3.inOut' })
    .to(f, { opacity: 0, duration: .25 });
  await tl; f.remove();
}
$('#hangers').addEventListener('click', async e => {
  const h = e.target.closest('.hanger'); if (!h) return; stopRun();
  if (h.dataset.h === S.pid) return;
  const lift = flyTo(h.querySelector('.img')); await sleep(reduce ? 0 : 420); dress(h.dataset.h); await lift;
});
$('#cats').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (!b || b.dataset.cat === S.cat) return; go('room', { cat: b.dataset.cat, pid: null, fx: 'curtain' }); });
$('#dSz').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (b) { S.size[S.pid] = b.dataset.s; details(); } });
$$('.mode button').forEach(b => b.addEventListener('click', () => { S.mode = b.dataset.m; details(); }));
$('#rp').addEventListener('click', () => $('#hangers').scrollBy({ left: -380, behavior: 'smooth' }));
$('#rn').addEventListener('click', () => $('#hangers').scrollBy({ left: 380, behavior: 'smooth' }));
addEventListener('keydown', e => {
  if (e.key === 'Escape') closeAll();
  if (S.view !== 'room' || e.target.closest('input,select,textarea')) return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const l = listNow(), i = l.findIndex(p => p.id === S.pid); const n = l[(i + (e.key === 'ArrowRight' ? 1 : l.length - 1)) % l.length]; dress(n.id); const h = $(`.hanger[data-h="${n.id}"]`); h && h.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); }
});
function stopRun() { if (S.run) { clearInterval(S.run); S.run = null; $('#runBtn').textContent = 'Runway mode'; $('#tagT').textContent = 'On the model'; } }
$('#runBtn').addEventListener('click', () => {
  if (S.run) { stopRun(); return; }
  $('#runBtn').textContent = 'Stop runway'; $('#tagT').textContent = 'Runway mode';
  const step = () => { const l = listNow(), i = l.findIndex(p => p.id === S.pid); const n = l[(i + 1) % l.length]; dress(n.id); const h = $(`.hanger[data-h="${n.id}"]`); h && h.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); };
  step(); S.run = setInterval(step, 2800);
});
$('#tryBtn').addEventListener('click', () => { S.tryPid = S.pid; S.tryG = S.g; go('tryon'); });
$('#addBtn').addEventListener('click', () => {
  const p = byId(S.pid); bag.push({ id: p.id, mode: S.mode, size: S.size[p.id] || 'M' }); saveBag();
  toast(`${p.name} is in your bag`);
  if (G && !reduce) { const s = stage.getBoundingClientRect(), b = $('#bagBtn').getBoundingClientRect(); const f = document.createElement('div'); f.className = 'fly'; f.style.cssText = `left:${s.left + s.width * .3}px;top:${s.top + s.height * .25}px;width:${s.width * .4}px;height:${s.height * .5}px`; f.innerHTML = img(p, 400); document.body.appendChild(f); G.to(f, { left: b.left, top: b.top, width: 46, height: 46, borderRadius: 23, duration: .8, ease: 'power3.inOut', onComplete: () => { f.remove(); G.fromTo('#bagBtn', { scale: 1.3 }, { scale: 1, duration: .5, ease: 'back.out(3)' }); } }); }
});

/* ---------- try-on ---------- */
function renderTry() {
  S.tryG = S.tryG || S.g; S.tryPid = S.tryPid && byId(S.tryPid).g === S.tryG ? S.tryPid : P.find(p => p.g === S.tryG).id;
  $$('#tG button').forEach(b => b.setAttribute('aria-pressed', b.dataset.g === S.tryG));
  $('#tPick').innerHTML = P.filter(p => p.g === S.tryG).map(p => `<button type="button" data-tp="${p.id}" aria-pressed="${p.id === S.tryPid}" aria-label="${esc(p.name)}">${img(p, 260)}</button>`).join('');
  const p = byId(S.tryPid); $('#tName').textContent = p.name; $('#tMeta').textContent = `${gName(p.g)} · ${catName(p.g, p.cat)} · rent ${inr(p.rent)}`;
  if (window.TRYON) window.TRYON.setOutfit(src(p, 1000));
}
$('#tG').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b) { S.tryG = b.dataset.g; S.tryPid = null; renderTry(); } });
$('#tPick').addEventListener('click', e => { const b = e.target.closest('[data-tp]'); if (b) { S.tryPid = b.dataset.tp; renderTry(); } });
let tryMod = null;
async function loadTry() {
  if (tryMod) return tryMod;
  $('#mStat').textContent = 'Loading the mirror…';
  try { tryMod = await import('./tryon.js'); window.TRYON = tryMod; tryMod.init({ status: m => $('#mStat').textContent = m, canvas: $('#mcv'), video: $('#vid') }); return tryMod; }
  catch (e) { $('#mStat').textContent = 'The mirror could not load. Check your connection and try again.'; throw e; }
}
$('#camBtn').addEventListener('click', async () => { const m = await loadTry(); m.setOutfit(src(byId(S.tryPid), 1000)); const ok = await m.startCamera(); if (ok) { $('#idle').hidden = true; $('#mbar').hidden = false; } });
$('#photoIn').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; const m = await loadTry(); m.setOutfit(src(byId(S.tryPid), 1000)); await m.usePhoto(f); $('#idle').hidden = true; $('#mbar').hidden = false; e.target.value = ''; });
$('#stopBtn').addEventListener('click', () => { tryMod && tryMod.stop(); $('#idle').hidden = false; $('#mbar').hidden = true; $('#mStat').textContent = 'Pick an outfit'; });
$('#snapBtn').addEventListener('click', () => { if (!tryMod) return; const url = tryMod.snapshot(); if (!url) return; $('#shotImg').src = url; $('#shotDl').href = url; $('#shot').style.display = 'block'; toast('Picture saved below the controls'); });
const hold = $('#holdBtn'); ['pointerdown', 'pointerup', 'pointerleave'].forEach(t => hold.addEventListener(t, () => tryMod && tryMod.hide(t === 'pointerdown')));
[['tS', 'tSv', v => v + '%'], ['tY', 'tYv', v => v], ['tO', 'tOv', v => v + '%']].forEach(([id, out, fmt]) => $('#' + id).addEventListener('input', () => { $('#' + out).textContent = fmt($('#' + id).value); tryMod && tryMod.adjust({ size: $('#tS').value / 100, y: +$('#tY').value / 100, alpha: $('#tO').value / 100 }); }));

/* ---------- lookbook ---------- */
function renderLook() {
  const fs = [['all', 'All looks'], ['w', 'Women'], ['m', 'Men'], ['traditional', 'Traditional'], ['party', 'Party wear']];
  $('#lbF').innerHTML = fs.map(([k, n]) => `<button class="chip" type="button" data-lf="${k}" aria-pressed="${k === S.lbF}">${n}</button>`).join('');
  $('#lbGrid').innerHTML = P.filter(p => S.lbF === 'all' || p.g === S.lbF || p.cat === S.lbF).map(lookCard).join('');
  if (G && !reduce) G.from('#lbGrid .lk', { y: 40, opacity: 0, duration: .8, stagger: .04, ease: 'power3.out' });
}
$('#lbF').addEventListener('click', e => { const b = e.target.closest('[data-lf]'); if (b) { S.lbF = b.dataset.lf; renderLook(); } });

/* ---------- bag & checkout ---------- */
function openBag() { renderBag(); $('#bag').classList.add('on'); $('#scrim').classList.add('on'); }
function closeAll() { $('#bag').classList.remove('on'); $('#scrim').classList.remove('on'); $('#owner').classList.remove('on'); $('#sheet').classList.remove('on'); }
$('#bagBtn').addEventListener('click', openBag); $('#bagX').addEventListener('click', closeAll); $('#scrim').addEventListener('click', closeAll);
function renderBag() {
  const bd = $('#bagBd');
  if (!bag.length) { bd.innerHTML = `<div class="empty"><p>Your bag is empty.</p><button class="btn sm" type="button" data-go="women" style="margin-top:16px">Start with Women</button> <button class="btn line sm" type="button" data-go="men" style="margin-top:16px">Or Men</button></div>`; return; }
  const sum = m => bag.filter(b => b.mode === m).reduce((s, b) => s + byId(b.id)[m], 0), dp = bag.filter(b => b.mode === 'rent').reduce((s, b) => s + dep(byId(b.id)), 0);
  bd.innerHTML = bag.map((b, i) => { const p = byId(b.id); return `<div class="bi"><span class="img">${img(p, 200)}</span><div><b>${esc(p.name)}</b><span>${b.mode === 'rent' ? 'Rent, 3 days' : 'Buy'} · size ${esc(b.size)}</span></div><div class="amt">${inr(p[b.mode])}<button type="button" data-rm="${i}">Remove</button></div></div>`; }).join('') +
    `<div class="tot"><span>Rentals</span><span>${inr(sum('rent'))}</span><span>Purchases</span><span>${inr(sum('buy'))}</span><span>Refundable deposit</span><span>${inr(dp)}</span><span class="g">Due at fitting</span><span class="g">${inr(sum('rent') + sum('buy') + dp)}</span></div>
    <form id="co"><label class="f">Your name<input id="cN" required autocomplete="name"></label><label class="f">Event date<input id="cD" type="date" required></label><label class="f">Fitting<select id="cM"><option>At the boutique, then pick up</option><option>At the boutique, then home delivery</option></select></label><button class="btn" type="submit" style="width:100%">Send fitting request on WhatsApp</button></form>
    <p class="small muted" style="margin-top:10px">We confirm your slot on WhatsApp. Nothing is charged online.</p>`;
  $('#co').addEventListener('submit', e => {
    e.preventDefault();
    const items = bag.map(b => `• ${byId(b.id).name} (${b.mode}, size ${b.size})`).join('\n');
    const msg = `Hello ${SHOP.name}, I'm ${$('#cN').value}. I'd like a fitting for my event on ${$('#cD').value}:\n${items}\nFitting: ${$('#cM').value}`;
    window.open(`https://wa.me/${SHOP.phone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
  });
}
$('#bagBd').addEventListener('click', e => { const r = e.target.closest('[data-rm]'); if (r) { bag.splice(+r.dataset.rm, 1); saveBag(); renderBag(); } if (e.target.closest('[data-go]')) closeAll(); });

/* ---------- owner photos ---------- */
function renderOwner() { $('#og').innerHTML = P.map(p => `<label class="oc"><span class="img">${img(p, 300)}</span><b>${esc(p.name)}</b><span class="muted">${PH[p.id] ? 'Your photo' : 'Tap to replace'}</span><input type="file" accept="image/*" data-oid="${p.id}"></label>`).join(''); }
$('#ownerBtn').addEventListener('click', () => { renderOwner(); $('#owner').classList.add('on'); $('#scrim').classList.add('on'); });
$('#oX').addEventListener('click', closeAll);
$('#og').addEventListener('change', e => { const i = e.target; if (!i.files[0]) return; savePh(i.dataset.oid, i.files[0]); renderOwner(); rerender(); toast('Photo replaced'); });
$('#oClear').addEventListener('click', () => { clearPh(); renderOwner(); rerender(); });
function rerender() { renderHome(); if (S.view === 'room') renderRoom(); if (S.view === 'women' || S.view === 'men') renderSec(); if (S.view === 'lookbook') renderLook(); if (S.view === 'tryon') renderTry(); }

/* ---------- static text ---------- */
function statics() {
  $('#vAddr').textContent = SHOP.address; $('#vPh').textContent = SHOP.phoneShow; $('#vHr').textContent = SHOP.hours;
  $('#fAddr').textContent = SHOP.address; $('#fPh').textContent = SHOP.phoneShow;
  $('#vWa').href = `https://wa.me/${SHOP.phone}?text=${encodeURIComponent(`Hello ${SHOP.name}, I'd like to book a fitting.`)}`;
  $('#visitImg').innerHTML = `<img src="${window.IMG(E.couple.img, 1200)}" alt="A couple in South Indian wedding wear" loading="lazy">`;
  const seen = new Map(); [...P, E.couple, E.couple2, E.couple3].forEach(p => { if (!seen.has(p.by)) seen.set(p.by, p.page); });
  $('#credits').innerHTML = 'Photography from <a href="https://unsplash.com" target="_blank" rel="noopener">Unsplash</a>: ' + [...seen].map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${esc(n)}</a>`).join(', ') + '. Sample brand, prices and contact details for this demo.';
}

/* ---------- start ---------- */
(async () => {
  saveBag(); await idb(); statics(); renderHome(); route(); homeMotion(); hdrState();
  const intro = $('#intro');
  if (G && !reduce) {
    G.timeline().to('#intro h1', { y: '0%', duration: .9, ease: 'power3.out' }).to('#intro h1', { y: '-110%', duration: .7, ease: 'power3.in', delay: .35 }).to(intro, { yPercent: -100, duration: .9, ease: 'power3.inOut' }, '-=.2').add(() => intro.remove());
  } else intro.remove();
})();
})();
