/* Aarani Boutique catalogue and site content.
   Photography: AI-generated studio imagery (FLUX.1-schnell, Apache-2.0) in assets/gen/, made by modal/gen_images.py. */
window.SITE = 'https://mugunth01.github.io/aarani-boutique/';
window.IMG = (name) => `assets/gen/${name}.webp`;
/* absolute, stable URL the AI backend downloads (also the cache key for sample models) */
window.TRY = (name) => `${window.SITE}assets/gen/${name}.webp`;

window.BACKEND = {
  url: 'https://dyebqusoqifnfdsbhrci.supabase.co',
  key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImR5ZWJxdXNvcWlmbmZkc2JocmNpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4MTgzMzcsImV4cCI6MjExMjM5NDMzN30.isxn4JczTMGXpkiCt4kwstpdtjc8wFO6DMh816OsudM'
};

/* garment types: label, gender, AI category (one-pieces = the whole look changes, tops = upper body only) */
window.TYPES = {
  saree: { label: 'Sarees', one: 'Saree', g: 'w', vt: 'one-pieces' },
  lehenga: { label: 'Lehengas', one: 'Lehenga', g: 'w', vt: 'one-pieces' },
  gown: { label: 'Gowns', one: 'Gown', g: 'w', vt: 'one-pieces' },
  kurti: { label: 'Kurtis & Sets', one: 'Kurti', g: 'w', vt: 'one-pieces' },
  sherwani: { label: 'Sherwanis', one: 'Sherwani', g: 'm', vt: 'one-pieces' },
  kurta: { label: 'Kurtas', one: 'Kurta', g: 'm', vt: 'one-pieces' },
  suit: { label: 'Suits', one: 'Suit', g: 'm', vt: 'one-pieces' },
  casual: { label: 'Shirts & Casual', one: 'Casual', g: 'm', vt: 'one-pieces' }
};

/* collections used by the runway, the studio and the editorial */
window.COLLECTIONS = {
  wedding: { name: 'Wedding Collection', short: 'Wedding', line: 'Heirloom silks, zardozi and sherwanis for the muhurtham and every celebration after.', edit: 'edit-wedding' },
  casual: { name: 'Casual Collection', short: 'Casual', line: 'Linen, chikankari and block prints for everyday ease.', edit: 'edit-everyday' },
  party: { name: 'Party Collection', short: 'Party', line: 'Sequins, velvet and sharp tailoring for the evening.', edit: 'edit-party' },
  traditional: { name: 'Traditional Collection', short: 'Traditional', line: 'Kanjivaram, Banarasi and kasavu, woven the old way.', edit: 'edit-traditional' }
};

const P = (id, type, col, name, fabric, colour, hex, rent, buy, tags = [], weave = '') => ({ id, type, g: window.TYPES[type].g, col, name, fabric, colour, hex, rent, buy, img: id, tags, weave });
window.PRODUCTS = [
  P('w-saree-aubergine', 'saree', 'wedding', 'Aubergine Kanjivaram Silk Saree', 'Pure mulberry silk, gold zari temple border', 'Aubergine', '#4b2440', 2999, 24500, ['bestseller'], 'Kanjivaram'),
  P('w-saree-emerald', 'saree', 'traditional', 'Emerald Peacock Kanjivaram', 'Pure silk, peacock zari border, mustard blouse', 'Emerald', '#1f5a3d', 2799, 22800, ['new'], 'Kanjivaram'),
  P('w-saree-rani', 'saree', 'wedding', 'Rani Pink Banarasi Saree', 'Katan silk, silver zari buttis', 'Rani pink', '#c1386b', 2499, 19500, [], 'Banarasi'),
  P('w-saree-navy', 'saree', 'traditional', 'Midnight Navy Silk Saree', 'Soft silk, antique gold border', 'Navy', '#1d2747', 2199, 16900, [], 'Soft silk'),
  P('w-saree-mustard', 'saree', 'traditional', 'Mustard Chanderi Silk Saree', 'Chanderi silk, copper zari border', 'Mustard', '#c99a2e', 1699, 11900, ['new'], 'Chanderi'),
  P('w-saree-kasavu', 'saree', 'traditional', 'Ivory Kasavu Saree', 'Kerala cotton silk, gold kasavu, red blouse', 'Ivory', '#efe6d2', 1499, 9800, [], 'Kasavu'),
  P('w-lehenga-maroon', 'lehenga', 'wedding', 'Maroon Velvet Bridal Lehenga', 'Velvet with hand zardozi, embroidered net dupatta', 'Maroon', '#6b1626', 7499, 58000, ['bestseller', 'bridal']),
  P('w-lehenga-blush', 'lehenga', 'party', 'Blush Mirror-Work Lehenga', 'Georgette with mirror and sequin work', 'Blush', '#e2b3b3', 4999, 34000, ['new']),
  P('w-lehenga-champagne', 'lehenga', 'wedding', 'Champagne Tissue Lehenga', 'Tissue silk, pearl and sequin embroidery', 'Champagne', '#d6bd8f', 6499, 49000, ['bridal']),
  P('w-lehenga-royal', 'lehenga', 'wedding', 'Royal Blue Gota Lehenga', 'Raw silk with gota patti, pink dupatta', 'Royal blue', '#25408f', 5499, 41000),
  P('w-gown-emerald', 'gown', 'party', 'Emerald Sequin Gown', 'Sequinned georgette, fitted bodice', 'Emerald', '#0f5a46', 3999, 27500, ['bestseller']),
  P('w-gown-champagne', 'gown', 'party', 'Champagne Satin Drape Gown', 'Satin, one-shoulder drape', 'Champagne', '#d9c19a', 3499, 23900, ['new']),
  P('w-gown-black', 'gown', 'party', 'Noir Velvet Crystal Gown', 'Velvet, crystal neckline', 'Noir', '#16151a', 3799, 25900),
  P('w-gown-rose', 'gown', 'party', 'Dusty Rose Tulle Gown', 'Tulle with floral thread embroidery', 'Dusty rose', '#c99597', 3299, 21500),
  P('w-kurta-olive', 'kurti', 'casual', 'Olive Cotton Kurta Set', 'Cotton kurta, palazzo, printed dupatta', 'Olive', '#6f7149', 999, 4900, ['new']),
  P('w-kurta-chikan', 'kurti', 'casual', 'Ivory Chikankari Anarkali', 'Georgette with Lucknowi chikankari', 'Ivory', '#f1ebdf', 1499, 7900, ['bestseller']),
  P('w-kurta-terracotta', 'kurti', 'casual', 'Terracotta Block-Print Kurti', 'Hand block-printed cotton', 'Terracotta', '#b05a3c', 799, 3600),
  P('w-kurta-sage', 'kurti', 'casual', 'Sage Linen Co-ord Set', 'Linen kurta with wide-leg pants', 'Sage', '#a4ae93', 1199, 5800, ['new']),
  P('w-kurta-indigo', 'kurti', 'casual', 'Indigo Dabu Kurta Set', 'Hand block-printed cotton, white pants', 'Indigo', '#2f3d6b', 899, 4200),
  P('m-sherwani-ivory', 'sherwani', 'wedding', 'Ivory Zari Sherwani', 'Raw silk, gold thread embroidery, stole', 'Ivory', '#efe3cb', 5999, 42000, ['bestseller', 'bridal']),
  P('m-sherwani-navy', 'sherwani', 'wedding', 'Navy Velvet Sherwani', 'Velvet with antique gold buttons', 'Navy', '#1e2541', 5499, 38000),
  P('m-sherwani-champagne', 'sherwani', 'wedding', 'Champagne Pearl Sherwani', 'Silk, pearl detailing, safa included', 'Champagne', '#d8c29b', 6499, 46000, ['new', 'bridal']),
  P('m-sherwani-maroon', 'sherwani', 'wedding', 'Maroon Brocade Sherwani', 'Brocade with gold motifs', 'Maroon', '#5e1a24', 4999, 34000),
  P('m-kurta-olive', 'kurta', 'traditional', 'Olive Raw Silk Kurta', 'Raw silk kurta, white pyjama', 'Olive', '#6c6c45', 1299, 6900, ['new']),
  P('m-kurta-white', 'kurta', 'casual', 'White Chikankari Kurta Set', 'Cotton chikankari, white pyjama', 'White', '#f4f1ea', 999, 5200),
  P('m-kurta-jacket', 'kurta', 'traditional', 'Mustard Nehru Jacket Set', 'Silk Nehru jacket over ivory kurta', 'Mustard', '#c7952f', 1799, 9800, ['bestseller']),
  P('m-suit-tux', 'suit', 'party', 'Velvet Tuxedo', 'Velvet, satin peak lapels, bow tie', 'Black', '#121214', 3499, 26000, ['bestseller']),
  P('m-suit-charcoal', 'suit', 'party', 'Charcoal Three-Piece Suit', 'Italian wool blend', 'Charcoal', '#3c3f45', 2999, 21000),
  P('m-suit-bandhgala', 'suit', 'party', 'Midnight Bandhgala Suit', 'Suiting with Jodhpuri collar', 'Midnight', '#1b2340', 3299, 23500, ['new']),
  P('m-casual-linen', 'casual', 'casual', 'Linen Shirt & Chinos', 'Linen shirt, cotton chinos', 'White', '#f2efe7', 699, 3900, ['new']),
  P('m-casual-oxford', 'casual', 'casual', 'Sky Oxford & Navy Trousers', 'Oxford cotton, wool-blend trousers', 'Sky', '#9cc0de', 599, 3400),
  P('m-casual-overshirt', 'casual', 'casual', 'Olive Overshirt Set', 'Cotton twill overshirt, ecru trousers', 'Olive', '#5f6343', 799, 4400),
  P('w-saree-mango', 'saree', 'wedding', 'Mango Korvai Kanjivaram', 'Pure silk, gold mango motifs, magenta korvai pallu', 'Mango yellow', '#e0a526', 3199, 26500, ['new'], 'Kanjivaram'),
  P('w-saree-temple', 'saree', 'wedding', 'Red Temple Border Kanjivaram', 'Bridal pure silk, gopuram border, zari checks', 'Kumkum red', '#a3171e', 3999, 34000, ['bridal', 'bestseller'], 'Kanjivaram'),
  P('w-saree-teal', 'saree', 'wedding', 'Teal Banarasi Brocade', 'Katan silk, gold floral jaal, brocade pallu', 'Teal', '#1f6f78', 2899, 23500, [], 'Banarasi'),
  P('w-saree-organza', 'saree', 'party', 'Blush Hand-Painted Organza', 'Organza, painted florals, scalloped border', 'Blush', '#eebcbf', 1999, 13900, ['new'], 'Organza'),
  P('w-saree-ikat', 'saree', 'traditional', 'Indigo Pochampally Ikat', 'Silk, geometric double weave, red border', 'Indigo', '#283a6e', 1799, 12800, [], 'Ikat'),
  P('w-saree-paithani', 'saree', 'traditional', 'Purple Peacock Paithani', 'Silk, woven peacock and lotus pallu', 'Purple', '#5b2a6e', 3299, 27900, ['bestseller'], 'Paithani'),
  P('w-saree-bandhani', 'saree', 'casual', 'Red Gujarati Bandhani', 'Georgette tie-dye, gota lace border', 'Red', '#c3262c', 1299, 7900, [], 'Bandhani'),
  P('w-saree-chikankari', 'saree', 'casual', 'Ivory Chikankari Georgette', 'Georgette, Lucknowi thread work, mukaish', 'Ivory', '#f2ece0', 1699, 11500, ['new'], 'Chikankari'),
  P('w-saree-mysore', 'saree', 'traditional', 'Parrot Green Mysore Silk', 'Pure crepe silk, fine zari border', 'Parrot green', '#3f8f3a', 1499, 9900, [], 'Mysore silk'),
  P('w-saree-sequin', 'saree', 'party', 'Noir Sequin Party Saree', 'Georgette, all-over sequins, strappy blouse', 'Noir', '#1a1a20', 2299, 15900, ['new'], 'Sequin'),
  P('w-saree-tussar', 'saree', 'traditional', 'Madhubani Tussar Silk', 'Tussar silk, hand-painted Madhubani', 'Natural beige', '#d2b98f', 1899, 13500, [], 'Tussar'),
  P('w-saree-patola', 'saree', 'wedding', 'Patan Double Ikat Patola', 'Silk double ikat, elephant and flower motifs', 'Red and green', '#9e2328', 4499, 42000, ['bridal'], 'Patola'),
  P('w-saree-halfsaree', 'saree', 'traditional', 'Rani Pink Half Saree', 'Silk langa, mustard voni, zari border', 'Rani pink', '#c92c72', 2499, 17800, ['new'], 'Half saree'),
  P('w-saree-kota', 'saree', 'casual', 'Mint Kota Doria', 'Cotton Kota, zari checks, gota border', 'Mint', '#bfe0cc', 999, 5900, [], 'Kota'),
  P('w-lehenga-ivory', 'lehenga', 'wedding', 'Ivory Chikankari Lehenga', 'Georgette chikankari, mirror work, pastel dupatta', 'Ivory', '#efe7d6', 5999, 44000, ['new']),
  P('w-lehenga-emerald', 'lehenga', 'wedding', 'Emerald Velvet Zardozi Lehenga', 'Velvet, antique zardozi, tissue dupatta', 'Emerald', '#155a43', 6999, 52000, ['bridal']),
  P('w-lehenga-peach', 'lehenga', 'party', 'Peach Pearl Organza Lehenga', 'Organza florals, pearl embellishment', 'Peach', '#f3c1a6', 4499, 31000),
  P('w-gown-ruby', 'gown', 'party', 'Ruby Off-Shoulder Ball Gown', 'Duchess satin, off-shoulder', 'Ruby', '#9c1424', 3799, 26500, ['new']),
  P('w-gown-lavender', 'gown', 'party', 'Lavender Cape Gown', 'Chiffon cape, crystal belt', 'Lavender', '#b9a6d6', 3299, 22900),
  P('w-kurta-mustard', 'kurti', 'casual', 'Mustard Gota Anarkali', 'Cotton anarkali, gota patti, white dupatta', 'Mustard', '#d8a425', 1099, 5600),
  P('w-kurta-black', 'kurti', 'casual', 'Black Chanderi Block-Print Set', 'Chanderi kurta, gold block print, palazzo', 'Black', '#1d1b1e', 1199, 6200, ['new']),
  P('w-kurta-pink', 'kurti', 'party', 'Pink Mirror-Work Sharara Set', 'Mirror-work kurta, sharara, net dupatta', 'Pink', '#e07aa4', 1499, 8400),
  P('m-sherwani-emerald', 'sherwani', 'wedding', 'Emerald Zardozi Sherwani', 'Raw silk, gold zardozi, safa included', 'Emerald', '#17583f', 5999, 41000, ['new']),
  P('m-sherwani-black', 'sherwani', 'wedding', 'Black Velvet Silver Sherwani', 'Velvet, silver thread embroidery', 'Black', '#16151a', 5499, 37500),
  P('m-kurta-maroon', 'kurta', 'traditional', 'Maroon Silk Kurta & Dhoti', 'Silk kurta, ivory dhoti pants', 'Maroon', '#6a1a28', 1499, 7900),
  P('m-kurta-veshti', 'kurta', 'traditional', 'Silk Veshti & Angavastram Set', 'Silk veshti, zari border, silk shirt', 'White and gold', '#f3eee2', 1299, 6900, ['new']),
  P('m-suit-navy', 'suit', 'party', 'Navy Double-Breasted Suit', 'Wool blend, peak lapels', 'Navy', '#1d2a4a', 2999, 22000),
  P('m-suit-ivory', 'suit', 'party', 'Ivory Dinner Jacket', 'Ivory jacket, satin lapels, black trousers', 'Ivory', '#efe8da', 3299, 24500, ['new']),
  P('m-casual-denim', 'casual', 'casual', 'Denim Shirt & White Chinos', 'Chambray denim, cotton chinos', 'Denim blue', '#7aa0c8', 599, 3300),
  P('m-casual-polo', 'casual', 'casual', 'Navy Knit Polo Set', 'Knit polo, cotton trousers', 'Navy', '#22304f', 599, 3500)
];

/* sample people for the AI try-on (full-length, front facing, fitted clothes) */
window.MODELS = [
  { id: 'model-w1', g: 'w', label: 'Ananya' },
  { id: 'model-w2', g: 'w', label: 'Meera' },
  { id: 'model-m1', g: 'm', label: 'Arjun' },
  { id: 'model-m2', g: 'm', label: 'Karthik' }
];

/* runway scenes: video when generated (assets/gen/<id>.mp4), image otherwise */
window.RUNWAY = [
  { id: 'wedding', img: 'hero-wedding-1', video: 'assets/gen/hero-wedding.mp4', name: 'Wedding', title: ['Wedding', 'Elegance'],
    line: 'Zardozi lehengas, Kanjivaram silks and hand-finished sherwanis, fitted to you in Mylapore.', cta: 'Explore the wedding edit', worn: ['m-sherwani-ivory', 'w-lehenga-maroon'] },
  { id: 'casual', img: 'hero-casual-2', video: 'assets/gen/hero-casual.mp4', name: 'Casual', title: ['Everyday', 'Ease'],
    line: 'Linen, chikankari and soft cotton sets for long Chennai days.', cta: 'Explore the casual edit', worn: ['m-casual-linen', 'w-kurta-sage'] },
  { id: 'party', img: 'hero-party-1', video: 'assets/gen/hero-party.mp4', name: 'Party', title: ['After', 'Dark'],
    line: 'Velvet tuxedos and sequin gowns, cut for the spotlight.', cta: 'Explore the party edit', worn: ['m-suit-tux', 'w-gown-emerald'] }
];

window.SHOP = { name: 'Aarani Boutique', phone: '919876543210', phoneShow: '+91 98765 43210', address: '12 Temple Car Street, Mylapore, Chennai 600004', hours: '10:00 am to 8:30 pm, every day' };
