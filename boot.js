/* Aarani Boutique · boot
   Loads the live catalogue and content that the admin panel manages (Supabase), then starts the site.
   If the backend is slow or unreachable, the built-in catalogue in data.js is used instead. */
(() => {
  const B = window.BACKEND;
  const get = (path) => fetch(`${B.url}/rest/v1/${path}`, { headers: { apikey: B.key, Authorization: `Bearer ${B.key}` } })
    .then(r => r.ok ? r.json() : Promise.reject(r.status));
  const timeout = new Promise((_, no) => setTimeout(() => no('timeout'), 3500));
  const start = () => { const s = document.createElement('script'); s.src = 'app.js?v=' + (window.ASSET_V || ''); document.body.appendChild(s); };

  // defaults (used when offline): reels are the three runway films
  window.REELS = (window.RUNWAY || []).map(r => ({ title: { wedding: 'The wedding runway', casual: 'The daylight runway', party: 'The evening runway' }[r.id] || r.name, caption: r.line, video: r.video, poster: r.img }));
  window.OFFERS = window.OFFERS || []; window.REVIEWS = window.REVIEWS || []; window.FAQS = window.FAQS || []; window.GOOGLE = null; window.LIVE = false;

  Promise.race([Promise.all([
    get('products?select=*&active=eq.true&order=sort.asc,created_at.asc'),
    get('banners?select=*&active=eq.true&order=sort.asc'),
    get('reels?select=*&active=eq.true&order=sort.asc'),
    get('offers?select=*&order=sort.asc'),
    get('reviews?select=*&order=created_at.desc&limit=40'),
    get('faqs?select=*&active=eq.true&order=sort.asc'),
    get('settings?select=*')
  ]), timeout]).then(([products, banners, reels, offers, reviews, faqs, settings]) => {
    const T = window.TYPES, C = window.COLLECTIONS;
    const prods = products.filter(p => T[p.type]).map(p => ({
      id: p.id, type: p.type, g: T[p.type].g, col: C[p.col] ? p.col : 'traditional', name: p.name, fabric: p.fabric || '', colour: p.colour || '',
      hex: p.hex || '#c8b9a8', rent: p.rent, buy: p.buy, img: p.img, tags: p.tags || [], weave: p.weave || '', stock: p.stock, tryon: p.tryon !== false,
      photo: p.photo || /^https?:/.test(p.img), credit: p.credit, video: p.video
    }));
    if (prods.length) window.PRODUCTS = prods;
    const scenes = banners.filter(b => C[b.collection] && (b.img || b.video)).map(b => ({
      id: b.collection, img: b.img || (window.RUNWAY.find(r => r.id === b.collection) || window.RUNWAY[0]).img, video: b.video, videoM: b.video_m, focusX: b.focus_x ?? 50,
      name: b.name, title: b.title && b.title.length ? b.title : [b.name, ''], line: b.line || '', cta: b.cta || 'Explore the edit',
      worn: (b.worn || []).filter(id => prods.some(p => p.id === id))
    }));
    if (scenes.length) window.RUNWAY = scenes;
    window.REELS = reels.map(r => ({ title: r.title, caption: r.caption, video: r.video, poster: r.poster, instagram: r.instagram_url, product: r.product_id }));
    window.OFFERS = offers; window.REVIEWS = reviews; window.FAQS = faqs;
    const set = Object.fromEntries(settings.map(s => [s.key, s.value]));
    if (set.shop) Object.assign(window.SHOP, set.shop);
    window.GOOGLE = set.google || null; window.TAX = set.tax || { rate: 5, label: 'GST' };
    window.LIVE = true;
  }).catch(() => {}).finally(start);
})();
