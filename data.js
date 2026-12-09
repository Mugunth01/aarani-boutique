/* Catalogue. Photos: Unsplash (free licence), credited in the footer.
   To use the boutique's own photos, replace `img` with a file path such as "photos/w01.jpg". */
window.IMG = (id, w = 900) => id.startsWith('http') || id.startsWith('photos/') ? id : `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=72`;

window.CATS = {
  w: [['traditional', 'Traditional', 'Kanjivaram silks, bridal lehengas and anarkalis'],
      ['modern', 'Modern', 'Co-ords, kurta sets and easy prints'],
      ['party', 'Party wear', 'Sequins, satins and evening gowns']],
  m: [['traditional', 'Traditional', 'Sherwanis, kurtas and wedding sets'],
      ['casual', 'Casual', 'Shirts, kurta pyjamas and weekend wear'],
      ['party', 'Party wear', 'Suits, tuxedos and bandhgalas']]
};

window.PRODUCTS = [
  // Women · Traditional
  { id: 'w01', g: 'w', cat: 'traditional', name: 'Temple Kanjivaram silk saree', fab: 'Pure mulberry silk with a contrast zari border', rent: 2499, buy: 18500, img: 'photo-1641699862936-be9f49b1c38d', by: 'Bella Pon Fruitsia', page: 'https://unsplash.com/photos/wcgCFUi_Zws' },
  { id: 'w05', g: 'w', cat: 'traditional', name: 'Maroon velvet bridal lehenga', fab: 'Velvet with zardosi and a net dupatta', rent: 6999, buy: 52000, img: 'photo-1795846029720-ccb5db6d824b', by: 'Royal Photography', page: 'https://unsplash.com/photos/b1bcbo3aFTM' },
  { id: 'w02', g: 'w', cat: 'traditional', name: 'Rose and onyx silk saree', fab: 'Soft silk, woven pallu', rent: 1999, buy: 14500, img: 'photo-1742287724816-4a8a1cc7ad5c', by: 'Himanshu Dewangan', page: 'https://unsplash.com/photos/jFyEr_5d_7A' },
  { id: 'w06', g: 'w', cat: 'traditional', name: 'Vermilion bridal lehenga', fab: 'Raw silk with gota work', rent: 6499, buy: 48000, img: 'photo-1722952908681-944d47e45853', by: 'ARTO SURAJ', page: 'https://unsplash.com/photos/OsGg5pDBM9Y' },
  { id: 'w03', g: 'w', cat: 'traditional', name: 'Ivory saree with ruby blouse', fab: 'Kerala cotton silk, kasavu border', rent: 1799, buy: 12900, img: 'photo-1787753650891-c6e2625071df', by: 'Uday Ahir', page: 'https://unsplash.com/photos/ap0-OFrcDFU' },
  { id: 'w07', g: 'w', cat: 'traditional', name: 'Red and gold zardosi lehenga', fab: 'Silk lehenga with hand zardosi', rent: 5999, buy: 44000, img: 'photo-1732508529169-8f825220e13a', by: 'ARTO SURAJ', page: 'https://unsplash.com/photos/XraWbIxkHNA' },
  { id: 'w04', g: 'w', cat: 'traditional', name: 'Golden-hour soft silk saree', fab: 'Soft silk with temple border', rent: 1899, buy: 13500, img: 'photo-1778148046511-27141f5f01ae', by: 'Dhruv Vishwakarma', page: 'https://unsplash.com/photos/Tz1MpLB9xtE' },
  { id: 'w08', g: 'w', cat: 'traditional', name: 'Bridal red Banarasi saree', fab: 'Banarasi katan silk', rent: 3499, buy: 26000, img: 'photo-1595231712612-754e8fe9d29b', by: 'Dollar Gill', page: 'https://unsplash.com/photos/mb-qgRDcz-s' },
  { id: 'w09', g: 'w', cat: 'traditional', name: 'Heirloom bridal ensemble', fab: 'Silk lehenga with bridal jewellery set', rent: 5499, buy: 39000, img: 'photo-1742891603547-950f510710d7', by: 'Rohit Dey', page: 'https://unsplash.com/photos/pRpz3dTl3NA' },
  { id: 'w10', g: 'w', cat: 'traditional', name: 'Marigold anarkali', fab: 'Georgette anarkali with mirror work', rent: 2299, buy: 11900, img: 'photo-1525373761544-a828e4bb1674', by: 'Raju GPK', page: 'https://unsplash.com/photos/IztW-EiTHJg' },
  { id: 'w11', g: 'w', cat: 'traditional', name: 'Monochrome silk saree', fab: 'Silk cotton with black border', rent: 1599, buy: 9800, img: 'photo-1572470176170-98fa8abcb741', by: 'Srinivas JD', page: 'https://unsplash.com/photos/hj50WxMqPVg' },
  // Women · Modern
  { id: 'w12', g: 'w', cat: 'modern', name: 'Lilac floral suit set', fab: 'Cotton suit with chiffon dupatta', rent: 999, buy: 5400, img: 'photo-1743229995753-69be4b438204', by: 'Naseebo', page: 'https://unsplash.com/photos/LQ_ro5OjyEs' },
  { id: 'w14', g: 'w', cat: 'modern', name: 'Indigo cotton co-ord', fab: 'Breathable cotton, relaxed fit', rent: 899, buy: 4600, img: 'photo-1766043071222-b71e52ddcc8f', by: 'IMANA', page: 'https://unsplash.com/photos/9lS5Bvr2T3g' },
  { id: 'w13', g: 'w', cat: 'modern', name: 'Pink block-print kurta set', fab: 'Hand block-printed cotton', rent: 799, buy: 3900, img: 'photo-1741847639057-b51a25d42892', by: 'Shahenaz India', page: 'https://unsplash.com/photos/kN3tHdXDDrs' },
  { id: 'w15', g: 'w', cat: 'modern', name: 'Patterned tunic and wide-leg set', fab: 'Rayon crepe co-ord', rent: 899, buy: 4800, img: 'photo-1769063382663-ec2414702d3a', by: 'IMANA', page: 'https://unsplash.com/photos/8G-IqIGkMTc' },
  { id: 'w16', g: 'w', cat: 'modern', name: 'Printed tunic co-ord', fab: 'Soft modal co-ord', rent: 849, buy: 4400, img: 'photo-1769063382750-a025d7ad6d5f', by: 'IMANA', page: 'https://unsplash.com/photos/IQ7HcMh6ePA' },
  { id: 'w17', g: 'w', cat: 'modern', name: 'Festive print kurta', fab: 'Cotton kurta with straight pants', rent: 749, buy: 3600, img: 'photo-1769063382706-8156b3b33eac', by: 'IMANA', page: 'https://unsplash.com/photos/P9g4Wb6z5ZE' },
  { id: 'w18', g: 'w', cat: 'modern', name: 'Digital print silk saree', fab: 'Printed art silk, light drape', rent: 1299, buy: 7900, img: 'photo-1692992193981-d3d92fabd9cb', by: 'Horitoki', page: 'https://unsplash.com/photos/dCuCMZ9XnHg' },
  // Women · Party
  { id: 'w19', g: 'w', cat: 'party', name: 'Scarlet glitter evening gown', fab: 'Glitter tulle with ruffled sleeves', rent: 3499, buy: 22000, img: 'photo-1765870973762-8652782b67ac', by: 'Fotografía Editorial', page: 'https://unsplash.com/photos/H2-3Jw-Nv3U' },
  { id: 'w20', g: 'w', cat: 'party', name: 'Midnight sequin dress', fab: 'Hand-sewn sequins on mesh', rent: 2799, buy: 17500, img: 'photo-1794731411562-1433d90c12a5', by: 'vivek', page: 'https://unsplash.com/photos/9u-1P8SqLcw' },
  { id: 'w22', g: 'w', cat: 'party', name: 'Ruby one-shoulder sequin gown', fab: 'Sequin sheath with side slit', rent: 2999, buy: 19500, img: 'photo-1678862507513-fbda8f2bf547', by: 'WedMaid Dresses', page: 'https://unsplash.com/photos/soTajwiIudo' },
  { id: 'w21', g: 'w', cat: 'party', name: 'Bronze sequin slip dress', fab: 'Sequin slip, bias cut', rent: 2499, buy: 15500, img: 'photo-1794731410144-fafd14c6aed1', by: 'vivek', page: 'https://unsplash.com/photos/yApZh7AWV1c' },
  { id: 'w23', g: 'w', cat: 'party', name: 'Emerald satin dress', fab: 'Duchess satin midi', rent: 1999, buy: 11900, img: 'photo-1733682631362-5936ee967df3', by: 'vivek', page: 'https://unsplash.com/photos/994gl1DFui4' },
  { id: 'w24', g: 'w', cat: 'party', name: 'Scarlet tailored pantsuit', fab: 'Crepe blazer and trousers', rent: 1799, buy: 10900, img: 'photo-1733683321694-458cefa326f7', by: 'vivek', page: 'https://unsplash.com/photos/sZZoXZsVeJg' },
  // Men · Traditional
  { id: 'm01', g: 'm', cat: 'traditional', name: 'Ivory embroidered sherwani', fab: 'Raw silk with threadwork, churidar', rent: 4499, buy: 32000, img: 'photo-1729347917808-e3e35a462fec', by: 'Yogesh Shinde', page: 'https://unsplash.com/photos/gXWVyFpRCRU' },
  { id: 'm02', g: 'm', cat: 'traditional', name: 'Royal groom sherwani with safa', fab: 'Brocade sherwani, safa and mala', rent: 5999, buy: 42000, img: 'photo-1755931450169-513db8303ccf', by: 'Royal Photography', page: 'https://unsplash.com/photos/S9cIv71NRuE' },
  { id: 'm05', g: 'm', cat: 'traditional', name: 'Sapphire sherwani', fab: 'Silk blend with gold buttons', rent: 3999, buy: 28000, img: 'photo-1785613590152-63d713bc94b4', by: 'Unsplash contributor', page: 'https://unsplash.com/photos/4aTO4nORYgI' },
  { id: 'm03', g: 'm', cat: 'traditional', name: 'White threadwork sherwani', fab: 'Cotton silk with red safa and stole', rent: 3799, buy: 26500, img: 'photo-1760080838961-4208536db385', by: 'Unsplash contributor', page: 'https://unsplash.com/photos/dF3nzZ8ZZK4' },
  { id: 'm06', g: 'm', cat: 'traditional', name: 'Groom ensemble', fab: 'Sherwani with turban and stole', rent: 4999, buy: 36000, img: 'photo-1744804298516-991bf12847c8', by: 'Unsplash contributor', page: 'https://unsplash.com/photos/cUuWmT8G0MI' },
  { id: 'm04', g: 'm', cat: 'traditional', name: 'Cream silk sherwani', fab: 'Silk sherwani, tone-on-tone work', rent: 3499, buy: 24000, img: 'photo-1783188223239-d27dbdd0b95a', by: 'Unsplash contributor', page: 'https://unsplash.com/photos/iiVy7LJvBnw' },
  { id: 'm09', g: 'm', cat: 'traditional', name: 'Pearl-trim sherwani', fab: 'Embroidered sherwani with emerald mala', rent: 4299, buy: 30500, img: 'photo-1783188223691-8a233ee51cd8', by: 'Unsplash contributor', page: 'https://unsplash.com/photos/bPBxu6-blrU' },
  { id: 'm07', g: 'm', cat: 'traditional', name: 'Jade kurta with stole', fab: 'Silk kurta with contrast stole', rent: 1299, buy: 6900, img: 'photo-1793701181913-020b4295df16', by: 'Wasiq Sheikh', page: 'https://unsplash.com/photos/WyfyUHAH39o' },
  // Men · Casual
  { id: 'm08', g: 'm', cat: 'casual', name: 'White kurta pyjama', fab: 'Cotton kurta pyjama', rent: 699, buy: 3200, img: 'photo-1600586635268-b3dd9be07ca5', by: 'Gursimrat Ganda', page: 'https://unsplash.com/photos/vKlY5TzTV1s' },
  { id: 'm10', g: 'm', cat: 'casual', name: 'Crisp shirt and tapered trousers', fab: 'Poplin shirt, cotton twill trousers', rent: 699, buy: 3800, img: 'photo-1686704223368-b54587d54a87', by: 'Ravi Sharma', page: 'https://unsplash.com/photos/O-mhRmNcfZw' },
  { id: 'm11', g: 'm', cat: 'casual', name: 'Classic white shirt', fab: 'Oxford cotton, slim fit', rent: 499, buy: 2400, img: 'flagged/photo-1577996693134-e50d294a665f', by: 'Fayiz Musthafa', page: 'https://unsplash.com/photos/sMR__Unqh5A' },
  { id: 'm12', g: 'm', cat: 'casual', name: 'White mandarin-collar shirt', fab: 'Linen blend, band collar', rent: 599, buy: 2900, img: 'photo-1712425718137-491250cfde88', by: 'ARTO SURAJ', page: 'https://unsplash.com/photos/a26KbF2Mz1I' },
  // Men · Party
  { id: 'm14', g: 'm', cat: 'party', name: 'Black evening suit', fab: 'Wool blend, peak lapel', rent: 2499, buy: 18500, img: 'photo-1681691188484-fbaee906c2cc', by: 'ARTO SURAJ', page: 'https://unsplash.com/photos/jYiv_b0bsmQ' },
  { id: 'm15', g: 'm', cat: 'party', name: 'Classic tuxedo', fab: 'Satin lapels, bow tie included', rent: 2999, buy: 24000, img: 'photo-1695857596080-a15b7d35c35b', by: 'vahik babakhanians', page: 'https://unsplash.com/photos/-SywAlEYZX8' },
  { id: 'm13', g: 'm', cat: 'party', name: 'Olive bandhgala with scarf', fab: 'Textured suiting, silk scarf', rent: 2199, buy: 15500, img: 'photo-1793984386426-b89f9922ad87', by: 'Unsplash contributor', page: 'https://unsplash.com/photos/n-VfIwUhi9I' },
  { id: 'm16', g: 'm', cat: 'party', name: 'Charcoal two-piece suit', fab: 'Italian-cut suiting', rent: 1999, buy: 14500, img: 'photo-1778692258270-bc0e80e975c0', by: 'Kamal Dharma Teja Dasari', page: 'https://unsplash.com/photos/zXR0fNWHDDQ' }
];

window.EDITORIAL = {
  women: 'photo-1641699862936-be9f49b1c38d',
  men: 'photo-1729347917808-e3e35a462fec',
  couple: { img: 'photo-1756376748107-12c98ec6b969', by: 'Suresh Chavan', page: 'https://unsplash.com/photos/BHlJI-Rg0MM' },
  couple2: { img: 'photo-1795846030191-4c0f027165db', by: 'Royal Photography', page: 'https://unsplash.com/photos/gbtKpchCHgI' },
  couple3: { img: 'photo-1722952908609-4b57e23da1ee', by: 'ARTO SURAJ', page: 'https://unsplash.com/photos/o-YVbMFIAsI' }
};

window.SHOP = { name: 'Aarani', phone: '919876543210', phoneShow: '+91 98765 43210', address: '12 Temple Car Street, Mylapore, Chennai 600004', hours: '10:00 am to 8:30 pm, every day' };
