#!/usr/bin/env python3
"""
Extract a PDF into editable NAIXTE PageData JSON (text boxes with rich spans,
native rounded cards, ellipses, divider lines, clustered SVG vector icons,
and embedded raster images) using PyMuPDF (fitz).
"""
from __future__ import annotations

import base64
import json
import math
import sys
import uuid
import xml.sax.saxutils as xml_esc
from typing import Optional
import fitz  # PyMuPDF

MAX_PAGES = 40
MAX_SCAN_DRAWINGS = 15000
MAX_SHAPES_PER_PAGE = 260
TARGET_LONG_EDGE = 1920.0


def uid(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:10]}"


def hex_luminance(hex_col: str) -> float:
    h = (hex_col or "#FFFFFF").lstrip("#")
    if len(h) != 6:
        return 1.0
    try:
        r = int(h[0:2], 16) / 255.0
        g = int(h[2:4], 16) / 255.0
        b = int(h[4:6], 16) / 255.0
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
    except Exception:
        return 1.0


def opt_opacity(val) -> float:
    if val is None:
        return 1.0
    try:
        return max(0.0, min(1.0, float(val)))
    except Exception:
        return 1.0


def rgb_to_hex(col) -> Optional[str]:
    if col is None:
        return None
    if isinstance(col, (int, float)):
        if col < 0:
            return None
        c = int(col)
        r = (c >> 16) & 0xFF
        g = (c >> 8) & 0xFF
        b = c & 0xFF
        return f"#{r:02X}{g:02X}{b:02X}"
    if isinstance(col, (list, tuple)) and len(col) >= 3:
        r = max(0, min(255, round(float(col[0]) * 255)))
        g = max(0, min(255, round(float(col[1]) * 255)))
        b = max(0, min(255, round(float(col[2]) * 255)))
        return f"#{r:02X}{g:02X}{b:02X}"
    if isinstance(col, (list, tuple)) and len(col) == 1:
        v = max(0, min(255, round(float(col[0]) * 255)))
        return f"#{v:02X}{v:02X}{v:02X}"
    return None


def map_font_family(pdf_font: str, italic: bool = False) -> str:
    f = (pdf_font or "").lower()
    if "mono" in f or "courier" in f or "consolas" in f or "jetbrains" in f:
        return "JetBrains Mono"
    if "playfair" in f:
        return "Playfair Display"
    if "times" in f or "georgia" in f or "garamond" in f or ("serif" in f and "sans" not in f):
        return "Playfair Display" if italic else "Merriweather"
    if "montserrat" in f:
        return "Montserrat"
    if "poppins" in f:
        return "Poppins"
    if "jakarta" in f:
        return "Plus Jakarta Sans"
    return "Inter"


def detect_simple_rect_or_rounded(d: dict, w: float, h: float) -> tuple[bool, float]:
    """
    Identify clean rectangle or rounded-rectangle paths and estimate cornerRadius.
    Rounded rects in PDFs have 4 edges + 4 bezier corners (typically 4..9 items).
    """
    items = d.get("items") or []
    if not items:
        return False, 0.0
    if len(items) == 1 and items[0][0] == "re":
        return True, (6.0 if (w > 48 and h > 36) else 0.0)
    if len(items) > 12:
        return False, 0.0
    # Must only consist of straight lines ('l') and corner curves ('c')
    ops = [it[0] for it in items]
    if any(op not in ("l", "c") for op in ops):
        return False, 0.0
    c_count = sum(1 for op in ops if op == "c")
    l_count = sum(1 for op in ops if op == "l")
    # Pure axis-aligned 4-edge quad
    if c_count == 0 and 3 <= l_count <= 4:
        pts = []
        for it in items:
            if it[0] == "l" and len(it) >= 3:
                pts.append((it[1].x, it[1].y))
                pts.append((it[2].x, it[2].y))
        if pts:
            r = d.get("rect")
            rx0, ry0, rx1, ry1 = r.x0, r.y0, r.x1, r.y1
            edge_ok = all(
                abs(px - rx0) < 2.0 or abs(px - rx1) < 2.0 or abs(py - ry0) < 2.0 or abs(py - ry1) < 2.0
                for px, py in pts
            )
            if edge_ok:
                return True, 0.0
    # Rounded rectangle: typically 4 curves (one at each corner) and 0..4 lines
    if 4 <= c_count <= 6 and l_count <= 6 and w >= 24 and h >= 18:
        r = d.get("rect")
        rx0, ry0, rx1, ry1 = r.x0, r.y0, r.x1, r.y1
        bw = max(1.0, rx1 - rx0)
        bh = max(1.0, ry1 - ry0)
        # Verify endpoints mostly lie near the bounding rectangle perimeter
        on_perim = 0
        total_pts = 0
        curve_radii = []
        for it in items:
            if it[0] == "c" and len(it) >= 5:
                p0, p3 = it[1], it[4]
                curve_radii.append(max(abs(p3.x - p0.x), abs(p3.y - p0.y)))
                for pt in (p0, p3):
                    total_pts += 1
                    if (
                        min(abs(pt.x - rx0), abs(pt.x - rx1)) <= bw * 0.5
                        and (abs(pt.y - ry0) <= 2.5 or abs(pt.y - ry1) <= 2.5 or abs(pt.x - rx0) <= 2.5 or abs(pt.x - rx1) <= 2.5)
                    ):
                        on_perim += 1
        if total_pts >= 4 and on_perim / total_pts >= 0.75:
            # Estimate pill / rounded corner radius relative to pixel scale applied later
            avg_c = sum(curve_radii) / max(1, len(curve_radii))
            return True, avg_c
    return False, 0.0


def detect_ellipse_path(d: dict, w: float, h: float) -> bool:
    """Detect closed Bezier circle/ellipse (4 cubic curves without straight lines)."""
    items = d.get("items") or []
    if len(items) != 4 or any(it[0] != "c" for it in items):
        return False
    if w < 10 or h < 10:
        return False
    aspect = max(w, h) / max(1.0, min(w, h))
    return aspect <= 1.35


def is_complex_glyph_shape(d: dict, w: float, h: float) -> bool:
    """Detect curved or multi-segment vector glyph outline."""
    items = d.get("items") or []
    if not items:
        return False
    if len(items) == 1 and items[0][0] == "re":
        return False
    has_curve = any(it[0] in ("c", "qu") for it in items)
    if w <= 95 and h <= 95 and (has_curve or len(items) >= 4):
        return True
    if w <= 45 and h <= 50 and len(items) >= 2:
        return True
    return False


def items_to_svg_path_d(items: list, ox: float, oy: float, rx0: float, ry0: float, sx: float, sy: float) -> str:
    """Convert PyMuPDF drawing items into a valid SVG path `d` attribute in local cluster pixel coordinates."""
    parts = []
    cur_end = None
    for it in items:
        op = it[0]
        if op == "re" and len(it) >= 2:
            rr = it[1]
            px = (rr.x0 - rx0) * sx - ox
            py = (rr.y0 - ry0) * sy - oy
            pw = (rr.x1 - rr.x0) * sx
            ph = (rr.y1 - rr.y0) * sy
            parts.append(f"M{px:.2f} {py:.2f}h{pw:.2f}v{ph:.2f}h{-pw:.2f}Z")
            cur_end = None
        elif op == "l" and len(it) >= 3:
            p0, p1 = it[1], it[2]
            x0, y0 = (p0.x - rx0) * sx - ox, (p0.y - ry0) * sy - oy
            x1, y1 = (p1.x - rx0) * sx - ox, (p1.y - ry0) * sy - oy
            if cur_end is None or abs(cur_end[0] - x0) > 0.2 or abs(cur_end[1] - y0) > 0.2:
                parts.append(f"M{x0:.2f} {y0:.2f}")
            parts.append(f"L{x1:.2f} {y1:.2f}")
            cur_end = (x1, y1)
        elif op == "c" and len(it) >= 5:
            p0, p1, p2, p3 = it[1], it[2], it[3], it[4]
            x0, y0 = (p0.x - rx0) * sx - ox, (p0.y - ry0) * sy - oy
            x1, y1 = (p1.x - rx0) * sx - ox, (p1.y - ry0) * sy - oy
            x2, y2 = (p2.x - rx0) * sx - ox, (p2.y - ry0) * sy - oy
            x3, y3 = (p3.x - rx0) * sx - ox, (p3.y - ry0) * sy - oy
            if cur_end is None or abs(cur_end[0] - x0) > 0.2 or abs(cur_end[1] - y0) > 0.2:
                parts.append(f"M{x0:.2f} {y0:.2f}")
            parts.append(f"C{x1:.2f} {y1:.2f} {x2:.2f} {y2:.2f} {x3:.2f} {y3:.2f}")
            cur_end = (x3, y3)
        elif op == "qu" and len(it) >= 2:
            # PyMuPDF emits ('qu', fitz.Quad) for 4-corner quads (rotated rects / parallelograms)
            q = it[1]
            if hasattr(q, "ul") and hasattr(q, "ur") and hasattr(q, "lr") and hasattr(q, "ll"):
                x0, y0 = (q.ul.x - rx0) * sx - ox, (q.ul.y - ry0) * sy - oy
                x1, y1 = (q.ur.x - rx0) * sx - ox, (q.ur.y - ry0) * sy - oy
                x2, y2 = (q.lr.x - rx0) * sx - ox, (q.lr.y - ry0) * sy - oy
                x3, y3 = (q.ll.x - rx0) * sx - ox, (q.ll.y - ry0) * sy - oy
                parts.append(f"M{x0:.2f} {y0:.2f}L{x1:.2f} {y1:.2f}L{x2:.2f} {y2:.2f}L{x3:.2f} {y3:.2f}Z")
                cur_end = None
            elif len(it) >= 4:
                p0, p1, p2 = it[1], it[2], it[3]
                x0, y0 = (p0.x - rx0) * sx - ox, (p0.y - ry0) * sy - oy
                x1, y1 = (p1.x - rx0) * sx - ox, (p1.y - ry0) * sy - oy
                x2, y2 = (p2.x - rx0) * sx - ox, (p2.y - ry0) * sy - oy
                if cur_end is None or abs(cur_end[0] - x0) > 0.2 or abs(cur_end[1] - y0) > 0.2:
                    parts.append(f"M{x0:.2f} {y0:.2f}")
                parts.append(f"Q{x1:.2f} {y1:.2f} {x2:.2f} {y2:.2f}")
                cur_end = (x2, y2)
    return "".join(parts)


def build_svg_cluster_element(cluster: list[dict], rect: fitz.Rect, sx: float, sy: float) -> Optional[dict]:
    """Serialize a spatial cluster of complex vector paths into a clean scalable SVG ImageElement."""
    if not cluster:
        return None
    min_x = min(c["x"] for c in cluster)
    min_y = min(c["y"] for c in cluster)
    max_x = max(c["x"] + c["w"] for c in cluster)
    max_y = max(c["y"] + c["h"] for c in cluster)
    pad = 2.0
    vx = max(0.0, min_x - pad)
    vy = max(0.0, min_y - pad)
    vw = max(8.0, (max_x - vx) + pad)
    vh = max(8.0, (max_y - vy) + pad)

    svg_paths = []
    for item in cluster:
        d_str = items_to_svg_path_d(item["items"], vx, vy, rect.x0, rect.y0, sx, sy)
        if not d_str:
            continue
        if item.get("closePath") and not d_str.endswith("Z"):
            d_str += "Z"
        fill_attr = item["fill_hex"] if item["fill_hex"] else "none"
        fill_op_attr = f' fill-opacity="{item["fill_op"]:.2f}"' if item["fill_hex"] and item["fill_op"] < 0.99 else ""
        stroke_attr = f' stroke="{item["stroke_hex"]}" stroke-width="{max(0.8, item["stroke_w"]):.2f}" stroke-linecap="round" stroke-linejoin="round"' if item["stroke_hex"] else ""
        stroke_op_attr = f' stroke-opacity="{item["stroke_op"]:.2f}"' if item["stroke_hex"] and item["stroke_op"] < 0.99 else ""
        even_odd = ' fill-rule="evenodd"' if item.get("even_odd") else ""
        svg_paths.append(
            f'<path d="{xml_esc.escape(d_str)}" fill="{fill_attr}"{fill_op_attr}{even_odd}{stroke_attr}{stroke_op_attr}/>'
        )

    if not svg_paths:
        return None

    svg_xml = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {vw:.1f} {vh:.1f}" '
        f'width="{vw:.1f}" height="{vh:.1f}">{"".join(svg_paths)}</svg>'
    )
    b64 = base64.b64encode(svg_xml.encode("utf-8")).decode("ascii")
    return {
        "id": uid("vec"),
        "type": "image",
        "x": round(vx, 1),
        "y": round(vy, 1),
        "width": round(vw, 1),
        "height": round(vh, 1),
        "rotation": 0,
        "opacity": 1,
        "locked": False,
        "visible": True,
        "src": f"data:image/svg+xml;base64,{b64}",
        "naturalWidth": max(16, round(vw * 2)),
        "naturalHeight": max(16, round(vh * 2)),
        "radius": 0,
    }


def sample_glyph_style(
    glyph_hints: list[tuple[float, float, float, float, str]],
    tx0: float,
    ty0: float,
    tx1: float,
    ty1: float,
) -> tuple[Optional[str], int]:
    """Sample dominant color & count from vector glyph outlines inside a text span box."""
    votes: dict[str, int] = {}
    count = 0
    for hx0, hy0, hx1, hy1, hcol in glyph_hints:
        if hx1 >= tx0 - 5 and hx0 <= tx1 + 5 and hy1 >= ty0 - 5 and hy0 <= ty1 + 5:
            count += 1
            votes[hcol] = votes.get(hcol, 0) + 1
    if not votes:
        return None, 0
    return max(votes.items(), key=lambda kv: kv[1])[0], count


def extract_pdf(pdf_path: str) -> dict:
    doc = fitz.open(pdf_path)
    if doc.page_count == 0:
        return {"width": 1920, "height": 1080, "pages": []}

    first_rect = doc[0].rect
    base_scale = TARGET_LONG_EDGE / max(1.0, max(first_rect.width, first_rect.height))
    out_width = max(320, round(first_rect.width * base_scale))
    out_height = max(240, round(first_rect.height * base_scale))

    pages = []
    limit = min(doc.page_count, MAX_PAGES)
    for page_idx in range(limit):
        page = doc[page_idx]
        rect = page.rect
        sx = out_width / max(1.0, rect.width)
        sy = out_height / max(1.0, rect.height)
        bg_color = "#FFFFFF"
        glyph_hints: list[tuple[float, float, float, float, str]] = []

        # ── Step 1: Pre-collect text line bboxes so ALL outlined vector glyphs (even 64px headlines!)
        #            are separated cleanly from cards/bars/pills ─────────────────────────────
        text_dict = {}
        text_line_boxes: list[tuple[float, float, float, float, float, int]] = []
        try:
            text_dict = page.get_text("dict")
            for blk in text_dict.get("blocks", []):
                if blk.get("type") != 0:
                    continue
                for ln in blk.get("lines", []):
                    lb = ln.get("bbox")
                    txt_joined = "".join(sp.get("text", "") for sp in ln.get("spans", [])).strip()
                    if lb and txt_joined:
                        lx0 = (lb[0] - rect.x0) * sx
                        ly0 = (lb[1] - rect.y0) * sy
                        lx1 = (lb[2] - rect.x0) * sx
                        ly1 = (lb[3] - rect.y0) * sy
                        text_line_boxes.append((lx0, ly0, lx1, ly1, max(12.0, ly1 - ly0), len(txt_joined)))
        except Exception:
            text_dict = {}

        # ── Step 2: Scan ALL page drawings cleanly before applying output element cap ───────
        simple_shapes: list[dict] = []
        complex_items: list[dict] = []

        try:
            drawings = page.get_drawings()
            for idx_d, d in enumerate(drawings[:MAX_SCAN_DRAWINGS]):
                r = d.get("rect")
                if not r:
                    continue
                x = max(0.0, (r.x0 - rect.x0) * sx)
                y = max(0.0, (r.y0 - rect.y0) * sy)
                w = max(1.0, (r.x1 - r.x0) * sx)
                h = max(1.0, (r.y1 - r.y0) * sy)
                fill_hex = rgb_to_hex(d.get("fill"))
                stroke_hex = rgb_to_hex(d.get("color"))
                stroke_w = float(d.get("width") or 0) * ((sx + sy) / 2.0)
                fill_op = opt_opacity(d.get("fill_opacity"))
                stroke_op = opt_opacity(d.get("stroke_opacity"))

                if not fill_hex and not stroke_hex:
                    continue
                if w < 1.8 and h < 1.8:
                    continue
                if (fill_hex and fill_op <= 0.01) and (not stroke_hex or stroke_op <= 0.01):
                    continue
                if not fill_hex and stroke_hex and stroke_op <= 0.01:
                    continue

                # Full-bleed page background rect
                if (
                    fill_hex
                    and fill_op >= 0.85
                    and w >= out_width * 0.90
                    and h >= out_height * 0.90
                    and len(simple_shapes) <= 3
                ):
                    bg_color = fill_hex
                    continue

                # Check if drawing is an outlined vector glyph sitting inside/along a text line bbox
                cx_d = x + w / 2.0
                cy_d = y + h / 2.0
                is_glyph = False
                for tx0, ty0, tx1, ty1, lh, tlen in text_line_boxes:
                    line_w = max(1.0, tx1 - tx0)
                    max_x_reach = max(tx1 + 16.0, tx0 + line_w * 1.35)
                    if tx0 - 12 <= cx_d <= max_x_reach and ty0 - 10 <= cy_d <= ty1 + 10:
                        encloses_line = (
                            tlen >= 2
                            and w >= line_w + 3
                            and h >= lh * 0.82
                            and x <= tx0 + 4
                            and x + w >= tx1 - 4
                        )
                        is_container_card = w >= 98 and h >= 55 and (w > lh * 1.9 or h > lh * 1.9)
                        if not encloses_line and not is_container_card:
                            if w <= max(96.0, lh * 1.75) and h <= max(96.0, lh * 1.55):
                                is_glyph = True
                                break

                if is_glyph:
                    hint_col = fill_hex if (fill_hex and fill_op >= 0.15) else stroke_hex
                    if hint_col:
                        glyph_hints.append((x, y, x + w, y + h, hint_col))
                    continue

                # Straight horizontal or vertical hairline/rule/divider (stroked OR thin filled rect!)
                if (h <= 5.5 and w >= 18.0 and w / h >= 4.2) or (w <= 5.5 and h >= 18.0 and h / w >= 4.2):
                    rule_col = stroke_hex or fill_hex
                    rule_op = stroke_op if stroke_hex else fill_op
                    if rule_col and rule_op > 0.05:
                        horiz = w >= h
                        simple_shapes.append({
                            "_z": idx_d,
                            "kind": "line",
                            "x": x,
                            "y": y,
                            "w": w,
                            "h": h,
                            "dx": w if horiz else 0.0,
                            "dy": 0.0 if horiz else h,
                            "stroke": rule_col,
                            "strokeWidth": max(1.5, round(stroke_w if stroke_hex else min(w, h), 1)),
                            "opacity": rule_op,
                            "_raw": d,
                        })
                    continue

                is_rect_like, raw_cr = detect_simple_rect_or_rounded(d, w, h)
                is_ellipse = (not is_rect_like) and detect_ellipse_path(d, w, h)

                if is_rect_like:
                    scaled_cr = round(min(min(w, h) / 2.0, raw_cr * ((sx + sy) / 2.0)), 1) if raw_cr > 0 else 0.0
                    # Small rounded square <= 120px might still be an icon badge frame later — record z & bbox
                    simple_shapes.append({
                        "_z": idx_d,
                        "kind": "rect",
                        "x": x,
                        "y": y,
                        "w": w,
                        "h": h,
                        "fill": fill_hex or "",
                        "stroke": stroke_hex or "",
                        "strokeWidth": max(1.0, round(stroke_w, 1)) if stroke_hex else 0,
                        "fill_op": fill_op,
                        "stroke_op": stroke_op,
                        "cornerRadius": scaled_cr,
                        "_raw": d,
                    })
                    continue

                if is_ellipse:
                    simple_shapes.append({
                        "_z": idx_d,
                        "kind": "ellipse",
                        "x": x,
                        "y": y,
                        "w": w,
                        "h": h,
                        "fill": fill_hex or "",
                        "stroke": stroke_hex or "",
                        "strokeWidth": max(1.0, round(stroke_w, 1)) if stroke_hex else 0,
                        "fill_op": fill_op,
                        "stroke_op": stroke_op,
                        "_raw": d,
                    })
                    continue

                # Complex custom artwork (icons, arrows, triangles, hatched bands, vector illustrations)
                complex_items.append({
                    "_z": idx_d,
                    "x": x,
                    "y": y,
                    "w": w,
                    "h": h,
                    "items": d.get("items") or [],
                    "closePath": bool(d.get("closePath")),
                    "even_odd": bool(d.get("even_odd")),
                    "fill_hex": fill_hex,
                    "stroke_hex": stroke_hex,
                    "fill_op": fill_op,
                    "stroke_op": stroke_op,
                    "stroke_w": stroke_w,
                })
        except Exception:
            pass

        # ── Step 3: Filter horizontal micro-glyph runs & group multi-part vector icon clusters into crisp SVGs ──
        # Detect >= 3 micro-glyph shapes sharing any text line's vertical band (catching glyphs extending beyond OCR tx1)
        micro_glyph_indices: set[int] = set()
        for tx0, ty0, tx1, ty1, lh, tlen in text_line_boxes:
            band_matches = []
            for idx_s, shp in enumerate(simple_shapes):
                if shp["kind"] in ("rect", "ellipse") and shp["w"] <= max(65.0, lh * 1.65) and shp["h"] <= max(75.0, lh * 1.45):
                    cy_s = shp["y"] + shp["h"] / 2.0
                    if ty0 - 12 <= cy_s <= ty1 + 12:
                        sx0, sy0, sx1, sy1 = shp["x"], shp["y"], shp["x"] + shp["w"], shp["y"] + shp["h"]
                        encloses_any = any(
                            len_k >= 2 and lx0 >= sx0 - 3 and ly0 >= sy0 - 3 and lx1 <= sx1 + 3 and ly1 <= sy1 + 3
                            for lx0, ly0, lx1, ly1, _, len_k in text_line_boxes
                        )
                        if not encloses_any and sx1 >= tx0 - 16 and sx0 <= max(tx1 + 320.0, tx0 + (tx1 - tx0) * 1.75):
                            band_matches.append(idx_s)
            if len(band_matches) >= 3:
                for idx_s in band_matches:
                    s = simple_shapes[idx_s]
                    micro_glyph_indices.add(idx_s)
                    if s.get("fill"):
                        glyph_hints.append((s["x"], s["y"], s["x"] + s["w"], s["y"] + s["h"], s["fill"]))

        # Pull overlapping small non-text drawings (<= 135px icon backdrops + inner shapes/lines) into SVG icon clusters
        small_icon_candidates: list[int] = []
        for idx_s, shp in enumerate(simple_shapes):
            if idx_s in micro_glyph_indices:
                continue
            if max(shp["w"], shp["h"]) <= 135:
                sx0, sy0, sx1, sy1 = shp["x"], shp["y"], shp["x"] + shp["w"], shp["y"] + shp["h"]
                encloses_text = any(
                    tx0 >= sx0 - 4 and ty0 >= sy0 - 4 and tx1 <= sx1 + 4 and ty1 <= sy1 + 4
                    for tx0, ty0, tx1, ty1, _, _ in text_line_boxes
                )
                if not encloses_text:
                    small_icon_candidates.append(idx_s)

        clustered_small_indices: set[int] = set()
        for idx_s in small_icon_candidates:
            shp = simple_shapes[idx_s]
            sx0, sy0, sx1, sy1 = shp["x"], shp["y"], shp["x"] + shp["w"], shp["y"] + shp["h"]
            # Check if this small shape overlaps/touches complex_items OR another small non-text shape inside <= 135px
            touches_complex = any(
                ci["x"] <= sx1 + 6 and ci["x"] + ci["w"] >= sx0 - 6 and ci["y"] <= sy1 + 6 and ci["y"] + ci["h"] >= sy0 - 6
                for ci in complex_items
            )
            touches_peer = any(
                other_idx != idx_s
                and simple_shapes[other_idx]["x"] <= sx1 + 4
                and simple_shapes[other_idx]["x"] + simple_shapes[other_idx]["w"] >= sx0 - 4
                and simple_shapes[other_idx]["y"] <= sy1 + 4
                and simple_shapes[other_idx]["y"] + simple_shapes[other_idx]["h"] >= sy0 - 4
                and max(simple_shapes[other_idx]["x"] + simple_shapes[other_idx]["w"], sx1) - min(simple_shapes[other_idx]["x"], sx0) <= 140
                and max(simple_shapes[other_idx]["y"] + simple_shapes[other_idx]["h"], sy1) - min(simple_shapes[other_idx]["y"], sy0) <= 140
                for other_idx in small_icon_candidates
            )
            if (touches_complex or touches_peer) and "_raw" in shp:
                raw = shp["_raw"]
                complex_items.append({
                    "_z": shp["_z"],
                    "x": shp["x"],
                    "y": shp["y"],
                    "w": shp["w"],
                    "h": shp["h"],
                    "items": raw.get("items") or [],
                    "closePath": bool(raw.get("closePath", shp["kind"] != "line")),
                    "even_odd": bool(raw.get("even_odd")),
                    "fill_hex": shp.get("fill") or None,
                    "stroke_hex": shp.get("stroke") or None,
                    "fill_op": shp.get("fill_op", 1.0),
                    "stroke_op": shp.get("stroke_op", shp.get("opacity", 1.0)),
                    "stroke_w": shp.get("strokeWidth", 1.5),
                })
                clustered_small_indices.add(idx_s)

        kept_shapes: list[dict] = [
            shp for idx_s, shp in enumerate(simple_shapes)
            if idx_s not in micro_glyph_indices and idx_s not in clustered_small_indices
        ]

        # Merge fill + stroke duplicates at identical bbox (common on bordered PDF cards!)
        merged_shapes: list[dict] = []
        for shp in kept_shapes:
            if shp["kind"] in ("rect", "ellipse") and merged_shapes:
                prev = merged_shapes[-1]
                if (
                    prev["kind"] == shp["kind"]
                    and abs(prev["x"] - shp["x"]) <= 3.0
                    and abs(prev["y"] - shp["y"]) <= 3.0
                    and abs(prev["w"] - shp["w"]) <= 4.0
                    and abs(prev["h"] - shp["h"]) <= 4.0
                    and bool(prev["fill"]) != bool(shp["fill"])
                ):
                    if not prev["fill"] and shp["fill"]:
                        prev["fill"] = shp["fill"]
                        prev["fill_op"] = shp["fill_op"]
                    if not prev["stroke"] and shp["stroke"]:
                        prev["stroke"] = shp["stroke"]
                        prev["strokeWidth"] = shp["strokeWidth"]
                        prev["stroke_op"] = shp["stroke_op"]
                    prev["cornerRadius"] = max(prev.get("cornerRadius", 0), shp.get("cornerRadius", 0))
                    continue
            merged_shapes.append(shp)

        # Cluster spatially adjacent complex items into cohesive SVG vector elements
        clusters: list[dict] = []
        margin_c = 10.0
        for ci in sorted(complex_items, key=lambda c: c["_z"]):
            placed = False
            for cl in clusters:
                if (
                    ci["x"] <= cl["max_x"] + margin_c
                    and ci["x"] + ci["w"] >= cl["min_x"] - margin_c
                    and ci["y"] <= cl["max_y"] + margin_c
                    and ci["y"] + ci["h"] >= cl["min_y"] - margin_c
                ):
                    cand_w = max(cl["max_x"], ci["x"] + ci["w"]) - min(cl["min_x"], ci["x"])
                    cand_h = max(cl["max_y"], ci["y"] + ci["h"]) - min(cl["min_y"], ci["y"])
                    if cand_w <= 460 and cand_h <= 460:
                        cl["items"].append(ci)
                        cl["min_x"] = min(cl["min_x"], ci["x"])
                        cl["min_y"] = min(cl["min_y"], ci["y"])
                        cl["max_x"] = max(cl["max_x"], ci["x"] + ci["w"])
                        cl["max_y"] = max(cl["max_y"], ci["y"] + ci["h"])
                        cl["_z"] = min(cl["_z"], ci["_z"])
                        placed = True
                        break
            if not placed:
                clusters.append({
                    "_z": ci["_z"],
                    "min_x": ci["x"],
                    "min_y": ci["y"],
                    "max_x": ci["x"] + ci["w"],
                    "max_y": ci["y"] + ci["h"],
                    "items": [ci],
                })

        vector_items: list[tuple[int, dict]] = []
        for shp in merged_shapes:
            if shp["kind"] == "line":
                vector_items.append((
                    shp["_z"],
                    {
                        "id": uid("line"),
                        "type": "line",
                        "x": round(shp["x"], 1),
                        "y": round(shp["y"], 1),
                        "width": round(shp["w"], 1),
                        "height": round(max(2.0, shp["strokeWidth"]), 1),
                        "dx": round(shp["dx"], 1),
                        "dy": round(shp["dy"], 1),
                        "rotation": 0,
                        "opacity": round(shp["opacity"], 2),
                        "locked": False,
                        "visible": True,
                        "stroke": shp["stroke"],
                        "strokeWidth": shp["strokeWidth"],
                        "dashed": False,
                        "arrowStart": False,
                        "arrowEnd": False,
                    },
                ))
            elif shp["kind"] == "ellipse":
                if not shp["fill"] and not shp["stroke"]:
                    continue
                op = shp["fill_op"] if shp["fill"] else shp["stroke_op"]
                vector_items.append((
                    shp["_z"],
                    {
                        "id": uid("ell"),
                        "type": "ellipse",
                        "x": round(shp["x"], 1),
                        "y": round(shp["y"], 1),
                        "width": round(shp["w"], 1),
                        "height": round(shp["h"], 1),
                        "rotation": 0,
                        "opacity": round(op, 2),
                        "locked": False,
                        "visible": True,
                        "fill": shp["fill"] or "transparent",
                        "stroke": shp["stroke"] or "",
                        "strokeWidth": shp["strokeWidth"] if shp["stroke"] else 0,
                        "cornerRadius": 0,
                    },
                ))
            else:
                if not shp["fill"] and not shp["stroke"]:
                    continue
                op = shp["fill_op"] if shp["fill"] else shp["stroke_op"]
                vector_items.append((
                    shp["_z"],
                    {
                        "id": uid("rect"),
                        "type": "rect",
                        "x": round(shp["x"], 1),
                        "y": round(shp["y"], 1),
                        "width": round(shp["w"], 1),
                        "height": round(shp["h"], 1),
                        "rotation": 0,
                        "opacity": round(op, 2),
                        "locked": False,
                        "visible": True,
                        "fill": shp["fill"] or "transparent",
                        "stroke": shp["stroke"] or "",
                        "strokeWidth": shp["strokeWidth"] if shp["stroke"] else 0,
                        "cornerRadius": round(shp.get("cornerRadius", 0.0), 1),
                    },
                ))

        for cl in clusters:
            cw = cl["max_x"] - cl["min_x"]
            ch = cl["max_y"] - cl["min_y"]
            if cw < 4 and ch < 4:
                continue
            svg_el = build_svg_cluster_element(cl["items"], rect, sx, sy)
            if svg_el:
                vector_items.append((cl["_z"], svg_el))

        vector_items.sort(key=lambda item: item[0])
        elements = [item[1] for item in vector_items[:MAX_SHAPES_PER_PAGE]]

        # ── Step 4: Embedded raster images at exact PDF coordinates ────────────────────────
        seen_xrefs = set()
        try:
            for img_info in page.get_images(full=True)[:24]:
                xref = img_info[0]
                if xref in seen_xrefs:
                    continue
                seen_xrefs.add(xref)
                rects = page.get_image_rects(xref)
                if not rects:
                    continue
                extracted = doc.extract_image(xref)
                if not extracted or not extracted.get("image"):
                    continue
                img_bytes = extracted["image"]
                if len(img_bytes) > 2_500_000:
                    continue
                ext = extracted.get("ext", "png").lower()
                mime = "image/jpeg" if ext in ("jpg", "jpeg") else f"image/{ext}"
                src = f"data:{mime};base64,{base64.b64encode(img_bytes).decode('ascii')}"
                nat_w = max(1, int(extracted.get("width") or 400))
                nat_h = max(1, int(extracted.get("height") or 300))
                for ir in rects[:4]:
                    ix = (ir.x0 - rect.x0) * sx
                    iy = (ir.y0 - rect.y0) * sy
                    iw = max(12.0, (ir.x1 - ir.x0) * sx)
                    ih = max(12.0, (ir.y1 - ir.y0) * sy)
                    elements.append({
                        "id": uid("img"),
                        "type": "image",
                        "x": round(ix, 1),
                        "y": round(iy, 1),
                        "width": round(iw, 1),
                        "height": round(ih, 1),
                        "rotation": 0,
                        "opacity": 1,
                        "locked": False,
                        "visible": True,
                        "src": src,
                        "naturalWidth": nat_w,
                        "naturalHeight": nat_h,
                        "radius": 0,
                    })
        except Exception:
            pass

        # ── Step 5: Editable native text boxes (column-split, span-styled & color-sampled) ─
        def local_background_at(cx: float, cy: float) -> str:
            local = bg_color
            for rel in elements:
                if rel.get("type") in ("rect", "ellipse") and rel.get("fill") and rel.get("fill") != "transparent":
                    rx, ry, rw, rh = rel["x"], rel["y"], rel["width"], rel["height"]
                    if rx <= cx <= rx + rw and ry <= cy <= ry + rh:
                        local = rel["fill"]
            return local

        line_segments = []
        try:
            for block_idx, block in enumerate(text_dict.get("blocks", [])):
                if block.get("type") != 0:
                    continue
                for ln in block.get("lines", []):
                    spans = ln.get("spans", [])
                    if not spans:
                        continue
                    # Split line into separate horizontal segments when spans have tab/column gaps
                    cur_seg_spans = []
                    prev_x1 = None
                    for sp in spans:
                        txt = sp.get("text", "")
                        if not txt:
                            continue
                        sb = sp.get("bbox") or ln.get("bbox") or [0, 0, 100, 30]
                        sx0 = (sb[0] - rect.x0) * sx
                        sy0 = (sb[1] - rect.y0) * sy
                        sx1 = (sb[2] - rect.x0) * sx
                        sy1 = (sb[3] - rect.y0) * sy
                        fs_sp = max(8.0, min(180.0, float(sp.get("size") or 12.0) * sy))
                        gap = (sx0 - prev_x1) if prev_x1 is not None else 0.0

                        if cur_seg_spans and gap > max(22.0, fs_sp * 1.15):
                            line_segments.append((block_idx, cur_seg_spans))
                            cur_seg_spans = []

                        font_str = str(sp.get("font") or "")
                        flags = int(sp.get("flags") or 0)
                        sp_bold = bool(flags & 16) or ("bold" in font_str.lower())
                        sp_italic = bool(flags & 2) or ("italic" in font_str.lower()) or ("oblique" in font_str.lower())
                        raw_col = rgb_to_hex(sp.get("color")) or "#000000"

                        sampled_col, glyph_cnt = sample_glyph_style(glyph_hints, sx0, sy0, sx1, sy1)
                        # Outlined OCR layer often stores dummy #000000 regular text while vector glyphs have real ink color!
                        if raw_col in ("#000000", "#010101") and sampled_col:
                            raw_col = sampled_col
                            if fs_sp >= 38.0 and glyph_cnt >= 2:
                                sp_bold = True
                        elif raw_col in ("#000000", "#010101") and glyph_cnt == 0:
                            bg_l = local_background_at((sx0 + sx1) / 2.0, (sy0 + sy1) / 2.0)
                            if hex_luminance(bg_l) < 0.35:
                                raw_col = "#F8FAFC"

                        cur_seg_spans.append({
                            "text": txt,
                            "fontSize": fs_sp,
                            "fontName": font_str,
                            "bold": sp_bold,
                            "italic": sp_italic,
                            "color": raw_col,
                            "x0": sx0,
                            "y0": sy0,
                            "x1": sx1,
                            "y1": sy1,
                        })
                        prev_x1 = sx1
                    if cur_seg_spans:
                        line_segments.append((block_idx, cur_seg_spans))
        except Exception:
            pass

        # Group vertical lines ONLY when inside the same block, aligned horizontally, tight vertical spacing & uniform font size
        grouped_boxes: list[dict] = []
        for block_idx, seg_spans in line_segments:
            full_line_txt = "".join(s["text"] for s in seg_spans).rstrip()
            if not full_line_txt.strip():
                continue
            sx0 = min(s["x0"] for s in seg_spans)
            sy0 = min(s["y0"] for s in seg_spans)
            sx1 = max(s["x1"] for s in seg_spans)
            sy1 = max(s["y1"] for s in seg_spans)
            primary = next((s for s in seg_spans if s["text"].strip()), seg_spans[0])
            fs = primary["fontSize"]

            # Normalize spans inside this single line segment
            norm_spans = []
            for sp in seg_spans:
                if (
                    norm_spans
                    and norm_spans[-1]["color"] == sp["color"]
                    and norm_spans[-1]["bold"] == sp["bold"]
                    and norm_spans[-1]["italic"] == sp["italic"]
                ):
                    norm_spans[-1]["text"] += sp["text"]
                else:
                    norm_spans.append({
                        "text": sp["text"],
                        "bold": sp["bold"],
                        "italic": sp["italic"],
                        "color": sp["color"],
                    })

            if grouped_boxes:
                prev = grouped_boxes[-1]
                v_gap = sy0 - prev["y1"]
                x_shift = abs(sx0 - prev["x0"])
                same_block = prev["block_idx"] == block_idx
                size_close = abs(prev["fontSize"] - fs) <= max(2.0, fs * 0.14)
                both_simple = (len(prev["span_lines"][-1]) == 1 and len(norm_spans) == 1)
                same_style = (
                    both_simple
                    and prev["span_lines"][-1][0]["color"] == norm_spans[0]["color"]
                    and prev["span_lines"][-1][0]["bold"] == norm_spans[0]["bold"]
                    and prev["span_lines"][-1][0]["italic"] == norm_spans[0]["italic"]
                )
                if (
                    same_block
                    and size_close
                    and same_style
                    and -4.0 <= v_gap <= fs * 0.65
                    and x_shift <= max(20.0, fs * 1.1)
                ):
                    prev["span_lines"].append(norm_spans)
                    prev["x0"] = min(prev["x0"], sx0)
                    prev["y0"] = min(prev["y0"], sy0)
                    prev["x1"] = max(prev["x1"], sx1)
                    prev["y1"] = max(prev["y1"], sy1)
                    continue

            grouped_boxes.append({
                "block_idx": block_idx,
                "span_lines": [norm_spans],
                "fontSize": fs,
                "fontName": primary["fontName"],
                "bold": primary["bold"],
                "italic": primary["italic"],
                "color": primary["color"],
                "x0": sx0,
                "y0": sy0,
                "x1": sx1,
                "y1": sy1,
            })

        # Compute sibling X ceiling per text box so 1-line headings don't wrap unexpectedly without hitting adjacent columns
        for i_g, grp in enumerate(grouped_boxes):
            line_strs = []
            rich_runs: list[dict] = []
            for l_idx, sp_line in enumerate(grp["span_lines"]):
                if l_idx > 0:
                    line_strs.append("\n")
                    rich_runs.append({"text": "\n", "bold": grp["bold"], "italic": grp["italic"], "color": grp["color"]})
                line_strs.append("".join(s["text"] for s in sp_line))
                for s in sp_line:
                    rich_runs.append({
                        "text": s["text"],
                        "bold": s["bold"],
                        "italic": s["italic"],
                        "color": s["color"],
                    })

            full_text = "".join(line_strs).strip()
            if not full_text:
                continue

            tx = min(max(0.0, grp["x0"]), max(0.0, float(out_width) - 24.0))
            ty = max(0.0, grp["y0"])
            raw_w = max(24.0, grp["x1"] - grp["x0"])
            raw_h = max(16.0, grp["y1"] - grp["y0"])

            # Find closest sibling box directly to the right on overlapping vertical band
            right_limit = float(out_width - 24)
            for j_g, other in enumerate(grouped_boxes):
                if j_g == i_g:
                    continue
                if other["x0"] > grp["x0"] + raw_w * 0.65:
                    if not (other["y1"] < grp["y0"] - 4 or other["y0"] > grp["y1"] + 4):
                        right_limit = min(right_limit, max(grp["x1"] + 16.0, other["x0"] - 10.0))

            extra_w = max(24.0, raw_w * 0.10 + grp["fontSize"] * 0.85)
            tw = min(max(44.0, raw_w + extra_w), max(44.0, right_limit - tx))
            th = max(20.0, raw_h + 6.0)

            has_multi_styles = len({(r["bold"], r["italic"], r["color"]) for r in rich_runs if r["text"].strip()}) > 1

            text_el = {
                "id": uid("txt"),
                "type": "text",
                "x": round(tx, 1),
                "y": round(ty, 1),
                "width": round(max(24.0, min(float(out_width) - tx, tw)), 1),
                "height": round(th, 1),
                "rotation": 0,
                "opacity": 1,
                "locked": False,
                "visible": True,
                "text": full_text,
                "fontSize": round(grp["fontSize"], 1),
                "fontFamily": map_font_family(grp["fontName"], grp["italic"]),
                "fill": grp["color"],
                "bold": grp["bold"],
                "italic": grp["italic"],
                "underline": False,
                "strike": False,
                "align": "left",
                "lineHeight": 1.22,
                "letterSpacing": 0,
            }
            if has_multi_styles:
                text_el["spans"] = rich_runs

            elements.append(text_el)

        pages.append({
            "id": uid("page"),
            "title": f"Slide {page_idx + 1}",
            "background": {"type": "solid", "color": bg_color},
            "elements": elements,
        })

    return {"width": out_width, "height": out_height, "pages": pages}


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.stderr.write("Usage: naixte_pdf_extract.py <pdf_path>\n")
        sys.exit(2)
    result = extract_pdf(sys.argv[1])
    sys.stdout.write(json.dumps(result, ensure_ascii=True))
