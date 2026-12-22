"""
Our own try-on model: a LoRA fine-tune of Qwen-Image-Edit-2511 (Apache-2.0) on reverse training pairs.

  modal run modal/train_lora.py::check   - checks bench/train.json against the garment registry (no GPU, no cost)
  modal run modal/train_lora.py::pairs   - builds and filters the pairs on the lab H100, writes <dataset>/manifest.json
  modal run modal/train_lora.py::train   - trains with Ostris ai-toolkit on an H100, saves /train/loras/<name>.safetensors

Started by hand only (.github/workflows/train-lora.yml). Training data and LoRAs live in the Modal volume "aarani-train".
What stops a run: garments missing from bench/datasets/registry.json or not cleared there, targets that are not photographs,
mirrored references, a garment in two splits, too few pairs, files that changed since the manifest, or a LoRA name in use.
"""
import io, json, os
import modal
import tryon_quality as tq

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
    .add_local_python_source("tryon_quality")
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
    name, root = cfg["name"], f"/train/{cfg['dataset']}"
    data = f"{root}/train"
    if os.path.exists(f"/train/loras/{name}.safetensors"):
        raise RuntimeError(f"a LoRA called {name} exists: production weights are never overwritten, choose a new name")
    rows = json.load(open(f"{root}/manifest.json"))["pairs"]
    stop = tq.manifest_problems(rows, "train", cfg.get("min_pairs", 200), cfg.get("allow_synthetic_targets", False))
    use = [r for r in rows if r["split"] == "train" and not r.get("rejected")]
    listed = set()
    for r in use:
        for f in r["files"].values():
            listed.add(f["path"])
            if not os.path.exists(f"{root}/{f['path']}") or tq.sha256(open(f"{root}/{f['path']}", "rb").read()) != f["sha256"]:
                stop.append(f"file changed or missing: {f['path']}")
    extra = [p for p in glob.glob(f"{data}/target/*.jpg") if os.path.relpath(p, root) not in listed]
    if extra:
        stop.append(f"{len(extra)} pictures in the training folder are not in the manifest")
    if stop:
        raise RuntimeError("training stopped:\n- " + "\n- ".join(stop[:20]))
    n = len(use)
    # progress pictures come from the validation garments, never from training ones
    val = sorted(glob.glob(f"{root}/val/control_1/*.jpg")) or sorted(glob.glob(f"{data}/control_1/*.jpg"))
    samples = [{"prompt": EDIT_PROMPT, "ctrl_img_1": p, "ctrl_img_2": p.replace("control_1", "control_2")} for p in val[:: max(1, len(val) // 4)][:4]]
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
    json.dump({"name": name, "config": cfg, "ai_toolkit": AIT_COMMIT, "base": "Qwen/Qwen-Image-Edit-2511", "manifest_sha256": tq.sha256(open(f"{root}/manifest.json", "rb").read()),
               "pairs": n, "seconds": secs}, open(f"/train/loras/{name}.json", "w"), indent=1)
    train_vol.commit()
    sample_files = sorted(glob.glob(f"{run_dir}/samples/*.jpg"))[-8:]
    return {"name": name, "pairs": n, "seconds": secs, "cost_usd": round(secs * 0.001192, 2),
            "loras": sorted(os.listdir("/train/loras")), "samples": {os.path.basename(f): open(f, "rb").read() for f in sample_files}}


def _sheet(previews, path):
    from PIL import Image, ImageDraw
    W = 10 + 3 * 250
    S = Image.new("RGB", (W, 30 + len(previews) * 390), (247, 243, 237)); d = ImageDraw.Draw(S)
    d.text((10, 8), "Training pairs: input (plain clothes) | garment reference | target (photograph)", fill=(48, 36, 31))
    y = 30
    for p in previews:
        d.text((10, y), p["name"], fill=(48, 36, 31))
        for i, b in enumerate(p["images"]):
            S.paste(Image.open(io.BytesIO(b)), (10 + i * 250, y + 16))
        y += 390
    S.save(path)


def _plan():
    """The garments named in bench/train.json with their registry rows, and everything wrong with that list."""
    cfg = json.load(open("bench/train.json"))
    reg = {r["garment_id"]: r for r in json.load(open("bench/datasets/registry.json"))}
    stop, rows = [], []
    for gid in cfg["garments"]:
        r = reg.get(gid)
        if r is None:
            stop.append(f"{gid}: not in bench/datasets/registry.json"); continue
        if r["split"] == "test":
            stop.append(f"{gid}: held-out test garment"); continue
        if not r["training_allowed"] and not cfg["train"].get("allow_synthetic_targets"):
            stop.append(f"{gid}: {r['why_not']}"); continue
        rows.append(r)
    if not cfg["garments"]:
        stop.append("no garments listed: add cleared photos to bench/datasets/owned.json and their ids to bench/train.json")
    return cfg, rows, stop


@app.local_entrypoint()
def check():
    cfg, rows, stop = _plan()
    print(f"{len(rows)} garments ready, {len(stop)} problems")
    for p in stop:
        print("-", p)
    if stop:
        raise SystemExit(1)


@app.local_entrypoint()
def pairs():
    import requests
    cfg, rows, stop = _plan()
    if stop:
        raise SystemExit("not started:\n- " + "\n- ".join(stop))
    items = []
    for r in rows:
        if r["image"].startswith("http"):
            q = requests.get(r["image"], timeout=60); q.raise_for_status(); data = q.content
        else:
            data = open(r["image"], "rb").read()
        if r.get("sha256") and tq.sha256(data) != r["sha256"]:
            raise SystemExit(f"{r['garment_id']}: the photo changed since the registry was written")
        keep = ("garment_id", "split", "target_origin", "licence", "licence_proof", "rights_holder", "person_consent", "consent_ref", "training_allowed")
        items.append({"image": data, "variants": cfg.get("variants", 3), "target_sha256": tq.sha256(data), **{k: r.get(k) for k in keep}})
    Lab = modal.Cls.from_name("aarani-lab", "Lab")
    done, out = [], f"/train/{cfg['dataset']}"
    for i in range(0, len(items), 4):
        done += Lab().make_pairs.remote(items[i:i + 4], out)
        print(len(done), "pairs built,", sum(not r["rejected"] for r in done), "kept")
    os.makedirs("bench/out", exist_ok=True)
    shown = [{"name": r["pair_id"] + ("  REJECTED: " + "; ".join(r["rejected"]) if r["rejected"] else ""), "images": r.pop("preview")} for r in done if r.get("preview")]
    for k in range(0, len(shown), 24):
        _sheet(shown[k:k + 24], f"bench/out/pairs_{k // 24}.png")
    manifest = json.dumps({"dataset": cfg["dataset"], "limits": tq.PAIR_LIMITS, "pairs": done}, indent=1)
    open("bench/out/manifest.json", "w").write(manifest)
    save_manifest.remote(cfg["dataset"], manifest)
    print("kept", sum(not r["rejected"] for r in done), "of", len(done))


@app.function(image=ait_image, volumes={"/train": train_vol})
def save_manifest(dataset: str, text: str):
    os.makedirs(f"/train/{dataset}", exist_ok=True)
    open(f"/train/{dataset}/manifest.json", "w").write(text); train_vol.commit()


@app.local_entrypoint()
def train():
    cfg, _, stop = _plan()
    if stop:
        raise SystemExit("not started:\n- " + "\n- ".join(stop))
    res = train_remote.remote(cfg["train"] | {"dataset": cfg["dataset"]})
    os.makedirs("bench/out", exist_ok=True)
    for k, b in res.pop("samples").items():
        open(f"bench/out/train_sample_{k}", "wb").write(b)
    json.dump(res, open("bench/out/train.json", "w"), indent=1)
    print(json.dumps(res, indent=1))
