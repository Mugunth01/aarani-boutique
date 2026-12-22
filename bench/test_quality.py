"""Tests for modal/tryon_quality.py. Run: python bench/test_quality.py   (needs numpy, opencv; no GPU, no network)"""
import os, sys
import cv2
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "modal"))
import tryon_quality as q

H, W = 1344, 896


def person(face_k=1.0, saree=False, flip=False):
    """A drawn shopper: gradient wall, hair, face with eyes, clothes. Returns (rgb, labels)."""
    y = np.linspace(170, 205, H)[:, None]
    im = np.repeat((y + np.linspace(-6, 6, W)[None]).astype(np.uint8)[..., None], 3, 2)
    lab = np.zeros((H, W), np.uint8); cx, cy = 448, 170; f = lambda v: int(round(v * face_k))
    cv2.ellipse(im, (cx, cy), (f(75), f(100)), 0, 0, 360, (35, 28, 26), -1, cv2.LINE_AA); cv2.ellipse(lab, (cx, cy), (f(75), f(100)), 0, 0, 360, 2, -1)
    body = np.array([[cx - f(140), 300], [cx + f(140), 300], [cx + f(120), 1240], [cx - f(120), 1240]])
    cv2.fillPoly(im, [body], (160, 20, 40) if saree else (30, 30, 32), cv2.LINE_AA); cv2.fillPoly(lab, [body], 4 if saree else 3)
    if saree:   # gold border and pallu on one side only
        p = np.array([[cx + f(60), 300], [cx + f(140), 300], [cx + f(190), 1000], [cx + f(90), 1000]])
        cv2.fillPoly(im, [p], (212, 170, 60), cv2.LINE_AA); cv2.fillPoly(lab, [p], 10)
    cv2.rectangle(im, (cx - f(28), cy + f(60)), (cx + f(28), 305), (150, 105, 80), -1); cv2.rectangle(lab, (cx - f(28), cy + f(60)), (cx + f(28), 305), 16, -1)
    cv2.ellipse(im, (cx, cy + f(10)), (f(52), f(70)), 0, 0, 360, (176, 126, 98), -1, cv2.LINE_AA); cv2.ellipse(lab, (cx, cy + f(10)), (f(52), f(70)), 0, 0, 360, 1, -1)
    for s in (-1, 1):
        cv2.circle(im, (cx + s * f(22), cy), f(7), (20, 15, 15), -1, cv2.LINE_AA)
    cv2.ellipse(im, (cx, cy + f(45)), (f(18), f(6)), 0, 0, 360, (140, 60, 60), -1, cv2.LINE_AA)
    if flip:
        im, lab = im[:, ::-1].copy(), lab[:, ::-1].copy()
    return im, lab


def edges(im, mask):
    g = cv2.cvtColor(im, cv2.COLOR_RGB2GRAY).astype(np.float32)
    return float(np.percentile(cv2.magnitude(cv2.Scharr(g, cv2.CV_32F, 1, 0), cv2.Scharr(g, cv2.CV_32F, 0, 1))[mask] / 16, 99))


def test_restore_keeps_face_proportions_and_leaves_no_outline():
    (o, lo), (e, le) = person(1.0), person(0.86, saree=True)
    out, info = q.restore_person(o, e, lo, le)
    assert info["ok"] and abs(info["face_scale"] - 0.86) < 0.03, info
    # eye distance follows the redrawn head: dark eye pixels sit where the smaller head has them
    row = cv2.cvtColor(out[165:176], cv2.COLOR_RGB2GRAY).min(0); x = np.where(row[412:485] < 60)[0] + 412
    assert abs((x.max() - x.min()) - 0.86 * (44 + 14)) < 6, (x.min(), x.max())
    old = cv2.dilate((lo != 0).astype(np.uint8), np.ones((9, 9))) - cv2.erode((lo != 0).astype(np.uint8), np.ones((9, 9)))
    free = cv2.dilate((le != 0).astype(np.uint8), np.ones((21, 21))) == 0
    assert edges(out, (old > 0) & free) < 3, edges(out, (old > 0) & free)


def test_landmarks_follow_a_turned_head():
    a = np.c_[np.random.default_rng(0).uniform([400, 100], [500, 250], (68, 2)), np.ones(68)]
    th, s = np.radians(8), 0.9; R = s * np.array([[np.cos(th), -np.sin(th)], [np.sin(th), np.cos(th)]])
    b = np.c_[a[:, :2] @ R.T + [30, 12], np.ones(68)]
    M, scale, turn, left = q.face_fit_points(a, b)
    assert abs(scale - s) < .01 and abs(turn - 8) < .2 and left < .005
    b[:, 0] = 450 + (b[:, 0] - 450) * .6                      # a face turned sideways cannot be fitted by zoom and turn
    assert q.face_fit_points(a, b)[3] > .045


def test_register_leaves_a_picture_alone_that_is_already_in_place():
    (o, _), (e, _) = person(1.0), person(1.0)
    assert np.array_equal(q.register(e, o), e)


def test_sheer_fabric_missed_by_the_parser_is_kept():
    (o, lo), (e, le) = person(1.0), person(1.0, saree=True)
    le2 = le.copy(); le2[le == 10] = 0                       # parser calls the pallu background
    out, info = q.restore_person(o, e, lo, le2)
    area = cv2.erode((le == 10).astype(np.uint8), np.ones((25, 25))).astype(bool)
    assert np.abs(out[area].astype(int) - e[area].astype(int)).mean() < 4


def test_wrong_head_is_refused():
    (o, lo), (e, le) = person(1.0), person(0.6, saree=True)
    assert not q.restore_person(o, e, lo, le)[1]["ok"]


def test_mirror():
    (g, lg), (r, lr), (m, lm) = person(1.0, True), person(0.9, True), person(0.9, True, True)
    c = lambda l: np.isin(l, q.CLOTH)
    assert q.mirror_margin(g, c(lg), r, c(lr)) > 0.05 and q.mirror_margin(g, c(lg), m, c(lm)) < -0.05


def test_pair_filter():
    (t, lt), (p, lp) = person(1.0, True), person(1.0, False)
    pose = np.array([[448, 170, 1], [448, 300, 1], [330, 320, 1], [310, 520, 1], [300, 700, 1], [566, 320, 1], [586, 520, 1], [596, 700, 1]], float)
    base = dict(target=t, raw_plain=p, garment_ref=t, lab_target=lt, lab_plain=lp, lab_ref=lt, pose_target=pose, pose_plain=pose)
    lim = {**q.PAIR_LIMITS, "min_sharpness": 0}              # flat drawings have no texture
    bad = lambda **k: " | ".join(q.pair_problems(q.score_pair(**{**base, **k}), lim))
    assert bad() == "", bad()
    assert "mirrored" in bad(garment_ref=t[:, ::-1], lab_ref=lt[:, ::-1])
    assert "still visible" in bad(raw_plain=t, lab_plain=lt)
    s, ls = person(0.86); assert "face changed size" in bad(raw_plain=s, lab_plain=ls)
    moved = pose.copy(); moved[:, 0] += 60; assert "pose changed" in bad(pose_plain=moved)
    assert "could not be measured" in bad(pose_plain=None)


def row(i, g, split="train", **k):
    return {"pair_id": f"{g}_{i}", "garment_id": g, "split": split, "target_origin": "boutique-photo", "licence": "owned", "rights_holder": "Boutique", "person_consent": "signed",
            "training_allowed": True, "files": {"target": "x"}, **k}


def test_manifest():
    ok = [row(i, f"g{i}") for i in range(200)]
    assert q.manifest_problems(ok) == []
    has = lambda rows, text, **k: any(text in p for p in q.manifest_problems(rows, **k))
    assert has(ok + [row(0, "g5", "test")], "more than one split")
    assert has(ok[:50], "at least 200")
    assert has(ok + [row(0, "ai", target_origin="ai-generated")], "not real photographs")
    assert has(ok + [row(0, "x", training_allowed=False)], "not cleared")
    assert has(ok + [row(0, "y", licence="")], "missing licence")
    assert has(ok + [row(0, "z", mirrored=True)], "mirrored")
    h = "01" * 128
    assert has(ok + [row(0, "a", target_dhash=h), row(0, "b", "test", target_dhash="11" + h[2:])], "near-identical")
    assert q.split_for("w-saree-temple") == q.split_for("w-saree-temple")


if __name__ == "__main__":
    for n, f in list(globals().items()):
        if n.startswith("test_"):
            f(); print("ok  ", n)
