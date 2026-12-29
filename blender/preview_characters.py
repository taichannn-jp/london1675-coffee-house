"""住民の一覧レンダー(GLBは書き出さない)。blender --background --python blender/preview_characters.py -- out.png [face]"""
import os, sys, math
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_characters as bc
ba = bc.ba
args = sys.argv[sys.argv.index("--") + 1:]
face = len(args) > 1
ba.clear_scene()
for i, (name, cfg) in enumerate(bc.ARCHETYPES.items()):
    r = bc.build_character_archetype(name, cfg)
    col, row = i % 5, i // 5
    r["LOD0"].location = (col * (0.62 if face else 0.85), 0, -row * (0.98 if face else 2.05))
    for lod in ("LOD1", "LOD2"):
        for o in [r[lod], *r[lod].children]:
            o.hide_render = True
sc = bpy.context.scene
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam)
cam.data.type = "ORTHO"; cam.data.ortho_scale = 3.2 if face else 4.6
cam.location = (1.24 if face else 1.7, -8, 1.15 if face else -0.05); cam.rotation_euler = (math.pi / 2, 0, 0); sc.camera = cam
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sc.collection.objects.link(sun)
sun.data.energy = 2.6; sun.rotation_euler = (math.radians(48), 0, math.radians(-28))
sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True
bg = sc.world.node_tree.nodes["Background"]; bg.inputs[0].default_value = (0.22, 0.24, 0.27, 1); bg.inputs[1].default_value = 1.2
sc.render.engine = "CYCLES"; sc.cycles.samples = 16; sc.cycles.device = "CPU"
sc.render.resolution_x = 1400; sc.render.resolution_y = 640 if face else 1250
sc.render.filepath = os.path.abspath(args[0]); bpy.ops.render.render(write_still=True)
