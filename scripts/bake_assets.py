#!/usr/bin/env python3
"""
Deterministic 3D Realistic Frozen Aurora Pre-Baked Media Pipeline
Target Hardware: TCL 40S5K_N Smart TV (1920x1080, 1 GB RAM, ARM Mali-G31)
Theme: "คืนแห่งความทรงจำ" (Christmas Memory Night 2026)

Generates lightweight, pre-baked stage backdrops, refractive ice slabs (zero live
backdrop-filter), rime-ice corner overlays, bokeh sprite sheet, transparent
Photobooth PNG frames with crisp Thai typography, and tbl_media_variants manifest.json.

Outputs into:
  - assets-baked/
  - public/baked/ (exact mirror)
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

# ---------------------------------------------------------------------------
# Design System Tokens (docs/DESIGN.md — 3D Realistic Frozen Aurora)
# ---------------------------------------------------------------------------
HEX_PALETTE = {
    "sky_top": "#051326",
    "sky_mid": "#0C233F",
    "ice_slab": "#08182E",
    "aurora_emerald": "#2ED8A3",
    "snow_horizon": "#B8E3F2",
    "ice_rim": "#E6F7FF",
    "fairy_gold": "#F6C453",
    "velvet_crimson": "#B71C2B",
    "ink": "#F7FBFF",
    "ink_muted": "#A8C4DC",
}

THAI_STAMP = "คืนแห่งความทรงจำ • 2026 • อ้ายมาสี่คน"

REPO_ROOT = Path(__file__).resolve().parent.parent
ASSETS_DIR = REPO_ROOT / "assets-baked"
PUBLIC_BAKED_DIR = REPO_ROOT / "public" / "baked"


def hex_to_rgb(hex_color: str) -> Tuple[int, int, int]:
    h = hex_color.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


RGB = {k: np.array(hex_to_rgb(v), dtype=np.float32) for k, v in HEX_PALETTE.items()}


# ---------------------------------------------------------------------------
# Deterministic Value Noise & Utility Math (NumPy Vectorized)
# ---------------------------------------------------------------------------
def value_noise_2d(
    height: int,
    width: int,
    grid_y: int,
    grid_x: int,
    rng: np.random.Generator,
) -> np.ndarray:
    """Smooth bicubic-like interpolated deterministic 2D value noise in [0, 1]."""
    grid = rng.random((grid_y + 1, grid_x + 1), dtype=np.float32)
    ys = np.linspace(0, grid_y - 1e-5, height, dtype=np.float32)
    xs = np.linspace(0, grid_x - 1e-5, width, dtype=np.float32)

    y0 = np.floor(ys).astype(np.int32)
    x0 = np.floor(xs).astype(np.int32)
    fy = ys - y0
    fx = xs - x0
    # Quintic smoothstep
    sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10)

    c00 = grid[np.ix_(y0, x0)]
    c10 = grid[np.ix_(y0, x0 + 1)]
    c01 = grid[np.ix_(y0 + 1, x0)]
    c11 = grid[np.ix_(y0 + 1, x0 + 1)]

    top = c00 * (1.0 - sx[None, :]) + c10 * sx[None, :]
    bot = c01 * (1.0 - sx[None, :]) + c11 * sx[None, :]
    return top * (1.0 - sy[:, None]) + bot * sy[:, None]


def fbm_2d(
    height: int,
    width: int,
    octaves: List[Tuple[int, int, float]],
    seed: int,
) -> np.ndarray:
    rng = np.random.default_rng(seed)
    acc = np.zeros((height, width), dtype=np.float32)
    total_w = 0.0
    for gy, gx, w in octaves:
        acc += w * value_noise_2d(height, width, gy, gx, rng)
        total_w += w
    return acc / max(total_w, 1e-6)


def rounded_rect_mask(width: int, height: int, radius: int) -> np.ndarray:
    """Antialiased rounded rectangle mask [0..1] via 2x supersampling."""
    ss = 2
    img = Image.new("L", (width * ss, height * ss), 0)
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle(
        [0, 0, width * ss - 1, height * ss - 1],
        radius=radius * ss,
        fill=255,
    )
    img = img.resize((width, height), Image.Resampling.LANCZOS)
    return np.asarray(img, dtype=np.float32) / 255.0


# ---------------------------------------------------------------------------
# Thai Text Rendering (Windows WPF DirectWrite for Perfect Tone-Mark Stacking)
# ---------------------------------------------------------------------------
def render_text_rgba(
    text: str,
    font_size: int,
    color_hex: str,
    font_family: str = "Leelawadee UI",
    bold: bool = True,
    letter_spacing: float = 0.0,
) -> Image.Image:
    """
    Renders Thai/Latin text onto a tightly-cropped transparent RGBA Image.
    Uses Windows WPF DirectWrite (PresentationCore) when available so Thai
    combining vowels & tone marks (คืน, แห่ง, จำ, อ้าย, สี่) stack cleanly
    without libraqm. Falls back to Pillow TrueType fonts cleanly.
    """
    if sys.platform == "win32":
        try:
            return _render_text_wpf(text, font_size, color_hex, font_family, bold)
        except Exception as exc:
            print(f"[WARN] WPF DirectWrite fallback triggered: {exc}")

    return _render_text_pillow(text, font_size, color_hex, bold)


def _render_text_wpf(
    text: str,
    font_size: int,
    color_hex: str,
    font_family: str,
    bold: bool,
) -> Image.Image:
    import base64

    codepoints = ",".join(str(ord(ch)) for ch in text)
    weight = "Bold" if bold else "Normal"
    pad = max(16, int(font_size * 0.6))

    fd, tmp_path = tempfile.mkstemp(suffix=".png")
    os.close(fd)

    ps_script = f"""
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore, PresentationFramework, WindowsBase
$codes = @({codepoints})
$text = -join ($codes | ForEach-Object {{ [char]$_ }})
$ff = New-Object System.Windows.Media.FontFamily('{font_family}')
$tf = New-Object System.Windows.Media.Typeface($ff, [System.Windows.FontStyles]::Normal, [System.Windows.FontWeights]::{weight}, [System.Windows.FontStretches]::Normal)
$color = [System.Windows.Media.ColorConverter]::ConvertFromString('{color_hex}')
$brush = New-Object System.Windows.Media.SolidColorBrush($color)
$ft = New-Object System.Windows.Media.FormattedText($text, [System.Globalization.CultureInfo]::GetCultureInfo('th-TH'), [System.Windows.FlowDirection]::LeftToRight, $tf, {float(font_size)}, $brush, 1.0)
$w = [int][Math]::Ceiling($ft.Width) + {pad * 2}
$h = [int][Math]::Ceiling($ft.Height) + {pad * 2}
if ($w -lt 8) {{ $w = 8 }}
if ($h -lt 8) {{ $h = 8 }}
$dv = New-Object System.Windows.Media.DrawingVisual
$dc = $dv.RenderOpen()
$dc.DrawText($ft, (New-Object System.Windows.Point({pad}, {pad})))
$dc.Close()
$rtb = New-Object System.Windows.Media.Imaging.RenderTargetBitmap($w, $h, 96, 96, [System.Windows.Media.PixelFormats]::Pbgra32)
$rtb.Render($dv)
$enc = New-Object System.Windows.Media.Imaging.PngBitmapEncoder
$enc.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($rtb))
$fs = [System.IO.File]::Create('{tmp_path}')
try {{
    $enc.Save($fs)
}} finally {{
    $fs.Close()
}}
"""
    encoded = base64.b64encode(ps_script.encode("utf-16le")).decode("ascii")
    try:
        subprocess.run(
            ["powershell", "-NoProfile", "-STA", "-NonInteractive", "-EncodedCommand", encoded],
            capture_output=True,
            text=True,
            check=True,
            timeout=25,
        )
        img = Image.open(tmp_path).convert("RGBA")
        img.load()
        bbox = img.getbbox()
        if bbox:
            x0 = max(0, bbox[0] - 4)
            y0 = max(0, bbox[1] - 4)
            x1 = min(img.width, bbox[2] + 4)
            y1 = min(img.height, bbox[3] + 4)
            img = img.crop((x0, y0, x1, y1))
        return img
    finally:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


def _render_text_pillow(
    text: str,
    font_size: int,
    color_hex: str,
    bold: bool,
) -> Image.Image:
    candidates = [
        r"C:\Windows\Fonts\LeelaUIb.ttf" if bold else r"C:\Windows\Fonts\LeelawUI.ttf",
        r"C:\Windows\Fonts\leelawdb.ttf" if bold else r"C:\Windows\Fonts\leelawad.ttf",
        r"C:\Windows\Fonts\tahomabd.ttf" if bold else r"C:\Windows\Fonts\tahoma.ttf",
        "/usr/share/fonts/truetype/noto/NotoSansThai-Bold.ttf",
        "/usr/share/fonts/truetype/noto/NotoSansThai-Regular.ttf",
    ]
    font = None
    for path in candidates:
        if os.path.exists(path):
            font = ImageFont.truetype(path, font_size)
            break
    if font is None:
        font = ImageFont.load_default()

    dummy = Image.new("RGBA", (1600, 240), (0, 0, 0, 0))
    draw = ImageDraw.Draw(dummy)
    rgb = hex_to_rgb(color_hex)
    draw.text((24, 24), text, font=font, fill=(rgb[0], rgb[1], rgb[2], 255))
    bbox = dummy.getbbox()
    return dummy.crop(bbox) if bbox else dummy


def composite_glow_text(
    canvas: Image.Image,
    text_img: Image.Image,
    center_x: int,
    center_y: int,
    glow_color: Tuple[int, int, int] = (46, 216, 163),
    glow_radius: float = 5.0,
    glow_opacity: float = 0.45,
) -> None:
    """Alpha-composites rendered text with subtle luminous aurora/ice halo."""
    x = center_x - text_img.width // 2
    y = center_y - text_img.height // 2

    if glow_opacity > 0.0:
        alpha = text_img.split()[3]
        glow_layer = Image.new("RGBA", text_img.size, (*glow_color, 0))
        glow_alpha = alpha.filter(ImageFilter.GaussianBlur(radius=glow_radius))
        glow_alpha = glow_alpha.point(lambda a: int(min(255, a * glow_opacity)))
        glow_layer.putalpha(glow_alpha)
        canvas.alpha_composite(glow_layer, (x, y))

    canvas.alpha_composite(text_img, (x, y))


# ---------------------------------------------------------------------------
# 1. Aurora Stage Backdrops (1080p / 720p / 320p WebP)
# ---------------------------------------------------------------------------
def bake_aurora_stage_1080() -> Image.Image:
    """
    Renders a photorealistic 3D winter night stage (1920x1080):
      - Deep midnight navy sky (#051326 -> #0C233F) + crisp winter starfield
      - Volumetric layered emerald aurora curtains (#2ED8A3) with vertical field rays
      - Distant misty alpine horizon + moonlit snowfield (#B8E3F2)
      - Left-shifted snow-dusted evergreen pine silhouette with warm #F6C453 micro-fairy lights
      - Subtle dark-navy right-edge vignette to harmonize with warm room lamp
    """
    W, H = 1920, 1080
    rng = np.random.default_rng(20261225)

    # Coordinate grids
    y_norm = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    x_norm = np.linspace(0.0, 1.0, W, dtype=np.float32)[None, :]

    # 1. Base midnight sky gradient (#051326 zenith -> #0C233F lower sky)
    sky_t = np.clip((y_norm / 0.78) ** 1.15, 0.0, 1.0)
    sky_grad = RGB["sky_top"] * (1.0 - sky_t[:, :, None]) + RGB["sky_mid"] * sky_t[:, :, None]
    img = np.broadcast_to(sky_grad, (H, W, 3)).copy()

    # Subtle horizon atmospheric haze (#B8E3F2 faint cold glow near y=0.72)
    horizon_glow = np.exp(-((y_norm - 0.72) / 0.13) ** 2) * (
        0.16 + 0.06 * np.exp(-((x_norm - 0.44) / 0.35) ** 2)
    )
    img += horizon_glow[:, :, None] * (RGB["snow_horizon"] * 0.75 + RGB["aurora_emerald"] * 0.25)

    # 2. Starfield (crisp cold white & faint ice-blue stars in upper sky)
    star_mask = np.zeros((H, W), dtype=np.float32)
    num_stars = 360
    sx = rng.integers(8, W - 8, size=num_stars)
    sy = rng.integers(8, int(H * 0.68), size=num_stars)
    sb = rng.uniform(0.25, 1.0, size=num_stars) ** 1.8
    for px, py, br in zip(sx, sy, sb):
        # Attenuate stars lower near horizon
        alt_fade = max(0.0, 1.0 - (py / (H * 0.72)) ** 1.6)
        b = br * alt_fade
        if b < 0.04:
            continue
        star_mask[py, px] = max(star_mask[py, px], b)
        if b > 0.45:
            # Tiny 1px optical cross halo
            for dx, dy in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                star_mask[py + dy, px + dx] = max(star_mask[py + dy, px + dx], b * 0.38)
    star_tint = RGB["ice_rim"] * 0.85 + RGB["fairy_gold"] * 0.15
    img += star_mask[:, :, None] * star_tint * 0.9

    # 3. Volumetric Layered Emerald Aurora Curtains (#2ED8A3)
    # Generate smooth 2D turbulence for organic curtain folding & vertical rays
    noise_low = fbm_2d(H // 4, W // 4, [(4, 6, 0.55), (8, 12, 0.30), (16, 24, 0.15)], seed=101)
    noise_low = np.asarray(
        Image.fromarray((noise_low * 255).astype(np.uint8)).resize((W, H), Image.Resampling.BILINEAR),
        dtype=np.float32,
    ) / 255.0

    # Fine vertical magnetic field striations (stretched vertically, crisp horizontally)
    ray_strip = fbm_2d(32, W // 2, [(2, 18, 0.45), (4, 48, 0.35), (8, 110, 0.20)], seed=202)
    ray_field = np.asarray(
        Image.fromarray((ray_strip * 255).astype(np.uint8)).resize((W, H), Image.Resampling.BILINEAR),
        dtype=np.float32,
    ) / 255.0
    ray_field = np.clip((ray_field - 0.25) * 1.65, 0.0, 1.0) ** 1.25

    def add_aurora_ribbon(
        base_curve: np.ndarray,
        upward_height: float,
        downward_soft: float,
        intensity: float,
        x_envelope: np.ndarray,
        ray_mix: float,
        color_core: np.ndarray,
        color_upper: np.ndarray,
        shift_x: float = 0.0,
    ) -> None:
        nonlocal img
        # Perturb curtain base slightly with noise_low
        dy = y_norm - (base_curve[None, :] + (noise_low - 0.5) * 0.075)
        # Sharp luminous lower edge, tall silky upward rays (y < base_curve => dy < 0)
        up_dy = np.maximum(-dy, 0.0)
        down_dy = np.maximum(dy, 0.0)
        up_mask = np.where(
            dy < 0.0,
            np.exp(-((up_dy / upward_height) ** 1.35)),
            np.exp(-((down_dy / downward_soft) ** 2.0)),
        )
        # Bright emission ridge right along the lower fold
        ridge = np.exp(-((dy + 0.012) / 0.028) ** 2.0)
        # Shift ray field horizontally for distinct curtain layers
        shift_px = int(shift_x * W)
        rays = np.roll(ray_field, shift_px, axis=1)
        curtain = up_mask * (1.0 - ray_mix + ray_mix * rays) + ridge * 0.55 * (0.45 + 0.55 * rays)
        curtain *= x_envelope[None, :] * intensity

        # Blend color from rich emerald core to pale ice-teal higher up
        alt_t = np.clip(-dy / (upward_height * 1.15), 0.0, 1.0)[:, :, None]
        ribbon_col = color_core * (1.0 - alt_t) + color_upper * alt_t
        img += curtain[:, :, None] * ribbon_col

    x1d = x_norm[0]
    aurora_emerald = RGB["aurora_emerald"]
    aurora_cyan = np.array([115.0, 240.0, 224.0], dtype=np.float32)
    aurora_deep_teal = np.array([20.0, 148.0, 142.0], dtype=np.float32)

    # Ribbon A: Sweeping main hero emerald curtain arching from upper-left across center-right
    curve_a = 0.42 - 0.13 * np.sin((x1d - 0.08) * math.pi * 1.18) + 0.045 * np.sin(x1d * 7.5 + 0.6)
    env_a = np.exp(-((x1d - 0.48) / 0.44) ** 2.0) * (1.0 - 0.30 * np.clip((x1d - 0.72) / 0.28, 0.0, 1.0))
    add_aurora_ribbon(
        curve_a,
        upward_height=0.23,
        downward_soft=0.032,
        intensity=0.58,
        x_envelope=env_a,
        ray_mix=0.68,
        color_core=aurora_emerald,
        color_upper=aurora_cyan * 0.65 + aurora_deep_teal * 0.35,
        shift_x=0.0,
    )

    # Ribbon B: Secondary sweeping arc weaving deeper above the horizon
    curve_b = 0.51 - 0.08 * np.cos((x1d - 0.25) * math.pi * 1.45) + 0.03 * np.sin(x1d * 10.5 - 1.1)
    env_b = np.exp(-((x1d - 0.58) / 0.46) ** 2.0) * 0.85
    add_aurora_ribbon(
        curve_b,
        upward_height=0.17,
        downward_soft=0.028,
        intensity=0.38,
        x_envelope=env_b,
        ray_mix=0.58,
        color_core=aurora_emerald * 0.85 + RGB["snow_horizon"] * 0.15,
        color_upper=aurora_deep_teal,
        shift_x=0.23,
    )

    # Ribbon C: High ethereal zenith wisp on left-center
    curve_c = 0.26 + 0.07 * np.sin(x1d * 5.2 + 1.8)
    env_c = np.exp(-((x1d - 0.36) / 0.30) ** 2.0)
    add_aurora_ribbon(
        curve_c,
        upward_height=0.15,
        downward_soft=0.035,
        intensity=0.26,
        x_envelope=env_c,
        ray_mix=0.72,
        color_core=aurora_cyan * 0.75 + aurora_emerald * 0.25,
        color_upper=RGB["sky_mid"] * 0.5 + aurora_deep_teal * 0.5,
        shift_x=0.47,
    )

    # 4. Distant Layered Mountain Silhouettes & Soft Snow Mist Horizon (#B8E3F2)
    def ridge_profile(freqs: List[Tuple[float, float, float]], base_y: float) -> np.ndarray:
        prof = np.full(W, base_y, dtype=np.float32)
        for freq, amp, phase in freqs:
            prof -= amp * np.sin(x1d * math.pi * 2.0 * freq + phase)
        return prof

    # Far alpine range
    far_ridge = ridge_profile(
        [(0.7, 0.045, 0.3), (1.9, 0.028, 1.4), (4.3, 0.014, 0.8), (9.5, 0.006, 2.1)],
        base_y=0.735,
    )
    far_mask = np.clip((y_norm - far_ridge[None, :]) / 0.006, 0.0, 1.0)
    far_col = np.array([10.0, 29.0, 54.0], dtype=np.float32) + np.exp(
        -((y_norm - far_ridge[None, :]) / 0.035) ** 2
    )[:, :, None] * (RGB["snow_horizon"] * 0.14)
    img = img * (1.0 - far_mask[:, :, None]) + far_col * far_mask[:, :, None]

    # Mid mountain range
    mid_ridge = ridge_profile(
        [(0.55, 0.038, 2.2), (1.6, 0.022, 0.4), (3.8, 0.012, 2.7), (8.2, 0.005, 0.9)],
        base_y=0.768,
    )
    mid_mask = np.clip((y_norm - mid_ridge[None, :]) / 0.005, 0.0, 1.0)
    mid_col = np.array([7.0, 21.0, 42.0], dtype=np.float32) + np.exp(
        -((y_norm - mid_ridge[None, :]) / 0.025) ** 2
    )[:, :, None] * (RGB["snow_horizon"] * 0.10 + RGB["aurora_emerald"] * 0.05)
    img = img * (1.0 - mid_mask[:, :, None]) + mid_col * mid_mask[:, :, None]

    # Soft valley mist hovering at mountain base
    valley_mist = np.exp(-((y_norm - 0.785) / 0.045) ** 2.0) * (
        0.22 + 0.10 * np.exp(-((x_norm - 0.40) / 0.42) ** 2.0)
    )
    img = img * (1.0 - valley_mist[:, :, None] * 0.55) + (
        RGB["snow_horizon"] * 0.52 + RGB["sky_mid"] * 0.48
    ) * (valley_mist[:, :, None] * 0.55)

    # 5. Wide-Angle Photorealistic Snowfield Foreground (lower ~24%)
    snow_edge = (
        0.792
        - 0.022 * np.sin(x1d * math.pi * 1.2 + 0.3)
        + 0.012 * np.cos(x1d * math.pi * 2.7 - 0.8)
    )
    snow_mask = np.clip((y_norm - snow_edge[None, :]) / 0.004, 0.0, 1.0)
    snow_depth = np.clip((y_norm - snow_edge[None, :]) / (1.0 - snow_edge[None, :]), 0.0, 1.0)

    # Rolling snow drift shading (catches aurora emerald & snow horizon skylight)
    drift_tex = fbm_2d(H // 4, W // 4, [(4, 6, 0.5), (10, 16, 0.35), (22, 34, 0.15)], seed=303)
    drift_tex = np.asarray(
        Image.fromarray((drift_tex * 255).astype(np.uint8)).resize((W, H), Image.Resampling.BILINEAR),
        dtype=np.float32,
    ) / 255.0
    snow_light = 0.24 + 0.24 * (1.0 - snow_depth) ** 1.25 + (drift_tex - 0.5) * 0.16
    snow_col = (
        RGB["sky_mid"] * 0.45
        + RGB["snow_horizon"] * (snow_light[:, :, None] * 0.72)
        + RGB["aurora_emerald"] * ((0.06 + 0.09 * (1.0 - snow_depth))[:, :, None] * env_a[None, :, None])
    )
    # Darken very bottom edge slightly for visual grounding
    ground_shade = 1.0 - 0.45 * (snow_depth ** 1.8)
    snow_col *= ground_shade[:, :, None]
    img = img * (1.0 - snow_mask[:, :, None]) + snow_col * snow_mask[:, :, None]

    # Subtle snow crystal sparkles on foreground drifts
    sparkle_count = 140
    sp_x = rng.integers(20, W - 20, size=sparkle_count)
    sp_y = rng.integers(int(H * 0.81), H - 15, size=sparkle_count)
    for px, py in zip(sp_x, sp_y):
        val = rng.uniform(0.25, 0.75)
        img[py, px] = np.clip(img[py, px] + RGB["ice_rim"] * val, 0, 255)

    # Convert to PIL RGBA to paint organic snow-dusted pines + warm fairy lights
    base_rgb = np.clip(img, 0, 255).astype(np.uint8)
    pil_img = Image.fromarray(base_rgb, mode="RGB").convert("RGBA")

    # 6. Left-Shifted Snow-Dusted Evergreen Pine Silhouettes + Warm #F6C453 Fairy Lights
    # Companion smaller distant pines for atmospheric depth
    _draw_snowy_pine(
        pil_img,
        cx=int(W * 0.045),
        base_y=int(H * 0.835),
        height=int(H * 0.34),
        base_half_w=int(W * 0.055),
        seed=501,
        fairy_lights=False,
        mist_fade=0.42,
    )
    _draw_snowy_pine(
        pil_img,
        cx=int(W * 0.255),
        base_y=int(H * 0.815),
        height=int(H * 0.26),
        base_half_w=int(W * 0.042),
        seed=502,
        fairy_lights=False,
        mist_fade=0.55,
    )
    # Hero off-center left Christmas evergreen pine with warm #F6C453 micro-fairy lights
    _draw_snowy_pine(
        pil_img,
        cx=int(W * 0.155),
        base_y=int(H * 0.915),
        height=int(H * 0.62),
        base_half_w=int(W * 0.105),
        seed=503,
        fairy_lights=True,
        mist_fade=0.0,
    )

    # 7. Right-Edge Warm-Lamp Compensation Vignette (#051326) & Subtle Dithering
    arr = np.asarray(pil_img.convert("RGB"), dtype=np.float32)

    # Right-side deep-navy vignette absorbs warm room lamp spill on the right of the TV
    right_vig = np.clip((x_norm - 0.62) / 0.38, 0.0, 1.0) ** 1.65
    # Gentle top/bottom cinema framing vignette
    edge_vig = np.clip(((y_norm - 0.5) * 2.0) ** 4.0, 0.0, 1.0) * 0.22
    total_vig = np.clip(right_vig * 0.58 + edge_vig, 0.0, 0.72)

    arr = arr * (1.0 - total_vig[:, :, None]) + RGB["sky_top"] * total_vig[:, :, None]

    # Micro-dither (+/- 0.75 LSB) to prevent 8-bit dark navy gradient banding in WebP
    dither = rng.uniform(-0.75, 0.75, size=arr.shape).astype(np.float32)
    arr = np.clip(arr + dither, 0, 255).astype(np.uint8)
    return Image.fromarray(arr, mode="RGB")


def _draw_snowy_pine(
    canvas: Image.Image,
    cx: int,
    base_y: int,
    height: int,
    base_half_w: int,
    seed: int,
    fairy_lights: bool = True,
    mist_fade: float = 0.0,
) -> None:
    """Paints an organic multi-tiered snow-dusted evergreen pine with micro-fairy bokeh."""
    rng = np.random.default_rng(seed)
    tree_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    snow_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    rim_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))

    draw_tree = ImageDraw.Draw(tree_layer)
    draw_snow = ImageDraw.Draw(snow_layer)
    draw_rim = ImageDraw.Draw(rim_layer)

    top_y = base_y - height

    # Subtle trunk at base
    trunk_w = max(5, int(base_half_w * 0.12))
    draw_tree.rectangle(
        [cx - trunk_w // 2, base_y - int(height * 0.14), cx + trunk_w // 2, base_y + 12],
        fill=(6, 15, 28, 255),
    )

    # Organic layered boughs from top to bottom
    tiers = 22 if fairy_lights else 14
    light_anchors: List[Tuple[int, int]] = []

    for i in range(tiers):
        t = i / max(1, tiers - 1)  # 0 at tip, 1 at bottom
        tier_y = int(top_y + t * height * 0.92)
        spread = max(8, int((t ** 0.88) * base_half_w * rng.uniform(0.92, 1.08)))
        bough_drop = int(max(12, (height / tiers) * rng.uniform(1.35, 1.75)))

        # Deep pine-navy body color
        body_col = (
            int(6 + 6 * mist_fade),
            int(20 + 16 * mist_fade),
            int(34 + 24 * mist_fade),
            255,
        )

        # Draw ragged multi-needle organic silhouette for this tier
        pts = [(cx + int(rng.uniform(-4, 4)), tier_y - int(bough_drop * 0.45))]
        sub_branches = 7 if fairy_lights else 5
        # Right side branches (drooping slightly)
        for sb in range(1, sub_branches + 1):
            frac = sb / sub_branches
            bx = cx + int(spread * frac * rng.uniform(0.86, 1.06))
            by = tier_y + int(bough_drop * (frac ** 1.1) * rng.uniform(0.75, 1.15))
            pts.append((bx, by))
            if sb < sub_branches:
                # Inward notch
                nx = cx + int(spread * (frac - 0.08) * 0.82)
                ny = tier_y + int(bough_drop * (frac ** 1.1) * 0.82)
                pts.append((nx, ny))
        # Bottom scalloped center
        pts.append((cx + int(rng.uniform(-6, 6)), tier_y + int(bough_drop * 0.85)))
        # Left side branches
        for sb in range(sub_branches, 0, -1):
            frac = sb / sub_branches
            bx = cx - int(spread * frac * rng.uniform(0.86, 1.06))
            by = tier_y + int(bough_drop * (frac ** 1.1) * rng.uniform(0.75, 1.15))
            pts.append((bx, by))
            if sb > 1:
                nx = cx - int(spread * (frac - 0.08) * 0.82)
                ny = tier_y + int(bough_drop * (frac ** 1.1) * 0.82)
                pts.append((nx, ny))

        draw_tree.polygon(pts, fill=body_col)

        # Snow cap resting softly on upper bough ridges (#B8E3F2 / #E6F7FF)
        if i >= 1:
            snow_alpha = int((140 if fairy_lights else 85) * (1.0 - mist_fade * 0.5))
            snow_col = (184, 227, 242, snow_alpha)
            for side in (-1, 1):
                sx0 = cx + side * int(spread * 0.14)
                sy0 = tier_y + int(bough_drop * 0.12)
                sx1 = cx + side * int(spread * rng.uniform(0.78, 0.96))
                sy1 = tier_y + int(bough_drop * rng.uniform(0.58, 0.78))
                smx = (sx0 + sx1) // 2
                smy = (sy0 + sy1) // 2 - max(3, int(bough_drop * 0.14))
                snow_poly = [
                    (sx0, sy0),
                    (smx, smy),
                    (sx1, sy1),
                    (smx, smy + max(5, int(bough_drop * 0.24))),
                ]
                draw_snow.polygon(snow_poly, fill=snow_col)

        # Subtle emerald aurora rim highlight along right-facing silhouette edge
        rim_x = cx + int(spread * 0.88)
        rim_y = tier_y + int(bough_drop * 0.65)
        draw_rim.ellipse(
            [rim_x - 10, rim_y - 6, rim_x + 8, rim_y + 8],
            fill=(46, 216, 163, int(52 * (1.0 - mist_fade))),
        )

        # Collect organic fairy-light placement candidates inside the hero tree
        if fairy_lights and i >= 2:
            n_lights = 1 if t < 0.35 else (2 if t < 0.7 else 3)
            for _ in range(n_lights):
                lx = cx + int(rng.uniform(-0.72, 0.72) * spread)
                ly = tier_y + int(rng.uniform(0.25, 0.78) * bough_drop)
                light_anchors.append((lx, ly))

    # Soften snow caps and aurora rim slightly for photorealistic integration
    snow_layer = snow_layer.filter(ImageFilter.GaussianBlur(radius=1.6))
    rim_layer = rim_layer.filter(ImageFilter.GaussianBlur(radius=4.0))

    if mist_fade > 0.0:
        # Fade distant trees smoothly into valley mist
        alpha = tree_layer.split()[3].point(lambda a: int(a * (1.0 - mist_fade * 0.52)))
        tree_layer.putalpha(alpha)

    canvas.alpha_composite(tree_layer)
    canvas.alpha_composite(snow_layer)
    canvas.alpha_composite(rim_layer)

    # Warm #F6C453 micro-fairy lights + soft star topper on hero pine
    if fairy_lights:
        glow_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        core_layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        dg = ImageDraw.Draw(glow_layer)
        dc = ImageDraw.Draw(core_layer)

        # Subtle warm star glimmer at treetop
        light_anchors.append((cx, top_y - 4))

        for idx, (lx, ly) in enumerate(light_anchors):
            is_top = idx == len(light_anchors) - 1
            r_glow = 18 if is_top else int(rng.uniform(8, 14))
            r_core = 4 if is_top else int(rng.uniform(2, 3.2))
            dg.ellipse(
                [lx - r_glow, ly - r_glow, lx + r_glow, ly + r_glow],
                fill=(246, 196, 83, 155 if is_top else 115),
            )
            dc.ellipse(
                [lx - r_core, ly - r_core, lx + r_core, ly + r_core],
                fill=(255, 244, 206, 255),
            )

        glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(radius=7.5))
        core_layer = core_layer.filter(ImageFilter.GaussianBlur(radius=0.8))
        canvas.alpha_composite(glow_layer)
        canvas.alpha_composite(core_layer)


# ---------------------------------------------------------------------------
# 2. Pre-Baked Liquid Ice Slab Panel (960x540 RGBA — Zero Live backdrop-filter)
# ---------------------------------------------------------------------------
def bake_ice_slab_panel() -> Image.Image:
    W, H = 960, 540
    radius = 24
    mask = rounded_rect_mask(W, H, radius)

    y_norm = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    x_norm = np.linspace(0.0, 1.0, W, dtype=np.float32)[None, :]

    # Base dark-navy refractive slab (#08182E @ ~62% opacity)
    base_rgb = np.broadcast_to(RGB["ice_slab"], (H, W, 3)).copy()

    # Subtle internal optical caustic sheen (diagonal glass refraction)
    diag = (x_norm * 0.72 + y_norm * 0.95)
    caustic_1 = np.exp(-((diag - 0.32) / 0.16) ** 2.0) * 0.16
    caustic_2 = np.exp(-((diag - 1.18) / 0.22) ** 2.0) * 0.11
    caustic_noise = fbm_2d(H // 2, W // 2, [(4, 6, 0.55), (10, 16, 0.30), (24, 36, 0.15)], seed=701)
    caustic_noise = np.asarray(
        Image.fromarray((caustic_noise * 255).astype(np.uint8)).resize((W, H), Image.Resampling.BILINEAR),
        dtype=np.float32,
    ) / 255.0

    # Top specular cool ice sheen + subtle bottom emerald aurora bounce
    top_sheen = np.exp(-(y_norm / 0.18) ** 1.8) * 0.14
    bot_bounce = np.exp(-((1.0 - y_norm) / 0.25) ** 2.0) * 0.08

    base_rgb += (caustic_1 + top_sheen)[:, :, None] * RGB["ice_rim"]
    base_rgb += (caustic_2 + bot_bounce)[:, :, None] * (RGB["aurora_emerald"] * 0.6 + RGB["snow_horizon"] * 0.4)
    base_rgb += ((caustic_noise - 0.5) * 14.0)[:, :, None]

    # Alpha: ~62% core (158), gently denser toward edges (178) for refractive thickness
    edge_dist_x = np.minimum(x_norm, 1.0 - x_norm)
    edge_dist_y = np.minimum(y_norm, 1.0 - y_norm)
    edge_prox = np.exp(-np.minimum(edge_dist_x * 1.8, edge_dist_y) / 0.065)
    alpha = (158.0 + 22.0 * edge_prox + 8.0 * caustic_1) * mask

    rgba = np.zeros((H, W, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.clip(base_rgb, 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(alpha, 0, 255).astype(np.uint8)
    slab = Image.fromarray(rgba, mode="RGBA")

    # Crisp 1px specular frost rim (#E6F7FF) + subtle 1px inner bevel
    rim_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(rim_layer)
    # Outer 1px specular frost rim
    dr.rounded_rectangle(
        [0, 0, W - 1, H - 1],
        radius=radius,
        outline=(230, 247, 255, 220),
        width=1,
    )
    # Inner soft refraction line
    dr.rounded_rectangle(
        [2, 2, W - 3, H - 3],
        radius=max(1, radius - 2),
        outline=(184, 227, 242, 68),
        width=1,
    )
    # Top-edge concentrated specular glint
    glint = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dg = ImageDraw.Draw(glint)
    dg.line([(radius + 16, 1), (W - radius - 16, 1)], fill=(255, 255, 255, 185), width=1)
    slab.alpha_composite(rim_layer)
    slab.alpha_composite(glint)
    return slab


# ---------------------------------------------------------------------------
# 3. Pre-Baked Rime-Ice Corner Overlay (960x540 RGBA — Locked / Awaiting Reveal)
# ---------------------------------------------------------------------------
def bake_ice_frost_corner_overlay() -> Image.Image:
    W, H = 960, 540
    radius = 24
    mask = rounded_rect_mask(W, H, radius)

    y_norm = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    x_norm = np.linspace(0.0, 1.0, W, dtype=np.float32)[None, :]

    # Distance from each of the 4 corners (elliptical aspect-corrected)
    corners = [
        (0.0, 0.0, 1.08),
        (1.0, 0.0, 0.92),
        (0.0, 1.0, 0.92),
        (1.0, 1.0, 1.08),
    ]
    corner_field = np.zeros((H, W), dtype=np.float32)
    for cx, cy, strength in corners:
        dx = (x_norm - cx) * 1.45
        dy = (y_norm - cy)
        dist = np.sqrt(dx * dx + dy * dy)
        corner_field = np.maximum(corner_field, np.exp(-((dist / 0.30) ** 1.65)) * strength)

    # Smooth multi-octave crystalline rime-ice frost noise (high detail, PNG-efficient)
    frost_tex = fbm_2d(
        H,
        W,
        [(10, 18, 0.34), (24, 42, 0.30), (54, 96, 0.22), (108, 192, 0.14)],
        seed=808,
    )

    # Organic encroaching frost crust — strictly clear in center!
    frost_density = np.clip((corner_field * (0.45 + 0.95 * frost_tex) - 0.18) * 1.55, 0.0, 1.0)
    # Thin rim frost along edges
    edge_px = np.minimum(np.minimum(x_norm * W, (1.0 - x_norm) * W), np.minimum(y_norm * H, (1.0 - y_norm) * H))
    rim_frost = np.exp(-(edge_px / 11.0) ** 1.4) * (0.28 + 0.45 * frost_tex)

    total_frost = np.clip(frost_density * 0.72 + rim_frost * 0.35, 0.0, 0.88) * mask

    # Ice crystal RGB (#E6F7FF -> #FFFFFF at dense tips)
    white = np.array([255.0, 255.0, 255.0], dtype=np.float32)
    t_hi = np.clip(frost_density * 1.1, 0.0, 1.0)[:, :, None]
    rgb = RGB["ice_rim"] * (1.0 - t_hi) + white * t_hi

    rgba = np.zeros((H, W, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(total_frost * 235.0, 0, 255).astype(np.uint8)
    overlay = Image.fromarray(rgba, mode="RGBA")

    # Draw delicate dendritic micro-fractures & ice needles radiating from corners
    crack_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dc = ImageDraw.Draw(crack_layer)
    rng = np.random.default_rng(909)

    def draw_fracture(x0: float, y0: float, angle: float, length: float, depth: int) -> None:
        if depth <= 0 or length < 8.0:
            return
        x1 = x0 + math.cos(angle) * length
        y1 = y0 + math.sin(angle) * length
        alpha = int(min(220, 75 + depth * 45))
        col = (255, 255, 255, alpha) if depth >= 3 else (230, 247, 255, alpha)
        dc.line([(x0, y0), (x1, y1)], fill=col, width=1)
        # Branching crystalline micro-cracks
        for sign in (-1, 1):
            if rng.random() < 0.78:
                branch_len = length * rng.uniform(0.45, 0.72)
                branch_ang = angle + sign * rng.uniform(0.32, 0.72)
                t_split = rng.uniform(0.45, 0.92)
                sx = x0 + (x1 - x0) * t_split
                sy = y0 + (y1 - y0) * t_split
                draw_fracture(sx, sy, branch_ang, branch_len, depth - 1)

    corner_origins = [
        (6, 6, [0.22, 0.58, 0.98, 1.32]),
        (W - 6, 6, [math.pi - 0.24, math.pi - 0.62, math.pi - 1.05]),
        (6, H - 6, [-0.25, -0.65, -1.08]),
        (W - 6, H - 6, [-math.pi + 0.22, -math.pi + 0.58, -math.pi + 0.96, -math.pi + 1.30]),
    ]
    for ox, oy, angles in corner_origins:
        for ang in angles:
            draw_fracture(ox, oy, ang, rng.uniform(52, 92), depth=3)

    # Mask cracks strictly inside rounded rectangle
    crack_arr = np.asarray(crack_layer, dtype=np.float32)
    crack_arr[:, :, 3] *= mask
    overlay.alpha_composite(Image.fromarray(crack_arr.astype(np.uint8), mode="RGBA"))
    return overlay


# ---------------------------------------------------------------------------
# 4. Snow & Bokeh Sprite Sheet (256x64 RGBA, 4 sprites of 64x64)
# ---------------------------------------------------------------------------
def bake_snow_bokeh_sprite_sheet() -> Image.Image:
    sheet = Image.new("RGBA", (256, 64), (0, 0, 0, 0))
    S = 64
    c = S / 2.0

    # --- Sprite 0: Crisp 6-pointed snow crystal (0..64) ---
    s0 = Image.new("RGBA", (S * 2, S * 2), (0, 0, 0, 0))
    d0 = ImageDraw.Draw(s0)
    cc = S
    # Soft frosty aura
    d0.ellipse([cc - 28, cc - 28, cc + 28, cc + 28], fill=(230, 247, 255, 65))
    s0 = s0.filter(ImageFilter.GaussianBlur(radius=6))
    d0 = ImageDraw.Draw(s0)
    for k in range(6):
        ang = k * math.pi / 3.0
        x1 = cc + math.cos(ang) * 44
        y1 = cc + math.sin(ang) * 44
        d0.line([(cc, cc), (x1, y1)], fill=(247, 251, 255, 245), width=3)
        # Dendritic side barbs
        for dist_f, barb_l in [(0.45, 13), (0.72, 10)]:
            bx = cc + math.cos(ang) * (44 * dist_f)
            by = cc + math.sin(ang) * (44 * dist_f)
            for side in (-1, 1):
                bang = ang + side * (math.pi / 3.2)
                d0.line(
                    [(bx, by), (bx + math.cos(bang) * barb_l, by + math.sin(bang) * barb_l)],
                    fill=(230, 247, 255, 225),
                    width=2,
                )
    d0.ellipse([cc - 7, cc - 7, cc + 7, cc + 7], fill=(255, 255, 255, 255))
    sheet.alpha_composite(s0.resize((S, S), Image.Resampling.LANCZOS), (0, 0))

    # --- Sprite 1: Soft snow puff (64..128) ---
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    r = np.sqrt((xx - c + 0.5) ** 2 + (yy - c + 0.5) ** 2) / (S * 0.46)
    puff_a = np.exp(-(r ** 2.2) * 2.8) * np.clip(1.0 - (r / 1.05) ** 6, 0.0, 1.0)
    s1_arr = np.zeros((S, S, 4), dtype=np.uint8)
    core_t = np.clip(1.0 - r * 1.1, 0.0, 1.0)[:, :, None]
    s1_rgb = RGB["snow_horizon"] * (1.0 - core_t) + np.array([255.0, 255.0, 255.0]) * core_t
    s1_arr[:, :, :3] = np.clip(s1_rgb, 0, 255).astype(np.uint8)
    s1_arr[:, :, 3] = np.clip(puff_a * 235.0, 0, 255).astype(np.uint8)
    sheet.alpha_composite(Image.fromarray(s1_arr, mode="RGBA"), (64, 0))

    # --- Sprite 2: Warm gold fairy bokeh (#F6C453, 128..192) ---
    # Realistic optical bokeh disc with soft luminous rim + warm core
    disc = np.clip(1.0 - np.maximum(0.0, (r - 0.72) / 0.24), 0.0, 1.0) ** 1.5
    ring = np.exp(-((r - 0.68) / 0.14) ** 2.0) * 0.45
    core = np.exp(-(r / 0.45) ** 2.0) * 0.65
    gold_a = np.clip((disc * 0.45 + ring + core) * np.clip(1.0 - (r / 1.02) ** 8, 0.0, 1.0), 0.0, 1.0)
    s2_arr = np.zeros((S, S, 4), dtype=np.uint8)
    warm_white = np.array([255.0, 246.0, 214.0], dtype=np.float32)
    s2_rgb = RGB["fairy_gold"] * (1.0 - core[:, :, None]) + warm_white * core[:, :, None]
    s2_arr[:, :, :3] = np.clip(s2_rgb, 0, 255).astype(np.uint8)
    s2_arr[:, :, 3] = np.clip(gold_a * 240.0, 0, 255).astype(np.uint8)
    sheet.alpha_composite(Image.fromarray(s2_arr, mode="RGBA"), (128, 0))

    # --- Sprite 3: Aurora emerald shimmer bokeh (#2ED8A3, 192..256) ---
    dx = np.abs(xx - c + 0.5) / (S * 0.46)
    dy = np.abs(yy - c + 0.5) / (S * 0.46)
    star_flare = np.exp(-(dx * 4.5 + dy * 1.1)) + np.exp(-(dy * 4.5 + dx * 1.1))
    halo = np.exp(-(r / 0.58) ** 2.0) * 0.72
    em_a = np.clip((halo + star_flare * 0.55) * np.clip(1.0 - (r / 1.03) ** 6, 0.0, 1.0), 0.0, 1.0)
    s3_arr = np.zeros((S, S, 4), dtype=np.uint8)
    em_hi = np.clip(np.exp(-(r / 0.28) ** 2.0), 0.0, 1.0)[:, :, None]
    s3_rgb = RGB["aurora_emerald"] * (1.0 - em_hi) + RGB["ice_rim"] * em_hi
    s3_arr[:, :, :3] = np.clip(s3_rgb, 0, 255).astype(np.uint8)
    s3_arr[:, :, 3] = np.clip(em_a * 245.0, 0, 255).astype(np.uint8)
    sheet.alpha_composite(Image.fromarray(s3_arr, mode="RGBA"), (192, 0))

    return sheet


# ---------------------------------------------------------------------------
# 5 & 6. Photobooth Transparent PNG Frames (Single 920x740 & 4-Cut 480x1080)
# ---------------------------------------------------------------------------
def _build_frozen_frame_base(
    width: int,
    height: int,
    windows: List[Tuple[int, int, int, int]],
    window_radius: int,
    seed: int,
) -> Image.Image:
    """
    Creates the Frozen Aurora crystal frame surround with crisp 100% transparent
    photo windows (alpha == 0 inside every window), #E6F7FF specular frost rims,
    #F6C453 gold corner brackets, subtle emerald aurora mist, and crimson seal accent.
    """
    y_norm = np.linspace(0.0, 1.0, height, dtype=np.float32)[:, None]
    x_norm = np.linspace(0.0, 1.0, width, dtype=np.float32)[None, :]

    # Deep midnight navy to slate-blue frozen stock gradient
    bg_grad = RGB["sky_top"] * (1.0 - y_norm[:, :, None] * 0.75) + RGB["sky_mid"] * (y_norm[:, :, None] * 0.75)
    bg = np.broadcast_to(bg_grad, (height, width, 3)).copy()

    # Subtle volumetric emerald aurora shimmer across frame top & bottom margins
    aurora_n = fbm_2d(height // 4, width // 4, [(3, 4, 0.6), (8, 10, 0.4)], seed=seed)
    aurora_n = np.asarray(
        Image.fromarray((aurora_n * 255).astype(np.uint8)).resize((width, height), Image.Resampling.BILINEAR),
        dtype=np.float32,
    ) / 255.0

    top_glow = np.exp(-(y_norm / 0.16) ** 1.6) * (0.16 + 0.18 * aurora_n)
    bot_glow = np.exp(-((1.0 - y_norm) / 0.18) ** 1.6) * (0.18 + 0.22 * aurora_n)
    bg += (top_glow + bot_glow)[:, :, None] * RGB["aurora_emerald"]

    # Corner rime-ice crystal highlight along outer corners
    corner_glow = np.zeros((height, width), dtype=np.float32)
    for cx, cy in [(0.0, 0.0), (1.0, 0.0), (0.0, 1.0), (1.0, 1.0)]:
        d = np.sqrt((x_norm - cx) ** 2 + (y_norm - cy) ** 2)
        corner_glow = np.maximum(corner_glow, np.exp(-((d / 0.22) ** 1.7)))
    bg += (corner_glow * (0.08 + 0.14 * aurora_n))[:, :, None] * RGB["ice_rim"]

    rgba = np.zeros((height, width, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.clip(bg, 0, 255).astype(np.uint8)
    rgba[:, :, 3] = 255

    # Punch crisp antialiased transparent cutouts for every photo window
    ss = 2
    cutout_mask = Image.new("L", (width * ss, height * ss), 255)
    dm = ImageDraw.Draw(cutout_mask)
    for x0, y0, x1, y1 in windows:
        dm.rounded_rectangle(
            [x0 * ss, y0 * ss, x1 * ss, y1 * ss],
            radius=window_radius * ss,
            fill=0,
        )
    cutout_mask = cutout_mask.resize((width, height), Image.Resampling.LANCZOS)
    rgba[:, :, 3] = np.asarray(cutout_mask, dtype=np.uint8)

    frame = Image.fromarray(rgba, mode="RGBA")
    draw = ImageDraw.Draw(frame)

    # Outer specular frost rim (#E6F7FF) + inset warm gold hairline rule (#F6C453)
    draw.rectangle([0, 0, width - 1, height - 1], outline=(230, 247, 255, 225), width=2)
    draw.rectangle([10, 10, width - 11, height - 11], outline=(246, 196, 83, 120), width=1)

    # Decorative gold corner brackets & star glints
    arm = 24 if width >= 700 else 18
    gold_hi = (246, 196, 83, 235)
    ice_hi = (230, 247, 255, 220)
    corners_px = [
        (14, 14, 1, 1),
        (width - 15, 14, -1, 1),
        (14, height - 15, 1, -1),
        (width - 15, height - 15, -1, -1),
    ]
    for cx, cy, dx, dy in corners_px:
        draw.line([(cx, cy), (cx + dx * arm, cy)], fill=gold_hi, width=2)
        draw.line([(cx, cy), (cx, cy + dy * arm)], fill=gold_hi, width=2)
        # Tiny 4-point ice star near corner
        sx, sy = cx + dx * 8, cy + dy * 8
        draw.line([(sx - 4, sy), (sx + 4, sy)], fill=ice_hi, width=1)
        draw.line([(sx, sy - 4), (sx, sy + 4)], fill=ice_hi, width=1)

    # Crisp specular frost bevel around each transparent photo window
    for x0, y0, x1, y1 in windows:
        draw.rounded_rectangle(
            [x0 - 2, y0 - 2, x1 + 2, y1 + 2],
            radius=window_radius + 2,
            outline=(230, 247, 255, 215),
            width=2,
        )
        draw.rounded_rectangle(
            [x0 - 5, y0 - 5, x1 + 5, y1 + 5],
            radius=window_radius + 5,
            outline=(46, 216, 163, 95),
            width=1,
        )

    # Festive subtle Velvet Crimson (#B71C2B) & Gold decorative seal accent above footer text
    return frame


def _draw_festive_divider(
    canvas: Image.Image,
    center_x: int,
    y: int,
    half_span: int,
) -> None:
    """Draws an editorial gold hairline divider with a crimson-gold snowflake diamond center."""
    draw = ImageDraw.Draw(canvas)
    draw.line([(center_x - half_span, y), (center_x - 16, y)], fill=(246, 196, 83, 150), width=1)
    draw.line([(center_x + 16, y), (center_x + half_span, y)], fill=(246, 196, 83, 150), width=1)
    # Velvet Crimson diamond seal with gold rim
    d_pts = [
        (center_x, y - 7),
        (center_x + 7, y),
        (center_x, y + 7),
        (center_x - 7, y),
    ]
    draw.polygon(d_pts, fill=(183, 28, 43, 240), outline=(246, 196, 83, 245))
    # Flanking tiny frost dots
    for off in (-13, 13):
        draw.ellipse([center_x + off - 2, y - 2, center_x + off + 2, y + 2], fill=(230, 247, 255, 220))


def bake_photobooth_frame_single() -> Tuple[Image.Image, List[Dict[str, int]]]:
    W, H = 920, 740
    windows = [(44, 42, 876, 598)]
    frame = _build_frozen_frame_base(W, H, windows, window_radius=14, seed=1101)

    # Subtle decorative divider & footer stamps
    _draw_festive_divider(frame, W // 2, 622, half_span=250)

    # Main Thai Stamp: "คืนแห่งความทรงจำ • 2026 • อ้ายมาสี่คน"
    stamp_img = render_text_rgba(
        THAI_STAMP,
        font_size=31,
        color_hex="#F7FBFF",
        font_family="Leelawadee UI",
        bold=True,
    )
    composite_glow_text(
        frame,
        stamp_img,
        center_x=W // 2,
        center_y=666,
        glow_color=hex_to_rgb("#2ED8A3"),
        glow_radius=4.5,
        glow_opacity=0.45,
    )

    # Subtle gold edition line underneath
    sub_img = render_text_rgba(
        "CHRISTMAS MEMORY NIGHT  •  FROZEN AURORA EDITION",
        font_size=13,
        color_hex="#F6C453",
        font_family="Leelawadee UI",
        bold=False,
    )
    composite_glow_text(
        frame,
        sub_img,
        center_x=W // 2,
        center_y=705,
        glow_color=hex_to_rgb("#F6C453"),
        glow_radius=2.5,
        glow_opacity=0.28,
    )

    meta_windows = [{"x": x0, "y": y0, "width": x1 - x0, "height": y1 - y0} for x0, y0, x1, y1 in windows]
    return frame, meta_windows


def bake_photobooth_frame_4cut() -> Tuple[Image.Image, List[Dict[str, int]]]:
    W, H = 480, 1080
    # 4 clean 16:8 / ~2:1 cutouts stacked vertically
    win_x0, win_x1 = 34, 446
    win_h = 204
    gap = 18
    top_y = 34
    windows = []
    for idx in range(4):
        y0 = top_y + idx * (win_h + gap)
        windows.append((win_x0, y0, win_x1, y0 + win_h))
    # Last window ends at 34 + 3*222 + 204 = 904 -> 176px clean footer space!

    frame = _build_frozen_frame_base(W, H, windows, window_radius=12, seed=1102)

    _draw_festive_divider(frame, W // 2, 934, half_span=155)

    # Main Thai Stamp cleanly sized for 480px width
    stamp_img = render_text_rgba(
        THAI_STAMP,
        font_size=21,
        color_hex="#F7FBFF",
        font_family="Leelawadee UI",
        bold=True,
    )
    # Guard max width inside 480px strip with >= 24px margin on each side
    max_w = W - 48
    if stamp_img.width > max_w:
        scale = max_w / stamp_img.width
        stamp_img = stamp_img.resize(
            (int(stamp_img.width * scale), max(1, int(stamp_img.height * scale))),
            Image.Resampling.LANCZOS,
        )

    composite_glow_text(
        frame,
        stamp_img,
        center_x=W // 2,
        center_y=982,
        glow_color=hex_to_rgb("#2ED8A3"),
        glow_radius=4.0,
        glow_opacity=0.45,
    )

    sub_img = render_text_rgba(
        "FROZEN AURORA  •  4-CUT EDITION",
        font_size=12,
        color_hex="#F6C453",
        font_family="Leelawadee UI",
        bold=False,
    )
    composite_glow_text(
        frame,
        sub_img,
        center_x=W // 2,
        center_y=1025,
        glow_color=hex_to_rgb("#F6C453"),
        glow_radius=2.5,
        glow_opacity=0.25,
    )

    meta_windows = [{"x": x0, "y": y0, "width": x1 - x0, "height": y1 - y0} for x0, y0, x1, y1 in windows]
    return frame, meta_windows


# ---------------------------------------------------------------------------
# Save, Mirror, Hash, and Manifest Builder
# ---------------------------------------------------------------------------
def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def save_webp_under_budget(
    img: Image.Image,
    out_path: Path,
    max_bytes: int | None = None,
    initial_quality: int = 84,
) -> int:
    q = initial_quality
    while True:
        img.save(out_path, format="WEBP", quality=q, method=6)
        size = out_path.stat().st_size
        if max_bytes is None or size <= max_bytes or q <= 55:
            return size
        q -= 4


def main() -> int:
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    PUBLIC_BAKED_DIR.mkdir(parents=True, exist_ok=True)

    records: List[Dict[str, object]] = []

    def register(
        filename: str,
        variant_type: str,
        asset_key: str,
        mime_type: str,
        width: int,
        height: int,
        extra: Dict[str, object] | None = None,
    ) -> None:
        src = ASSETS_DIR / filename
        dst = PUBLIC_BAKED_DIR / filename
        shutil.copy2(src, dst)
        byte_size = src.stat().st_size
        digest = sha256_file(src)
        entry: Dict[str, object] = {
            "asset_key": asset_key,
            "variant_type": variant_type,
            "object_url": f"/baked/{filename}",
            "mime_type": mime_type,
            "width": width,
            "height": height,
            "byte_size": byte_size,
            "sha256": digest,
        }
        if extra:
            entry.update(extra)
        records.append(entry)
        print(f"  [BAKED] {filename:34s} {width:4d}x{height:<4d}  {byte_size:8d} bytes ({byte_size / 1024:6.1f} KB)")

    print("=== Baking 3D Realistic Frozen Aurora Pre-Baked Media ===")

    # 1. Stage Backdrops (1080p / 720p / 320p WebP)
    stage_1080 = bake_aurora_stage_1080()
    save_webp_under_budget(stage_1080, ASSETS_DIR / "aurora-stage-full_1080.webp", max_bytes=250 * 1024, initial_quality=84)
    register("aurora-stage-full_1080.webp", "full_1080", "aurora_stage", "image/webp", 1920, 1080)

    stage_720 = stage_1080.resize((1280, 720), Image.Resampling.LANCZOS)
    save_webp_under_budget(stage_720, ASSETS_DIR / "aurora-stage-card_720.webp", max_bytes=120 * 1024, initial_quality=82)
    register("aurora-stage-card_720.webp", "card_720", "aurora_stage", "image/webp", 1280, 720)

    stage_320 = stage_1080.resize((320, 180), Image.Resampling.LANCZOS)
    save_webp_under_budget(stage_320, ASSETS_DIR / "aurora-stage-thumb_320.webp", max_bytes=24 * 1024, initial_quality=80)
    register("aurora-stage-thumb_320.webp", "thumb_320", "aurora_stage", "image/webp", 320, 180)

    # 2. Pre-Baked Liquid Ice Slab (960x540 RGBA)
    ice_slab = bake_ice_slab_panel()
    ice_slab.save(ASSETS_DIR / "ice-slab-blurred-panel.png", format="PNG", optimize=True)
    register("ice-slab-blurred-panel.png", "overlay_panel", "ice_slab_panel", "image/png", 960, 540)

    # 3. Pre-Baked Rime-Ice Corner Overlay (960x540 RGBA)
    frost_overlay = bake_ice_frost_corner_overlay()
    frost_overlay.save(ASSETS_DIR / "ice-frost-corner-overlay.png", format="PNG", optimize=True)
    register("ice-frost-corner-overlay.png", "overlay_frost", "ice_frost_corner", "image/png", 960, 540)

    # 4. Snow & Bokeh Sprite Sheet (256x64 RGBA)
    sprite_sheet = bake_snow_bokeh_sprite_sheet()
    sprite_sheet.save(ASSETS_DIR / "snow-bokeh-sprite-sheet.png", format="PNG", optimize=True)
    register(
        "snow-bokeh-sprite-sheet.png",
        "sprite_sheet",
        "snow_bokeh_sprites",
        "image/png",
        256,
        64,
        extra={
            "frame_size": {"width": 64, "height": 64},
            "sprites": ["snow_crystal", "snow_puff", "gold_fairy_bokeh", "aurora_emerald_bokeh"],
        },
    )

    # 5. Photobooth Frame Single (920x740 RGBA)
    frame_single, single_windows = bake_photobooth_frame_single()
    frame_single.save(ASSETS_DIR / "photobooth-frame-single.png", format="PNG", optimize=True)
    register(
        "photobooth-frame-single.png",
        "photobooth_frame_single",
        "photobooth_frame_single",
        "image/png",
        920,
        740,
        extra={"stamp_text": THAI_STAMP, "photo_windows": single_windows},
    )

    # 6. Photobooth Frame 4-Cut (480x1080 RGBA)
    frame_4cut, fourcut_windows = bake_photobooth_frame_4cut()
    frame_4cut.save(ASSETS_DIR / "photobooth-frame-4cut.png", format="PNG", optimize=True)
    register(
        "photobooth-frame-4cut.png",
        "photobooth_frame_4cut",
        "photobooth_frame_4cut",
        "image/png",
        480,
        1080,
        extra={"stamp_text": THAI_STAMP, "photo_windows": fourcut_windows},
    )

    # 7. Manifest JSON matching tbl_media_variants
    manifest = {
        "schema_version": "1.0",
        "theme": "คืนแห่งความทรงจำ (3D Realistic Frozen Aurora)",
        "target_hardware": "TCL 40S5K_N (1920x1080, 1 GB RAM, ARM Mali-G31)",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "palette": HEX_PALETTE,
        "tbl_media_variants": records,
    }
    manifest_json = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    (ASSETS_DIR / "manifest.json").write_text(manifest_json, encoding="utf-8")
    (PUBLIC_BAKED_DIR / "manifest.json").write_text(manifest_json, encoding="utf-8")
    print(f"  [MANIFEST] assets-baked/manifest.json & public/baked/manifest.json ({len(records)} variants)")

    # Hard verification assertions
    full_1080_size = (ASSETS_DIR / "aurora-stage-full_1080.webp").stat().st_size
    if full_1080_size >= 250 * 1024:
        print(f"[ERROR] aurora-stage-full_1080.webp exceeded 250 KB budget: {full_1080_size} bytes")
        return 1

    # Verify transparent photo windows in both photobooth frames
    for fname, wins in [
        ("photobooth-frame-single.png", single_windows),
        ("photobooth-frame-4cut.png", fourcut_windows),
    ]:
        arr = np.asarray(Image.open(ASSETS_DIR / fname).convert("RGBA"))
        for idx, w in enumerate(wins):
            cx = w["x"] + w["width"] // 2
            cy = w["y"] + w["height"] // 2
            center_alpha = int(arr[cy, cx, 3])
            if center_alpha != 0:
                print(f"[ERROR] {fname} window {idx} center alpha expected 0, got {center_alpha}")
                return 1

    total_kb = sum(r["byte_size"] for r in records) / 1024.0
    print(f"=== ALL CHECKS PASSED (Total baked media: {total_kb:.1f} KB) ===")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
