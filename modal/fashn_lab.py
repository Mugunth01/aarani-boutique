"""
Aarani Model lab: FASHN VTON v1.5 on a Modal H100, for testing photos and settings (admin only).
Separate from the live try-on app (modal/fashn_tryon.py, L4), so testing never changes the shop.

Cost guard
    - the GPU exists only while working; it turns off 60 s after the last test (billing stops)
    - at most one H100 at a time, 5-minute cap per request
    - paid from Modal's monthly free credit; the workspace spend limit stays at $0

Deployed by .github/workflows/deploy-lab.yml, which registers the URL with the Supabase `lab` function.

POST /run  {key, person_b64, garment_b64, category, garment_photo_type, steps, guidance, seed, samples, segmentation_free, skip_cfg,
            accessory, accessory_prompt}   accessory=true adds headwear from the garment photo in a second pass
           -> {images: [png base64], seconds, cold_seconds, gpu}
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

        def generate(person, garment, b):
            """One try-on (plus the optional headwear pass) with the lab's settings; one request at a time on the GPU."""
            cat = b.get("category") if b.get("category") in ("tops", "bottoms", "one-pieces") else "one-pieces"
            kind = b.get("garment_photo_type") if b.get("garment_photo_type") in ("model", "flat-lay") else "model"
            steps = max(10, min(60, int(b.get("steps") or 30)))
            guidance = max(1.0, min(3.0, float(b.get("guidance") or 1.5)))
            samples = max(1, min(4, int(b.get("samples") or 1)))
            seed = int(b.get("seed") or 42)
            # skipping guidance on the last N steps tones down over-saturated, glossy-looking fabric
            skip = max(0, min(15, int(b.get("skip_cfg") if b.get("skip_cfg") is not None else 1)))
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
