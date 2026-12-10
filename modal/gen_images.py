"""
Generates the site's photography with FLUX.1-schnell (Apache-2.0) on a Modal GPU.
Run by .github/workflows/generate-assets.yml, which commits the images to assets/gen/.

    modal run modal/gen_images.py                      # every image in modal/assets.json
    modal run modal/gen_images.py --only a,b --seed 7  # just these, with a new seed
"""
import json
import os

import modal

app = modal.App("aarani-gen")
image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install("torch==2.5.1", "diffusers>=0.32", "transformers>=4.46", "accelerate", "sentencepiece",
                 "protobuf", "pillow", "hf_transfer")
    .env({"HF_HUB_ENABLE_HF_TRANSFER": "1"})
)


@app.function(gpu="L40S", image=image, timeout=3600)  # no Volume: weights are not stored, so no storage charges
def generate(jobs: list) -> list:
    import io

    import torch
    from diffusers import FluxPipeline

    pipe = FluxPipeline.from_pretrained("black-forest-labs/FLUX.1-schnell", torch_dtype=torch.bfloat16).to("cuda")
    out = []
    for j in jobs:
        img = pipe(j["prompt"], width=j["w"], height=j["h"], num_inference_steps=4, guidance_scale=0.0,
                   max_sequence_length=256, generator=torch.Generator("cuda").manual_seed(j["seed"])).images[0]
        buf = io.BytesIO()
        img.save(buf, "WEBP", quality=86)
        out.append((j["name"], buf.getvalue()))
        print("done", j["name"])
    return out


@app.local_entrypoint()
def main(only: str = "", seed: int = 0):
    jobs = json.load(open("modal/assets.json"))
    if only:
        names = set(only.split(","))
        jobs = [j for j in jobs if j["name"] in names]
    if seed:
        for j in jobs:
            j["seed"] = seed
    os.makedirs("assets/gen", exist_ok=True)
    for name, data in generate.remote(jobs):
        with open(f"assets/gen/{name}.webp", "wb") as f:
            f.write(data)
    print(f"saved {len(jobs)} images")
