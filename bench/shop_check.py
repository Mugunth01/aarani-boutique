"""Live check of the shop's AI Try-On endpoint, called exactly like the shop page does (run by .github/workflows/shop-check.yml).
Also checks that results are private, that strangers cannot start the GPU, and that bad requests are refused."""
import io, json, time, requests
from PIL import Image, ImageDraw
FN = "https://dyebqusoqifnfdsbhrci.supabase.co/functions/v1/tryon"
SITE = "https://mugunth01.github.io/aarani-boutique/assets/gen/"
CASES = [  # (label, person, crop, product id, garment image, category)
    ("Saree on a sample model", "model-w1", None, "w-saree-temple", "w-saree-temple", "one-pieces"),
    ("Lehenga on a sample model", "model-w2", None, "w-lehenga-maroon", "w-lehenga-maroon", "one-pieces"),
    ("Sherwani on a sample model", "model-m2", None, "m-sherwani-ivory", "m-sherwani-ivory", "one-pieces"),
    ("Saree from an uploaded half photo", "model-w2", 0.5, "w-saree-patola", "w-saree-patola", "one-pieces"),
    ("Half-length catalogue saree", "model-w1", None, "w-saree-coral", "https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?w=1000&q=80&fm=jpg", "one-pieces"),
]
url = lambda s: s if s.startswith("http") else SITE + s + ".webp"
requests.get(FN + "?warm=1", timeout=30)
rows, report, first = [], [], None
for label, person, crop, pid, garment, cat in CASES:
    t0 = time.time()
    base = {"garment_url": url(garment), "product_id": pid, "description": label, "category": cat}
    if crop:
        im = Image.open(io.BytesIO(requests.get(url(person), timeout=60).content)).convert("RGB")
        im = im.crop((0, 0, im.width, int(im.height * crop))); buf = io.BytesIO(); im.save(buf, "JPEG", quality=90)
        r = requests.post(FN, data=base, files={"person": ("person.jpg", buf.getvalue(), "image/jpeg")}, timeout=60)
        pimg = im
    else:
        r = requests.post(FN, json={**base, "person_url": url(person)}, timeout=60)
        pimg = Image.open(io.BytesIO(requests.get(url(person), timeout=60).content)).convert("RGB")
    j = r.json(); print(label, r.status_code, j)
    res = None
    while j.get("status") != "done" and time.time() - t0 < 240 and "id" in j:
        time.sleep(3); s = requests.get(f"{FN}?id={j['id']}", timeout=30).json()
        if s.get("status") in ("done", "failed"): j = {**j, **s}; break
    secs = round(time.time() - t0, 1)
    if j.get("result_url"):
        first = first or (j["id"], j["result_url"])
        res = Image.open(io.BytesIO(requests.get(j["result_url"], timeout=60).content)).convert("RGB")
    report.append({"case": label, "status": j.get("status"), "provider": j.get("provider"), "seconds": secs, "error": j.get("error")})
    print(report[-1])
    g = Image.open(io.BytesIO(requests.get(url(garment), timeout=60).content)).convert("RGB")
    rows.append((f"{label} - {secs}s - {j.get('provider')}", [pimg, g, res or Image.new("RGB", (300, 450), (220, 200, 200))]))
TW, TH = 300, 450
S = Image.new("RGB", (10 + 3 * 310, 10 + len(rows) * (TH + 40)), (247, 243, 237)); d = ImageDraw.Draw(S); y = 10
for lab, ims in rows:
    d.text((10, y), lab, fill=(48, 36, 31)); y += 18
    for i, im in enumerate(ims):
        t = im.copy(); t.thumbnail((TW, TH)); S.paste(t, (10 + i * 310, y))
    y += TH + 22
import os; os.makedirs("bench/out", exist_ok=True)
S.save("bench/out/shop_check.png"); json.dump(report, open("bench/out/shop_check.json", "w"), indent=1)

# ---------- privacy and abuse ----------
guard = {}
if first:
    jid, link = first
    name = link.split("?")[0].rsplit("/", 1)[1]; base = FN.split("/functions/")[0] + "/storage/v1/object"
    guard["private link works"] = requests.get(link, timeout=30).status_code == 200
    guard["without its signature it does not"] = requests.get(link.split("?")[0], timeout=30).status_code >= 400
    guard["public address does not work"] = requests.get(f"{base}/public/tryon-output/{name}", timeout=30).status_code >= 400
bad = {"garment_url": "https://evil.example/x.jpg", "product_id": "w-saree-temple", "person_url": url("model-w1")}
guard["unknown garment host refused"] = requests.post(FN, json=bad, timeout=30).status_code == 400
guard["unknown person address refused"] = requests.post(FN, json={**bad, "garment_url": url("w-saree-temple"), "person_url": "https://evil.example/p.jpg"}, timeout=30).status_code == 400
guard["a file that is not a photo refused"] = requests.post(FN, data={"garment_url": url("w-saree-temple"), "product_id": "x"}, files={"person": ("p.jpg", b"not a photo at all", "image/jpeg")}, timeout=30).status_code == 400
guard["GPU address cannot be changed by a stranger"] = requests.post(FN + "?register=1", json={"key": "guess", "modal_url": "https://evil.modal.run"}, timeout=30).status_code == 401
for n in ("aarani-lab-web", "aarani-tryon-web"):
    guard[f"{n} refuses strangers"] = requests.get(f"https://mugunth2102--{n}.us-east.modal.run/warm", timeout=60).status_code == 401
print(json.dumps(guard, indent=1)); json.dump({"cases": report, "guard": guard}, open("bench/out/shop_check.json", "w"), indent=1)
