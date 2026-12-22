"""
LoRA for FASHN VTON v1.5 (research only, not used by the shop).

FASHN's repository has inference code only: no training script, no LoRA loader. Its model (TryOnModel, an MMDiT adapted from FLUX.1)
is built from plain nn.Linear layers, so low-rank adapters can be added from outside without touching the published weights.
The adapters are saved in a file of their own; the base file is opened read-only and its hash is checked in verify.py.
"""
import torch
from torch import nn

# attention and the parallel attention/MLP layers; time, category and modulation layers stay as FASHN trained them
TARGETS = ("img_attn.qkv", "img_attn.proj", "txt_attn.qkv", "txt_attn.proj", "linear1", "linear2")


class LoRALinear(nn.Module):
    def __init__(self, base: nn.Linear, rank=16, alpha=16):
        super().__init__()
        self.base, self.scale = base.requires_grad_(False), alpha / rank
        self.down = nn.Linear(base.in_features, rank, bias=False)
        self.up = nn.Linear(rank, base.out_features, bias=False)
        nn.init.normal_(self.down.weight, std=1 / rank)
        nn.init.zeros_(self.up.weight)                     # starts as exactly the published model

    def forward(self, x):
        return self.base(x) + self.up(self.down(x.to(self.down.weight.dtype))).to(x.dtype) * self.scale


def inject(model: nn.Module, rank=16, alpha=16, targets=TARGETS):
    model.requires_grad_(False)
    done = []
    for name, m in list(model.named_modules()):
        if isinstance(m, nn.Linear) and name.endswith(targets):
            parent = model.get_submodule(name.rsplit(".", 1)[0])
            setattr(parent, name.rsplit(".", 1)[1], LoRALinear(m, rank, alpha)); done.append(name)
    return done


def state(model):
    return {n: p.detach().clone() for n, p in model.named_parameters() if p.requires_grad}


def load(model, sd):
    own = dict(model.named_parameters())
    for n, v in sd.items():
        own[n].data.copy_(v)


def rf_batch(image, t, noise):
    """The path the published sampler walks: t = 0 is noise, t = 1 is the picture, and it adds dt * v at every step.
    So x_t = (1 - t) * noise + t * image, and the model is asked for v = image - noise (rectified flow)."""
    t = t.view(-1, 1, 1, 1)
    return (1 - t) * noise + t * image, image - noise


def loss_fn(model, image, cond, t, noise):
    x, v = rf_batch(image, t, noise)
    return torch.nn.functional.mse_loss(model(x, t, **cond)["x"], v)
