"""Inspect a Blender mesh in object space. No editing or saving the .blend file."""
import argparse
import json
import math
import sys
from collections import Counter

import bpy
from mathutils.bvhtree import BVHTree


def arguments(argv):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mesh", required=True, help="Name of the mesh object")
    parser.add_argument("--start", type=int, help="First frame (default: scene start)")
    parser.add_argument("--end", type=int, help="Last playback frame, inclusive")
    parser.add_argument("--samples", type=int, default=2, help="Samples per frame")
    parser.add_argument("--closing-key", action="store_true",
                        help="Also sample through end + 1 and compare it with start")
    parser.add_argument("--top", type=int, default=5, help="Edges per ranking")
    args = parser.parse_args(argv)
    if args.samples < 1 or args.top < 1:
        parser.error("--samples and --top must be positive")
    return args


def topology(mesh):
    return (len(mesh.vertices), [tuple(e.vertices) for e in mesh.edges],
            [tuple(f.vertices) for f in mesh.polygons])


def coords(mesh):
    points = [tuple(v.co) for v in mesh.vertices]
    if not all(math.isfinite(x) for p in points for x in p):
        raise ValueError("Non-finite vertex coordinates")
    return points


def inspect_pose(obj, graph, base):
    graph.update()
    posed = obj.evaluated_get(graph)
    mesh = posed.to_mesh()
    try:
        if topology(mesh) != base:
            raise ValueError("Vertex count, edges or polygons changed. "
                             "Use a copy with fixed topology before sampling.")
        points = coords(mesh)
        mesh.calc_loop_triangles()
        triangles = [tuple(t.vertices) for t in mesh.loop_triangles]
        tree = BVHTree.FromPolygons(points, triangles, all_triangles=True)
        pairs = set()
        for a, b in tree.overlap(tree):
            if a >= b or not set(triangles[a]).isdisjoint(triangles[b]):
                continue
            faces = sorted((mesh.loop_triangles[a].polygon_index,
                            mesh.loop_triangles[b].polygon_index))
            pairs.add(tuple(faces))
        return points, sorted(pairs)
    finally:
        posed.to_mesh_clear()


def audit(scene, obj, args):
    start = scene.frame_start if args.start is None else args.start
    end = scene.frame_end if args.end is None else args.end
    if start > end:
        raise ValueError("--end must be >= --start")
    base = topology(obj.data)
    count, edges, faces = base
    if not faces or not edges:
        raise ValueError("Expected a mesh with faces and edges")
    rest = coords(obj.data)
    lengths = [math.dist(rest[a], rest[b]) for a, b in edges]
    if min(lengths) <= 0:
        raise ValueError(f"Zero-length rest edge {edges[lengths.index(0)]}")
    users = Counter(tuple(sorted((a, b))) for f in faces
                    for a, b in zip(f, f[1:] + f[:1]))
    graph = bpy.context.evaluated_depsgraph_get()
    high, low = {}, {}
    overlaps = []
    steps = (end - start + int(args.closing_key)) * args.samples
    for i in range(steps + 1):
        whole, fraction = divmod(i, args.samples)
        frame = start + i / args.samples
        scene.frame_set(start + whole, subframe=fraction / args.samples)
        points, pairs = inspect_pose(obj, graph, base)
        if i == 0:
            initial = points
        if pairs:
            overlaps.append({"frame": frame, "pair_count": len(pairs),
                             "first_face_pairs": pairs[:5]})
        for eid, (a, b) in enumerate(edges):
            ratio = math.dist(points[a], points[b]) / lengths[eid]
            if ratio > 1 and (eid not in high or ratio > high[eid][0]):
                high[eid] = (ratio, frame)
            if ratio < 1 and (eid not in low or ratio < low[eid][0]):
                low[eid] = (ratio, frame)

    def ranking(items, reverse):
        ordered = sorted(items, key=lambda e: items[e][0], reverse=reverse)
        return [{"edge": e, "vertices": edges[e], "frame": items[e][1],
                 "rest_length": round(lengths[e], 8),
                 "change_pct": round(100 * (items[e][0] - 1), 4)}
                for e in ordered[:args.top]]

    report = {
        "object": obj.name, "space": "mesh local", "vertices": count,
        "edges": len(edges), "faces": len(faces),
        "faces_by_sides": dict(Counter(map(len, faces))),
        "edges_without_two_faces": sum(users[tuple(sorted(e))] != 2 for e in edges),
        "start": start, "last_sample": frame, "samples": steps + 1,
        "stretch": ranking(high, True), "compression": ranking(low, False),
        "samples_with_overlap": len(overlaps), "first_overlaps": overlaps[:10]
    }
    if args.closing_key:
        report["loop_max_distance"] = max(map(math.dist, initial, points))
    return report


def main():
    args = arguments(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    scene = bpy.context.scene
    obj = bpy.context.view_layer.objects.get(args.mesh)
    if obj is None or obj.type != "MESH" or obj.mode != "OBJECT":
        raise ValueError("Use a mesh in object mode in the current view layer")
    previous = scene.frame_current, scene.frame_subframe
    try:
        result = audit(scene, obj, args)
    finally:
        scene.frame_set(previous[0], subframe=previous[1])
    print("LOW_POLY_AUDIT " + json.dumps(result, allow_nan=False))


if __name__ == "__main__":
    main()
