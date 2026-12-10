"""
Runway walking clips with the larger Wan 2.2 I2V-A14B model (Apache-2.0) on an H200, one container per scene,
then Real-ESRGAN x2 to a 1920x1080 master. Faces are restored afterwards by gen_faces.py.
Run by generate-assets.yml (script = gen_videos14.py).
"""
import os

import modal

app = modal.App("aarani-video14")
image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg")
    .pip_install("torch==2.7.1", "torchvision==0.22.1", "diffusers>=0.35", "transformers>=4.51,<5", "accelerate",
                 "sentencepiece", "protobuf", "pillow", "imageio", "imageio-ffmpeg", "ftfy", "spandrel", "huggingface_hub",
                 "hf_transfer")
    .env({"HF_HUB_ENABLE_HF_TRANSFER": "1"})
)
SOURCE = {"hero-wedding": "hero-wedding-1", "hero-casual": "hero-casual-2", "hero-party": "hero-party-1"}
SCENES = {
    "hero-wedding": "A bride and groom fashion models walk slowly and gracefully toward the camera down a wedding runway, natural relaxed stride, "
                    "faces calm and clearly visible, steady eye line, the bridal lehenga and dupatta sway softly, the sherwani stole moves gently, "
                    "warm golden light, the seated audience stays still, smooth slow tracking camera, cinematic, realistic human motion",
    "hero-casual": "Two fashion models walk relaxed and confident toward the camera on a minimal daylight runway, natural stride, "
                   "faces calm and clearly visible, the linen fabric moves lightly with each step, smooth slow tracking camera, soft daylight, "
                   "realistic human motion, cinematic",
    "hero-party": "Two fashion models walk confidently toward the camera on a dark glossy runway under spotlights, natural stride, "
                  "faces calm and clearly visible, the sequin gown shimmers and sways with each step, reflections on the floor, "
                  "smooth slow tracking camera, cinematic, realistic human motion",
}
NEG = ("distorted face, asymmetric eyes, deformed face, morphing, melting, extra limbs, deformed hands, blurry, flicker, static, "
       "frozen, low quality, text, watermark, camera shake, fast motion, people appearing, cartoon, oversaturated")


@app.function(gpu="H200", image=image, timeout=3600)
def make(name: str, data: bytes) -> bytes:
    import io
    import subprocess

    import numpy as np
    import torch
    from diffusers import AutoencoderKLWan, WanImageToVideoPipeline
    from diffusers.utils import export_to_video
    from huggingface_hub import hf_hub_download
    from PIL import Image, ImageOps
    from spandrel import ModelLoader

    mid = "Wan-AI/Wan2.2-I2V-A14B-Diffusers"
    vae = AutoencoderKLWan.from_pretrained(mid, subfolder="vae", torch_dtype=torch.float32)
    pipe = WanImageToVideoPipeline.from_pretrained(mid, vae=vae, torch_dtype=torch.bfloat16).to("cuda")
    up = ModelLoader().load_from_file(hf_hub_download("ai-forever/Real-ESRGAN", "RealESRGAN_x2.pth")).cuda().eval().half()

    img = ImageOps.fit(Image.open(io.BytesIO(data)).convert("RGB"), (1280, 720))
    frames = pipe(image=img, prompt=SCENES[name], negative_prompt=NEG, height=720, width=1280, num_frames=81,
                  num_inference_steps=40, guidance_scale=3.5, guidance_scale_2=3.5,
                  generator=torch.Generator("cuda").manual_seed(7), output_type="np").frames[0]
    sharp = []
    with torch.no_grad():
        for k in range(0, len(frames), 8):
            x = torch.from_numpy(np.stack(frames[k:k + 8])).permute(0, 3, 1, 2).cuda().half()
            y = up(x).clamp(0, 1).float()
            y = torch.nn.functional.interpolate(y, size=(1080, 1920), mode="bicubic", antialias=True).clamp(0, 1)
            sharp.extend(list(y.permute(0, 2, 3, 1).cpu().numpy()))
    export_to_video(sharp, "/tmp/raw.mp4", fps=16, quality=10)
    # Wan A14B renders at 16 fps; motion-interpolate to 24 fps for smooth walking
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/raw.mp4", "-vf", "minterpolate=fps=24:mi_mode=mci:mc_mode=aobmc:vsbmc=1",
                    "-c:v", "libx264", "-preset", "slow", "-tune", "film", "-crf", "18", "-profile:v", "high", "-pix_fmt", "yuv420p",
                    "-movflags", "+faststart", "-an", "/tmp/out.mp4"], check=True)
    print("done", name)
    return open("/tmp/out.mp4", "rb").read()


@app.local_entrypoint()
def main(only: str = "", seed: int = 0):
    names = only.split(",") if only else list(SCENES)
    calls = [(n, make.spawn(n, open(f"assets/gen/{SOURCE[n]}.webp", "rb").read())) for n in names]
    for n, c in calls:
        with open(f"assets/gen/{n}.mp4", "wb") as f:
            f.write(c.get())
    print(f"saved {len(names)} clips")
