---
name: "คืนแห่งความทรงจำ (3D Realistic Frozen Aurora)"
description: "Photorealistic 3D winter night stage under volumetric emerald aurora curtains with physical refractive ice-glass slabs, rime-ice crystallization states, and strict state parity across TV and mobile."
stitch_project_id: "15674090200898826399"
stitch_design_system: "assets/canvas_node_node_15406040001940525140"
---

# DESIGN.md — คืนแห่งความทรงจำ (3D Realistic Frozen Aurora)

## Overview

A photorealistic 3D winter night stage inspired by *The Witch on the Holy Night* (*Mahoutsukai no Yoru*), avoiding flat canvas graphics, vector cutouts, or generic SaaS cards. A wide-angle camera looks across a deep snowfield under sweeping emerald aurora ribbons (`#2ED8A3`), volumetric rim lighting, and physical **water-to-ice crystallization** on UI slabs.

## Colors

Deep midnight navy sky (`#051326` → `#0C233F`), volumetric Aurora Emerald (`#2ED8A3`), Snow Horizon (`#B8E3F2`), and translucent dark-navy refractive Liquid Ice Slabs (`#08182E` at 62% opacity) with `1px` specular frost rims (`#E6F7FF`). Festive accents match the room: Warm Fairy Gold (`#F6C453`) and Velvet Crimson Seal (`#B71C2B`).

- **Aurora Emerald:** `#2ED8A3`
- **Midnight Sky:** `#051326` / `#0C233F`
- **Snow Horizon:** `#B8E3F2`
- **Liquid Ice Slab:** `rgba(8, 24, 46, 0.62)` (`bg-surface-card/65`) with `1px` specular frost rim (`#E6F7FF`)
- **Frozen / Locked State:** Rime-ice crust spreading from corners, subtle micro-fractures (`#E6F7FF`), dimmed inner text contrast protection
- **Festive Accents:** `#F6C453` warm fairy gold, `#B71C2B` velvet crimson seal

```yaml
colors:
  primary: "#2ED8A3"
  on-primary: "#051326"
  primary-deep: "#051326"
  on-primary-deep: "#F7FBFF"
  primary-tint: "#0C233F"
  on-primary-tint: "#F7FBFF"
  secondary: "#B71C2B"
  on-secondary: "#F7FBFF"
  secondary-deep: "#7F121D"
  on-secondary-deep: "#F7FBFF"
  secondary-tint: "#2A1422"
  on-secondary-tint: "#F7FBFF"
  surface: "#051326"
  on-surface: "#F7FBFF"
  surface-card: "#08182E"
  on-surface-card: "#F7FBFF"
  surface-linen: "#0C233F"
  on-surface-linen: "#F7FBFF"
  snow-mist: "#B8E3F2"
  on-snow-mist: "#051326"
  ice-rim: "#E6F7FF"
  ice-glow: "#E6F7FF"
  on-ice-glow: "#051326"
  frost-crack: "#FFFFFF"
  gold: "#F6C453"
  on-gold: "#051326"
  gold-trim: "#F6C453"
  gold-wash: "#262318"
  on-gold-wash: "#F6C453"
  ink: "#F7FBFF"
  ink-muted: "#A8C4DC"
  outline: "#E6F7FF"
  outline-subtle: "#243D5C"
  success: "#2ED8A3"
  on-success: "#051326"
  error: "#B71C2B"
  on-error: "#F7FBFF"
```

## Typography

High-contrast Thai display numerals and headers in **Kanit** for 3m TV legibility, paired with **IBM Plex Sans Thai** for body copy and UI labels. Minimum mobile touch target: `48x48 dp`.

```yaml
typography:
  display-lg:
    fontFamily: "Kanit"
    fontSize: 48px
    fontWeight: 600
    lineHeight: 58px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Kanit"
    fontSize: 30px
    fontWeight: 600
    lineHeight: 38px
    letterSpacing: -0.25px
  display-md:
    fontFamily: "Kanit"
    fontSize: 36px
    fontWeight: 500
    lineHeight: 44px
    letterSpacing: -0.25px
  display-md-mobile:
    fontFamily: "Kanit"
    fontSize: 24px
    fontWeight: 500
    lineHeight: 32px
    letterSpacing: 0px
  headline-lg:
    fontFamily: "Kanit"
    fontSize: 34px
    fontWeight: 500
    lineHeight: 42px
    letterSpacing: 0px
  headline-lg-mobile:
    fontFamily: "Kanit"
    fontSize: 22px
    fontWeight: 500
    lineHeight: 30px
    letterSpacing: 0px
  headline-md:
    fontFamily: "Kanit"
    fontSize: 24px
    fontWeight: 500
    lineHeight: 32px
    letterSpacing: 0px
  title-lg:
    fontFamily: "Kanit"
    fontSize: 20px
    fontWeight: 500
    lineHeight: 28px
    letterSpacing: 0px
  body-lg:
    fontFamily: "IBM Plex Sans Thai"
    fontSize: 20px
    fontWeight: 400
    lineHeight: 30px
    letterSpacing: 0px
  body-md:
    fontFamily: "IBM Plex Sans Thai"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-sm:
    fontFamily: "IBM Plex Sans Thai"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "IBM Plex Sans Thai"
    fontSize: 16px
    fontWeight: 500
    lineHeight: 22px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "IBM Plex Sans Thai"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
```

## Layout & Spacing

- **Aspect Ratio:** 16:9 for `/tv` and `/archive`; mobile-first vertical frames (`390px`) for `/play` and `/host`.
- **Depth Hierarchy:**
  1. Sky & Aurora: deep midnight navy (`#051326` → `#0C233F`) with volumetric emerald aurora curtains (`#2ED8A3`).
  2. Environment: photorealistic distant snow horizon (`#B8E3F2`) and snow-dusted evergreen pine tree with warm micro-fairy lights (`#F6C453`) shifted off-center left.
  3. Foreground UI: thick physical ice-glass slabs with refractive edges, internal caustics, and rime-ice frost accumulation at corners when locked or awaiting reveal.
- **Anti-Canvas Constraints:** No flat solid fills on cards, no thick cartoon outlines, no drop-shadow-only elevation, no rainbow confetti clutter.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 24px
  touch-min: 48px
```

## Elevation & Depth

Physical **Liquid Ice Slabs** (`bg-surface-card/65` + internal caustic sheen gradient + `1px` specular `#E6F7FF` rim) over a photorealistic 3D winter night backdrop. Locked/awaiting-reveal states add corner rime-ice crusting and micro-fracture highlights.

## Shapes

Thick physical ice-glass slabs (`12px`–`16px`) with crisp `1px` specular bevels and pill-shaped (`9999px`) state seals.

```yaml
rounded:
  sm: 6px
  DEFAULT: 12px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

- **State & Parity Mapping:**
  - `current_scene`: `lobby` | `costume` | `game` | `photobooth` | `gift` | `memory`
  - `costume_revealed`: frosted-locked checklist → fractured-ice podium reveal
  - `reveal_state`: `pending` | `spinning` | `opened` (carousel ice-box → crystal pop-up)
  - `show_on_tv`: strict consent gate for `/tv` polaroid wall and `/archive`
  - `is_shown`: sequential spotlight reveal on Memory Wall with author attribution
- **Hardware-Safe:** GPU `transform` and `opacity` only.

```yaml
motion:
  state-change:
    duration: 180ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 420ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Atmospheric, cinematic winter-night Thai copy with explicit consent and attribution labels (`แสดงบนจอทีวี`, `ผู้ส่งความทรงจำ`, `กำลังฉาย`).

---

## Appendix A — Room-Lighting & TCL 40S5K_N Hardware Compliance

### 1. TCL 40S5K_N Smart TV Hardware Envelope (1 GB RAM / Mali-G31)

| Constraint | Specification / Policy | Enforcement |
| :--- | :--- | :--- |
| **Target Device** | TCL 40S5K_N (Android TV / WebView, 1920×1080 FHD, **1 GB RAM**, ARM **Mali-G31** GPU) | Pre-baked media pipeline only; zero realtime 3D / WebGL shaders on TV |
| **Backdrop Budget** | `aurora-stage-full_1080.webp` (`1920×1080`) **< 250 KB** on disk; `720p` card & `320px` thumb variants for mobile/archive grids | Single decoded fullscreen texture cached on TV (`~8.3 MB` RGBA VRAM) |
| **Zero Live Blur** | **NEVER** use CSS `backdrop-filter: blur(...)` or SVG `<feGaussianBlur>` on `/tv` | Composite pre-baked `ice-slab-blurred-panel.png` (`960×540` RGBA) + `ice-frost-corner-overlay.png` via standard alpha blending |
| **Particle Budget** | Single lightweight sprite sheet `snow-bokeh-sprite-sheet.png` (`256×64`, 4× `64×64` sprites) | Max 24–32 simultaneous DOM/Canvas particles animated exclusively via `transform: translate3d()` and `opacity` |
| **Composite Layers** | Keep active GPU layer count strictly bounded (`<= 8` promoted layers on `/tv`) | Avoid `will-change: transform` sprawl; unload off-scene media immediately on `current_scene` switch |
| **Variant Tiers** | Serve `thumb_320`, `card_720`, `full_1080` per `tbl_media_variants` | Never load `1080p` assets inside mobile lists or thumbnail grids |

### 2. Physical Room Lighting & Reflection Calibration

The living room stage for **"คืนแห่งความทรงจำ"** has fixed physical light sources surrounding the 40-inch TV:

1. **Christmas Tree on the Left:**
   - The real decorated evergreen tree with warm fairy lights sits immediately to the **left** of the TV.
   - **Stage Harmonization:** The pre-baked `aurora-stage-*.webp` backdrop places the snow-dusted pine silhouette with subtle warm `#F6C453` micro-fairy bokeh **off-center left**, creating seamless visual continuity from the physical tree into the digital winter landscape.
2. **Warm Room Lamp on the Right:**
   - A warm ambient lamp illuminates the **right** side of the room and casts oblique warm glare toward the right third of the screen.
   - **Stage Harmonization:** A gentle deep-navy vignette (`#051326`) anchors the **right edge** of `aurora-stage-*.webp`, absorbing warm lamp spill so white Thai typography (`#F7FBFF`) and `#2ED8A3` aurora accents remain crisp and unwashed from 3 meters away.
3. **Red-White Holiday Backdrop Reflection Balance:**
   - Red and white physical holiday decor reflects softly across the semi-gloss TV panel.
   - **Stage Harmonization:** Using a deep midnight-navy base (`#051326` → `#0C233F`) and dark-navy translucent ice slabs (`#08182E` @ 62% opacity) prevents bright white screen bloom that would fight the room's red-white backdrop, while `#B71C2B` (Velvet Crimson Seal) and `#E6F7FF` (Ice Rim) tie the on-screen accent grammar directly to the surrounding room palette without chromatic halation.
4. **3-Meter Viewing Ergonomics:**
   - All primary TV titles, timers, and revealed memory quotes use high-contrast `#F7FBFF` ink over pre-baked dark-navy ice slabs (`>= 10:1` effective contrast ratio) with **Kanit** numerals/headers (`34px–48px`) and **IBM Plex Sans Thai** body text (`>= 20px` on `/tv`).
