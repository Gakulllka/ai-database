"""An original layered mascot study. Run with --background --factory-startup
--disable-autoexec --python-exit-code 17 --python build_study.py -- new.blend
"""
import argparse
import bpy
import sys
from pathlib import Path
from math import cos, sin, pi
from mathutils import Euler

if not bpy.app.background or bpy.data.filepath:
    raise RuntimeError("Start a separate background process without an input scene")
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("blend", type=Path)
parser.add_argument("--glb", type=Path, help="optional single-clip version")
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
out = args.blend.resolve()
glb = args.glb.resolve() if args.glb else None
if glb and (glb.exists() or glb.suffix.lower() != '.glb'):
    raise ValueError("Choose a new .glb filename")
if out.exists() or out.suffix.lower() != ".blend":
    raise ValueError("Choose a new .blend filename")
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.fps = 24
sc.frame_start, sc.frame_end = 1, 48
sc.unit_settings.system = 'NONE'


def material(name, color, roughness=.47):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    if not m.node_tree:
        m.use_nodes = True
    node = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    node.inputs['Base Color'].default_value = m.diffuse_color
    node.inputs['Roughness'].default_value = roughness
    return m


def empty(name, parent=None):
    o = bpy.data.objects.new(name, None)
    sc.collection.objects.link(o)
    o.parent = parent
    o.empty_display_size = .08
    return o


def part(name, parent, location, mat):
    ob = bpy.context.object
    ob.name, ob.parent, ob.location = name, parent, location
    ob.data.materials.append(mat)
    return ob


def card(name, parent, z, dims, mat, radius):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = part(name, parent, (0, 0, z), mat)
    o.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    b = o.modifiers.new("Edge", 'BEVEL')
    b.width, b.segments = radius, 4
    o.modifiers.new("Surface", 'WEIGHTED_NORMAL')
    return o


def ball(name, parent, location, size, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=1)
    o = part(name, parent, location, mat)
    o.scale = size
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def key(o, path, frame, value):
    setattr(o, path, value)
    o.keyframe_insert(data_path=path, frame=frame)


teal = material("Enamel", (.018, .22, .21))
ink = material("Glass", (.009, .018, .04), .16)
white = material("Ivory", (.98, .93, .78))
gold = material("Ochre", (.96, .44, .08))
edge = material("Eyelid edge", (.008,.075,.09))
paper = [material("Paper", (.88, .68, .42)), material("Paper light", (1, .84, .61))]
root = empty("Root")
body = empty("Stack", root)
seat = empty("Seat", root)
eye = empty("Eye", seat)
gaze = empty("Gaze", eye)
count, pitch = 8, .13
height = .28 + count * pitch
card("Base", body, .07, (2.64, 1.64, .14), teal, .055)
for i in range(count):
    o = card(f"Sheet {i+1:02d}", body, .14 + (i+.5)*pitch,
             (2.5, 1.5, pitch), paper[i % 2], .018)
    o.rotation_euler.z = .028 * sin(i * 1.7)
    o.location.x = .035 * cos(i * 1.2)
card("Cover", body, height - .07, (2.64, 1.64, .14), teal, .055)
card("Socket", seat, .09, (1.35, 1.24, .18), gold, .085)
eye.location.z = .67
ball("Sclera", eye, (0, 0, 0), (.59,)*3, white)
ball("Iris", gaze, (0, -.55, 0), (.23, .052, .23), gold)
ball("Pupil", gaze, (0, -.58, 0), (.174, .038, .174), ink)


def lid(name, side):
    # A shared curved meeting line. A corrective halfway shape shortens the chord.
    nx, ny, r = 48, 24, .65
    def coords(closed):
        for j in range(ny+1):
            v = j/ny
            for i in range(nx+1):
                a = (i/nx - .5)*(pi-.001)
                seam = -.12*cos(a)
                start = (1-closed)*side*.93 + closed*seam
                angle = start*(1-v) + side*pi*v
                yield r*sin(a), -r*cos(a)*cos(angle), r*cos(a)*sin(angle)
    faces = []
    for j in range(ny):
        for i in range(nx):
            k = j*(nx+1) + i
            f = (k,k+1,k+nx+2,k+nx+1)
            faces.append(f if side > 0 else f[::-1])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(list(coords(0)), [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    sc.collection.objects.link(obj)
    obj.parent = eye
    mesh.materials.append(teal)
    mesh.materials.append(edge)
    for p in mesh.polygons:
        p.use_smooth = True
        if p.index < nx:
            p.material_index = 1
    obj.shape_key_add(name="Basis")
    half = obj.shape_key_add(name="Half", from_mix=False)
    shut = obj.shape_key_add(name="Closed", from_mix=False)
    for sk, value in ((half, .5), (shut, 1)):
        for pt, co in zip(sk.data, coords(value)):
            pt.co = co
    # Relative to Basis. At halfway only Half contributes.
    for f, b in ((1,0),(6,0),(7,.5),(8,1),(9,1),(10,.5),(11,.18),(14,0),
                 (18,0),(22,.28),(30,.28),(36,0),(49,0)):
        key(half,'value',f,1-abs(2*b-1))
        key(shut,'value',f,max(0,2*b-1))
    return obj


lid("Upper", 1)
lid("Lower", -1)
# The heavy stack compresses. Its local floor stays at z=0. The socket follows
# the changing support height via matching keys, without inheriting the scale.
for f, h in ((1,1),(5,1),(8,.81),(12,1.08),(16,.97),(20,1),(32,1),(37,.96),(43,1),(49,1)):
    key(body, "scale", f, (h**-.5,h**-.5,h))
    key(seat, "location", f, (0,0,height*h))
for f, turn in ((1,0),(6,0),(10,-.12),(15,.23),(21,.19),(30,.19),(38,0),(49,0)):
    key(root, "rotation_euler", f, (0,0,turn))
for f, angle in ((1,0),(4,0),(6,-.18),(9,.40),(13,.29),(28,.29),(33,-.04),(37,0),(49,0)):
    key(gaze, "rotation_euler", f, (0,0,angle))
for f, name in ((1,"Rest"),(6,"Look"),(8,"Blink"),(12,"Up"),(22,"Hold"),(43,"Settle"),(49,"Loop")):
    sc.timeline_markers.new(name, frame=f)
sc.frame_set(1)
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active = None
for area in bpy.context.screen.areas:
    if area.type == "VIEW_3D":
        sp = area.spaces.active
        sp.shading.color_type = "MATERIAL"
        sp.overlay.show_extras = False
        sp.region_3d.view_location = (0,0,1.35)
        sp.region_3d.view_distance = 4.5
        sp.region_3d.view_rotation = Euler((1.36,0,.37)).to_quaternion()
if "FINISHED" not in bpy.ops.wm.save_as_mainfile(filepath=str(out), compress=True):
    raise RuntimeError("Could not save study")

if glb:
    # Only the disposable export copy needs a duplicate endpoint and applied bevels.
    # Retiming every key and handle together keeps the duration and curve shape.
    # This particular fast blink benefits from four samples per original frame.
    factor = 4
    for action in bpy.data.actions:
        for layer in action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for curve in bag.fcurves:
                        for k in curve.keyframe_points:
                            x, left, right = k.co.x, k.handle_left.x, k.handle_right.x
                            k.co.x = x * factor
                            k.handle_left.x = left * factor
                            k.handle_right.x = right * factor
                        curve.update()
    sc.render.fps *= factor
    sc.frame_end = 49 * factor
    sc.frame_start = factor
    sc.frame_set(factor)
    for ob in sc.objects:
        if ob.type == 'MESH' and ob.modifiers and not ob.data.shape_keys:
            bpy.context.view_layer.objects.active = ob
            for mod in list(ob.modifiers):
                bpy.ops.object.modifier_apply(modifier=mod.name)
    status = bpy.ops.export_scene.gltf(
        filepath=str(glb), export_format='GLB', export_animation_mode='ACTIVE_ACTIONS',
        export_force_sampling=True, export_frame_range=True, export_anim_slide_to_zero=True,
        export_apply=False, export_optimize_animation_size=False)
    if 'FINISHED' not in status:
        raise RuntimeError("Could not export study")
