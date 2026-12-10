"""Puts a portrait runway look on a 16:9 stage: the sides continue the stage's own colours row by row,
darkening outward like a spotlit set, so the video model starts from a full landscape frame."""
import numpy as np
from PIL import Image, ImageFilter


def compose(src: Image.Image, W: int = 1280, H: int = 704) -> Image.Image:
    p = src.convert("RGB")
    w = round(p.width * H / p.height)
    fg = p.resize((w, H), Image.LANCZOS)
    a = np.asarray(fg).astype(np.float32)
    row = np.concatenate([a[:, :24], a[:, -6:]], axis=1).mean(axis=1)          # stage colour per row
    row = np.asarray(Image.fromarray(row[:, None, :].astype(np.uint8).repeat(8, 1)).filter(ImageFilter.GaussianBlur(6)))[:, 0].astype(np.float32)
    x = np.abs(np.arange(W) - W / 2) / (W / 2)                                 # 0 centre .. 1 edge
    fade = np.clip(1.15 - 0.75 * x ** 1.4, 0.25, 1)
    bg = row[:, None, :] * fade[None, :, None]
    out = Image.fromarray(bg.clip(0, 255).astype(np.uint8))
    m = np.ones((H, w), np.float32); r = 36; ramp = np.linspace(0, 1, r)
    m[:, :r] *= ramp; m[:, -r:] *= ramp[::-1]
    out.paste(fg, ((W - w) // 2, 0), Image.fromarray((m * 255).astype(np.uint8)))
    return out


if __name__ == "__main__":
    import sys
    compose(Image.open(sys.argv[1])).save(sys.argv[2], quality=92)
