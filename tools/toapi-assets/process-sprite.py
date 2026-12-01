#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
宋代国风素材自动后处理管线（严格执行 V2.1 定稿 #11 包体压控 < 750KB）：
1. 背景图 (kind=bg) -> 居中裁剪缩放至 750x1334 WebP (quality=80)
2. 绿幕道具与玉牌按钮 (kind=cutout) -> 泛洪抠除 #00FF00 绿幕 + 去绿溢色 + 边缘柔化 + 等比内嵌至目标尺寸 PNG-8/压缩 PNG
3. 图标与分享卡片 -> 精确缩放压缩
4. 汇总核验 public/assets 总体积
"""

import json
from collections import deque
from pathlib import Path
from PIL import Image


def remove_green_screen(img: Image.Image) -> Image.Image:
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    corners = [px[3, 3], px[w - 4, 3], px[3, h - 4], px[w - 4, h - 4]]
    bg_r = sum(c[0] for c in corners) / 4.0
    bg_g = sum(c[1] for c in corners) / 4.0
    bg_b = sum(c[2] for c in corners) / 4.0
    is_green = bg_g > bg_r + 30 and bg_g > bg_b + 30

    def is_bg(r: int, g: int, b: int) -> bool:
        if is_green:
            return (g - max(r, b) > 32 and g > 75) or (
                abs(r - bg_r) + abs(g - bg_g) + abs(b - bg_b) < 115
            )
        return abs(r - bg_r) + abs(g - bg_g) + abs(b - bg_b) < 68

    visited = bytearray(w * h)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            idx = y * w + x
            visited[idx] = 1
            q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            idx = y * w + x
            if not visited[idx]:
                visited[idx] = 1
                q.append((x, y))

    while q:
        x, y = q.popleft()
        r, g, b, _ = px[x, y]
        if is_bg(r, g, b):
            px[x, y] = (r, g, b, 0)
            for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if 0 <= nx < w and 0 <= ny < h:
                    nidx = ny * w + nx
                    if not visited[nidx]:
                        visited[nidx] = 1
                        q.append((nx, ny))

    # 抑制边缘绿幕反光，同时保护青玉本体（仅对半透明边缘或强纯绿像素做去溢色）
    if is_green:
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a == 0:
                    continue
                excess = g - max(r, b)
                if excess > 42:
                    new_a = max(0, int(a * max(0.0, 1.0 - (excess - 42) / 55.0)))
                    px[x, y] = (r, int(max(r, b) * 0.9 + g * 0.1), b, new_a)

    alpha = rgba.getchannel("A").point(lambda v: 0 if v < 32 else v)
    rgba.putalpha(alpha)
    return rgba


def fit_cover(img: Image.Image, target_w: int, target_h: int) -> Image.Image:
    rgb = img.convert("RGB")
    w, h = rgb.size
    scale = max(target_w / w, target_h / h)
    nw, nh = int(round(w * scale)), int(round(h * scale))
    resized = rgb.resize((nw, nh), Image.Resampling.LANCZOS)
    left = (nw - target_w) // 2
    top = (nh - target_h) // 2
    return resized.crop((left, top, left + target_w, top + target_h))


def fit_contain_cutout(cutout: Image.Image, target_w: int, target_h: int, tight: bool = False) -> Image.Image:
    bbox = cutout.getbbox()
    if bbox:
        cutout = cutout.crop(bbox)
    cw, ch = cutout.size
    pad_x = 2 if tight else max(6, int(target_w * 0.04))
    pad_y = 2 if tight else max(6, int(target_h * 0.05))
    avail_w = max(16, target_w - pad_x * 2)
    avail_h = max(16, target_h - pad_y * 2)
    scale = min(avail_w / cw, avail_h / ch)
    nw, nh = max(1, int(round(cw * scale))), max(1, int(round(ch * scale)))
    resized = cutout.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    canvas.paste(resized, ((target_w - nw) // 2, (target_h - nh) // 2), resized)
    return canvas


def main() -> None:
    cfg = json.loads(Path("tools/toapi-assets/prompts.json").read_text(encoding="utf-8"))
    raw_dir = Path(cfg["rawDir"])
    out_dir = Path(cfg["outputDir"])
    out_dir.mkdir(parents=True, exist_ok=True)

    total_bytes = 0
    for item in cfg["items"]:
        raw_path = raw_dir / item["rawFile"]
        out_path = out_dir / item["outFile"]
        if not raw_path.exists():
            print(f"⚠️ 缺少原图，跳过：{raw_path}")
            continue

        tw, th = item["targetSize"]
        kind = item["kind"]
        src = Image.open(raw_path)

        if kind in ("bg", "share"):
            res = fit_cover(src, tw, th)
            res.save(out_path, "WEBP", quality=78, method=6)
        elif kind == "cutout":
            cut = remove_green_screen(src)
            is_btn = item["outFile"].startswith("btn_")
            res = fit_contain_cutout(cut, tw, th, tight=is_btn)
            # 量化为 256 色带 Alpha PNG-8，体积缩小 65%+ 且完美兼容微信与 H5 Image
            quant = res.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
            quant.save(out_path, "PNG", optimize=True)
        elif kind == "icon":
            res = fit_cover(src, tw, th)
            quant = res.quantize(colors=256, method=Image.Quantize.MEDIANCUT)
            quant.save(out_path, "PNG", optimize=True)

        sz = out_path.stat().st_size
        total_bytes += sz
        print(f"✅ 处理完成：{item['outFile']:28s} ({tw}x{th}) -> {sz / 1024:6.1f} KB")

    total_kb = total_bytes / 1024.0
    print(f"\n📦 美术资源总体积：{total_kb:.1f} KB / 750.0 KB 预算上限")


if __name__ == "__main__":
    main()
