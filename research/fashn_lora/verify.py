"""
Checks, on the real published weights and a CPU, what has to be true before anyone spends GPU money on training FASHN VTON v1.5:
 1. the parameter count and that low-rank adapters fit, starting as exactly the published model
 2. the training objective: does the model predict v = image - noise on the path its own sampler uses?
 3. gradients reach only the adapters, and the loss of one example falls in a few steps
 4. the adapters load back from their own file, and the published weight file is unchanged
Usage: python research/fashn_lora/verify.py <person.jpg> <garment.jpg> <result.jpg> <out.json>
"""
import hashlib, json, sys, time
import torch
from PIL import Image
from fashn_vton import TryOnPipeline
from fashn_vton.utils import normalize_uint8_to_neg1_1, numpy_to_torch
from safetensors.torch import load_file, save_file
import numpy as np
import lora

W = "/tmp/weights"; sha = lambda: hashlib.sha256(open(f"{W}/model.safetensors", "rb").read()).hexdigest()
person, garment, target = (Image.open(p).convert("RGB") for p in sys.argv[1:4])
out = {"weights_sha256_before": sha()}
torch.set_num_threads(4); torch.manual_seed(0)
pipe = TryOnPipeline(weights_dir=W, device="cpu")
got = {}
pipe._sample = lambda **k: got.update(k) or [Image.new("RGB", (576, 864))]           # the pipeline's own preparation, without the sampling
pipe(person_image=person, garment_image=garment, category="one-pieces", segmentation_free=True)
model = pipe.tryon_model
out["parameters_million"] = round(sum(p.numel() for p in model.parameters()) / 1e6, 1)
# half resolution (a quarter of the tokens) keeps this affordable on a CPU; the layers are the same
half = lambda x: torch.nn.functional.interpolate(x, size=(432, 288), mode="area")
model.input_shape = (432, 288)
cond = {k: half(got[k]) for k in ("ca_images", "garment_images", "person_poses", "garment_poses")}; cond["garment_categories"] = got["garment_categories"]
image = half(normalize_uint8_to_neg1_1(numpy_to_torch(pipe.resize_pad_fn(np.array(target.resize((576, 864))))).unsqueeze(0)))
noise = torch.randn_like(image)

print("objective", flush=True); out["objective"] = []
with torch.no_grad():
    for t in (0.15, 0.5, 0.85):
        tt = torch.tensor([t]); x, v = lora.rf_batch(image, tt, noise); t0 = time.time(); p = model(x, tt, **cond)["x"]
        mse = lambda a, b: round(float(((a - b) ** 2).mean()), 4)
        out["objective"].append({"t": t, "v_image_minus_noise": mse(p, v), "opposite_sign": mse(p, -v), "predicts_noise": mse(p, noise), "predicts_image": mse(p, image),
                                 "always_zero": mse(torch.zeros_like(v), v), "seconds": round(time.time() - t0, 1)})
        print(out["objective"][-1], flush=True)
    tt = torch.tensor([0.5]); x, _ = lora.rf_batch(image, tt, noise); before = model(x, tt, **cond)["x"]
names = lora.inject(model, rank=16)
train = [p for p in model.parameters() if p.requires_grad]
with torch.no_grad():
    out["adapters"] = {"layers": len(names), "rank": 16, "trainable_million": round(sum(p.numel() for p in train) / 1e6, 2),
                       "change_at_start": float((model(x, tt, **cond)["x"] - before).abs().max())}
print(out["adapters"], flush=True)
opt = torch.optim.AdamW(train, lr=1e-3); losses = []
for i in range(6):
    t0 = time.time(); opt.zero_grad(); l = lora.loss_fn(model, image, cond, torch.tensor([0.5]), noise); l.backward()
    if i == 0:
        out["gradients_only_on_adapters"] = all(p.grad is None for n, p in model.named_parameters() if ".up." not in n and ".down." not in n) and any(p.grad.abs().sum() > 0 for p in train)
    opt.step(); losses.append(round(float(l), 5)); print("step", i, losses[-1], round(time.time() - t0, 1), "s", flush=True)
out["one_example_loss"] = losses
save_file(lora.state(model), "/tmp/fashn_lora_test.safetensors")
with torch.no_grad():
    a = model(x, tt, **cond)["x"]
    for p in train: p.zero_()
    lora.load(model, load_file("/tmp/fashn_lora_test.safetensors")); out["reload_difference"] = float((model(x, tt, **cond)["x"] - a).abs().max())
out["weights_unchanged"] = sha() == out["weights_sha256_before"]
json.dump(out, open(sys.argv[4], "w"), indent=1); print(json.dumps(out, indent=1))
