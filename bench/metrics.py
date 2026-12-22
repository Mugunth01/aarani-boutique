"""
Measured try-on quality. Reads <dir>/runs.json (one row per output image) and <dir>/inputs, writes <dir>/results/.
Runs on a CPU: no GPU, no paid API. Every number is computed from pixels; nothing here is a hand-given score.

  python bench/metrics.py bench/phase2

What is measured (all models get the same person photo, garment photo and image height)
  face_identity      SFace cosine, person photo vs result (OpenCV Zoo, Apache-2.0). Higher is better.
  face_shape_change  change of the face's width/height ratio against the person photo. 0 is best.
  garment_sim        DINOv2 cosine of the garment cut-out, garment photo vs result (Apache-2.0). Higher is better.
  pattern_retention  mean best-match cosine of every garment patch in the photo against the patches of the result. Higher is better.
  mirror_margin      same-position patch match as shown, minus the match after flipping the result. Below 0 = worn mirror-image.
  colour_error       earth mover's distance between the garment's CIELAB colours (Delta E units). Lower is better.
  body_error         mean shift of nose, shoulders, elbows and wrists against the person photo, in shoulder widths. Lower is better.
  shoulder_ratio     shoulder width, result / person photo. 1 is best.
  outline_residue    edge strength left on the shopper's old silhouette where the result shows only background. Lower is better.
  background_drift   mean change (0-255) of pixels that are background in both photos. Lower is better.
  seconds            time reported by the GPU for that image (model loads excluded from the averages).
Clothing and background masks come from MediaPipe's multiclass selfie segmenter (Apache-2.0), not from the production
pipeline's own parser, so the pipeline does not mark its own work.
Controls: every result is also scored flipped (the mirror test must catch it), against the other person, and against the wrong garments.
"""
import io, json, os, sys, urllib.request
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "modal"))
import tryon_quality as tq          # only to check the live mirror rule against the DINOv2 one

D = sys.argv[1] if len(sys.argv) > 1 else "bench/phase2"
OUT = os.path.join(D, "results"); os.makedirs(OUT, exist_ok=True)
CACHE = os.path.expanduser("~/.cache/tryon-metrics"); os.makedirs(CACHE, exist_ok=True)
H = 864
URLS = {
    "yunet.onnx": "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx",
    "sface.onnx": "https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx",
    "seg.tflite": "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite",
    "pose.task": "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task",
}


def model(n):
    p = os.path.join(CACHE, n)
    if not os.path.exists(p):
        urllib.request.urlretrieve(URLS[n], p)
    return p


def load(p):
    im = Image.open(p).convert("RGB")
    return im.resize((round(im.width * H / im.height), H), Image.LANCZOS)


import mediapipe as mp
from mediapipe.tasks import python as mpt
from mediapipe.tasks.python import vision
SEG = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(
    base_options=mpt.BaseOptions(model_asset_path=model("seg.tflite")), output_category_mask=False, output_confidence_masks=True))
POSE = vision.PoseLandmarker.create_from_options(vision.PoseLandmarkerOptions(
    base_options=mpt.BaseOptions(model_asset_path=model("pose.task")), num_poses=1))
DET = cv2.FaceDetectorYN.create(model("yunet.onnx"), "", (320, 320), 0.6)
REC = cv2.FaceRecognizerSF.create(model("sface.onnx"), "")
import torch
from transformers import AutoModel
torch.set_num_threads(os.cpu_count() or 2)
DINO = AutoModel.from_pretrained("facebook/dinov2-base").eval()
MEAN, STD = np.array([0.485, 0.456, 0.406]), np.array([0.229, 0.224, 0.225])


def labels(im):
    """0 background, 1 hair, 2 body skin, 3 face skin, 4 clothes, 5 other. Two passes: whole photo, then upper and lower halves of the person."""
    a = np.asarray(im); h, w = a.shape[:2]
    def run(box):
        x0, y0, x1, y1 = box; c = a[y0:y1, x0:x1]; s = max(c.shape[:2])
        sq = np.full((s, s, 3), np.median(a[:20].reshape(-1, 3), axis=0), np.uint8)
        oy, ox = (s - c.shape[0]) // 2, (s - c.shape[1]) // 2; sq[oy:oy + c.shape[0], ox:ox + c.shape[1]] = c
        r = SEG.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(sq)))
        conf = np.stack([cv2.resize(np.squeeze(m.numpy_view()), (s, s), interpolation=cv2.INTER_LINEAR) for m in r.confidence_masks])
        return conf[:, oy:oy + c.shape[0], ox:ox + c.shape[1]]
    conf = run((0, 0, w, h)); lab = conf.argmax(0)
    ys, xs = np.where(lab != 0)
    if len(ys) < 500:
        return lab
    acc, n = conf.copy(), np.ones((h, w))
    x0, x1 = max(0, xs.min() - 20), min(w, xs.max() + 20); t, b = max(0, ys.min() - 20), min(h, ys.max() + 20); m = (t + b) // 2
    for box in ((x0, t, x1, min(h, m + 60)), (x0, max(0, m - 60), x1, b)):
        c = run(box); acc[:, box[1]:box[3], box[0]:box[2]] += c; n[box[1]:box[3], box[0]:box[2]] += 1
    return (acc / n).argmax(0)


def face(im):
    bgr = cv2.cvtColor(np.asarray(im), cv2.COLOR_RGB2BGR); DET.setInputSize((bgr.shape[1], bgr.shape[0]))
    _, f = DET.detect(bgr)
    if f is None:
        return None
    f = max(f, key=lambda r: r[2] * r[3])
    v = REC.feature(REC.alignCrop(bgr, f)).flatten()
    # eye distance / eye-to-mouth height: a shape measure that does not depend on the detector's box
    eyes, mouth = f[4:8].reshape(2, 2), f[10:14].reshape(2, 2)
    shape = np.linalg.norm(eyes[0] - eyes[1]) / max(1e-3, np.linalg.norm(eyes.mean(0) - mouth.mean(0)))
    return v / np.linalg.norm(v), float(shape)


def pose(im):
    r = POSE.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(np.asarray(im))))
    if not r.pose_landmarks:
        return None
    return np.array([[p.x * im.width, p.y * im.height, p.visibility] for p in r.pose_landmarks[0]])


def cloth_crop(im, lab):
    m = (lab == 4).astype(np.uint8)
    n, cc, st, _ = cv2.connectedComponentsWithStats(m)
    if n > 1:
        keep = [i for i in range(1, n) if st[i, 4] > 0.02 * st[1:, 4].max()]; m = np.isin(cc, keep)
    if m.sum() < 1500:
        return None
    a = np.asarray(im).copy(); a[~m] = 255
    ys, xs = np.where(m); return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1], m[ys.min():ys.max() + 1, xs.min():xs.max() + 1], np.asarray(im)[m]


GH, GW = 36, 20   # patches


@torch.inference_mode()
def dino(crop, mask):
    x = cv2.resize(crop, (GW * 14, GH * 14), interpolation=cv2.INTER_AREA) / 255.0
    t = torch.from_numpy(((x - MEAN) / STD).transpose(2, 0, 1)).float()[None]
    o = DINO(pixel_values=t, interpolate_pos_encoding=True).last_hidden_state[0]
    on = cv2.resize(mask.astype(np.float32), (GW, GH), interpolation=cv2.INTER_AREA).flatten() > 0.5
    c, p = o[0].numpy(), o[1:].numpy()
    return c / np.linalg.norm(c), p / np.linalg.norm(p, axis=1, keepdims=True), on


def colour_sig(px, k=8):
    lab = cv2.cvtColor((px[None] / 255.0).astype(np.float32), cv2.COLOR_RGB2LAB)[0]
    rng = np.random.default_rng(0); lab = lab[rng.choice(len(lab), min(20000, len(lab)), replace=False)]
    cv2.setRNGSeed(0)
    _, l, c = cv2.kmeans(lab, k, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 40, .5), 3, cv2.KMEANS_PP_CENTERS)
    w = np.bincount(l.flatten(), minlength=k) / len(l)
    return np.hstack([w[:, None], c]).astype(np.float32)


def feats(im, garment=False):
    lab = labels(im); cr = cloth_crop(im, lab); d = {"im": im, "lab": lab}
    if cr:
        d["dino"] = dino(cr[0], cr[1]); d["flip"] = dino(cr[0][:, ::-1].copy(), cr[1][:, ::-1].copy()); d["col"] = colour_sig(cr[2]); d["crop"] = cr[0]
    if not garment:
        d["face"], d["pose"] = face(im), pose(im)
    return d


def samepos(a, b):
    on = a[2] & b[2]
    return float((a[1][on] * b[1][on]).sum(1).mean()) if on.sum() > 20 else None


def garment_scores(g, r, flipped=False):
    if "dino" not in g or "dino" not in r:
        return {}
    dg, dr, df = g["dino"], r["flip" if flipped else "dino"], r["dino" if flipped else "flip"]
    best = (dg[1][dg[2]] @ dr[1][dr[2]].T).max(1).mean()
    a, b = samepos(dg, dr), samepos(dg, df)
    return {"garment_sim": float(dg[0] @ dr[0]), "pattern_retention": float(best), "mirror_margin": None if a is None or b is None else a - b,
            "colour_error": float(cv2.EMD(g["col"], r["col"], cv2.DIST_L2)[0])}


def person_scores(p, r):
    o = {}
    if p["face"] and r["face"]:
        o["face_identity"] = float(p["face"][0] @ r["face"][0]); o["face_shape_change"] = abs(r["face"][1] / p["face"][1] - 1)
    pw, rw = p["im"].width, r["im"].width
    same_frame = abs(pw - rw) <= 12          # a completed half photo has another frame: only the face can be compared
    if same_frame and p["pose"] is not None and r["pose"] is not None:
        a, b = p["pose"], r["pose"]; j = [i for i in (0, 11, 12, 13, 14, 15, 16) if a[i, 2] > .5 and b[i, 2] > .5]
        sw = np.linalg.norm(a[11, :2] - a[12, :2])
        o["body_error"] = float(np.linalg.norm(a[j, :2] - b[j, :2], axis=1).mean() / sw); o["shoulder_ratio"] = float(np.linalg.norm(b[11, :2] - b[12, :2]) / sw)
    pa, ra = np.asarray(p["im"]), np.asarray(r["im"])
    if same_frame:
        w = min(pa.shape[1], ra.shape[1]); pa, ra, pl, rl = pa[:, :w], ra[:, :w], p["lab"][:, :w], r["lab"][:, :w]
        k = np.ones((9, 9), np.uint8); fg = (pl != 0).astype(np.uint8)
        band = (cv2.dilate(fg, k) - cv2.erode(fg, k)).astype(bool)
        far = cv2.dilate((rl != 0).astype(np.uint8), np.ones((25, 25), np.uint8)) == 0      # clear of the dressed person
        g = cv2.cvtColor(ra, cv2.COLOR_RGB2GRAY).astype(np.float32); e = cv2.magnitude(cv2.Scharr(g, cv2.CV_32F, 1, 0), cv2.Scharr(g, cv2.CV_32F, 0, 1)) / 16
        z = band & far; plain = far & ~band & (cv2.dilate(fg, np.ones((41, 41), np.uint8)) == 0)
        o["outline_band_px"] = int(z.sum())
        if z.sum() > 400:
            o["outline_residue"] = float(np.percentile(e[z], 95) - np.percentile(e[plain], 95))
        both = (pl == 0) & far
        o["background_drift"] = float(np.abs(pa[both].astype(int) - ra[both].astype(int)).mean())
    return o


runs = json.load(open(f"{D}/runs.json"))
I = f"{D}/inputs"
for g, u in (json.load(open(f"{D}/garment_urls.json")) if os.path.exists(f"{D}/garment_urls.json") else {}).items():
    if not os.path.exists(f"{I}/garment_{g}.jpg"):
        Image.open(io.BytesIO(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"})).read())).convert("RGB").save(f"{CACHE}/garment_{g}.jpg", quality=95)
gpath = lambda g: f"{I}/garment_{g}.jpg" if os.path.exists(f"{I}/garment_{g}.jpg") else f"{CACHE}/garment_{g}.jpg"
P = {p: feats(load(f"{I}/person_{p}.jpg")) for p in sorted({r["person"] for r in runs})}
G = {g: feats(load(gpath(g)), True) for g in sorted({r["garment"] for r in runs})}
rows, ctl = [], {"flipped_caught": 0, "flipped_total": 0, "unflipped_flagged": [], "wrong_garment_sim": [], "wrong_garment_pattern": [], "wrong_garment_colour": [], "other_person_face": []}
F = {}
for r in runs:
    f = feats(load(f"{D}/images/{r['file']}")); F[r["file"]] = f
    s = {**garment_scores(G[r["garment"]], f), **person_scores(P[r["person"]], f)}
    rule = tq.mirror_margin(np.asarray(G[r["garment"]]["im"]), G[r["garment"]]["lab"] == 4, np.asarray(f["im"]), f["lab"] == 4)
    fi, fl_ = np.asarray(f["im"])[:, ::-1], (f["lab"] == 4)[:, ::-1]
    rule_f = tq.mirror_margin(np.asarray(G[r["garment"]]["im"]), G[r["garment"]]["lab"] == 4, fi, fl_)
    s["live_rule"] = rule
    ctl["live_rule_total"] = ctl.get("live_rule_total", 0) + 1
    ctl["live_rule_caught_flipped"] = ctl.get("live_rule_caught_flipped", 0) + bool(rule_f is not None and rule_f < -0.05)
    ctl["live_rule_false_alarms"] = ctl.get("live_rule_false_alarms", 0) + bool(rule is not None and rule < -0.05)
    rows.append({**r, **{k: (round(v, 4) if isinstance(v, float) else v) for k, v in s.items()}})
    fl = garment_scores(G[r["garment"]], f, True).get("mirror_margin")
    if fl is not None:
        ctl["flipped_total"] += 1; ctl["flipped_caught"] += fl < 0
    if (s.get("mirror_margin") or 0) < 0:
        ctl["unflipped_flagged"].append(r["file"])
    for g in G:
        if g != r["garment"]:
            w = garment_scores(G[g], f)
            if w:
                ctl["wrong_garment_sim"].append(w["garment_sim"]); ctl["wrong_garment_pattern"].append(w["pattern_retention"]); ctl["wrong_garment_colour"].append(w["colour_error"])
    for p in P:
        if p != r["person"] and P[p]["face"] and f["face"]:
            ctl["other_person_face"].append(float(P[p]["face"][0] @ f["face"][0]))
    print(r["file"], rows[-1], flush=True)
for k in ("wrong_garment_sim", "wrong_garment_pattern", "wrong_garment_colour", "other_person_face"):
    ctl[k] = {"mean": round(float(np.mean(ctl[k])), 4), "min": round(float(np.min(ctl[k])), 4), "max": round(float(np.max(ctl[k])), 4)} if ctl[k] else None
extra = {}
for n in sorted(os.listdir(I)):
    if n.startswith("live_"):      # live_<case>_<garment>.jpg: a result seen in the shop, garment test only
        g = n[:-4].split("_")[-1]
        lf = feats(load(f"{I}/{n}"))
        extra[n] = {k: round(v, 4) for k, v in garment_scores(G[g], lf).items() if v is not None}
        extra[n]["live_rule"] = round(tq.mirror_margin(np.asarray(G[g]["im"]), G[g]["lab"] == 4, np.asarray(lf["im"]), lf["lab"] == 4), 4)

KEYS = {"face_identity": 1, "face_shape_change": -1, "garment_sim": 1, "pattern_retention": 1, "mirror_margin": 1, "colour_error": -1, "body_error": -1, "shoulder_ratio": 0,
        "outline_residue": -1, "background_drift": -1, "seconds": -1}
models = list(dict.fromkeys(r["model"] for r in rows))
summary, rng = {}, np.random.default_rng(0)
for m in models:
    summary[m] = {}
    for k in KEYS:
        v = [r[k] for r in rows if r["model"] == m and r.get(k) is not None and not (k == "seconds" and r[k] > 25)]
        if v:
            summary[m].setdefault("vram_gb", max([r["vram_gb"] for r in rows if r["model"] == m and r.get("vram_gb")] or [0]) or None)
            summary[m][k] = {"mean": round(float(np.mean(v)), 4), "worst": round(float(min(v) if KEYS[k] > 0 else max(v)), 4), "n": len(v)}


def paired(a, b):
    out = {}
    for k in KEYS:
        A = {(r["person"], r["garment"]): r.get(k) for r in rows if r["model"] == a}; B = {(r["person"], r["garment"]): r.get(k) for r in rows if r["model"] == b}
        d = np.array([B[c] - A[c] for c in A if c in B and A[c] is not None and B[c] is not None and not (k == "seconds" and max(A[c], B[c]) > 25)])
        if len(d) < 4:
            continue
        bs = d[rng.integers(0, len(d), (5000, len(d)))].mean(1); lo, hi = np.percentile(bs, [2.5, 97.5])
        out[k] = {"mean_change": round(float(d.mean()), 4), "ci95": [round(float(lo), 4), round(float(hi), 4)], "pairs": len(d), "clear": bool(lo > 0 or hi < 0)}
    return out


pairs = {f"{b} minus {a}": paired(a, b) for i, a in enumerate(models) for b in models[i + 1:]}
json.dump({"height_px": H, "models": models, "summary": summary, "paired": pairs, "controls": ctl, "live": extra, "cases": rows}, open(f"{OUT}/metrics.json", "w"), indent=1)

# comparison sheets, measured values printed under every picture
def font(s):
    for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"):
        if os.path.exists(p):
            return ImageFont.truetype(p, s)
    return ImageFont.load_default()
show = [m for m in models if not m.endswith("s1000")]; f1, f2 = font(17), font(13); TW, TH = 288, 432
for p in P:
    gs = [g for g in G if any(r["person"] == p and r["garment"] == g for r in rows)]
    S = Image.new("RGB", (12 + (2 + len(show)) * (TW + 12), 44 + len(gs) * (TH + 100)), "white"); d = ImageDraw.Draw(S)
    for i, t in enumerate(["Shopper photo", "Garment photo"] + show):
        d.text((12 + i * (TW + 12), 12), t, fill="black", font=f1)
    for y, g in enumerate(gs):
        yy = 44 + y * (TH + 100)
        for i, m in enumerate(["p", "g"] + show):
            x = 12 + i * (TW + 12)
            r = next((r for r in rows if r["model"] == m and r["person"] == p and r["garment"] == g), None)
            im = P[p]["im"] if m == "p" else G[g]["im"] if m == "g" else F[r["file"]]["im"] if r else None
            if im is None:
                continue
            t = im.copy(); t.thumbnail((TW, TH)); S.paste(t, (x, yy))
            if r:
                v = lambda k, n=2: "-" if r.get(k) is None else f"{r[k]:.{n}f}"
                d.multiline_text((x, yy + TH + 6), f"face {v('face_identity')}  garment {v('garment_sim')}  pattern {v('pattern_retention')}\ncolour error {v('colour_error', 1)}  mirror {v('mirror_margin')}\n"
                                 f"body shift {v('body_error')}  outline {v('outline_residue', 1)}  {v('seconds', 1)} s", fill="#333333", font=f2, spacing=5)
            elif m == "g":
                d.text((x, yy + TH + 6), g, fill="#333333", font=f2)
    S.save(f"{OUT}/sheet_{p}.jpg", quality=88)
print(json.dumps({"summary": summary, "paired": pairs, "controls": ctl, "live": extra}, indent=1))
