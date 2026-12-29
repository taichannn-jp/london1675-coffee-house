"""
1675 London — City Architecture & Streetscape Blender Generator
Builds modular LOD0/LOD1/LOD2 historical London buildings, landmarks,
street arches, market stalls, trees, and embankment walls.

Run with:
  ./tools/blender/blender --background --python blender/build_city_assets.py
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
PREVIEW_DIR = os.path.join(ROOT_DIR, "recordings", "city-assets")
os.makedirs(PREVIEW_DIR, exist_ok=True)


def create_city_materials(tex_paths):
    mats = bda.create_all_materials(tex_paths)
    mats.update({
        "awning_red": bda.make_solid("Mat_AwningRed", (0.48, 0.14, 0.11), 0.88),
        "awning_cream": bda.make_solid("Mat_AwningCream", (0.76, 0.70, 0.56), 0.90),
        "awning_green": bda.make_solid("Mat_AwningGreen", (0.16, 0.27, 0.18), 0.88),
        "bark": bda.make_solid("Mat_Bark", (0.18, 0.13, 0.09), 0.95),
        "winter_leaf": bda.make_solid("Mat_WinterLeaf", (0.30, 0.24, 0.13), 0.92),
        "bread": bda.make_solid("Mat_Bread", (0.58, 0.36, 0.16), 0.85),
        "basket": bda.make_solid("Mat_Basket", (0.54, 0.41, 0.22), 0.92),
    })
    return mats


def add_gable_roof_with_dormer(b, cx, cy, w, d, z0, ridge_h, mat_roof, mat_trim, mat_win, lod_idx, add_dormer=True):
    hw = w * 0.5 + 0.28
    hd = d * 0.5 + 0.24
    z1 = z0 + ridge_h
    t = 0.16
    bm = b.bm
    ri = b.idx[mat_roof]

    v_fl = bm.verts.new((cx - hw, cy - hd, z0))
    v_fr = bm.verts.new((cx + hw, cy - hd, z0))
    v_bl = bm.verts.new((cx - hw, cy + hd, z0))
    v_br = bm.verts.new((cx + hw, cy + hd, z0))
    v_rf = bm.verts.new((cx, cy - hd, z1))
    v_rb = bm.verts.new((cx, cy + hd, z1))

    v_fl2 = bm.verts.new((cx - hw, cy - hd, z0 - t))
    v_fr2 = bm.verts.new((cx + hw, cy - hd, z0 - t))
    v_bl2 = bm.verts.new((cx - hw, cy + hd, z0 - t))
    v_br2 = bm.verts.new((cx + hw, cy + hd, z0 - t))
    v_rf2 = bm.verts.new((cx, cy - hd, z1 - t))
    v_rb2 = bm.verts.new((cx, cy + hd, z1 - t))

    for fv in [
        (v_fl, v_rf, v_rb, v_bl),
        (v_rf, v_fr, v_br, v_rb),
        (v_bl2, v_rb2, v_rf2, v_fl2),
        (v_rb2, v_br2, v_fr2, v_rf2),
        (v_fl2, v_fl, v_bl, v_bl2),
        (v_fr, v_fr2, v_br2, v_br),
        (v_fl2, v_rf2, v_rf, v_fl),
        (v_rf2, v_fr2, v_fr, v_rf),
        (v_bl, v_rb, v_rb2, v_bl2),
        (v_rb, v_br, v_br2, v_rb2),
        (v_fl, v_fr, v_rf),
        (v_bl, v_rb, v_br),
    ]:
        try:
            f = bm.faces.new(fv)
            f.material_index = ri
        except ValueError:
            pass

    if lod_idx == 0:
        # Ridge beam & bargeboards on front gable
        b.box((cx, cy, z1 + 0.04), (0.18, d + 0.52, 0.14), mat_trim)
        if add_dormer:
            # Projecting dormer on the front-left / right slope
            dx = cx - w * 0.20
            dy = cy - hd * 0.35
            dz = z0 + ridge_h * 0.42
            b.box((dx, dy, dz), (1.15, 1.35, 1.05), "plaster")
            b.box((dx, dy - 0.69, dz), (0.82, 0.06, 0.78), mat_win)
            b.box((dx, dy - 0.71, dz), (0.05, 0.07, 0.78), mat_trim)
            b.box((dx, dy - 0.71, dz), (0.82, 0.07, 0.05), mat_trim)
            b.box((dx, dy, dz + 0.58), (1.30, 1.48, 0.14), mat_roof)


def add_casement_window(b, x, y, z, w, h, mat_pane, mat_frame, mat_sill, lod_idx):
    b.box((x, y, z), (w, 0.08, h), mat_pane)
    if lod_idx < 2:
        # Outer frame + sill
        b.box((x - w * 0.5, y - 0.02, z), (0.08, 0.12, h + 0.06), mat_frame)
        b.box((x + w * 0.5, y - 0.02, z), (0.08, 0.12, h + 0.06), mat_frame)
        b.box((x, y - 0.02, z + h * 0.5), (w + 0.10, 0.12, 0.08), mat_frame)
        b.box((x, y - 0.05, z - h * 0.5 - 0.03), (w + 0.20, 0.18, 0.09), mat_sill)
    if lod_idx == 0:
        # Mullion & leaded crossbars
        b.box((x, y - 0.02, z), (0.045, 0.09, h), mat_frame)
        b.box((x, y - 0.02, z + h * 0.14), (w, 0.09, 0.04), mat_frame)
        b.box((x, y - 0.02, z - h * 0.16), (w, 0.09, 0.04), mat_frame)


def build_london_alley_house(mats):
    """3-story jettied Restoration half-timbered shop & tenement (8m x 6m)."""
    keys = ["brick", "plaster", "wood_dark", "wood", "slate", "stone", "glass_warm", "glass_dark", "awning_red"]
    roots = {}
    for d_idx, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        W, D = 8.0, 6.0
        # Ground floor: stone plinth + brick walls
        b.box((0, 0, 0.18), (W + 0.12, D + 0.12, 0.36), "stone")
        b.box((0, 0, 1.85), (W, D, 3.0), "brick")
        # 2nd story: jettied forward (-Y) by 0.32m
        b.box((0, -0.18, 4.95), (W + 0.10, D + 0.36, 3.2), "plaster")
        # 3rd story: jettied further forward (-Y) by 0.25m
        b.box((0, -0.34, 7.95), (W + 0.18, D + 0.62, 2.8), "plaster")

        if d_idx < 2:
            # Horizontal jetty beams & corbels
            b.box((0, -D * 0.5 - 0.36, 3.38), (W + 0.24, 0.20, 0.22), "wood_dark")
            b.box((0, -D * 0.5 - 0.65, 6.55), (W + 0.28, 0.20, 0.22), "wood_dark")
            b.box((0, -D * 0.5 - 0.66, 9.30), (W + 0.28, 0.20, 0.20), "wood_dark")
            for cx in (-3.6, -1.2, 1.2, 3.6):
                b.box((cx, -D * 0.5 - 0.18, 3.16), (0.16, 0.36, 0.28), "wood_dark")
                b.box((cx, -D * 0.5 - 0.48, 6.34), (0.16, 0.34, 0.26), "wood_dark")
            # Vertical timber studs
            for sx in (-3.95, -1.9, 0, 1.9, 3.95):
                b.box((sx, -D * 0.5 - 0.38, 4.95), (0.15, 0.10, 3.1), "wood_dark")
                b.box((sx, -D * 0.5 - 0.66, 7.95), (0.15, 0.10, 2.7), "wood_dark")
            # Doorway & stone steps
            b.box((-2.2, -D * 0.5 - 0.04, 1.18), (1.15, 0.14, 2.25), "wood_dark")
            b.box((-2.2, -D * 0.5 - 0.24, 0.10), (1.45, 0.44, 0.20), "stone")
            # Ground floor shopfront bay window & awning
            add_casement_window(b, 1.4, -D * 0.5 - 0.04, 1.75, 2.6, 1.55, "glass_warm", "wood_dark", "stone", d_idx)
            b.box_rot((1.4, -D * 0.5 - 0.52, 2.75), (3.3, 1.15, 0.08), "awning_red", rot=(0.24, 0, 0))
            # Upper casements
            add_casement_window(b, -2.0, -D * 0.5 - 0.38, 4.95, 1.35, 1.45, "glass_warm", "wood_dark", "wood_dark", d_idx)
            add_casement_window(b, 2.0, -D * 0.5 - 0.38, 4.95, 1.35, 1.45, "glass_dark", "wood_dark", "wood_dark", d_idx)
            add_casement_window(b, -2.0, -D * 0.5 - 0.67, 7.95, 1.20, 1.25, "glass_dark", "wood_dark", "wood_dark", d_idx)
            add_casement_window(b, 2.0, -D * 0.5 - 0.67, 7.95, 1.20, 1.25, "glass_warm", "wood_dark", "wood_dark", d_idx)

        if d_idx == 0:
            # Diagonal Tudor braces
            for bx, ang in ((-2.9, 0.55), (2.9, -0.55)):
                b.box_rot((bx, -D * 0.5 - 0.37, 4.95), (0.11, 0.08, 1.6), "wood_dark", rot=(0, ang, 0))
            # Brick chimney stack on side
            b.box((3.2, 1.4, 10.6), (0.95, 0.95, 2.4), "brick")
            b.box((3.2, 1.4, 11.88), (1.12, 1.12, 0.16), "stone")
            for px in (2.98, 3.42):
                b.cyl((px, 1.4, 12.18), 0.12, 0.10, 0.45, "brick", segs=8)
        else:
            b.box((1.4, -D * 0.5 - 0.04, 1.75), (2.4, 0.06, 1.4), "glass_warm")

        add_gable_roof_with_dormer(b, 0, -0.34, W + 0.18, D + 0.62, 9.35, 2.35, "slate", "wood_dark", "glass_warm", d_idx, True)
        roots[lod] = b.finish(f"london_alley_house_{lod}", uv_scale=0.35)
    return roots


def build_brick_merchant_house(mats):
    """3-story post-1666 Rebuilding Act brick townhouse with stone trim (8m x 6.4m)."""
    keys = ["brick", "stone", "wood_dark", "slate", "glass_warm", "glass_dark", "iron"]
    roots = {}
    for d_idx, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        W, D, H = 8.0, 6.4, 10.4
        b.box((0, 0, 0.22), (W + 0.14, D + 0.14, 0.44), "stone")
        b.box((0, 0, H * 0.5 + 0.2), (W, D, H), "brick")

        if d_idx < 2:
            # Stone stringcourses & parapet cornice
            for sz in (3.65, 7.05, 10.35):
                b.box((0, -D * 0.5 - 0.04, sz), (W + 0.18, 0.18, 0.20), "stone")
            # Corner stone quoins
            if d_idx == 0:
                for qz in range(1, 10):
                    qw = 0.44 if qz % 2 else 0.30
                    b.box((-W * 0.5 + qw * 0.5 - 0.04, -D * 0.5 - 0.03, 0.8 + qz * 0.96), (qw, 0.12, 0.42), "stone")
                    b.box((W * 0.5 - qw * 0.5 + 0.04, -D * 0.5 - 0.03, 0.8 + qz * 0.96), (qw, 0.12, 0.42), "stone")
            # Stone-surround arched door
            b.box((0, -D * 0.5 - 0.04, 1.35), (1.35, 0.14, 2.35), "wood_dark")
            b.box((0, -D * 0.5 - 0.08, 2.65), (1.65, 0.22, 0.28), "stone")
            b.box((0, -D * 0.5 - 0.25, 0.12), (1.85, 0.52, 0.24), "stone")
            # Tall 3x3 window grid
            for wx in (-2.4, 2.4):
                add_casement_window(b, wx, -D * 0.5 - 0.03, 1.95, 1.30, 1.70, "glass_warm", "wood_dark", "stone", d_idx)
            for row_z, lit_set in ((5.35, {-2.4, 2.4}), (8.65, {0.0})):
                for wx in (-2.4, 0.0, 2.4):
                    mat_w = "glass_warm" if wx in lit_set else "glass_dark"
                    add_casement_window(b, wx, -D * 0.5 - 0.03, row_z, 1.18, 1.65, mat_w, "wood_dark", "stone", d_idx)
            # Wrought-iron railings in front
            if d_idx == 0:
                for rx in (-3.6, -2.5, -1.4, 1.4, 2.5, 3.6):
                    b.cyl((rx, -D * 0.5 - 0.55, 0.52), 0.03, 0.03, 1.04, "iron", segs=6)
                b.box((-2.5, -D * 0.5 - 0.55, 1.02), (2.4, 0.05, 0.05), "iron")
                b.box((2.5, -D * 0.5 - 0.55, 1.02), (2.4, 0.05, 0.05), "iron")
                b.box((-2.8, 1.2, 11.9), (1.1, 0.9, 2.2), "brick")
                b.box((2.8, 1.2, 11.9), (1.1, 0.9, 2.2), "brick")
        else:
            for wx in (-2.4, 2.4):
                b.box((wx, -D * 0.5 - 0.03, 1.95), (1.2, 0.06, 1.6), "glass_warm")

        add_gable_roof_with_dormer(b, 0, 0, W, D, 10.6, 2.2, "slate", "stone", "glass_warm", d_idx, False)
        roots[lod] = b.finish(f"brick_merchant_house_{lod}", uv_scale=0.35)
    return roots


def build_palace_facade(mats):
    """Whitehall Banqueting-House-inspired classical stone palace wing (12m x 8m)."""
    keys = ["stone", "stone_dark", "slate", "wood_dark", "glass_warm", "glass_dark", "brass"]
    roots = {}
    for d_idx, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        W, D, H = 12.0, 8.0, 12.2
        # Rusticated podium + main classical body
        b.box((0, 0, 0.45), (W + 0.5, D + 0.5, 0.90), "stone_dark")
        b.box((0, 0, 6.2), (W, D, H - 0.6), "stone")
        b.box((0, 0, 12.2), (W + 0.4, D + 0.4, 0.45), "stone_dark")

        if d_idx < 2:
            # Classical pilasters across front
            for px in (-5.4, -2.7, 0.0, 2.7, 5.4):
                b.cyl((px, -D * 0.5 - 0.25, 6.2), 0.30, 0.26, 10.6, "stone", segs=10 if d_idx == 0 else 6)
                b.box((px, -D * 0.5 - 0.25, 11.45), (0.76, 0.72, 0.36), "stone_dark")
                b.box((px, -D * 0.5 - 0.25, 1.05), (0.78, 0.76, 0.42), "stone_dark")
            # Tall arched & pedimented windows between pilasters
            for bay_idx, bx in enumerate((-4.05, -1.35, 1.35, 4.05)):
                add_casement_window(b, bx, -D * 0.5 - 0.04, 3.6, 1.35, 2.5, "glass_warm" if bay_idx in (1, 2) else "glass_dark", "wood_dark", "stone_dark", d_idx)
                add_casement_window(b, bx, -D * 0.5 - 0.04, 8.2, 1.35, 2.6, "glass_warm", "wood_dark", "stone_dark", d_idx)
                if d_idx == 0:
                    # Triangular / flat stone window hood
                    b.box((bx, -D * 0.5 - 0.14, 9.75), (1.70, 0.24, 0.22), "stone_dark")
            # Balustrade parapet & urn finials
            if d_idx == 0:
                b.box((0, -D * 0.5 - 0.05, 13.05), (W + 0.3, 0.28, 0.20), "stone")
                for bx in range(-5, 6):
                    b.box((bx * 1.05, -D * 0.5 - 0.05, 12.65), (0.24, 0.22, 0.65), "stone_dark")
                for ux in (-5.4, 0.0, 5.4):
                    b.cyl((ux, -D * 0.5 - 0.05, 13.42), 0.18, 0.28, 0.52, "brass", segs=10)
        b.box((0, 0, 12.7), (W - 0.4, D - 0.4, 1.4), "slate")
        roots[lod] = b.finish(f"palace_facade_{lod}", uv_scale=0.30)
    return roots


def build_tavern_building(mats):
    """17th-c. London Alehouse / Tavern with timber porch, hanging bush sign, dormers (10m x 7m)."""
    keys = ["plaster", "brick", "wood_dark", "wood", "slate", "stone", "glass_warm", "glass_dark", "iron", "gold_paint"]
    roots = {}
    for d_idx, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        W, D = 10.0, 7.0
        b.box((0, 0, 0.2), (W + 0.12, D + 0.12, 0.4), "stone")
        b.box((0, 0, 1.9), (W, D, 3.2), "brick")
        b.box((0, -0.22, 5.25), (W + 0.24, D + 0.44, 3.5), "plaster")

        if d_idx < 2:
            # Heavy oak jetty + timber posts + projecting tavern porch
            b.box((0, -D * 0.5 - 0.42, 3.52), (W + 0.32, 0.24, 0.24), "wood_dark")
            for sx in (-4.8, -2.4, 0, 2.4, 4.8):
                b.box((sx, -D * 0.5 - 0.44, 5.25), (0.18, 0.12, 3.4), "wood_dark")
            # Warm arched tavern windows & central oak entrance
            b.box((0, -D * 0.5 - 0.04, 1.3), (1.6, 0.16, 2.4), "wood_dark")
            b.box((0, -D * 0.5 - 0.45, 0.12), (2.2, 0.90, 0.24), "stone")
            # Timber porch canopy over tavern door
            b.box((0, -D * 0.5 - 0.72, 2.82), (2.8, 1.45, 0.16), "wood_dark")
            b.box((-1.25, -D * 0.5 - 1.30, 1.42), (0.16, 0.16, 2.75), "wood_dark")
            b.box((1.25, -D * 0.5 - 1.30, 1.42), (0.16, 0.16, 2.75), "wood_dark")
            for wx in (-3.1, 3.1):
                add_casement_window(b, wx, -D * 0.5 - 0.04, 1.85, 2.1, 1.65, "glass_warm", "wood_dark", "stone", d_idx)
            for wx in (-3.4, 0, 3.4):
                add_casement_window(b, wx, -D * 0.5 - 0.46, 5.25, 1.45, 1.55, "glass_warm" if wx != 0 else "glass_dark", "wood_dark", "wood_dark", d_idx)
            # Hanging tavern tankard sign
            b.box((2.4, -D * 0.5 - 0.85, 3.72), (0.08, 1.15, 0.08), "iron")
            b.box((2.4, -D * 0.5 - 1.05, 3.22), (0.08, 0.85, 0.72), "gold_paint")

        if d_idx == 0:
            b.box((-3.6, 1.5, 8.6), (1.1, 1.0, 2.4), "brick")
            b.box((3.6, 1.5, 8.6), (1.1, 1.0, 2.4), "brick")
        add_gable_roof_with_dormer(b, 0, -0.22, W + 0.24, D + 0.44, 7.0, 2.4, "slate", "wood_dark", "glass_warm", d_idx, True)
        roots[lod] = b.finish(f"tavern_building_{lod}", uv_scale=0.35)
    return roots


def build_printing_shop(mats):
    """Fleet Street printing house with broadsheet shopfront & upper loft hoist (9m x 6.5m)."""
    keys = ["brick", "plaster", "wood_dark", "wood", "slate", "stone", "glass_warm", "paper", "iron"]
    roots = {}
    for d_idx, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        W, D = 9.0, 6.5
        b.box((0, 0, 0.18), (W + 0.12, D + 0.12, 0.36), "stone")
        b.box((0, 0, 2.0), (W, D, 3.4), "brick")
        b.box((0, -0.15, 5.4), (W + 0.16, D + 0.30, 3.4), "plaster")

        if d_idx < 2:
            b.box((0, -D * 0.5 - 0.32, 3.72), (W + 0.24, 0.20, 0.20), "wood_dark")
            for sx in (-4.3, -1.5, 1.5, 4.3):
                b.box((sx, -D * 0.5 - 0.33, 5.4), (0.16, 0.12, 3.3), "wood_dark")
            # Shop doorway + display window showing printed broadsheets
            b.box((-2.4, -D * 0.5 - 0.04, 1.25), (1.35, 0.14, 2.3), "wood_dark")
            add_casement_window(b, 1.4, -D * 0.5 - 0.04, 1.9, 3.1, 1.75, "glass_warm", "wood_dark", "stone", d_idx)
            if d_idx == 0:
                for px in (0.4, 1.4, 2.4):
                    b.box((px, -D * 0.5 - 0.09, 1.85), (0.62, 0.02, 0.88), "paper")
            # Upper windows + loft loading doors + hoist beam
            add_casement_window(b, -2.6, -D * 0.5 - 0.34, 5.4, 1.3, 1.45, "glass_warm", "wood_dark", "wood_dark", d_idx)
            add_casement_window(b, 2.6, -D * 0.5 - 0.34, 5.4, 1.3, 1.45, "glass_warm", "wood_dark", "wood_dark", d_idx)
            b.box((0, -D * 0.5 - 0.35, 5.3), (1.4, 0.12, 2.0), "wood")
            b.box((0, -D * 0.5 - 0.92, 6.85), (0.18, 1.35, 0.18), "wood_dark")
            b.cyl((0, -D * 0.5 - 1.35, 6.55), 0.14, 0.14, 0.08, "iron", segs=8, rot=(0, math.pi / 2, 0))

        add_gable_roof_with_dormer(b, 0, -0.15, W + 0.16, D + 0.30, 7.1, 2.3, "slate", "wood_dark", "glass_warm", d_idx, False)
        roots[lod] = b.finish(f"printing_shop_{lod}", uv_scale=0.35)
    return roots


def build_london_spire_landmark(mats):
    """Wren-inspired 1675 London church tower & Portland-stone spire (27m tall skyline landmark)."""
    keys = ["stone", "stone_dark", "slate", "gold_paint", "glass_warm", "wood_dark"]
    roots = {}
    for d_idx, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        # Main nave / base tower (5m x 5m x 13m)
        b.box((0, 0, 6.5), (5.0, 5.0, 13.0), "stone")
        b.box((0, 0, 13.2), (5.4, 5.4, 0.5), "stone_dark")
        # Belfry stage (3.8m x 3.8m x 4.5m)
        b.box((0, 0, 15.6), (3.8, 3.8, 4.4), "stone")
        b.box((0, 0, 18.0), (4.2, 4.2, 0.4), "stone_dark")
        # Octagonal lantern + slender spire up to 27m
        s = bda.segs_for(d_idx, 8, 8, 6)
        b.cyl((0, 0, 19.8), 1.55, 1.35, 3.2, "stone", segs=s)
        b.cyl((0, 0, 24.4), 1.25, 0.08, 6.2, "slate", segs=s)
        b.cyl((0, 0, 27.9), 0.05, 0.03, 1.1, "gold_paint", segs=6)

        if d_idx < 2:
            # Corner quoins / buttresses & clock dials & belfry arches
            for sx in (-2.4, 2.4):
                for sy in (-2.4, 2.4):
                    b.box((sx, sy, 6.5), (0.55, 0.55, 13.2), "stone_dark")
            for face_y in (-2.55, 2.55):
                b.cyl((0, face_y, 11.2), 0.85, 0.85, 0.14, "stone_dark", segs=12, rot=(math.pi / 2, 0, 0))
                b.cyl((0, face_y - (0.08 if face_y < 0 else -0.08), 11.2), 0.68, 0.68, 0.06, "gold_paint", segs=12, rot=(math.pi / 2, 0, 0))
                b.box((0, face_y * 0.76, 15.6), (1.3, 0.18, 2.4), "wood_dark")
                b.box((0, face_y, 6.5), (1.1, 0.12, 3.4), "glass_warm")
        roots[lod] = b.finish(f"london_spire_landmark_{lod}", uv_scale=0.25)
    return roots


def build_street_arch_gate(mats):
    """Temple-Bar-style Restoration stone street archway (12.4m wide x 9m tall)."""
    keys = ["stone", "stone_dark", "slate", "iron", "glass_warm", "gold_paint"]
    roots = {}
    for d_idx, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        # Left & right piers leaving a 7.2m wide clear roadway in center (X: -3.6..+3.6)
        b.box((-4.8, 0, 3.6), (2.4, 2.6, 7.2), "stone")
        b.box((4.8, 0, 3.6), (2.4, 2.6, 7.2), "stone")
        # Upper entablature spanning across roadway (Z: 5.2..7.8)
        b.box((0, 0, 6.5), (12.2, 2.6, 2.6), "stone")
        b.box((0, 0, 7.95), (12.8, 3.0, 0.36), "stone_dark")
        # Central attic pediment
        b.box((0, 0, 8.75), (5.2, 2.2, 1.3), "stone")
        b.box((0, 0, 9.55), (5.6, 2.5, 0.28), "slate")

        if d_idx < 2:
            # Keystone & arch haunch blocks
            b.box((0, 0, 5.25), (0.65, 2.75, 0.90), "stone_dark")
            for sx in (-3.5, 3.5):
                b.box((sx, 0, 4.9), (0.8, 2.7, 0.8), "stone_dark")
                # Side lamps
                b.box((sx * 0.95, -1.45, 3.9), (0.12, 0.45, 0.12), "iron")
                b.cyl((sx * 0.95, -1.65, 3.65), 0.16, 0.12, 0.36, "glass_warm", segs=6)
            if d_idx == 0:
                b.box((0, -1.36, 6.5), (2.4, 0.12, 1.2), "gold_paint")
                b.box((0, 1.36, 6.5), (2.4, 0.12, 1.2), "gold_paint")
        roots[lod] = b.finish(f"street_arch_gate_{lod}", uv_scale=0.35)
    return roots


def build_market_stall_rich(mats):
    """Detailed 17th-c. Thames market stall with striped awning, baskets, loaves & crates."""
    keys = ["wood", "wood_dark", "awning_red", "awning_cream", "basket", "bread", "tobacco", "burlap", "burlap_dk", "rope", "beans"]
    roots = {}
    for d_idx, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        # Table counter & posts
        b.box((0, 0, 0.92), (3.3, 1.55, 0.12), "wood")
        b.box((0, 0, 0.46), (3.0, 1.30, 0.80), "wood_dark")
        for px in (-1.52, 1.52):
            for py in (-0.68, 0.68):
                b.cyl((px, py, 1.28), 0.055, 0.065, 2.56, "wood_dark", segs=6)
        # Striped sloped awning
        if d_idx < 2:
            for i in range(6):
                sx = -1.375 + i * 0.55
                b.box_rot((sx, 0, 2.58), (0.55, 2.15, 0.07), "awning_red" if i % 2 == 0 else "awning_cream", rot=(0.18, 0, 0))
        else:
            b.box_rot((0, 0, 2.58), (3.4, 2.15, 0.08), "awning_red", rot=(0.18, 0, 0))

        if d_idx == 0:
            # Baskets with loaves, spice sacks, and herbs
            for bx in (-1.05, -0.35, 0.35, 1.05):
                b.cyl((bx, 0.15, 1.12), 0.24, 0.30, 0.24, "basket", segs=10)
            for lx in (-1.12, -0.98, -0.42, -0.28):
                b.ball((lx, 0.15, 1.26), (0.11, 0.08, 0.07), "bread", subdiv=1)
            for lx in (0.28, 0.42, 1.02):
                b.ball((lx, 0.15, 1.26), (0.12, 0.10, 0.08), "tobacco", subdiv=1)
            bda.add_sack(b, -1.0, -0.35, 0.98, 0, r=0.20, h=0.40, open_top=True)
            bda.add_sack(b, 0.9, -0.35, 0.98, 0, r=0.20, h=0.40, open_top=False)
        elif d_idx == 1:
            for bx in (-0.9, 0.0, 0.9):
                b.cyl((bx, 0, 1.12), 0.25, 0.28, 0.24, "basket", segs=6)
        roots[lod] = b.finish(f"market_stall_rich_{lod}", uv_scale=0.8)
    return roots


def build_london_tree(mats):
    """Late-autumn December London plane tree (trunk + branches + muted russet crown)."""
    keys = ["bark", "winter_leaf"]
    roots = {}
    for d_idx, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        s = bda.segs_for(d_idx, 10, 7, 5)
        b.cyl((0, 0, 1.6), 0.30, 0.20, 3.2, "bark", segs=s)
        if d_idx < 2:
            b.rod((0, 0, 2.8), (-1.2, 0.7, 4.7), 0.12, "bark", segs=6)
            b.rod((0, 0, 2.9), (1.3, -0.6, 4.8), 0.11, "bark", segs=6)
            b.rod((0, 0, 3.0), (0.2, 1.1, 5.1), 0.10, "bark", segs=6)
        # Sparse December foliage clusters
        clusters = [
            (0.0, 0.0, 5.4, 1.7, 1.6, 1.3),
            (-1.3, 0.6, 4.8, 1.3, 1.2, 1.0),
            (1.3, -0.5, 4.9, 1.25, 1.2, 1.0),
            (0.2, 1.1, 5.1, 1.15, 1.1, 0.95),
        ] if d_idx < 2 else [(0.0, 0.0, 5.0, 2.2, 2.2, 1.8)]
        subdiv = 1 if d_idx < 2 else 0
        for x, y, z, sx, sy, sz in clusters:
            b.ball((x, y, z), (sx, sy, sz), "winter_leaf", subdiv=subdiv)
        roots[lod] = b.finish(f"london_tree_{lod}", uv_scale=None)
    return roots


def build_stone_curb_wall(mats):
    """Dressed stone Thames parapet / street bollard section (6m wide)."""
    keys = ["stone", "stone_dark", "iron", "wood_dark"]
    roots = {}
    for d_idx, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        b.box((0, 0, 0.45), (6.0, 0.55, 0.90), "stone")
        b.box((0, 0, 0.96), (6.1, 0.68, 0.14), "stone_dark")
        if d_idx < 2:
            for px in (-2.9, 0.0, 2.9):
                b.box((px, 0, 0.58), (0.72, 0.72, 1.16), "stone_dark")
                b.cyl((px, 0, 1.26), 0.20, 0.10, 0.22, "stone", segs=8)
            if d_idx == 0:
                for mx in (-1.45, 1.45):
                    b.cyl((mx, -0.32, 0.55), 0.11, 0.11, 0.06, "iron", segs=10, rot=(math.pi / 2, 0, 0))
        roots[lod] = b.finish(f"stone_curb_wall_{lod}", uv_scale=0.45)
    return roots


BUILDERS = [
    ("london_alley_house", build_london_alley_house),
    ("brick_merchant_house", build_brick_merchant_house),
    ("palace_facade", build_palace_facade),
    ("tavern_building", build_tavern_building),
    ("printing_shop", build_printing_shop),
    ("london_spire_landmark", build_london_spire_landmark),
    ("street_arch_gate", build_street_arch_gate),
    ("market_stall_rich", build_market_stall_rich),
    ("london_tree", build_london_tree),
    ("stone_curb_wall", build_stone_curb_wall),
]


def main():
    tex_paths = bda.existing_tex_paths()
    results = {}
    for name, builder in BUILDERS:
        ba.clear_scene()
        mats = create_city_materials(tex_paths)
        lods = builder(mats)
        tri_counts = {lod: ba.count_tris(obj) for lod, obj in lods.items()}
        mn, mx = bda.bbox_of(lods["LOD0"])
        dims = mx - mn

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
            export_texcoords=True,
            export_normals=True,
        )
        glb_bytes = bda.strip_solid_uvs(glb_path)
        results[name] = {
            "dims_m": [round(dims.x, 2), round(dims.y, 2), round(dims.z, 2)],
            "tris": tri_counts,
            "glb_bytes": glb_bytes,
        }
        print(f"[city_assets] {name:22s} dims={dims.x:.2f}x{dims.y:.2f}x{dims.z:.2f}m "
              f"LOD0={tri_counts['LOD0']} LOD1={tri_counts['LOD1']} "
              f"LOD2={tri_counts['LOD2']} GLB={glb_bytes/1024:.1f}KB")

    print("[city_assets] SUMMARY " + json.dumps(results))


if __name__ == "__main__":
    main()
