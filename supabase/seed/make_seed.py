"""Builds demo seed SQL (products from data.js, dummy customers, orders, reviews, FAQs). Deterministic."""
import json, random, sys, datetime as dt
random.seed(7)
d = json.load(open(sys.argv[1]))
q = lambda s: "null" if s is None else "'" + str(s).replace("'", "''") + "'"
arr = lambda a: "array[" + ",".join(q(x) for x in a) + "]::text[]" if a else "'{}'::text[]"
out = []
P = d['P']
for i, p in enumerate(P):
    stock = random.choice([3, 4, 5, 6, 8, 10, 12]) if p['type'] != 'saree' else random.choice([2, 3, 4, 6, 9])
    out.append(f"insert into public.products (id,type,g,col,name,fabric,colour,hex,rent,buy,tags,weave,img,photo,credit,stock,sort) values "
               f"({q(p['id'])},{q(p['type'])},{q(p['g'])},{q(p['col'])},{q(p['name'])},{q(p['fabric'])},{q(p['colour'])},{q(p['hex'])},"
               f"{p['rent']},{p['buy']},{arr(p['tags'])},{q(p.get('weave',''))},{q(p['img'])},{str(bool(p.get('photo'))).lower()},"
               f"{q(json.dumps(p['credit'])) + '::jsonb' if p.get('credit') else 'null'},{stock},{i}) on conflict (id) do nothing;")
for i, r in enumerate(d['R']):
    out.append(f"insert into public.banners (collection,name,title,line,cta,img,video,video_m,worn,sort) values ({q(r['id'])},{q(r['name'])},{arr(r['title'])},{q(r['line'])},{q(r['cta'])},{q(r['img'])},{q(r['video'])},{q(r['video'].replace('.mp4','-m.mp4'))},{arr(r['worn'])},{i});")
reels = [("Bridal fitting day", "A Kanjivaram bride's last fitting, Mylapore", "assets/gen/hero-wedding.mp4", "hero-wedding-1", "w-saree-temple"),
         ("Linen for long days", "Our casual edit on the ramp", "assets/gen/hero-casual.mp4", "hero-casual-2", "m-casual-linen"),
         ("After dark", "Velvet and sequins under the lights", "assets/gen/hero-party.mp4", "hero-party-1", "w-gown-emerald")]
ids = {p['id'] for p in P}
for i, (t, c, v, po, pid) in enumerate(reels):
    out.append(f"insert into public.reels (title,caption,video,poster,product_id,sort) values ({q(t)},{q(c)},{q(v)},{q(po)},{q(pid if pid in ids else None)},{i});")
out.append("insert into public.offers (code,title,body,pct,min_total,sort) values "
           "('FIRSTFIT','10% off your first fitting','New to Aarani? Take 10% off your first rental or purchase.',10,0,0),"
           "('BRIDE15','15% off bridal above Rs 20,000','For wedding orders of Rs 20,000 or more, including blouse stitching.',15,20000,1),"
           "('FESTIVE20','Festive weekend: 20% off','Pongal weekend offer on every saree, kurta and lehenga.',20,5000,2) on conflict (code) do nothing;")
faqs = [
 ("How does renting work?", "Pick a piece, choose your size and dates, and we hold it for you. Rentals are for 3 days, dry-cleaned before and after, and include one free alteration."),
 ("Can I try the outfit before I pay?", "Yes. Book a trial fitting at our Mylapore studio, or use the AI try-on on this site to see the look on your own photo first."),
 ("Is the blouse included with sarees?", "Every saree comes with a matching blouse piece. Stitched blouses in S to XL are available to rent; custom stitching takes 5 to 7 days."),
 ("What if it doesn't fit?", "We alter rentals for free at your fitting. If we still can't get the fit right, we swap the piece or refund you in full."),
 ("Is there a security deposit?", "Rentals above Rs 5,000 carry a refundable deposit of 30%, returned within 48 hours of the piece coming back."),
 ("Do you deliver?", "Same-day delivery inside Chennai for orders placed before 2 pm. Elsewhere in Tamil Nadu takes 2 to 3 days."),
 ("How do I pay?", "UPI, cards and cash at the studio. Online orders are confirmed by phone before we take payment."),
 ("Can I buy a piece I rented?", "Yes. Within 7 days of returning it, we take the rental fee off the purchase price."),
 ("What happens to my try-on photo?", "Photos are used only to create your try-on image and are deleted automatically within 24 hours."),
 ("Do you style men too?", "Yes. Sherwanis, silk kurtas, veshti sets and suits, fitted in the same studio by our men's tailor."),
]
for i, (a, b) in enumerate(faqs):
    out.append(f"insert into public.faqs (q,a,sort) values ({q(a)},{q(b)},{i});")
reviews = [
 ("Divya Ramesh", 5, "Rented the red temple Kanjivaram for my reception. The fit after alteration was perfect and it came back pressed and fresh.", "google", "w-saree-temple", 6),
 ("Karthik S", 5, "Got my wedding sherwani here. They fixed the sleeves in a day and the safa was tied for us on the morning.", "google", None, 11),
 ("Priya Venkatesh", 4, "Lovely collection of soft silks. Weekend slots fill quickly, so book the fitting early.", "google", None, 15),
 ("Lakshmi Narayanan", 5, "The AI try-on helped my mother pick between two sarees without coming to the shop twice.", "site", "w-saree-emerald", 9),
 ("Aishwarya M", 5, "Blouse stitching was neat and on time. Staff were patient with all my changes.", "google", None, 21),
 ("Rahul Krishnan", 4, "Navy suit for a sangeet, well cut. I'd like a few more sizes in slim fit.", "site", "m-suit-navy", 26),
 ("Meenakshi Sundaram", 5, "Renting a bridal saree here cost a quarter of buying one, and nobody could tell.", "google", None, 30),
 ("Sneha Iyer", 5, "The coral silk with magenta blouse got so many compliments at my cousin's wedding.", "site", "w-saree-coral", 34),
 ("Vignesh Babu", 4, "Good kurta and veshti sets. Parking near the shop is tight on festival days.", "google", None, 40),
 ("Harini Prakash", 5, "They suggested a lighter organza for my haldi and they were right. Thoughtful service.", "google", "w-saree-organza", 47),
 ("Deepa Chandran", 5, "Delivery came the same evening in Adyar, as promised.", "site", None, 52),
 ("Arun Kumar", 3, "Nice pieces but my first slot was delayed by half an hour. They apologised and gave a discount.", "google", None, 58),
 ("Kavya Raghavan", 5, "The Rani pink bridal silk is even richer in person. Thank you for the styling tips!", "site", "w-saree-ranipink", 63),
 ("Swetha Mohan", 5, "Booked a trial on WhatsApp, tried four lehengas in an hour, left with the right one.", "google", None, 70),
 ("Gokul Raj", 5, "Ivory sherwani for my engagement was spotless and fit well after one alteration.", "google", None, 77),
 ("Nandhini K", 4, "Lovely Mysore silks. Would love more options for petite sizes.", "site", "w-saree-dove", 85),
 ("Revathi Senthil", 5, "Third time renting here. Consistent quality every time.", "google", None, 96),
 ("Bharath V", 5, "The emerald velvet lehenga for my sister was the star of the sangeet.", "site", "w-lehenga-emerald", 110),
]
now = dt.datetime(2026, 12, 10, 12, 0, tzinfo=dt.timezone.utc)
for i, (a, r, b, src, pid, days) in enumerate(reviews):
    ext = f"'demo-g-{i}'" if src == 'google' else 'null'
    out.append(f"insert into public.reviews (author,rating,body,source,external_id,product_id,approved,created_at) values ({q(a)},{r},{q(b)},{q(src)},{ext},{q(pid if pid in ids else None)},true,'{(now - dt.timedelta(days=days)).isoformat()}');")
out.append("insert into public.settings (key,value) values "
           "('shop', '{\"name\":\"Aarani Boutique\",\"phone\":\"919876543210\",\"phoneShow\":\"+91 98765 43210\",\"address\":\"12 Temple Car Street, Mylapore, Chennai 600004\",\"hours\":\"10:00 am to 8:30 pm, every day\"}'),"
           "('google', '{\"rating\":4.8,\"count\":214,\"url\":\"https://maps.google.com/?cid=0\",\"last_sync\":null}'),"
           "('tax', '{\"rate\":5,\"label\":\"GST\",\"gstin\":\"33ABCDE1234F1Z5\"}') on conflict (key) do nothing;")
# customers
first_w = "Ananya Divya Priya Lakshmi Aishwarya Meena Sneha Harini Deepa Kavya Swetha Nandhini Revathi Janani Keerthana Pooja Sangeetha Vidhya Abirami Gayathri Shalini Ramya Bhavani Indhu Madhumitha Sowmya Preethi Yamini Akshaya Varsha".split()
first_m = "Arjun Karthik Rahul Vignesh Arun Gokul Bharath Surya Pradeep Ashwin Hari Naveen Ramesh Sathish Dinesh Manoj Vijay Ajith Sanjay Kishore".split()
last = "Ramesh Krishnan Iyer Venkatesh Narayanan Sundaram Raghavan Prakash Chandran Mohan Senthil Kumar Rajan Balaji Subramanian Murugan Pillai Natarajan Shankar Ravi".split()
ages = ['18-24', '25-34', '25-34', '25-34', '35-44', '35-44', '45-54', '55+']
cities = ['Chennai'] * 6 + ['Coimbatore', 'Madurai', 'Tiruchirappalli', 'Salem', 'Vellore']
cust = []
for i in range(84):
    w = random.random() < .68
    n = random.choice(first_w if w else first_m) + ' ' + random.choice(last)
    phone = f"9100{i:06d}"
    email = (n.split()[0].lower() + str(random.randint(10, 99)) + '@example.com') if random.random() < .55 else None
    gender = 'Woman' if w else 'Man'
    if random.random() < .03: gender = 'Prefer not to say'
    joined = now - dt.timedelta(days=random.randint(20, 140), hours=random.randint(0, 23))
    cust.append((n, phone, email, gender, random.choice(ages), random.choice(cities), joined, w))
    out.append(f"insert into public.customers (name,phone,email,gender,age_group,city,created_at) values ({q(n)},{q(phone)},{q(email)},{q(gender)},{q(cust[-1][4])},{q(cust[-1][5])},'{joined.isoformat()}') on conflict (phone) do nothing;")
W = [p for p in P if p['g'] == 'w']; M = [p for p in P if p['g'] == 'm']
codes = [None] * 7 + ['FIRSTFIT', 'BRIDE15', 'FESTIVE20']
orders = []
for k in range(186):
    c = random.choice(cust)
    days = int(random.triangular(0, 120, 8))
    when = now - dt.timedelta(days=days, hours=random.randint(0, 10), minutes=random.randint(0, 59))
    pool = W if (c[7] and random.random() < .85) or (not c[7] and random.random() < .2) else M
    lines = []
    for _ in range(random.choice([1, 1, 1, 2, 2, 3])):
        p = random.choice(pool)
        mode = 'buy' if random.random() < .22 else 'rent'
        qty = 1 if random.random() < .85 else 2
        price = p['buy'] if mode == 'buy' else p['rent']
        lines.append({'id': p['id'], 'name': p['name'], 'type': p['type'], 'img': p['img'], 'mode': mode,
                      'size': random.choice(['S', 'M', 'M', 'L', 'XL']), 'qty': qty, 'price': price, 'amount': price * qty})
    sub = sum(l['amount'] for l in lines)
    code = random.choice(codes)
    if code == 'BRIDE15' and sub < 20000: code = None
    if code == 'FESTIVE20' and sub < 5000: code = None
    pct = {'FIRSTFIT': 10, 'BRIDE15': 15, 'FESTIVE20': 20}.get(code, 0)
    disc = round(sub * pct / 100); tax = round((sub - disc) * .05)
    if days < 2: st = random.choice(['placed', 'placed', 'confirmed'])
    elif days < 6: st = random.choice(['confirmed', 'fitting', 'ready'])
    else: st = random.choices(['delivered', 'returned', 'cancelled'], [70, 22, 8])[0]
    ch = random.choices(['website', 'whatsapp', 'walk-in'], [55, 30, 15])[0]
    orders.append((when, f"insert into public.orders (number,customer_id,items,subtotal,discount,tax,total,offer_code,status,channel,created_at) "
               f"select 'AAR-' || nextval('public.order_seq'), id, {q(json.dumps(lines))}::jsonb, {sub},{disc},{tax},{sub-disc+tax},{q(code)},{q(st)},{q(ch)},'{when.isoformat()}' from public.customers where phone={q(c[1])};"))
out += [o for _, o in sorted(orders)]
print("\n".join(out))
