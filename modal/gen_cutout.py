"""
Cuts the background out of every hanger photo (BiRefNet via rembg) so garments hang on the site's own brass rail.
Writes assets/gen/hanger-cut-<id>.webp with transparency. Run by generate-assets.yml (script = gen_cutout.py).
"""
import glob
import os

import modal

app = modal.App("aarani-cutout")
image = (modal.Image.debian_slim(python_version="3.11").pip_install("rembg[cpu]", "pillow")
         .env({"U2NET_HOME": "/opt/u2net"})
         .run_commands("python -c \"from rembg import new_session; new_session('birefnet-general')\""))


@app.function(image=image, cpu=16, memory=16384, timeout=1800)
def cut(items: list) -> list:
    import io
    from PIL import Image
    from rembg import new_session, remove
    sess = new_session("birefnet-general")
    out = []
    for name, data in items:
        im = Image.open(io.BytesIO(data)).convert("RGB")
        rgba = remove(im, session=sess, post_process_mask=True)
        bbox = rgba.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
        if bbox:  # keep the full canvas width so every hanger lines up, trim only empty space at the bottom
            rgba = rgba.crop((0, 0, rgba.width, min(rgba.height, bbox[3] + 12)))
        buf = io.BytesIO()
        rgba.save(buf, "WEBP", quality=90, method=6)
        out.append((name.replace("hanger-", "hanger-cut-"), buf.getvalue()))
        print("done", name)
    return out


@app.local_entrypoint()
def main(only: str = "", seed: int = 0):
    files = sorted(glob.glob("assets/gen/hanger-*.webp"))
    files = [f for f in files if "hanger-cut-" not in f]
    if only:
        keep = set(only.split(","))
        files = [f for f in files if os.path.basename(f)[:-5] in keep]
    items = [(os.path.basename(f)[:-5], open(f, "rb").read()) for f in files]
    for name, data in cut.remote(items):
        with open(f"assets/gen/{name}.webp", "wb") as f:
            f.write(data)
    print(f"cut {len(items)} images")
