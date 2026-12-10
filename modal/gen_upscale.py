"""
Sharpens large site images with Real-ESRGAN x2 on a Modal GPU, then saves them at a web-friendly size.
Run by .github/workflows/generate-assets.yml (script = gen_upscale.py, only = comma-separated names).
"""
import os

import modal

app = modal.App("aarani-upscale")
image = modal.Image.debian_slim(python_version="3.11").pip_install(
    "torch==2.7.1", "torchvision==0.22.1", "spandrel", "huggingface_hub", "pillow", "numpy")

DEFAULT = ["hero-wedding-1", "hero-casual-2", "hero-party-1", "dressing-room-1", "dressing-room-men-1",
           "edit-wedding", "edit-everyday", "edit-party", "edit-traditional", "edit-men", "edit-new"]
MAX_SIDE = 2400  # longest side after upscaling


def load_upscaler():
    import torch
    from huggingface_hub import hf_hub_download
    from spandrel import ModelLoader
    path = hf_hub_download("ai-forever/Real-ESRGAN", "RealESRGAN_x2.pth")
    return ModelLoader().load_from_file(path).cuda().eval().half(), torch


def upscale(model, torch, img):
    import numpy as np
    from PIL import Image
    x = torch.from_numpy(np.asarray(img.convert("RGB"))).permute(2, 0, 1).float().div(255).unsqueeze(0).cuda().half()
    with torch.no_grad():
        y = model(x)
    y = y.squeeze(0).clamp(0, 1).mul(255).byte().permute(1, 2, 0).cpu().numpy()
    return Image.fromarray(y)


@app.function(gpu="L40S", image=image, timeout=1800)
def run(items: list) -> list:
    import io
    from PIL import Image
    model, torch = load_upscaler()
    out = []
    for name, data in items:
        img = Image.open(io.BytesIO(data))
        big = upscale(model, torch, img)
        k = MAX_SIDE / max(big.size)
        if k < 1:
            big = big.resize((round(big.width * k), round(big.height * k)), Image.LANCZOS)
        buf = io.BytesIO()
        big.save(buf, "WEBP", quality=88, method=6)
        out.append((name, buf.getvalue()))
        print("done", name, big.size)
    return out


@app.local_entrypoint()
def main(only: str = "", seed: int = 0):
    names = only.split(",") if only else DEFAULT
    items = [(n, open(f"assets/gen/{n}.webp", "rb").read()) for n in names if os.path.exists(f"assets/gen/{n}.webp")]
    for name, data in run.remote(items):
        with open(f"assets/gen/{name}.webp", "wb") as f:
            f.write(data)
    print(f"upscaled {len(items)} images")
