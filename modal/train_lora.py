"""
Aarani's own try-on model: a LoRA fine-tune of Qwen-Image-Edit-2511 (Apache-2.0) on reverse training pairs.

  modal run modal/train_lora.py::pairs   - builds pairs from bench/train.json's catalogue photos (on the lab H100)
  modal run modal/train_lora.py::train   - trains the LoRA with Ostris ai-toolkit on an H100, saves /train/loras/<name>.safetensors

Run by .github/workflows/train-lora.yml. Training data and LoRAs live in the Modal volume "aarani-train".
"""
import io, json, os
import modal

AIT_COMMIT = "512459554fec9f66efc3cad148b54cdebd530e98"   # ai-toolkit, 11 Dec 2026
train_vol = modal.Volume.from_name("aarani-train", create_if_missing=True)
cache = modal.Volume.from_name("aarani-hf-cache", create_if_missing=True)
SITE = "https://mugunth01.github.io/aarani-boutique/assets/gen/"

ait_image = (
    modal.Image.from_registry("nvidia/cuda:13.0.1-cudnn-devel-ubuntu22.04", add_python="3.11")
    .apt_install("git", "libgl1", "libglib2.0-0", "ffmpeg")
    .run_commands(
        f"git clone https://github.com/ostris/ai-toolkit.git /opt/ait && cd /opt/ait && git checkout {AIT_COMMIT}",
        "pip install torch==2.13.0 torchvision==0.28.0 torchaudio==2.11.0 --index-url https://download.pytorch.org/whl/cu130",
        "cd /opt/ait && pip install -r requirements.txt",
    )
    .env({"HF_HOME": "/cache/hf", "HF_HUB_ENABLE_HF_TRANSFER": "0", "PYTHONUNBUFFERED": "1"})
)
app = modal.App("aarani-train")

EDIT_PROMPT = ("Image 2 shows a garment on a plain background. Dress the person in image 1 in exactly this garment: the same fabric "
               "colours, zari border, woven motifs, pallu, pleats, blouse colour and sleeve length, draped naturally on their body. Keep the "
               "person's face, hair, skin tone, body shape, pose, hands, camera framing and the background of image 1 exactly the same. "
               "Photorealistic photograph.")


@app.function(image=ait_image, gpu="H100", timeout=4 * 3600, volumes={"/train": train_vol, "/cache": cache})
def train_remote(cfg: dict) -> dict:
    """Writes the ai-toolkit config, trains, copies the final LoRA (and the step checkpoints) to /train/loras/."""
    import glob, shutil, subprocess, time, yaml
    train_vol.reload()
    name, data = cfg["name"], f"/train/{cfg['dataset']}"
    n = len(glob.glob(f"{data}/target/*.jpg"))
    if n < 10:
        raise RuntimeError(f"only {n} training pairs in {data}")
    samples = [{"prompt": EDIT_PROMPT, "ctrl_img_1": p, "ctrl_img_2": p.replace("control_1", "control_2")}
               for p in sorted(glob.glob(f"{data}/control_1/*.jpg"))[:: max(1, n // 2)][:2]]
    conf = {"job": "extension", "config": {"name": name, "process": [{
        "type": "diffusion_trainer", "training_folder": "/train/runs", "device": "cuda:0",
        "network": {"type": "lora", "linear": cfg.get("rank", 32), "linear_alpha": cfg.get("rank", 32)},
        "save": {"dtype": "float16", "save_every": cfg.get("save_every", 500), "max_step_saves_to_keep": 4},
        "datasets": [{"folder_path": f"{data}/target", "control_path": [f"{data}/control_1", f"{data}/control_2"],
                      "caption_ext": "txt", "caption_dropout_rate": 0.05, "resolution": cfg.get("resolution", [768, 1024])}],
        "train": {"batch_size": 1, "cache_text_embeddings": True, "steps": cfg.get("steps", 1500), "gradient_accumulation": 1,
                  "timestep_type": "weighted", "train_unet": True, "train_text_encoder": False, "gradient_checkpointing": True,
                  "noise_scheduler": "flowmatch", "optimizer": "adamw8bit", "lr": cfg.get("lr", 1e-4), "dtype": "bf16"},
        "model": {"name_or_path": "Qwen/Qwen-Image-Edit-2511", "arch": "qwen_image_edit_plus", "quantize": False, "low_vram": False},
        "sample": {"sampler": "flowmatch", "sample_every": cfg.get("save_every", 500), "width": 768, "height": 1152,
                   "samples": samples, "neg": "", "seed": 42, "walk_seed": False, "guidance_scale": 3, "sample_steps": 25},
    }]}, "meta": {"name": name, "version": "1.0"}}
    os.makedirs("/train/configs", exist_ok=True)
    path = f"/train/configs/{name}.yaml"
    yaml.safe_dump(conf, open(path, "w"), sort_keys=False)
    t0 = time.time()
    subprocess.run(["python", "run.py", path], cwd="/opt/ait", check=True)
    secs = round(time.time() - t0)
    os.makedirs("/train/loras", exist_ok=True)
    run_dir = f"/train/runs/{name}"
    saved = sorted(glob.glob(f"{run_dir}/{name}*.safetensors"))
    for f in saved:   # name_000000500.safetensors -> loras/<name>_s500.safetensors, final -> loras/<name>.safetensors
        b = os.path.basename(f)[:-12]
        step = b[len(name):].lstrip("_").lstrip("0")
        shutil.copy(f, f"/train/loras/{name}{'_s' + step if step else ''}.safetensors")
    train_vol.commit()
    sample_files = sorted(glob.glob(f"{run_dir}/samples/*.jpg"))[-8:]
    return {"name": name, "pairs": n, "seconds": secs, "cost_usd": round(secs * 0.001192, 2),
            "loras": sorted(os.listdir("/train/loras")), "samples": {os.path.basename(f): open(f, "rb").read() for f in sample_files}}


def _sheet(previews, path):
    from PIL import Image, ImageDraw
    W = 10 + 3 * 250
    S = Image.new("RGB", (W, 30 + len(previews) * 390), (247, 243, 237)); d = ImageDraw.Draw(S)
    d.text((10, 8), "Training pairs: input (plain clothes) | garment reference | target (real catalogue photo)", fill=(48, 36, 31))
    y = 30
    for p in previews:
        d.text((10, y), p["name"], fill=(48, 36, 31))
        for i, b in enumerate(p["images"]):
            S.paste(Image.open(io.BytesIO(b)), (10 + i * 250, y + 16))
        y += 390
    S.save(path)


@app.local_entrypoint()
def pairs():
    import requests
    cfg = json.load(open("bench/train.json"))
    items = []
    for gid in cfg["train_garments"]:
        r = requests.get(SITE + gid + ".webp", timeout=60); r.raise_for_status()
        items.append({"id": gid, "image": r.content, "variants": cfg.get("variants", 3)})
    Lab = modal.Cls.from_name("aarani-lab", "Lab")
    previews = []
    for i in range(0, len(items), 4):
        previews += Lab().make_pairs.remote(items[i:i + 4], f"/train/{cfg['dataset']}")
        print(len(previews), "pairs so far")
    os.makedirs("bench/out", exist_ok=True)
    for k in range(0, len(previews), 24):
        _sheet(previews[k:k + 24], f"bench/out/pairs_{k // 24}.png")
    json.dump({"pairs": len(previews)}, open("bench/out/pairs.json", "w"))
    print("built", len(previews), "pairs")


@app.local_entrypoint()
def train():
    cfg = json.load(open("bench/train.json"))
    res = train_remote.remote(cfg["train"] | {"dataset": cfg["dataset"]})
    os.makedirs("bench/out", exist_ok=True)
    for k, b in res.pop("samples").items():
        open(f"bench/out/train_sample_{k}", "wb").write(b)
    json.dump(res, open("bench/out/train.json", "w"), indent=1)
    print(json.dumps(res, indent=1))
