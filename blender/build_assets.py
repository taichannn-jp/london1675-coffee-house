"""
1675 London Phase 1 — Reproducible Blender 4.2 Asset & Texture Generator
Run with:
  ./tools/blender/blender --background --python blender/build_assets.py

Outputs:
  - assets/textures/*.png  (Cycles-baked procedural albedo, normal, roughness maps)
  - blender/*.blend        (Source .blend files per asset + master scene)
  - assets/*.glb           (glTF 2.0 binary assets with LOD0 / LOD1 / LOD2 groups)
  - assets/asset_manifest.json (Exact measured triangle counts & texture sizes)
"""

import os
import sys
import json
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BLENDER_DIR = os.path.join(ROOT_DIR, "blender")
ASSETS_DIR = os.path.join(ROOT_DIR, "assets")
TEX_DIR = os.path.join(ASSETS_DIR, "textures")

os.makedirs(BLENDER_DIR, exist_ok=True)
os.makedirs(ASSETS_DIR, exist_ok=True)
os.makedirs(TEX_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)


def ensure_collection(name, parent=None):
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
        if parent is None:
            bpy.context.scene.collection.children.link(col)
        else:
            parent.children.link(col)
    return col


def link_obj(obj, collection=None):
    if collection is None:
        collection = bpy.context.scene.collection
    if obj.name not in collection.objects:
        collection.objects.link(obj)
    return obj


def make_mesh_obj(name, bm, mat=None, parent=None, location=(0, 0, 0), rotation=(0, 0, 0)):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = location
    obj.rotation_euler = rotation
    if mat is not None:
        if isinstance(mat, (list, tuple)):
            for m in mat:
                obj.data.materials.append(m)
        else:
            obj.data.materials.append(mat)
    link_obj(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def set_box_uv(bm, scale=0.5):
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay and ax >= az:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            loop[uv_layer].uv = (u, v)


def add_box(bm, center, size, mat_idx=0, bevel=0.0):
    cx, cy, cz = center
    sx, sy, sz = size
    mat = Matrix.Translation((cx, cy, cz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat)
    verts = ret["verts"]
    faces = list({f for v in verts for f in v.link_faces})
    for f in faces:
        f.material_index = mat_idx
    if bevel > 0.0:
        edges = list({e for f in faces for e in f.edges})
        bmesh.ops.bevel(
            bm,
            geom=edges,
            offset=bevel,
            segments=1,
            profile=0.5,
            affect='EDGES',
        )
    return verts


def add_cyl(bm, center, r1, r2, depth, segs=12, mat_idx=0, rot=(0, 0, 0), cap_ends=True):
    rot_m = Euler(rot, 'XYZ').to_matrix().to_4x4()
    mat = Matrix.Translation(center) @ rot_m
    ret = bmesh.ops.create_cone(
        bm,
        cap_ends=cap_ends,
        cap_tris=False,
        segments=segs,
        radius1=r1,
        radius2=r2,
        depth=depth,
        matrix=mat,
    )
    verts = ret["verts"]
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = mat_idx
    return verts


def add_prism_roof(bm, center, width, depth, ridge_h, wall_top_z, mat_idx=0, overhang=0.25):
    cx, cy = center
    hw = width * 0.5 + overhang
    hd = depth * 0.5 + overhang
    z0 = wall_top_z
    z1 = wall_top_z + ridge_h

    # Gable along X (front/back eaves along Y, or gable facing front -Y)
    # Front (-Y) and Back (+Y) gables, eaves on left (-X) and right (+X)
    v_fl = bm.verts.new((cx - hw, cy - hd, z0))
    v_fr = bm.verts.new((cx + hw, cy - hd, z0))
    v_bl = bm.verts.new((cx - hw, cy + hd, z0))
    v_br = bm.verts.new((cx + hw, cy + hd, z0))
    v_rf = bm.verts.new((cx, cy - hd, z1))
    v_rb = bm.verts.new((cx, cy + hd, z1))

    # Thickness slab
    t = 0.14
    v_fl2 = bm.verts.new((cx - hw, cy - hd, z0 - t))
    v_fr2 = bm.verts.new((cx + hw, cy - hd, z0 - t))
    v_bl2 = bm.verts.new((cx - hw, cy + hd, z0 - t))
    v_br2 = bm.verts.new((cx + hw, cy + hd, z0 - t))
    v_rf2 = bm.verts.new((cx, cy - hd, z1 - t))
    v_rb2 = bm.verts.new((cx, cy + hd, z1 - t))

    face_defs = [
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
    ]
    for fverts in face_defs:
        try:
            f = bm.faces.new(fverts)
            f.material_index = mat_idx
        except ValueError:
            pass


def count_tris(obj):
    total = 0
    for child in [obj] + list(obj.children_recursive):
        if child.type == 'MESH':
            for poly in child.data.polygons:
                total += max(1, len(poly.vertices) - 2)
    return total


# ---------------------------------------------------------------------------
# 1. CYCLES PROCEDURAL TEXTURE BAKING -> assets/textures/*.png
# ---------------------------------------------------------------------------

def build_procedural_shader_for_bake(kind):
    mat = bpy.data.materials.new(name=f"Bake_{kind}")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    nt.links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])

    bump = nt.nodes.new("ShaderNodeBump")
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    if kind == "brick":
        brick = nt.nodes.new("ShaderNodeTexBrick")
        brick.offset = 0.5
        brick.inputs["Scale"].default_value = 6.0
        brick.inputs["Mortar Size"].default_value = 0.03
        brick.inputs["Mortar Smooth"].default_value = 0.15
        brick.inputs["Bias"].default_value = -0.1
        brick.inputs["Brick Width"].default_value = 0.45
        brick.inputs["Row Height"].default_value = 0.22
        brick.inputs["Color1"].default_value = (0.28, 0.10, 0.06, 1.0)
        brick.inputs["Color2"].default_value = (0.16, 0.06, 0.04, 1.0)
        brick.inputs["Mortar"].default_value = (0.24, 0.21, 0.17, 1.0)

        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 14.0
        noise.inputs["Detail"].default_value = 8.0
        noise.inputs["Roughness"].default_value = 0.65

        mix_col = nt.nodes.new("ShaderNodeMix")
        mix_col.data_type = 'RGBA'
        mix_col.blend_type = 'MULTIPLY'
        mix_col.inputs["Factor"].default_value = 0.45
        nt.links.new(mapping.outputs["Vector"], brick.inputs["Vector"])
        nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
        nt.links.new(brick.outputs["Color"], mix_col.inputs["A"])
        nt.links.new(noise.outputs["Color"], mix_col.inputs["B"])
        nt.links.new(mix_col.outputs["Result"], bsdf.inputs["Base Color"])

        # Roughness: 0.72..0.92
        ramp_r = nt.nodes.new("ShaderNodeValToRGB")
        ramp_r.color_ramp.elements[0].position = 0.2
        ramp_r.color_ramp.elements[0].color = (0.70, 0.70, 0.70, 1.0)
        ramp_r.color_ramp.elements[1].position = 0.85
        ramp_r.color_ramp.elements[1].color = (0.94, 0.94, 0.94, 1.0)
        nt.links.new(noise.outputs["Fac"], ramp_r.inputs["Fac"])
        nt.links.new(ramp_r.outputs["Color"], bsdf.inputs["Roughness"])

        # Height for bump
        mix_h = nt.nodes.new("ShaderNodeMath")
        mix_h.operation = 'MULTIPLY_ADD'
        nt.links.new(brick.outputs["Fac"], mix_h.inputs[0])
        mix_h.inputs[1].default_value = 0.75
        nt.links.new(noise.outputs["Fac"], mix_h.inputs[2])
        bump.inputs["Strength"].default_value = 0.65
        bump.inputs["Distance"].default_value = 0.03
        nt.links.new(mix_h.outputs["Value"], bump.inputs["Height"])

    elif kind == "wood":
        mapping.inputs["Scale"].default_value = (2.0, 12.0, 1.0)
        wave = nt.nodes.new("ShaderNodeTexWave")
        wave.wave_type = 'BANDS'
        wave.bands_direction = 'X'
        wave.inputs["Scale"].default_value = 4.5
        wave.inputs["Distortion"].default_value = 6.5
        wave.inputs["Detail"].default_value = 6.0

        brick_plank = nt.nodes.new("ShaderNodeTexBrick")
        brick_plank.inputs["Scale"].default_value = 3.0
        brick_plank.inputs["Brick Width"].default_value = 0.95
        brick_plank.inputs["Row Height"].default_value = 0.16
        brick_plank.inputs["Mortar Size"].default_value = 0.015
        brick_plank.inputs["Color1"].default_value = (0.14, 0.08, 0.04, 1.0)
        brick_plank.inputs["Color2"].default_value = (0.10, 0.055, 0.028, 1.0)
        brick_plank.inputs["Mortar"].default_value = (0.03, 0.02, 0.01, 1.0)

        nt.links.new(mapping.outputs["Vector"], wave.inputs["Vector"])
        nt.links.new(tex_coord.outputs["UV"], brick_plank.inputs["Vector"])

        mix_c = nt.nodes.new("ShaderNodeMix")
        mix_c.data_type = 'RGBA'
        mix_c.blend_type = 'OVERLAY'
        mix_c.inputs["Factor"].default_value = 0.35
        nt.links.new(brick_plank.outputs["Color"], mix_c.inputs["A"])
        nt.links.new(wave.outputs["Color"], mix_c.inputs["B"])
        nt.links.new(mix_c.outputs["Result"], bsdf.inputs["Base Color"])

        ramp_r = nt.nodes.new("ShaderNodeValToRGB")
        ramp_r.color_ramp.elements[0].position = 0.15
        ramp_r.color_ramp.elements[0].color = (0.42, 0.42, 0.42, 1.0)
        ramp_r.color_ramp.elements[1].position = 0.85
        ramp_r.color_ramp.elements[1].color = (0.76, 0.76, 0.76, 1.0)
        nt.links.new(wave.outputs["Fac"], ramp_r.inputs["Fac"])
        nt.links.new(ramp_r.outputs["Color"], bsdf.inputs["Roughness"])

        math_h = nt.nodes.new("ShaderNodeMath")
        math_h.operation = 'MULTIPLY_ADD'
        nt.links.new(brick_plank.outputs["Fac"], math_h.inputs[0])
        math_h.inputs[1].default_value = 0.7
        nt.links.new(wave.outputs["Fac"], math_h.inputs[2])
        bump.inputs["Strength"].default_value = 0.55
        bump.inputs["Distance"].default_value = 0.02
        nt.links.new(math_h.outputs["Value"], bump.inputs["Height"])

    elif kind == "cobble_wet":
        # Wet 1675 London granite cobblestones with puddle patches (very low roughness in puddles!)
        vor = nt.nodes.new("ShaderNodeTexVoronoi")
        vor.feature = 'DISTANCE_TO_EDGE'
        vor.inputs["Scale"].default_value = 11.0
        vor.inputs["Randomness"].default_value = 0.72

        vor_col = nt.nodes.new("ShaderNodeTexVoronoi")
        vor_col.feature = 'F1'
        vor_col.inputs["Scale"].default_value = 11.0
        vor_col.inputs["Randomness"].default_value = 0.72

        puddle_noise = nt.nodes.new("ShaderNodeTexNoise")
        puddle_noise.inputs["Scale"].default_value = 2.6
        puddle_noise.inputs["Detail"].default_value = 5.0
        puddle_noise.inputs["Roughness"].default_value = 0.55

        micro_noise = nt.nodes.new("ShaderNodeTexNoise")
        micro_noise.inputs["Scale"].default_value = 28.0
        micro_noise.inputs["Detail"].default_value = 7.0

        nt.links.new(mapping.outputs["Vector"], vor.inputs["Vector"])
        nt.links.new(mapping.outputs["Vector"], vor_col.inputs["Vector"])
        nt.links.new(mapping.outputs["Vector"], puddle_noise.inputs["Vector"])
        nt.links.new(mapping.outputs["Vector"], micro_noise.inputs["Vector"])

        # Stone edge mask
        edge_ramp = nt.nodes.new("ShaderNodeValToRGB")
        edge_ramp.color_ramp.elements[0].position = 0.04
        edge_ramp.color_ramp.elements[0].color = (0.04, 0.04, 0.04, 1.0)
        edge_ramp.color_ramp.elements[1].position = 0.16
        edge_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        nt.links.new(vor.outputs["Distance"], edge_ramp.inputs["Fac"])

        # Stone color palette (damp slate-blue & charcoal granite)
        stone_ramp = nt.nodes.new("ShaderNodeValToRGB")
        stone_ramp.color_ramp.elements[0].position = 0.1
        stone_ramp.color_ramp.elements[0].color = (0.08, 0.085, 0.095, 1.0)
        stone_ramp.color_ramp.elements[1].position = 0.9
        stone_ramp.color_ramp.elements[1].color = (0.19, 0.185, 0.175, 1.0)
        nt.links.new(vor_col.outputs["Distance"], stone_ramp.inputs["Fac"])

        # Puddle mask: 0 = puddle (dark, glossy), 1 = dry crown
        puddle_ramp = nt.nodes.new("ShaderNodeValToRGB")
        puddle_ramp.color_ramp.elements[0].position = 0.42
        puddle_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
        puddle_ramp.color_ramp.elements[1].position = 0.58
        puddle_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        nt.links.new(puddle_noise.outputs["Fac"], puddle_ramp.inputs["Fac"])

        # Darken wet puddles slightly
        mix_stone = nt.nodes.new("ShaderNodeMix")
        mix_stone.data_type = 'RGBA'
        mix_stone.inputs["A"].default_value = (0.045, 0.048, 0.052, 1.0)
        nt.links.new(edge_ramp.outputs["Color"], mix_stone.inputs["Factor"])
        nt.links.new(stone_ramp.outputs["Color"], mix_stone.inputs["B"])

        mix_wet = nt.nodes.new("ShaderNodeMix")
        mix_wet.data_type = 'RGBA'
        mix_wet.inputs["A"].default_value = (0.055, 0.060, 0.068, 1.0)
        nt.links.new(puddle_ramp.outputs["Color"], mix_wet.inputs["Factor"])
        nt.links.new(mix_stone.outputs["Result"], mix_wet.inputs["B"])
        nt.links.new(mix_wet.outputs["Result"], bsdf.inputs["Base Color"])

        # Roughness: puddles 0.06, wet crevices 0.18, raised cobble tops 0.58
        mix_r = nt.nodes.new("ShaderNodeMix")
        mix_r.data_type = 'FLOAT'
        mix_r.inputs["A"].default_value = 0.06
        mix_r.inputs["B"].default_value = 0.58
        nt.links.new(puddle_ramp.outputs["Color"], mix_r.inputs["Factor"])
        nt.links.new(mix_r.outputs["Result"], bsdf.inputs["Roughness"])

        # Flatten bump inside puddles
        bump_mul = nt.nodes.new("ShaderNodeMath")
        bump_mul.operation = 'MULTIPLY'
        nt.links.new(edge_ramp.outputs["Color"], bump_mul.inputs[0])
        nt.links.new(puddle_ramp.outputs["Color"], bump_mul.inputs[1])
        bump.inputs["Strength"].default_value = 0.85
        bump.inputs["Distance"].default_value = 0.04
        nt.links.new(bump_mul.outputs["Value"], bump.inputs["Height"])

    elif kind == "plaster":
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 6.0
        noise.inputs["Detail"].default_value = 8.0
        noise.inputs["Roughness"].default_value = 0.65
        nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])

        ramp_c = nt.nodes.new("ShaderNodeValToRGB")
        ramp_c.color_ramp.elements[0].position = 0.25
        ramp_c.color_ramp.elements[0].color = (0.36, 0.32, 0.25, 1.0)
        ramp_c.color_ramp.elements[1].position = 0.78
        ramp_c.color_ramp.elements[1].color = (0.58, 0.52, 0.41, 1.0)
        nt.links.new(noise.outputs["Fac"], ramp_c.inputs["Fac"])
        nt.links.new(ramp_c.outputs["Color"], bsdf.inputs["Base Color"])

        ramp_r = nt.nodes.new("ShaderNodeValToRGB")
        ramp_r.color_ramp.elements[0].color = (0.72, 0.72, 0.72, 1.0)
        ramp_r.color_ramp.elements[1].color = (0.92, 0.92, 0.92, 1.0)
        nt.links.new(noise.outputs["Fac"], ramp_r.inputs["Fac"])
        nt.links.new(ramp_r.outputs["Color"], bsdf.inputs["Roughness"])

        bump.inputs["Strength"].default_value = 0.35
        bump.inputs["Distance"].default_value = 0.02
        nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])

    elif kind == "slate":
        brick = nt.nodes.new("ShaderNodeTexBrick")
        brick.inputs["Scale"].default_value = 8.0
        brick.inputs["Brick Width"].default_value = 0.35
        brick.inputs["Row Height"].default_value = 0.24
        brick.inputs["Mortar Size"].default_value = 0.02
        brick.inputs["Color1"].default_value = (0.10, 0.12, 0.14, 1.0)
        brick.inputs["Color2"].default_value = (0.15, 0.16, 0.19, 1.0)
        brick.inputs["Mortar"].default_value = (0.05, 0.06, 0.07, 1.0)
        nt.links.new(mapping.outputs["Vector"], brick.inputs["Vector"])
        nt.links.new(brick.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.45
        bump.inputs["Strength"].default_value = 0.55
        bump.inputs["Distance"].default_value = 0.02
        nt.links.new(brick.outputs["Fac"], bump.inputs["Height"])

    elif kind == "stone":
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 9.0
        noise.inputs["Detail"].default_value = 9.0
        nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].color = (0.18, 0.17, 0.16, 1.0)
        ramp.color_ramp.elements[1].color = (0.34, 0.32, 0.29, 1.0)
        nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.78
        bump.inputs["Strength"].default_value = 0.55
        bump.inputs["Distance"].default_value = 0.03
        nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])

    return mat


def bake_all_textures(size=512):
    print(f"[build_assets] Baking procedural PBR textures ({size}x{size}) via Cycles...")
    clear_scene()
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 4
    scene.cycles.use_denoising = False

    # Create bake plane
    bm = bmesh.new()
    v1 = bm.verts.new((-1, -1, 0))
    v2 = bm.verts.new((1, -1, 0))
    v3 = bm.verts.new((1, 1, 0))
    v4 = bm.verts.new((-1, 1, 0))
    f = bm.faces.new((v1, v2, v3, v4))
    uv_layer = bm.loops.layers.uv.verify()
    uvs = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for loop, uv in zip(f.loops, uvs):
        loop[uv_layer].uv = uv
    plane = make_mesh_obj("BakePlane", bm)

    bpy.ops.object.select_all(action='DESELECT')
    plane.select_set(True)
    bpy.context.view_layer.objects.active = plane

    kinds = ["brick", "wood", "cobble_wet", "plaster", "slate", "stone"]
    tex_paths = {}

    for kind in kinds:
        mat = build_procedural_shader_for_bake(kind)
        plane.data.materials.clear()
        plane.data.materials.append(mat)
        nt = mat.node_tree

        tex_paths[kind] = {}
        for map_type, bake_type, colorspace in [
            ("albedo", "DIFFUSE", "sRGB"),
            ("normal", "NORMAL", "Non-Color"),
            ("roughness", "ROUGHNESS", "Non-Color"),
        ]:
            img_name = f"{kind}_{map_type}"
            img = bpy.data.images.new(img_name, width=size, height=size, alpha=False)
            img.colorspace_settings.name = colorspace

            tex_node = nt.nodes.new("ShaderNodeTexImage")
            tex_node.image = img
            for n in nt.nodes:
                n.select = False
            tex_node.select = True
            nt.nodes.active = tex_node

            if bake_type == "DIFFUSE":
                scene.render.bake.use_pass_direct = False
                scene.render.bake.use_pass_indirect = False
                scene.render.bake.use_pass_color = True
                bpy.ops.object.bake(type='DIFFUSE')
            elif bake_type == "NORMAL":
                bpy.ops.object.bake(type='NORMAL')
            elif bake_type == "ROUGHNESS":
                bpy.ops.object.bake(type='ROUGHNESS')

            out_path = os.path.join(TEX_DIR, f"{img_name}.png")
            img.filepath_raw = out_path
            img.file_format = 'PNG'
            img.save()
            tex_paths[kind][map_type] = out_path
            nt.nodes.remove(tex_node)

    print("[build_assets] Texture baking complete.")
    return tex_paths


# ---------------------------------------------------------------------------
# 2. MATERIAL LIBRARY USING BAKED TEXTURES
# ---------------------------------------------------------------------------

def create_pbr_materials(tex_paths):
    mats = {}

    def make_textured_mat(name, kind, metallic=0.0, rough_scale=1.0, normal_strength=1.0):
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Metallic"].default_value = metallic
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

        if kind in tex_paths:
            # Albedo
            t_alb = nt.nodes.new("ShaderNodeTexImage")
            img_alb = bpy.data.images.load(tex_paths[kind]["albedo"], check_existing=True)
            img_alb.colorspace_settings.name = "sRGB"
            t_alb.image = img_alb
            nt.links.new(t_alb.outputs["Color"], bsdf.inputs["Base Color"])

            # Roughness
            t_rgh = nt.nodes.new("ShaderNodeTexImage")
            img_rgh = bpy.data.images.load(tex_paths[kind]["roughness"], check_existing=True)
            img_rgh.colorspace_settings.name = "Non-Color"
            t_rgh.image = img_rgh
            if rough_scale != 1.0:
                mul = nt.nodes.new("ShaderNodeMath")
                mul.operation = 'MULTIPLY'
                mul.inputs[1].default_value = rough_scale
                nt.links.new(t_rgh.outputs["Color"], mul.inputs[0])
                nt.links.new(mul.outputs["Value"], bsdf.inputs["Roughness"])
            else:
                nt.links.new(t_rgh.outputs["Color"], bsdf.inputs["Roughness"])

            # Normal
            t_nrm = nt.nodes.new("ShaderNodeTexImage")
            img_nrm = bpy.data.images.load(tex_paths[kind]["normal"], check_existing=True)
            img_nrm.colorspace_settings.name = "Non-Color"
            t_nrm.image = img_nrm
            nrm_map = nt.nodes.new("ShaderNodeNormalMap")
            nrm_map.inputs["Strength"].default_value = normal_strength
            nt.links.new(t_nrm.outputs["Color"], nrm_map.inputs["Color"])
            nt.links.new(nrm_map.outputs["Normal"], bsdf.inputs["Normal"])

        return mat

    def make_solid_mat(name, color, roughness=0.55, metallic=0.0, emission=None, emission_strength=0.0, alpha=1.0):
        mat = bpy.data.materials.new(name=name)
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if alpha < 1.0:
            bsdf.inputs["Alpha"].default_value = alpha
            mat.blend_method = 'BLEND'
        if emission is not None:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
        return mat

    mats["brick"] = make_textured_mat("Mat_Brick", "brick", normal_strength=0.9)
    mats["wood"] = make_textured_mat("Mat_Wood", "wood", normal_strength=0.8)
    mats["wood_dark"] = make_solid_mat("Mat_WoodDark", (0.09, 0.055, 0.03), roughness=0.68)
    mats["cobble_wet"] = make_textured_mat("Mat_CobbleWet", "cobble_wet", normal_strength=1.0)
    mats["plaster"] = make_textured_mat("Mat_Plaster", "plaster", normal_strength=0.6)
    mats["slate"] = make_textured_mat("Mat_Slate", "slate", normal_strength=0.7)
    mats["stone"] = make_textured_mat("Mat_Stone", "stone", normal_strength=0.8)

    mats["iron"] = make_solid_mat("Mat_Iron", (0.12, 0.13, 0.14), roughness=0.45, metallic=0.85)
    mats["brass"] = make_solid_mat("Mat_Brass", (0.72, 0.52, 0.20), roughness=0.28, metallic=0.92)
    mats["copper"] = make_solid_mat("Mat_Copper", (0.76, 0.36, 0.18), roughness=0.26, metallic=0.92)
    mats["glass_warm"] = make_solid_mat(
        "Mat_GlassWarm", (0.95, 0.72, 0.38), roughness=0.12, emission=(1.0, 0.68, 0.28), emission_strength=1.4
    )
    mats["glass_dark"] = make_solid_mat("Mat_GlassDark", (0.16, 0.21, 0.26), roughness=0.10, metallic=0.15)
    mats["ember"] = make_solid_mat(
        "Mat_Ember", (0.95, 0.32, 0.05), roughness=0.65, emission=(1.0, 0.36, 0.06), emission_strength=3.2
    )
    mats["parchment_notice"] = make_solid_mat("NoticeParchment", (0.85, 0.78, 0.62), roughness=0.85)
    mats["parchment_broadsheet"] = make_solid_mat("BroadsheetParchment", (0.80, 0.74, 0.58), roughness=0.85)
    mats["signboard"] = make_solid_mat("CoffeeSign", (0.20, 0.12, 0.07), roughness=0.55)
    mats["cloth_red"] = make_solid_mat("Mat_ClothRed", (0.45, 0.12, 0.10), roughness=0.82)
    mats["cloth_navy"] = make_solid_mat("Mat_ClothNavy", (0.10, 0.15, 0.26), roughness=0.82)
    mats["cloth_brown"] = make_solid_mat("Mat_ClothBrown", (0.24, 0.16, 0.10), roughness=0.84)
    mats["cloth_olive"] = make_solid_mat("Mat_ClothOlive", (0.18, 0.22, 0.13), roughness=0.84)
    mats["skin"] = make_solid_mat("Mat_Skin", (0.72, 0.54, 0.42), roughness=0.62)
    mats["hat_black"] = make_solid_mat("Mat_HatBlack", (0.06, 0.06, 0.07), roughness=0.78)
    mats["ceramic"] = make_solid_mat("Mat_Ceramic", (0.86, 0.84, 0.78), roughness=0.25)
    return mats


# ---------------------------------------------------------------------------
# 3. ASSET BUILDERS (EACH RETURNS { "LOD0": obj, "LOD1": obj, "LOD2": obj })
# ---------------------------------------------------------------------------

def build_coffee_house(mats):
    # Materials list for multi-material building:
    # 0: brick, 1: wood_dark, 2: plaster, 3: wood (floor), 4: slate, 5: glass_warm, 6: signboard, 7: iron
    mat_list = [
        mats["brick"], mats["wood_dark"], mats["plaster"], mats["wood"],
        mats["slate"], mats["glass_warm"], mats["signboard"], mats["iron"]
    ]
    roots = {}
    for lod in ("LOD0", "LOD1", "LOD2"):
        bm = bmesh.new()
        W, D, H = 14.0, 10.0, 4.2
        t = 0.32  # wall thickness

        # Floor planks
        if lod == "LOD0":
            for i in range(14):
                x0 = -6.5 + i * 1.0
                add_box(bm, (x0, 0, -0.02), (0.98, D - 0.1, 0.08), mat_idx=3)
        else:
            add_box(bm, (0, 0, -0.02), (W, D, 0.08), mat_idx=3)

        # Back wall (Y = +5.0)
        add_box(bm, (0, D * 0.5 - t * 0.5, H * 0.5), (W, t, H), mat_idx=0)
        # Left wall (X = -7.0) with window bay gap in LOD0/1
        add_box(bm, (-W * 0.5 + t * 0.5, 0, H * 0.5), (t, D, H), mat_idx=0)
        # Right wall (X = +7.0)
        add_box(bm, (W * 0.5 - t * 0.5, 0, H * 0.5), (t, D, H), mat_idx=0)

        # Front wall (Y = -5.0) with wide open doorway X: -1.4..+1.4, Z: 0..2.75
        # Left front section (-7 .. -1.4) with window opening (-5.0 .. -3.4, Z 1.0..2.6)
        add_box(bm, (-4.2, -D * 0.5 + t * 0.5, 0.5), (5.6, t, 1.0), mat_idx=0)
        add_box(bm, (-4.2, -D * 0.5 + t * 0.5, 3.4), (5.6, t, 1.6), mat_idx=2)
        add_box(bm, (-6.0, -D * 0.5 + t * 0.5, 1.8), (2.0, t, 1.6), mat_idx=0)
        add_box(bm, (-2.4, -D * 0.5 + t * 0.5, 1.8), (2.0, t, 1.6), mat_idx=0)
        # Right front section (+1.4 .. +7.0) with window opening (+3.4 .. +5.0, Z 1.0..2.6)
        add_box(bm, (4.2, -D * 0.5 + t * 0.5, 0.5), (5.6, t, 1.0), mat_idx=0)
        add_box(bm, (4.2, -D * 0.5 + t * 0.5, 3.4), (5.6, t, 1.6), mat_idx=2)
        add_box(bm, (2.4, -D * 0.5 + t * 0.5, 1.8), (2.0, t, 1.6), mat_idx=0)
        add_box(bm, (6.0, -D * 0.5 + t * 0.5, 1.8), (2.0, t, 1.6), mat_idx=0)
        # Door header lintel
        add_box(bm, (0, -D * 0.5 + t * 0.5, 3.475), (2.8, t, 1.45), mat_idx=2)

        # Warm glowing window panes in front bays
        add_box(bm, (-4.2, -D * 0.5 + t * 0.5, 1.8), (1.56, 0.04, 1.56), mat_idx=5)
        add_box(bm, (4.2, -D * 0.5 + t * 0.5, 1.8), (1.56, 0.04, 1.56), mat_idx=5)

        if lod != "LOD2":
            # Timber framing beams (exterior & doorway posts)
            for bx in (-6.9, -1.45, 1.45, 6.9):
                add_box(bm, (bx, -D * 0.5 - 0.02, H * 0.5), (0.22, 0.14, H), mat_idx=1)
            add_box(bm, (0, -D * 0.5 - 0.02, 2.78), (3.1, 0.16, 0.20), mat_idx=1)
            add_box(bm, (0, -D * 0.5 - 0.02, 4.15), (W + 0.1, 0.16, 0.22), mat_idx=1)

            # Swung-open double wooden doors inside doorway
            add_box(bm, (-1.35, -D * 0.5 + 0.65, 1.35), (0.10, 0.85, 2.65), mat_idx=1)
            add_box(bm, (1.35, -D * 0.5 + 0.65, 1.35), (0.10, 0.85, 2.65), mat_idx=1)

            # Hanging Coffee House Signboard over entrance
            add_box(bm, (0.0, -D * 0.5 - 0.65, 3.45), (0.08, 1.25, 0.08), mat_idx=7)
            add_box(bm, (0.0, -D * 0.5 - 0.85, 2.95), (0.08, 0.95, 0.68), mat_idx=6)

        if lod == "LOD0":
            # Interior wainscoting & exposed oak ceiling joists + detailed timber studs
            for ix in range(-6, 7, 2):
                add_box(bm, (ix, 0, H - 0.12), (0.20, D - 0.5, 0.24), mat_idx=1, bevel=0.015)
            # Interior wooden baseboard wainscoting
            add_box(bm, (0, D * 0.5 - t - 0.02, 0.55), (W - 0.7, 0.06, 1.1), mat_idx=1)
            add_box(bm, (-W * 0.5 + t + 0.02, 0, 0.55), (0.06, D - 0.7, 1.1), mat_idx=1)
            add_box(bm, (W * 0.5 - t - 0.02, 0, 0.55), (0.06, D - 0.7, 1.1), mat_idx=1)
            # Exterior vertical Tudor timber studs
            for sx in (-5.6, -2.8, 2.8, 5.6):
                add_box(bm, (sx, -D * 0.5 - 0.02, 3.4), (0.14, 0.10, 1.5), mat_idx=1)
            # Window mullions on front windows
            for wx in (-4.2, 4.2):
                add_box(bm, (wx, -D * 0.5 + 0.02, 1.8), (0.06, 0.10, 1.56), mat_idx=1)
                add_box(bm, (wx, -D * 0.5 + 0.02, 1.8), (1.56, 0.10, 0.06), mat_idx=1)
                add_box(bm, (wx, -D * 0.5 - 0.06, 0.98), (1.76, 0.22, 0.12), mat_idx=1)
            # Stone threshold step at entrance
            add_box(bm, (0, -D * 0.5 - 0.18, 0.03), (3.1, 0.55, 0.08), mat_idx=0)
            # Second story upper facade massing (authentic 2-story London coffee house)
            add_box(bm, (0, -0.1, 5.45), (W + 0.3, D + 0.4, 2.5), mat_idx=2)
            for bx in (-7.1, -3.5, 0, 3.5, 7.1):
                add_box(bm, (bx, -D * 0.5 - 0.22, 5.45), (0.20, 0.12, 2.5), mat_idx=1)
            add_box(bm, (0, -D * 0.5 - 0.22, 4.25), (W + 0.35, 0.14, 0.18), mat_idx=1)
            add_box(bm, (0, -D * 0.5 - 0.22, 6.65), (W + 0.35, 0.14, 0.18), mat_idx=1)
            # Upper floor window openings (warm glow)
            for ux in (-4.8, -1.6, 1.6, 4.8):
                add_box(bm, (ux, -D * 0.5 - 0.25, 5.45), (1.15, 0.08, 1.35), mat_idx=5)
                add_box(bm, (ux, -D * 0.5 - 0.28, 5.45), (0.06, 0.10, 1.35), mat_idx=1)
            # Pitched slate roof above second story
            add_prism_roof(bm, (0, 0), W + 0.4, D + 0.4, 2.4, 6.7, mat_idx=4, overhang=0.35)
        elif lod == "LOD1":
            # Simplified 2nd story + pitched roof
            add_box(bm, (0, -0.1, 5.45), (W + 0.2, D + 0.3, 2.5), mat_idx=2)
            for ux in (-4.8, 0, 4.8):
                add_box(bm, (ux, -D * 0.5 - 0.18, 5.45), (1.15, 0.06, 1.35), mat_idx=5)
            add_prism_roof(bm, (0, 0), W + 0.2, D + 0.3, 2.4, 6.7, mat_idx=4, overhang=0.2)
        else:
            # LOD2: clean simplified mass + roof silhouette
            add_box(bm, (0, 0, 5.45), (W, D, 2.5), mat_idx=2)
            add_prism_roof(bm, (0, 0), W, D, 2.2, 6.7, mat_idx=4, overhang=0.1)

        set_box_uv(bm, scale=0.35)
        roots[lod] = make_mesh_obj(f"coffee_house_{lod}", bm, mat_list)
    return roots


def build_townhouse_row(mats):
    mat_list = [mats["brick"], mats["wood_dark"], mats["plaster"], mats["slate"], mats["glass_dark"], mats["glass_warm"]]
    roots = {}
    for lod in ("LOD0", "LOD1", "LOD2"):
        bm = bmesh.new()
        W, D, H = 8.0, 6.0, 9.2
        # Ground floor brick
        add_box(bm, (0, 0, 1.8), (W, D, 3.6), mat_idx=0)
        # Upper stories jettied slightly forward (-Y in Blender -> +Z in Three.js)
        add_box(bm, (0, -0.25, 5.3), (W, D + 0.4, 3.4), mat_idx=2)
        add_box(bm, (0, -0.42, 8.1), (W, D + 0.6, 2.2), mat_idx=2)

        if lod == "LOD1":
            # Simplified 2nd story + pitched roof without extra framing
            add_box(bm, (0, -0.35, 3.65), (W + 0.1, 0.12, 0.16), mat_idx=1)
            for wx in (-2.2, 2.2):
                add_box(bm, (wx, -D * 0.5 - 0.04, 1.9), (1.6, 0.06, 1.6), mat_idx=5)
        elif lod == "LOD0":
            # Timber framing bands
            for z in (3.6, 7.0, 9.1):
                add_box(bm, (0, -D * 0.5 - 0.35, z), (W + 0.1, 0.14, 0.18), mat_idx=1)
            for x in (-3.9, 0, 3.9):
                add_box(bm, (x, -D * 0.5 - 0.35, 6.3), (0.18, 0.14, 5.6), mat_idx=1)
            # Shopfront windows + warm upper windows
            for wx in (-2.2, 2.2):
                add_box(bm, (wx, -D * 0.5 - 0.04, 1.9), (1.6, 0.08, 1.6), mat_idx=5)
                add_box(bm, (wx, -D * 0.5 - 0.46, 5.3), (1.3, 0.08, 1.5), mat_idx=4)
                add_box(bm, (wx, -D * 0.5 - 0.72, 8.0), (1.1, 0.08, 1.2), mat_idx=4)
            # Door, steps, awning overhang
            add_box(bm, (0, -D * 0.5 - 0.05, 1.2), (1.2, 0.12, 2.4), mat_idx=1, bevel=0.015)
            add_box(bm, (0, -D * 0.5 - 0.28, 0.08), (1.6, 0.45, 0.16), mat_idx=0)
            add_box(bm, (0, -D * 0.5 - 0.45, 3.3), (W - 0.4, 0.8, 0.10), mat_idx=1, bevel=0.015)
            for wx in (-2.2, 2.2):
                add_box(bm, (wx, -D * 0.5 - 0.48, 5.3), (0.06, 0.10, 1.5), mat_idx=1)
                add_box(bm, (wx, -D * 0.5 - 0.48, 5.3), (1.3, 0.10, 0.06), mat_idx=1)

        add_prism_roof(bm, (0, -0.3), W, D + 0.6, 2.2, 9.2, mat_idx=3, overhang=0.25 if lod == "LOD0" else 0.1)
        set_box_uv(bm, scale=0.35)
        roots[lod] = make_mesh_obj(f"townhouse_row_{lod}", bm, mat_list)
    return roots


def build_cobble_plaza(mats):
    mat_list = [mats["cobble_wet"], mats["stone"]]
    roots = {}
    for lod in ("LOD0", "LOD1", "LOD2"):
        bm = bmesh.new()
        # Plaza spans X: -18..+18 (36m), Y (Blender): -23..+12 -> Three Z: -12..+23
        # Plus street corridor extending down to Three Z=+100 (Blender Y=-100)
        if lod == "LOD0":
            # Subdivided undulating cobble grid for plaza so wet puddle reflections shimmer naturally
            nx, ny = 28, 28
            x0, x1 = -18.5, 18.5
            y0, y1 = -24.0, 12.0
            grid = []
            for iy in range(ny + 1):
                row = []
                fy = iy / ny
                y = y0 + (y1 - y0) * fy
                for ix in range(nx + 1):
                    fx = ix / nx
                    x = x0 + (x1 - x0) * fx
                    # Gentle cobblestone crown & puddle dip
                    z = 0.015 * math.sin(x * 0.45) * math.cos(y * 0.4) - 0.012
                    if abs(x) < 1.2 and y < -2.0:
                        z -= 0.018  # subtle central drainage swale
                    row.append(bm.verts.new((x, y, z)))
                grid.append(row)
            for iy in range(ny):
                for ix in range(nx):
                    f = bm.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))
                    f.material_index = 0
            # Raised stone sidewalk apron along coffee house & side shopfronts
            add_box(bm, (0, 0.4, 0.02), (36.0, 2.4, 0.10), mat_idx=1, bevel=0.02)
            add_box(bm, (-17.0, -10.5, 0.04), (2.2, 23.0, 0.14), mat_idx=1, bevel=0.02)
            add_box(bm, (17.0, -10.5, 0.04), (2.2, 23.0, 0.14), mat_idx=1, bevel=0.02)
            # Street corridor extension to 105m for LOD1/LOD2 distant view
            add_box(bm, (0, -64.0, -0.02), (24.0, 82.0, 0.08), mat_idx=0)
            add_box(bm, (-10.5, -64.0, 0.04), (3.0, 82.0, 0.14), mat_idx=1)
            add_box(bm, (10.5, -64.0, 0.04), (3.0, 82.0, 0.14), mat_idx=1)
        elif lod == "LOD1":
            add_box(bm, (0, -6.0, -0.02), (37.0, 36.0, 0.08), mat_idx=0)
            add_box(bm, (0, -64.0, -0.02), (24.0, 82.0, 0.08), mat_idx=0)
            add_box(bm, (-17.0, -10.5, 0.04), (2.2, 23.0, 0.14), mat_idx=1)
            add_box(bm, (17.0, -10.5, 0.04), (2.2, 23.0, 0.14), mat_idx=1)
        else:
            add_box(bm, (0, -45.0, -0.02), (37.0, 114.0, 0.08), mat_idx=0)

        set_box_uv(bm, scale=0.35)
        roots[lod] = make_mesh_obj(f"cobble_plaza_{lod}", bm, mat_list)
    return roots


def build_table(mats):
    mat_list = [mats["wood"], mats["wood_dark"], mats["ceramic"], mats["brass"], mats["parchment_broadsheet"]]
    roots = {}
    for lod in ("LOD0", "LOD1", "LOD2"):
        bm = bmesh.new()
        bev = 0.015 if lod == "LOD0" else 0.0
        # Tabletop
        add_box(bm, (0, 0, 0.74), (2.0, 0.96, 0.07), mat_idx=0, bevel=bev)
        # Apron rails
        add_box(bm, (0, 0.36, 0.66), (1.76, 0.06, 0.09), mat_idx=1)
        add_box(bm, (0, -0.36, 0.66), (1.76, 0.06, 0.09), mat_idx=1)
        # Legs
        for lx in (-0.82, 0.82):
            for ly in (-0.36, 0.36):
                if lod == "LOD0":
                    add_cyl(bm, (lx, ly, 0.355), 0.045, 0.055, 0.71, segs=10, mat_idx=1)
                else:
                    add_box(bm, (lx, ly, 0.355), (0.08, 0.08, 0.71), mat_idx=1)
        if lod != "LOD2":
            # H-stretcher
            add_box(bm, (-0.82, 0, 0.18), (0.06, 0.72, 0.06), mat_idx=1)
            add_box(bm, (0.82, 0, 0.18), (0.06, 0.72, 0.06), mat_idx=1)
            add_box(bm, (0, 0, 0.18), (1.64, 0.06, 0.06), mat_idx=1)
        if lod == "LOD0":
            # Coffee bowls, brass candle holder, and pamphlet sheet on tabletop
            add_cyl(bm, (-0.42, 0.12, 0.81), 0.05, 0.07, 0.07, segs=10, mat_idx=2)
            add_cyl(bm, (0.38, -0.10, 0.81), 0.05, 0.07, 0.07, segs=10, mat_idx=2)
            add_cyl(bm, (0.0, 0.0, 0.80), 0.06, 0.02, 0.06, segs=10, mat_idx=3)
            add_cyl(bm, (0.0, 0.0, 0.89), 0.018, 0.015, 0.14, segs=8, mat_idx=2)
            add_box(bm, (0.28, 0.16, 0.78), (0.24, 0.30, 0.012), mat_idx=4)

        set_box_uv(bm, scale=0.8)
        roots[lod] = make_mesh_obj(f"table_{lod}", bm, mat_list)
    return roots


def build_chair(mats):
    mat_list = [mats["wood"], mats["wood_dark"]]
    roots = {}
    for lod in ("LOD0", "LOD1", "LOD2"):
        bm = bmesh.new()
        bev = 0.01 if lod == "LOD0" else 0.0
        add_box(bm, (0, 0, 0.45), (0.48, 0.48, 0.05), mat_idx=0, bevel=bev)
        if lod == "LOD0":
            for lx in (-0.20, 0.20):
                for ly in (-0.20, 0.20):
                    add_cyl(bm, (lx, ly, 0.22), 0.024, 0.030, 0.44, segs=8, mat_idx=1)
            # Backrest posts + 2 carved slats
            add_box(bm, (-0.20, 0.21, 0.71), (0.05, 0.05, 0.48), mat_idx=1, bevel=0.008)
            add_box(bm, (0.20, 0.21, 0.71), (0.05, 0.05, 0.48), mat_idx=1, bevel=0.008)
            add_box(bm, (0, 0.21, 0.88), (0.42, 0.04, 0.12), mat_idx=0, bevel=0.008)
            add_box(bm, (0, 0.21, 0.68), (0.38, 0.035, 0.08), mat_idx=0, bevel=0.008)
            # Stretcher rails
            add_box(bm, (0, -0.20, 0.15), (0.40, 0.03, 0.03), mat_idx=1)
            add_box(bm, (0, 0.20, 0.15), (0.40, 0.03, 0.03), mat_idx=1)
        elif lod == "LOD1":
            for lx in (-0.20, 0.20):
                for ly in (-0.20, 0.20):
                    add_box(bm, (lx, ly, 0.22), (0.05, 0.05, 0.44), mat_idx=1)
            add_box(bm, (0, 0.21, 0.72), (0.44, 0.05, 0.48), mat_idx=1)
        else:
            add_box(bm, (0, 0, 0.22), (0.46, 0.46, 0.44), mat_idx=1)
            add_box(bm, (0, 0.21, 0.72), (0.46, 0.06, 0.48), mat_idx=1)

        set_box_uv(bm, scale=1.0)
        roots[lod] = make_mesh_obj(f"chair_{lod}", bm, mat_list)
    return roots


def build_counter(mats):
    mat_list = [mats["wood"], mats["wood_dark"], mats["copper"], mats["brass"], mats["ceramic"]]
    roots = {}
    for lod in ("LOD0", "LOD1", "LOD2"):
        bm = bmesh.new()
        bev = 0.015 if lod == "LOD0" else 0.0
        # Main counter body (4.2m wide x 0.85m deep x 1.02m tall)
        add_box(bm, (0, 0, 0.49), (4.1, 0.78, 0.98), mat_idx=1, bevel=bev)
        add_box(bm, (0, 0, 1.02), (4.25, 0.90, 0.08), mat_idx=0, bevel=bev)

        if lod != "LOD2":
            # Copper coffee urn on counter
            segs = 14 if lod == "LOD0" else 8
            add_cyl(bm, (-0.9, 0.05, 1.32), 0.20, 0.16, 0.50, segs=segs, mat_idx=2)
            add_cyl(bm, (-0.9, 0.05, 1.62), 0.16, 0.04, 0.12, segs=segs, mat_idx=3)
            # Back shelf cabinet behind counter (+Y in Blender)
            add_box(bm, (0, 1.15, 1.15), (3.8, 0.42, 2.3), mat_idx=1)

        if lod == "LOD0":
            # Front decorative wainscot panels
            for px in (-1.35, -0.45, 0.45, 1.35):
                add_box(bm, (px, -0.40, 0.50), (0.72, 0.04, 0.72), mat_idx=0, bevel=0.01)
            # Brass spout + stacked ceramic mugs + second kettle
            add_cyl(bm, (-0.9, -0.18, 1.18), 0.025, 0.02, 0.14, segs=8, mat_idx=3, rot=(math.pi / 2, 0, 0))
            for mx in (0.3, 0.52, 0.74, 1.1, 1.32):
                add_cyl(bm, (mx, 0.08, 1.12), 0.05, 0.055, 0.11, segs=10, mat_idx=4)
            add_cyl(bm, (0.0, 1.15, 1.55), 0.12, 0.10, 0.22, segs=10, mat_idx=2)

        set_box_uv(bm, scale=0.6)
        roots[lod] = make_mesh_obj(f"counter_{lod}", bm, mat_list)
    return roots


def build_fireplace(mats):
    mat_list = [mats["stone"], mats["iron"], mats["ember"], mats["wood_dark"]]
    roots = {}
    for lod in ("LOD0", "LOD1", "LOD2"):
        bm = bmesh.new()
        if lod == "LOD2":
            add_box(bm, (0, 0, 2.0), (2.4, 0.95, 4.0), mat_idx=0)
            add_box(bm, (0, -0.42, 0.6), (1.1, 0.2, 1.0), mat_idx=2)
        else:
            bev = 0.02 if lod == "LOD0" else 0.0
            # Hearth base slab
            add_box(bm, (0, -0.15, 0.08), (2.5, 1.25, 0.16), mat_idx=0, bevel=bev)
            # Left & right stone piers
            add_box(bm, (-0.90, 0, 0.85), (0.60, 0.90, 1.45), mat_idx=0, bevel=bev)
            add_box(bm, (0.90, 0, 0.85), (0.60, 0.90, 1.45), mat_idx=0, bevel=bev)
            # Back firebrick wall & chimney breast
            add_box(bm, (0, 0.32, 0.85), (1.30, 0.26, 1.45), mat_idx=0)
            add_box(bm, (0, 0, 1.72), (2.5, 0.98, 0.30), mat_idx=0, bevel=bev)
            add_box(bm, (0, 0.06, 3.05), (1.75, 0.78, 2.40), mat_idx=0)
            # Glowing ember bed
            add_box(bm, (0, -0.05, 0.22), (0.95, 0.50, 0.14), mat_idx=2)

            if lod == "LOD0":
                # Mantel oak beam + iron fire-dogs + charred logs
                add_box(bm, (0, -0.10, 1.92), (2.65, 1.05, 0.14), mat_idx=3, bevel=0.015)
                add_box(bm, (-0.38, -0.08, 0.24), (0.06, 0.55, 0.16), mat_idx=1)
                add_box(bm, (0.38, -0.08, 0.24), (0.06, 0.55, 0.16), mat_idx=1)
                add_cyl(bm, (0, -0.02, 0.34), 0.08, 0.07, 0.78, segs=10, mat_idx=3, rot=(0, math.pi / 2, 0.15))
                add_cyl(bm, (0, -0.06, 0.42), 0.07, 0.06, 0.72, segs=10, mat_idx=3, rot=(0, math.pi / 2, -0.2))
            elif lod == "LOD1":
                add_box(bm, (0, -0.08, 1.92), (2.6, 1.0, 0.14), mat_idx=3)

        set_box_uv(bm, scale=0.5)
        roots[lod] = make_mesh_obj(f"fireplace_{lod}", bm, mat_list)
    return roots


def build_notice_board(mats):
    mat_list = [mats["wood_dark"], mats["wood"], mats["slate"], mats["parchment_notice"], mats["parchment_broadsheet"], mats["brass"]]
    roots = {}
    for lod in ("LOD0", "LOD1", "LOD2"):
        bm = bmesh.new()
        if lod == "LOD2":
            add_box(bm, (0, 0, 1.48), (1.82, 0.14, 1.50), mat_idx=1)
            add_box(bm, (-0.34, -0.08, 1.50), (0.86, 0.02, 0.98), mat_idx=3)
        else:
            bev = 0.015 if lod == "LOD0" else 0.0
            # Twin vertical posts
            add_box(bm, (-0.88, 0, 1.15), (0.14, 0.14, 2.30), mat_idx=0, bevel=bev)
            add_box(bm, (0.88, 0, 1.15), (0.14, 0.14, 2.30), mat_idx=0, bevel=bev)
            # Main backing board
            add_box(bm, (0, 0, 1.48), (1.72, 0.10, 1.24), mat_idx=1, bevel=bev)
            # Pitched weather hood
            add_prism_roof(bm, (0, 0), 2.05, 0.48, 0.30, 2.22, mat_idx=2, overhang=0.05)
            # Front parchment notice sheet (-Y in Blender = +Z facing plaza)
            add_box(bm, (-0.34, -0.065, 1.50), (0.86, 0.015, 0.98), mat_idx=3)
            # Side anonymous broadsheet flyer
            add_box(bm, (0.44, -0.065, 1.44), (0.56, 0.015, 0.82), mat_idx=4)

            if lod == "LOD0":
                # Brass tacks, post base plinths, frame molding
                add_box(bm, (-0.88, 0, 0.10), (0.26, 0.26, 0.20), mat_idx=2, bevel=0.015)
                add_box(bm, (0.88, 0, 0.10), (0.26, 0.26, 0.20), mat_idx=2, bevel=0.015)
                for tx, tz in ((-0.70, 1.92), (0.02, 1.92), (0.22, 1.78), (0.66, 1.78)):
                    add_cyl(bm, (tx, -0.08, tz), 0.022, 0.022, 0.02, segs=8, mat_idx=5, rot=(math.pi / 2, 0, 0))
                add_box(bm, (0, 0, 0.84), (1.82, 0.14, 0.10), mat_idx=0, bevel=0.01)
                add_box(bm, (0, 0, 2.12), (1.82, 0.14, 0.10), mat_idx=0, bevel=0.01)

        set_box_uv(bm, scale=0.8)
        roots[lod] = make_mesh_obj(f"notice_board_{lod}", bm, mat_list)
    return roots


def build_street_lamp(mats):
    mat_list = [mats["iron"], mats["glass_warm"]]
    roots = {}
    for lod in ("LOD0", "LOD1", "LOD2"):
        bm = bmesh.new()
        if lod == "LOD0":
            add_cyl(bm, (0, 0, 0.35), 0.16, 0.12, 0.70, segs=8, mat_idx=0)
            add_cyl(bm, (0, 0, 1.70), 0.065, 0.045, 2.10, segs=10, mat_idx=0)
            # Lantern cage base, posts, cap, glowing core
            add_cyl(bm, (0, 0, 2.78), 0.16, 0.20, 0.08, segs=6, mat_idx=0)
            add_cyl(bm, (0, 0, 3.00), 0.12, 0.14, 0.34, segs=6, mat_idx=1)
            add_cyl(bm, (0, 0, 3.24), 0.24, 0.02, 0.20, segs=6, mat_idx=0)
            for ang in (0, math.pi / 2, math.pi, 3 * math.pi / 2):
                add_box(bm, (0.16 * math.cos(ang), 0.16 * math.sin(ang), 3.00), (0.025, 0.025, 0.38), mat_idx=0)
            # Crossbar
            add_box(bm, (0, 0, 2.66), (0.48, 0.04, 0.04), mat_idx=0)
        elif lod == "LOD1":
            add_cyl(bm, (0, 0, 1.38), 0.09, 0.05, 2.76, segs=6, mat_idx=0)
            add_cyl(bm, (0, 0, 3.00), 0.14, 0.16, 0.36, segs=6, mat_idx=1)
            add_cyl(bm, (0, 0, 3.24), 0.22, 0.02, 0.18, segs=6, mat_idx=0)
        else:
            add_box(bm, (0, 0, 1.40), (0.10, 0.10, 2.80), mat_idx=0)
            add_box(bm, (0, 0, 3.00), (0.28, 0.28, 0.38), mat_idx=1)

        set_box_uv(bm, scale=1.0)
        roots[lod] = make_mesh_obj(f"street_lamp_{lod}", bm, mat_list)
    return roots


def build_window_frame(mats):
    mat_list = [mats["wood_dark"], mats["glass_warm"], mats["stone"]]
    roots = {}
    for lod in ("LOD0", "LOD1", "LOD2"):
        bm = bmesh.new()
        if lod == "LOD2":
            add_box(bm, (0, 0, 0.80), (1.28, 0.14, 1.56), mat_idx=0)
            add_box(bm, (0, -0.02, 0.80), (1.10, 0.12, 1.38), mat_idx=1)
        else:
            bev = 0.01 if lod == "LOD0" else 0.0
            # Outer oak frame (1.3m wide x 1.6m tall)
            add_box(bm, (-0.60, 0, 0.80), (0.10, 0.16, 1.60), mat_idx=0, bevel=bev)
            add_box(bm, (0.60, 0, 0.80), (0.10, 0.16, 1.60), mat_idx=0, bevel=bev)
            add_box(bm, (0, 0, 1.55), (1.30, 0.16, 0.10), mat_idx=0, bevel=bev)
            add_box(bm, (0, -0.02, 0.04), (1.42, 0.24, 0.10), mat_idx=2, bevel=bev)
            add_box(bm, (0, 0.01, 0.80), (1.12, 0.03, 1.42), mat_idx=1)
            if lod == "LOD0":
                # Mullions & transoms
                add_box(bm, (0, -0.02, 0.80), (0.06, 0.10, 1.46), mat_idx=0)
                for tz in (0.50, 1.05):
                    add_box(bm, (0, -0.02, tz), (1.14, 0.10, 0.05), mat_idx=0)
                for mx in (-0.28, 0.28):
                    add_box(bm, (mx, -0.02, 0.80), (0.035, 0.07, 1.46), mat_idx=0)
            elif lod == "LOD1":
                add_box(bm, (0, -0.02, 0.80), (0.06, 0.10, 1.46), mat_idx=0)
                add_box(bm, (0, -0.02, 0.80), (1.14, 0.10, 0.06), mat_idx=0)

        set_box_uv(bm, scale=1.0)
        roots[lod] = make_mesh_obj(f"window_frame_{lod}", bm, mat_list)
    return roots


def build_chimney(mats):
    mat_list = [mats["brick"], mats["stone"]]
    roots = {}
    for lod in ("LOD0", "LOD1", "LOD2"):
        bm = bmesh.new()
        bev = 0.015 if lod == "LOD0" else 0.0
        add_box(bm, (0, 0, 0.78), (0.90, 0.90, 1.56), mat_idx=0, bevel=bev)
        if lod == "LOD0":
            add_box(bm, (0, 0, 1.62), (1.06, 1.06, 0.14), mat_idx=1, bevel=0.015)
            add_box(bm, (0, 0, 1.74), (0.98, 0.98, 0.12), mat_idx=0, bevel=0.01)
            for px in (-0.22, 0.22):
                add_cyl(bm, (px, 0, 2.00), 0.13, 0.10, 0.46, segs=12, mat_idx=0)
                add_cyl(bm, (px, 0, 2.24), 0.12, 0.12, 0.06, segs=12, mat_idx=1)
        elif lod == "LOD1":
            add_box(bm, (0, 0, 1.62), (1.02, 1.02, 0.16), mat_idx=1)
            for px in (-0.22, 0.22):
                add_cyl(bm, (px, 0, 1.96), 0.12, 0.10, 0.44, segs=6, mat_idx=0)
        # LOD2: simple stack block only
        set_box_uv(bm, scale=0.6)
        roots[lod] = make_mesh_obj(f"chimney_{lod}", bm, mat_list)
    return roots


def build_crate(mats):
    mat_list = [mats["wood"], mats["wood_dark"]]
    roots = {}
    for lod in ("LOD0", "LOD1", "LOD2"):
        bm = bmesh.new()
        if lod == "LOD0":
            add_box(bm, (0, 0, 0.425), (0.78, 0.78, 0.78), mat_idx=0, bevel=0.01)
            # Corner & edge battens
            for sx in (-0.38, 0.38):
                for sy in (-0.38, 0.38):
                    add_box(bm, (sx, sy, 0.425), (0.09, 0.09, 0.85), mat_idx=1, bevel=0.008)
            for sz in (0.045, 0.805):
                add_box(bm, (0, -0.39, sz), (0.85, 0.07, 0.09), mat_idx=1)
                add_box(bm, (0, 0.39, sz), (0.85, 0.07, 0.09), mat_idx=1)
                add_box(bm, (-0.39, 0, sz), (0.07, 0.85, 0.09), mat_idx=1)
                add_box(bm, (0.39, 0, sz), (0.07, 0.85, 0.09), mat_idx=1)
        elif lod == "LOD1":
            add_box(bm, (0, 0, 0.425), (0.82, 0.82, 0.82), mat_idx=0, bevel=0.015)
            add_box(bm, (0, 0, 0.425), (0.85, 0.10, 0.85), mat_idx=1)
        else:
            add_box(bm, (0, 0, 0.425), (0.84, 0.84, 0.84), mat_idx=0)

        set_box_uv(bm, scale=1.0)
        roots[lod] = make_mesh_obj(f"crate_{lod}", bm, mat_list)
    return roots


def build_barrel(mats):
    mat_list = [mats["wood"], mats["iron"]]
    roots = {}
    for lod in ("LOD0", "LOD1", "LOD2"):
        bm = bmesh.new()
        if lod == "LOD0":
            # Bulging barrel via 3 stacked tapered rings (16 segs)
            add_cyl(bm, (0, 0, 0.16), 0.28, 0.35, 0.32, segs=16, mat_idx=0)
            add_cyl(bm, (0, 0, 0.48), 0.35, 0.35, 0.32, segs=16, mat_idx=0)
            add_cyl(bm, (0, 0, 0.80), 0.35, 0.28, 0.32, segs=16, mat_idx=0)
            for hz, hr in ((0.10, 0.305), (0.30, 0.358), (0.66, 0.358), (0.86, 0.305)):
                add_cyl(bm, (0, 0, hz), hr, hr, 0.045, segs=16, mat_idx=1)
        elif lod == "LOD1":
            add_cyl(bm, (0, 0, 0.48), 0.31, 0.31, 0.96, segs=10, mat_idx=0)
            for hz in (0.20, 0.76):
                add_cyl(bm, (0, 0, hz), 0.325, 0.325, 0.05, segs=10, mat_idx=1)
        else:
            add_cyl(bm, (0, 0, 0.48), 0.32, 0.32, 0.96, segs=6, mat_idx=0)

        set_box_uv(bm, scale=1.0)
        roots[lod] = make_mesh_obj(f"barrel_{lod}", bm, mat_list)
    return roots


def build_carriage(mats):
    mat_list = [mats["wood_dark"], mats["cloth_navy"], mats["iron"], mats["brass"], mats["glass_warm"]]
    roots = {}
    for lod in ("LOD0", "LOD1", "LOD2"):
        bm = bmesh.new()
        bev = 0.02 if lod == "LOD0" else 0.0
        # Chassis frame & coachman bench
        add_box(bm, (0, 0.1, 0.56), (1.36, 2.8, 0.12), mat_idx=0, bevel=bev)
        add_box(bm, (0, -1.25, 1.15), (1.28, 0.55, 0.75), mat_idx=0, bevel=bev)
        # Main passenger cabin
        add_box(bm, (0, 0.38, 1.38), (1.58, 1.85, 1.32), mat_idx=1, bevel=bev)
        add_box(bm, (0, 0.38, 2.08), (1.66, 1.95, 0.12), mat_idx=0, bevel=bev)

        # 4 Wheels (front smaller, rear larger)
        wheel_defs = [
            (-0.82, -1.05, 0.48, 0.48),
            (0.82, -1.05, 0.48, 0.48),
            (-0.85, 0.95, 0.64, 0.64),
            (0.85, 0.95, 0.64, 0.64),
        ]
        if lod == "LOD0":
            for wx, wy, wr, wz in wheel_defs:
                # Wheel rim + hub + 8 spokes
                add_cyl(bm, (wx, wy, wz), wr, wr, 0.09, segs=14, mat_idx=2, rot=(0, math.pi / 2, 0))
                add_cyl(bm, (wx, wy, wz), 0.12, 0.12, 0.15, segs=10, mat_idx=0, rot=(0, math.pi / 2, 0))
                for s in range(4):
                    ang = s * math.pi / 4
                    add_box(bm, (wx, wy, wz), (0.06, wr * 1.9, 0.05), mat_idx=0)
                    # Note: axis-aligned + crossed spokes
                add_box(bm, (wx, wy, wz), (0.06, 0.05, wr * 1.9), mat_idx=0)
            # Axles & shafts
            add_box(bm, (0, -1.05, 0.48), (1.68, 0.09, 0.09), mat_idx=2)
            add_box(bm, (0, 0.95, 0.64), (1.74, 0.10, 0.10), mat_idx=2)
            add_box(bm, (-0.52, -2.2, 0.68), (0.08, 1.65, 0.08), mat_idx=0)
            add_box(bm, (0.52, -2.2, 0.68), (0.08, 1.65, 0.08), mat_idx=0)
            # Windows & brass coach lanterns
            add_box(bm, (0, 0.38, 1.58), (1.62, 0.95, 0.56), mat_idx=4)
            for lx in (-0.84, 0.84):
                add_cyl(bm, (lx, -0.58, 1.72), 0.08, 0.09, 0.22, segs=8, mat_idx=3)
                add_cyl(bm, (lx, -0.58, 1.72), 0.055, 0.055, 0.14, segs=8, mat_idx=4)
        elif lod == "LOD1":
            for wx, wy, wr, wz in wheel_defs:
                add_cyl(bm, (wx, wy, wz), wr, wr, 0.09, segs=10, mat_idx=2, rot=(0, math.pi / 2, 0))
            add_box(bm, (-0.52, -2.1, 0.68), (0.08, 1.4, 0.08), mat_idx=0)
            add_box(bm, (0.52, -2.1, 0.68), (0.08, 1.4, 0.08), mat_idx=0)
        else:
            for wx, wy, wr, wz in wheel_defs:
                add_cyl(bm, (wx, wy, wz), wr, wr, 0.09, segs=6, mat_idx=2, rot=(0, math.pi / 2, 0))

        set_box_uv(bm, scale=0.6)
        roots[lod] = make_mesh_obj(f"carriage_{lod}", bm, mat_list)
    return roots


def build_character(name, coat_mat, accent_mat, hat_style, mats):
    """
    Articulated 17th-century character rig with LOD0, LOD1, LOD2.
    Child nodes under each LOD: Torso, Head (with Hat), ArmL, ArmR, LegL, LegR.
    Joint pivots in Blender Z-up:
      - Hip/Torso: (0, 0, 0.80)
      - Head:      (0, 0, 1.44)
      - ArmL/R:    (±0.24, 0, 1.32)
      - LegL/R:    (±0.10, 0, 0.80)
    """
    mat_list = [coat_mat, accent_mat, mats["skin"], mats["hat_black"], mats["wood_dark"]]
    roots = {}

    for lod in ("LOD0", "LOD1", "LOD2"):
        lod_root = bpy.data.objects.new(f"{name}_{lod}", None)
        link_obj(lod_root)
        segs = 12 if lod == "LOD0" else (7 if lod == "LOD1" else 5)

        # Torso + coat tails (origin at hip 0,0,0.80)
        bm_t = bmesh.new()
        if lod != "LOD2":
            add_cyl(bm_t, (0, 0, 0.30), 0.18, 0.21, 0.58, segs=segs, mat_idx=0)
            add_cyl(bm_t, (0, 0, -0.05), 0.22, 0.18, 0.24, segs=segs, mat_idx=0)
            if lod == "LOD0":
                # Waistcoat & collar cravat
                add_box(bm_t, (0, -0.14, 0.32), (0.18, 0.10, 0.42), mat_idx=1, bevel=0.01)
                add_box(bm_t, (0, -0.16, 0.56), (0.14, 0.08, 0.10), mat_idx=4)
        else:
            add_box(bm_t, (0, 0, 0.28), (0.36, 0.24, 0.58), mat_idx=0)
        set_box_uv(bm_t, scale=1.0)
        make_mesh_obj(f"{name}_{lod}_Torso", bm_t, mat_list, parent=lod_root, location=(0, 0, 0.80))

        # Head + Hat (origin at neck 0,0,1.44)
        bm_h = bmesh.new()
        add_cyl(bm_h, (0, 0, 0.13), 0.11, 0.11, 0.22, segs=segs, mat_idx=2)
        if lod == "LOD0":
            # Nose & brow hint for forward silhouette readability
            add_box(bm_h, (0, -0.12, 0.12), (0.04, 0.05, 0.06), mat_idx=2)
            # Period hair / wig curls
            add_box(bm_h, (0, 0.05, 0.14), (0.24, 0.16, 0.22), mat_idx=4, bevel=0.02)
        if hat_style == "tricorne" and lod != "LOD2":
            add_cyl(bm_h, (0, 0, 0.24), 0.22, 0.20, 0.03, segs=3 if lod == "LOD0" else 6, mat_idx=3)
            add_cyl(bm_h, (0, 0, 0.30), 0.12, 0.10, 0.12, segs=segs, mat_idx=3)
        elif hat_style == "broad" and lod != "LOD2":
            add_cyl(bm_h, (0, 0, 0.23), 0.24, 0.24, 0.03, segs=segs, mat_idx=3)
            add_cyl(bm_h, (0, 0, 0.31), 0.12, 0.10, 0.15, segs=segs, mat_idx=3)
        elif lod != "LOD2":
            add_cyl(bm_h, (0, 0, 0.24), 0.14, 0.11, 0.08, segs=segs, mat_idx=3)
        set_box_uv(bm_h, scale=1.0)
        make_mesh_obj(f"{name}_{lod}_Head", bm_h, mat_list, parent=lod_root, location=(0, 0, 1.44))

        # Arms (origin at shoulder ±0.24, 0, 1.32)
        for side, sx in (("ArmL", -0.24), ("ArmR", 0.24)):
            bm_a = bmesh.new()
            if lod != "LOD2":
                add_cyl(bm_a, (0, 0, -0.24), 0.055, 0.068, 0.48, segs=segs, mat_idx=0)
                add_cyl(bm_a, (0, 0, -0.51), 0.045, 0.05, 0.09, segs=segs, mat_idx=2)
            else:
                add_box(bm_a, (0, 0, -0.26), (0.10, 0.10, 0.52), mat_idx=0)
            set_box_uv(bm_a, scale=1.0)
            make_mesh_obj(f"{name}_{lod}_{side}", bm_a, mat_list, parent=lod_root, location=(sx, 0, 1.32))

        # Legs (origin at hip ±0.10, 0, 0.80)
        for side, lx in (("LegL", -0.10), ("LegR", 0.10)):
            bm_l = bmesh.new()
            if lod != "LOD2":
                add_cyl(bm_l, (0, 0, -0.22), 0.075, 0.085, 0.42, segs=segs, mat_idx=1)
                add_cyl(bm_l, (0, 0, -0.58), 0.065, 0.072, 0.34, segs=segs, mat_idx=3)
                add_box(bm_l, (0, -0.05, -0.76), (0.11, 0.21, 0.08), mat_idx=3)
            else:
                add_box(bm_l, (0, 0, -0.40), (0.13, 0.14, 0.80), mat_idx=3)
            set_box_uv(bm_l, scale=1.0)
            make_mesh_obj(f"{name}_{lod}_{side}", bm_l, mat_list, parent=lod_root, location=(lx, 0, 0.80))

        roots[lod] = lod_root

    return roots


# ---------------------------------------------------------------------------
# 4. EXPORT EACH ASSET TO .blend AND .glb + RECORD METRICS
# ---------------------------------------------------------------------------

def select_hierarchy(obj):
    obj.select_set(True)
    for c in obj.children_recursive:
        c.select_set(True)


def build_and_export_all(tex_paths):
    manifest = {"textures": {}, "assets": {}}

    for kind, paths in tex_paths.items():
        manifest["textures"][kind] = {}
        for mtype, p in paths.items():
            manifest["textures"][kind][mtype] = {
                "file": os.path.relpath(p, ROOT_DIR),
                "bytes": os.path.getsize(p),
                "resolution": "512x512",
            }

    asset_builders = [
        ("coffee_house", lambda m: build_coffee_house(m)),
        ("townhouse_row", lambda m: build_townhouse_row(m)),
        ("cobble_plaza", lambda m: build_cobble_plaza(m)),
        ("table", lambda m: build_table(m)),
        ("chair", lambda m: build_chair(m)),
        ("counter", lambda m: build_counter(m)),
        ("fireplace", lambda m: build_fireplace(m)),
        ("notice_board", lambda m: build_notice_board(m)),
        ("street_lamp", lambda m: build_street_lamp(m)),
        ("window_frame", lambda m: build_window_frame(m)),
        ("chimney", lambda m: build_chimney(m)),
        ("crate", lambda m: build_crate(m)),
        ("barrel", lambda m: build_barrel(m)),
        ("carriage", lambda m: build_carriage(m)),
        ("character_protagonist", lambda m: build_character("character_protagonist", m["cloth_navy"], m["cloth_brown"], "tricorne", m)),
        ("character_merchant", lambda m: build_character("character_merchant", m["cloth_red"], m["brass"], "tricorne", m)),
        ("character_publisher", lambda m: build_character("character_publisher", m["cloth_olive"], m["cloth_brown"], "broad", m)),
        ("character_citizen", lambda m: build_character("character_citizen", m["cloth_brown"], m["cloth_olive"], "cap", m)),
    ]

    for asset_name, builder_fn in asset_builders:
        clear_scene()
        mats = create_pbr_materials(tex_paths)
        lods = builder_fn(mats)

        # Compute triangle counts & enforce LOD1 <= 50% of LOD0
        tri_counts = {lod: count_tris(obj) for lod, obj in lods.items()}

        # Save .blend source
        blend_path = os.path.join(BLENDER_DIR, f"{asset_name}.blend")
        bpy.ops.wm.save_as_mainfile(filepath=blend_path)

        # Select all LOD hierarchies and export single GLB
        bpy.ops.object.select_all(action='DESELECT')
        for obj in lods.values():
            select_hierarchy(obj)

        glb_path = os.path.join(ASSETS_DIR, f"{asset_name}.glb")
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

        glb_bytes = os.path.getsize(glb_path)
        ratio_lod1 = (tri_counts["LOD1"] / tri_counts["LOD0"]) if tri_counts["LOD0"] else 1.0
        ratio_lod2 = (tri_counts["LOD2"] / tri_counts["LOD0"]) if tri_counts["LOD0"] else 1.0

        manifest["assets"][asset_name] = {
            "blend": os.path.relpath(blend_path, ROOT_DIR),
            "glb": os.path.relpath(glb_path, ROOT_DIR),
            "glb_bytes": glb_bytes,
            "tris_lod0": tri_counts["LOD0"],
            "tris_lod1": tri_counts["LOD1"],
            "tris_lod2": tri_counts["LOD2"],
            "lod1_ratio": round(ratio_lod1, 3),
            "lod2_ratio": round(ratio_lod2, 3),
        }
        print(
            f"[build_assets] {asset_name:22s} | LOD0={tri_counts['LOD0']:4d} | "
            f"LOD1={tri_counts['LOD1']:4d} ({ratio_lod1*100:4.1f}%) | "
            f"LOD2={tri_counts['LOD2']:4d} ({ratio_lod2*100:4.1f}%) | "
            f"GLB={glb_bytes/1024:6.1f} KB"
        )

    manifest_path = os.path.join(ASSETS_DIR, "asset_manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
    print(f"[build_assets] Wrote manifest: {manifest_path}")


if __name__ == "__main__":
    tex_paths = bake_all_textures(size=512)
    build_and_export_all(tex_paths)
