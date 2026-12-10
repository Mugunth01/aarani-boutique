"""
Aarani AI try-on server: FASHN VTON v1.5 (Apache-2.0) on a Modal GPU.
Deployed by .github/workflows/deploy-ai.yml (Actions -> Run workflow, or any push that changes modal/).

Endpoints
    GET  /warm    wakes the GPU so the next try-on is fast
    POST /tryon   {key, person_b64, garment_url, category, steps, backdrop} -> image/png
                  category: "tops" | "bottoms" | "one-pieces"
                  steps:    AI steps, 12-40 (fewer = faster)
                  backdrop: "studio" (person on the boutique fitting-room backdrop) | "original"
    Response headers: X-Seconds (try-on), X-Backdrop-Seconds
"""
import modal

app = modal.App("aarani-tryon")

image = (
    modal.Image.from_registry("nvidia/cuda:12.4.1-cudnn-runtime-ubuntu22.04", add_python="3.11")
    .apt_install("git", "libgl1", "libglib2.0-0")
    .run_commands(
        "git clone --depth 1 https://github.com/fashn-AI/fashn-vton-1.5.git /opt/fashn",
        "cd /opt/fashn && pip install -e .",
        "pip install 'fastapi[standard]' requests",
        "cd /opt/fashn && python scripts/download_weights.py --weights-dir /opt/weights",
    )
    .env({"HF_HOME": "/cache/hf", "U2NET_HOME": "/opt/u2net"})
    .run_commands(
        # background cut-out model (BiRefNet portrait), reuses the GPU onnxruntime that FASHN installed
        "pip install 'rembg[gpu]'",
        "pip uninstall -y onnxruntime || true",
        "python -c \"from rembg import new_session; new_session('birefnet-portrait')\"",
    )
)
cache = modal.Volume.from_name("aarani-hf-cache", create_if_missing=True)

CREAM_TOP, CREAM_WALL, FLOOR_TOP, FLOOR_BOTTOM, ARCH = (
    (248, 243, 235), (236, 226, 212), (226, 213, 196), (214, 199, 180), (252, 249, 244))


def studio_backdrop(size, mask):
    """Boutique fitting-room backdrop in the site's colours: cream wall, light arch, warm floor, soft shadow."""
    import numpy as np
    from PIL import Image, ImageDraw, ImageFilter

    w, h = size
    m = np.asarray(mask)
    rows = np.where(m.max(axis=1) > 128)[0]
    cols = np.where(m.max(axis=0) > 128)[0]
    feet = int(rows[-1]) if len(rows) else int(h * 0.92)
    feet_visible = feet < h * 0.97
    floor_y = int(min(feet - h * 0.05, h * 0.86)) if feet_visible else int(h * 0.9)
    cx = int(cols.mean()) if len(cols) else w // 2
    pw = int(cols[-1] - cols[0]) if len(cols) else w // 3

    t = np.linspace(0, 1, h)[:, None, None]
    wall = np.array(CREAM_TOP) * (1 - t) + np.array(CREAM_WALL) * t
    bg = np.repeat(wall, w, axis=1)
    ft = np.linspace(0, 1, max(h - floor_y, 1))[:, None, None]
    bg[floor_y:] = (np.array(FLOOR_TOP) * (1 - ft) + np.array(FLOOR_BOTTOM) * ft).repeat(w, axis=1)
    img = Image.fromarray(bg.clip(0, 255).astype("uint8"), "RGB")

    # arch panel behind the person
    arch = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(arch)
    aw = int(min(w * 0.72, max(pw * 1.7, w * 0.5)))
    ax0, ax1, top = cx - aw // 2, cx + aw // 2, int(h * 0.08)
    d.ellipse([ax0, top, ax1, top + aw], fill=150)  # rounded top, straight sides down to the floor
    d.rectangle([ax0, top + aw // 2, ax1, floor_y], fill=150)
    img.paste(Image.new("RGB", (w, h), ARCH), (0, 0), arch.filter(ImageFilter.GaussianBlur(2)))
    ImageDraw.Draw(img).line([(0, floor_y), (w, floor_y)], fill=(205, 190, 170), width=1)

    if feet_visible:  # soft contact shadow under the feet
        sh = Image.new("L", (w, h), 0)
        sw, shh = int(pw * 0.55), max(int(h * 0.018), 6)
        ImageDraw.Draw(sh).ellipse([cx - sw, feet - shh, cx + sw, feet + shh], fill=120)
        img.paste(Image.new("RGB", (w, h), (120, 100, 80)), (0, 0), sh.filter(ImageFilter.GaussianBlur(shh * 1.6)))
    return img


@app.cls(
    image=image,
    gpu="A10",  # faster than L4 for diffusion; similar cost per image
    volumes={"/cache": cache},
    secrets=[modal.Secret.from_name("aarani-tryon")],
    scaledown_window=300,  # stays warm 5 minutes after the last try-on, then turns off (₹0 while off)
    timeout=300,
    max_containers=2,  # hard cap on spend
)
class TryOn:
    @modal.enter()
    def load(self):
        import inspect
        from fashn_vton import TryOnPipeline

        self.pipe = TryOnPipeline(weights_dir="/opt/weights")
        self.params = set(inspect.signature(self.pipe.__call__).parameters)
        self.cached = False
        try:
            from rembg import new_session
            self.seg = new_session("birefnet-portrait", providers=["CUDAExecutionProvider", "CPUExecutionProvider"])
        except Exception as e:  # the try-on still works, only with the original background
            print("background model unavailable:", e)
            self.seg = None

    def _run(self, person, garment, category, steps):
        extra = {}
        if "garment_photo_type" in self.params:
            extra["garment_photo_type"] = "model"  # boutique photos show the outfit worn by a model
        if "num_timesteps" in self.params:
            extra["num_timesteps"] = steps
        if "seed" in self.params:
            extra["seed"] = 42
        out = self.pipe(person_image=person, garment_image=garment, category=category, **extra)
        if not self.cached:  # keep the human-parser download for the next cold start
            cache.commit()
            self.cached = True
        return out.images[0]

    def _studio(self, img):
        from PIL import Image, ImageFilter
        from rembg import remove

        mask = remove(img, session=self.seg, only_mask=True, post_process_mask=True).convert("L")
        mask = mask.filter(ImageFilter.GaussianBlur(0.8))
        bg = studio_backdrop(img.size, mask)
        return Image.composite(img, bg, mask)

    @modal.asgi_app()
    def web(self):
        import base64, io, os, time
        import requests
        from fastapi import FastAPI, HTTPException, Response
        from PIL import Image, ImageOps

        api = FastAPI()
        key = os.environ["TRYON_KEY"]
        allowed = ("https://images.unsplash.com/", "https://plus.unsplash.com/", "https://dyebqusoqifnfdsbhrci.supabase.co/")

        def load_img(b: bytes):
            im = Image.open(io.BytesIO(b))
            im = ImageOps.exif_transpose(im).convert("RGB")
            im.thumbnail((1024, 1536))
            return im

        @api.get("/warm")
        def warm():
            return {"ok": True}

        @api.post("/tryon")
        def tryon(body: dict):
            if body.get("key") != key:
                raise HTTPException(401, "bad key")
            category = body.get("category", "one-pieces")
            if category not in ("tops", "bottoms", "one-pieces"):
                category = "one-pieces"
            try:
                steps = max(12, min(40, int(body.get("steps", 22))))
            except (TypeError, ValueError):
                steps = 22
            gurl = str(body.get("garment_url", ""))
            if not gurl.startswith(allowed):
                raise HTTPException(400, "garment host not allowed")
            try:
                person = load_img(base64.b64decode(body["person_b64"]))
                r = requests.get(gurl, timeout=30)
                r.raise_for_status()
                garment = load_img(r.content)
            except Exception as e:
                raise HTTPException(400, f"could not read images: {e}")
            t0 = time.time()
            result = self._run(person, garment, category, steps)
            t1 = time.time()
            if body.get("backdrop", "studio") == "studio" and self.seg is not None:
                try:
                    result = self._studio(result)
                except Exception as e:
                    print("backdrop failed:", e)
            t2 = time.time()
            buf = io.BytesIO()
            result.save(buf, format="PNG")
            return Response(buf.getvalue(), media_type="image/png",
                            headers={"X-Seconds": f"{t1 - t0:.1f}", "X-Backdrop-Seconds": f"{t2 - t1:.1f}"})

        return api
