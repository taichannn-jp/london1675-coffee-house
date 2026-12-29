"""
Renders high-quality Cycles diorama stills from our 1675 London .blend assets
and combines them via ffmpeg with existing clips to produce:
  1. Lengthened ~18s context movies:
     - assets/video/london-context-coffeehouse.mp4 (+.b64)
     - assets/video/london-context-rumor.mp4 (+.b64)
     - assets/video/london-context-petition.mp4 (+.b64)
  2. Standalone trailer video:
     - assets/video/london-trailer.mp4 (+.b64)

Run with:
  ./tools/blender/blender --background --python blender/render_trailer_and_context.py
"""

import os
import sys
import math
import base64
import subprocess
import bpy
import bmesh
from mathutils import Vector, Euler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_assets as ba
import build_detail_assets as bda

ROOT_DIR = ba.ROOT_DIR
BLENDER_DIR = ba.BLENDER_DIR
VIDEO_DIR = os.path.join(ROOT_DIR, "assets", "video")
ORIG_DIR = os.path.join(VIDEO_DIR, "orig")
SHOTS_DIR = os.path.join(ROOT_DIR, "recordings", "trailer-shots")
os.makedirs(SHOTS_DIR, exist_ok=True)


def append_lod0(asset_name, loc=(0, 0, 0), rot_z=0.0, scale=1.0):
    """Append LOD0 objects from blender/<asset_name>.blend into current scene.
    In Blender Z-up, game Three.js (x, y, z) maps to Blender (x, -z, y) and
    Three.js rotY maps to Blender rotZ.
    """
    blend_path = os.path.join(BLENDER_DIR, f"{asset_name}.blend")
    with bpy.data.libraries.load(blend_path, link=False) as (data_from, data_to):
        lod0_names = [n for n in data_from.objects if "LOD0" in n]
        data_to.objects = lod0_names
    parent = bpy.data.objects.new(f"Inst_{asset_name}", None)
    bpy.context.scene.collection.objects.link(parent)
    parent.location = loc
    parent.rotation_euler = (0, 0, rot_z)
    parent.scale = (scale, scale, scale)
    for obj in data_to.objects:
        if obj is not None:
            bpy.context.scene.collection.objects.link(obj)
            if obj.parent is None or obj.parent not in data_to.objects:
                obj.parent = parent
    return parent


def setup_world_and_cycles(bg_color=(0.34, 0.39, 0.44), bg_strength=0.65, samples=6):
    scene = bpy.context.scene
    world = bpy.data.worlds.new("SceneWorld")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (*bg_color, 1.0)
    bg.inputs[1].default_value = bg_strength
    scene.world = world

    scene.render.engine = 'CYCLES'
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.08
    scene.cycles.max_bounces = 2
    scene.cycles.diffuse_bounces = 1
    scene.cycles.glossy_bounces = 1
    scene.cycles.transmission_bounces = 1
    scene.cycles.transparent_max_bounces = 2
    scene.cycles.device = 'CPU'
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 800
    scene.render.resolution_y = 450
    scene.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in scene.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Standard'


def add_light(kind, name, loc, energy, color=(1.0, 1.0, 1.0), rot=(0, 0, 0), radius=0.4):
    ldata = bpy.data.lights.new(name, kind)
    ldata.energy = energy
    ldata.color = color
    if kind == 'POINT':
        ldata.shadow_soft_size = radius
    elif kind == 'SUN':
        ldata.angle = 0.18
    obj = bpy.data.objects.new(name, ldata)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    return obj


def add_ground(size=120, z=-0.02, color=(0.14, 0.13, 0.12), roughness=0.55):
    bm = bmesh.new()
    mat = bda.make_solid("GroundMat", color, roughness=roughness)
    ba.add_box(bm, (0, 0, z - 0.1), (size, size, 0.2), mat_idx=0)
    ba.set_box_uv(bm, scale=0.25)
    return ba.make_mesh_obj("Ground", bm, mat)


def render_cam(cam_loc, look_at, lens, out_name):
    scene = bpy.context.scene
    cam_data = bpy.data.cameras.new("ShotCam")
    cam_data.lens = lens
    cam = bpy.data.objects.new("ShotCam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = Vector(cam_loc)
    cam.rotation_euler = (Vector(look_at) - Vector(cam_loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam
    out_path = os.path.join(SHOTS_DIR, out_name)
    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)
    print(f"[trailer_render] rendered {out_path}")
    return out_path


def render_coffeehouse_shots():
    ba.clear_scene()
    setup_world_and_cycles(bg_color=(0.18, 0.20, 0.24), bg_strength=0.45, samples=6)
    # Interior scene (coffeehouse centered at (0,0,0) in Blender local coords)
    append_lod0("coffee_house", (0, 0, 0))
    append_lod0("fireplace", (-3.8, 4.25, 0))
    append_lod0("counter", (3.6, 2.8, 0))
    append_lod0("table", (-2.2, -0.8, 0))
    append_lod0("chair", (-3.4, -0.8, 0), rot_z=math.pi / 2)
    append_lod0("chair", (-2.2, 0.2, 0), rot_z=0.0)
    append_lod0("chair", (-1.0, -0.8, 0), rot_z=-math.pi / 2)
    append_lod0("long_table_set", (1.2, -1.1, 0), rot_z=math.pi / 2)
    append_lod0("candle_auction", (-4.85, -2.75, 0), rot_z=0.18)
    append_lod0("mail_shelf", (-6.45, 2.6, 0), rot_z=math.pi / 2)
    append_lod0("coffee_equipment", (4.95, 4.0, 0))
    append_lod0("character_merchant", (-3.35, -0.8, 0.0), rot_z=math.pi / 2)
    append_lod0("character_publisher", (-2.2, 0.2, 0.0), rot_z=0.0)
    append_lod0("character_citizen_gent", (2.3, 1.85, 0.0), rot_z=-0.35)
    append_lod0("character_protagonist", (-0.4, -3.2, 0.0), rot_z=0.4)

    add_light('POINT', 'Hearth', (-3.6, 3.2, 1.2), 260, (1.0, 0.56, 0.22), radius=0.5)
    add_light('POINT', 'LampA', (-1.2, -0.6, 3.0), 220, (1.0, 0.72, 0.38), radius=0.4)
    add_light('POINT', 'LampB', (2.6, 0.8, 3.0), 190, (1.0, 0.72, 0.38), radius=0.4)
    add_light('POINT', 'AuctionGlow', (-4.6, -2.9, 1.8), 110, (1.0, 0.68, 0.32), radius=0.3)

    s1 = render_cam((4.6, -4.3, 2.1), (-1.4, 0.4, 1.05), 26, "coffee_interior.png")
    s2 = render_cam((-2.4, -4.5, 1.85), (-4.7, -2.7, 1.05), 32, "coffee_auction.png")
    return [s1, s2]


def render_wharf_shots():
    ba.clear_scene()
    setup_world_and_cycles(bg_color=(0.50, 0.56, 0.62), bg_strength=0.75, samples=6)
    add_ground(size=180, z=-0.02, color=(0.14, 0.14, 0.13), roughness=0.45)
    # River water plane south (-Y in Blender)
    bm = bmesh.new()
    wmat = bda.make_solid("RiverWater", (0.07, 0.14, 0.18), roughness=0.14, metallic=0.2)
    ba.add_box(bm, (0, -24, -0.25), (140, 38, 0.1), mat_idx=0)
    ba.make_mesh_obj("RiverWater", bm, wmat)

    append_lod0("stone_curb_wall", (-12, -4.5, 0))
    append_lod0("stone_curb_wall", (-6, -4.5, 0))
    append_lod0("stone_curb_wall", (6, -4.5, 0))
    append_lod0("stone_curb_wall", (12, -4.5, 0))
    append_lod0("thames_ship", (-12, -16, -0.2), rot_z=0.10)
    append_lod0("thames_ship", (12, -15, -0.2), rot_z=math.pi - 0.14, scale=0.92)
    append_lod0("cargo_stack", (-6, -1.0, 0), rot_z=0.2)
    append_lod0("cargo_stack", (6, -1.5, 0), rot_z=-0.15)
    append_lod0("market_stall_rich", (-8, 8, 0), rot_z=0.2)
    append_lod0("market_stall_rich", (8, 7, 0), rot_z=math.pi - 0.2)
    append_lod0("brick_merchant_house", (-16, 16, 0), rot_z=0.0)
    append_lod0("london_alley_house", (16, 16, 0), rot_z=0.0)
    append_lod0("london_spire_landmark", (-20, 34, 0), rot_z=0.2)
    append_lod0("london_spire_landmark", (22, 30, 0), rot_z=-0.15)
    append_lod0("character_king", (0.5, 1.5, 0), rot_z=-0.2)
    append_lod0("character_citizen_dock", (-2.2, 0.2, 0), rot_z=1.1)
    append_lod0("character_citizen_dock", (2.8, 0.6, 0), rot_z=-1.3)
    append_lod0("character_merchant", (-5.5, 4.0, 0), rot_z=0.5)

    add_light('SUN', 'Sun', (15, -20, 22), 3.6, (1.0, 0.88, 0.72), rot=(math.radians(58), math.radians(14), math.radians(-28)))
    s1 = render_cam((-20, -24, 9.5), (0, 6, 3.0), 30, "wharf_skyline.png")
    s2 = render_cam((6.5, -5.5, 2.2), (-2.0, 3.5, 1.2), 34, "wharf_market.png")
    return [s1, s2]


def render_city_and_tavern_shots():
    ba.clear_scene()
    setup_world_and_cycles(bg_color=(0.38, 0.43, 0.49), bg_strength=0.6, samples=6)
    add_ground(size=180, z=-0.02, color=(0.15, 0.14, 0.13), roughness=0.5)

    append_lod0("street_arch_gate", (0, -8, 0))
    append_lod0("tavern_building", (0, 14, 0))
    append_lod0("printing_shop", (-12, 8, 0), rot_z=math.pi / 2)
    append_lod0("london_alley_house", (11, 6, 0), rot_z=-math.pi / 2)
    append_lod0("brick_merchant_house", (-11, -2, 0), rot_z=math.pi / 2)
    append_lod0("palace_facade", (12, 22, 0), rot_z=-0.2)
    append_lod0("london_spire_landmark", (-14, 28, 0))
    append_lod0("london_tree", (-5.5, 4, 0))
    append_lod0("street_lamp", (-3.5, -2, 0))
    append_lod0("street_lamp", (3.5, -2, 0))
    append_lod0("carriage", (2.8, -1.5, 0), rot_z=0.15)
    append_lod0("character_protagonist", (-0.6, -4.0, 0), rot_z=0.2)
    append_lod0("character_wife", (-2.4, 6.2, 0), rot_z=-0.3)
    append_lod0("character_security", (2.2, 6.5, 0), rot_z=2.6)
    append_lod0("character_citizen_woman", (1.2, 2.0, 0), rot_z=-0.8)
    append_lod0("character_citizen_gent", (-1.8, 1.0, 0), rot_z=0.9)

    add_light('SUN', 'Sun', (-14, -18, 20), 3.2, (1.0, 0.85, 0.68), rot=(math.radians(54), math.radians(-18), math.radians(24)))
    add_light('POINT', 'LanternL', (-3.5, -2.0, 3.0), 140, (1.0, 0.68, 0.30))
    add_light('POINT', 'LanternR', (3.5, -2.0, 3.0), 140, (1.0, 0.68, 0.30))
    add_light('POINT', 'TavernGlow', (0, 8.5, 2.6), 180, (1.0, 0.65, 0.28))

    s1 = render_cam((0.8, -19.5, 4.0), (0, 10, 3.4), 28, "city_arch_street.png")
    s2 = render_cam((-4.8, 1.2, 2.0), (0.2, 9.5, 1.6), 34, "tavern_petition.png")
    return [s1, s2]


def make_kenburns_clip(img_path, out_mp4, dur=9.5, zoom_dir="in"):
    frames = int(dur * 24)
    if zoom_dir == "in":
        zp = f"zoompan=z='min(1.16,1+0.0007*on)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s=768x432:fps=24"
    else:
        zp = f"zoompan=z='max(1.0,1.16-0.0007*on)':x='iw/2-(iw/zoom/2)+sin(on*0.012)*18':y='ih/2-(ih/zoom/2)':d={frames}:s=768x432:fps=24"
    cmd = [
        "ffmpeg", "-y", "-loop", "1", "-i", img_path,
        "-vf", f"{zp},format=yuv420p",
        "-t", str(dur), "-c:v", "libx264", "-preset", "fast", "-crf", "24", "-an", out_mp4,
    ]
    subprocess.check_call(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def concat_with_xfade(clip_paths, out_mp4, xfade_dur=0.8):
    # Re-encode smoothly via xfade chain
    assert len(clip_paths) >= 2
    durs = []
    for p in clip_paths:
        out = subprocess.check_output([
            "ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", p
        ]).decode().strip()
        durs.append(float(out))

    inputs = []
    for p in clip_paths:
        inputs.extend(["-i", p])

    fc_parts = []
    for i in range(len(clip_paths)):
        fc_parts.append(f"[{i}:v]scale=768:432:force_original_aspect_ratio=increase,crop=768:432,fps=24,setsar=1,format=yuv420p[v{i}]")

    prev = "v0"
    offset = durs[0] - xfade_dur
    for i in range(1, len(clip_paths)):
        out_lbl = "vout" if i == len(clip_paths) - 1 else f"xf{i}"
        fc_parts.append(f"[{prev}][v{i}]xfade=transition=fade:duration={xfade_dur}:offset={offset:.2f}[{out_lbl}]")
        prev = out_lbl
        offset += durs[i] - xfade_dur

    cmd = [
        "ffmpeg", "-y", *inputs,
        "-filter_complex", ";".join(fc_parts),
        "-map", "[vout]",
        "-c:v", "libx264", "-preset", "medium", "-crf", "25", "-movflags", "+faststart", "-an",
        out_mp4,
    ]
    subprocess.check_call(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    b64 = base64.b64encode(open(out_mp4, "rb").read())
    open(out_mp4 + ".b64", "wb").write(b64)


def main():
    coffee_imgs = render_coffeehouse_shots()
    wharf_imgs = render_wharf_shots()
    city_imgs = render_city_and_tavern_shots()

    tmp_clips = {}
    for key, img, zdir, dur in [
        ("coffee1", coffee_imgs[0], "in", 5.5),
        ("coffee2", coffee_imgs[1], "pan", 5.5),
        ("wharf1", wharf_imgs[0], "pan", 5.5),
        ("wharf2", wharf_imgs[1], "in", 5.5),
        ("city1", city_imgs[0], "in", 5.5),
        ("city2", city_imgs[1], "pan", 5.5),
    ]:
        out = os.path.join(SHOTS_DIR, f"{key}.mp4")
        make_kenburns_clip(img, out, dur=dur, zoom_dir=zdir)
        tmp_clips[key] = out

    # Context movies are built by tools/extend_context.py (stills here clash with the photoreal clips).

    # 2. Build standalone trailer video (~23s)
    trailer_mp4 = os.path.join(VIDEO_DIR, "london-trailer.mp4")
    concat_with_xfade(
        [tmp_clips["wharf1"], tmp_clips["city1"], tmp_clips["coffee1"], tmp_clips["coffee2"], tmp_clips["wharf2"]],
        trailer_mp4,
        xfade_dur=0.75,
    )
    dur = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", trailer_mp4]).decode().strip()
    print(f"[trailer_render] built london-trailer.mp4 dur={dur}s size={os.path.getsize(trailer_mp4)}B b64={os.path.getsize(trailer_mp4+'.b64')}B")


if __name__ == "__main__":
    main()
