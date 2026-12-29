"""
1675 London — Sculpted Character & Crowd Archetype Generator (v3)
High-craft 17th-century protagonist, hero NPCs, and distinct London citizen
archetypes with proper tricorne hats, sculpted faces, catchlight eyes,
non-clipping gorgets/aprons/lapels, distinct silhouettes, and varied palettes.

Preserves exact LOD0/LOD1/LOD2 + _Torso/_Head/_ArmL/_ArmR/_LegL/_LegR contract.

Run with:
  /home/hatch/workspace/tools/blender-4.2.9-linux-x64/blender --background --python blender/build_characters.py
  (or ./tools/blender/blender --background --python blender/build_characters.py)
Then:
  python3 tools/optimize_assets.py
"""

import os
import sys
import math
import json
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_assets as ba
import build_detail_assets as bda
B = bda.B

ROOT_DIR = ba.ROOT_DIR
BLENDER_DIR = ba.BLENDER_DIR
ASSETS_DIR = ba.ASSETS_DIR


def create_char_materials(coat_col, accent_col, skin_col, hair_col, hat_col, iris_col,
                          coat_rough=0.78, accent_rough=0.80, lip_col=(0.56, 0.30, 0.27)):
    return {
        "coat": bda.make_solid("Mat_Coat", coat_col, coat_rough),
        "accent": bda.make_solid("Mat_Accent", accent_col, accent_rough),
        "skin": bda.make_solid("Mat_Skin", skin_col, 0.56),
        "hair": bda.make_solid("Mat_Hair", hair_col, 0.72),
        "hat": bda.make_solid("Mat_Hat", hat_col, 0.74),
        "linen": bda.make_solid("Mat_Linen", (0.90, 0.87, 0.80), 0.82),
        "leather": bda.make_solid("Mat_Leather", (0.13, 0.085, 0.055), 0.52),
        "brass": bda.make_solid("Mat_Brass", (0.82, 0.63, 0.24), 0.28, metallic=0.86),
        "steel": bda.make_solid("Mat_Steel", (0.58, 0.61, 0.65), 0.30, metallic=0.85),
        "eye_white": bda.make_solid("Mat_EyeWhite", (0.95, 0.93, 0.90), 0.16),
        "eye_iris": bda.make_solid("Mat_EyeIris", iris_col, 0.14),
        "eye_dark": bda.make_solid("Mat_EyeDark", (0.03, 0.03, 0.04), 0.18),
        "eye_glint": bda.make_solid("Mat_EyeGlint", (0.99, 0.98, 0.96), 0.08),
        "lip": bda.make_solid("Mat_Lip", lip_col, 0.48),
        "cheek": bda.make_solid("Mat_Cheek", (
            min(1.0, skin_col[0] * 1.03),
            max(0.0, skin_col[1] * 0.84),
            max(0.0, skin_col[2] * 0.80),
        ), 0.62),
        "plume": bda.make_solid("Mat_Plume", (0.93, 0.89, 0.80), 0.86),
        "fur": bda.make_solid("Mat_Fur", (0.17, 0.11, 0.07), 0.92),
        "lens": bda.make_solid("Mat_Lens", (0.76, 0.82, 0.86), 0.12),
    }


def add_tricorne_brim(b, cx, cy, cz, r_inner, r_outer, mat_hat, mat_trim, segs=18, cock=0.095, tilt=(0.02, 0, 0)):
    """Build a realistic 17th-c. cocked tricorne brim with 3 upturned flaps."""
    bm = b.bm
    mi = b.idx[mat_hat]
    ti = b.idx[mat_trim]
    rot_m = Euler(tilt, 'XYZ').to_matrix()
    center = Vector((cx, cy, cz))

    def ring_pts(r, z_base, flap_amp):
        pts = []
        for i in range(segs):
            a = (i / segs) * math.pi * 2.0
            # Front peak points toward -Y (angle = -pi/2)
            tri = math.cos(3.0 * (a + math.pi / 2.0))
            # Flatten between peaks and curl outer rim upward
            r_mod = r * (1.0 + 0.07 * tri)
            flap = max(0.0, -tri)  # three raised sides between peaks
            z = z_base + flap_amp * (flap ** 1.15)
            # Slight downward droop on the very tip for natural silhouette
            if flap < 0.05:
                z -= 0.012
            v = Vector((math.cos(a) * r_mod, math.sin(a) * r_mod, z))
            v = rot_m @ v + center
            pts.append(bm.verts.new(v))
        return pts

    inner_top = ring_pts(r_inner, 0.008, 0.0)
    inner_bot = ring_pts(r_inner, -0.010, 0.0)
    outer_top = ring_pts(r_outer, 0.004, cock)
    outer_bot = ring_pts(r_outer, -0.012, cock)

    for i in range(segs):
        j = (i + 1) % segs
        for fv, mat_i in [
            ((inner_top[i], inner_top[j], outer_top[j], outer_top[i]), mi),
            ((outer_bot[i], outer_bot[j], inner_bot[j], inner_bot[i]), mi),
            ((outer_top[i], outer_top[j], outer_bot[j], outer_bot[i]), ti),
            ((inner_bot[i], inner_bot[j], inner_top[j], inner_top[i]), mi),
        ]:
            try:
                f = bm.faces.new(fv)
                f.material_index = mat_i
            except ValueError:
                pass


def add_sculpted_head(b, d_idx, cfg):
    """
    Origin at neck base (0,0,0), front faces -Y (becomes +Z in Three.js).
    Distinct face architecture per character: head aspect, jaw taper, nose shape,
    brow angle/height, cheek width, age lines/stubble, hair volume, catchlights.
    """
    jaw_w = cfg.get("jaw_w", 0.082)
    cheek_w = cfg.get("cheek_w", 0.104)
    head_h = cfg.get("head_h", 0.124)
    head_d = cfg.get("head_d", 0.114)
    jaw_z = cfg.get("jaw_z", 0.096)
    nose_len = cfg.get("nose_len", 0.032)
    nose_w = cfg.get("nose_w", 0.019)
    nose_droop = cfg.get("nose_droop", 0.0)
    brow_z = cfg.get("brow_z", 0.178)
    brow_th = cfg.get("brow_th", 0.008)
    brow_tilt = cfg.get("brow_tilt", 0.06)
    eye_dx = cfg.get("eye_dx", 0.035)
    eye_s = cfg.get("eye_s", 1.0)
    eye_z = cfg.get("eye_z", 0.152)
    mouth_w = cfg.get("mouth_w", 0.038)
    mouth_z = cfg.get("mouth_z", 0.089)
    smile = cfg.get("smile", 0.0)
    subdiv = 2 if d_idx == 0 else (1 if d_idx == 1 else 0)

    # Neck (tapered, seated slightly deeper into torso collar to avoid gaps)
    b.cyl((0, 0.008, 0.008), 0.066, 0.056, 0.16, "skin", segs=12 if d_idx == 0 else 6)
    # Cranium (upper head)
    b.ball((0, 0.010, 0.156), (cheek_w, head_d, head_h), "skin", subdiv=subdiv)
    # Jaw / cheeks sculpted smoothly
    b.ball((0, -0.020, jaw_z), (jaw_w, 0.090, 0.068), "skin", subdiv=max(1, subdiv))

    if d_idx == 0:
        # Chin tip (distinct rounded / squared / pointed feel via chin_w)
        chin_w = cfg.get("chin_w", 0.56)
        b.ball((0, -0.080, 0.068), (jaw_w * chin_w, 0.044, 0.030), "skin", subdiv=1)

        # Subtle rosy tint flush (no bulging cheekbone spheres)
        for sx in (-1, 1):
            if cfg.get("rosy"):
                b.ball((sx * (cheek_w * 0.48), -0.084, 0.120), (0.017, 0.006, 0.011), "cheek", subdiv=1)

            # Ears (tucked cleanly against skull)
            b.ball((sx * (cheek_w + 0.004), 0.010, 0.144), (0.014, 0.024, 0.035), "skin", subdiv=1)

            # Eyebrows (distinct expression per character: negative brow_tilt = stern/determined, positive = worried/gentle)
            b.box_rot((sx * (eye_dx - 0.005), -0.106, brow_z), (0.028, 0.010, brow_th), "hair",
                      rot=(0, -sx * brow_tilt, 0))
            b.box_rot((sx * (eye_dx + 0.014), -0.101, brow_z - 0.002), (0.017, 0.009, brow_th * 0.85), "hair",
                      rot=(0, sx * 0.12, 0))

            # Eyes (sclera + iris + pupil + bright catchlight so faces look alive)
            ex = sx * eye_dx
            b.ball((ex, -0.102, eye_z), (0.0175 * eye_s, 0.013, 0.0125 * eye_s), "eye_white", subdiv=1)
            b.ball((ex, -0.112, eye_z), (0.0105 * eye_s, 0.006, 0.0105 * eye_s), "eye_iris", subdiv=1)
            b.ball((ex, -0.116, eye_z), (0.0055 * eye_s, 0.004, 0.0055 * eye_s), "eye_dark", subdiv=1)
            b.ball((ex - 0.004 * sx, -0.118, eye_z + 0.004), (0.0028, 0.002, 0.0028), "eye_glint", subdiv=0)
            # Eyelid fold / upper lash line
            b.box_rot((ex, -0.109, eye_z + 0.0115 * eye_s), (0.032 * eye_s, 0.012, 0.0048), "hair",
                      rot=(0, sx * 0.05, 0))
            # Subtle under-eye age crease for older characters
            if cfg.get("age_lines"):
                b.box((ex, -0.105, eye_z - 0.014 * eye_s), (0.025 * eye_s, 0.006, 0.003), "cheek")

        # Nose bridge + sculpted tip (varied length/width/angle)
        b.box_rot((0, -0.108, 0.140), (nose_w * 0.68, 0.028, 0.044), "skin", rot=(-0.26, 0, 0))
        b.ball((0, -0.111 - nose_len * 0.36, 0.120 - nose_droop), (nose_w * 0.68, nose_len * 0.56, 0.016), "skin", subdiv=1)
        for sx in (-1, 1):
            b.ball((sx * nose_w * 0.42, -0.111 - nose_len * 0.14, 0.116 - nose_droop), (0.0085, 0.010, 0.008), "skin", subdiv=0)

        # Mouth / lips (upper & lower + subtle corners)
        b.box((0, -0.106, mouth_z + 0.003), (mouth_w, 0.012, 0.007), "lip")
        b.box((0, -0.103, mouth_z - 0.005), (mouth_w * 0.74, 0.012, 0.008), "lip")
        if abs(smile) > 0.001:
            for sx in (-1, 1):
                b.box_rot((sx * mouth_w * 0.56, -0.101, mouth_z + smile), (0.011, 0.010, 0.006), "lip",
                          rot=(0, -sx * smile * 55, 0))

        # Spectacles (hollow brass wire rims so the eyes behind them shine through!)
        if cfg.get("spectacles"):
            for sx in (-1, 1):
                ex = sx * eye_dx
                r_spec = 0.021
                segs_s = 12
                for si in range(segs_s):
                    a1 = (si / segs_s) * math.pi * 2.0
                    a2 = ((si + 1) / segs_s) * math.pi * 2.0
                    p1 = (ex + math.cos(a1) * r_spec, -0.123, eye_z + math.sin(a1) * r_spec)
                    p2 = (ex + math.cos(a2) * r_spec, -0.123, eye_z + math.sin(a2) * r_spec)
                    b.rod(p1, p2, 0.0028, "brass", segs=5)
                # Side temple bar to ear
                b.box((sx * (cheek_w - 0.002), -0.056, eye_z + 0.004), (0.004, 0.128, 0.004), "brass")
            b.box((0, -0.123, eye_z + 0.004), (0.026, 0.005, 0.005), "brass")

        # Facial hair styles
        fh = cfg.get("facial_hair", "none")
        if fh == "cavalier":
            # Charles II style curved thin mustache + neat imperial soul patch
            for sx in (-1, 1):
                b.box_rot((sx * 0.021, -0.106, mouth_z + 0.014), (0.032, 0.010, 0.0075), "hair", rot=(0, sx * -0.22, 0))
                b.box_rot((sx * 0.039, -0.102, mouth_z + 0.012), (0.014, 0.009, 0.006), "hair", rot=(0, sx * 0.25, 0))
            b.ball((0, -0.098, mouth_z - 0.022), (0.013, 0.012, 0.018), "hair", subdiv=1)
        elif fh == "merchant":
            # Full rounded beard hugging jawline (never protruding awkwardly)
            b.ball((0, -0.054, 0.072), (jaw_w * 0.96, 0.068, 0.058), "hair", subdiv=1)
            b.ball((0, -0.072, 0.046), (jaw_w * 0.72, 0.050, 0.040), "hair", subdiv=1)
            for sx in (-1, 1):
                b.box_rot((sx * 0.024, -0.107, mouth_z + 0.013), (0.036, 0.011, 0.009), "hair", rot=(0, sx * -0.14, 0))
        elif fh == "goatee":
            b.ball((0, -0.088, 0.064), (0.026, 0.028, 0.034), "hair", subdiv=1)
            for sx in (-1, 1):
                b.box_rot((sx * 0.022, -0.106, mouth_z + 0.014), (0.030, 0.010, 0.008), "hair", rot=(0, sx * -0.18, 0))
        elif fh == "mustache":
            for sx in (-1, 1):
                b.box_rot((sx * 0.022, -0.106, mouth_z + 0.014), (0.030, 0.010, 0.007), "hair", rot=(0, sx * -0.16, 0))
        elif fh == "stubble":
            b.ball((0, -0.052, 0.076), (jaw_w * 0.92, 0.062, 0.046), "hair", subdiv=1)

    elif d_idx == 1:
        b.box((0, -0.106, 0.132), (0.024, 0.028, 0.044), "skin")
        for sx in (-1, 1):
            b.box((sx * eye_dx, -0.102, eye_z), (0.026, 0.012, 0.013), "eye_dark")

    # Hair / Wig styles (richer 17th-c. silhouettes)
    hs = cfg.get("hair_style", "short")
    if hs == "periwig":
        # Lush Restoration cascading curls framing the face and shoulders
        b.ball((0, 0.030, 0.172), (cheek_w + 0.030, 0.120, 0.118), "hair", subdiv=max(1, subdiv))
        if d_idx < 2:
            for sx in (-1, 1):
                b.ball((sx * (cheek_w + 0.014), -0.016, 0.185), (0.036, 0.048, 0.050), "hair", subdiv=1)
                for cz, rx in ((0.145, 0.044), (0.075, 0.048), (0.005, 0.046), (-0.055, 0.040)):
                    b.ball((sx * (cheek_w + 0.018), 0.008, cz), (rx, 0.056, 0.056), "hair", subdiv=1)
                b.ball((sx * 0.060, 0.074, 0.035), (0.054, 0.052, 0.095), "hair", subdiv=1)
            b.ball((0, 0.088, 0.040), (0.088, 0.048, 0.092), "hair", subdiv=1)
    elif hs == "wavy":
        b.ball((0, 0.028, 0.174), (cheek_w + 0.020, 0.112, 0.110), "hair", subdiv=max(1, subdiv))
        if d_idx < 2:
            for sx in (-1, 1):
                b.ball((sx * (cheek_w + 0.009), 0.020, 0.110), (0.032, 0.056, 0.076), "hair", subdiv=1)
                b.ball((sx * (cheek_w + 0.002), 0.036, 0.042), (0.028, 0.042, 0.048), "hair", subdiv=1)
            b.ball((0, 0.082, 0.078), (0.082, 0.048, 0.076), "hair", subdiv=1)
    elif hs == "messy":
        b.ball((0, 0.022, 0.178), (cheek_w + 0.018, 0.110, 0.106), "hair", subdiv=max(1, subdiv))
        if d_idx == 0:
            b.box_rot((-0.036, -0.068, 0.214), (0.068, 0.054, 0.024), "hair", rot=(0.28, 0.18, 0))
            b.box_rot((0.034, -0.060, 0.218), (0.052, 0.046, 0.020), "hair", rot=(0.22, -0.20, 0))
            for sx in (-1, 1):
                b.ball((sx * (cheek_w + 0.004), 0.018, 0.125), (0.024, 0.042, 0.054), "hair", subdiv=1)
    elif hs == "coif":
        b.ball((0, 0.026, 0.172), (cheek_w + 0.016, 0.108, 0.104), "hair", subdiv=1)
        if d_idx == 0:
            for sx in (-1, 1):
                b.ball((sx * 0.056, -0.060, 0.188), (0.044, 0.038, 0.030), "hair", subdiv=1)
    elif hs == "bun":
        b.ball((0, 0.022, 0.174), (cheek_w + 0.014, 0.108, 0.102), "hair", subdiv=1)
        if d_idx < 2:
            b.ball((0, 0.116, 0.142), (0.052, 0.048, 0.050), "hair", subdiv=1)
            for sx in (-1, 1):
                b.ball((sx * 0.052, -0.052, 0.186), (0.038, 0.036, 0.026), "hair", subdiv=1)
    else:
        b.ball((0, 0.024, 0.176), (cheek_w + 0.014, 0.108, 0.100), "hair", subdiv=1)
        if d_idx == 0:
            for sx in (-1, 1):
                b.ball((sx * (cheek_w - 0.002), 0.010, 0.126), (0.020, 0.036, 0.044), "hair", subdiv=0)

    # Hat / Bonnet styles (proper sculpted 17th-c. brims!)
    hat = cfg.get("hat_style", "tricorne")
    if hat == "tricorne" and d_idx < 2:
        if d_idx == 0:
            add_tricorne_brim(b, 0, 0.006, 0.244, 0.108, 0.225, "hat", "brass", segs=18, cock=0.095)
        else:
            b.cyl((0, 0.006, 0.244), 0.21, 0.20, 0.028, "hat", segs=9)
        b.cyl((0, 0.006, 0.292), 0.118, 0.096, 0.110, "hat", segs=14 if d_idx == 0 else 7)
        if d_idx == 0:
            b.cyl((0, 0.006, 0.256), 0.122, 0.120, 0.022, "accent", segs=14)
    elif hat == "cavalier" and d_idx < 2:
        b.cyl((0, 0.005, 0.248), 0.275, 0.255, 0.026, "hat", segs=18 if d_idx == 0 else 9, rot=(0.06, -0.09, 0))
        b.cyl((0, 0.005, 0.308), 0.122, 0.100, 0.128, "hat", segs=14 if d_idx == 0 else 7, rot=(0.03, -0.05, 0))
        if d_idx == 0:
            b.ball((0.135, 0.055, 0.320), (0.095, 0.155, 0.042), "plume", subdiv=1)
            b.ball((0.175, 0.085, 0.300), (0.062, 0.095, 0.030), "plume", subdiv=1)
            b.cyl((0, 0.005, 0.264), 0.128, 0.124, 0.026, "brass", segs=14, rot=(0.03, -0.05, 0))
    elif hat == "broad" and d_idx < 2:
        b.cyl((0, 0.005, 0.242), 0.245, 0.240, 0.024, "hat", segs=16 if d_idx == 0 else 8)
        b.cyl((0, 0.005, 0.308), 0.120, 0.102, 0.132, "hat", segs=14 if d_idx == 0 else 7)
        if d_idx == 0:
            b.cyl((0, 0.005, 0.258), 0.123, 0.120, 0.022, "leather", segs=14)
    elif hat == "officer" and d_idx < 2:
        add_tricorne_brim(b, 0, 0.005, 0.248, 0.110, 0.240, "hat", "brass", segs=18, cock=0.105)
        b.cyl((0, 0.005, 0.320), 0.118, 0.106, 0.148, "hat", segs=14 if d_idx == 0 else 7)
        b.cyl((0, 0.005, 0.264), 0.122, 0.120, 0.026, "brass", segs=14)
        if d_idx == 0:
            b.ball((-0.095, -0.020, 0.312), (0.030, 0.022, 0.044), "brass", subdiv=1)
    elif hat == "cap" and d_idx < 2:
        b.ball((0, 0.014, 0.228), (0.126, 0.130, 0.072), "hat", subdiv=1)
        b.box_rot((0, -0.098, 0.205), (0.142, 0.075, 0.018), "hat", rot=(0.14, 0, 0))
    elif hat == "coif":
        b.ball((0, 0.032, 0.186), (cheek_w + 0.028, 0.128, 0.122), "linen", subdiv=1)
        if d_idx == 0:
            b.box_rot((0, -0.056, 0.244), (0.215, 0.072, 0.030), "linen", rot=(0.12, 0, 0))
            for sx in (-1, 1):
                b.box_rot((sx * (cheek_w + 0.018), -0.024, 0.125), (0.018, 0.048, 0.128), "linen", rot=(0.08, sx * -0.10, 0))
    elif hat == "bonnet":
        b.cyl((0, 0.012, 0.252), 0.225, 0.185, 0.038, "linen", segs=14 if d_idx == 0 else 7, rot=(0.14, 0, 0))
        b.ball((0, 0.022, 0.258), (0.122, 0.122, 0.082), "hat", subdiv=1)


def build_character_archetype(name, cfg):
    mats = create_char_materials(
        cfg["coat_col"], cfg["accent_col"], cfg["skin_col"],
        cfg["hair_col"], cfg["hat_col"], cfg["iris_col"],
        coat_rough=cfg.get("coat_rough", 0.78),
        accent_rough=cfg.get("accent_rough", 0.80),
        lip_col=cfg.get("lip_col", (0.56, 0.30, 0.27)),
    )
    keys = list(mats.keys())
    roots = {}
    is_woman = cfg.get("gender") == "woman"
    torso_w = cfg.get("torso_w", 0.195 if not is_woman else 0.162)
    segs = (16, 8, 5)

    for d_idx, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        lod_root = bpy.data.objects.new(f"{name}_{lod}", None)
        ba.link_obj(lod_root)
        s = segs[d_idx]

        # ---- TORSO (pivot at hip 0,0,0.80) ----
        bt = B(mats, keys)
        if d_idx < 2:
            tw = torso_w
            # Rounded shoulders and upper chest closing the neck seam smoothly
            bt.cyl((0, 0.006, 0.625), tw * (0.94 if not is_woman else 0.80), 0.072, 0.095, "coat", segs=s)
            if is_woman:
                bt.cyl((0, 0, 0.36), tw * 0.70, tw * 0.96, 0.46, "coat", segs=s)
                bt.cyl((0, 0, -0.27), tw * 1.82, tw * 0.72, 0.82, "coat", segs=s)
                if d_idx == 0:
                    if cfg.get("apron"):
                        bt.box_rot((0, -tw * 1.32, -0.25), (0.215, 0.020, 0.60), "linen", rot=(-0.18, 0, 0))
                        bt.box((0, -tw * 0.80, 0.14), (0.22, 0.024, 0.040), "linen")
                    else:
                        bt.box_rot((0, -tw * 1.31, -0.27), (0.16, 0.022, 0.64), "accent", rot=(-0.19, 0, 0))
                    # Fitted laced stomacher
                    bt.box((0, -tw * 0.88, 0.31), (0.082, 0.028, 0.27), "accent")
                    for bz in (0.22, 0.28, 0.34, 0.40):
                        for r in (0.55, -0.55):
                            bt.box_rot((0, -tw * 0.99, bz), (0.088, 0.008, 0.008), "leather", rot=(0, r, 0))
                    # Falling linen kerchief collar
                    bt.cyl((0, 0.006, 0.580), tw * 1.04, tw * 0.60, 0.10, "linen", segs=s)
            else:
                long_coat = cfg.get("long_coat", True)
                hem = -0.28 if long_coat else -0.14
                # Smooth justaucorps silhouette
                bt.cyl((0, 0, 0.36), tw * 0.90, tw * 1.04, 0.46, "coat", segs=s)
                bt.cyl((0, 0, (0.13 + hem) / 2), tw * (1.36 if long_coat else 1.22), tw * 0.90, 0.13 - hem, "coat", segs=s)
                if d_idx == 0:
                    front = -tw * 1.04
                    # Waistcoat panel cleanly outside torso front (zero clipping)
                    bt.box((0, front, 0.36), (0.090, 0.028, 0.38), "accent")
                    bt.box_rot((0, -tw * 1.14, (0.17 + hem) / 2), (0.074, 0.022, 0.17 - hem), "accent",
                               rot=(-0.10 if long_coat else -0.07, 0, 0))
                    for sx in (-1, 1):
                        # Coat lapel trim framing the waistcoat
                        bt.box((sx * 0.062, front - 0.008, 0.36), (0.026, 0.024, 0.41), "coat")
                        # Pocket flaps angled gently outward
                        bt.box((sx * tw * 0.65, -tw * 1.06, -0.05), (0.088, 0.030, 0.036), "accent")
                        bt.ball((sx * tw * 0.65, -tw * 1.15, -0.062), (0.010, 0.008, 0.010), "brass", subdiv=0)
                    # Brass button row down center of waistcoat
                    for bz in (0.20, 0.27, 0.34, 0.41, 0.48):
                        bt.ball((0.034, front - 0.020, bz), (0.010, 0.008, 0.010), "brass", subdiv=0)
                        bt.ball((-0.034, front - 0.020, bz), (0.010, 0.008, 0.010), "brass", subdiv=0)

                    # Cravat / neckcloth placed safely ahead of gorget/collar
                    if cfg.get("cravat", "lace") == "lace":
                        bt.box((0, -tw * 1.10, 0.580), (0.088, 0.044, 0.044), "linen")
                        for sx in (-1, 1):
                            bt.box_rot((sx * 0.022, -tw * 1.16, 0.495), (0.038, 0.018, 0.14), "linen",
                                       rot=(0, -sx * 0.14, 0))
                    else:
                        bt.ball((0, -tw * 1.04, 0.578), (0.042, 0.030, 0.032), "linen", subdiv=1)

                    if cfg.get("belt"):
                        bt.cyl((0, 0, 0.125), tw * 1.00, tw * 0.99, 0.052, "leather", segs=s)
                        bt.box((0, -tw * 1.15, 0.125), (0.064, 0.022, 0.058), "brass")
                    if cfg.get("fur_collar"):
                        bt.cyl((0, 0.01, 0.592), tw * 1.06, tw * 0.68, 0.092, "fur", segs=s)
                    if cfg.get("satchel"):
                        bt.box_rot((0, -tw * 1.17, 0.34), (0.44, 0.020, 0.044), "leather", rot=(0, 0.85, 0))
                        bt.box((tw * 1.16, 0.02, 0.05), (0.09, 0.21, 0.21), "leather")
                        bt.box((tw * 1.21, 0.02, 0.09), (0.02, 0.04, 0.04), "brass")
                    if cfg.get("apron"):
                        # Placed cleanly outside the coat front so waist/chest never clip
                        bt.box_rot((0, -tw * 1.32, -0.07), (0.24, 0.020, 0.42), "leather", rot=(-0.09, 0, 0))
                        bt.box((0, -tw * 1.19, 0.22), (0.16, 0.022, 0.23), "leather")
                        for sx in (-1, 1):
                            bt.box_rot((sx * 0.072, -tw * 1.14, 0.445), (0.020, 0.018, 0.25), "leather",
                                       rot=(0, sx * 0.10, 0))
                    if cfg.get("gorget"):
                        # Officer crescent gorget positioned cleanly around collar (no chest penetration!)
                        bt.cyl((0, 0.0, 0.578), tw * 0.90, tw * 0.58, 0.058, "brass", segs=s)
                        bt.cyl((0, 0.0, 0.556), tw * 0.94, tw * 0.89, 0.018, "steel", segs=s)
                    if cfg.get("royal_sash"):
                        bt.box_rot((0, -tw * 1.20, 0.34), (0.46, 0.022, 0.078), "accent", rot=(0, -0.84, 0))
                        bt.ball((-0.09, -tw * 1.24, 0.21), (0.032, 0.016, 0.032), "brass", subdiv=1)
        else:
            bt.box((0, 0, 0.28), (torso_w * 1.9, 0.24, 0.66), "coat")

        torso_obj = bt.finish(f"{name}_{lod}_Torso", uv_scale=None)
        torso_obj.parent = lod_root
        torso_obj.location = (0, 0, 0.80)

        # ---- HEAD (pivot at neck 0,0,1.44) ----
        bh = B(mats, keys)
        add_sculpted_head(bh, d_idx, cfg)
        head_obj = bh.finish(f"{name}_{lod}_Head", uv_scale=None)
        head_obj.parent = lod_root
        head_obj.location = (0, 0, 1.44)
        h_scale = cfg.get("head_scale", 1.13)
        head_obj.scale = (h_scale, h_scale, h_scale)

        # ---- ARMS ----
        arm_x = torso_w + (0.030 if not is_woman else 0.022)
        sleeve_mat = "linen" if cfg.get("rolled_sleeves") else "coat"
        for side, sx in (("ArmL", -arm_x), ("ArmR", arm_x)):
            ba_arm = B(mats, keys)
            if d_idx < 2:
                out = 1 if sx > 0 else -1
                ba_arm.ball((-out * 0.014, 0, -0.005), (0.070, 0.072, 0.074), "coat", subdiv=1)
                if is_woman:
                    ba_arm.cyl((0, 0, -0.13), 0.064, 0.060, 0.26, "coat", segs=s)
                    ba_arm.cyl((0, 0, -0.28), 0.068, 0.052, 0.06, "linen", segs=s)
                    ba_arm.cyl((0, 0, -0.39), 0.031, 0.040, 0.18, "skin", segs=s)
                else:
                    ba_arm.cyl((0, 0, -0.22), 0.054, 0.064, 0.44, sleeve_mat, segs=s)
                    if d_idx == 0 and not cfg.get("rolled_sleeves"):
                        ba_arm.cyl((0, 0, -0.39), 0.078, 0.064, 0.115, "accent", segs=s)
                        ba_arm.cyl((0, 0, -0.456), 0.052, 0.046, 0.038, "linen", segs=s)
                    elif cfg.get("rolled_sleeves"):
                        ba_arm.cyl((0, 0, -0.24), 0.072, 0.068, 0.06, "linen", segs=s)
                        ba_arm.cyl((0, 0, -0.37), 0.039, 0.047, 0.22, "skin", segs=s)
                ba_arm.ball((0, 0, -0.505), (0.040, 0.036, 0.052), "skin", subdiv=1)
                if d_idx == 0:
                    ba_arm.ball((-out * 0.030, -0.022, -0.490), (0.016, 0.018, 0.030), "skin", subdiv=1)
            else:
                ba_arm.box((0, 0, -0.26), (0.10, 0.10, 0.52), sleeve_mat)
            arm_obj = ba_arm.finish(f"{name}_{lod}_{side}", uv_scale=None)
            arm_obj.parent = lod_root
            arm_obj.location = (sx, 0, 1.32)

        # ---- LEGS ----
        for side, lx in (("LegL", -0.10), ("LegR", 0.10)):
            bl = B(mats, keys)
            if d_idx < 2:
                if is_woman:
                    bl.cyl((0, 0, -0.46), 0.050, 0.058, 0.52, "linen", segs=s)
                    bl.box((0, -0.04, -0.75), (0.095, 0.19, 0.08), "leather")
                else:
                    boots = cfg.get("boots", False)
                    stock = "leather" if boots else cfg.get("stocking", "linen")
                    bl.cyl((0, 0, -0.20), 0.074, 0.088, 0.40, "accent", segs=s)
                    bl.cyl((0, 0, -0.415), 0.072, 0.072, 0.048, "leather" if boots else "coat", segs=s)
                    bl.cyl((0, 0, -0.58), 0.046 if not boots else 0.064, 0.062 if not boots else 0.076, 0.32, stock, segs=s)
                    bl.box((0, -0.048, -0.762), (0.102, 0.215, 0.075), "leather")
                    if d_idx == 0 and not boots:
                        bl.box((0, -0.108, -0.718), (0.070, 0.050, 0.022), "brass")
                        bl.box((0, -0.075, -0.708), (0.055, 0.022, 0.060), "leather")
            else:
                bl.box((0, 0, -0.40), (0.13, 0.14, 0.80), "coat" if is_woman else "leather")
            leg_obj = bl.finish(f"{name}_{lod}_{side}", uv_scale=None)
            leg_obj.parent = lod_root
            leg_obj.location = (lx, 0, 0.80)

        roots[lod] = lod_root
    return roots


ARCHETYPES = {
    "character_protagonist": {
        "eye_s": 1.12, "mouth_w": 0.036, "smile": 0.004, "stocking": "accent", "boots": True,
        "long_coat": False, "belt": True, "cravat": "plain", "chin_w": 0.50,
        "coat_col": (0.12, 0.20, 0.33), "accent_col": (0.30, 0.21, 0.13),
        "skin_col": (0.77, 0.60, 0.47), "hair_col": (0.16, 0.11, 0.07),
        "hat_col": (0.07, 0.07, 0.09), "iris_col": (0.19, 0.15, 0.10),
        "hair_style": "wavy", "hat_style": "tricorne", "facial_hair": "none",
        "satchel": True, "jaw_w": 0.078, "cheek_w": 0.101, "brow_tilt": -0.05,
    },
    "character_king": {
        "eye_dx": 0.034, "eye_s": 0.96, "mouth_w": 0.044, "brow_th": 0.011, "head_h": 0.130,
        "jaw_z": 0.092, "nose_len": 0.042, "nose_droop": 0.005, "chin_w": 0.48, "age_lines": True,
        "coat_col": (0.28, 0.11, 0.33), "coat_rough": 0.66, "accent_col": (0.14, 0.26, 0.56),
        "skin_col": (0.72, 0.56, 0.45), "hair_col": (0.05, 0.04, 0.04),
        "hat_col": (0.07, 0.06, 0.08), "iris_col": (0.18, 0.11, 0.07),
        "hair_style": "periwig", "hat_style": "cavalier", "facial_hair": "cavalier",
        "royal_sash": True, "jaw_w": 0.080, "cheek_w": 0.104, "brow_tilt": -0.09,
    },
    "character_merchant": {
        "eye_dx": 0.039, "eye_s": 0.84, "mouth_w": 0.046, "smile": 0.006, "rosy": True, "belt": True,
        "head_d": 0.120, "jaw_z": 0.098, "chin_w": 0.68, "nose_w": 0.024, "age_lines": True,
        "coat_col": (0.46, 0.11, 0.10), "accent_col": (0.62, 0.46, 0.18),
        "skin_col": (0.78, 0.53, 0.41), "hair_col": (0.24, 0.14, 0.08),
        "hat_col": (0.09, 0.07, 0.07), "iris_col": (0.20, 0.27, 0.16),
        "hair_style": "wavy", "hat_style": "tricorne", "facial_hair": "merchant",
        "fur_collar": True, "torso_w": 0.215, "jaw_w": 0.096, "cheek_w": 0.114,
    },
    "character_publisher": {
        "eye_s": 0.96, "mouth_w": 0.034, "cravat": "plain", "stocking": "coat", "head_h": 0.128,
        "chin_w": 0.45, "nose_len": 0.038, "brow_z": 0.181, "brow_tilt": 0.06,
        "coat_col": (0.19, 0.26, 0.16), "accent_col": (0.31, 0.21, 0.13),
        "skin_col": (0.80, 0.63, 0.51), "hair_col": (0.38, 0.25, 0.13),
        "hat_col": (0.15, 0.12, 0.09), "iris_col": (0.20, 0.31, 0.38),
        "hair_style": "messy", "hat_style": "broad", "facial_hair": "none",
        "apron": True, "spectacles": True, "jaw_w": 0.073, "cheek_w": 0.098,
    },
    "character_security": {
        "eye_dx": 0.033, "eye_s": 0.84, "smile": -0.007, "brow_th": 0.012, "boots": True, "belt": True,
        "chin_w": 0.64, "age_lines": True, "brow_z": 0.172, "brow_tilt": -0.22,
        "coat_col": (0.50, 0.10, 0.09), "accent_col": (0.16, 0.15, 0.16),
        "skin_col": (0.69, 0.51, 0.39), "hair_col": (0.34, 0.32, 0.30),
        "hat_col": (0.06, 0.06, 0.07), "iris_col": (0.16, 0.20, 0.25),
        "hair_style": "short", "hat_style": "officer", "facial_hair": "goatee",
        "gorget": True, "torso_w": 0.208, "jaw_w": 0.094, "cheek_w": 0.108,
    },
    "character_wife": {
        "eye_s": 1.16, "mouth_w": 0.032, "rosy": True, "apron": True, "chin_w": 0.44,
        "gender": "woman", "brow_tilt": 0.14, "smile": -0.004,
        "coat_col": (0.38, 0.21, 0.29), "accent_col": (0.50, 0.40, 0.31),
        "skin_col": (0.81, 0.64, 0.53), "hair_col": (0.24, 0.14, 0.09),
        "hat_col": (0.86, 0.82, 0.74), "iris_col": (0.24, 0.18, 0.12),
        "hair_style": "coif", "hat_style": "coif", "facial_hair": "none",
        "jaw_w": 0.072, "cheek_w": 0.097, "nose_w": 0.016, "lip_col": (0.62, 0.34, 0.32),
    },
    "character_citizen": {
        "eye_dx": 0.037, "smile": -0.002, "cravat": "plain", "long_coat": False, "belt": True, "stocking": "coat",
        "coat_col": (0.33, 0.24, 0.17), "accent_col": (0.22, 0.27, 0.20),
        "skin_col": (0.64, 0.46, 0.34), "hair_col": (0.20, 0.13, 0.08),
        "hat_col": (0.16, 0.13, 0.11), "iris_col": (0.22, 0.18, 0.12),
        "hair_style": "short", "hat_style": "cap", "facial_hair": "mustache",
        "jaw_w": 0.086, "cheek_w": 0.106, "nose_w": 0.022,
    },
    "character_citizen_dock": {
        "eye_s": 0.88, "mouth_w": 0.044, "brow_th": 0.011, "cravat": "plain", "long_coat": False,
        "belt": True, "stocking": "coat", "age_lines": True, "chin_w": 0.66,
        "coat_col": (0.25, 0.19, 0.13), "accent_col": (0.38, 0.32, 0.22),
        "skin_col": (0.65, 0.46, 0.34), "hair_col": (0.11, 0.08, 0.06),
        "hat_col": (0.22, 0.17, 0.11), "iris_col": (0.18, 0.14, 0.10),
        "hair_style": "short", "hat_style": "cap", "facial_hair": "merchant",
        "rolled_sleeves": True, "apron": True, "torso_w": 0.210, "jaw_w": 0.095, "cheek_w": 0.110,
    },
    "character_citizen_gent": {
        "eye_dx": 0.034, "eye_s": 0.98, "mouth_w": 0.036, "smile": 0.005, "head_h": 0.128,
        "chin_w": 0.46, "nose_len": 0.038, "age_lines": True,
        "coat_col": (0.18, 0.23, 0.30), "accent_col": (0.38, 0.30, 0.19),
        "skin_col": (0.83, 0.67, 0.57), "hair_col": (0.62, 0.59, 0.55),
        "hat_col": (0.07, 0.07, 0.08), "iris_col": (0.20, 0.28, 0.35),
        "hair_style": "periwig", "hat_style": "tricorne", "facial_hair": "cavalier",
        "jaw_w": 0.077, "cheek_w": 0.100,
    },
    "character_citizen_woman": {
        "eye_dx": 0.038, "mouth_w": 0.037, "smile": 0.007, "rosy": True, "chin_w": 0.48,
        "gender": "woman", "eye_s": 1.12,
        "coat_col": (0.44, 0.25, 0.17), "accent_col": (0.22, 0.32, 0.25),
        "skin_col": (0.78, 0.60, 0.49), "hair_col": (0.34, 0.21, 0.10),
        "hat_col": (0.74, 0.66, 0.50), "iris_col": (0.23, 0.20, 0.12),
        "hair_style": "bun", "hat_style": "bonnet", "facial_hair": "none",
        "jaw_w": 0.074, "cheek_w": 0.102, "nose_w": 0.017, "lip_col": (0.64, 0.33, 0.29),
    },
}


def main():
    results = {}
    for name, cfg in ARCHETYPES.items():
        ba.clear_scene()
        lods = build_character_archetype(name, cfg)
        tri_counts = {lod: ba.count_tris(obj) for lod, obj in lods.items()}

        blend_path = os.path.join(BLENDER_DIR, f"{name}.blend")
        bpy.ops.wm.save_as_mainfile(filepath=blend_path)

        bpy.ops.object.select_all(action='DESELECT')
        for obj in lods.values():
            ba.select_hierarchy(obj)
        glb_path = os.path.join(ASSETS_DIR, f"{name}.glb")
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            use_selection=True,
            export_format='GLB',
            export_yup=True,
            export_apply=True,
            export_materials='EXPORT',
            export_texcoords=False,
            export_normals=True,
        )
        glb_bytes = os.path.getsize(glb_path)
        results[name] = {"tris": tri_counts, "glb_bytes": glb_bytes}
        print(f"[characters] {name:24s} LOD0={tri_counts['LOD0']:4d} "
              f"LOD1={tri_counts['LOD1']:4d} LOD2={tri_counts['LOD2']:3d} "
              f"GLB={glb_bytes/1024:5.1f}KB")
    print("[characters] SUMMARY " + json.dumps(results))


if __name__ == "__main__":
    main()
