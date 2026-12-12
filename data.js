/* Aarani Boutique catalogue and site content.
   Photography: AI-generated studio imagery in assets/gen/, plus free-licence saree photographs from Unsplash
   (credited per product in `credit`, and in the footer). Admin uploads arrive as full URLs. */
window.SITE = 'https://mugunth01.github.io/aarani-boutique/';
const ABS = /^(https?:|data:|blob:)/;
window.IMG = (name) => ABS.test(name) ? name : `assets/gen/${name}.webp`;
/* absolute, stable URL the AI backend downloads (also the cache key for sample models) */
window.TRY = (name) => ABS.test(name) ? name : `${window.SITE}assets/gen/${name}.webp`;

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
/* a saree photographed on a model (free Unsplash licence): no hanger cut-out, so the rail frames the photo */
const U = (id, col, name, fabric, colour, hex, rent, buy, tags, weave, url, who, photo) => ({ ...P(id, 'saree', col, name, fabric, colour, hex, rent, buy, tags, weave), img: url, photo: true, credit: { who, url: `https://unsplash.com/photos/${photo}` } });
window.PRODUCTS = [
  P('w-saree-aubergine', 'saree', 'wedding', 'Aubergine Kanjivaram Silk Saree', 'Pure mulberry silk, gold zari temple border', 'Aubergine', '#4b2440', 2999, 24500, ['bestseller'], 'Kanjivaram'),
  P('w-saree-emerald', 'saree', 'traditional', 'Emerald Peacock Kanjivaram', 'Pure silk, peacock zari border, mustard blouse', 'Emerald', '#1f5a3d', 2799, 22800, ['new'], 'Kanjivaram'),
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
  P('w-saree-temple', 'saree', 'wedding', 'Red Temple Border Kanjivaram', 'Bridal pure silk, gopuram border, zari checks', 'Kumkum red', '#a3171e', 3999, 34000, ['bridal', 'bestseller'], 'Kanjivaram'),
  P('w-saree-teal', 'saree', 'wedding', 'Teal Banarasi Brocade', 'Katan silk, gold floral jaal, brocade pallu', 'Teal', '#1f6f78', 2899, 23500, [], 'Banarasi'),
  P('w-saree-organza', 'saree', 'party', 'Blush Hand-Painted Organza', 'Organza, painted florals, scalloped border', 'Blush', '#eebcbf', 1999, 13900, ['new'], 'Organza'),
  P('w-saree-bandhani', 'saree', 'casual', 'Red Gujarati Bandhani', 'Georgette tie-dye, gota lace border', 'Red', '#c3262c', 1299, 7900, [], 'Bandhani'),
  P('w-saree-sequin', 'saree', 'party', 'Noir Sequin Party Saree', 'Georgette, all-over sequins, strappy blouse', 'Noir', '#1a1a20', 2299, 15900, ['new'], 'Sequin'),
  U('w-saree-seagreen', 'wedding', 'Sea-Green Temple Kanjivaram', 'Pure silk, gold zari body, matching elbow-sleeve blouse', 'Sea green', '#5f8f82', 3299, 27500, ['new', 'bridal'], 'Kanjivaram', 'https://images.unsplash.com/photo-1679006831648-7c9ea12e5807?w=1000&q=80&fm=jpg', 'Sabesh Photography', 'njVir8eVq1M'),
  U('w-saree-royalblue', 'traditional', 'Royal Blue Banarasi Katan', 'Katan silk, silver jaal, yellow and pink border', 'Royal blue', '#2f3a8f', 2499, 19500, [], 'Banarasi', 'https://images.unsplash.com/photo-1610189013429-a703f4b245cf?w=1000&q=80&fm=jpg', 'Bulbul Ahmed', 'v9nCfAKxxx4'),
  U('w-saree-ivoryrose', 'party', 'Ivory Rose Tissue Saree', 'Tissue silk, rose zari buttis, sleeved blouse', 'Ivory rose', '#ecd9c8', 1899, 13500, ['new'], 'Tissue', 'https://images.unsplash.com/photo-1609748340878-c690e3e4706b?w=1000&q=80&fm=jpg', 'Bulbul Ahmed', 'Z528f1BWM00'),
  U('w-saree-scarlet', 'party', 'Scarlet Georgette Saree', 'Georgette, woven border, black full-sleeve blouse', 'Scarlet', '#d0262b', 1499, 9900, [], 'Georgette', 'https://images.unsplash.com/photo-1646979200020-941e1deb2670?w=1000&q=80&fm=jpg', 'Anil Sharma', 'KFE22Lb6xHE'),
  U('w-saree-mono', 'casual', 'Monochrome Block-Print Saree', 'Mul cotton, hand block print, black blouse', 'Black and white', '#3a3838', 899, 5400, [], 'Cotton', 'https://images.unsplash.com/photo-1654764746106-452788e6aea7?w=1000&q=80&fm=jpg', 'Harsh Gupta', 'xJFEy6S0wV8'),
  U('w-saree-coral', 'wedding', 'Coral Silk with Magenta Blouse', 'Soft silk, gold butta, puff-sleeve magenta blouse', 'Coral', '#e0503c', 2999, 24000, ['bestseller'], 'Kanjivaram', 'https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?w=1000&q=80&fm=jpg', 'Sabesh Photography', 'Xqa_NWl4xEY'),
  U('w-saree-plum', 'traditional', 'Plum Tussar Zari Saree', 'Tussar silk, broad gold border, black blouse', 'Plum', '#4a2e5c', 1999, 14500, [], 'Tussar', 'https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=1000&q=80&fm=jpg', 'Bulbul Ahmed', 'xTrp1WOq2Do'),
  U('w-saree-noirpink', 'party', 'Noir Silk with Rani Pink Pallu', 'Handloom silk, temple border, rani pink pallu', 'Black and pink', '#2a1e24', 2199, 15900, ['new'], 'Handloom silk', 'https://images.unsplash.com/photo-1610030469839-f909584b43f1?w=1000&q=80&fm=jpg', 'Bulbul Ahmed', '1n74YwCkcKU'),
  U('w-saree-lime', 'casual', 'Lime Ombre Jamdani', 'Cotton jamdani, ombre lime to yellow', 'Lime', '#cfe08a', 1199, 7400, [], 'Jamdani', 'https://images.unsplash.com/photo-1609748341932-f0206c09412b?w=1000&q=80&fm=jpg', 'Bulbul Ahmed', '9rPam0CAYgM'),
  U('w-saree-violet', 'traditional', 'Violet Paisley Silk Saree', 'Soft silk, all-over paisley, pink border', 'Violet', '#4b2c86', 1899, 13900, [], 'Soft silk', 'https://images.unsplash.com/photo-1610189025857-f42fe6e8dd91?w=1000&q=80&fm=jpg', 'Bulbul Ahmed', 'AZz_MHYNzFA'),
  U('w-saree-ranipink', 'wedding', 'Rani Pink Bridal Silk', 'Pure silk, gold zari checks, magenta blouse', 'Rani pink', '#d6336c', 3499, 29500, ['bridal'], 'Kanjivaram', 'https://images.unsplash.com/photo-1619516388835-2b60acc4049e?w=1000&q=80&fm=jpg', 'Sabesh Photography', 'rjgFxE3eARQ'),
  U('w-saree-antique', 'wedding', 'Antique Gold Tissue Silk', 'Tissue silk, embroidered red blouse', 'Antique gold', '#b38a3c', 2799, 21500, [], 'Tissue', 'https://images.unsplash.com/photo-1716504628105-bd76d91e85f2?w=1000&q=80&fm=jpg', 'Ricky Shirke', 'UwgRBZQjs3U'),
  U('w-saree-dove', 'traditional', 'Dove Grey Mysore Silk', 'Mysore crepe silk, mustard zari border', 'Dove grey', '#a9a8a2', 1799, 12900, ['new'], 'Mysore silk', 'https://images.unsplash.com/photo-1615555896813-401d84a0d737?w=1000&q=80&fm=jpg', 'Sabesh Photography', 'TPwHjQy21O4'),
  U('w-saree-redgold', 'wedding', 'Red and Gold Banarasi', 'Katan silk, gold brocade, red blouse', 'Red', '#b3181f', 3199, 26500, ['bridal'], 'Banarasi', 'https://images.unsplash.com/photo-1705164454907-a04fe248f675?w=1000&q=80&fm=jpg', 'Debojyoti Dutta', 'eh_f52tFs5k'),
  U('w-saree-navyred', 'traditional', 'Navy Banarasi, Red Border', 'Banarasi silk, red and gold border', 'Navy', '#232a5c', 2299, 17500, [], 'Banarasi', 'https://images.unsplash.com/photo-1609748513078-9ff6232781c5?w=1000&q=80&fm=jpg', 'Bulbul Ahmed', '8yawVKD8xf4'),
  P('w-saree-patola', 'saree', 'wedding', 'Patan Double Ikat Patola', 'Silk double ikat, elephant and flower motifs', 'Red and green', '#9e2328', 4499, 42000, ['bridal'], 'Patola'),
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
  { id: 'party', img: 'hero-pavo-party', video: 'assets/gen/hero-pavo-party.mp4?v=1', videoM: 'assets/gen/hero-pavo-party.mp4?v=1', name: 'Party', title: ['After', 'Dark'],
    line: 'Velvet tuxedos and sequin gowns, cut for the spotlight.', cta: 'Explore the party edit', worn: ['m-suit-tux', 'w-gown-emerald'] }
];

window.SHOP = { name: 'Aarani Boutique', phone: '919360471562', phoneShow: '+91 93604 71562', email: 'contact@tefnotech.com', address: '12 Temple Car Street, Mylapore, Chennai 600004', hours: '10:00 am to 8:30 pm, every day' };
