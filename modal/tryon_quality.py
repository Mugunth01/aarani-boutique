"""
Checks shared by the live try-on, the training-pair builder and the benchmark. Only numpy and OpenCV, so every rule here can
be tested on a laptop or a free CI machine without a GPU (tests: bench/test_quality.py).

Label numbers are the human parser's: 0 background, 1 face, 2 hair, 3 top, 4 dress, 5 skirt, 6 pants, 7 belt, 10 scarf.
"""
import hashlib

import cv2
import numpy as np

CLOTH = (3, 4, 5, 6, 7, 10)
GRID = (30, 16)          # rows, columns of the garment layout grid

# Limits a generated training pair must meet. Starting values: re-check them on the first set built from real photos.
PAIR_LIMITS = {
    "min_height": 1200,          # px of the target photo
    "min_sharpness": 40.0,       # variance of the Laplacian on the garment
    "garment_area": (0.08, 0.75),   # share of the photo the garment covers
    "face_scale": (0.95, 1.05),  # face size in the plain-clothes picture / face size in the target, before any repair
    "face_iou": 0.80,            # overlap of the two faces, before any repair
    "pose_shift": 0.10,          # mean joint shift in shoulder widths, before any repair
    "garment_left": 0.25,        # share of the garment's pixels still showing in the plain-clothes picture
    "ethnic_left": 0.05,         # share of the plain-clothes picture's clothing still parsed as dress, skirt or scarf
    "mirror_margin": 0.05,       # garment reference must match the target better as shown than flipped
}


# ---------- garment layout: is the outfit worn the right way round? ----------
def layout(rgb, mask):
    """The garment's own box cut into a grid of mean CIELAB colours, plus how much of each cell is garment."""
    m = np.asarray(mask).astype(np.uint8)
    n, cc, st, _ = cv2.connectedComponentsWithStats(m)
    if n > 1:                                                     # drop specks, keep the outfit (two-piece sets included)
        m = np.isin(cc, [i for i in range(1, n) if st[i, 4] > 0.02 * st[1:, 4].max()]).astype(np.uint8)
    if m.sum() < 400:
        return None
    ys, xs = np.where(m)
    box = np.s_[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    lab = cv2.cvtColor((np.asarray(rgb)[box] / 255.0).astype(np.float32), cv2.COLOR_RGB2LAB)
    w = m[box].astype(np.float32)
    size = (GRID[1], GRID[0])
    cover = cv2.resize(w, size, interpolation=cv2.INTER_AREA)
    mean = cv2.resize(lab * w[..., None], size, interpolation=cv2.INTER_AREA) / np.maximum(cover, 1e-3)[..., None]
    return mean, cover


def _layout_match(a, b):
    (ca, wa), (cb, wb) = a, b
    both = np.minimum(wa, wb)
    if both.sum() < 20:
        return 0.0
    d = np.linalg.norm(ca - cb, axis=2)
    colour = float((np.exp(-(d / 18.0) ** 2) * both).sum() / both.sum())
    shape = float(both.sum() / np.maximum(wa, wb).sum())
    return 0.7 * colour + 0.3 * shape


def mirror_margin(garment_rgb, garment_mask, worn_rgb, worn_mask):
    """Match as worn minus match after flipping. Clearly negative = the outfit came out mirror-image (pallu on the wrong side)."""
    a, b = layout(garment_rgb, garment_mask), layout(worn_rgb, worn_mask)
    if a is None or b is None:
        return None
    flipped = (b[0][:, ::-1], b[1][:, ::-1])
    return _layout_match(a, b) - _layout_match(a, flipped)


def register(moving, fixed):
    """Lays an edited picture back onto the original (zoom, turn and shift from ORB features, refined with ECC). Arrays in, array out.
    Only for edits that leave the clothes alone (completing a half photo, headwear): a new outfit misleads it."""
    f = cv2.cvtColor(np.asarray(fixed), cv2.COLOR_RGB2GRAY)
    m = cv2.cvtColor(np.asarray(moving), cv2.COLOR_RGB2GRAY)
    h, w = f.shape
    warp = None
    try:
        orb = cv2.ORB_create(4000)
        k1, d1 = orb.detectAndCompute(m, None)
        k2, d2 = orb.detectAndCompute(f, None)
        if d1 is not None and d2 is not None:
            matches = sorted(cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True).match(d1, d2), key=lambda x: x.distance)[:600]
            if len(matches) >= 12:
                src = np.float32([k1[x.queryIdx].pt for x in matches]); dst = np.float32([k2[x.trainIdx].pt for x in matches])
                warp, _ = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=3.0)
    except Exception as e:
        print("feature alignment skipped:", e)
    def sane(M):   # a real registration is a small shift / zoom; anything bigger is a mismatch, so leave the image alone
        if M is None:
            return False
        sc = abs(np.linalg.det(M[:, :2])) ** 0.5
        return 0.85 < sc < 1.18 and abs(M[0, 2]) < 0.12 * w and abs(M[1, 2]) < 0.12 * h
    if not sane(warp):
        warp = np.eye(2, 3, dtype=np.float32)
    try:
        init = cv2.invertAffineTransform(warp).astype(np.float32)   # ECC wants the map from fixed to moving coordinates
        _, ecc = cv2.findTransformECC(f.astype(np.float32) / 255, m.astype(np.float32) / 255, init, cv2.MOTION_AFFINE,
                                       (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 80, 1e-5), None, 5)
        if not sane(cv2.invertAffineTransform(ecc)):
            raise RuntimeError("ECC drifted")
        out = cv2.warpAffine(np.asarray(moving), ecc, (w, h), flags=cv2.INTER_LINEAR + cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    except Exception as e:
        print("ECC refinement skipped:", e)
        out = cv2.warpAffine(np.asarray(moving), warp, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    # keep the registration only if it really brings the two pictures closer
    off = lambda x: float(np.abs(cv2.GaussianBlur(np.asarray(x), (9, 9), 0).astype(np.int16) - cv2.GaussianBlur(np.asarray(fixed), (9, 9), 0).astype(np.int16)).mean())
    return out if off(out) < 0.97 * off(moving) else np.asarray(moving)


# ---------- the face ----------
def face_fit(face_from, face_to):
    """The zoom and shift that put one face mask onto another: (2x3 matrix, scale, overlap afterwards)."""
    f, t = np.asarray(face_from).astype(np.uint8), np.asarray(face_to).astype(np.uint8)
    if f.sum() < 60 or t.sum() < 60:
        return None
    def stats(m):
        ys, xs = np.where(m)
        lo, hi = np.percentile(ys, [2, 98]); l, r = np.percentile(xs, [2, 98])
        return (l + r) / 2, (lo + hi) / 2, np.sqrt(max(1.0, (hi - lo) * (r - l)))
    (fx, fy, fs), (tx, ty, ts) = stats(f), stats(t)
    s = float(ts / fs)
    M = np.array([[s, 0, tx - s * fx], [0, s, ty - s * fy]], np.float32)
    moved = cv2.warpAffine(f, M, (t.shape[1], t.shape[0]), flags=cv2.INTER_NEAREST).astype(bool)
    return M, s, float((moved & (t > 0)).sum() / max(1, (moved | (t > 0)).sum()))


def face_points(detect, rgb, box):
    """68 landmarks from a close-up. detect(rgb) returns DWPose's normalised "faces" array (-1 = not seen)."""
    x0, y0, x1, y1 = box
    c = rgb[y0:y1, x0:x1]
    if min(c.shape[:2]) < 24:
        return None
    k = 640 / max(c.shape[:2])
    # shoulders help the body model find the person, so the close-up sits on a taller neutral canvas
    big = cv2.resize(c, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC)
    f = np.asarray(detect(big), float).reshape(-1, 2)[:68]
    seen = (f >= 0).all(axis=1)
    return np.c_[f * [big.shape[1] / k, big.shape[0] / k] + [x0, y0], seen]


def face_fit_points(p_from, p_to):
    """Zoom, turn and shift between two sets of face landmarks: (2x3 matrix, scale, turn in degrees, leftover error in face widths)."""
    if p_from is None or p_to is None:
        return None
    a, b = np.asarray(p_from, float), np.asarray(p_to, float)
    ok = (a[:, 2] > 0) & (b[:, 2] > 0)
    if ok.sum() < 40:
        return None
    M, _ = cv2.estimateAffinePartial2D(a[ok, :2].astype(np.float32), b[ok, :2].astype(np.float32), method=cv2.LMEDS)
    if M is None:
        return None
    s, turn = float(np.hypot(M[0, 0], M[1, 0])), float(np.degrees(np.arctan2(M[1, 0], M[0, 0])))
    left = np.linalg.norm(a[ok, :2] @ M[:, :2].T + M[:, 2] - b[ok, :2], axis=1).mean() / max(1.0, np.ptp(b[ok, 0]))
    return M.astype(np.float32), s, turn, float(left)


def feather(base, top, mask, k):
    m = cv2.GaussianBlur(np.asarray(mask).astype(np.float32), (k | 1, k | 1), 0)[..., None]
    a, b = np.asarray(base).astype(np.float32), np.asarray(top).astype(np.float32)
    return (a * (1 - m) + b * m).clip(0, 255).astype(np.uint8)


def restore_person(orig, edited, lab_orig, lab_edit, points_orig=None, points_edit=None):
    """After a full redraw of the shopper's photo, puts back the shopper's own face and background.

    The face is zoomed to the size the redrawn head has, so eyes, nose and mouth stay in proportion. The background behind the
    old silhouette, including its soft edge, is painted in from the surroundings, so no outline is left. Fabric that the parser
    misses (sheer dupattas, tassels) is kept: a pixel counts as background only if it also looks like the background.
    Returns (image, info). info["ok"] is False when the face could not be placed safely; the redraw is then returned as it is."""
    o, e = np.asarray(orig), np.asarray(edited)
    lo, le = np.asarray(lab_orig), np.asarray(lab_edit)
    h, w = o.shape[:2]
    k = max(5, (w // 120) | 1)
    fit = face_fit(lo == 1, le == 1)
    if fit is None:
        return e, {"ok": False, "why": "no face found", "face_scale": None}
    M, s, iou = fit
    info = {"face_scale": round(s, 3), "face_overlap": round(iou, 3), "face_tilt": None, "face_error": None}
    pts = face_fit_points(points_orig, points_edit)                   # landmarks also follow a turned head; the outline does not
    if pts:
        M, s = pts[0], pts[1]
        moved = cv2.warpAffine((lo == 1).astype(np.uint8), M, (w, h), flags=cv2.INTER_NEAREST) > 0
        iou = float((moved & (le == 1)).sum() / max(1, (moved | (le == 1)).sum()))
        info.update(face_scale=round(s, 3), face_overlap=round(iou, 3), face_tilt=round(pts[2], 1), face_error=round(pts[3], 4))
    if not 0.72 < s < 1.39 or iou < 0.75 or (pts and pts[3] > 0.045):
        return e, {**info, "ok": False, "why": "the redrawn head does not match the shopper's"}
    # background behind the person: everything within a soft edge of the old silhouette is painted in, then used
    ring = max(9, (w // 45) | 1)
    person = cv2.dilate((lo != 0).astype(np.uint8), np.ones((ring, ring), np.uint8))
    q = (max(1, w // 4), max(1, h // 4))
    small = cv2.inpaint(cv2.resize(o, q, interpolation=cv2.INTER_AREA), (cv2.resize(person, q, interpolation=cv2.INTER_AREA) > 0).astype(np.uint8) * 255, 7, cv2.INPAINT_TELEA)
    behind = cv2.resize(small, (w, h), interpolation=cv2.INTER_CUBIC)
    behind = feather(o, behind, person > 0, ring // 2)
    same = np.abs(cv2.GaussianBlur(e, (7, 7), 0).astype(np.int16) - cv2.GaussianBlur(behind, (7, 7), 0).astype(np.int16)).mean(axis=2) < 26
    bg = (le == 0) & same
    bg = cv2.morphologyEx(bg.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    base = feather(e, behind, cv2.erode(bg, np.ones((3, 3), np.uint8)), 5)
    # the shopper's face at the size of the redrawn head
    face = cv2.warpAffine(o, M, (w, h), flags=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    mine = cv2.warpAffine((lo == 1).astype(np.uint8), M, (w, h), flags=cv2.INTER_NEAREST)
    core = cv2.erode(mine & (le == 1).astype(np.uint8), np.ones((k, k), np.uint8))
    return feather(base, face, core, k), {**info, "ok": True, "why": None}


# ---------- training pairs ----------
def pose_shift(a, b, joints=(0, 2, 3, 4, 5, 6, 7)):
    """Mean joint shift in shoulder widths. a, b: arrays of [x, y, confidence] in pixels, OpenPose order (0 nose, 2-4 and 5-7 arms)."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    j = [i for i in joints if a[i, 2] > 0.4 and b[i, 2] > 0.4]
    width = np.linalg.norm(a[2, :2] - a[5, :2])
    if len(j) < 4 or width < 5:
        return None
    return float(np.linalg.norm(a[j, :2] - b[j, :2], axis=1).mean() / width)


def score_pair(target, raw_plain, garment_ref, lab_target, lab_plain, lab_ref=None, pose_target=None, pose_plain=None):
    """Measures one generated pair. raw_plain is the picture as the editor returned it, before any repair, so the repair
    cannot hide a bad edit."""
    t, p, g = np.asarray(target), np.asarray(raw_plain), np.asarray(garment_ref)
    lt, lp = np.asarray(lab_target), np.asarray(lab_plain)
    cloth = np.isin(lt, CLOTH)
    core = cv2.erode(cloth.astype(np.uint8), np.ones((7, 7), np.uint8)).astype(bool)
    grey = cv2.cvtColor(t, cv2.COLOR_RGB2GRAY)
    s = {"height": int(t.shape[0]), "garment_area": float(cloth.mean()),
         "sharpness": float(cv2.Laplacian(grey, cv2.CV_64F)[core].var()) if core.sum() > 100 else 0.0,
         "garment_cut_off": bool(cloth[-max(2, t.shape[0] // 200):].any())}
    fit = face_fit(lt == 1, lp == 1)
    ft, fp = lt == 1, lp == 1
    s["face_scale"] = None if fit is None else float(fit[1])
    s["face_iou"] = float((ft & fp).sum() / max(1, (ft | fp).sum()))
    s["pose_shift"] = None if pose_target is None or pose_plain is None else pose_shift(pose_target, pose_plain)
    f = lambda x: cv2.cvtColor((cv2.GaussianBlur(x, (5, 5), 0) / 255.0).astype(np.float32), cv2.COLOR_RGB2LAB)
    if p.shape == t.shape and core.any():
        s["garment_left"] = float((np.linalg.norm(f(t) - f(p), axis=2)[core] < 9).mean())
    else:
        s["garment_left"] = 1.0
    pc = np.isin(lp, CLOTH)
    s["ethnic_left"] = float(np.isin(lp, (4, 5, 10)).sum() / max(1, pc.sum()))
    ref_mask = np.isin(np.asarray(lab_ref), CLOTH) if lab_ref is not None else None
    s["mirror_margin"] = None if ref_mask is None else mirror_margin(g, ref_mask, t, cloth)
    return s


def pair_problems(s, limits=PAIR_LIMITS):
    """Reasons to reject a pair (empty = keep it). A value that could not be measured is a reason too."""
    L, out = limits, []
    def need(key, ok, text):
        if s.get(key) is None:
            out.append(f"{key} could not be measured")
        elif not ok(s[key]):
            out.append(f"{text} ({s[key]:.2f})")
    need("height", lambda v: v >= L["min_height"], "photo too small")
    need("sharpness", lambda v: v >= L["min_sharpness"], "garment not sharp")
    need("garment_area", lambda v: L["garment_area"][0] <= v <= L["garment_area"][1], "garment covers too little or too much")
    need("face_scale", lambda v: L["face_scale"][0] <= v <= L["face_scale"][1], "face changed size")
    need("face_iou", lambda v: v >= L["face_iou"], "face moved")
    need("pose_shift", lambda v: v <= L["pose_shift"], "pose changed")
    need("garment_left", lambda v: v <= L["garment_left"], "original garment still visible")
    need("ethnic_left", lambda v: v <= L["ethnic_left"], "drape or dupatta still visible")
    need("mirror_margin", lambda v: v >= L["mirror_margin"], "garment reference is mirrored or does not match")
    return out


# ---------- manifest and splits ----------
REQUIRED = ("pair_id", "garment_id", "split", "target_origin", "licence", "rights_holder", "person_consent", "training_allowed", "files")
REAL_ORIGINS = ("boutique-photo", "customer-photo", "licensed-dataset")


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def dhash(rgb):
    g = cv2.resize(cv2.cvtColor(np.asarray(rgb), cv2.COLOR_RGB2GRAY), (17, 16), interpolation=cv2.INTER_AREA).astype(int)
    return "".join("1" if v else "0" for v in (g[:, 1:] > g[:, :-1]).flatten())


def split_for(garment_id):
    """The same garment always lands in the same split: 80% train, 10% validation, 10% test."""
    n = int(hashlib.sha1(garment_id.encode()).hexdigest(), 16) % 100
    return "train" if n < 80 else "val" if n < 90 else "test"


def manifest_problems(rows, split="train", min_pairs=200, allow_synthetic_targets=False, near=24):
    """Everything that must stop a training run (empty = go). rows: the whole manifest, all splits."""
    out = []
    for r in rows:
        miss = [k for k in REQUIRED if r.get(k) in (None, "", {})]
        if miss:
            out.append(f"{r.get('pair_id', '?')}: missing {', '.join(miss)}")
    use = [r for r in rows if r.get("split") == split and not r.get("rejected")]
    bad = sorted({r["garment_id"] for r in use if not r.get("training_allowed")})
    if bad:
        out.append(f"not cleared for training: {', '.join(bad)}")
    synth = sorted({r["garment_id"] for r in use if r.get("target_origin") not in REAL_ORIGINS})
    if synth and not allow_synthetic_targets:
        out.append(f"targets that are not real photographs: {len(synth)} garments, for example {synth[0]}")
    if any(r.get("mirrored") for r in use):
        out.append("a garment reference is mirrored while its target is not")
    by = {}
    for r in rows:
        if not r.get("rejected"):
            by.setdefault(r.get("garment_id"), set()).add(r.get("split"))
    leak = sorted(g for g, s in by.items() if len(s) > 1)
    if leak:
        out.append(f"garments in more than one split: {', '.join(leak)}")
    seen = {}
    for r in rows:
        h = r.get("target_dhash")
        if h and not r.get("rejected"):
            seen.setdefault(r["garment_id"], (r["split"], h))
    items = list(seen.items())
    for i, (g1, (s1, h1)) in enumerate(items):
        for g2, (s2, h2) in items[i + 1:]:
            if s1 != s2 and sum(a != b for a, b in zip(h1, h2)) <= near:
                out.append(f"near-identical photos in different splits: {g1} ({s1}) and {g2} ({s2})")
    if len(use) < min_pairs:
        out.append(f"only {len(use)} usable pairs, at least {min_pairs} needed")
    return out
