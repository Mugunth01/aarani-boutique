"""
Aarani Model lab: FASHN VTON v1.5 on a Modal H100, for testing photos and settings (admin only).
Separate from the live try-on app (modal/fashn_tryon.py, L4), so testing never changes the shop.

Cost guard
    - the GPU exists only while working; it turns off 60 s after the last test (billing stops)
    - at most one H100 at a time, 5-minute cap per request
    - paid from Modal's monthly free credit; the workspace spend limit stays at $0

Deployed by .github/workflows/deploy-lab.yml, which registers the URL with the Supabase `lab` function.

POST /run  {key, person_b64, garment_b64, category, garment_photo_type, steps, guidance, seed, samples, segmentation_free, skip_cfg}
           -> {images: [png base64], seconds, cold_seconds, gpu}
GET  /warm -> {ok, cold_seconds}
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
    .env({"HF_HOME": "/cache/hf"})
)
cache = modal.Volume.from_name("aarani-hf-cache", create_if_missing=True)
GPU = "H100"


@app.cls(
    image=image,
    gpu=GPU,
    volumes={"/cache": cache},
    secrets=[modal.Secret.from_name("aarani-tryon")],
    scaledown_window=60,   # off one minute after the last test
    timeout=300,
    max_containers=1,      # never more than one H100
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
        def warm():
            return {"ok": True, "gpu": GPU, "cold_seconds": cold_once()}

        @api.post("/run")
        def run(b: dict):
            if b.get("key") != key:
                raise HTTPException(401, "bad key")
            cat = b.get("category") if b.get("category") in ("tops", "bottoms", "one-pieces") else "one-pieces"
            kind = b.get("garment_photo_type") if b.get("garment_photo_type") in ("model", "flat-lay") else "model"
            steps = max(10, min(60, int(b.get("steps") or 30)))
            guidance = max(1.0, min(3.0, float(b.get("guidance") or 1.5)))
            samples = max(1, min(4, int(b.get("samples") or 1)))
            seed = int(b.get("seed") or 42)
            # skipping guidance on the last N steps tones down over-saturated, glossy-looking fabric
            skip = max(0, min(15, int(b.get("skip_cfg") if b.get("skip_cfg") is not None else 1)))
            try:
                person, garment = img(b["person_b64"]), img(b["garment_b64"])
            except Exception as e:
                raise HTTPException(400, f"could not read images: {e}")
            t0 = time.time()
            out = self.pipe(person_image=person, garment_image=garment, category=cat, garment_photo_type=kind,
                            num_samples=samples, num_timesteps=steps, guidance_scale=guidance, seed=seed,
                            skip_cfg_last_n_steps=min(skip, steps - 1),
                            segmentation_free=bool(b.get("segmentation_free", True)))
            secs = round(time.time() - t0, 1)
            if not self.cached:
                cache.commit()
                self.cached = True
            images = []
            for im in out.images:
                buf = io.BytesIO()
                im.save(buf, format="JPEG", quality=92)
                images.append(base64.b64encode(buf.getvalue()).decode())
            return {"images": images, "seconds": secs, "cold_seconds": cold_once(), "gpu": GPU}

        return api
