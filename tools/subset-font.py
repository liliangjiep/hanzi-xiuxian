#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
书法字体按需子集化脚本（落实 V2.1 定稿 #10：防 20MB 源字体撑爆 2.5MB 主包）
自动扫描 src/ 下所有中文字符、英文数字与标点，裁剪开源 OFL-1.1 字体至 < 350KB WOFF2。
用法：将源字体放到 tools/fonts/source.ttf 后执行 `npm run subset:font`
"""

import re
from pathlib import Path


def collect_project_chars(src_dir: Path) -> str:
    base_ascii = "".join(chr(i) for i in range(32, 127))
    cn_punct = "，。！？、：；“”‘’（）【】《》—…·×÷±％"
    chars = set(base_ascii + cn_punct)
    for p in src_dir.rglob("*.ts"):
        text = p.read_text(encoding="utf-8", errors="ignore")
        for ch in text:
            if ord(ch) > 127:
                chars.add(ch)
    return "".join(sorted(chars))


def main() -> None:
    src_dir = Path("src")
    charset = collect_project_chars(src_dir) if src_dir.exists() else ""
    out_charset = Path("tools/charset-used.txt")
    out_charset.write_text(charset, encoding="utf-8")
    print(f"📝 已扫描项目实际使用字符数：{len(charset)} 字 -> {out_charset}")

    source_ttf = Path("tools/fonts/source.ttf")
    if not source_ttf.exists():
        print("ℹ️ 未放入本地 tools/fonts/source.ttf，H5 使用 Google Fonts Ma Shan Zheng 在线子集，微信端使用系统楷体/分包字体安全降级。")
        return

    try:
        from fontTools.subset import main as subset_main

        out_woff2 = Path("public/assets/xiuxian-subset.woff2")
        subset_main([
            str(source_ttf),
            f"--text={charset}",
            "--flavor=woff2",
            f"--output-file={out_woff2}",
            "--layout-features=*",
        ])
        kb = out_woff2.stat().st_size / 1024
        print(f"✅ 书法子集字体已生成：{out_woff2} ({kb:.1f} KB / 350 KB 上限)")
    except ImportError:
        print("⚠️ 如需离线构建 WOFF2，请先运行: pip install fonttools brotli")


if __name__ == "__main__":
    main()
