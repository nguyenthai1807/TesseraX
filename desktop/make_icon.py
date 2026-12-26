"""Generate crisp multi-resolution desktop/tesserax.ico matching frontend BrandLogo.tsx."""
from pathlib import Path
import math
from PIL import Image, ImageDraw


def lerp(a: int, b: int, t: float) -> int:
    return int(round(a + (b - a) * t))


def grad_color(t: float) -> tuple[int, int, int, int]:
    # BrandLogo.tsx txLogoGrad: 0% #1b3a63 -> 55% #071d3c -> 100% #2c5385
    t = max(0.0, min(1.0, t))
    c0, c1, c2 = (0x1B, 0x3A, 0x63), (0x07, 0x1D, 0x3C), (0x2C, 0x53, 0x85)
    if t <= 0.55:
        u = t / 0.55
        return (lerp(c0[0], c1[0], u), lerp(c0[1], c1[1], u), lerp(c0[2], c1[2], u), 255)
    u = (t - 0.55) / 0.45
    return (lerp(c1[0], c2[0], u), lerp(c1[1], c2[1], u), lerp(c1[2], c2[2], u), 255)


def draw_round_line(draw: ImageDraw.ImageDraw, p1: tuple[float, float], p2: tuple[float, float], width: float, fill: tuple[int, int, int, int]) -> None:
    r = width / 2.0
    draw.line([p1, p2], fill=fill, width=int(round(width)))
    for x, y in (p1, p2):
        draw.ellipse([x - r, y - r, x + r, y + r], fill=fill)


def build_logo(size: int = 512) -> Image.Image:
    s = size / 64.0
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))

    # Gradient background
    grad = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    px = grad.load()
    x1, y1, x2, y2 = 6 * s, 4 * s, 58 * s, 60 * s
    dx, dy = x2 - x1, y2 - y1
    denom = dx * dx + dy * dy
    for y in range(size):
        for x in range(size):
            t = ((x - x1) * dx + (y - y1) * dy) / denom
            px[x, y] = grad_color(t)

    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle([3 * s, 3 * s, 61 * s, 61 * s], radius=16 * s, fill=255)
    img.paste(grad, (0, 0), mask)

    # Dashed inner stitched border (6.5..57.5, rx=13)
    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    x0, y0, xe, ye, rad = 6.5 * s, 6.5 * s, 57.5 * s, 57.5 * s, 13 * s
    pts: list[tuple[float, float]] = []
    # Top edge, TR arc, Right edge, BR arc, Bottom edge, BL arc, Left edge, TL arc
    steps_edge = 40
    steps_arc = 16
    for i in range(steps_edge):
        pts.append((x0 + rad + (xe - x0 - 2 * rad) * i / steps_edge, y0))
    for i in range(steps_arc):
        a = -math.pi / 2 + (math.pi / 2) * i / steps_arc
        pts.append((xe - rad + rad * math.cos(a), y0 + rad + rad * math.sin(a)))
    for i in range(steps_edge):
        pts.append((xe, y0 + rad + (ye - y0 - 2 * rad) * i / steps_edge))
    for i in range(steps_arc):
        a = (math.pi / 2) * i / steps_arc
        pts.append((xe - rad + rad * math.cos(a), ye - rad + rad * math.sin(a)))
    for i in range(steps_edge):
        pts.append((xe - rad - (xe - x0 - 2 * rad) * i / steps_edge, ye))
    for i in range(steps_arc):
        a = math.pi / 2 + (math.pi / 2) * i / steps_arc
        pts.append((x0 + rad + rad * math.cos(a), ye - rad + rad * math.sin(a)))
    for i in range(steps_edge):
        pts.append((x0, ye - rad - (ye - y0 - 2 * rad) * i / steps_edge))
    for i in range(steps_arc):
        a = math.pi + (math.pi / 2) * i / steps_arc
        pts.append((x0 + rad + rad * math.cos(a), y0 + rad + rad * math.sin(a)))

    dash_len, gap_len = 4.0 * s, 3.0 * s
    period = dash_len + gap_len
    acc = 0.0
    stitch_col = (255, 255, 255, 62)
    stitch_w = max(2, int(round(1.4 * s)))
    for i in range(len(pts)):
        p1 = pts[i]
        p2 = pts[(i + 1) % len(pts)]
        seg = math.hypot(p2[0] - p1[0], p2[1] - p1[1])
        if (acc % period) < dash_len:
            od.line([p1, p2], fill=stitch_col, width=stitch_w)
        acc += seg
    img = Image.alpha_composite(img, overlay)

    draw = ImageDraw.Draw(img)
    # White T
    draw_round_line(draw, (15 * s, 20 * s), (49 * s, 20 * s), 4.2 * s, (255, 255, 255, 255))
    draw_round_line(draw, (32 * s, 20 * s), (32 * s, 49 * s), 4.2 * s, (255, 255, 255, 255))
    # Left ice-white x
    draw_round_line(draw, (16.5 * s, 31.5 * s), (24.5 * s, 39.5 * s), 3.2 * s, (0xE2, 0xEC, 0xF8, 255))
    draw_round_line(draw, (24.5 * s, 31.5 * s), (16.5 * s, 39.5 * s), 3.2 * s, (0xE2, 0xEC, 0xF8, 255))
    # Right crimson-coral x
    draw_round_line(draw, (39.5 * s, 31.5 * s), (47.5 * s, 39.5 * s), 3.2 * s, (0xF8, 0x71, 0x71, 255))
    draw_round_line(draw, (47.5 * s, 31.5 * s), (39.5 * s, 39.5 * s), 3.2 * s, (0xF8, 0x71, 0x71, 255))
    return img


def main() -> None:
    out_dir = Path(__file__).resolve().parent
    logo = build_logo(512)
    ico_path = out_dir / "tesserax.ico"
    logo.save(
        ico_path,
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    print(f"Wrote {ico_path} ({ico_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
