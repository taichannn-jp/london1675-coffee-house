#!/usr/bin/env python3
"""Share + WebP-encode GLB textures.

Blender embeds a full copy of every texture in every GLB that uses it
(18 unique 512x512 PNGs became 60 embedded copies, ~23MB published).
This script, run after blender/build_assets.py:
  1. extracts each unique embedded image once (by image name),
  2. writes assets/textures/<name>.webp (+ .webp.b64 for the text-only
     GitHub Pages push path),
  3. rewrites each GLB in place with external image URIs
     (textures/<name>.webp) and a rebuilt BIN chunk without image data,
  4. regenerates assets/<name>.glb.b64.
Idempotent: GLBs whose images are already external are left alone
(their .b64 is still regenerated).
"""
import base64
import glob
import io
import json
import os
import struct
import sys

from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
ASSETS = os.path.join(ROOT, "assets")
TEXTURES = os.path.join(ASSETS, "textures")

# Quality per map type: normal maps get more bits (lossy artifacts show
# up as shading noise); albedo/roughness tolerate more compression.
QUALITY = {"albedo": 88, "normal": 92, "roughness": 90}


def quality_for(name):
    for kind, q in QUALITY.items():
        if name.endswith(kind):
            return q
    return 88


def parse_glb(data):
    assert data[:4] == b"glTF", "not a GLB"
    json_len = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = struct.unpack("<I", data[off:off + 4])[0]
    bin_chunk = data[off + 8:off + 8 + bin_len]
    return gltf, bin_chunk


def write_glb(gltf, bin_chunk):
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    bin_chunk = bin_chunk + b"\x00" * (-len(bin_chunk) % 4)
    total = 12 + 8 + len(js) + 8 + len(bin_chunk)
    return (
        struct.pack("<4sII", b"glTF", 2, total)
        + struct.pack("<I4s", len(js), b"JSON") + js
        + struct.pack("<I4s", len(bin_chunk), b"BIN\x00") + bin_chunk
    )


def strip_glb(gltf, bin_chunk, extracted):
    """Replace embedded images with external WebP URIs; rebuild BIN."""
    image_views = set()
    for img in gltf.get("images", []):
        if "bufferView" not in img:
            continue
        bv = gltf["bufferViews"][img["bufferView"]]
        start = bv.get("byteOffset", 0)
        data = bin_chunk[start:start + bv["byteLength"]]
        name = img["name"]
        if name in extracted and extracted[name] != data:
            raise SystemExit(f"image {name} differs between GLBs; refusing")
        extracted[name] = data
        image_views.add(img["bufferView"])
        del img["bufferView"]
        img["mimeType"] = "image/webp"
        img["uri"] = f"textures/{name}.webp"
    if not image_views:
        return gltf, bin_chunk, False

    # Rebuild bufferViews/BIN without image data, remapping indices.
    remap = {}
    new_views = []
    new_bin = bytearray()
    for i, bv in enumerate(gltf["bufferViews"]):
        if i in image_views:
            continue
        start = bv.get("byteOffset", 0)
        chunk = bin_chunk[start:start + bv["byteLength"]]
        new_bin += b"\x00" * (-len(new_bin) % 4)
        remap[i] = len(new_views)
        nbv = dict(bv)
        nbv["byteOffset"] = len(new_bin)
        new_views.append(nbv)
        new_bin += chunk
    gltf["bufferViews"] = new_views
    for acc in gltf.get("accessors", []):
        if "bufferView" in acc:
            acc["bufferView"] = remap[acc["bufferView"]]
    gltf["buffers"][0]["byteLength"] = len(new_bin)
    return gltf, bytes(new_bin), True


def main():
    os.makedirs(TEXTURES, exist_ok=True)
    extracted = {}
    glb_paths = sorted(glob.glob(os.path.join(ASSETS, "*.glb")))
    pending = []
    for path in glb_paths:
        gltf, bin_chunk = parse_glb(open(path, "rb").read())
        gltf, bin_chunk, changed = strip_glb(gltf, bin_chunk, extracted)
        pending.append((path, gltf, bin_chunk, changed))

    for name, data in sorted(extracted.items()):
        img = Image.open(io.BytesIO(data)).convert("RGB")
        webp_path = os.path.join(TEXTURES, f"{name}.webp")
        img.save(webp_path, quality=quality_for(name), method=6)
        b64 = base64.b64encode(open(webp_path, "rb").read())
        open(webp_path + ".b64", "wb").write(b64)
        print(f"texture {name}: png {len(data)} -> webp {os.path.getsize(webp_path)}")

    for path, gltf, bin_chunk, changed in pending:
        if changed:
            open(path, "wb").write(write_glb(gltf, bin_chunk))
        b64 = base64.b64encode(open(path, "rb").read())
        open(path + ".b64", "wb").write(b64)
        print(f"glb {os.path.basename(path)}: {os.path.getsize(path)} bytes"
              f"{'' if changed else ' (already external)'}")

    total = sum(os.path.getsize(p + ".b64") for p in glb_paths)
    total += sum(os.path.getsize(p) for p in glob.glob(os.path.join(TEXTURES, "*.webp.b64")))
    print(f"published asset payload (.b64): {total} bytes")


if __name__ == "__main__":
    sys.exit(main())
