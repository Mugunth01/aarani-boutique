"""
Aarani AI try-on server: FASHN VTON v1.5 (Apache-2.0) on a Modal L4 GPU.

Deploy from your own computer (needs Python 3.10+):
    pip install modal
    modal setup                      # opens the browser and logs you in
    modal secret create aarani-tryon TRYON_KEY=<the key from README>
    modal deploy modal/fashn_tryon.py

Modal prints one URL ending in .modal.run. Send that URL to be connected to Supabase.

Endpoints
    GET  /warm    (header X-Tryon-Key) wakes the GPU so the next try-on is fast
    POST /tryon   {key, person_b64, garment_url, category} -> image/png
                  category: "tops" | "bottoms" | "one-pieces"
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
    .env({"HF_HOME": "/cache/hf"})
)
cache = modal.Volume.from_name("aarani-hf-cache", create_if_missing=True)


@app.cls(
    image=image,
    gpu="L4",
    volumes={"/cache": cache},
    secrets=[modal.Secret.from_name("aarani-tryon")],
    scaledown_window=120,  # GPU stays on 2 minutes after the last try-on, then turns off (₹0 while off)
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

    def _run(self, person, garment, category):
        extra = {}
        # optional arguments, passed only if this FASHN version supports them
        if "garment_photo_type" in self.params:
            extra["garment_photo_type"] = "model"  # boutique photos show the dress worn by a model
        if "seed" in self.params:
            extra["seed"] = 42
        out = self.pipe(person_image=person, garment_image=garment, category=category, **extra)
        if not self.cached:  # keep the human-parser download for the next cold start
            cache.commit()
            self.cached = True
        return out.images[0]

    @modal.asgi_app()
    def web(self):
        import base64, hmac, io, os, time
        import requests
        from fastapi import FastAPI, Header, HTTPException, Response
        from PIL import Image, ImageOps

        api = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
        Image.MAX_IMAGE_PIXELS = 40_000_000
        key = os.environ["TRYON_KEY"]
        allowed = ("https://images.unsplash.com/", "https://plus.unsplash.com/", "https://dyebqusoqifnfdsbhrci.supabase.co/",
                   "https://mugunth01.github.io/")

        def check(given):
            if not hmac.compare_digest(str(given or "").encode(), key.encode()):
                raise HTTPException(401, "bad key")

        def load_img(b: bytes):
            im = Image.open(io.BytesIO(b))
            im = ImageOps.exif_transpose(im).convert("RGB")
            im.thumbnail((1024, 1536))
            return im

        @api.get("/warm")
        def warm(x_tryon_key: str = Header("")):
            check(x_tryon_key)
            return {"ok": True}

        @api.post("/tryon")
        def tryon(body: dict):
            check(body.get("key"))
            category = body.get("category", "one-pieces")
            if category not in ("tops", "bottoms", "one-pieces"):
                category = "one-pieces"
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
            result = self._run(person, garment, category)
            buf = io.BytesIO()
            result.save(buf, format="PNG")
            return Response(buf.getvalue(), media_type="image/png", headers={"X-Seconds": f"{time.time() - t0:.1f}"})

        return api
