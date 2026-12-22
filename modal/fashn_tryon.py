"""
Second self-hosted try-on server: FASHN VTON v1.5 (Apache-2.0) on a Modal L4 GPU. Cheaper than the H100 app, garments less exact.
The shop uses it only when app_config "providers" names it (modal-h100,modal-l4).

Deployed by .github/workflows/deploy-ai.yml, which registers the address with the Supabase `tryon` function.

The public address is a small CPU gate; the GPU has no address of its own and starts only after the key and the pictures are checked.
    GET  /warm    (header X-Tryon-Key) wakes the GPU
    POST /tryon   {key, person_b64, garment_url, category} -> image/png      category: "tops" | "bottoms" | "one-pieces"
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


@app.cls(image=image, gpu="L4", volumes={"/cache": cache}, scaledown_window=60, timeout=300, max_containers=1)
class TryOn:
    @modal.enter()
    def load(self):
        from fashn_vton import TryOnPipeline
        self.pipe = TryOnPipeline(weights_dir="/opt/weights")
        self.cached = False

    @modal.method()
    def warm(self):
        return {"ok": True}

    @modal.method()
    def make(self, person: bytes, garment: bytes, category: str) -> tuple:
        import io, time
        from PIL import Image
        t0 = time.time()
        out = self.pipe(person_image=Image.open(io.BytesIO(person)).convert("RGB"), garment_image=Image.open(io.BytesIO(garment)).convert("RGB"),
                        category=category, garment_photo_type="model", num_timesteps=30, guidance_scale=1.5, skip_cfg_last_n_steps=3, seed=42).images[0]
        if not self.cached:                                  # keep the human-parser download for the next cold start
            cache.commit(); self.cached = True
        buf = io.BytesIO(); out.save(buf, format="PNG")
        return buf.getvalue(), round(time.time() - t0, 1)


gate_image = modal.Image.debian_slim(python_version="3.11").pip_install("fastapi[standard]", "pillow", "requests")
GARMENT_HOSTS = ("https://images.unsplash.com/", "https://plus.unsplash.com/", "https://dyebqusoqifnfdsbhrci.supabase.co/", "https://mugunth01.github.io/")


@app.function(image=gate_image, cpu=0.5, memory=1024, secrets=[modal.Secret.from_name("aarani-tryon")], timeout=300, max_containers=2, scaledown_window=60)
@modal.concurrent(max_inputs=20)
@modal.asgi_app()
def web():
    import base64, hmac, io, os
    import requests
    from fastapi import FastAPI, Header, HTTPException, Response
    from PIL import Image, ImageOps

    api = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    key = os.environ["TRYON_KEY"]
    Image.MAX_IMAGE_PIXELS = 40_000_000

    def check(given):
        if not hmac.compare_digest(str(given or "").encode(), key.encode()):
            raise HTTPException(401, "bad key")

    def picture(b: bytes) -> bytes:
        im = Image.open(io.BytesIO(b))
        if im.format not in ("JPEG", "PNG", "WEBP") or min(im.size) < 200:
            raise ValueError("not a usable JPG, PNG or WebP photo")
        im = ImageOps.exif_transpose(im).convert("RGB"); im.thumbnail((1024, 1536))
        buf = io.BytesIO(); im.save(buf, format="PNG"); return buf.getvalue()

    @api.get("/warm")
    def warm(x_tryon_key: str = Header("")):
        check(x_tryon_key)
        return TryOn().warm.remote()

    @api.post("/tryon")
    def tryon(b: dict):
        check(b.get("key"))
        gurl, category = str(b.get("garment_url", "")), b.get("category")
        if not gurl.startswith(GARMENT_HOSTS):
            raise HTTPException(400, "garment host not allowed")
        try:
            if len(str(b["person_b64"])) > 12_000_000:
                raise ValueError("photo too large")
            person = picture(base64.b64decode(b["person_b64"], validate=True))
            r = requests.get(gurl, timeout=30); r.raise_for_status()
            garment = picture(r.content)
        except Exception as e:
            raise HTTPException(400, f"could not read images: {e}")
        png, secs = TryOn().make.remote(person, garment, category if category in ("tops", "bottoms", "one-pieces") else "one-pieces")
        return Response(png, media_type="image/png", headers={"X-Seconds": str(secs)})

    return api
