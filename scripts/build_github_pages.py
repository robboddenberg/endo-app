"""Baut das GitHub-Pages-Bundle von Gutsy Circle / Endo-App (PNG-Icons + Spiegelung von docs/ in den Projekt-Root)."""
from __future__ import annotations

import math
import shutil
import struct
import zlib
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DOCS_DIR = ROOT_DIR / "docs"


def _create_app_icon_png(size: int) -> bytes:
    """Erzeugt deterministisch das Beige/Feige-Pflaume App-Icon als PNG (reine Python-Stdlib)."""
    bg = (245, 241, 232, 255)        # #F5F1E8 Warm Cream
    border = (223, 215, 200, 255)    # #DFD7C8 Sand Border
    plum = (74, 31, 51, 255)         # #4A1F33 Fig Plum
    blush = (247, 234, 235, 255)     # #F7EAEB Fig Cut Surface
    core = (143, 38, 46, 255)        # #8F262E Deep Fig Pulp
    leaf = (59, 88, 66, 255)         # #3B5842 Fig Leaf
    honey = (212, 149, 53, 255)      # #D49535 Honey Gold

    cx = (size - 1) / 2.0
    cy = (size - 1) / 2.0
    outer_r = size * 0.34
    ring_w = max(2.0, size * 0.03)

    raw_rows = bytearray()
    for y in range(size):
        raw_rows.append(0)  # PNG Filter-Byte 0 (None)
        dy = y - cy
        for x in range(size):
            dx = x - cx
            dist = math.hypot(dx, dy)
            r, g, b, a = bg

            margin = max(2, int(size * 0.03))
            if x < margin or x >= size - margin or y < margin or y >= size - margin:
                r, g, b, a = border

            # Dezenter Kreisrahmen in Feige-Pflaume
            if outer_r - ring_w <= dist <= outer_r:
                r, g, b, a = plum

            # Halbe Feige (Tropfen + Kern)
            drop_cy = cy + size * 0.08
            drop_r = size * 0.19
            in_fig_body = math.hypot(dx, (y - drop_cy) * 0.92) <= drop_r
            top_y = cy - size * 0.19
            in_fig_neck = (
                top_y <= y <= drop_cy
                and abs(dx) <= ((y - top_y) / max(1.0, (drop_cy - top_y))) * (drop_r * 0.9)
            )
            if in_fig_body or in_fig_neck:
                r, g, b, a = plum
                # Schnittflaeche
                inner_body = math.hypot(dx, (y - drop_cy) * 0.92) <= drop_r * 0.78
                inner_neck = (
                    (top_y + size * 0.04) <= y <= drop_cy
                    and abs(dx) <= ((y - (top_y + size * 0.04)) / max(1.0, (drop_cy - top_y - size * 0.04))) * (drop_r * 0.68)
                )
                if inner_body or inner_neck:
                    r, g, b, a = blush
                    # Fruchtfleisch
                    if math.hypot(dx / 0.85, (y - drop_cy)) <= drop_r * 0.52:
                        r, g, b, a = core
                        if math.hypot(dx, y - drop_cy) <= size * 0.025:
                            r, g, b, a = honey

            # Feigenblatt rechts oben ueber der Feige
            leaf_dx = x - (cx + size * 0.06)
            leaf_dy = y - (cy - size * 0.23)
            if math.hypot(leaf_dx * 0.75, leaf_dy * 1.45) <= size * 0.075:
                r, g, b, a = leaf

            raw_rows.extend((r, g, b, a))

    def png_chunk(chunk_type: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(chunk_type + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + chunk_type + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), level=9)
    return (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(b"IHDR", ihdr)
        + png_chunk(b"IDAT", idat)
        + png_chunk(b"IEND", b"")
    )


def build_pages_bundle() -> None:
    """Erzeugt PWA-Icons in docs/ und spiegelt alle statischen PWA-Assets in den Repository-Root."""
    DOCS_DIR.mkdir(parents=True, exist_ok=True)

    icon_specs = {
        "apple-touch-icon.png": 180,
        "icon-192.png": 192,
        "icon-512.png": 512,
    }
    for filename, px in icon_specs.items():
        (DOCS_DIR / filename).write_bytes(_create_app_icon_png(px))

    files_to_mirror = [
        ".nojekyll",
        "index.html",
        "handbuch.html",
        "community.html",
        "manifest.json",
        "icon.svg",
        "apple-touch-icon.png",
        "icon-192.png",
        "icon-512.png",
        "sw.js",
    ]
    for rel_name in files_to_mirror:
        src = DOCS_DIR / rel_name
        if src.exists():
            shutil.copy2(src, ROOT_DIR / rel_name)

    for folder_name in ("css", "js"):
        src_dir = DOCS_DIR / folder_name
        dst_dir = ROOT_DIR / folder_name
        if src_dir.exists():
            shutil.copytree(src_dir, dst_dir, dirs_exist_ok=True)


if __name__ == "__main__":
    build_pages_bundle()
    print("GitHub-Pages-Bundle erfolgreich in docs/ und im Repository-Root aktualisiert.")
