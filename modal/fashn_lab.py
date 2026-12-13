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
           -> {images: [jpeg base64], seconds, cold_seconds, gpu}
GET  /warm -> {ok, cold_seconds}
POST /tryon {key, person_b64, garment_url, category, accessory} -> PNG   (the shop's AI Studio, tuned settings)
"""
import modal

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
)
EDIT_MODEL = "Qwen/Qwen-Image-Edit-2509"
LIGHTNING = ("lightx2v/Qwen-Image-Lightning", "Qwen-Image-Edit-2509/Qwen-Image-Edit-2509-Lightning-8steps-V1.0-bf16.safetensors")
ACC_PROMPT = ("Add the headwear and head accessories that the person in image 2 wears (for example a turban or safa, cap, "
              "dupatta over the head, or maang tikka) onto the person in image 1, matching their colour, fabric, embroidery "
              "and wrapping style. Keep the face, skin, hairline, body, pose, clothing, lighting and background of image 1 exactly the same. "
              "If image 2 shows no headwear, change nothing.")
EDIT_PROMPT = ("Dress the person in image 1 in the outfit worn in image 2. Copy the garment exactly: the same fabric colours, zari border, "
               "woven motifs, pallu, pleats, blouse colour and sleeve length, draped naturally on the body of image 1. Keep the face, "
               "hair, skin tone, body shape, height, pose, hands and the background of image 1 exactly the same. Photorealistic photograph.")
CAT_PROMPT = ("Replace the face and hair of the person in image 1 with the face and hair of the person in image 2, so it is clearly the person "
              "from image 2: same facial features, face shape, skin tone, eyes, nose, lips and hairstyle. Match their skin tone on the neck, "
              "arms and hands. Keep the outfit, jewellery, body, pose, camera, lighting and background of image 1 exactly the same. Photorealistic.")
EXT_PROMPT = ("This photo is cut off. Extend it into a full-length photograph of the same person standing upright, from head to feet, "
              "with natural body proportions, feet on the floor and arms relaxed. Continue the same clothes, lighting and background "
              "into the new area. Keep everything already visible exactly the same.")
cache = modal.Volume.from_name("aarani-hf-cache", create_if_missing=True)
GPU = "H100"


@app.cls(
    image=image,
    gpu=GPU,
    volumes={"/cache": cache},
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
        if warp is None:
            warp = np.eye(2, 3, dtype=np.float32)
        try:
            init = cv2.invertAffineTransform(warp).astype(np.float32)   # ECC wants the map from fixed to moving coordinates
            _, ecc = cv2.findTransformECC(f.astype(np.float32) / 255, m.astype(np.float32) / 255, init, cv2.MOTION_AFFINE,
                                           (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 80, 1e-5), None, 5)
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
    def _qedit(self, images, prompt, size, seed):
        """One edit at about 1 megapixel in the aspect ratio of `size`; returns an image resized back to `size`."""
        import torch
        pipe = self._editor()
        w, h = size
        k = (1024 * 1024 / (w * h)) ** 0.5
        W, H = max(256, int(w * k) // 16 * 16), max(256, int(h * k) // 16 * 16)
        out = pipe(image=images, prompt=prompt, negative_prompt=" ", num_inference_steps=8 if self.fast else 40,
                   true_cfg_scale=1.0 if self.fast else 4.0, generator=torch.Generator("cuda").manual_seed(seed),
                   height=H, width=W).images[0]
        return out.resize(size)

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
        """After a full edit of the shopper's photo, puts the shopper's own face back (aligned, feathered) so identity never drifts."""
        import cv2
        import numpy as np
        edited = self._align(edited, orig)
        lo, le = self._labels(orig), self._labels(edited)
        fo, fe = lo == 1, le == 1
        if not fo.any() or not fe.any() or (fo & fe).sum() / max(1, (fo | fe).sum()) < 0.5:
            return edited, "face moved in the edit; kept the edited face"
        k = max(5, (orig.size[0] // 120) | 1)
        core = cv2.erode((fo & fe).astype(np.uint8), np.ones((k, k), np.uint8)).astype(bool)
        return self._blend(edited, orig, core, k), None

    def _face_crop(self, person):
        box = self._box(person, [1, 2], 1.0, 0.6, 0.5)
        return person.crop(box) if box else person

    def _catalogue(self, person, garment, seed):
        """The shopper's face on the boutique's own photo: only head and skin come from the edit, every garment pixel stays original."""
        import cv2
        import numpy as np
        res = self._qedit([garment, self._face_crop(person)], CAT_PROMPT, garment.size, seed)
        res = self._align(res, garment)
        lg, lr = self._labels(garment), self._labels(res)
        head = np.isin(lg, [1, 2, 11]) | np.isin(lr, [1, 2, 11])
        skin = np.isin(lg, [12, 13, 14, 15, 16]) & np.isin(lr, [12, 13, 14, 15, 16])
        k = max(5, (garment.size[0] // 100) | 1)
        head = cv2.dilate(head.astype(np.uint8), np.ones((k, k), np.uint8)).astype(bool)
        head &= ~np.isin(lg, [3, 4, 5, 6, 7, 10, 17])        # never over the saree, blouse, dupatta or jewellery
        return self._blend(garment, res, head | skin, k)

    def _visible(self, person):
        """How much of the body the photo shows: 'full', 'knees' (feet cut off), 'half' (waist up) or 'selfie' (head and shoulders)."""
        import numpy as np
        lab = self._labels(person)
        h = lab.shape[0]
        if (lab == 15).any():
            return "full"
        if (lab == 14).sum() > 0.01 * lab.size:
            return "knees"
        face = np.where((lab == 1).any(axis=1))[0]
        if face.size and (face.max() - face.min()) > 0.18 * h:
            return "selfie"
        return "half"

    def _extend(self, person, seed):
        """Half photo to full length: a taller canvas with the photo at the top, the model fills the rest, the original pixels go back on top."""
        import cv2
        import numpy as np
        from PIL import Image
        vis = self._visible(person)
        if vis == "full":
            return person, vis
        w, h = person.size
        H = int(h * {"knees": 1.3, "half": 2.0, "selfie": 3.4}[vis])
        W = max(w, int(H * 2 / 3))
        H, W = min(H, 3072), min(W, 2048)
        arr = np.asarray(person)
        x0 = (W - w) // 2
        canvas = cv2.copyMakeBorder(arr, 0, H - h, x0, W - w - x0, cv2.BORDER_REPLICATE)
        canvas = Image.fromarray(cv2.GaussianBlur(canvas, (0, 0), 25))   # a soft guess of colours, not hard stripes
        canvas.paste(person, (x0, 0))
        res = self._qedit([canvas], EXT_PROMPT, canvas.size, seed)
        mask = np.zeros((H, W), bool); mask[: int(h * 0.94), x0 + 4: x0 + w - 4] = True
        k = max(9, (W // 60) | 1)
        return self._blend(res, canvas, mask, k), vis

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
        if mode != "tryon":
            with self.lock:
                t0, notes = time.time(), []
                if mode.startswith("extend"):
                    person, vis = self._extend(person, seed)
                    notes.append(f"photo was {vis}")
                results = []
                for n in range(samples):
                    if mode == "catalogue":
                        results.append(self._catalogue(person, garment, seed + n))
                    elif mode in ("edit", "extend_edit"):
                        im, note = self._keep_face(person, self._qedit([person, garment], EDIT_PROMPT, person.size, seed + n))
                        results.append(im); note and notes.append(note)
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
            t0 = time.time()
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

    @modal.method()
    def bench(self, cases: list) -> list:
        """Runs test cases straight on the GPU (no web hop): [{id, person: bytes, garment: bytes, settings}] -> [{id, images: [jpeg], seconds, note}]"""
        import io, time
        from PIL import Image, ImageOps
        def img(bts):
            im = ImageOps.exif_transpose(Image.open(io.BytesIO(bts))).convert("RGB"); im.thumbnail((1024, 1536)); return im
        out = []
        for c in cases:
            t0 = time.time()
            try:
                res, secs, _, note = self._gen(img(c["person"]), img(c["garment"]), c.get("settings") or {})
                imgs = []
                for im in res:
                    buf = io.BytesIO(); im.save(buf, format="JPEG", quality=92); imgs.append(buf.getvalue())
                out.append({"id": c["id"], "images": imgs, "seconds": secs, "note": note})
            except Exception as e:
                import traceback; traceback.print_exc()
                out.append({"id": c["id"], "images": [], "seconds": round(time.time() - t0, 1), "note": f"error: {e}"[:300]})
        return out

    @modal.asgi_app()
    def web(self):
        import base64, io, os, time
        from fastapi import FastAPI, HTTPException
        from PIL import Image, ImageOps

        api = FastAPI()
        key = os.environ["TRYON_KEY"]

        def img(b64: str):
            im = Image.open(io.BytesIO(base64.b64decode(b64)))
            im = ImageOps.exif_transpose(im).convert("RGB")
            im.thumbnail((1024, 1536))
            return im

        def cold_once():
            if self.reported:
                return 0
            self.reported = True
            return self.cold

        @api.get("/warm")
        def warm(accessory: int = 0):
            # GET /warm from the shop wakes only the try-on model
            if accessory:
                self._editor()
            return {"ok": True, "gpu": GPU, "cold_seconds": cold_once()}

        generate = self._gen

        @api.post("/run")
        def run(b: dict):
            if b.get("key") != key:
                raise HTTPException(401, "bad key")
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
                    "cold_seconds": cold_once(), "gpu": GPU}

        # the shop's AI Studio: same interface as the old L4 app, with the settings tested in the lab
        SHOP = {"steps": 30, "guidance": 1.5, "skip_cfg": 3, "seed": 42, "samples": 1, "segmentation_free": True, "garment_photo_type": "model"}
        allowed = ("https://images.unsplash.com/", "https://plus.unsplash.com/", "https://dyebqusoqifnfdsbhrci.supabase.co/",
                   "https://mugunth01.github.io/")

        @api.post("/tryon")
        def tryon(b: dict):
            import requests
            from fastapi import Response
            if b.get("key") != key:
                raise HTTPException(401, "bad key")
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
