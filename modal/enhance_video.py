"""
Sharpens a finished runway video (e.g. one made in Pavo) for the hero banner:
trim -> Real-ESRGAN x2 upscale -> GFPGAN face restore (blended) -> 1920x1080 H.264.
Runs on one Modal L40S with a 15-minute cap (cents, not dollars).

    modal run modal/enhance_video.py --only pavo-party --seed 78     # reads assets/ref/pavo-party.mp4, keeps 0-7.8 s
(--seed carries the trim point in tenths of a second, because the shared workflow only passes --only and --seed; 0 = no trim)
"""
import os

import modal

app = modal.App("aarani-enhance")
image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("ffmpeg", "libgl1", "libglib2.0-0", "wget")
    .pip_install("torch==2.1.2", "torchvision==0.16.2", extra_index_url="https://download.pytorch.org/whl/cu121")
    .pip_install("numpy<2", "opencv-python-headless<4.11", "basicsr==1.4.2", "facexlib==0.3.0", "gfpgan==1.3.8", "realesrgan==0.3.0")
    .run_commands("mkdir -p /w && wget -q -O /w/GFPGANv1.4.pth https://github.com/TencentARC/GFPGAN/releases/download/v1.3.4/GFPGANv1.4.pth"
                  " && wget -q -O /w/RealESRGAN_x2plus.pth https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.1/RealESRGAN_x2plus.pth")
)
FACE_WEIGHT = 0.5


@app.function(gpu="L40S", image=image, timeout=900)
def enhance(data: bytes, trim_end: float) -> bytes:
    import subprocess

    import cv2
    from basicsr.archs.rrdbnet_arch import RRDBNet
    from gfpgan import GFPGANer
    from realesrgan import RealESRGANer

    open("/tmp/in.mp4", "wb").write(data)
    if trim_end > 0:
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/in.mp4", "-t", str(trim_end), "-an", "-c:v", "libx264",
                        "-crf", "12", "/tmp/trim.mp4"], check=True)
        src = "/tmp/trim.mp4"
    else:
        src = "/tmp/in.mp4"
    up = RealESRGANer(scale=2, model_path="/w/RealESRGAN_x2plus.pth", model=RRDBNet(num_in_ch=3, num_out_ch=3, num_feat=64, num_block=23, num_grow_ch=32, scale=2),
                      tile=0, half=True)
    gf = GFPGANer(model_path="/w/GFPGANv1.4.pth", upscale=1, arch="clean", channel_multiplier=2, bg_upsampler=None)
    cap = cv2.VideoCapture(src)
    fps = cap.get(cv2.CAP_PROP_FPS) or 24
    enc = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", "1920x1080", "-r", str(fps),
                            "-i", "-", "-c:v", "libx264", "-preset", "slow", "-tune", "film", "-crf", "20", "-profile:v", "high",
                            "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", "/tmp/out.mp4"], stdin=subprocess.PIPE)
    n = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        big, _ = up.enhance(frame, outscale=2)
        _, _, restored = gf.enhance(big, has_aligned=False, only_center_face=False, paste_back=True, weight=FACE_WEIGHT)
        out = cv2.resize(restored if restored is not None else big, (1920, 1080), interpolation=cv2.INTER_AREA)
        enc.stdin.write(out.tobytes()); n += 1
    enc.stdin.close(); enc.wait()
    print("frames", n)
    return open("/tmp/out.mp4", "rb").read()


@app.local_entrypoint()
def main(only: str = "pavo-party", seed: int = 0):
    trim = seed / 10 if seed > 0 else 0
    data = open(f"assets/ref/{only}.mp4", "rb").read()
    os.makedirs("assets/gen", exist_ok=True)
    with open(f"assets/gen/hero-{only}.mp4", "wb") as f:
        f.write(enhance.remote(data, trim))
    print("saved", only)
