"""Black-box checks for the GLB metadata inspector, using small synthetic metadata."""
from pathlib import Path
import json
import struct
import subprocess
import sys
import tempfile
import unittest
import zipfile

HERE = Path(__file__).resolve().parent
CLI = HERE.parent / "skills" / "text-to-3d-model" / "scripts" / "inspect_glb.py"


def pack(doc=None, binary=b"", magic=b"glTF", version=2, chunk=b"JSON"):
    payload = json.dumps(doc or {"asset": {"version": "2.0"}}).encode()
    payload += b" " * (-len(payload) % 4)
    data = struct.pack("<I4s", len(payload), chunk) + payload
    if binary:
        data += struct.pack("<I4s", len(binary), b"BIN\0") + binary
    return struct.pack("<4sII", magic, version, 12 + len(data)) + data


def fixture():
    # Minimal metadata. Binary accessors and image payloads are deliberately omitted.
    primitives = [
        {"mode": mode, "attributes": {"POSITION": 0}, "targets": [{}]}
        for mode in [0, 1, 2, 3, 5, 6]
    ]
    primitives += [
        {"indices": 1, "material": 0, "attributes": {"POSITION": 0, "COLOR_1": 0,
         "TEXCOORD_1": 0}, "targets": [{}]},
        {"attributes": {"POSITION": 1}, "targets": [{}]},
    ]
    return pack({
        "asset": {"version": "2.0"},
        "nodes": [{"mesh": 0}, {"mesh": 0}],
        "accessors": [{"count": 8}, {"count": 6}],
        "meshes": [{"name": "Sample", "primitives": primitives}],
        "skins": [{"joints": [0]}],
        "materials": [{"name": "A", "pbrMetallicRoughness": {"baseColorTexture": {"index": 0}}}],
        "textures": [{"source": 0, "extensions": {"EXT_texture_webp": {"source": 1}}}],
        "images": [{"bufferView": 0}, {"uri": "data:image/png;base64,QQ=="},
                   {"uri": "https://invalid.example/test"}, {"bufferView": 1}],
        "bufferViews": [{"buffer": 0}, {"buffer": 1}],
        "buffers": [{"byteLength": 4}, {"uri": "absent.bin"}],
        "animations": [{"name": "Bend", "channels": [
            {"target": {"path": p}} for p in ("translation", "translation", "rotation", "weights")
        ]}],
        "extensions": {"KHR_materials_variants": {"variants": [{"name": "Blue"}]}},
    }, b"test")


class Inspector(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.directory = Path(tmp.name)

    def cli(self, name, *options, error=None):
        p = subprocess.run([sys.executable, "-IB", CLI, name, *options], cwd=self.directory,
                           capture_output=True, timeout=10)
        if error is not None:
            self.assertNotEqual(p.returncode, 0)
            self.assertNotIn(b"Traceback", p.stderr)
            self.assertIn(error.encode(), p.stderr)
            return
        self.assertEqual(p.returncode, 0, p.stderr)
        return json.loads(p.stdout)["models"]

    def test_details(self):
        (self.directory / "sample.glb").write_bytes(fixture())
        model, = self.cli("sample.glb", "--details")
        self.assertEqual(model["triangles"], 16)
        self.assertEqual((model["mesh_nodes"], model["mesh_definitions"]), (2, 1))
        self.assertEqual(model["primitives_with_attribute"], {"POSITION": 8, "COLOR_1": 1, "TEXCOORD_1": 1})
        rows = model["meshes"][0]["primitives"]
        self.assertEqual([r["triangles"] for r in rows], [0, 0, 0, 0, 6, 6, 2, 2])
        self.assertEqual([r["material_name"] for r in rows], [None] * 6 + ["A", None])
        self.assertEqual([i["storage"] for i in model["images"]],
                         ["embedded_bin", "embedded_data_uri", "external_uri", "external_uri"])
        self.assertEqual(model["texture_sources"], [{"core": 0, "EXT_texture_webp": 1}])
        self.assertEqual(model["materials"][0]["core_textures"], {"baseColorTexture": 0})
        self.assertEqual(model["material_variants"], ["Blue"])
        self.assertEqual((model["skins"], model["morph_targets"]), (1, 1))
        self.assertEqual(model["animations"][0]["paths"], {"translation": 2, "rotation": 1, "weights": 1})

    def test_archive(self):
        with zipfile.ZipFile(self.directory / "two.ZIP", "w") as archive:
            archive.writestr("a/b.GLB", fixture(), zipfile.ZIP_DEFLATED)
            archive.writestr("empty.glb", pack())
            archive.writestr("ignored.py", b"sample")
        a, b = self.cli("two.ZIP")
        self.assertEqual([a["source"], b["source"]], ["a/b.GLB", "empty.glb"])
        self.assertEqual([a["triangles"], b["triangles"]], [16, 0])
        self.assertNotIn("meshes", a)
        self.assertEqual([p.name for p in self.directory.iterdir()], ["two.ZIP"])

    def test_errors(self):
        for payload, fragment in [
            (pack(magic=b"fake"), "magic"),
            (pack(version=1), "version"),
            (pack()[:-1], "length"),
            (pack()[:8], "truncated"),
            (pack(chunk=b"BIN\0"), "JSON"),
            (pack({"asset": {"version": "1.0"}}), "glTF asset"),
            (pack({"asset": {"version": "2.0"}, "images": [{"bufferView": -1}]}), "index"),
            (pack()[:12] + struct.pack("<I", 1200) + pack()[16:], "chunk length"),
        ]:
            with self.subTest(fragment=fragment):
                (self.directory / "bad.glb").write_bytes(payload)
                self.cli("bad.glb", error=fragment)
        with zipfile.ZipFile(self.directory / "many.zip", "w") as archive:
            for i in range(65):
                archive.writestr(f"{i}.glb", pack())
        self.cli("many.zip", error="64 GLBs")
        with zipfile.ZipFile(self.directory / "none.zip", "w"):
            pass
        self.cli("none.zip", error="no GLB")

    def test_sizes_and_crc(self):
        size = 16 * 1024 * 1024 + 4
        with (self.directory / "large.glb").open("wb") as stream:
            stream.write(struct.pack("<4sIII4s", b"glTF", 2, size + 20, size, b"JSON"))
            stream.truncate(size + 20)
        self.cli("large.glb", error="16 MiB")
        path = self.directory / "crc.zip"
        with zipfile.ZipFile(path, "w") as archive:
            archive.writestr("data.glb", pack(binary=b"DATA"))
        path.write_bytes(path.read_bytes().replace(b"DATA", b"dAtA"))
        self.cli("crc.zip", error="CRC")


if __name__ == "__main__":
    unittest.main()
