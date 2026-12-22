"""The public gate must refuse strangers and bad pictures before the GPU is ever called. Run: python bench/test_gate.py (needs modal, fastapi, httpx)"""
import base64, io, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "modal"))
os.environ["TRYON_KEY"] = "right-key"
from fastapi.testclient import TestClient
from PIL import Image
import fashn_lab, fashn_tryon

calls = []
class Method:
    def __init__(self, name, answer): self.name, self.answer = name, answer
    def remote(self, *a): calls.append(self.name); return self.answer
class FakeLab: warm, serve = Method("warm", {"ok": True}), Method("serve", {"images": [b"jpg"], "seconds": 7, "checks": []})
class FakeTryOn: warm, make = Method("warm", {"ok": True}), Method("make", (b"png", 3.0))
fashn_lab.Lab, fashn_tryon.TryOn = FakeLab, FakeTryOn
def photo(size=(600, 900), fmt="JPEG"):
    b = io.BytesIO(); Image.new("RGB", size, "red").save(b, fmt); return base64.b64encode(b.getvalue()).decode()

lab = TestClient(fashn_lab.web.local()); l4 = TestClient(fashn_tryon.web.local())
good = {"person_b64": photo(), "garment_b64": photo(), "mode": "edit"}
for c, path in ((lab, "/run"), (l4, "/tryon")):
    assert c.get("/warm").status_code == 401 and c.get("/warm", headers={"X-Tryon-Key": "wrong"}).status_code == 401
    assert c.post(path, json=good).status_code == 401 and c.post(path, json={**good, "key": "wrong"}).status_code == 401
    assert c.get("/docs").status_code == 404 and c.get("/openapi.json").status_code == 404
for bad in ({}, {"person_b64": "???", "garment_b64": photo()}, {"person_b64": photo((100, 100)), "garment_b64": photo()}, {"person_b64": photo(fmt="GIF"), "garment_b64": photo()}, {"person_b64": "A" * 12_000_004, "garment_b64": photo()}):
    assert lab.post("/run", json={"key": "right-key", **bad}).status_code == 400, list(bad)
assert l4.post("/tryon", json={"key": "right-key", "person_b64": photo(), "garment_url": "https://evil.com/x.jpg"}).status_code == 400
assert calls == [], calls
print("ok   strangers and bad pictures never reach the GPU")
r = lab.post("/run", json={"key": "right-key", **good}); assert r.status_code == 200 and base64.b64decode(r.json()["images"][0]) == b"jpg" and calls == ["serve"]
assert lab.get("/warm?accessory=1", headers={"X-Tryon-Key": "right-key"}).status_code == 200 and calls == ["serve", "warm"]
print("ok   the right key gets through")
