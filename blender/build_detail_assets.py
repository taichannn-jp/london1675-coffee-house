"""
1675 London — Detail asset generator (coffee-house interior / Thames wharf props).

Run with:
  ./tools/blender/blender --background --python blender/build_detail_assets.py
Then:
  python3 tools/optimize_assets.py   # externalise shared WebP textures + .glb.b64

Outputs (new assets only; existing assets are never rebuilt):
  - assets/<name>.glb                 (LOD0/LOD1/LOD2, same convention as build_assets.py)
  - blender/<name>.blend
  - recordings/detail-assets/<name>.png  (Cycles preview of LOD0)

Conventions (placement contract):
  - Origin at floor centre, units are metres, Blender Z-up.
  - Front faces -Y in Blender, which becomes +Z after glTF Y-up export.
  - Helpers / PBR materials are imported from build_assets.py; textures are the
    already-baked assets/textures/*.png (no rebake).
"""

import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler, Quaternion

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_assets as ba  # noqa: E402

ROOT_DIR = ba.ROOT_DIR
BLENDER_DIR = ba.BLENDER_DIR
ASSETS_DIR = ba.ASSETS_DIR
TEX_DIR = ba.TEX_DIR
PREVIEW_DIR = os.path.join(ROOT_DIR, "recordings", "detail-assets")
os.makedirs(PREVIEW_DIR, exist_ok=True)


def existing_tex_paths():
    paths = {}
    for kind in ("brick", "wood", "cobble_wet", "plaster", "slate", "stone"):
        paths[kind] = {}
        for mtype in ("albedo", "normal", "roughness"):
            p = os.path.join(TEX_DIR, f"{kind}_{mtype}.png")
            assert os.path.exists(p), f"missing baked texture {p}"
            paths[kind][mtype] = p
    return paths


# ---------------------------------------------------------------------------
# Extra solid materials on top of the shared PBR library
# ---------------------------------------------------------------------------

def make_solid(name, color, roughness=0.6, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def create_all_materials(tex_paths):
    mats = ba.create_pbr_materials(tex_paths)
    mats.update({
        "paper":      make_solid("Mat_Paper", (0.88, 0.83, 0.70), 0.9),
        "paper_old":  make_solid("Mat_PaperOld", (0.78, 0.70, 0.54), 0.92),
        "ink_dark":   make_solid("Mat_InkDark", (0.10, 0.09, 0.08), 0.8),
        "wax":        make_solid("Mat_Wax", (0.92, 0.86, 0.72), 0.45),
        "flame":      make_solid("Mat_Flame", (1.0, 0.62, 0.16), 0.4,
                                 emission=(1.0, 0.55, 0.12), emission_strength=4.0),
        "sugar":      make_solid("Mat_Sugar", (0.94, 0.92, 0.86), 0.55),
        "coffee":     make_solid("Mat_Coffee", (0.08, 0.045, 0.025), 0.25),
        "beans":      make_solid("Mat_CoffeeBeans", (0.16, 0.09, 0.05), 0.5),
        "burlap":     make_solid("Mat_Burlap", (0.52, 0.42, 0.28), 0.95),
        "burlap_dk":  make_solid("Mat_BurlapDark", (0.40, 0.31, 0.20), 0.95),
        "rope":       make_solid("Mat_Rope", (0.58, 0.48, 0.32), 0.95),
        "tobacco":    make_solid("Mat_TobaccoLeaf", (0.30, 0.26, 0.12), 0.85),
        "seal_red":   make_solid("Mat_WaxSeal", (0.55, 0.10, 0.08), 0.4),
        "leather":    make_solid("Mat_Leather", (0.30, 0.16, 0.09), 0.65),
        "sail":       make_solid("Mat_SailCloth", (0.82, 0.78, 0.68), 0.9),
        "hull":       make_solid("Mat_HullPaint", (0.16, 0.11, 0.07), 0.7),
        "hull_band":  make_solid("Mat_HullBand", (0.62, 0.52, 0.34), 0.65),
        "sign_green": make_solid("Mat_SignGreen", (0.07, 0.16, 0.11), 0.55),
        "gold_paint": make_solid("Mat_GoldPaint", (0.80, 0.60, 0.22), 0.35, metallic=0.55),
        "mud":        make_solid("Mat_Mud", (0.085, 0.065, 0.045), 0.35),
        "puddle":     make_solid("Mat_PuddleWater", (0.05, 0.06, 0.07), 0.05, metallic=0.1),
        "wet_rim":    make_solid("Mat_WetRim", (0.055, 0.05, 0.042), 0.16),
        "stone_dark": make_solid("Mat_StoneDark", (0.15, 0.145, 0.135), 0.32),
    })
    return mats


# ---------------------------------------------------------------------------
# Small builder wrapper: material keys instead of raw indices
# ---------------------------------------------------------------------------

class B:
    def __init__(self, mats, keys):
        self.bm = bmesh.new()
        self.mat_list = [mats[k] for k in keys]
        self.idx = {k: i for i, k in enumerate(keys)}

    def box(self, center, size, mat, bevel=0.0):
        return ba.add_box(self.bm, center, size, mat_idx=self.idx[mat], bevel=bevel)

    def box_rot(self, center, size, mat, rot=(0, 0, 0)):
        m = (Matrix.Translation(center)
             @ Euler(rot, 'XYZ').to_matrix().to_4x4()
             @ Matrix.Diagonal((*size, 1.0)))
        ret = bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        for f in {f for v in ret["verts"] for f in v.link_faces}:
            f.material_index = self.idx[mat]
        return ret["verts"]

    def cyl(self, center, r1, r2, depth, mat, segs=12, rot=(0, 0, 0)):
        return ba.add_cyl(self.bm, center, r1, r2, depth, segs=segs,
                          mat_idx=self.idx[mat], rot=rot)

    def ball(self, center, scale, mat, subdiv=1):
        m = Matrix.Translation(center) @ Matrix.Diagonal((*scale, 1.0))
        ret = bmesh.ops.create_icosphere(self.bm, subdivisions=subdiv, radius=1.0, matrix=m)
        for f in {f for v in ret["verts"] for f in v.link_faces}:
            f.material_index = self.idx[mat]
            f.smooth = True
        return ret["verts"]

    def rod(self, p1, p2, r, mat, segs=5):
        """Cylinder between two points (ropes, handles, rigging)."""
        a, bvec = Vector(p1), Vector(p2)
        d = bvec - a
        length = d.length
        if length < 1e-6:
            return
        quat = Vector((0, 0, 1)).rotation_difference(d.normalized())
        m = Matrix.Translation((a + bvec) * 0.5) @ quat.to_matrix().to_4x4()
        ret = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False,
                                    segments=segs, radius1=r, radius2=r,
                                    depth=length, matrix=m)
        for f in {f for v in ret["verts"] for f in v.link_faces}:
            f.material_index = self.idx[mat]

    def finish(self, name, uv_scale=0.8):
        if uv_scale is not None:
            ba.set_box_uv(self.bm, scale=uv_scale)
        return ba.make_mesh_obj(name, self.bm, self.mat_list)


def segs_for(d, hi=12, mid=8, low=6):
    return (hi, mid, low)[d]


def jitter_disc(verts, cx, cy, amp, seed):
    """Deterministic radial jitter so flat discs read as irregular puddles."""
    for v in verts:
        dx, dy = v.co.x - cx, v.co.y - cy
        r = math.hypot(dx, dy)
        if r > 1e-4:
            ang = math.atan2(dy, dx)
            f = 1.0 + amp * (0.6 * math.sin(ang * 3 + seed) + 0.4 * math.sin(ang * 5 + seed * 2.7))
            v.co.x = cx + dx * f
            v.co.y = cy + dy * f


# ---------------------------------------------------------------------------
# Shared prop fragments
# ---------------------------------------------------------------------------

def add_cup(b, x, y, z, d, mat="ceramic"):
    """Coffee cup/bowl sitting on surface z."""
    s = segs_for(d, 10, 8, 6)
    b.cyl((x, y, z + 0.006), 0.052, 0.058, 0.012, mat, segs=s)          # saucer
    b.cyl((x, y, z + 0.045), 0.034, 0.048, 0.07, mat, segs=s)           # cup
    if d == 0:
        b.cyl((x, y, z + 0.078), 0.043, 0.043, 0.006, "coffee", segs=s)  # coffee surface
        b.rod((x + 0.048, y, z + 0.055), (x + 0.075, y, z + 0.04), 0.006, mat, segs=5)
        b.rod((x + 0.075, y, z + 0.04), (x + 0.045, y, z + 0.028), 0.006, mat, segs=5)


def add_candle(b, x, y, z, d, height=0.16, r=0.02, holder=True):
    s = segs_for(d, 10, 8, 6)
    if holder:
        b.cyl((x, y, z + 0.012), 0.055, 0.035, 0.024, "brass", segs=s)
        b.cyl((x, y, z + 0.045), 0.016, 0.02, 0.05, "brass", segs=s)
        z += 0.07
    b.cyl((x, y, z + height / 2), r, r * 0.92, height, "wax", segs=s)
    if d < 2:
        b.ball((x, y, z + height + 0.028), (0.011, 0.011, 0.03), "flame", subdiv=1)
    return z + height


def add_paper_stack(b, x, y, z, d, w=0.34, dep=0.46, sheets=3, yaw=0.0):
    for i in range(sheets if d == 0 else 1):
        b.box_rot((x + 0.008 * i, y - 0.006 * i, z + 0.004 + i * 0.007),
                  (w, dep, 0.006), "paper" if i % 2 == 0 else "paper_old",
                  rot=(0, 0, yaw + 0.05 * i))
    if d == 0:  # printed columns: headline bar + thin text lines
        top = z + 0.004 + (sheets - 1) * 0.007 + 0.004
        b.box_rot((x, y + dep * 0.36, top), (w * 0.8, dep * 0.09, 0.002),
                  "ink_dark", rot=(0, 0, yaw))
        for cx in (-w * 0.24, w * 0.24):
            for i in range(3):
                b.box_rot((x + cx, y + dep * 0.18 - i * dep * 0.20, top),
                          (w * 0.36, dep * 0.035, 0.002), "ink_dark", rot=(0, 0, yaw))


def add_pipe(b, x, y, z, yaw=0.0):
    """Clay tobacco pipe lying on a surface."""
    dx, dy = math.cos(yaw), math.sin(yaw)
    bowl = (x, y, z + 0.028)
    b.cyl(bowl, 0.016, 0.024, 0.055, "ceramic", segs=8)
    b.cyl((x, y, z + 0.056), 0.019, 0.019, 0.004, "tobacco", segs=8)
    b.rod((x + dx * 0.02, y + dy * 0.02, z + 0.02),
          (x + dx * 0.30, y + dy * 0.30, z + 0.012), 0.007, "ceramic", segs=5)


def add_sugar_loaf(b, x, y, z, d, h=0.34, r=0.11):
    s = segs_for(d, 12, 9, 7)
    b.cyl((x, y, z + 0.008), r * 1.35, r * 1.45, 0.016, "ceramic", segs=s)
    b.cyl((x, y, z + 0.016 + h * 0.32), r, r * 0.62, h * 0.64, "sugar", segs=s)
    b.cyl((x, y, z + 0.016 + h * 0.82), r * 0.62, 0.012, h * 0.36, "sugar", segs=s)


def add_sack(b, x, y, z, d, r=0.30, h=0.62, open_top=False):
    s = segs_for(d, 12, 9, 7)
    b.ball((x, y, z + h * 0.42), (r, r * 0.92, h * 0.46), "burlap", subdiv=1)
    if open_top:
        b.cyl((x, y, z + h * 0.88), r * 0.62, r * 0.72, h * 0.18, "burlap_dk", segs=s)
        b.cyl((x, y, z + h * 0.94), r * 0.60, r * 0.60, 0.03, "beans", segs=s)
        if d == 0:
            for i in range(9):
                a = i * 2.4
                b.ball((x + 0.13 * math.cos(a), y + 0.12 * math.sin(a), z + h * 0.97),
                       (0.022, 0.016, 0.013), "beans", subdiv=1)
    else:
        b.cyl((x, y, z + h * 0.92), r * 0.34, r * 0.20, h * 0.22, "burlap_dk", segs=s)
        b.cyl((x, y, z + h * 0.86), r * 0.38, r * 0.38, 0.035, "rope", segs=s)


def add_barrel_mini(b, x, y, z, d, r=0.31, h=0.88):
    s = segs_for(d, 14, 10, 7)
    b.cyl((x, y, z + h * 0.17), r * 0.90, r * 1.06, h * 0.34, "wood", segs=s)
    b.cyl((x, y, z + h * 0.50), r * 1.06, r * 1.06, h * 0.32, "wood", segs=s)
    b.cyl((x, y, z + h * 0.83), r * 1.06, r * 0.90, h * 0.34, "wood", segs=s)
    if d < 2:
        for fz, fr in ((0.10, 0.97), (0.50, 1.09), (0.90, 0.97)):
            b.cyl((x, y, z + h * fz), r * fr, r * fr, 0.04, "iron", segs=s)


def add_crate_mini(b, x, y, z, d, size=0.72, yaw=0.0):
    b.box_rot((x, y, z + size / 2), (size, size, size), "wood", rot=(0, 0, yaw))
    if d == 0:
        c, sn = math.cos(yaw), math.sin(yaw)
        for sx in (-1, 1):
            for sy in (-1, 1):
                px = x + (sx * size * 0.47) * c - (sy * size * 0.47) * sn
                py = y + (sx * size * 0.47) * sn + (sy * size * 0.47) * c
                b.box_rot((px, py, z + size / 2), (0.08, 0.08, size * 1.02),
                          "wood_dark", rot=(0, 0, yaw))
        b.box_rot((x, y, z + size * 0.97), (size * 1.02, size * 0.16, 0.07),
                  "wood_dark", rot=(0, 0, yaw))


# ---------------------------------------------------------------------------
# 1. long_table_set — shared long table, benches, newspapers, cups
#    Table 4.2 x 1.1 m, top at 0.78 m. Footprint with benches ~4.2 x 2.1 m.
# ---------------------------------------------------------------------------

def build_long_table_set(mats):
    keys = ["wood", "wood_dark", "ceramic", "brass", "paper", "paper_old",
            "ink_dark", "coffee", "wax", "flame", "sugar", "tobacco"]
    roots = {}
    for d, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        bev = 0.0
        # Tabletop planks + apron + trestle legs
        if d == 0:
            for i, py in enumerate((-0.41, -0.14, 0.14, 0.41)):
                b.box((0, py, 0.745), (4.2, 0.26, 0.07), "wood", bevel=bev)
        else:
            b.box((0, 0, 0.745), (4.2, 1.1, 0.07), "wood")
        b.box((0, 0.44, 0.65), (3.9, 0.06, 0.12), "wood_dark")
        b.box((0, -0.44, 0.65), (3.9, 0.06, 0.12), "wood_dark")
        for lx in (-1.85, 0.0, 1.85):
            for ly in (-0.42, 0.42):
                b.box((lx, ly, 0.355), (0.11, 0.11, 0.71), "wood_dark", bevel=bev)
            b.box((lx, 0, 0.16), (0.08, 0.84, 0.08), "wood_dark")
        b.box((0, 0, 0.16), (3.7, 0.07, 0.07), "wood_dark")
        # Benches both sides
        for sy in (-0.88, 0.88):
            b.box((0, sy, 0.45), (3.9, 0.30, 0.06), "wood", bevel=bev)
            for lx in (-1.7, 0.0, 1.7):
                b.box((lx, sy, 0.21), (0.09, 0.24, 0.42), "wood_dark")
            if d == 0:
                b.box((0, sy, 0.12), (3.4, 0.05, 0.05), "wood_dark")
        top = 0.78
        if d < 2:
            # Newspapers / pamphlets passed around the table
            add_paper_stack(b, -1.55, 0.10, top, d, yaw=0.18)
            add_paper_stack(b, 0.55, -0.22, top, d, yaw=-0.32)
            if d == 0:
                add_paper_stack(b, 1.70, 0.24, top, d, w=0.26, dep=0.36, sheets=4, yaw=0.55)
                add_paper_stack(b, -0.45, 0.30, top, d, w=0.24, dep=0.34, sheets=2, yaw=-0.12)
            # Coffee cups along both edges
            cups = [(-1.95, -0.36), (-0.95, 0.38), (-0.15, -0.38),
                    (0.95, 0.36), (1.45, -0.34), (2.0, 0.30)] if d == 0 else \
                   [(-1.2, -0.36), (0.2, 0.38), (1.5, -0.34)]
            for cx, cy in cups:
                add_cup(b, cx, cy, top, d)
            # Sugar bowl with lumps, centre
            s = segs_for(d, 12, 9, 7)
            b.cyl((0.05, 0.02, top + 0.05), 0.075, 0.10, 0.10, "ceramic", segs=s)
            b.ball((0.05, 0.02, top + 0.105), (0.085, 0.085, 0.035), "sugar", subdiv=1)
            if d == 0:
                for i, (ox, oy) in enumerate(((-0.04, 0.03), (0.05, -0.02), (0.0, 0.06))):
                    b.ball((0.05 + ox, 0.02 + oy, top + 0.125), (0.028, 0.026, 0.022),
                           "sugar", subdiv=1)
                add_pipe(b, -1.05, -0.18, top, yaw=0.5)
                add_pipe(b, 1.15, 0.05, top, yaw=2.6)
            add_candle(b, -0.75, 0.05, top, d, height=0.15)
            add_candle(b, 1.05, -0.08, top, d, height=0.11)
        roots[lod] = b.finish(f"long_table_set_{lod}", uv_scale=0.3)
    return roots


# ---------------------------------------------------------------------------
# 2. candle_auction — Garraway's candle auction desk
#    Desk 1.7 x 0.95 m, top 1.02 m; fat candle with pin, ledger, coins, sugar.
# ---------------------------------------------------------------------------

def build_candle_auction(mats):
    keys = ["wood", "wood_dark", "brass", "wax", "flame", "paper", "paper_old",
            "ink_dark", "leather", "sugar", "ceramic"]
    roots = {}
    for d, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        bev = 0.0
        # Auction desk: panelled body + top slab + raised back ledge
        b.box((0, 0, 0.48), (1.6, 0.85, 0.96), "wood_dark", bevel=bev)
        b.box((0, 0, 1.0), (1.72, 0.97, 0.08), "wood", bevel=bev)
        b.box((0, 0.40, 1.10), (1.72, 0.07, 0.14), "wood_dark")
        if d == 0:
            for px in (-0.52, 0.0, 0.52):
                b.box((px, -0.44, 0.48), (0.42, 0.03, 0.66), "wood")
            b.box((0, -0.44, 0.90), (1.56, 0.03, 0.10), "wood")
        top = 1.04
        if d < 2:
            # The fat auction candle on a brass stand, pin stuck through it
            cx, cy = -0.42, 0.05
            s = segs_for(d, 14, 10, 7)
            b.cyl((cx, cy, top + 0.02), 0.13, 0.09, 0.04, "brass", segs=s)
            b.cyl((cx, cy, top + 0.09), 0.03, 0.045, 0.10, "brass", segs=s)
            candle_base = top + 0.14
            b.cyl((cx, cy, candle_base + 0.17), 0.055, 0.05, 0.34, "wax", segs=s)
            b.ball((cx, cy, candle_base + 0.345), (0.05, 0.05, 0.018), "wax", subdiv=1)
            if d == 0:  # wax drips
                for ang in (0.6, 2.4, 4.2):
                    b.ball((cx + 0.052 * math.cos(ang), cy + 0.052 * math.sin(ang),
                            candle_base + 0.28), (0.012, 0.012, 0.05), "wax", subdiv=1)
            # Pin through the candle, head out front (-Y)
            pin_z = candle_base + 0.22
            b.rod((cx, cy + 0.075, pin_z), (cx, cy - 0.10, pin_z), 0.0035, "brass", segs=5)
            b.ball((cx, cy - 0.115, pin_z), (0.016, 0.016, 0.016), "brass", subdiv=1)
            b.ball((cx, cy, candle_base + 0.40), (0.016, 0.016, 0.045), "flame", subdiv=1)
            # Open ledger (two page slabs on a leather cover) + quill
            lx, ly = 0.38, -0.05
            b.box_rot((lx, ly, top + 0.012), (0.62, 0.44, 0.024), "leather", rot=(0, 0, -0.14))
            b.box_rot((lx - 0.145, ly + 0.02, top + 0.032), (0.28, 0.40, 0.018),
                      "paper", rot=(0, 0.05, -0.14))
            b.box_rot((lx + 0.145, ly - 0.02, top + 0.032), (0.28, 0.40, 0.018),
                      "paper_old", rot=(0, -0.05, -0.14))
            if d == 0:
                for i in range(5):
                    b.box_rot((lx - 0.145, ly + 0.13 - i * 0.065, top + 0.043),
                              (0.20, 0.010, 0.003), "ink_dark", rot=(0, 0, -0.14))
                    b.box_rot((lx + 0.145, ly + 0.11 - i * 0.065, top + 0.043),
                              (0.20, 0.010, 0.003), "ink_dark", rot=(0, 0, -0.14))
                b.rod((lx + 0.30, ly - 0.28, top + 0.01), (lx + 0.05, ly - 0.05, top + 0.03),
                      0.004, "paper", segs=5)
                b.ball((lx + 0.33, ly - 0.31, top + 0.02), (0.02, 0.05, 0.008), "paper", subdiv=1)
            # Coin pile + stacks (front-left of desk top)
            px, py = -0.05, -0.30
            b.cyl((px, py, top + 0.022), 0.13, 0.06, 0.045, "brass", segs=s)
            if d == 0:
                for i in range(10):
                    a = i * 2.51
                    rr = 0.10 + 0.05 * math.sin(i * 3.7)
                    b.cyl((px + rr * math.cos(a), py + rr * math.sin(a), top + 0.005),
                          0.026, 0.026, 0.008, "brass", segs=8)
                for sx, sh in ((0.62, 0.07), (0.70, 0.045)):
                    b.cyl((sx, -0.32, top + sh / 2), 0.028, 0.028, sh, "brass", segs=10)
            # Sugar lump sample on a small dish + sample sack tag
            add_sugar_loaf(b, 0.68, 0.22, top, d, h=0.24, r=0.08)
            if d == 0:
                add_paper_stack(b, -0.68, -0.28, top, d, w=0.22, dep=0.30, sheets=3, yaw=0.3)
        roots[lod] = b.finish(f"candle_auction_{lod}", uv_scale=0.35)
    return roots


# ---------------------------------------------------------------------------
# 3. mail_shelf — poste-restante letter shelf, 1.8 wide x 1.6 high x 0.34 deep
#    Built from z=0 so placement can raise it onto a wall. Front = -Y.
# ---------------------------------------------------------------------------

def build_mail_shelf(mats):
    keys = ["wood", "wood_dark", "paper", "paper_old", "seal_red", "brass",
            "burlap", "leather"]
    roots = {}
    cols, rows = 6, 4
    W, H, D = 1.8, 1.6, 0.34
    for d, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        bev = 0.0
        # Carcass: back, sides, top/bottom, cornice
        b.box((0, D / 2 - 0.02, H / 2), (W, 0.04, H), "wood_dark")
        b.box((-W / 2 + 0.03, 0, H / 2), (0.06, D, H), "wood", bevel=bev)
        b.box((W / 2 - 0.03, 0, H / 2), (0.06, D, H), "wood", bevel=bev)
        b.box((0, 0, 0.03), (W, D, 0.06), "wood", bevel=bev)
        b.box((0, 0, H - 0.03), (W, D, 0.06), "wood", bevel=bev)
        b.box((0, -0.02, H + 0.035), (W + 0.10, D + 0.08, 0.07), "wood_dark", bevel=bev)
        b.box((0, -0.01, -0.0), (W + 0.06, D + 0.04, 0.05), "wood_dark")
        inner_w, inner_h = W - 0.12, H - 0.12
        cw, ch = inner_w / cols, inner_h / rows
        # Dividers
        for i in range(1, cols):
            b.box((-inner_w / 2 + i * cw, 0.01, H / 2), (0.025, D - 0.08, inner_h), "wood")
        for j in range(1, rows):
            b.box((0, 0.01, 0.06 + j * ch), (inner_w, D - 0.08, 0.025), "wood")
        if d < 2:
            # Letters & parcels stuffed into the pigeonholes (deterministic pattern)
            for j in range(rows):
                for i in range(cols):
                    seed = i * 7 + j * 13
                    cx = -inner_w / 2 + (i + 0.5) * cw
                    cz = 0.06 + (j + 0.5) * ch
                    kind = (seed * 37) % 10
                    if d == 1 and kind >= 7:
                        continue  # sparser at LOD1
                    if kind <= 5:
                        # Standing envelopes, slightly askew
                        n = 2 if (d == 0 and kind <= 2) else 1
                        for k in range(n):
                            ex = cx - 0.05 + 0.09 * k
                            tilt = 0.10 * math.sin(seed + k * 2.1)
                            b.box_rot((ex, -0.04 - 0.02 * k, cz - 0.03),
                                      (0.17, 0.012, 0.23),
                                      "paper" if (seed + k) % 2 else "paper_old",
                                      rot=(tilt * 0.4, 0, tilt))
                            if d == 0 and (seed + k) % 3 == 0:
                                b.cyl((ex + 0.04, -0.055 - 0.02 * k, cz + 0.03),
                                      0.020, 0.020, 0.008, "seal_red", segs=8,
                                      rot=(math.pi / 2, 0, 0))
                    elif kind <= 7:
                        # Flat letter stack
                        for k in range(3 if d == 0 else 1):
                            b.box_rot((cx, -0.02, cz - ch / 2 + 0.045 + k * 0.022),
                                      (0.22, 0.26, 0.018),
                                      "paper_old" if k % 2 else "paper",
                                      rot=(0, 0, 0.07 * math.sin(seed + k)))
                    else:
                        # Wrapped parcel with string cross + wax seal
                        b.box((cx, -0.01, cz - 0.02), (0.21, 0.24, 0.24),
                              "burlap" if seed % 2 else "leather", bevel=bev)
                        if d == 0:
                            b.box((cx, -0.135, cz - 0.02), (0.225, 0.012, 0.03), "wood_dark")
                            b.box((cx, -0.135, cz - 0.02), (0.03, 0.012, 0.255), "wood_dark")
                            b.cyl((cx + 0.05, -0.145, cz + 0.04), 0.024, 0.024, 0.01,
                                  "seal_red", segs=8, rot=(math.pi / 2, 0, 0))
            if d == 0:
                # Brass label plates under each column
                for i in range(cols):
                    cx = -inner_w / 2 + (i + 0.5) * cw
                    b.box((cx, -D / 2 - 0.005, 0.10), (0.14, 0.012, 0.045), "brass")
        roots[lod] = b.finish(f"mail_shelf_{lod}", uv_scale=0.4)
    return roots


# ---------------------------------------------------------------------------
# 4. coffee_equipment — ibriks, grinder, bean sacks, sugar loaf, tobacco, scales
#    Work stand 1.9 x 0.85 m, top 0.92 m; sacks on the floor beside it.
# ---------------------------------------------------------------------------

def build_coffee_equipment(mats):
    keys = ["wood", "wood_dark", "copper", "brass", "iron", "ceramic", "burlap",
            "burlap_dk", "rope", "beans", "sugar", "tobacco", "coffee"]
    roots = {}
    for d, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        bev = 0.0
        # Stand: top, legs, lower shelf
        b.box((0, 0, 0.89), (1.9, 0.85, 0.06), "wood", bevel=bev)
        for lx in (-0.86, 0.86):
            for ly in (-0.34, 0.34):
                b.box((lx, ly, 0.43), (0.09, 0.09, 0.86), "wood_dark", bevel=bev)
        b.box((0, 0, 0.22), (1.72, 0.70, 0.04), "wood_dark")
        top = 0.92
        s = segs_for(d, 14, 10, 7)
        if d < 2:
            # Two ibriks (long-handled copper pots) + a larger coffee pot
            for (px, py, sc, yaw) in ((-0.72, 0.18, 1.0, 0.7), (-0.48, -0.16, 0.8, 2.4)):
                b.cyl((px, py, top + 0.075 * sc), 0.075 * sc, 0.052 * sc, 0.15 * sc,
                      "copper", segs=s)
                b.cyl((px, py, top + 0.155 * sc), 0.055 * sc, 0.068 * sc, 0.025 * sc,
                      "copper", segs=s)
                if d == 0:
                    b.cyl((px, py, top + 0.148 * sc), 0.048 * sc, 0.048 * sc, 0.008,
                          "coffee", segs=s)
                hx, hy = px + 0.30 * sc * math.cos(yaw), py + 0.30 * sc * math.sin(yaw)
                b.rod((px + 0.05 * sc * math.cos(yaw), py + 0.05 * sc * math.sin(yaw),
                       top + 0.13 * sc), (hx, hy, top + 0.20 * sc), 0.011, "wood_dark", segs=5)
            px, py = -0.12, 0.22
            b.ball((px, py, top + 0.13), (0.13, 0.13, 0.14), "copper", subdiv=1)
            b.cyl((px, py, top + 0.27), 0.07, 0.035, 0.07, "brass", segs=s)
            b.ball((px, py, top + 0.325), (0.025, 0.025, 0.025), "wood_dark", subdiv=1)
            b.rod((px - 0.10, py - 0.06, top + 0.16), (px - 0.24, py - 0.14, top + 0.24),
                  0.018, "copper", segs=6)  # spout
            b.rod((px + 0.12, py + 0.05, top + 0.22), (px + 0.20, py + 0.08, top + 0.10),
                  0.014, "wood_dark", segs=5)  # handle
            # Box coffee grinder with hopper + crank
            gx, gy = 0.28, -0.14
            b.box((gx, gy, top + 0.11), (0.24, 0.24, 0.22), "wood_dark", bevel=bev)
            b.cyl((gx, gy, top + 0.27), 0.055, 0.115, 0.11, "brass", segs=s)
            if d == 0:
                b.cyl((gx, gy, top + 0.32), 0.10, 0.10, 0.015, "beans", segs=s)
                b.box((gx, gy - 0.13, top + 0.07), (0.16, 0.02, 0.09), "wood")
                b.ball((gx, gy - 0.15, top + 0.07), (0.018, 0.018, 0.018), "brass", subdiv=1)
            b.rod((gx, gy, top + 0.34), (gx + 0.16, gy, top + 0.38), 0.012, "iron", segs=5)
            b.rod((gx + 0.16, gy, top + 0.38), (gx + 0.16, gy, top + 0.47), 0.016,
                  "wood_dark", segs=5)
            # Sugar loaf + tobacco bundle
            add_sugar_loaf(b, 0.47, 0.24, top, d, h=0.38, r=0.115)
            if d == 0:
                for i in range(5):
                    a = -0.5 + i * 0.22
                    tx, ty = 0.86 + 0.05 * math.sin(i * 2.0), -0.18 + 0.045 * i
                    b.cyl((tx, ty, top + 0.16), 0.030, 0.020, 0.34, "tobacco", segs=7,
                          rot=(0.28, a * 0.4, 0))
                b.cyl((0.86, -0.09, top + 0.10), 0.085, 0.085, 0.035, "rope", segs=10,
                      rot=(0.28, 0, 0))
            else:
                b.cyl((0.86, -0.10, top + 0.16), 0.075, 0.05, 0.34, "tobacco", segs=8,
                      rot=(0.28, 0, 0))
            # Balance scales (back-right of stand)
            sx, sy = 0.82, 0.24
            b.cyl((sx, sy, top + 0.02), 0.09, 0.06, 0.04, "wood_dark", segs=s)
            b.cyl((sx, sy, top + 0.26), 0.014, 0.014, 0.48, "brass", segs=8)
            b.box((sx, sy, top + 0.51), (0.56, 0.018, 0.018), "brass")
            b.ball((sx, sy, top + 0.545), (0.02, 0.02, 0.02), "brass", subdiv=1)
            for side in (-1, 1):
                pan_x = sx + side * 0.26
                pan_z = top + 0.30 + (0.035 if side < 0 else 0.0)
                if d == 0:
                    for ang in (0.4, 2.5, 4.6):
                        b.rod((sx + side * 0.27, sy, top + 0.505),
                              (pan_x + 0.075 * math.cos(ang), sy + 0.075 * math.sin(ang),
                               pan_z + 0.02), 0.0035, "iron", segs=4)
                else:
                    b.rod((sx + side * 0.27, sy, top + 0.505), (pan_x, sy, pan_z + 0.02),
                          0.004, "iron", segs=4)
                b.cyl((pan_x, sy, pan_z), 0.035, 0.095, 0.035, "brass", segs=s)
            if d == 0:  # beans in one pan, weights in the other
                b.ball((sx - 0.26, sy, top + 0.36), (0.07, 0.07, 0.03), "beans", subdiv=1)
                b.cyl((sx + 0.24, sy, top + 0.345), 0.022, 0.028, 0.05, "iron", segs=8)
                b.cyl((sx + 0.29, sy + 0.03, top + 0.335), 0.016, 0.021, 0.035, "iron", segs=8)
            # Cups waiting + lower-shelf storage
            add_cup(b, -0.30, -0.28, top, d)
            if d == 0:
                add_cup(b, -0.52, -0.30, top, d)
                add_barrel_mini(b, -0.55, 0.0, 0.24, d, r=0.24, h=0.52)
                b.box((0.45, 0.05, 0.40), (0.55, 0.45, 0.32), "wood", bevel=bev)
        # Bean sacks on the floor, front-left / right
        add_sack(b, -1.28, -0.28, 0.0, d, r=0.32, h=0.66, open_top=True)
        add_sack(b, -1.22, 0.38, 0.0, d, r=0.30, h=0.60)
        if d < 2:
            add_sack(b, 1.30, 0.30, 0.0, d, r=0.30, h=0.62)
        roots[lod] = b.finish(f"coffee_equipment_{lod}", uv_scale=0.35)
    return roots


# ---------------------------------------------------------------------------
# 5. hanging_sign — iron bracket + hanging coffee-pot sign
#    Wall plate at x=-0.85, arm along +X at z=2.45, board 1.1 x 0.85 m.
#    Overall ~1.75 wide x 2.6 high. Board faces -Y (front).
# ---------------------------------------------------------------------------

def _sign_pot_motif(b, cx, cz, y, flip, d):
    """Gilt coffee-pot relief on one face of the board (flip=+1 front, -1 back)."""
    t = 0.018 * flip
    b.ball((cx - 0.05, y + t, cz - 0.06), (0.21, 0.022, 0.19), "gold_paint", subdiv=1)
    b.cyl((cx - 0.05, y + t, cz + 0.15), 0.10, 0.055, 0.09, "gold_paint", segs=10,
          rot=(math.pi / 2, 0, 0))  # lid (flattened disc facing viewer)
    b.ball((cx - 0.05, y + t, cz + 0.235), (0.032, 0.022, 0.032), "gold_paint", subdiv=1)
    b.rod((cx - 0.22, y + t, cz + 0.02), (cx - 0.38, y + t, cz + 0.16), 0.030,
          "gold_paint", segs=6)  # spout
    b.rod((cx + 0.14, y + t, cz + 0.10), (cx + 0.30, y + t, cz + 0.02), 0.026,
          "gold_paint", segs=6)  # handle upper
    b.rod((cx + 0.30, y + t, cz + 0.02), (cx + 0.15, y + t, cz - 0.14), 0.026,
          "gold_paint", segs=6)  # handle lower
    b.box((cx - 0.05, y + t, cz - 0.27), (0.34, 0.03, 0.035), "gold_paint")  # base line


def build_hanging_sign(mats):
    keys = ["iron", "sign_green", "gold_paint", "wood_dark"]
    roots = {}
    for d, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        # Wall plate + finials
        b.box((-0.85, 0, 1.85), (0.07, 0.16, 1.5), "iron")
        if d < 2:
            b.ball((-0.85, 0, 2.66), (0.055, 0.055, 0.055), "iron", subdiv=1)
            b.ball((-0.85, 0, 1.04), (0.05, 0.05, 0.05), "iron", subdiv=1)
            for bz in (1.25, 1.85, 2.45):
                b.cyl((-0.80, 0, bz), 0.028, 0.028, 0.05, "iron", segs=8,
                      rot=(0, math.pi / 2, 0))
        # Horizontal arm + diagonal brace + scroll curl
        b.box((0.0, 0, 2.45), (1.78, 0.055, 0.055), "iron")
        b.rod((-0.82, 0, 1.55), (0.45, 0, 2.43), 0.024, "iron", segs=6)
        if d == 0:
            for i in range(6):  # scroll: small arc of rods under the arm root
                a0 = i * 0.55
                a1 = (i + 1) * 0.55
                b.rod((-0.55 + 0.16 * math.cos(a0), 0, 2.24 + 0.16 * math.sin(a0)),
                      (-0.55 + 0.16 * math.cos(a1), 0, 2.24 + 0.16 * math.sin(a1)),
                      0.016, "iron", segs=5)
            b.ball((0.92, 0, 2.45), (0.05, 0.05, 0.05), "iron", subdiv=1)
        # Hanging board on two chains
        bx, bz = 0.18, 1.78
        b.box((bx, 0, bz), (1.1, 0.055, 0.85), "sign_green",
              bevel=0.0)
        if d < 2:
            for hx in (bx - 0.42, bx + 0.42):
                b.rod((hx, 0, 2.43), (hx, 0, bz + 0.44), 0.011, "iron", segs=5)
                b.cyl((hx, 0, bz + 0.45), 0.035, 0.035, 0.02, "iron", segs=8,
                      rot=(math.pi / 2, 0, 0))
            # Gilt border frame, both faces
            for fy in (-0.036, 0.036):
                b.box((bx, fy, bz + 0.375), (1.02, 0.016, 0.045), "gold_paint")
                b.box((bx, fy, bz - 0.375), (1.02, 0.016, 0.045), "gold_paint")
                b.box((bx - 0.49, fy, bz), (0.045, 0.016, 0.80), "gold_paint")
                b.box((bx + 0.49, fy, bz), (0.045, 0.016, 0.80), "gold_paint")
            _sign_pot_motif(b, bx, bz, -0.028, -1, d)   # front (-Y)
            _sign_pot_motif(b, bx, bz, 0.028, +1, d)    # back
        roots[lod] = b.finish(f"hanging_sign_{lod}", uv_scale=None)
    return roots


# ---------------------------------------------------------------------------
# 6. thames_ship — Thames sailing barge / small merchantman
#    Hull 14 m along X (bow +X), beam 4.2 m, keel z=0, deck ~2.6 m,
#    mainmast top ~10.6 m. Broadside faces -Y.
# ---------------------------------------------------------------------------

def _hull_loft(b, d):
    # (x, half-beam at deck, deck z, chine z, keel z)
    stations = [
        (-7.0, 1.55, 3.05, 1.55, 0.85),   # stern transom (raised)
        (-6.2, 1.95, 2.80, 1.05, 0.35),
        (-4.0, 2.10, 2.62, 0.80, 0.12),
        (-1.0, 2.10, 2.58, 0.78, 0.05),
        (2.0, 2.02, 2.60, 0.82, 0.10),
        (4.5, 1.78, 2.72, 1.05, 0.35),
        (6.2, 1.25, 2.95, 1.55, 0.95),
        (7.0, 0.10, 3.25, 2.30, 1.90),    # bow point
    ]
    if d == 2:
        stations = [stations[i] for i in (0, 2, 4, 6, 7)]
    # Profile per station: bulwark top, deck edge, chine, keel, mirrored.
    rings = []
    for (x, w, dz, cz, kz) in stations:
        prof = [(-w * 0.94, dz + 0.55), (-w, dz), (-w * 0.88, cz), (0.0, kz),
                (w * 0.88, cz), (w, dz), (w * 0.94, dz + 0.55)]
        rings.append([b.bm.verts.new((x, y, z)) for (y, z) in prof])
    hull_i, band_i, deck_i = b.idx["hull"], b.idx["hull_band"], b.idx["wood"]
    for i in range(len(rings) - 1):
        for j in range(len(rings[i]) - 1):
            f = b.bm.faces.new((rings[i][j], rings[i + 1][j],
                                rings[i + 1][j + 1], rings[i][j + 1]))
            # Pale painted band along the bulwark strake
            f.material_index = band_i if j in (0, 5) else hull_i
        # Deck strip between deck edges (profile idx 1 and 5)
        f = b.bm.faces.new((rings[i][1], rings[i + 1][1], rings[i + 1][5], rings[i][5]))
        f.material_index = deck_i
    # Stern transom cap
    f = b.bm.faces.new(tuple(reversed(rings[0])))
    f.material_index = hull_i
    return stations


def _sail(b, cx, top_z, width, height, d, mat="sail"):
    """Billowing square sail: grid plane bulging toward -X (wind from astern)."""
    nx = 4 if d == 0 else 2
    ny = 3 if d == 0 else 2
    grid = []
    for iy in range(ny + 1):
        row = []
        for ix in range(nx + 1):
            fy = -width / 2 + width * ix / nx
            fz = top_z - height * iy / ny
            bulge = -0.55 * math.sin(math.pi * ix / nx) * math.sin(math.pi * iy / ny)
            row.append(b.bm.verts.new((cx + bulge, fy, fz)))
        grid.append(row)
    for iy in range(ny):
        for ix in range(nx):
            f = b.bm.faces.new((grid[iy][ix], grid[iy][ix + 1],
                                grid[iy + 1][ix + 1], grid[iy + 1][ix]))
            f.material_index = b.idx[mat]


def build_thames_ship(mats):
    keys = ["hull", "hull_band", "wood", "wood_dark", "sail", "rope", "iron",
            "burlap", "burlap_dk", "brass", "glass_warm"]
    roots = {}
    for d, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        _hull_loft(b, d)
        s = segs_for(d, 12, 9, 7)
        # Stern cabin + rudder + stern lantern
        b.box((-5.9, 0, 3.35), (1.9, 2.5, 0.95), "wood_dark",
              bevel=0.0)
        b.box((-5.9, 0, 3.90), (2.05, 2.65, 0.14), "wood")
        if d < 2:
            for wy in (-0.7, 0.0, 0.7):
                b.box((-6.87, wy, 3.40), (0.05, 0.42, 0.5), "glass_warm")
            b.box((-7.05, 0, 1.15), (0.14, 0.10, 1.9), "wood_dark")  # rudder
            b.rod((-6.9, 0, 3.95), (-7.25, 0, 4.35), 0.03, "iron", segs=5)
            b.cyl((-7.28, 0, 4.42), 0.09, 0.11, 0.24, "glass_warm", segs=8)
            b.cyl((-7.28, 0, 4.60), 0.16, 0.02, 0.12, "iron", segs=8)
        # Forecastle hatch + deck cargo
        b.box((4.6, 0, 3.0), (1.6, 1.9, 0.5), "wood_dark")
        if d == 0:
            b.box((0.4, 0, 2.85), (2.6, 2.2, 0.35), "wood")  # cargo hatch
            add_barrel_mini(b, -2.6, -1.15, 2.62, d, r=0.30, h=0.85)
            add_barrel_mini(b, -2.6, -0.45, 2.62, d, r=0.30, h=0.85)
            add_crate_mini(b, 2.9, 1.05, 2.66, d, size=0.78, yaw=0.15)
            add_sack(b, 2.75, -1.15, 2.62, d, r=0.30, h=0.60)
            # Ship's wheel
            b.cyl((-4.55, 0, 3.35), 0.34, 0.34, 0.06, "wood_dark", segs=12,
                  rot=(0, math.pi / 2, 0))
            b.box((-4.55, 0, 2.95), (0.16, 0.3, 0.55), "wood_dark")
        elif d == 1:
            b.box((0.4, 0, 2.85), (2.6, 2.2, 0.35), "wood")
            add_barrel_mini(b, -2.6, -0.8, 2.62, d, r=0.30, h=0.85)
        # Masts: fore (x=3.4) and main (x=-1.2), with yards and sails
        masts = [(3.4, 9.4, 2.72), (-1.2, 10.6, 2.60)]  # x, top z, deck z
        for (mx, top_z, deck_z) in masts:
            b.cyl((mx, 0, (top_z + deck_z) / 2), 0.14, 0.07, top_z - deck_z,
                  "wood_dark", segs=s)
            if d < 2:
                b.ball((mx, 0, top_z + 0.06), (0.07, 0.07, 0.07), "wood_dark", subdiv=1)
        # Bowsprit
        b.rod((6.4, 0, 3.15), (9.3, 0, 4.35), 0.07, "wood_dark", segs=8)
        # Yards + square sails (main: course + topsail; fore: course)
        sail_defs = [(-1.2, 6.55, 4.9, 2.9), (-1.2, 9.35, 3.9, 2.35),
                     (3.4, 6.15, 4.3, 2.6)]
        if d == 2:
            sail_defs = sail_defs[:2]
        for (mx, yard_z, wdt, hgt) in sail_defs:
            b.rod((mx, -wdt / 2 - 0.25, yard_z), (mx, wdt / 2 + 0.25, yard_z),
                  0.045, "wood_dark", segs=6)
            _sail(b, mx - 0.06, yard_z - 0.06, wdt, hgt, d)
            if d == 0:  # sheets from lower corners
                b.rod((mx - 0.1, -wdt / 2, yard_z - hgt), (mx - 1.6, -1.7, 3.1),
                      0.014, "rope", segs=4)
                b.rod((mx - 0.1, wdt / 2, yard_z - hgt), (mx - 1.6, 1.7, 3.1),
                      0.014, "rope", segs=4)
        if d < 2:
            # Triangular jib between bowsprit and foremast
            v1 = b.bm.verts.new((8.9, 0, 4.25))
            v2 = b.bm.verts.new((3.45, 0, 8.9))
            v3 = b.bm.verts.new((5.2, 0, 3.6))
            f = b.bm.faces.new((v1, v2, v3))
            f.material_index = b.idx["sail"]
            # Standing rigging: stays + shrouds
            rig = [((9.25, 0, 4.32), (3.4, 0, 9.3)),
                   ((3.4, 0, 9.3), (-1.2, 0, 10.5)),
                   ((-1.2, 0, 10.5), (-6.8, 0, 3.9)),
                   ((3.4, 0, 8.6), (4.9, -1.75, 3.15)),
                   ((3.4, 0, 8.6), (4.9, 1.75, 3.15)),
                   ((-1.2, 0, 9.8), (0.5, -1.95, 3.1)),
                   ((-1.2, 0, 9.8), (0.5, 1.95, 3.1)),
                   ((-1.2, 0, 9.8), (-3.0, -1.95, 3.1)),
                   ((-1.2, 0, 9.8), (-3.0, 1.95, 3.1))]
            if d == 1:
                rig = rig[:5]
            for p1, p2 in rig:
                b.rod(p1, p2, 0.016, "rope", segs=4)
        roots[lod] = b.finish(f"thames_ship_{lod}", uv_scale=0.45)
    return roots


# ---------------------------------------------------------------------------
# 7. cargo_stack — wharf cargo pile, ~2.5 x 2.5 m footprint
# ---------------------------------------------------------------------------

def build_cargo_stack(mats):
    keys = ["wood", "wood_dark", "iron", "burlap", "burlap_dk", "rope", "beans"]
    roots = {}
    for d, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        # Bottom layer: crates + barrels + sacks
        add_crate_mini(b, -0.72, -0.62, 0.0, d, size=0.85, yaw=0.06)
        add_crate_mini(b, 0.28, -0.78, 0.0, d, size=0.78, yaw=-0.10)
        add_barrel_mini(b, 0.95, -0.35, 0.0, d, r=0.33, h=0.92)
        add_barrel_mini(b, 0.88, 0.42, 0.0, d, r=0.31, h=0.88)
        add_sack(b, -0.85, 0.55, 0.0, d, r=0.34, h=0.64, open_top=(d == 0))
        add_sack(b, -0.15, 0.72, 0.0, d, r=0.32, h=0.60)
        if d < 2:
            # Second layer
            add_crate_mini(b, -0.55, -0.45, 0.85, d, size=0.70, yaw=0.22)
            add_sack(b, 0.45, 0.55, 0.55, d, r=0.30, h=0.58)
            add_barrel_mini(b, -0.95, 0.05, 0.0, d, r=0.29, h=0.82)
            if d == 0:
                add_crate_mini(b, -0.48, -0.38, 1.55, d, size=0.55, yaw=-0.14)
                add_sack(b, 0.30, -0.55, 0.78, d, r=0.28, h=0.52)
        # Rope coil on the ground, front-right
        s = segs_for(d, 16, 12, 9)
        for i, (rz, rr) in enumerate(((0.05, 0.34), (0.14, 0.31), (0.23, 0.27))):
            if d == 2 and i > 0:
                break
            b.cyl((0.72, -1.02, rz), rr, rr, 0.09, "rope", segs=s)
        b.cyl((0.72, -1.02, 0.26 if d < 2 else 0.10), 0.13, 0.13, 0.03,
              "wood_dark", segs=s)  # coil hollow shadow
        if d == 0:
            # Loose rope end snaking off the coil + rope over the crates
            pts = [(0.45, -1.15, 0.06), (0.05, -1.28, 0.04), (-0.35, -1.15, 0.04),
                   (-0.62, -1.30, 0.04)]
            for p1, p2 in zip(pts, pts[1:]):
                b.rod(p1, p2, 0.028, "rope", segs=5)
            # Scattered beans spilling from the open sack
            for i in range(8):
                a = i * 1.7
                b.ball((-0.85 + 0.42 * math.cos(a), 0.55 + 0.40 * math.sin(a) - 0.25, 0.025),
                       (0.026, 0.019, 0.015), "beans", subdiv=1)
        roots[lod] = b.finish(f"cargo_stack_{lod}", uv_scale=0.35)
    return roots


# ---------------------------------------------------------------------------
# 8. mud_puddle — mud + standing water discs, ~3.4 x 2.6 m, near-flat
# ---------------------------------------------------------------------------

def build_mud_puddle(mats):
    keys = ["mud", "puddle", "wet_rim", "stone_dark"]
    roots = {}
    # (cx, cy, rx, ry, seed)
    pools = [(-0.75, 0.25, 1.05, 0.78, 1.3),
             (0.85, -0.35, 0.88, 0.66, 4.1),
             (0.15, 0.85, 0.55, 0.42, 7.7)]
    for d, lod in enumerate(("LOD0", "LOD1", "LOD2")):
        b = B(mats, keys)
        use = pools if d < 2 else pools[:2]
        s = segs_for(d, 16, 12, 9)
        for (cx, cy, rx, ry, seed) in use:
            # Wet dark rim (largest, lowest)
            verts = b.cyl((cx, cy, 0.004), 1.0, 1.0, 0.008, "wet_rim", segs=s)
            for v in verts:
                v.co.x = cx + (v.co.x - cx) * rx * 1.12
                v.co.y = cy + (v.co.y - cy) * ry * 1.12
            jitter_disc(verts, cx, cy, 0.10, seed)
            # Mud body
            verts = b.cyl((cx, cy, 0.009), 1.0, 0.97, 0.014, "mud", segs=s)
            for v in verts:
                v.co.x = cx + (v.co.x - cx) * rx
                v.co.y = cy + (v.co.y - cy) * ry
            jitter_disc(verts, cx, cy, 0.12, seed + 2.0)
            # Standing water (dark, near-mirror roughness)
            verts = b.cyl((cx + 0.06, cy - 0.04, 0.018), 1.0, 1.0, 0.006, "puddle", segs=s)
            for v in verts:
                v.co.x = cx + 0.06 + (v.co.x - cx - 0.06) * rx * 0.72
                v.co.y = cy - 0.04 + (v.co.y - cy + 0.04) * ry * 0.72
            jitter_disc(verts, cx + 0.06, cy - 0.04, 0.14, seed + 4.0)
            if d == 0:
                # Cobble stones poking through the mud
                for i in range(6):
                    a = seed + i * 1.13
                    sx = cx + rx * 0.82 * math.cos(a)
                    sy = cy + ry * 0.82 * math.sin(a)
                    b.cyl((sx, sy, 0.014), 0.085, 0.06, 0.03, "stone_dark", segs=6)
        roots[lod] = b.finish(f"mud_puddle_{lod}", uv_scale=None)
    return roots


# ---------------------------------------------------------------------------
# Export + preview rendering
# ---------------------------------------------------------------------------

BUILDERS = [
    ("long_table_set", build_long_table_set),
    ("candle_auction", build_candle_auction),
    ("mail_shelf", build_mail_shelf),
    ("coffee_equipment", build_coffee_equipment),
    ("hanging_sign", build_hanging_sign),
    ("thames_ship", build_thames_ship),
    ("cargo_stack", build_cargo_stack),
    ("mud_puddle", build_mud_puddle),
]

# Preview camera direction (from object toward camera); front is -Y.
VIEW_DIRS = {
    "long_table_set": (0.85, -1.0, 0.62),
    "candle_auction": (0.75, -1.0, 0.55),
    "mail_shelf": (0.45, -1.0, 0.35),
    "coffee_equipment": (0.8, -1.0, 0.6),
    "hanging_sign": (0.35, -1.0, 0.25),
    "thames_ship": (0.55, -1.0, 0.38),
    "cargo_stack": (0.9, -1.0, 0.65),
    "mud_puddle": (0.55, -0.85, 1.0),
}


def bbox_of(obj):
    corners = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    mn = Vector((min(c.x for c in corners), min(c.y for c in corners),
                 min(c.z for c in corners)))
    mx = Vector((max(c.x for c in corners), max(c.y for c in corners),
                 max(c.z for c in corners)))
    return mn, mx


def render_preview(name, lod0, lods):
    scene = bpy.context.scene
    for lod, obj in lods.items():
        obj.hide_render = (lod != "LOD0")
    mn, mx = bbox_of(lod0)
    center = (mn + mx) * 0.5
    radius = max((mx - mn).length * 0.5, 0.4)

    # Ground plane (preview only; added after .blend/.glb export)
    ground_z = 0.95 if name == "thames_ship" else -0.01  # waterline for the ship
    bm = bmesh.new()
    gmat = make_solid("PreviewGround",
                      (0.10, 0.13, 0.15) if name == "thames_ship" else (0.32, 0.30, 0.27),
                      roughness=0.25 if name == "thames_ship" else 0.9)
    ba.add_box(bm, (center.x, center.y, ground_z - 0.05),
               (radius * 6, radius * 6, 0.1), mat_idx=0)
    ba.set_box_uv(bm, scale=0.3)
    ground = ba.make_mesh_obj("PreviewGround", bm, gmat)

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam)
    direction = Vector(VIEW_DIRS[name]).normalized()
    dist = radius * 2.6
    cam.location = center + direction * dist
    cam.rotation_euler = (center - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam_data.lens = 42
    scene.camera = cam

    sun_data = bpy.data.lights.new("PreviewSun", 'SUN')
    sun_data.energy = 3.2
    sun_data.angle = 0.25
    sun = bpy.data.objects.new("PreviewSun", sun_data)
    scene.collection.objects.link(sun)
    sun.rotation_euler = Euler((math.radians(52), math.radians(18), math.radians(-125)))

    world = bpy.data.worlds.new("PreviewWorld")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.55, 0.60, 0.66, 1.0)
    bg.inputs[1].default_value = 0.55
    scene.world = world

    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 12
    scene.cycles.device = 'CPU'
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 760
    scene.render.resolution_y = 570
    scene.view_settings.view_transform = 'Standard'
    out = os.path.join(PREVIEW_DIR, f"{name}.png")
    scene.render.filepath = out
    bpy.ops.render.render(write_still=True)
    print(f"[detail_assets] preview {out}")
    return out



def strip_solid_uvs(glb_path):
    """Drop TEXCOORD_0 from primitives whose material has no texture.

    Most detail parts are solid-coloured; carrying float UVs for them is
    ~15% of the file. Textured (wood) primitives keep their UVs.
    Runs on the freshly exported GLB, before tools/optimize_assets.py.
    """
    import json as _json
    import struct as _struct
    data = open(glb_path, "rb").read()
    json_len = _struct.unpack("<I", data[12:16])[0]
    gltf = _json.loads(data[20:20 + json_len])
    off = 20 + json_len
    bin_len = _struct.unpack("<I", data[off:off + 4])[0]
    bin_chunk = data[off + 8:off + 8 + bin_len]

    def is_textured(mat):
        pbr = mat.get("pbrMetallicRoughness", {})
        return any(k in pbr for k in ("baseColorTexture", "metallicRoughnessTexture")) \
            or "normalTexture" in mat or "emissiveTexture" in mat \
            or "occlusionTexture" in mat

    textured = [is_textured(m) for m in gltf.get("materials", [])]
    for mesh in gltf.get("meshes", []):
        for prim in mesh["primitives"]:
            if not textured[prim.get("material", 0)]:
                prim["attributes"].pop("TEXCOORD_0", None)

    # Keep only accessors still referenced by primitives.
    used_acc = []
    for mesh in gltf.get("meshes", []):
        for prim in mesh["primitives"]:
            for acc in list(prim["attributes"].values()) + [prim["indices"]]:
                if acc not in used_acc:
                    used_acc.append(acc)
    acc_remap = {old: i for i, old in enumerate(used_acc)}
    for mesh in gltf.get("meshes", []):
        for prim in mesh["primitives"]:
            prim["attributes"] = {k: acc_remap[v] for k, v in prim["attributes"].items()}
            prim["indices"] = acc_remap[prim["indices"]]
    gltf["accessors"] = [gltf["accessors"][i] for i in used_acc]

    # Keep bufferViews referenced by kept accessors or embedded images.
    used_views = []
    for acc in gltf["accessors"]:
        if "bufferView" in acc and acc["bufferView"] not in used_views:
            used_views.append(acc["bufferView"])
    for img in gltf.get("images", []):
        if "bufferView" in img and img["bufferView"] not in used_views:
            used_views.append(img["bufferView"])
    view_remap = {}
    new_views = []
    new_bin = bytearray()
    for old in used_views:
        bv = gltf["bufferViews"][old]
        start = bv.get("byteOffset", 0)
        chunk = bin_chunk[start:start + bv["byteLength"]]
        new_bin += b"\x00" * (-len(new_bin) % 4)
        view_remap[old] = len(new_views)
        nbv = dict(bv)
        nbv["byteOffset"] = len(new_bin)
        new_views.append(nbv)
        new_bin += chunk
    for acc in gltf["accessors"]:
        if "bufferView" in acc:
            acc["bufferView"] = view_remap[acc["bufferView"]]
    for img in gltf.get("images", []):
        if "bufferView" in img:
            img["bufferView"] = view_remap[img["bufferView"]]
    gltf["bufferViews"] = new_views
    gltf["buffers"][0]["byteLength"] = len(new_bin)

    js = _json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    new_bin += b"\x00" * (-len(new_bin) % 4)
    total = 12 + 8 + len(js) + 8 + len(new_bin)
    out = (_struct.pack("<4sII", b"glTF", 2, total)
           + _struct.pack("<I4s", len(js), b"JSON") + js
           + _struct.pack("<I4s", len(new_bin), b"BIN\x00") + bytes(new_bin))
    open(glb_path, "wb").write(out)
    return len(out)


def main():
    tex_paths = existing_tex_paths()
    results = {}
    for name, builder in BUILDERS:
        ba.clear_scene()
        mats = create_all_materials(tex_paths)
        lods = builder(mats)
        tri_counts = {lod: ba.count_tris(obj) for lod, obj in lods.items()}
        mn, mx = bbox_of(lods["LOD0"])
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
        glb_bytes = strip_solid_uvs(glb_path)
        results[name] = {
            "dims_m": [round(dims.x, 2), round(dims.y, 2), round(dims.z, 2)],
            "tris": tri_counts,
            "glb_bytes": glb_bytes,
        }
        print(f"[detail_assets] {name:18s} dims={dims.x:.2f}x{dims.y:.2f}x{dims.z:.2f}m "
              f"LOD0={tri_counts['LOD0']} LOD1={tri_counts['LOD1']} "
              f"LOD2={tri_counts['LOD2']} GLB={glb_bytes/1024:.1f}KB")
        render_preview(name, lods["LOD0"], lods)

    import json
    print("[detail_assets] SUMMARY " + json.dumps(results))


if __name__ == "__main__":
    main()
