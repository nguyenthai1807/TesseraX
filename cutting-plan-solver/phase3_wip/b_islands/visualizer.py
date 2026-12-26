"""SVG drawing of every marker of a plan."""
import colorsys


def svg(data, result, plan):
    W, gap, y0, body = data["W"], 120, 0, []
    ids = sorted({p["id"] for p in data["pieces"]})
    color = {i: "#%02x%02x%02x" % tuple(int(255 * c) for c in colorsys.hsv_to_rgb(k * 0.618 % 1, 0.45, 0.95)) for k, i in enumerate(ids)}
    width = 1000 * max(m["length_m"] for m in plan["markers"])
    for m, s in zip(result["markers"], plan["markers"]):
        k = m["marker_id"]
        y0 += gap
        body.append(f'<text x="0" y="{y0 - 25}" font-size="70">Marker {k}: {s["sets"]} sets, spreads {m["spreads"]}, L={s["length_m"]:.3f} m, {s["util"]:.2f}%</text>'
                    f'<rect x="0" y="{y0}" width="{1000 * s["length_m"]:.1f}" height="{W}" fill="#fff" stroke="#000" stroke-width="3"/>')
        for p in result["placements"]:
            if p["marker_id"] == k:
                pts = " ".join(f"{x:.1f},{y0 + W - y:.1f}" for x, y in p["vertices"])
                body.append(f'<polygon points="{pts}" fill="{color[p["piece_id"]]}" stroke="#333" stroke-width="1.5"><title>set {p["set_id"]} {p["size"]} {p["piece_id"]}</title></polygon>')
        y0 += W
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 0 {width + 40:.0f} {y0 + 40}" font-family="sans-serif">{"".join(body)}</svg>'
