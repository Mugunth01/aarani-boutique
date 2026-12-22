"""
Runs the current face and background repair again on stored raw model outputs, on a CPU, so the repair can be tuned without the GPU.
  python bench/reprocess.py bench/phase2     (needs the fashn-vton package; only its pose model and parser are loaded)
Reads raw/<model>__<person>__<garment>.jpg, writes images/ as model name "...+repair" and adds the rows to runs.json.
"""
import json, os, sys, time
import cv2
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "modal"))
import tryon_quality as tq
from fashn_human_parser import FashnHumanParser
from fashn_vton.dwpose import DWposeDetector
from huggingface_hub import hf_hub_download

D = sys.argv[1]
for f in ("dwpose/yolox_l.onnx", "dwpose/dw-ll_ucoco_384.onnx"):
    path = None
    for repo, name in (("fashn-ai/DWPose", os.path.basename(f)), ("fashn-ai/fashn-vton-1.5", f)):
        try:
            path = hf_hub_download(repo, name); break
        except Exception as e:
            print(repo, name, type(e).__name__)
    os.makedirs("/tmp/dwpose", exist_ok=True)
    os.path.exists(f"/tmp/{f}") or os.symlink(path, f"/tmp/{f}")
pose, parser = DWposeDetector(checkpoints_dir="/tmp/dwpose", device="cpu"), FashnHumanParser(device="cpu")


def labels(a):
    l = np.asarray(parser.predict(Image.fromarray(a))).astype(np.uint8)
    return l if l.shape == a.shape[:2] else cv2.resize(l, (a.shape[1], a.shape[0]), interpolation=cv2.INTER_NEAREST)


def points(a, lab):
    ys, xs = np.where(lab == 1)
    if len(ys) < 60:
        return None
    s = max(np.ptp(xs), np.ptp(ys)) + 1; cx = (xs.min() + xs.max()) / 2; h, w = lab.shape
    box = tuple(int(v) for v in (max(0, cx - s), max(0, ys.min() - .5 * s), min(w, cx + s), min(h, ys.max() + .5 * s)))
    return tq.face_points(lambda x: pose(x[..., ::-1])["faces"], a, box)


rows = [r for r in json.load(open(f"{D}/runs.json")) if not r["model"].endswith("+repair")]
new, cache = [], {}
for r in rows:
    raw = f"{D}/raw/{r['file']}"
    if not os.path.exists(raw) or "half" in r["person"]:
        continue
    if r["person"] not in cache:
        o = Image.open(f"{D}/inputs/person_{r['person']}.jpg").convert("RGB"); o.thumbnail((1024, 1536)); o = np.asarray(o)
        lo = labels(o); cache[r["person"]] = (o, lo, points(o, lo))
    o, lo, po = cache[r["person"]]
    first = np.asarray(Image.open(raw).convert("RGB"))
    for way in ("registered", "asis"):              # does laying the picture back onto the original help or hurt?
        t0 = time.time(); e = tq.register(first, o) if way == "registered" else first; le = labels(e)
        out, info = tq.restore_person(o, e, lo, le, po, points(e, le))
        m = f"{r['model']}+{way}+repair"; f = f"{m}__{r['person']}__{r['garment']}.jpg"
        Image.fromarray(out).save(f"{D}/images/{f}", quality=92)
        new.append({**{k: r[k] for k in ("person", "garment", "mode", "lora", "round")}, "model": m, "file": f, "seconds": r["seconds"], "checks": [info]})
        print(f, info, round(time.time() - t0, 1), "s", flush=True)
json.dump(rows + new, open(f"{D}/runs.json", "w"), indent=1)
