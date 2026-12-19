# Stitch Export Catalog — คืนแห่งความทรงจำ (3D Realistic Frozen Aurora)

- **Stitch Project ID:** `15674090200898826399`
- **Design System Asset:** `assets/canvas_node_node_15406040001940525140` (`docs/DESIGN.md`)
- **Total Exported Screens:** **17 / 17**

## Screen Mapping & State Parity Matrix

| # | Exported File | Stitch Screen ID | Stitch Title | Dimensions (Device) | App Route | State & Parity Notes |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `TVMemoryStage.html` | `node_15999188874456712669` | TV Memory Stage (16:9) | `1280×1024` (DESKTOP) | `/tv` | `current_scene = 'memory'`; sequential full-screen spotlight reveal (`is_shown = true`) with mandatory author attribution (`ผู้ส่งความทรงจำ`), optional photobooth attachment, and pre-baked aurora + ice-slab chrome. |
| 2 | `MobileMemoryCompanion.html` | `node_8736855282261788583` | Mobile Memory Companion | `390×1598` (MOBILE) | `/play` | `current_scene = 'memory'`; participant postcard composer (non-anonymous author badge), optional photobooth photo picker, submission status (`รอโฮสต์เปิดบนจอทีวี` / `กำลังฉาย`), `>= 48dp` touch targets. |
| 3 | `TVLobbyQR.html` | `node_18258827486467107220` | TV Lobby & QR Join | `1280×1024` (DESKTOP) | `/tv` | `current_scene = 'lobby'`; high-contrast QR join slab, room code, live participant roster check-in chips (`กำลังเชื่อมต่อ`), left-shifted pine + right vignette lighting balance. |
| 4 | `TVCostumeLocked.html` | `node_17145269301834604115` | TV Costume Voting (Locked) | `1280×1024` (DESKTOP) | `/tv` | `current_scene = 'costume'`, `costume_revealed = false`; hides star scores behind frosted rime-ice corner overlays (`ice-frost-corner-overlay.png`) and shows only participant vote-completion checklist. |
| 5 | `TVCostumeReveal.html` | `node_9003451623404517816` | TV Costume Reveal Podium | `1280×1024` (DESKTOP) | `/tv` | `current_scene = 'costume'`, `costume_revealed = true`; fractured-ice reveal transition, average score podium bar chart (1–5 stars, self-vote included), warm gold `#F6C453` winner halo. |
| 6 | `TVGameStage.html` | `node_13983954799091669927` | TV Game Stage & Timer | `1280×1024` (DESKTOP) | `/tv` | `current_scene = 'game'`, `active_game ∈ {headbanz, lipread, blindhit}`; 3m-legible Kanit countdown timer (default `60s`), large Thai word card / matchup pairing slab, frost lock border when paused/expired. |
| 7 | `TVPenaltyWheel.html` | `node_10607831356540112394` | TV Penalty Wheel | `1280×1024` (DESKTOP) | `/tv` | `current_scene = 'game'`, `active_game = 'wheel'`; spinning frozen-aurora penalty wheel with GPU `transform: rotate()` ease-out deceleration, loser badge, and highlighted punishment result seal. |
| 8 | `TVPhotoboothWall.html` | `node_11617445831538022951` | TV Photobooth Wall | `1280×1024` (DESKTOP) | `/tv` | `current_scene = 'photobooth'`; curated polaroid & 4-cut gallery strictly gated by `show_on_tv = true` consent flag, displaying pre-baked `"คืนแห่งความทรงจำ • 2026 • อ้ายมาสี่คน"` frames. |
| 9 | `TVGiftCarousel.html` | `node_15475843593253152602` | TV Gift Box Carousel | `1280×1024` (DESKTOP) | `/tv` | `current_scene = 'gift'`, `reveal_state ∈ {pending, spinning}`; numbered ice-wrapped gift boxes (`#1..#N`, zero hints), horizontal GPU-translated carousel decelerating smoothly toward target pair. |
| 10 | `TVGiftReveal.html` | `node_11212358310362732731` | TV Gift Reveal | `1280×1024` (DESKTOP) | `/tv` | `current_scene = 'gift'`, `reveal_state = 'opened'`; full-focus crystal pop-up card revealing deranged `giver → receiver` match with velvet crimson `#B71C2B` wax-seal accent and SFX `"Fahh"` trigger cue. |
| 11 | `PlayCostumeVote.html` | `node_15220171730362482367` | Play Costume Vote | `390×884` (MOBILE) | `/play` | `current_scene = 'costume'`; mobile costume registration (character name + downscaled photo) and 1–5 star rating cards for every participant (self-vote allowed) with instant saved indicator. |
| 12 | `PlayGameStandby.html` | `node_10607831356540109570` | Play Game Standby | `390×884` (MOBILE) | `/play` | `current_scene = 'game'`; focused `"กำลังเล่นเกม..."` standby slab showing active game title so guests look at the TV, plus pre-round custom Thai word submission drawer. |
| 13 | `PlayPhotoboothStudio.html` | `node_5558433864278892065` | Play Photobooth Studio | `390×896` (MOBILE) | `/play` | `current_scene = 'photobooth'`; Single / 4-Cut mode switcher, WebRTC viewfinder + fallback upload, 3-2-1 countdown ring, locked transparent frame compositor, Download-first then explicit `"ส่งขึ้นจอทีวี"` (`show_on_tv`) consent CTA. |
| 14 | `PlayGiftTicket.html` | `node_16627850709298873078` | Play Gift Ticket | `390×884` (MOBILE) | `/play` | `current_scene = 'gift'`; personal numbered gift ticket slab (`งบ 300 บาท`, zero hints) synced with `reveal_state` (`pending` → `spinning` → `opened`) to mirror TV reveal state. |
| 15 | `HostPinLock.html` | `node_10777634002997187681` | Host PIN Lock | `1280×1024` (DESKTOP) | `/host` | RBAC host authentication gate (`role = 'host'`); frozen numeric PIN pad slab protecting `/host` director controls and server-side RBAC session token issuance. |
| 16 | `HostDirectorConsole.html` | `node_12894746807614567355` | Host Director Console | `1280×1024` (DESKTOP) | `/host` | Authenticated 2-column broadcast deck: Scene Director (`lobby`/`costume`/`game`/`photobooth`/`gift`/`memory`), reveal/timer/wheel/gift/memory cues, and persistent Studio Audio Mixer (BGM/SFX/Ducking/Single-owner audio toggle). |
| 17 | `ArchiveKeepsakeAlbum.html` | `node_5182204748833801510` | Archive Keepsake Album | `1280×1024` (DESKTOP) | `/archive` | Post-event memory album serving TV-consented Photobooth prints (`show_on_tv = true`) with Single/4-Cut filter + lightbox download, and all revealed Memory Wall cards (`is_shown = true`) with author attribution. |

## Hardware Implementation Notes for Wave 2–3 Frontend Agents

- Replace any live CSS `backdrop-filter` present in raw Stitch HTML reference exports with `/baked/ice-slab-blurred-panel.png` and `/baked/ice-frost-corner-overlay.png` on `/tv` for TCL 40S5K_N (1 GB RAM / Mali-G31) compliance.
- Replace heavy inline data-URI backgrounds in raw exports with the pre-baked WebP hierarchy (`/baked/aurora-stage-full_1080.webp`, `/baked/aurora-stage-card_720.webp`, `/baked/aurora-stage-thumb_320.webp`).
- Use `/baked/photobooth-frame-single.png` and `/baked/photobooth-frame-4cut.png` directly in the Photobooth `<canvas>` compositor so the Thai stamp `"คืนแห่งความทรงจำ • 2026 • อ้ายมาสี่คน"` renders identically across iOS Safari, Android Chrome, and Smart TV WebView.
