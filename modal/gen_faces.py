"""
Restores the models' faces in every frame of the runway clips with GFPGAN v1.4 (Apache-2.0) on a Modal GPU.
Each restored face is blended with the original (WEIGHT) so faces stay natural and do not flicker between frames.
Run by generate-assets.yml (script = gen_faces.py, only = hero-wedding,hero-casual,hero-party).
"""
import os

import modal

app = modal.App("aarani-faces")
image = (
    modal.Image.debian_slim(python_version="3.10")
    .apt_install("ffmpeg", "libgl1", "libglib2.0-0", "wget")
    .pip_install("torch==2.0.1", "torchvision==0.15.2", extra_index_url="https://download.pytorch.org/whl/cu118")
    .pip_install("numpy<2", "opencv-python-headless<4.11", "basicsr==1.4.2", "facexlib==0.3.0", "gfpgan==1.3.8")
    .run_commands("mkdir -p /w && wget -q -O /w/GFPGANv1.4.pth https://github.com/TencentARC/GFPGAN/releases/download/v1.3.4/GFPGANv1.4.pth")
)
WEIGHT = 0.55


@app.function(gpu="L40S", image=image, timeout=3600)
def restore(name: str, data: bytes) -> bytes:
    import subprocess

    import cv2
    from gfpgan import GFPGANer

    gf = GFPGANer(model_path="/w/GFPGANv1.4.pth", upscale=1, arch="clean", channel_multiplier=2, bg_upsampler=None)
    open("/tmp/in.mp4", "wb").write(data)
    cap = cv2.VideoCapture("/tmp/in.mp4")
    w, h = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS) or 24
    enc = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}",
                            "-r", str(fps), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-tune", "film", "-crf", "19",
                            "-profile:v", "high", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", "/tmp/out.mp4"],
                           stdin=subprocess.PIPE)
    n = faces = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        crops, _, out = gf.enhance(frame, has_aligned=False, only_center_face=False, paste_back=True, weight=WEIGHT)
        faces += len(crops)
        enc.stdin.write((out if out is not None else frame).tobytes())
        n += 1
    enc.stdin.close()
    enc.wait()
    print(name, "frames", n, "faces restored", faces)
    return open("/tmp/out.mp4", "rb").read()


@app.local_entrypoint()
def main(only: str = "", seed: int = 0):
    names = only.split(",") if only else ["hero-wedding", "hero-casual", "hero-party"]
    calls = [(n, restore.spawn(n, open(f"assets/gen/{n}.mp4", "rb").read())) for n in names]
    for n, call in calls:
        with open(f"assets/gen/{n}.mp4", "wb") as f:
            f.write(call.get())
    print(f"restored {len(names)} clips")
