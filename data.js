/* Aarani catalogue. Photos: Unsplash (free licence), credited in the footer.
   To use the boutique's own photos, upload them and set `img` to the full https URL. */
window.U = (id, w = 900) => id.startsWith('http') ? id : `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=75`;
/* exact URL the AI try-on uses for a photo; keep it stable so results are cached */
window.TRY = id => id.startsWith('http') ? id : `https://images.unsplash.com/${id}?auto=format&fit=crop&w=768&q=80`;

window.BACKEND = {
  url: 'https://dyebqusoqifnfdsbhrci.supabase.co',
  key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImR5ZWJxdXNvcWlmbmZkc2JocmNpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4MTgzMzcsImV4cCI6MjExMjM5NDMzN30.isxn4JczTMGXpkiCt4kwstpdtjc8wFO6DMh816OsudM'
};

window.CATS = [
  ['w', 'traditional', 'Sarees & lehengas'], ['w', 'gowns', 'Wedding gowns'], ['w', 'modern', 'Kurta sets & co-ords'], ['w', 'party', 'Party wear'],
  ['m', 'traditional', 'Sherwanis & kurtas'], ['m', 'casual', 'Shirts & casual'], ['m', 'party', 'Suits & tuxedos']
];

const p = (id, g, cat, name, fab, rent, buy, img, by, page, tags = []) => ({ id, g, cat, name, fab, rent, buy, img, by, page, tags });
window.PRODUCTS = [
  p('w01', 'w', 'traditional', 'Temple Kanjivaram silk saree', 'Pure mulberry silk, contrast zari border', 2499, 18500, 'photo-1641699862936-be9f49b1c38d', 'Bella Pon Fruitsia', 'https://unsplash.com/photos/wcgCFUi_Zws', ['bridal', 'bestseller']),
  p('w05', 'w', 'traditional', 'Maroon velvet bridal lehenga', 'Velvet with zardosi, net dupatta', 6999, 52000, 'photo-1795846029720-ccb5db6d824b', 'Royal Photography', 'https://unsplash.com/photos/b1bcbo3aFTM', ['bridal', 'new']),
  p('w02', 'w', 'traditional', 'Rose and onyx silk saree', 'Soft silk, woven pallu', 1999, 14500, 'photo-1742287724816-4a8a1cc7ad5c', 'Himanshu Dewangan', 'https://unsplash.com/photos/jFyEr_5d_7A'),
  p('w06', 'w', 'traditional', 'Vermilion bridal lehenga', 'Raw silk with gota work', 6499, 48000, 'photo-1722952908681-944d47e45853', 'ARTO SURAJ', 'https://unsplash.com/photos/OsGg5pDBM9Y', ['bridal']),
  p('w03', 'w', 'traditional', 'Ivory kasavu saree, ruby blouse', 'Kerala cotton silk, kasavu border', 1799, 12900, 'photo-1787753650891-c6e2625071df', 'Uday Ahir', 'https://unsplash.com/photos/ap0-OFrcDFU', ['new']),
  p('w07', 'w', 'traditional', 'Red and gold zardosi lehenga', 'Silk lehenga with hand zardosi', 5999, 44000, 'photo-1732508529169-8f825220e13a', 'ARTO SURAJ', 'https://unsplash.com/photos/XraWbIxkHNA', ['bridal']),
  p('w04', 'w', 'traditional', 'Golden-hour soft silk saree', 'Soft silk with temple border', 1899, 13500, 'photo-1778148046511-27141f5f01ae', 'Dhruv Vishwakarma', 'https://unsplash.com/photos/Tz1MpLB9xtE'),
  p('w08', 'w', 'traditional', 'Bridal red Banarasi saree', 'Banarasi katan silk', 3499, 26000, 'photo-1595231712612-754e8fe9d29b', 'Dollar Gill', 'https://unsplash.com/photos/mb-qgRDcz-s', ['bridal']),
  p('w09', 'w', 'traditional', 'Heirloom bridal ensemble', 'Silk lehenga with bridal jewellery', 5499, 39000, 'photo-1742891603547-950f510710d7', 'Rohit Dey', 'https://unsplash.com/photos/pRpz3dTl3NA', ['bridal']),
  p('w10', 'w', 'traditional', 'Marigold anarkali', 'Georgette anarkali, mirror work', 2299, 11900, 'photo-1525373761544-a828e4bb1674', 'Raju GPK', 'https://unsplash.com/photos/IztW-EiTHJg'),
  p('w11', 'w', 'traditional', 'Monochrome silk saree', 'Silk cotton, black border', 1599, 9800, 'photo-1572470176170-98fa8abcb741', 'Srinivas JD', 'https://unsplash.com/photos/hj50WxMqPVg'),
  p('g01', 'w', 'gowns', 'Ivory lace sweetheart gown', 'Corded lace, sweetheart neckline', 4999, 36000, 'photo-1540459920617-415d62f1f76b', 'Unsplash contributor', 'https://unsplash.com/photos/pHA6KL_HpoE', ['new', 'hanger']),
  p('g02', 'w', 'gowns', 'Chantilly lace wedding gown', 'French lace with chapel train', 5999, 42000, 'photo-1774660810310-5023390fe028', 'Unsplash contributor', 'https://unsplash.com/photos/vqykG3tH_Wo', ['hanger']),
  p('g03', 'w', 'gowns', 'Strapless lace ball gown', 'Lace bodice, tulle skirt', 5499, 39000, 'photo-1791483829787-8abad9c229c0', 'Unsplash contributor', 'https://unsplash.com/photos/CjLUsmyPc1Y', ['hanger']),
  p('g04', 'w', 'gowns', 'Golden-rod bridal gown', 'Satin and lace, cathedral veil', 6499, 46000, 'photo-1750178943276-070eb3e6e5da', 'Unsplash contributor', 'https://unsplash.com/photos/c2GcluQzikk', ['hanger', 'bestseller']),
  p('g05', 'w', 'gowns', 'Classic white wedding gown', 'Mikado satin, A-line', 4499, 32000, 'photo-1708134127433-7a9b4c4f7710', 'Unsplash contributor', 'https://unsplash.com/photos/WHJ8P3fjR84', ['hanger']),
  p('g06', 'w', 'gowns', 'Floral lace midi dress', 'Guipure lace, sleeveless', 1499, 8900, 'photo-1591221662157-6f62de5508eb', 'Unsplash contributor', 'https://unsplash.com/photos/B_P6nONZk58', ['hanger']),
  p('g07', 'w', 'gowns', 'Garden reception dress', 'Embroidered tulle, flared', 1999, 11500, 'photo-1668996415041-8a6a1602a3a7', 'Unsplash contributor', 'https://unsplash.com/photos/H-ekR_aPm1M', ['hanger', 'new']),
  p('w12', 'w', 'modern', 'Lilac floral suit set', 'Cotton suit, chiffon dupatta', 999, 5400, 'photo-1743229995753-69be4b438204', 'Naseebo', 'https://unsplash.com/photos/LQ_ro5OjyEs', ['bestseller']),
  p('w14', 'w', 'modern', 'Indigo cotton co-ord', 'Breathable cotton, relaxed fit', 899, 4600, 'photo-1766043071222-b71e52ddcc8f', 'IMANA', 'https://unsplash.com/photos/9lS5Bvr2T3g', ['new']),
  p('w13', 'w', 'modern', 'Pink block-print kurta set', 'Hand block-printed cotton', 799, 3900, 'photo-1741847639057-b51a25d42892', 'Shahenaz India', 'https://unsplash.com/photos/kN3tHdXDDrs'),
  p('w15', 'w', 'modern', 'Patterned tunic and wide-leg set', 'Rayon crepe co-ord', 899, 4800, 'photo-1769063382663-ec2414702d3a', 'IMANA', 'https://unsplash.com/photos/8G-IqIGkMTc'),
  p('w16', 'w', 'modern', 'Printed tunic co-ord', 'Soft modal co-ord', 849, 4400, 'photo-1769063382750-a025d7ad6d5f', 'IMANA', 'https://unsplash.com/photos/IQ7HcMh6ePA'),
  p('w17', 'w', 'modern', 'Festive print kurta', 'Cotton kurta, straight pants', 749, 3600, 'photo-1769063382706-8156b3b33eac', 'IMANA', 'https://unsplash.com/photos/P9g4Wb6z5ZE'),
  p('w18', 'w', 'modern', 'Digital print silk saree', 'Printed art silk, light drape', 1299, 7900, 'photo-1692992193981-d3d92fabd9cb', 'Horitoki', 'https://unsplash.com/photos/dCuCMZ9XnHg'),
  p('g08', 'w', 'modern', 'Blue floral day dress', 'Viscose, tiered hem', 699, 3400, 'photo-1760097679488-f808c6aca11d', 'Unsplash contributor', 'https://unsplash.com/photos/2EKY6Nrm6cQ', ['hanger']),
  p('w19', 'w', 'party', 'Scarlet glitter evening gown', 'Glitter tulle, ruffled sleeves', 3499, 22000, 'photo-1765870973762-8652782b67ac', 'Fotografía Editorial', 'https://unsplash.com/photos/H2-3Jw-Nv3U', ['new']),
  p('w20', 'w', 'party', 'Midnight sequin dress', 'Hand-sewn sequins on mesh', 2799, 17500, 'photo-1794731411562-1433d90c12a5', 'vivek', 'https://unsplash.com/photos/9u-1P8SqLcw'),
  p('w22', 'w', 'party', 'Ruby one-shoulder sequin gown', 'Sequin sheath, side slit', 2999, 19500, 'photo-1678862507513-fbda8f2bf547', 'WedMaid Dresses', 'https://unsplash.com/photos/soTajwiIudo', ['hanger', 'bestseller']),
  p('w21', 'w', 'party', 'Bronze sequin slip dress', 'Sequin slip, bias cut', 2499, 15500, 'photo-1794731410144-fafd14c6aed1', 'vivek', 'https://unsplash.com/photos/yApZh7AWV1c'),
  p('w23', 'w', 'party', 'Emerald satin dress', 'Duchess satin midi', 1999, 11900, 'photo-1733682631362-5936ee967df3', 'vivek', 'https://unsplash.com/photos/994gl1DFui4'),
  p('w24', 'w', 'party', 'Scarlet tailored pantsuit', 'Crepe blazer and trousers', 1799, 10900, 'photo-1733683321694-458cefa326f7', 'vivek', 'https://unsplash.com/photos/sZZoXZsVeJg'),
  p('g09', 'w', 'party', 'White floral cocktail dress', 'Printed chiffon, fitted waist', 1299, 7400, 'photo-1544586947-3e09d1a036f1', 'Unsplash contributor', 'https://unsplash.com/photos/TaJQaxEkpq0', ['hanger']),
  p('m01', 'm', 'traditional', 'Ivory embroidered sherwani', 'Raw silk with threadwork, churidar', 4499, 32000, 'photo-1729347917808-e3e35a462fec', 'Yogesh Shinde', 'https://unsplash.com/photos/gXWVyFpRCRU', ['bestseller']),
  p('m02', 'm', 'traditional', 'Royal groom sherwani with safa', 'Brocade sherwani, safa and mala', 5999, 42000, 'photo-1755931450169-513db8303ccf', 'Royal Photography', 'https://unsplash.com/photos/S9cIv71NRuE', ['new']),
  p('m05', 'm', 'traditional', 'Sapphire sherwani', 'Silk blend, gold buttons', 3999, 28000, 'photo-1785613590152-63d713bc94b4', 'Unsplash contributor', 'https://unsplash.com/photos/4aTO4nORYgI'),
  p('m03', 'm', 'traditional', 'White threadwork sherwani', 'Cotton silk, red safa and stole', 3799, 26500, 'photo-1760080838961-4208536db385', 'Unsplash contributor', 'https://unsplash.com/photos/dF3nzZ8ZZK4', ['hanger']),
  p('m06', 'm', 'traditional', 'Groom ensemble', 'Sherwani with turban and stole', 4999, 36000, 'photo-1744804298516-991bf12847c8', 'Unsplash contributor', 'https://unsplash.com/photos/cUuWmT8G0MI'),
  p('m04', 'm', 'traditional', 'Cream silk sherwani', 'Silk, tone-on-tone work', 3499, 24000, 'photo-1783188223239-d27dbdd0b95a', 'Unsplash contributor', 'https://unsplash.com/photos/iiVy7LJvBnw', ['hanger']),
  p('m09', 'm', 'traditional', 'Pearl-trim sherwani', 'Embroidered, emerald mala', 4299, 30500, 'photo-1783188223691-8a233ee51cd8', 'Unsplash contributor', 'https://unsplash.com/photos/bPBxu6-blrU', ['hanger']),
  p('m07', 'm', 'traditional', 'Jade silk kurta with stole', 'Silk kurta, contrast stole', 1299, 6900, 'photo-1793701181913-020b4295df16', 'Wasiq Sheikh', 'https://unsplash.com/photos/WyfyUHAH39o', ['new']),
  p('m08', 'm', 'casual', 'White kurta pyjama', 'Cotton kurta pyjama', 699, 3200, 'photo-1600586635268-b3dd9be07ca5', 'Gursimrat Ganda', 'https://unsplash.com/photos/vKlY5TzTV1s'),
  p('m10', 'm', 'casual', 'Crisp shirt and tapered trousers', 'Poplin shirt, twill trousers', 699, 3800, 'photo-1686704223368-b54587d54a87', 'Ravi Sharma', 'https://unsplash.com/photos/O-mhRmNcfZw'),
  p('m11', 'm', 'casual', 'Classic white shirt', 'Oxford cotton, slim fit', 499, 2400, 'flagged/photo-1577996693134-e50d294a665f', 'Fayiz Musthafa', 'https://unsplash.com/photos/sMR__Unqh5A'),
  p('m12', 'm', 'casual', 'White mandarin-collar shirt', 'Linen blend, band collar', 599, 2900, 'photo-1712425718137-491250cfde88', 'ARTO SURAJ', 'https://unsplash.com/photos/a26KbF2Mz1I'),
  p('m17', 'm', 'casual', 'Oxford shirt on the rail', 'Cotton oxford, button-down', 449, 2200, 'photo-1605450081927-6b40c11c661f', 'Unsplash contributor', 'https://unsplash.com/photos/sYLP-Hitwkk', ['hanger']),
  p('m14', 'm', 'party', 'Black evening suit', 'Wool blend, peak lapel', 2499, 18500, 'photo-1681691188484-fbaee906c2cc', 'ARTO SURAJ', 'https://unsplash.com/photos/jYiv_b0bsmQ', ['bestseller']),
  p('m15', 'm', 'party', 'Classic tuxedo', 'Satin lapels, bow tie included', 2999, 24000, 'photo-1695857596080-a15b7d35c35b', 'vahik babakhanians', 'https://unsplash.com/photos/-SywAlEYZX8'),
  p('m13', 'm', 'party', 'Olive bandhgala with scarf', 'Textured suiting, silk scarf', 2199, 15500, 'photo-1793984386426-b89f9922ad87', 'Unsplash contributor', 'https://unsplash.com/photos/n-VfIwUhi9I', ['new']),
  p('m16', 'm', 'party', 'Charcoal two-piece suit', 'Italian-cut suiting', 1999, 14500, 'photo-1778692258270-bc0e80e975c0', 'Kamal Dharma Teja Dasari', 'https://unsplash.com/photos/zXR0fNWHDDQ')
];

/* sample people for "see it on a model like you" (full-length, front facing) */
window.MODELS = [
  { id: 'fw1', g: 'w', label: 'Model A', img: 'photo-1769063382663-ec2414702d3a' },
  { id: 'fw2', g: 'w', label: 'Model B', img: 'photo-1766043071222-b71e52ddcc8f' },
  { id: 'fm1', g: 'm', label: 'Model C', img: 'photo-1686704223368-b54587d54a87' },
  { id: 'fm2', g: 'm', label: 'Model D', img: 'flagged/photo-1577996693134-e50d294a665f' }
];
/* real AI results shown on the home page (cached in the backend) */
window.DEMOS = [
  { person: 'photo-1686704223368-b54587d54a87', garment: 'm07', label: 'Shirt to silk kurta' },
  { person: 'photo-1769063382663-ec2414702d3a', garment: 'w12', label: 'Co-ord to floral suit' },
  { person: 'flagged/photo-1577996693134-e50d294a665f', garment: 'm14', label: 'Shirt to evening suit' }
];

window.MEDIA = {
  heroVideo: 'https://assets.mixkit.co/videos/52270/52270-720.mp4',
  heroPoster: 'https://assets.mixkit.co/videos/52270/52270-thumb-720-0.jpg',
  rack: 'photo-1773218373348-34db6bb11662',
  window: 'photo-1761549924624-6a00e5dfabb7',
  couple: 'photo-1756376748107-12c98ec6b969',
  couple2: 'photo-1795846030191-4c0f027165db'
};

window.SHOP = { name: 'Aarani', phone: '919876543210', phoneShow: '+91 98765 43210', address: '12 Temple Car Street, Mylapore, Chennai 600004', hours: '10:00 am to 8:30 pm, every day', map: 'Mylapore, Chennai' };
