#!/usr/bin/env python3
"""Summarize GLB 2.0 metadata. No extraction, URI resolution or full validation."""

import argparse
from collections import Counter
import json
from pathlib import Path
import struct
import sys
import zipfile
import zlib

MIB = 1024 * 1024
MODES = ("POINTS", "LINES", "LINE_LOOP", "LINE_STRIP", "TRIANGLES",
         "TRIANGLE_STRIP", "TRIANGLE_FAN")


def exact(stream, n):
    data = stream.read(n)
    if len(data) != n:
        raise ValueError("truncated GLB header or chunk")
    return data


def read_glb(stream, size):
    if size > 256 * MIB:
        raise ValueError("GLB exceeds 256 MiB")
    magic, version, length = struct.unpack("<4sII", exact(stream, 12))
    if magic != b"glTF" or version != 2 or length != size or length % 4:
        raise ValueError("invalid GLB magic, version, length or alignment")
    left = size - 12
    chunk = 0
    while left:
        if left < 8 or chunk >= 1024:
            raise ValueError("incomplete chunk header or too many chunks")
        n, kind = struct.unpack("<I4s", exact(stream, 8))
        left -= 8 + n
        if n % 4 or left < 0:
            raise ValueError("invalid GLB chunk length")
        if chunk == 0:
            if kind != b"JSON" or n > 16 * MIB:
                raise ValueError("expected first JSON chunk of at most 16 MiB")
            doc = json.loads(exact(stream, n).decode("utf-8"))
        else:
            if kind == b"JSON" or (kind == b"BIN\0" and chunk != 1):
                raise ValueError("duplicate or misplaced GLB chunk")
            # Consume binary data in blocks so ZipFile can check the member CRC.
            while n:
                n -= len(exact(stream, min(n, MIB)))
        chunk += 1
    if not chunk:
        raise ValueError("missing GLB JSON chunk")
    asset = doc.get("asset", {})
    if asset.get("version") != "2.0" or asset.get("minVersion", "2.0") != "2.0":
        raise ValueError("expected glTF asset version 2.0")
    return doc


def ref(doc, key, index):
    items = doc.get(key, [])
    if type(index) is not int or not 0 <= index < len(items):
        raise ValueError(f"invalid {key} index {index!r}")
    return items[index]


def image_storage(doc, image):
    if "bufferView" in image:
        view = ref(doc, "bufferViews", image["bufferView"])
        buffer = ref(doc, "buffers", view["buffer"])
        if "uri" not in buffer:
            return "embedded_bin"
        uri = buffer["uri"]
    else:
        uri = image["uri"]
    return "embedded_data_uri" if uri[:5].lower() == "data:" else "external_uri"


def geometry(doc, details):
    attributes, modes = Counter(), Counter()
    triangles = morph_targets = 0
    meshes = []
    for i, mesh in enumerate(doc.get("meshes", [])):
        primitives = mesh["primitives"]
        targets = len(primitives[0].get("targets", []))
        morph_targets += targets  # Shared target slots across a mesh's primitives.
        rows = []
        for p in primitives:
            if len(p.get("targets", [])) != targets:
                raise ValueError(f"inconsistent morph target counts on mesh {i}")
            attrs = p["attributes"]
            attributes.update(attrs.keys())
            mode = p.get("mode", 4)
            if type(mode) is not int or not 0 <= mode < len(MODES):
                raise ValueError(f"unknown primitive mode {mode!r}")
            modes[MODES[mode]] += 1
            index = p["indices"] if "indices" in p else attrs["POSITION"]
            count = ref(doc, "accessors", index)["count"]
            if type(count) is not int or count < 1 or (mode == 4 and count % 3):
                raise ValueError(f"invalid element count on mesh {i}")
            faces = 0
            if mode == 4:
                faces = count // 3
            elif mode in (5, 6):
                faces = max(0, count - 2)
            triangles += faces
            material = p.get("material")
            name = ref(doc, "materials", material).get("name") if "material" in p else None
            if details:
                rows.append(dict(mode=MODES[mode], triangles=faces, material=material,
                                 material_name=name, attributes=sorted(attrs)))
        if details:
            meshes.append(dict(index=i, name=mesh.get("name"), morph_targets=targets,
                               primitives=rows))
    result = dict(mesh_definitions=len(doc.get("meshes", [])),
                  mesh_nodes=sum("mesh" in node for node in doc.get("nodes", [])),
                  primitives=sum(modes.values()), primitive_modes=modes,
                  triangles=triangles, primitives_with_attribute=attributes,
                  morph_targets=morph_targets)
    if details:
        result["meshes"] = meshes
    return result


def summarize(doc, details):
    materials = []
    for mat in doc.get("materials", []):
        slots = {key: value["index"] for part in (mat, mat.get("pbrMetallicRoughness", {}))
                 for key, value in part.items() if key.endswith("Texture")}
        materials.append(dict(name=mat.get("name"), core_textures=slots))
    textures = []
    for tex in doc.get("textures", []):
        sources = {key: ext["source"] for key, ext in tex.get("extensions", {}).items()
                   if "source" in ext}
        if "source" in tex:
            sources["core"] = tex["source"]
        textures.append(sources)
    images = [dict(name=img.get("name"), mime_type=img.get("mimeType"),
                   storage=image_storage(doc, img)) for img in doc.get("images", [])]
    clips = [dict(name=a.get("name"), channels=len(a["channels"]),
                  paths=Counter(c["target"]["path"] for c in a["channels"]))
             for a in doc.get("animations", [])]
    variants = doc.get("extensions", {}).get("KHR_materials_variants", {})
    return dict(**geometry(doc, details), materials=materials,
                material_variants=[v["name"] for v in variants.get("variants", [])],
                texture_sources=textures, images=images,
                skins=len(doc.get("skins", [])), animations=clips)


def inspect(path, details):
    size = path.stat().st_size
    if path.suffix.lower() != ".zip":
        with path.open("rb") as stream:
            yield dict(source=path.name, bytes=size, **summarize(read_glb(stream, size), details))
        return
    if size > 512 * MIB:
        raise ValueError("ZIP exceeds 512 MiB")
    with zipfile.ZipFile(path) as archive:
        members = [m for m in archive.infolist() if m.filename.lower().endswith(".glb")]
        if not members:
            raise ValueError("no GLB files in ZIP")
        if len(members) > 64 or sum(m.file_size for m in members) > 512 * MIB:
            raise ValueError("ZIP exceeds 64 GLBs or 512 MiB of GLB data")
        for m in members:
            if m.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
                raise ValueError(f"{m.filename!r} requires stored or deflate compression")
            try:
                with archive.open(m) as stream:
                    model = summarize(read_glb(stream, m.file_size), details)
                yield dict(source=m.filename, bytes=m.file_size, **model)
            except ValueError as exc:
                raise ValueError(f"{m.filename!r}: {exc}") from exc


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path, help="GLB or ZIP with GLB files")
    parser.add_argument("--details", action="store_true", help="include meshes and primitive materials")
    args = parser.parse_args()
    try:
        models = list(inspect(args.file, args.details))
    except (OSError, EOFError, RuntimeError, ValueError, LookupError, TypeError,
            AttributeError, zipfile.BadZipFile, zlib.error, struct.error) as exc:
        parser.error(f"{args.file.name!r}: {exc}")
    json.dump({
        "scope": "Mesh definitions, counted once each. Triangles include degenerates. "
                 "Only metadata is inspected. Scene evaluation, URI loading and full validation are skipped.",
        "models": models,
    }, sys.stdout, indent=2)
    print()


if __name__ == "__main__":
    main()
