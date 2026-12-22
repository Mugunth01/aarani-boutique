"""
Side-by-side test of every try-on approach on the H100 lab (run by .github/workflows/lab-bench.yml).
Reads bench/cases.json, sends every person x garment x mode to the deployed lab, writes the results and a
contact sheet per group to bench/out/. Images come from the live shop (GitHub Pages) and free Unsplash photos.
"""
import io, json, os, time
import modal

SITE = "https://mugunth01.github.io/aarani-boutique/assets/gen/"
LABEL = {"tryon": "FASHN try-on", "edit": "Edit style", "catalogue": "Catalogue look", "extend": "Extended",
         "extend_tryon": "Extend + FASHN", "extend_edit": "Extend + edit"}


def variants(grp):
    """A group lists plain modes ("modes": ["edit", ...]) or labelled variants ("variants": [{"label", "mode", "lora"}])."""
    if "variants" in grp:
        return [dict(v, key=v.get("key") or f"{v['mode']}{'_' + v['lora'] if v.get('lora') else ''}") for v in grp["variants"]]
    return [{"key": m, "mode": m, "label": LABEL[m]} for m in grp["modes"]]


def fetch(src):
    import requests
    url = src if src.startswith("http") else SITE + src + ".webp"
    r = requests.get(url, timeout=60); r.raise_for_status()
    return r.content


def jpg(im):
    buf = io.BytesIO(); im.convert("RGB").save(buf, format="JPEG", quality=90); return buf.getvalue()


def sheet(rows, title, path):
    """rows: [(label, [(caption, PIL image)])] -> one tall PNG, every tile 300 px wide."""
    from PIL import Image, ImageDraw
    TW, TH, PAD, CAP = 300, 450, 10, 26
    cols = max(len(r[1]) for r in rows)
    W = PAD + cols * (TW + PAD)
    H = 50 + len(rows) * (TH + CAP + 30 + PAD)
    S = Image.new("RGB", (W, H), (247, 243, 237)); d = ImageDraw.Draw(S)
    d.text((PAD, 14), title, fill=(48, 36, 31))
    y = 50
    for label, tiles in rows:
        d.text((PAD, y), label, fill=(48, 36, 31)); y += 22
        for i, (cap, im) in enumerate(tiles):
            x = PAD + i * (TW + PAD)
            t = im.copy(); t.thumbnail((TW, TH))
            S.paste(t, (x + (TW - t.width) // 2, y))
            d.text((x, y + TH + 4), cap[:46], fill=(48, 36, 31))
        y += TH + CAP + PAD + 8
    S.save(path)


app = modal.App("aarani-lab-bench")


@app.local_entrypoint()
def main():
    from PIL import Image
    cfg = json.load(open("bench/cases.json"))
    os.makedirs("bench/out", exist_ok=True)
    people, garments = {}, {}
    for k, p in cfg["people"].items():
        im = Image.open(io.BytesIO(fetch(p["src"]))).convert("RGB")
        if p.get("crop"):
            im = im.crop((0, 0, im.width, int(im.height * p["crop"])))
        people[k] = im
    for k, g in cfg["garments"].items():
        garments[k] = Image.open(io.BytesIO(fetch(g))).convert("RGB")
    cases = []
    for gi, grp in enumerate(cfg["groups"]):
        for p in grp["people"]:
            for g in grp["garments"]:
                for v in variants(grp):
                    cases.append({"id": f"{gi}|{p}|{g}|{v['key']}", "person": jpg(people[p]), "garment": jpg(garments[g]),
                                  "settings": {"mode": v["mode"], "steps": 30, "guidance": 1.5, "skip_cfg": 3, "seed": grp.get("seed", 42),
                                               "samples": 1, "category": "one-pieces", "garment_photo_type": "model",
                                               "lora": v.get("lora"), "lora_scale": v.get("lora_scale", 1.0)}})
    Lab = modal.Cls.from_name("aarani-lab", "Lab")
    t0 = time.time()
    results = {}
    for i in range(0, len(cases), 6):          # small batches so one failure never loses the whole run
        for r in Lab().bench.remote(cases[i:i + 6]):
            results[r["id"]] = r
            print(r["id"], r["seconds"], "s", r["note"] or "")
    wall = round(time.time() - t0, 1)
    report = {"wall_seconds": wall, "est_cost_usd": round(wall * 0.001192, 3), "cases": []}
    runs = []                                  # the same rows, in the shape bench/metrics.py reads
    os.makedirs("bench/out/images", exist_ok=True); os.makedirs("bench/out/raw", exist_ok=True); os.makedirs("bench/out/inputs", exist_ok=True)
    for k, im in people.items():
        im.save(f"bench/out/inputs/person_{k}.jpg", quality=95)
    for k, im in garments.items():
        if not cfg["garments"][k].startswith("http"):      # third-party photos are fetched again when needed, not stored
            im.save(f"bench/out/inputs/garment_{k}.jpg", quality=95)
    json.dump({k: g for k, g in cfg["garments"].items() if g.startswith("http")}, open("bench/out/garment_urls.json", "w"))
    for gi, grp in enumerate(cfg["groups"]):
        rows = []
        for p in grp["people"]:
            for g in grp["garments"]:
                tiles = [("person", people[p]), ("garment", garments[g])]
                for v in variants(grp):
                    m, lab = v["key"], v["label"]
                    r = results.get(f"{gi}|{p}|{g}|{m}", {"images": [], "seconds": 0, "note": "missing"})
                    name = f"{gi}_{p}_{g}_{m}.jpg"
                    if r["images"]:
                        open(f"bench/out/images/{name}", "wb").write(r["images"][0])
                        if r.get("raw"):
                            open(f"bench/out/raw/{name}", "wb").write(r["raw"])
                        runs.append({"model": v.get("model", lab), "person": p, "garment": g, "file": name, "seconds": r["seconds"], "mode": v["mode"], "lora": v.get("lora"),
                                     "vram_gb": r.get("vram_gb"), "gpu_used_gb": r.get("gpu_used_gb"), "editor_loaded": r.get("editor_loaded"), "checks": r.get("checks"), "note": r["note"]})
                        tiles.append((f"{lab} {r['seconds']}s", Image.open(io.BytesIO(r["images"][0]))))
                    else:
                        tiles.append((f"{lab} FAILED", Image.new("RGB", (300, 450), (220, 200, 200))))
                    report["cases"].append({"group": grp["name"], "person": p, "garment": g, "mode": m,
                                            "seconds": r["seconds"], "note": r["note"], "file": name if r["images"] else None})
                rows.append((f"{p} x {g}", tiles))
        sheet(rows, grp["name"], f"bench/out/sheet_{gi}.png")
    json.dump(report, open("bench/out/report.json", "w"), indent=1)
    json.dump(runs, open("bench/out/runs.json", "w"), indent=1)
    print("done in", wall, "s, about $", report["est_cost_usd"])
