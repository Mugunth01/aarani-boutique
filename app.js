(() => {
const P = window.PRODUCTS, CATS = window.CATS, B = window.BACKEND, SHOP = window.SHOP, M = window.MEDIA, U = window.U, TRY = window.TRY;
const G = window.gsap, ST = window.ScrollTrigger; if (G && ST) G.registerPlugin(ST); else document.documentElement.classList.add('no-gsap');
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const inr = n => '₹' + n.toLocaleString('en-IN');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const byId = id => P.find(p => p.id === id);
const catLabel = (g, c) => (CATS.find(x => x[0] === g && x[1] === c) || [, , ''])[2];
const gName = g => g === 'w' ? 'Women' : 'Men';
const dep = p => Math.round(p.rent * 1.5 / 100) * 100;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let tT; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tT); tT = setTimeout(() => t.classList.remove('on'), 2600); };
const img = (id, w, alt, extra = '') => `<img src="${U(id, w)}" alt="${esc(alt)}" loading="lazy" decoding="async" ${extra}>`;
document.addEventListener('error', e => { const t = e.target; if (t.tagName !== 'IMG' || t.dataset.f || t.closest('.ba')) return; t.dataset.f = 1; const d = document.createElement('div'); d.className = 'noimg'; d.textContent = t.alt || ''; t.replaceWith(d); }, true);

/* ---------- state ---------- */
const S = { view: 'home', g: null, cat: null, sort: 'feat', q: '', pid: null, mode: 'rent', size: {}, who: null, userFile: null, tg: 'w', tpid: null, tperson: null };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
let bag = load('aarani-bag2', []).filter(b => byId(b.id)), favs = load('aarani-favs', []), hist = load('aarani-ai', []);
const saveBag = () => { save('aarani-bag2', bag); $('#bagN').textContent = bag.length; $('#bagN').hidden = !bag.length; };

/* ---------- backend ---------- */
const FN = `${B.url}/functions/v1/tryon`;
async function rest(table, row) {
  const r = await fetch(`${B.url}/rest/v1/${table}`, { method: 'POST', headers: { apikey: B.key, Authorization: `Bearer ${B.key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(row) });
  if (!r.ok && r.status !== 409) throw new Error(await r.text()); return r.status;
}
async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, 1024 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(b => r(new File([b], 'person.jpg', { type: 'image/jpeg' })), 'image/jpeg', .9));
  } catch (e) { return file; }
}
/* AI try-on: returns the result image URL. onTick(seconds) for progress */
async function aiTryOn({ file, personId, product, onTick }) {
  let r;
  // FASHN categories: a plain shirt changes only the top half; every other outfit (suits, sherwanis, kurta sets, sarees, gowns)
  // is a full look, so the trousers or skirt change too
  const category = product.vt || (/shirt$/i.test(product.name) ? 'tops' : 'one-pieces');
  const base = { garment_url: TRY(product.img), product_id: product.id, description: product.name, category };
  if (file) { const fd = new FormData(); fd.append('person', await shrink(file)); for (const k in base) fd.append(k, base[k]); r = await fetch(FN, { method: 'POST', body: fd }); }
  else r = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...base, person_url: TRY(personId) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Try-on failed. Please try again.');
  if (j.status === 'done' && j.result_url) return j.result_url;
  const t0 = Date.now();
  while (Date.now() - t0 < 200000) {
    await sleep(1500); onTick && onTick(Math.round((Date.now() - t0) / 1000));
    const s = await (await fetch(`${FN}?id=${j.id}`)).json().catch(() => ({}));
    if (s.status === 'done' && s.result_url) return s.result_url;
    if (s.status === 'failed') throw new Error(s.error || 'Try-on failed.');
  }
  throw new Error('The AI is taking longer than usual. Please try again in a minute.');
}
/* wake the AI GPU when a shopper opens a try-on screen, so their first result is fast (at most once every 4 minutes) */
let warmAt = 0;
function warmAI() { if (Date.now() - warmAt < 240000) return; warmAt = Date.now(); fetch(`${FN}?warm=1`).catch(() => {}); }
function baInit(el) { const r = el.querySelector('input'); const f = () => el.style.setProperty('--p', r.value + '%'); r.addEventListener('input', f); f(); }

/* ---------- routing ---------- */
function parse(h) {
  if (!h || h === 'home') return { v: 'home' };
  let m = h.match(/^shop(?:-(w|m))?(?:-(\w+))?$/); if (m) return { v: 'shop', g: m[1] || null, cat: m[2] || null };
  m = h.match(/^p-(\w+)$/); if (m && byId(m[1])) return { v: 'product', pid: m[1] };
  if (h === 'tryon' || h === 'visit') return { v: h };
  return { v: 'home' };
}
function hashOf() { return S.view === 'home' ? '' : S.view === 'shop' ? 'shop' + (S.g ? '-' + S.g : '') + (S.cat ? '-' + S.cat : '') : S.view === 'product' ? 'p-' + S.pid : S.view; }
function show(o, push = true) {
  Object.assign(S, o); S.view = o.v;
  $$('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + S.view));
  $('#sheet').classList.remove('on'); $('#menuBtn').setAttribute('aria-expanded', 'false');
  scrollTo(0, 0);
  if (S.view === 'shop') renderShop(); if (S.view === 'product') renderProduct(); if (S.view === 'tryon') renderStudio();
  if (S.view === 'product' || S.view === 'tryon') warmAI();
  $$('.hnav button[data-go]').forEach(b => b.classList.toggle('cur', S.view === 'shop' && b.dataset.go === hashOf()));
  const h = hashOf(); if (push && location.hash.slice(1) !== h) history.pushState(null, '', h ? '#' + h : location.pathname);
  const vid = $('#heroV'); if (vid) { S.view === 'home' ? vid.play().catch(() => {}) : vid.pause(); }
  if (ST) requestAnimationFrame(() => ST.refresh());
  if (G && !reduce && S.view !== 'home') G.from(`#v-${S.view} .pagetop > *`, { y: 24, opacity: 0, duration: .7, stagger: .05, ease: 'power3.out' });
}
const go = h => show(parse(h));
addEventListener('popstate', () => show(parse(location.hash.slice(1)), false));
document.addEventListener('click', e => {
  const b = e.target.closest('[data-go]'); if (b) { go(b.dataset.go); return; }
  const c = e.target.closest('[data-pid]'); if (c) { go('p-' + c.dataset.pid); return; }
});

/* ---------- header ---------- */
$('#menuBtn').addEventListener('click', () => { const on = !$('#sheet').classList.contains('on'); $('#sheet').classList.toggle('on', on); $('#menuBtn').setAttribute('aria-expanded', on); });
$('#searchBtn').addEventListener('click', () => { $('#searchbar').classList.toggle('on'); if ($('#searchbar').classList.contains('on')) $('#q').focus(); });
$('#qX').addEventListener('click', () => { $('#searchbar').classList.remove('on'); $('#q').value = ''; S.q = ''; if (S.view === 'shop') renderShop(); });
$('#q').addEventListener('input', () => { S.q = $('#q').value.trim().toLowerCase(); if (S.view !== 'shop') show({ v: 'shop', g: null, cat: null }); else renderShop(); });

/* ---------- cards ---------- */
function card(p) {
  const badge = p.tags.includes('new') ? '<span class="badge">New</span>' : p.tags.includes('bestseller') ? '<span class="badge b">Bestseller</span>' : '';
  const fav = favs.includes(p.id);
  return `<article class="card reveal">${badge}<button class="heart" type="button" data-fav="${p.id}" aria-pressed="${fav}" aria-label="Save ${esc(p.name)}"><svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg></button>
  <button class="ph" type="button" data-pid="${p.id}" aria-label="${esc(p.name)}">${img(p.img, 700, p.name)}</button>
  <div class="qa"><button type="button" data-ai="${p.id}"><i class="spark dark"></i>Try on</button><button type="button" data-quick="${p.id}">Add to bag</button></div>
  <div class="meta"><b>${esc(p.name)}</b><span>Rent <em>${inr(p.rent)}</em> · Buy ${inr(p.buy)}</span></div></article>`;
}
document.addEventListener('click', e => {
  const f = e.target.closest('[data-fav]'); if (f) { e.stopPropagation(); const id = f.dataset.fav; favs = favs.includes(id) ? favs.filter(x => x !== id) : [...favs, id]; save('aarani-favs', favs); f.setAttribute('aria-pressed', favs.includes(id)); toast(favs.includes(id) ? 'Saved to your wishlist' : 'Removed from wishlist'); return; }
  const a = e.target.closest('[data-ai]'); if (a) { e.stopPropagation(); const p = byId(a.dataset.ai); S.tg = p.g; S.tpid = p.id; go('tryon'); return; }
  const q = e.target.closest('[data-quick]'); if (q) { e.stopPropagation(); addToBag(byId(q.dataset.quick), 'rent', 'M', q); }
}, true);
function reveal(scope) {
  if (!G || reduce || !ST) { $$(scope + ' .reveal').forEach(x => { x.style.opacity = 1; x.style.transform = 'none'; }); return; }
  ST.batch(scope + ' .reveal', { start: 'top 92%', once: true, onEnter: els => G.to(els, { opacity: 1, y: 0, duration: .9, stagger: .07, ease: 'power3.out' }) });
}

/* ---------- home ---------- */
function renderHome() {
  const v = $('#heroV'); v.poster = M.heroPoster; v.src = M.heroVideo;
  const circ = [['w', 'traditional', 'Sarees', 'w01'], ['w', 'traditional', 'Lehengas', 'w05'], ['w', 'gowns', 'Wedding gowns', 'g04'], ['w', 'modern', 'Kurta sets', 'w12'], ['w', 'party', 'Party wear', 'w19'], ['m', 'traditional', 'Sherwanis', 'm01'], ['m', 'casual', 'Shirts', 'm12'], ['m', 'party', 'Suits', 'm15']];
  $('#circles').innerHTML = circ.map(([g, c, n, pid]) => `<button class="circ" type="button" data-go="shop-${g}-${c}"><span class="ring"><span>${img(byId(pid).img, 300, n)}</span></span><b>${n}</b><small>${P.filter(p => p.g === g && p.cat === c).length} looks</small></button>`).join('');
  // 3D showroom
  const pick = ['w05', 'g04', 'm01', 'w19', 'w01', 'm15', 'g01', 'w12', 'm02', 'w22', 'w07', 'm13'].map(byId);
  const ring = $('#ring'), cw = innerWidth < 700 ? 150 : 230, n = pick.length, R = Math.round((cw / 2 + 14) / Math.tan(Math.PI / n));
  ring.style.setProperty('--cw', cw + 'px');
  ring.innerHTML = pick.map((p, i) => `<button class="c3" type="button" data-pid="${p.id}" style="--cw:${cw}px;transform:rotateY(${i * 360 / n}deg) translateZ(${R}px)">${img(p.img, 500, p.name)}<span><b>${esc(p.name)}</b>Rent ${inr(p.rent)}</span></button>`).join('');
  $('#carousel').insertAdjacentHTML('beforeend', '<div class="floor"></div>');
  spin3d(R);
  // new arrivals
  renderNew('all');
  // rail
  const rail = P.filter(p => p.tags.includes('hanger')).concat(['w01', 'm07', 'w14'].map(byId));
  $('#hangers').innerHTML = rail.map((p, i) => `<button class="hg" type="button" data-pid="${p.id}" style="--d:${-(i * .7) % 5}s" aria-label="${esc(p.name)}, rent ${inr(p.rent)}"><svg class="wire" viewBox="0 0 190 78" aria-hidden="true"><path d="M95 40c0-7 10-6 10-15a10 10 0 0 0-20 0"/><path d="M95 40 12 70c-4 2-3 6 2 6h162c5 0 6-4 2-6z"/><path class="bar" d="M20 74h150"/></svg><span class="gar">${img(p.img, 500, p.name)}</span><span class="tag"><b>${inr(p.rent)}</b>to rent</span><span class="nm">${esc(p.name)}</span></button>`).join('');
  // demos
  renderDemos();
  $('#bridalImg').src = U('photo-1795846029720-ccb5db6d824b', 1100);
  const occ = [['shop-w-traditional', 'Muhurtham', 'Silk sarees and veshtis', 'w01'], ['shop-w-gowns', 'Church wedding', 'Gowns and suits', 'g02'], ['shop-w-party', 'Reception', 'Gowns and tuxedos', 'w19'], ['shop-w-modern', 'Mehendi and haldi', 'Light, bright sets', 'w13'], ['shop-m-traditional', 'For the groom', 'Sherwanis and safas', 'm02']];
  $('#occ').innerHTML = occ.map(([g, n, s, pid]) => `<button class="oc reveal" type="button" data-go="${g}">${img(byId(pid).img, 900, n)}<span><b>${n}</b><small>${s}</small></span></button>`).join('');
  $('#insta').innerHTML = [M.couple, 'photo-1742891603547-950f510710d7', M.couple2, 'photo-1755931450169-513db8303ccf', 'photo-1722952908681-944d47e45853', M.window].map(id => `<button type="button" data-go="shop" aria-label="Shop this look">${img(id, 500, 'Aarani look')}</button>`).join('');
  reveal('#v-home');
  if (G && !reduce) {
    G.from('.hero .kick, .hero h1 span, .hero-p, .hero-cta', { y: 60, opacity: 0, duration: 1.1, stagger: .12, ease: 'power3.out', delay: .2 });
    if (ST) {
      G.to('.hero-v', { scale: 1.12, yPercent: 8, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
      G.from('.circ', { y: 40, opacity: 0, duration: .8, stagger: .06, ease: 'power3.out', scrollTrigger: { trigger: '#circles', start: 'top 85%' } });
      $$('[data-par] img').forEach(i => G.fromTo(i, { yPercent: -8 }, { yPercent: 0, ease: 'none', scrollTrigger: { trigger: i.parentNode, start: 'top bottom', end: 'bottom top', scrub: true } }));
      G.from('.hg', { y: -60, opacity: 0, rotate: -8, duration: 1, stagger: .08, ease: 'back.out(1.6)', scrollTrigger: { trigger: '.rail', start: 'top 80%' } });
      G.from('#carousel', { y: 80, opacity: 0, scale: .9, duration: 1.4, ease: 'power3.out', scrollTrigger: { trigger: '#carousel', start: 'top 85%' } });
    }
  }
}
function renderNew(f) {
  $$('#naTabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.na === f));
  const list = P.filter(p => (p.tags.includes('new') || p.tags.includes('bestseller')) && (f === 'all' || p.g === f)).slice(0, 8);
  $('#newGrid').innerHTML = list.map(card).join(''); reveal('#newGrid');
}
$('#naTabs').addEventListener('click', e => { const b = e.target.closest('[data-na]'); if (b) renderNew(b.dataset.na); });
$('#railL').addEventListener('click', () => $('#hangers').scrollBy({ left: -520, behavior: 'smooth' }));
$('#railR').addEventListener('click', () => $('#hangers').scrollBy({ left: 520, behavior: 'smooth' }));
function spin3d() {
  const ring = $('#ring'), car = $('#carousel'); let a = 0, v = reduce ? 0 : .12, drag = null, hover = false, moved = 0;
  const tick = () => { if (!drag) { v += ((hover || reduce ? 0 : .12) - v) * .04; a += v; } ring.style.transform = `rotateX(-6deg) rotateY(${a}deg)`; requestAnimationFrame(tick); };
  car.addEventListener('pointerenter', () => hover = true); car.addEventListener('pointerleave', () => hover = false);
  car.addEventListener('pointerdown', e => { drag = { x: e.clientX }; moved = 0; });
  addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x; drag.x = e.clientX; moved += Math.abs(dx); a += dx * .25; v = dx * .25; });
  addEventListener('pointerup', () => { drag = null; });
  car.addEventListener('click', e => { if (moved > 6) { e.stopPropagation(); e.preventDefault(); } }, true);
  requestAnimationFrame(tick);
}
async function renderDemos() {
  const D = window.DEMOS, el = $('#demoBA'); baInit(el);
  $('#demoPick').innerHTML = D.map((d, i) => `<button type="button" data-demo="${i}" aria-pressed="${i === 0}">${esc(d.label)}</button>`).join('');
  const showDemo = async i => {
    $$('#demoPick button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.demo === i));
    const d = D[i], p = byId(d.garment);
    el.querySelector('.ba-a').src = U(d.person, 800);
    el.querySelector('.ba-b img').src = U(p.img, 800); $('#demoNote').textContent = 'Loading the AI result…';
    try {
      const r = await fetch(FN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ person_url: TRY(d.person), garment_url: TRY(p.img), product_id: p.id, description: p.name }) });
      const j = await r.json();
      if (j.status === 'done' && j.result_url) { el.querySelector('.ba-b img').src = j.result_url; $('#demoNote').textContent = `Real AI result: the model on the left, dressed in our ${p.name}.`; }
      else $('#demoNote').textContent = 'This AI picture is still being made. Showing the outfit for now.';
    } catch (e) { $('#demoNote').textContent = 'Showing the outfit. The AI result could not load right now.'; }
  };
  $('#demoPick').addEventListener('click', e => { const b = e.target.closest('[data-demo]'); if (b) showDemo(+b.dataset.demo); });
  const io = new IntersectionObserver(es => { if (es[0].isIntersecting) { io.disconnect(); showDemo(0); } }); io.observe(el);
}
$('#newsForm').addEventListener('submit', async e => {
  e.preventDefault(); const m = $('#newsMsg');
  try { await rest('subscribers', { email: $('#newsEmail').value.trim() }); m.textContent = 'Thank you. You are on the list.'; $('#newsEmail').value = ''; }
  catch (x) { m.textContent = 'That did not go through. Please check the email and try again.'; }
});

/* ---------- shop ---------- */
function renderShop() {
  const gs = [[null, 'All'], ['w', 'Women'], ['m', 'Men']];
  $('#fG').innerHTML = gs.map(([g, n]) => `<button type="button" data-fg="${g || ''}" aria-pressed="${S.g === g}">${n}</button>`).join('');
  const cats = CATS.filter(c => !S.g || c[0] === S.g);
  $('#fC').innerHTML = `<button class="chip" type="button" data-fc="" aria-pressed="${!S.cat}">All categories</button>` + [...new Map(cats.map(c => [S.g ? c[1] : c[0] + c[1], c])).values()].map(c => `<button class="chip" type="button" data-fc="${S.g ? c[1] : c[0] + ':' + c[1]}" aria-pressed="${S.cat === c[1] && (!S.g || S.g === c[0])}">${S.g ? c[2] : gName(c[0]) + ' · ' + c[2]}</button>`).join('');
  $('#fS').value = S.sort;
  let list = P.filter(p => (!S.g || p.g === S.g) && (!S.cat || p.cat === S.cat) && (!S.q || (p.name + ' ' + p.fab + ' ' + catLabel(p.g, p.cat)).toLowerCase().includes(S.q)));
  if (S.sort === 'lo') list.sort((a, b) => a.rent - b.rent); if (S.sort === 'hi') list.sort((a, b) => b.rent - a.rent);
  if (S.sort === 'new') list.sort((a, b) => b.tags.includes('new') - a.tags.includes('new'));
  const title = S.q ? `Results for “${S.q}”` : S.cat ? catLabel(S.g || 'w', S.cat) + (S.g ? ` for ${gName(S.g).toLowerCase()}` : '') : S.g ? gName(S.g) : 'The collection';
  $('#shopT').textContent = title; $('#shopCrumb').textContent = title; $('#shopN').textContent = `${list.length} outfits to rent or buy`;
  $('#shopGrid').innerHTML = list.map(card).join(''); $('#shopEmpty').hidden = !!list.length; reveal('#shopGrid');
}
$('#fG').addEventListener('click', e => { const b = e.target.closest('[data-fg]'); if (b) show({ v: 'shop', g: b.dataset.fg || null, cat: null }); });
$('#fC').addEventListener('click', e => { const b = e.target.closest('[data-fc]'); if (!b) return; const v = b.dataset.fc; if (!v) return show({ v: 'shop', g: S.g, cat: null }); if (v.includes(':')) { const [g, c] = v.split(':'); show({ v: 'shop', g, cat: c }); } else show({ v: 'shop', g: S.g, cat: v }); });
$('#fS').addEventListener('change', () => { S.sort = $('#fS').value; renderShop(); });

/* ---------- product ---------- */
function renderProduct() {
  const p = byId(S.pid); S.who = window.MODELS.find(m => m.g === p.g).id; S.userFile = null; S.mode = 'rent';
  $('#pdCrumbC').textContent = catLabel(p.g, p.cat); $('#pdCrumbC').dataset.go = `shop-${p.g}-${p.cat}`; $('#pdCrumbN').textContent = p.name;
  $('#pdCat').textContent = `${gName(p.g)} · ${catLabel(p.g, p.cat)}`; $('#pdName').textContent = p.name; $('#pdFab').textContent = p.fab;
  $('#pdRent').textContent = inr(p.rent); $('#pdBuy').textContent = inr(p.buy); $('#pdDep').textContent = inr(dep(p));
  $('#pdDesc').textContent = `${p.fab}. Available to rent for 3 days or to buy. Every piece is dry-cleaned, steamed and fitted to you at your trial.`;
  $('#pdFav').setAttribute('aria-pressed', favs.includes(p.id));
  pdMedia(p, 'photo'); pdSizes(p); pdMode();
  const ms = window.MODELS.filter(m => m.g === p.g);
  $('#aiWho').innerHTML = ms.map(m => `<button type="button" data-who="${m.id}" aria-pressed="${m.id === S.who}">${img(m.img, 300, m.label)}<span>${m.label}</span></button>`).join('') + `<label>Upload your full-length photo<input type="file" accept="image/jpeg,image/png,image/webp" id="aiFile"></label>`;
  $('#aiNote').textContent = 'Pick a model or upload your photo. About a minute.';
  $('#related').innerHTML = P.filter(x => x.g === p.g && x.cat === p.cat && x.id !== p.id).slice(0, 4).map(card).join(''); reveal('#related');
}
function pdMedia(p, mode, result) {
  const th = [['photo', p.img, 'Outfit']];
  if (result) th.push(['ai', result, 'AI']);
  $('#pdThumbs').innerHTML = th.map(([k, src]) => `<button type="button" data-th="${k}" aria-pressed="${k === mode}">${src.startsWith('http') ? `<img src="${src}" alt="">` : img(src, 160, '')}${k === 'ai' ? '<i class="spark"></i>' : ''}</button>`).join('');
  if (mode === 'ai' && result) {
    const person = S.userFileURL || U(window.MODELS.find(m => m.id === S.who).img, 900);
    $('#pdMain').innerHTML = `<div class="ba"><img class="ba-a" src="${person}" alt="Before"><div class="ba-b"><img src="${result}" alt="${esc(p.name)} on the person, made by AI"></div><input type="range" min="0" max="100" value="45" aria-label="Compare before and after"><span class="ba-l">Before</span><span class="ba-r">AI result</span></div>`;
    baInit($('#pdMain .ba'));
  } else $('#pdMain').innerHTML = img(p.img, 1100, p.name, 'loading="eager"');
  $('#pdThumbs').onclick = e => { const b = e.target.closest('[data-th]'); if (b) pdMedia(p, b.dataset.th, result); };
}
function pdSizes(p) { const sz = p.g === 'w' ? ['XS', 'S', 'M', 'L', 'XL', 'XXL'] : ['S', 'M', 'L', 'XL', 'XXL', '3XL']; S.size[p.id] = S.size[p.id] || 'M'; $('#pdSz').innerHTML = sz.map(s => `<button type="button" data-s="${s}" aria-pressed="${s === S.size[p.id]}">${s}</button>`).join(''); pdWa(p); }
function pdMode() { const p = byId(S.pid); $$('.price-sw button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === S.mode)); $('#pdAdd').textContent = S.mode === 'rent' ? `Rent for ${inr(p.rent)}` : `Buy for ${inr(p.buy)}`; pdWa(p); }
function pdWa(p) { $('#pdWa').href = `https://wa.me/${SHOP.phone}?text=${encodeURIComponent(`Hello ${SHOP.name}, is "${p.name}" available in size ${S.size[p.id] || 'M'}? I'd like to ${S.mode} it.`)}`; }
$('#pdSz').addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; S.size[S.pid] = b.dataset.s; pdSizes(byId(S.pid)); });
$$('.price-sw button').forEach(b => b.addEventListener('click', () => { S.mode = b.dataset.m; pdMode(); }));
$('#pdAdd').addEventListener('click', () => addToBag(byId(S.pid), S.mode, S.size[S.pid] || 'M', $('#pdMain')));
$('#pdFav').addEventListener('click', () => { const id = S.pid; favs = favs.includes(id) ? favs.filter(x => x !== id) : [...favs, id]; save('aarani-favs', favs); $('#pdFav').setAttribute('aria-pressed', favs.includes(id)); toast(favs.includes(id) ? 'Saved to your wishlist' : 'Removed from wishlist'); });
$('#sizeHelp').addEventListener('click', () => { $('#sizeModal').classList.add('on'); $('#scrim').classList.add('on'); });
$('#aiWho').addEventListener('click', e => { const b = e.target.closest('[data-who]'); if (!b) return; S.who = b.dataset.who; S.userFile = null; S.userFileURL = null; $$('#aiWho [data-who]').forEach(x => x.setAttribute('aria-pressed', x === b)); $('#aiWho label').firstChild.textContent = 'Upload your full-length photo'; });
$('#aiWho').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; if (!f) return; S.userFile = f; S.userFileURL = URL.createObjectURL(f); S.who = null; $$('#aiWho [data-who]').forEach(x => x.setAttribute('aria-pressed', 'false')); const l = $('#aiWho label'); l.setAttribute('aria-pressed', 'true'); l.firstChild.textContent = 'Your photo is ready'; });
$('#aiGo').addEventListener('click', async () => {
  const p = byId(S.pid), btn = $('#aiGo'), note = $('#aiNote'); btn.disabled = true;
  const person = S.userFileURL || U(window.MODELS.find(m => m.id === S.who).img, 900);
  $('#pdMain').innerHTML = `<div class="res-load" style="position:absolute;inset:0"><div class="scan"></div><img src="${person}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.35"><b>Dressing the model…</b><div class="bar"><i></i></div><small>0 s</small></div>`;
  const bar = $('#pdMain .bar i'), sm = $('#pdMain small'); let t = 0; const iv = setInterval(() => { t++; bar.style.width = Math.min(95, t * 1.6) + '%'; sm.textContent = t + ' s'; }, 1000);
  note.textContent = 'The AI is fitting the outfit. This takes about a minute.';
  try {
    const url = await aiTryOn({ file: S.userFile, personId: S.userFile ? null : window.MODELS.find(m => m.id === S.who).img, product: p });
    hist = [{ pid: p.id, url, t: Date.now() }, ...hist].slice(0, 12); save('aarani-ai', hist);
    pdMedia(p, 'ai', url); note.textContent = 'Drag the slider to compare. Tap Outfit to see the original photo.';
  } catch (e) { pdMedia(p, 'photo'); note.textContent = e.message; toast('AI try-on could not finish'); }
  finally { clearInterval(iv); btn.disabled = false; }
});

/* ---------- AI studio ---------- */
function renderStudio() {
  if (S.tpid && byId(S.tpid)) S.tg = byId(S.tpid).g;
  $$('#sG button').forEach(b => b.setAttribute('aria-pressed', b.dataset.g === S.tg));
  $('#samples').innerHTML = window.MODELS.map(m => `<button type="button" data-sm="${m.id}" aria-pressed="${S.tperson === m.id}" aria-label="${m.label}">${img(m.img, 240, m.label)}</button>`).join('');
  $('#sPick').innerHTML = P.filter(p => p.g === S.tg).map(p => `<button type="button" data-tp="${p.id}" aria-pressed="${p.id === S.tpid}">${img(p.img, 300, p.name)}<span>${esc(p.name)}</span></button>`).join('');
  renderHist(); studioReady();
}
function studioReady() { const ok = (S.userFile || S.tperson) && S.tpid; $('#sGo').disabled = !ok; $('#sMsg').textContent = ok ? `Ready: ${byId(S.tpid).name}` : !S.tpid ? 'Choose an outfit.' : 'Add your full-length photo or pick a sample model.'; }
function renderHist() { $('#history').innerHTML = hist.length ? hist.slice(0, 8).map((h, i) => `<button type="button" data-h="${i}" aria-label="Earlier AI picture"><img src="${h.url}" alt=""></button>`).join('') : ''; }
$('#sG').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b) { S.tg = b.dataset.g; S.tpid = null; renderStudio(); } });
$('#sPick').addEventListener('click', e => { const b = e.target.closest('[data-tp]'); if (!b) return; S.tpid = b.dataset.tp; $$('#sPick button').forEach(x => x.setAttribute('aria-pressed', x === b)); studioReady(); });
$('#samples').addEventListener('click', e => { const b = e.target.closest('[data-sm]'); if (!b) return; const m = window.MODELS.find(x => x.id === b.dataset.sm); S.tperson = m.id; S.userFile = null; $$('#samples button').forEach(x => x.setAttribute('aria-pressed', x === b)); $('#pPrev').src = U(m.img, 700); $('#pPrev').hidden = false; $('#dropIn').hidden = true; if (!S.tpid || byId(S.tpid).g !== m.g) { S.tg = m.g; renderStudio(); } studioReady(); });
function setUser(f) { if (!f || !/^image\//.test(f.type)) return; if (f.size > 15 * 1024 * 1024) { toast('Please use a photo under 15 MB'); return; } S.userFile = f; S.tperson = null; S.userFileURL = URL.createObjectURL(f); $('#pPrev').src = S.userFileURL; $('#pPrev').hidden = false; $('#dropIn').hidden = true; $$('#samples button').forEach(x => x.setAttribute('aria-pressed', 'false')); studioReady(); }
$('#pFile').addEventListener('change', e => setUser(e.target.files[0]));
const drop = $('#drop');
['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('drag'); }));
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('drag'); if (t === 'drop') setUser(e.dataTransfer.files[0]); }));
const LOAD = ['Uploading your photo…', 'Reading your pose…', 'Fitting the fabric to you…', 'Matching light and shadow…', 'Warming up the fitting room, the first try-on takes up to a minute…', 'Adding the finishing touches…'];
$('#sGo').addEventListener('click', async () => {
  const p = byId(S.tpid); if (!p) return;
  const before = S.userFile ? S.userFileURL : U(window.MODELS.find(m => m.id === S.tperson).img, 900);
  $('#resEmpty').hidden = true; $('#resBA').hidden = true; $('#resLoad').hidden = false; $('#resActs').hidden = true; $('#sGo').disabled = true; $('#sMsg').textContent = 'Working on it. Keep this page open.';
  let t = 0; const iv = setInterval(() => { t++; $('#loadS').textContent = t + ' s'; $('#loadBar').style.width = Math.min(95, t * 1.5) + '%'; $('#loadT').textContent = LOAD[Math.min(LOAD.length - 1, Math.floor(t / 12))]; }, 1000);
  try {
    const url = await aiTryOn({ file: S.userFile, personId: S.userFile ? null : window.MODELS.find(m => m.id === S.tperson).img, product: p });
    const ba = $('#resBA'); ba.querySelector('.ba-a').src = before; ba.querySelector('.ba-b img').src = url; ba.hidden = false; baInit(ba);
    $('#resDl').href = url; $('#resActs').hidden = false; $('#sMsg').textContent = 'Drag the slider to compare.';
    hist = [{ pid: p.id, url, t: Date.now() }, ...hist].slice(0, 12); save('aarani-ai', hist); renderHist();
    if (G && !reduce) G.from(ba, { clipPath: 'inset(0 0 100% 0)', duration: 1.1, ease: 'power3.inOut' });
  } catch (e) { $('#resEmpty').hidden = false; $('#sMsg').textContent = e.message; toast('AI try-on could not finish'); }
  finally { clearInterval(iv); $('#resLoad').hidden = true; studioReady(); }
});
$('#resAdd').addEventListener('click', () => addToBag(byId(S.tpid), 'rent', 'M', $('#resBA')));
$('#history').addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (!b) return; const h = hist[+b.dataset.h]; window.open(h.url, '_blank', 'noopener'); });

/* ---------- bag & checkout ---------- */
function addToBag(p, mode, size, fromEl) {
  bag.push({ id: p.id, mode, size }); saveBag(); toast(`${p.name} added to your bag`);
  if (G && !reduce && fromEl) { const a = fromEl.getBoundingClientRect(), b = $('#bagBtn').getBoundingClientRect(); const f = document.createElement('div'); f.className = 'fly'; f.style.cssText = `left:${a.left + a.width * .3}px;top:${a.top + a.height * .2}px;width:${Math.min(160, a.width * .4)}px;height:${Math.min(210, a.height * .5)}px`; f.innerHTML = img(p.img, 300, ''); document.body.appendChild(f); G.to(f, { left: b.left, top: b.top, width: 40, height: 40, borderRadius: 20, duration: .8, ease: 'power3.inOut', onComplete: () => { f.remove(); G.fromTo('#bagBtn', { scale: 1.35 }, { scale: 1, duration: .5, ease: 'back.out(3)' }); } }); }
}
function openBag() { renderBag(); $('#bag').classList.add('on'); $('#scrim').classList.add('on'); }
function closeAll() { $('#bag').classList.remove('on'); $('#scrim').classList.remove('on'); $$('.modal').forEach(m => m.classList.remove('on')); }
$('#bagBtn').addEventListener('click', openBag); $('#bagX').addEventListener('click', closeAll); $('#scrim').addEventListener('click', closeAll);
document.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeAll(); });
addEventListener('keydown', e => { if (e.key === 'Escape') closeAll(); });
function renderBag() {
  const bd = $('#bagBd');
  if (!bag.length) { bd.innerHTML = `<div class="empty"><p>Your bag is empty.</p><div class="row" style="justify-content:center"><button class="btn" type="button" data-go="shop-w">Shop women</button><button class="btn line" type="button" data-go="shop-m">Shop men</button></div></div>`; return; }
  const sum = m => bag.filter(b => b.mode === m).reduce((s, b) => s + byId(b.id)[m], 0), dp = bag.filter(b => b.mode === 'rent').reduce((s, b) => s + dep(byId(b.id)), 0);
  bd.innerHTML = bag.map((b, i) => { const p = byId(b.id); return `<div class="bi"><span class="t">${img(p.img, 200, '')}</span><div><b>${esc(p.name)}</b><span>${b.mode === 'rent' ? 'Rent, 3 days' : 'Buy'} · size ${esc(b.size)}</span></div><div class="amt">${inr(p[b.mode])}<button type="button" data-rm="${i}">Remove</button></div></div>`; }).join('') +
  `<div class="tot"><span>Rentals</span><span>${inr(sum('rent'))}</span><span>Purchases</span><span>${inr(sum('buy'))}</span><span>Refundable deposit</span><span>${inr(dp)}</span><span class="g">Due at your trial</span><span class="g">${inr(sum('rent') + sum('buy') + dp)}</span></div>
  <form id="co"><label class="f">Your name<input id="cN" required maxlength="120" autocomplete="name"></label><label class="f">WhatsApp number<input id="cP" required inputmode="tel" maxlength="20" autocomplete="tel"></label><label class="f">Event date<input id="cD" type="date" required></label><label class="f">Trial<select id="cM"><option>At the boutique, then pick up</option><option>At the boutique, then home delivery</option></select></label><button class="btn wide" type="submit">Book my trial</button></form><div id="coOk"></div>`;
  $('#co').addEventListener('submit', async e => {
    e.preventDefault(); const btn = e.target.querySelector('button'); btn.disabled = true;
    const items = bag.map(b => ({ id: b.id, name: byId(b.id).name, mode: b.mode, size: b.size }));
    const msg = `Hello ${SHOP.name}, I'm ${$('#cN').value}. I'd like a trial for my event on ${$('#cD').value}:\n${items.map(i => `• ${i.name} (${i.mode}, size ${i.size})`).join('\n')}\nTrial: ${$('#cM').value}. WhatsApp: ${$('#cP').value}`;
    let saved = true; try { await rest('fitting_requests', { name: $('#cN').value.trim(), phone: $('#cP').value.trim(), event_date: $('#cD').value, preference: $('#cM').value, items }); } catch (x) { saved = false; }
    $('#coOk').innerHTML = `<div class="ok"><b>${saved ? 'Your trial request is booked.' : 'Almost done.'}</b><p class="tiny" style="margin-top:6px">${saved ? 'The boutique has your request. Send it on WhatsApp too for a faster reply.' : 'We could not save your request online. Please send it on WhatsApp.'}</p><a class="btn wide" style="margin-top:12px" target="_blank" rel="noopener" href="https://wa.me/${SHOP.phone}?text=${encodeURIComponent(msg)}">Send on WhatsApp</a></div>`;
    btn.disabled = false;
  });
}
$('#bagBd').addEventListener('click', e => { const r = e.target.closest('[data-rm]'); if (r) { bag.splice(+r.dataset.rm, 1); saveBag(); renderBag(); } if (e.target.closest('[data-go]')) closeAll(); });

/* ---------- static ---------- */
$('#vAddr').textContent = SHOP.address; $('#vPh').textContent = SHOP.phoneShow; $('#vHr').textContent = SHOP.hours;
$('#fAddr').textContent = SHOP.address; $('#fPh').textContent = SHOP.phoneShow;
$('#vWa').href = `https://wa.me/${SHOP.phone}?text=${encodeURIComponent(`Hello ${SHOP.name}, I'd like to book a trial.`)}`;
const seen = new Map(); P.forEach(p => { if (!seen.has(p.by)) seen.set(p.by, p.page); });
$('#credits').innerHTML = 'Photography from <a href="https://unsplash.com" target="_blank" rel="noopener">Unsplash</a> (' + [...seen].map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${esc(n)}</a>`).join(', ') + '). Runway video from <a href="https://mixkit.co" target="_blank" rel="noopener">Mixkit</a>. AI try-on by IDM-VTON on Hugging Face. Sample brand, prices and contact details for this demo.';

saveBag(); renderHome(); show(parse(location.hash.slice(1)), false);
})();
