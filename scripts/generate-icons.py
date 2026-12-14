"""Generate crisp bright-daylight PNG icons for NorthStar STEM Vocab PWA."""
from pathlib import Path
import math
import struct
import zlib


def write_png(path: Path, width: int, height: int, rgba: bytearray) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    raw = bytearray()
    row_bytes = width * 4
    for y in range(height):
        raw.append(0)
        start = y * row_bytes
        raw.extend(rgba[start : start + row_bytes])

    png = bytearray(b"\x89PNG\r\n\x1a\n")
    png.extend(chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)))
    png.extend(chunk(b"IDAT", zlib.compress(bytes(raw), 9)))
    png.extend(chunk(b"IEND", b""))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(bytes(png))


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * max(0.0, min(1.0, t))


def render_icon(size: int, maskable: bool = False) -> bytearray:
    buf = bytearray(size * size * 4)
    cx = cy = size / 2.0
    # Safe zone for maskable icon: keep artwork inside inner 70%
    scale = 0.78 if maskable else 0.90
    outer_r = size * 0.40 * scale

    for y in range(size):
        for x in range(size):
            nx = (x + 0.5) / size
            ny = (y + 0.5) / size

            # Crisp bright academic daylight gradient (#F8FAFC -> #EFF6FF) with cobalt accent
            bg_t = (nx * 0.45 + ny * 0.55)
            r = lerp(248, 224, bg_t)
            g = lerp(251, 242, bg_t)
            b = lerp(255, 254, bg_t)

            # Soft rounded inner cobalt emblem badge
            dx = (x + 0.5 - cx)
            dy = (y + 0.5 - cy)
            # Superellipse / squircle for refined app badge
            sq_r = outer_r
            dist_sq = (abs(dx / sq_r) ** 4.2 + abs(dy / sq_r) ** 4.2) ** (1 / 4.2)
            aa = 2.0 / size

            if dist_sq < 1.0 + aa:
                alpha_badge = max(0.0, min(1.0, (1.0 - dist_sq) / (aa * 2.5) + 0.5))
                grad = max(0.0, min(1.0, (dx + dy) / (2.4 * sq_r) + 0.5))
                br = lerp(37, 14, grad)   # #2563EB -> #0EA5E9 / #0D9488
                bg_c = lerp(99, 148, grad)
                bb = lerp(235, 168, grad)
                r = lerp(r, br, alpha_badge)
                g = lerp(g, bg_c, alpha_badge)
                b = lerp(b, bb, alpha_badge)

                # Inner geometric NorthStar + Atom orbit rings in crisp white
                ux = dx / sq_r
                uy = dy / sq_r

                # 4-point NorthStar diamond at center
                star_d = (abs(ux) ** 0.58 + abs(uy) ** 0.58)
                star_r = 0.62
                if star_d < star_r + 0.04:
                    sa = max(0.0, min(1.0, (star_r - star_d) / 0.05 + 0.5))
                    r = lerp(r, 255, sa)
                    g = lerp(g, 255, sa)
                    b = lerp(b, 255, sa)

                # Two tilted atom-orbit ellipses
                for angle_deg in (35.0, -35.0):
                    rad = math.radians(angle_deg)
                    rx = ux * math.cos(rad) - uy * math.sin(rad)
                    ry = ux * math.sin(rad) + uy * math.cos(rad)
                    ell = math.sqrt((rx / 0.74) ** 2 + (ry / 0.30) ** 2)
                    ring = abs(ell - 1.0)
                    if ring < 0.075:
                        ra = max(0.0, min(1.0, (0.065 - ring) / 0.03 + 0.5)) * 0.85
                        r = lerp(r, 255, ra)
                        g = lerp(g, 255, ra)
                        b = lerp(b, 255, ra)

                # Orbiting golden electron dot (top-right)
                dot_dist = math.hypot(ux - 0.50, uy + 0.36)
                if dot_dist < 0.13:
                    da = max(0.0, min(1.0, (0.105 - dot_dist) / 0.025 + 0.5))
                    r = lerp(r, 253, da)
                    g = lerp(g, 224, da)
                    b = lerp(b, 71, da)

            idx = (y * size + x) * 4
            buf[idx] = int(round(max(0, min(255, r))))
            buf[idx + 1] = int(round(max(0, min(255, g))))
            buf[idx + 2] = int(round(max(0, min(255, b))))
            buf[idx + 3] = 255

    return buf


if __name__ == "__main__":
    out_dir = Path(__file__).resolve().parent.parent / "icons"
    write_png(out_dir / "apple-touch-icon.png", 180, 180, render_icon(180, maskable=False))
    write_png(out_dir / "icon-192.png", 192, 192, render_icon(192, maskable=True))
    write_png(out_dir / "icon-512.png", 512, 512, render_icon(512, maskable=True))
    print("Generated icons:", [p.name for p in sorted(out_dir.glob("*.png"))])
