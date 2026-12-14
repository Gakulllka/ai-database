"""Sample selected evaluated transforms, vertices and grounding in Blender.
Run in a disposable background process. Writes one new JSON, never a scene.
"""
import argparse
import json
import math
from pathlib import Path
import sys
import bpy


def sample(args):
    scene = bpy.context.scene
    names = list(dict.fromkeys(args.object + [n for n, _ in args.vertex + args.bone]))
    if not names:
        raise ValueError("Select at least one --object, --bone or --vertex")
    originals = {name: scene.objects[name] for name in names}
    frames = sorted(set(args.frames))
    if not all(math.isfinite(f) for f in frames):
        raise ValueError("Frames must be finite")
    samples, baseline = [], {}
    for frame in frames:
        whole = math.floor(frame)
        scene.frame_set(whole, subframe=frame - whole)
        dg = bpy.context.evaluated_depsgraph_get()
        row = {}
        for name, original in originals.items():
            obj = original.evaluated_get(dg)
            world = obj.matrix_world.copy()
            data = {"matrix_world": [list(r) for r in world],
                    "origin": list(world.translation),
                    "signed_scale_product": world.to_3x3().determinant()}
            for rig, bone in args.bone:
                if rig == name:
                    if obj.type != "ARMATURE":
                        raise ValueError(f"{name} is not an armature")
                    pb = obj.pose.bones[bone]
                    data.setdefault("bones", {})[bone] = {
                        "head": list(world @ pb.head), "tail": list(world @ pb.tail),
                        "matrix_world": [list(r) for r in world @ pb.matrix]}
            indices = [int(k) for n, k in args.vertex if n == name]
            if indices and obj.type != "MESH":
                raise ValueError(f"{name} is not a mesh")
            if obj.type == "MESH":
                mesh = obj.to_mesh()
                try:
                    vertices = mesh.vertices
                    data["vertex_count"] = len(vertices)
                    if len(vertices):
                        data["min_z"] = min((world @ v.co).z for v in vertices)
                    if indices:
                        if baseline.setdefault(name, len(vertices)) != len(vertices):
                            raise ValueError(f"{name} vertex count changed at {frame}")
                        for k in indices:
                            if not 0 <= k < len(vertices):
                                raise IndexError(f"{name} has no vertex {k} at {frame}")
                            data.setdefault("vertices", {})[str(k)] = list(world @ vertices[k].co)
                finally:
                    obj.to_mesh_clear()
            row[name] = data
        samples.append({"frame": frame, "objects": row})
    return {"blender": bpy.app.version_string, "scene": scene.name,
            "frames_per_second": scene.render.fps / scene.render.fps_base,
            "unit_system": scene.unit_settings.system,
            "unit_scale": scene.unit_settings.scale_length, "samples": samples}


if __name__ == "__main__":
    if not bpy.app.background:
        raise RuntimeError("Run in a separate Blender background process")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--object", action="append", default=[])
    parser.add_argument("--vertex", nargs=2, action="append", default=[], metavar=("MESH", "INDEX"))
    parser.add_argument("--bone", nargs=2, action="append", default=[], metavar=("RIG", "BONE"))
    parser.add_argument("--frames", type=float, nargs="+", required=True)
    parser.add_argument("--output", type=Path, required=True)
    options = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    payload = json.dumps(sample(options), ensure_ascii=False, indent=2, allow_nan=False)
    with options.output.open("x", encoding="utf-8") as file:
        file.write(payload + "\n")
    print("Sampled", options.output)
