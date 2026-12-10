"""
One runway clip from a reference look the owner supplied (assets/ref/<name>.jpg), with Wan 2.2 TI2V-5B on a Modal GPU.
Budget guard: a single H100 call with a 20-minute hard timeout (well under $2 at Modal's H100 rate).

    modal run modal/gen_ref_video.py --only party
"""
import os

import modal

app = modal.App("aarani-ref-video")
image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg")
    .pip_install("torch==2.7.1", "torchvision==0.22.1", "diffusers>=0.35", "transformers>=4.51,<5", "accelerate",
                 "sentencepiece", "protobuf", "pillow", "imageio", "imageio-ffmpeg", "ftfy", "spandrel", "huggingface_hub")
    .add_local_python_source("compose_ref")
)
SCENES = {
    "party": "The man in the black velvet tuxedo and the woman in the emerald green sequin gown walk confidently toward the camera "
             "side by side down the dark glossy runway under blue spotlights, natural catwalk stride, the sequin gown shimmers and its "
             "sheer train sways with each step, reflections on the floor, faces stay sharp and unchanged, static camera, cinematic, realistic motion",
}
NEG = ("static, frozen, blurry, distorted face, changing face, deformed hands, extra limbs, morphing, flicker, low quality, text, "
       "watermark, camera shake, fast motion, people appearing, cartoon, outfit change")


@app.function(gpu="H100", image=image, timeout=1200)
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
    from compose_ref import compose
    for name, data in jobs:
        img = compose(Image.open(io.BytesIO(data)))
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
    names = only.split(",") if only else ["party"]
    jobs = [(n, open(f"assets/ref/{n}-look.jpg", "rb").read()) for n in names]
    os.makedirs("assets/gen", exist_ok=True)
    for name, data in make.remote(jobs):
        with open(f"assets/gen/hero-{name}-2.mp4", "wb") as f:
            f.write(data)
    print(f"saved {len(jobs)} clips")
