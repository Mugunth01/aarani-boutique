"""
Turns each chosen runway still (SOURCE below) into a 5-second walking clip with Wan 2.2 TI2V-5B
(Apache-2.0) on a Modal GPU. Run by .github/workflows/generate-assets.yml (script = gen_videos.py).

    modal run modal/gen_videos.py                    # wedding, casual and party
    modal run modal/gen_videos.py --only hero-party  # one scene
"""
import os

import modal

app = modal.App("aarani-video")
image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg")
    .pip_install("torch==2.7.1", "torchvision==0.22.1", "diffusers>=0.35", "transformers>=4.51,<5", "accelerate",
                 "sentencepiece", "protobuf", "pillow", "imageio", "imageio-ffmpeg", "ftfy", "spandrel", "huggingface_hub")
)

SCENES = {
    "hero-wedding": "The two fashion models walk slowly and gracefully toward the camera down the wedding runway with a natural stride, "
                    "the bridal lehenga skirt and dupatta sway softly with each step, the sherwani stole moves gently, "
                    "warm golden light, the seated audience stays still, static camera, cinematic, realistic motion",
    "hero-casual": "The two fashion models walk relaxed and confident toward the camera on a minimal daylight runway, natural stride, "
                   "the linen fabric moves lightly with each step, static camera, soft daylight, realistic motion, cinematic",
    "hero-party": "The two fashion models walk confidently toward the camera on a dark glossy runway under spotlights, natural stride, "
                  "the sequin gown shimmers and sways with each step, reflections on the floor, static camera, cinematic, realistic motion",
}
SOURCE = {"hero-wedding": "hero-wedding-1", "hero-casual": "hero-casual-2", "hero-party": "hero-party-1"}  # the chosen stills
NEG = ("static, frozen, blurry, distorted face, deformed hands, extra limbs, morphing, flicker, low quality, text, watermark, "
       "camera shake, fast motion, people appearing, cartoon")


@app.function(gpu="H100", image=image, timeout=3600)
def make(jobs: list) -> list:
    import io
    import subprocess

    import torch
    from diffusers import AutoencoderKLWan, WanImageToVideoPipeline
    from diffusers.utils import export_to_video
    from PIL import Image, ImageOps

    import numpy as np
    from huggingface_hub import hf_hub_download
    from spandrel import ModelLoader

    up = ModelLoader().load_from_file(hf_hub_download("ai-forever/Real-ESRGAN", "RealESRGAN_x2.pth")).cuda().eval().half()

    mid = "Wan-AI/Wan2.2-TI2V-5B-Diffusers"
    vae = AutoencoderKLWan.from_pretrained(mid, subfolder="vae", torch_dtype=torch.float32)
    pipe = WanImageToVideoPipeline.from_pretrained(mid, vae=vae, torch_dtype=torch.bfloat16).to("cuda")
    out = []
    for name, data in jobs:
        img = ImageOps.fit(Image.open(io.BytesIO(data)).convert("RGB"), (1280, 704))
        frames = pipe(image=img, prompt=SCENES[name], negative_prompt=NEG, height=704, width=1280, num_frames=121,
                      num_inference_steps=40, guidance_scale=5.0, generator=torch.Generator("cuda").manual_seed(5),
                      output_type="np").frames[0]
        # Real-ESRGAN x2 on every frame (1280x704 -> 2560x1408), then a clean 1920x1056 master
        sharp = []
        with torch.no_grad():
            for k in range(0, len(frames), 8):
                x = torch.from_numpy(np.stack(frames[k:k + 8])).permute(0, 3, 1, 2).cuda().half()
                y = up(x).clamp(0, 1).float()
                y = torch.nn.functional.interpolate(y, size=(1056, 1920), mode="bicubic", antialias=True).clamp(0, 1)
                sharp.extend(list(y.permute(0, 2, 3, 1).cpu().numpy()))
        export_to_video(sharp, "/tmp/raw.mp4", fps=24, quality=10)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/raw.mp4", "-c:v", "libx264", "-preset", "slow",
                        "-tune", "film", "-crf", "19", "-profile:v", "high", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
                        "-an", "/tmp/out.mp4"], check=True)
        out.append((name, open("/tmp/out.mp4", "rb").read()))
        print("done", name)
    return out


@app.local_entrypoint()
def main(only: str = "", seed: int = 0):
    names = only.split(",") if only else list(SCENES)
    jobs = [(n, open(f"assets/gen/{SOURCE[n]}.webp", "rb").read()) for n in names]
    os.makedirs("assets/gen", exist_ok=True)
    for name, data in make.remote(jobs):
        with open(f"assets/gen/{name}.mp4", "wb") as f:
            f.write(data)
    print(f"saved {len(jobs)} clips")
