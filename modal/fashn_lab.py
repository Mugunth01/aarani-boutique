"""
Aarani Model lab: FASHN VTON v1.5 on a Modal H100, for testing photos and settings (admin only).
Separate from the live try-on app (modal/fashn_tryon.py, L4), so testing never changes the shop.

Cost guard
    - the GPU exists only while working; it turns off 60 s after the last test (billing stops)
    - at most one H100 at a time, 5-minute cap per request
    - paid from Modal's monthly free credit; the workspace spend limit stays at $0

Deployed by .github/workflows/deploy-lab.yml, which registers the URL with the Supabase `lab` function.

POST /run  {key, mode, person_b64, garment_b64, category, garment_photo_type, steps, guidance, seed, samples, segmentation_free, skip_cfg,
            accessory, accessory_prompt}   accessory=true adds headwear from the garment photo in a second pass
           mode: tryon (FASHN) | edit (Qwen dresses the photo) | catalogue (shopper's face on the boutique photo)
                 | extend (half photo to full length) | extend_tryon | extend_edit
           -> {images: [jpeg base64], seconds, cold_seconds, gpu, checks}
GET  /warm (header X-Tryon-Key) -> {ok, cold_seconds}
Every endpoint needs the shared key. The face, background and mirror rules live in modal/tryon_quality.py (tested by bench/test_quality.py).
POST /tryon {key, person_b64, garment_url, category, accessory} -> PNG   (the shop's AI Studio, tuned settings)
"""
import modal
import tryon_quality as tq

app = modal.App("aarani-lab")

image = (
    modal.Image.from_registry("nvidia/cuda:12.4.1-cudnn-runtime-ubuntu22.04", add_python="3.11")
    .apt_install("git", "libgl1", "libglib2.0-0")
    .run_commands(
        "git clone --depth 1 https://github.com/fashn-AI/fashn-vton-1.5.git /opt/fashn",
        "cd /opt/fashn && pip install -e .",
        "pip install 'fastapi[standard]' requests",
        "cd /opt/fashn && python scripts/download_weights.py --weights-dir /opt/weights",
    )
    # accessories pass: Qwen-Image-Edit-2509 (Apache-2.0) adds headwear the try-on model leaves out
    .pip_install("diffusers>=0.36", "transformers>=4.51,<5", "accelerate", "peft", "sentencepiece")
    .env({"HF_HOME": "/cache/hf", "HF_HUB_ENABLE_HF_TRANSFER": "0"})
    .add_local_python_source("tryon_quality")
)
EDIT_MODEL = "Qwen/Qwen-Image-Edit-2511"   # Apache-2.0; better identity consistency than 2509
LIGHTNING = ("lightx2v/Qwen-Image-Edit-2511-Lightning", "Qwen-Image-Edit-2511-Lightning-8steps-V1.0-bf16.safetensors")
ACC_PROMPT = ("Add the headwear and head accessories that the person in image 2 wears (for example a turban or safa, cap, "
              "dupatta over the head, or maang tikka) onto the person in image 1, matching their colour, fabric, embroidery "
              "and wrapping style. Keep the face, skin, hairline, body, pose, clothing, lighting and background of image 1 exactly the same. "
              "If image 2 shows no headwear, change nothing.")
EDIT_PROMPT = ("Image 2 shows a garment on a plain background. Dress the person in image 1 in exactly this garment: the same fabric "
               "colours, zari border, woven motifs, pallu, pleats, blouse colour and sleeve length, draped naturally on their body. Keep the "
               "person's face, hair, skin tone, body shape, pose, hands, camera framing and the background of image 1 exactly the same. "
               "Photorealistic photograph.")
CAT_PROMPT = ("Show the person from image 1 as the model in image 2: the same face, facial features, skin tone and hairstyle as "
              "image 1, wearing exactly the outfit from image 2, in exactly the same pose, camera angle, full-length framing, lighting and "
              "background as image 2. Do not add jewellery, bangles or accessories that image 2 does not show. Photorealistic photograph.")
EXT_PROMPT = ("This photo is cut off at the bottom. Complete it as a full-length photograph of the same person standing upright, head to feet, "
              "feet on the floor, natural body proportions for their build, arms relaxed. Continue the same clothes, lighting and background "
              "into the empty area. Do not change, move or resize anything that is already visible.")
PLAIN_PROMPT = ("Change only the clothes: dress the person in {outfit}. Remove the saree, lehenga, dupatta, kurta or gown completely. "
                "Keep the face, hair, skin tone, body shape, pose, hands, feet, camera framing, lighting and background exactly the same. "
                "Photorealistic photograph.")
PLAIN_OUTFITS = ["a plain white crew-neck t-shirt and blue jeans", "a plain black fitted tank top and black trousers",
                 "a plain grey short-sleeve t-shirt and beige trousers"]
cache = modal.Volume.from_name("aarani-hf-cache", create_if_missing=True)
train_vol = modal.Volume.from_name("aarani-train", create_if_missing=True)   # training pairs and our own LoRAs
GPU = "H100"


@app.cls(
    image=image,
    gpu=GPU,
    volumes={"/cache": cache, "/train": train_vol},
    secrets=[modal.Secret.from_name("aarani-tryon")],
    scaledown_window=60,   # off one minute after the last test
    timeout=600,
    max_containers=1,      # never more than one H100 (lab and shop share it; requests queue)
)
class Lab:
    @modal.enter()
    def load(self):
        import time
        t0 = time.time()
        from fashn_vton import TryOnPipeline

        self.pipe = TryOnPipeline(weights_dir="/opt/weights")
        self.cold = round(time.time() - t0, 1)   # model load time, reported once with the first result
        self.reported = False
        self.cached = False
        self.editor = None   # loaded on first use only, so plain try-on tests start fast
        import threading
        self.lock = threading.Lock()

    def _editor(self):
        """Qwen-Image-Edit, with the 8-step Lightning LoRA when it loads (about 8x faster); weights are cached in the volume."""
        if self.editor is None:
            import time
            import torch
            from diffusers import QwenImageEditPlusPipeline
            t0 = time.time()
            pipe = QwenImageEditPlusPipeline.from_pretrained(EDIT_MODEL, torch_dtype=torch.bfloat16).to("cuda")
            self.fast = False
            try:
                pipe.load_lora_weights(LIGHTNING[0], weight_name=LIGHTNING[1])
                pipe.fuse_lora()
                self.fast = True
            except Exception as e:
                print("Lightning LoRA not loaded, using full steps:", e)
            self.editor = pipe
            cache.commit()
            self.edit_load = round(time.time() - t0, 1)
        return self.editor

    def _box(self, im, labels, grow_w, grow_up, grow_down):
        """Box around the labelled region (face, or face + headwear), widened, clamped to the image."""
        import numpy as np
        lab = np.asarray(self.pipe.hp_model.predict(im))
        h, w = lab.shape
        m = np.isin(lab, labels)
        if not m.any():
            return None
        ys, xs = np.where(m)
        x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
        fw, fh = x1 - x0 + 1, y1 - y0 + 1
        size = max(fw, fh)
        cx = (x0 + x1) / 2
        bx0, bx1 = cx - size * grow_w, cx + size * grow_w
        by0, by1 = y0 - size * grow_up, y1 + size * grow_down
        sx, sy = im.size[0] / w, im.size[1] / h
        W, H = im.size
        return (int(max(0, bx0 * sx)), int(max(0, by0 * sy)), int(min(W, bx1 * sx)), int(min(H, by1 * sy)))

    def _accessorize(self, results, garment, prompt):
        """Edits only a close-up crop around each head, so the head is big and stays in place, then pastes it back.
        The reference is a close-up of the headwear in the garment photo, so the model copies the turban, not the face."""
        import torch
        pipe = self._editor()
        self._use_lora(None)                                          # the dressing LoRA was not trained for heads
        import numpy as np
        if not (np.asarray(self.pipe.hp_model.predict(garment)) == 9).any():
            self.acc_errors = []                                      # the garment photo shows no headwear: nothing to add
            return results
        ref_box = self._box(garment, [9, 1], 1.4, 0.9, 0.5)          # hat + face of the garment model
        ref = garment.crop(ref_box) if ref_box else garment
        out, errors = [], []
        for n, im in enumerate(results):
            box = self._box(im, [1], 1.6, 1.8, 1.0)                    # room above the head for a turban
            if not box:
                out.append(im); errors.append(f"result {n + 1}: no face found"); continue
            crop = im.crop(box)
            cw, ch = crop.size
            k = 1024 / max(cw, ch)
            W, H = max(256, int(cw * k) // 16 * 16), max(256, int(ch * k) // 16 * 16)
            res = pipe(image=[crop.resize((W, H)), ref], prompt=prompt, negative_prompt=" ",
                       num_inference_steps=8 if self.fast else 40, true_cfg_scale=1.0 if self.fast else 4.0,
                       generator=torch.Generator("cuda").manual_seed(n), height=H, width=W).images[0]
            try:
                fixed = self._head_only(crop, res.resize((cw, ch)))
            except Exception as e:
                out.append(im); errors.append(f"result {n + 1}: {e}"); continue
            whole = im.copy()
            whole.paste(fixed, box[:2])
            out.append(whole)
        self.acc_errors = errors
        return out

    @staticmethod
    def _align(moving, fixed):
        """Registers the edited image onto the try-on image (similarity transform from ORB features, ECC refinement)."""
        import cv2
        import numpy as np
        from PIL import Image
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
        return Image.fromarray(out)

    def _head_only(self, orig, edited):
        """Keeps only the new headwear: the human parser marks face, hair, hat, head scarf and head jewellery in the edited
        image (and face and hair in the original), and only those pixels, slightly widened and feathered, are taken from
        the edit. Body, garment and background stay exactly as the try-on made them."""
        import cv2
        import numpy as np
        from PIL import Image
        edited = self._align(edited, orig)     # the edit model can shift or zoom the frame slightly; undo that first
        a, b = np.asarray(orig).astype(np.float32), np.asarray(edited).astype(np.float32)
        h, w = a.shape[:2]
        hp = self.pipe.hp_model
        le, lo = np.asarray(hp.predict(edited)), np.asarray(hp.predict(orig))
        if le.shape != (h, w):
            le = cv2.resize(le.astype(np.uint8), (w, h), interpolation=cv2.INTER_NEAREST)
        if lo.shape != (h, w):
            lo = cv2.resize(lo.astype(np.uint8), (w, h), interpolation=cv2.INTER_NEAREST)
        fe, fo = le == 1, lo == 1
        if not fo.any() or not fe.any():
            raise RuntimeError("the face was lost in the edit, so the headwear was skipped")
        iou = (fe & fo).sum() / max(1, (fe | fo).sum())
        if iou < 0.5:
            raise RuntimeError("the head moved in the edit, so the headwear was skipped (try another seed)")
        face = fe | fo
        rows = np.where(face.any(axis=1))[0]
        fy1, fh = rows.max(), rows.max() - rows.min() + 1
        near = np.zeros((h, w), bool); near[: min(h, fy1 + fh // 2)] = True
        # take the new hat, hair and head scarf / maang tikka from the edit (old hair the edit turned into background stays),
        # but keep the person's own face wherever it is still a face, so identity never changes
        head = np.isin(le, [2, 9]) | (np.isin(le, [10, 17]) & near)
        head &= ~(fe & fo)
        k = max(3, (w // 160) | 1)
        m = cv2.dilate(head.astype(np.uint8), np.ones((k, k), np.uint8)).astype(bool)
        m &= ~((le == 0) & (lo == 0))            # never take the edit's background (it can drift in colour)
        m &= ~cv2.erode((fe & fo).astype(np.uint8), np.ones((k, k), np.uint8)).astype(bool)   # face core stays the person's
        m = cv2.GaussianBlur(m.astype(np.float32), (k, k), 0)[..., None]
        return Image.fromarray((a * (1 - m) + b * m).clip(0, 255).astype(np.uint8))


    # ---------- image-edit modes (Qwen-Image-Edit-2509 + Lightning, Apache-2.0) ----------
    def _qedit(self, images, prompt, size, seed, lora=None, scale=1.0):
        """One edit at about 1 megapixel in the aspect ratio of `size`; returns an image resized back to `size`.
        `lora` is our own model and is passed only by the dressing step: completing a half photo, headwear and pair building
        always run on the untouched base editor."""
        import torch
        pipe = self._editor()
        self._use_lora(lora, scale)
        w, h = size
        k = (1024 * 1024 / (w * h)) ** 0.5
        W, H = max(256, int(w * k) // 16 * 16), max(256, int(h * k) // 16 * 16)
        out = pipe(image=images, prompt=prompt, negative_prompt=" ", num_inference_steps=8 if self.fast else 40,
                   true_cfg_scale=1.0 if self.fast else 4.0, generator=torch.Generator("cuda").manual_seed(seed),
                   height=H, width=W).images[0]
        return out.resize(size)

    def _use_lora(self, name, scale=1.0):
        """Our own fine-tuned LoRA (from /train/loras/<name>.safetensors) on top of the base editor, or none."""
        pipe = self.editor
        want = (name, round(float(scale), 3)) if name else None
        if want == getattr(self, "lora_on", None):
            return
        if name:
            path = f"/train/loras/{name}.safetensors"
            loaded = getattr(self, "lora_loaded", set())
            if name not in loaded:
                train_vol.reload()
                pipe.load_lora_weights(path, adapter_name=name)
                loaded.add(name); self.lora_loaded = loaded
            pipe.set_adapters([name], adapter_weights=[float(scale)])
            pipe.enable_lora()
        else:
            pipe.disable_lora()
        self.lora_on = want

    def _labels(self, im):
        import cv2
        import numpy as np
        lab = np.asarray(self.pipe.hp_model.predict(im)).astype(np.uint8)
        w, h = im.size
        return lab if lab.shape == (h, w) else cv2.resize(lab, (w, h), interpolation=cv2.INTER_NEAREST)

    @staticmethod
    def _blend(base, top, mask, k):
        import cv2
        import numpy as np
        from PIL import Image
        m = cv2.GaussianBlur(mask.astype(np.float32), (k, k), 0)[..., None]
        a, b = np.asarray(base).astype(np.float32), np.asarray(top).astype(np.float32)
        return Image.fromarray((a * (1 - m) + b * m).clip(0, 255).astype(np.uint8))

    def _keep_face(self, orig, edited):
        """After a full edit of the shopper's photo, puts back the shopper's own face (at the size of the redrawn head) and their
        own background. The rules are in tryon_quality.restore_person. Returns (image, info)."""
        from PIL import Image
        al = self._align(edited, orig)
        out, info = tq.restore_person(orig, al, self._labels(orig), self._labels(al))
        return Image.fromarray(out), info

    def _dress(self, person, garment, seed, lora, scale, t0):
        """The edit style with its own checks. A result with the outfit mirrored, the face not restorable or the head drawn
        clearly too small or large is made once more (another seed, base editor) while there is time; the best one is kept."""
        import numpy as np
        import time
        ref = self._garment_only(garment, self._bg_colour(person))
        lg = np.isin(self._labels(garment), tq.CLOTH)
        best = None
        for attempt in range(2):
            use = lora if attempt == 0 else None
            raw = self._qedit([person, ref], EDIT_PROMPT, person.size, seed + 101 * attempt, use, scale)
            im, info = self._keep_face(person, raw)
            info["mirror_margin"] = tq.mirror_margin(np.asarray(garment), lg, np.asarray(im), np.isin(self._labels(im), tq.CLOTH))
            info.update(model=use or "base", attempt=attempt + 1)
            mirrored = info["mirror_margin"] is not None and info["mirror_margin"] < -0.05
            off = abs((info["face_scale"] or 1) - 1)
            fault = 4 * mirrored + 2 * (not info["ok"]) + (off > 0.13)
            if best is None or fault < best[0]:
                best = (fault, im, info, raw)
            if fault == 0 or time.time() - t0 > 45:                   # the shop gives up after about two minutes
                break
        fault, im, info, raw = best
        info["mirrored"] = fault >= 4
        self.raw = raw                                                # before any repair, for the benchmark
        return im, info

    def _garment_only(self, garment, fill=(255, 255, 255)):
        """The garment alone on a plain colour (no model, no face, no background), so the editor can only copy the clothes."""
        import cv2
        import numpy as np
        from PIL import Image
        lab = self._labels(garment)
        m = np.isin(lab, [3, 4, 5, 6, 7, 10])
        if m.sum() < 0.03 * m.size:
            return garment
        m = cv2.dilate(m.astype(np.uint8), np.ones((5, 5), np.uint8)).astype(bool)
        arr = np.asarray(garment).copy(); arr[~m] = fill
        ys, xs = np.where(m); pad = 12
        return Image.fromarray(arr).crop((max(0, xs.min() - pad), max(0, ys.min() - pad),
                                          min(arr.shape[1], xs.max() + pad), min(arr.shape[0], ys.max() + pad)))

    def _bg_colour(self, person):
        import numpy as np
        lab, arr = self._labels(person), np.asarray(person)
        bg = arr[lab == 0]
        return tuple(int(v) for v in (np.median(bg, axis=0) if len(bg) > 100 else (255, 255, 255)))

    def _face_crop(self, person):
        box = self._box(person, [1, 2], 1.0, 0.6, 0.5)
        return person.crop(box) if box else person

    def _catalogue(self, person, garment, seed):
        """The shopper in the boutique's own photo: the editor redraws the catalogue photo with the shopper as the model
        (same pose, framing, light and background), then every garment pixel the two images share goes back to the original
        photo, so zari, borders and colours are the boutique's real saree."""
        import cv2
        import numpy as np
        lg = self._labels(garment)
        cloth = [3, 4, 5, 6, 7, 10]
        k = max(5, (garment.size[0] // 120) | 1)
        best = None
        for attempt in range(3):                                   # the editor sometimes re-frames to a close-up: try again
            res = self._align(self._qedit([self._face_crop(person), garment], CAT_PROMPT, garment.size, seed + 101 * attempt), garment)
            both = np.isin(lg, cloth) & np.isin(self._labels(res), cloth)
            share = both.sum() / max(1, np.isin(lg, cloth).sum())
            if best is None or share > best[0]:
                best = (share, res, both)
            if share > 0.7:
                break
        share, res, both = best
        if share < 0.5:
            raise RuntimeError("the editor kept changing the pose of the catalogue photo")
        both = cv2.erode(both.astype(np.uint8), np.ones((k, k), np.uint8)).astype(bool)
        return self._blend(res, garment, both, k)

    def _extend(self, person, seed):
        """Half photo to full length. The face size sets how tall a standing body would be (about 8.6 face heights from the top
        of the face), the canvas keeps the photo's own scale, the model fills the empty part, and the original pixels go back on
        top only if the model kept them in place."""
        import cv2
        import numpy as np
        from PIL import Image
        lab = self._labels(person)
        if (lab == 15).sum() > 0.0005 * lab.size:
            return person, "already full length"
        body = np.where((lab != 0).any(axis=1))[0]
        if body.size and body.max() < 0.97 * lab.shape[0]:            # a long saree or gown hides the feet, but nothing is cut off
            return person, "already full length (feet hidden)"
        rows = np.where((lab == 1).any(axis=1))[0]
        if rows.size == 0:
            raise RuntimeError("no face found, so the photo could not be extended")
        w, h = person.size
        ft, fh = int(rows.min()), int(rows.max() - rows.min() + 1)
        H = max(int(h * 1.08), int(ft + 8.6 * fh))
        cols = np.where((lab != 0).any(axis=0))[0]
        cx, pw = int(cols.min() + cols.max()) // 2, int(cols.max() - cols.min() + 1)
        W = max(int(H * 0.6), int(pw * 1.3))
        k = min(1.0, 2400 / H)                                      # keep the canvas a sensible size
        if k < 1:
            person = person.resize((max(1, int(w * k)), max(1, int(h * k)))); w, h = person.size
            H, W, cx = int(H * k), int(W * k), int(cx * k)
        arr = np.asarray(person)
        o = cx - W // 2                                             # photo column that lands on canvas column 0
        src = arr[:, max(0, o): min(w, o + W)]
        px = max(0, -o)
        canvas = cv2.copyMakeBorder(src, 0, H - h, px, W - px - src.shape[1], cv2.BORDER_REPLICATE)
        soft = Image.fromarray(cv2.GaussianBlur(canvas, (0, 0), 25))   # a soft colour guess, not hard stripes
        soft.paste(Image.fromarray(src), (px, 0))
        keep = np.zeros((H, W), bool); keep[: int(h * 0.95), px + 3: px + src.shape[1] - 3] = True
        res = None
        for attempt in range(2):
            res = self._align(self._qedit([soft], EXT_PROMPT, soft.size, seed + attempt), soft)
            diff = np.abs(np.asarray(res).astype(np.int16) - np.asarray(soft).astype(np.int16)).mean(axis=2)
            if diff[keep].mean() < 22:                               # the model kept the visible part in place
                return self._blend(res, soft, keep, max(9, (W // 60) | 1)), f"extended from {round(h / H * 100)}% of the body"
        return res, "extended, but the model re-framed the photo, so the original pixels were not restored"

    def _gen(self, person, garment, b):
        import time
        """One try-on (plus the optional headwear pass) with the lab's settings; one request at a time on the GPU."""
        cat = b.get("category") if b.get("category") in ("tops", "bottoms", "one-pieces") else "one-pieces"
        kind = b.get("garment_photo_type") if b.get("garment_photo_type") in ("model", "flat-lay") else "model"
        steps = max(10, min(60, int(b.get("steps") or 30)))
        guidance = max(1.0, min(3.0, float(b.get("guidance") or 1.5)))
        samples = max(1, min(4, int(b.get("samples") or 1)))
        seed = int(b.get("seed") or 42)
        # skipping guidance on the last N steps tones down over-saturated, glossy-looking fabric
        skip = max(0, min(15, int(b.get("skip_cfg") if b.get("skip_cfg") is not None else 1)))
        mode = b.get("mode") if b.get("mode") in ("tryon", "edit", "catalogue", "extend", "extend_tryon", "extend_edit") else "tryon"
        import re
        lora = str(b.get("lora") or "")
        lora = lora if re.fullmatch(r"[a-z0-9_-]{1,40}", lora) else None
        lora_scale = max(0.0, min(1.5, float(b.get("lora_scale") or 1.0)))
        if mode != "tryon":
            with self.lock:
                t0, notes, self.checks, self.raw = time.time(), [], [], None
                if mode.startswith("extend"):
                    person, note = self._extend(person, seed)
                    notes.append(note)
                results = []
                for n in range(samples):
                    if mode == "catalogue":
                        results.append(self._catalogue(person, garment, seed + n))
                    elif mode in ("edit", "extend_edit"):
                        im, info = self._dress(person, garment, seed + n, lora, lora_scale, t0)
                        results.append(im); self.checks.append(info)
                        info["ok"] or notes.append(info["why"])
                        info["mirrored"] and notes.append("the outfit came out mirrored")
                    elif mode == "extend":
                        results.append(person); break
                if mode == "extend_tryon":
                    results = self.pipe(person_image=person, garment_image=garment, category=cat, garment_photo_type=kind,
                                        num_samples=samples, num_timesteps=steps, guidance_scale=guidance, seed=seed,
                                        skip_cfg_last_n_steps=min(skip, steps - 1), segmentation_free=True).images
                if not self.cached:
                    cache.commit(); self.cached = True
            return results, round(time.time() - t0, 1), 0, "; ".join(notes)[:300] or None
        with self.lock:
            t0, self.checks, self.raw = time.time(), [], None
            out = self.pipe(person_image=person, garment_image=garment, category=cat, garment_photo_type=kind,
                            num_samples=samples, num_timesteps=steps, guidance_scale=guidance, seed=seed,
                            skip_cfg_last_n_steps=min(skip, steps - 1),
                            segmentation_free=bool(b.get("segmentation_free", True)))
            secs = round(time.time() - t0, 1)
            results, acc_secs, acc_error = out.images, 0, None
            if b.get("accessory"):
                t1 = time.time()
                prompt = str(b.get("accessory_prompt") or "").strip()[:400] or ACC_PROMPT
                try:
                    results = self._accessorize(results, garment, prompt)
                    if self.acc_errors:
                        acc_error = "; ".join(self.acc_errors)[:300]
                except Exception as e:
                    import traceback
                    traceback.print_exc()
                    acc_error = f"{type(e).__name__}: {e}"[:300]
                acc_secs = round(time.time() - t1, 1)
            if not self.cached:
                cache.commit()
                self.cached = True
        return results, secs, acc_secs, acc_error

    def _pose(self, im):
        """Body joints as [x, y, seen] in pixels (OpenPose order), from the DWPose model FASHN already ships with."""
        import numpy as np
        d = self.pipe.pose_model(np.asarray(im)[..., ::-1])["bodies"]
        xy, seen = np.asarray(d["candidate"], float).reshape(-1, 2)[:18], np.asarray(d["subset"]).reshape(-1)[:18] >= 0
        return np.c_[xy * np.array(im.size), seen]

    @modal.method()
    def make_pairs(self, items: list, out_dir: str) -> list:
        """Reverse training pairs. For each photograph of a garment on a person (the target): the same person in plain clothes
        (the input) and the garment alone (the garment reference, never mirrored). Each picture is measured as the editor
        returned it, before the person's own face and background are put back; a pair that fails any rule in
        tryon_quality.PAIR_LIMITS is not saved. Files are laid out for ai-toolkit: <split>/target, control_1 (person), control_2 (garment).
        items: [{image, garment_id, split, variants, ...registry fields}] -> manifest rows (rejected ones too, with the reasons)."""
        import io, os
        import numpy as np
        from PIL import Image, ImageOps
        rows = []
        with self.lock:
            for it in items:
                tgt = ImageOps.exif_transpose(Image.open(io.BytesIO(it["image"]))).convert("RGB"); tgt.thumbnail((1024, 1536))
                garment = self._garment_only(tgt, self._bg_colour(tgt))
                lab_t, lab_g, pose_t = self._labels(tgt), self._labels(garment), self._pose(tgt)
                folder = f"{out_dir}/{it['split']}"
                for d in ("target", "control_1", "control_2"):
                    os.makedirs(f"{folder}/{d}", exist_ok=True)
                for v, outfit in enumerate(PLAIN_OUTFITS[: it.get("variants", 3)]):
                    name = f"{it['garment_id']}_{v}"
                    row = {"pair_id": name, "seed": 7 + v, "input_outfit": outfit, "input_origin": f"edited with {EDIT_MODEL}", "mirrored": False,
                           "target_dhash": tq.dhash(np.asarray(tgt)), **{k: x for k, x in it.items() if k not in ("image", "variants")}}
                    try:
                        raw = self._qedit([tgt], PLAIN_PROMPT.format(outfit=outfit), tgt.size, 7 + v)
                        score = tq.score_pair(np.asarray(tgt), np.asarray(raw), np.asarray(garment), lab_t, self._labels(raw), lab_g, pose_t, self._pose(raw))
                        plain, info = self._keep_face(tgt, raw)
                        why = tq.pair_problems(score) + ([] if info["ok"] else [info["why"]])
                        row.update(scores={k: round(x, 4) if isinstance(x, float) else x for k, x in score.items()}, rejected=why or None)
                        thumbs = []
                        for im in (plain, garment, tgt):
                            t = im.copy(); t.thumbnail((240, 360)); b = io.BytesIO(); t.save(b, "JPEG", quality=85); thumbs.append(b.getvalue())
                        row["preview"] = thumbs
                        if not why:
                            files = {}
                            for d, im in (("target", tgt), ("control_1", plain), ("control_2", garment)):
                                b = io.BytesIO(); im.save(b, "JPEG", quality=95)
                                open(f"{folder}/{d}/{name}.jpg", "wb").write(b.getvalue())
                                files[d] = {"path": f"{it['split']}/{d}/{name}.jpg", "sha256": tq.sha256(b.getvalue())}
                            open(f"{folder}/target/{name}.txt", "w").write(EDIT_PROMPT)
                            row["files"] = files
                        print(name, "rejected: " + "; ".join(why) if why else "ok", row["scores"])
                    except Exception as e:
                        row["rejected"] = [f"failed: {e}"[:200]]
                        print(name, "failed:", e)
                    rows.append(row)
            train_vol.commit()
        return rows

    @modal.method()
    def bench(self, cases: list) -> list:
        """Runs test cases straight on the GPU (no web hop): [{id, person: bytes, garment: bytes, settings}] ->
        [{id, images: [jpeg], raw: jpeg before any repair, seconds, note, checks, vram_gb (peak of the models), gpu_used_gb (whole card)}]"""
        import io, time
        import torch
        from PIL import Image, ImageOps
        def img(bts):
            im = ImageOps.exif_transpose(Image.open(io.BytesIO(bts))).convert("RGB"); im.thumbnail((1024, 1536)); return im
        out = []
        for c in cases:
            t0 = time.time()
            try:
                torch.cuda.reset_peak_memory_stats()
                editor_loaded = self.editor is not None
                res, secs, _, note = self._gen(img(c["person"]), img(c["garment"]), c.get("settings") or {})
                imgs = []
                for im in res:
                    buf = io.BytesIO(); im.save(buf, format="JPEG", quality=92); imgs.append(buf.getvalue())
                raw = None
                if self.raw is not None:
                    buf = io.BytesIO(); self.raw.save(buf, format="JPEG", quality=95); raw = buf.getvalue()
                free, total = torch.cuda.mem_get_info()
                out.append({"id": c["id"], "images": imgs, "raw": raw, "seconds": secs, "note": note, "checks": self.checks, "editor_loaded": editor_loaded,
                            "vram_gb": round(torch.cuda.max_memory_allocated() / 1e9, 1), "gpu_used_gb": round((total - free) / 1e9, 1)})
            except Exception as e:
                import traceback; traceback.print_exc()
                out.append({"id": c["id"], "images": [], "seconds": round(time.time() - t0, 1), "note": f"error: {e}"[:300]})
        return out

    @modal.asgi_app()
    def web(self):
        import base64, hmac, io, os
        from fastapi import FastAPI, Header, HTTPException
        from PIL import Image, ImageOps

        api = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
        key = os.environ["TRYON_KEY"]
        Image.MAX_IMAGE_PIXELS = 40_000_000                 # refuses decompression bombs

        def check(given):
            if not hmac.compare_digest(str(given or "").encode(), key.encode()):
                raise HTTPException(401, "bad key")

        def img(b64: str):
            if len(b64) > 12_000_000:                       # about 9 MB of photo
                raise ValueError("photo too large")
            im = Image.open(io.BytesIO(base64.b64decode(b64, validate=True)))
            if im.format not in ("JPEG", "PNG", "WEBP"):
                raise ValueError("not a JPG, PNG or WebP photo")
            if min(im.size) < 200:
                raise ValueError("photo too small")
            im = ImageOps.exif_transpose(im).convert("RGB")
            im.thumbnail((1024, 1536))
            return im

        def cold_once():
            if self.reported:
                return 0
            self.reported = True
            return self.cold

        @api.get("/warm")
        def warm(accessory: int = 0, x_tryon_key: str = Header("")):
            check(x_tryon_key)                              # without the key nobody can keep the GPU running
            if accessory:
                self._editor()
            return {"ok": True, "gpu": GPU, "cold_seconds": cold_once()}

        generate = self._gen

        @api.post("/run")
        def run(b: dict):
            check(b.get("key"))
            try:
                person, garment = img(b["person_b64"]), img(b["garment_b64"])
            except Exception as e:
                raise HTTPException(400, f"could not read images: {e}")
            results, secs, acc_secs, acc_error = generate(person, garment, b)
            images = []
            for im in results:
                buf = io.BytesIO()
                im.save(buf, format="JPEG", quality=92)
                images.append(base64.b64encode(buf.getvalue()).decode())
            return {"images": images, "seconds": round(secs + acc_secs, 1), "tryon_seconds": secs, "accessory_seconds": acc_secs, "accessory_error": acc_error,
                    "cold_seconds": cold_once(), "gpu": GPU, "checks": self.checks}

        # the older one-call interface (FASHN only), same as the L4 app
        SHOP = {"steps": 30, "guidance": 1.5, "skip_cfg": 3, "seed": 42, "samples": 1, "segmentation_free": True, "garment_photo_type": "model"}
        allowed = ("https://images.unsplash.com/", "https://plus.unsplash.com/", "https://dyebqusoqifnfdsbhrci.supabase.co/",
                   "https://mugunth01.github.io/")

        @api.post("/tryon")
        def tryon(b: dict):
            import requests
            from fastapi import Response
            check(b.get("key"))
            gurl = str(b.get("garment_url", ""))
            if not gurl.startswith(allowed):
                raise HTTPException(400, "garment host not allowed")
            try:
                person = img(b["person_b64"])
                r = requests.get(gurl, timeout=30)
                r.raise_for_status()
                garment = Image.open(io.BytesIO(r.content)).convert("RGB")
                garment.thumbnail((1024, 1536))
            except Exception as e:
                raise HTTPException(400, f"could not read images: {e}")
            settings = {**SHOP, "category": b.get("category"), "accessory": bool(b.get("accessory"))}
            results, secs, acc_secs, acc_error = generate(person, garment, settings)
            buf = io.BytesIO()
            results[0].save(buf, format="PNG")
            return Response(buf.getvalue(), media_type="image/png",
                            headers={"X-Seconds": f"{secs + acc_secs:.1f}", "X-Accessory": "skipped" if acc_error else ("added" if settings["accessory"] else "off")})

        return api


@app.function(image=image, volumes={"/cache": cache}, timeout=3600)
def prefetch():
    """Downloads the accessories model into the shared volume on a CPU machine (no GPU billed), once."""
    from huggingface_hub import hf_hub_download, snapshot_download
    snapshot_download(EDIT_MODEL)
    try:
        hf_hub_download(LIGHTNING[0], LIGHTNING[1])
    except Exception as e:
        print("Lightning LoRA not available:", e)
    cache.commit()
    print("accessories model cached")
