# SPEC.md — "คืนแห่งความทรงจำ" (Local Mockup WebApp Prototype)

## 1. Purpose & Scope
This is a **Local Mockup WebApp** designed to preview and test all features, flows, animations, and audio systems of the **"คืนแห่งความทรงจำ" (Christmas Memory Night 2026)** party app on a local machine (Windows 11 PC) before building the final Rust-first Smart TV (TCL 40S5K_N) + Mobile production stack.

- **No external DB / cloud required:** Use `localStorage` + `BroadcastChannel API` to simulate real-time dual-screen sync across browser tabs on the same PC (`/tv`, `/play`, `/host`, `/archive`).
- **Pre-seeded mock data:** Include 6 mock participants ("อาร์ม", "พี่เจมส์", "มิ้นท์", "ก้อง", "แพร", "เต้") with placeholder avatars, sample costumes, game words, gift entries, and memory notes so every feature is testable immediately on first launch.

## 2. Tech Stack (Mockup Version)
- **Framework:** Next.js (App Router) + React + TypeScript
- **Styling:** Tailwind CSS
- **Animation:** Framer Motion + `canvas-confetti`
- **State & Real-time Sync (Mocked):** React Context + `localStorage` + `BroadcastChannel('christmas-memory-sync')`
- **Photobooth:** WebRTC (`navigator.mediaDevices.getUserMedia`) with fallback mock camera upload + HTML5 `<canvas>` frame compositor
- **Audio:** Web Audio API / HTML5 `<audio>` for Custom BGM, Audio Ducking, and SFX (`fahh`)
- **Icons:** `lucide-react`

## 3. Design System (v2 — Festive Editorial & Warm Cozy Cinema)
- **Visual Direction:** Warm holiday editorial print & cozy cinema atmosphere — crisp high-contrast legibility from 3m TV viewing distance, layered paper surfaces, brushed-gold hairline frames, warm ambient stage glow, and zero generic flat template grids.
- **Color Palette & Surface Hierarchy:**
  - Primary Pine Green: `#1B5E20` (Deep Pine Stage: `#0F3814`, Soft Pine Tint: `#EAF3EA`)
  - Accent Velvet Crimson: `#C62828` (Deep Crimson: `#8F1616`, Soft Berry Tint: `#FCEAEA`)
  - Background Warm Cream Paper: `#FFF8F0` (Deep Linen Surface: `#F5EAD8`, Elevated Card: `#FFFDF9`)
  - Highlight Brushed Gold: `#FBC02D` (Antique Gold Trim: `#B8820E`, Warm Gold Wash: `#FFF4D2`)
  - Ink & Muted Copy: `#1C231D` (Primary Ink), `#5B665D` (Secondary Copy)
- **Typography:** `Kanit` (Display/Headings — bold editorial impact) paired with `IBM Plex Sans Thai` (Body/Labels — crisp Thai legibility on both TV & Mobile) via `next/font/google`.
- **Editorial Surface & Custom Artwork:**
  - Subtle CSS linen/paper background sheen and double brushed-gold hairline card borders (`1px` outer + inner inset gold rule).
  - Layered SVG character avatars and costume lookbook posters (no crude emoji-only placeholders).
  - Korean photo-studio grade Photobooth frame (cream linen stock, brushed-gold trim, pine-and-berry corner motifs, locked `"คืนแห่งความทรงจำ • 2026 • อ้ายมาสี่คน"` stamp, date code).
- **Motion & Micro-Interactions (Tactile & Celebratory — Smart TV 1 GB RAM Safe):**
  - GPU-only `transform` and `opacity` transitions (safe for TCL 40S5K_N 1 GB RAM target).
  - Linked cards lift `2px` on hover; photos zoom `1.02–1.03` smoothly inside clipped frames; buttons step on hover and press on click (`active:scale-[0.98]`).
  - Hero/scene entrance choreography (`data-enter` / Framer Motion), suspenseful ease-out deceleration on Penalty Wheel & Gift Carousel, and celebratory gold aura + confetti bursts on reveals.
- **Ambient Background (`/tv`):** Lightweight looping snow particles (25–40 items), warm suspended bistro fairy-light garland, and gentle gold/crimson/pine bokeh orbs.
- **Responsive Testing Toggle:** Floating toggleable dev preview bar on `/play` and `/host` to switch viewport widths matching target devices (`iPhone SE 2020: 375x667`, `iPhone 13: 390x844`, `S23+: 360x780`, `iPad Pro M2: 1024x768`).

## 4. Routes & Views (UI/UX Blueprint v2)
| Route | Role | Purpose & Visual Treatment |
| :--- | :--- | :--- |
| `/` | Launcher Showcase | Editorial showcase hub with tactile route cards, quick multi-player `/play?as=<id>` badges, live **Split-Screen Stage** (`/tv` + `/host` + `/play` side-by-side), and safe "Reset Mock Data" confirmation. |
| `/tv` | Main Display (16:9) | Broadcast-grade full-screen stage synced via `BroadcastChannel`: Invitation-ticket QR Lobby, Lookbook Costume Wall & Podium Bar Reveal, High-Contrast Game Stage + Scalloped Gold Penalty Wheel, Curated Polaroid Photobooth Wall, Velvet-Pine Gift Carousel + Wax-Seal Pop-up Reveal, and Candlelit Editorial Memory Letter. |
| `/play` | Participant Mobile | Native-app ergonomics: sticky header with quick mock participant switcher, thumb-friendly bottom/top tabs, lookbook costume voting, focused `"กำลังเล่นเกม..."` standby card, studio-viewfinder Photobooth (Single/4-Cut + 3-2-1 ring + flash + Download/Send privacy flow), wax-sealed Gift Box ticket, and postcard Memory composer. |
| `/host` | Broadcast Director Console | 2-column command deck (`Scene Director` + persistent `Studio Audio Mixer & Live Telemetry`), tactile color-coded cue buttons (Pine = safe, Crimson = live trigger, Gold = spotlight), Penalty Wheel lock recovery, and single-owner audio switcher (TV vs Host local MP3). |
| `/archive` | Editorial Keepsake Album | Post-event memory book displaying TV-consented Photobooth prints (`showOnTv: true`) with Single/4-Cut filter, full-screen lightbox & download, plus revealed Memory Wall keepsake letters from `localStorage`. |

## 5. Features & Finalized Rules (Based on Latest Approved Spec)

### 5.1 Costume Contest (ประกวดแต่งตัวธีม "ตัวละครที่ชอบ")
- **Registration (`/play`):** Name, character name, and photo upload (DataURL stored in `localStorage` with downscale to max 1080px).
- **Voting:** 1–5 star rating for every participant to calculate the **highest average score**. **Self-voting is ALLOWED**.
- **TV Display (`/tv`):** During voting, **hide scores** and only show a checklist of who has finished voting. When `/host` clicks **"Reveal Results"**, animate average score bar charts + trigger gold confetti.

### 5.2 Party Games (ทายคำบนหัว / ปิดดูปาก / ปิดตาตีหัวพ่อง)
- **Word Source (Hybrid):** Built-in preset Thai word bank (General, Funny, Inside Jokes) **+** ability for friends to submit custom words from `/play` before starting.
- **Default Round Timer:** **60 seconds** (adjustable in `/host`).
- **Mobile View (`/play`):** While a game is active, display only **"กำลังเล่นเกม..."** (Playing Game...) with current game title so everyone focuses on the TV.
- **ปิดตาตีหัวพ่อง:** Random matchup pairing generator + stopwatch/countdown timer + button to mark the loser.
- **Penalty Wheel (`/tv`):** Send the loser directly to a spinning Christmas-themed wheel with customizable funny punishments.

### 5.3 Photobooth (กรอบคริสต์มาส "คืนแห่งความทรงจำ")
- **Modes:** Choose between **Single Shot** and **4-Cut Photo Strip**.
- **Locked Frame:** Apply a transparent PNG/Canvas overlay themed `"คืนแห่งความทรงจำ • 2026 • อ้ายมาสี่คน"`.
- **Countdown & Flash:** **3–2–1 countdown** + white screen flash + shutter SFX before capturing each shot.
- **Privacy Flow:** Save/download to the user's device first, then provide an explicit **"ส่งขึ้นจอทีวี"** (Send to TV) button to add it to the `/tv` gallery & `/archive`.

### 5.4 Gift Exchange (งบ 300 บาท เน้นของใช้ได้จริง)
- **Pairing Logic:** **Derangement Algorithm** guaranteeing no participant draws their own gift.
- **Hint Rule:** **No hints** — show only numbered boxes (`#1` to `#N`).
- **TV Reveal Animation:**
  - **Card Carousel:** Horizontal cards spin rapidly and decelerate smoothly (`ease-out`) to stop on the selected giver/receiver card.
  - **Pop-up Card Reveal:** Large centered card pops up with confetti + **SFX "Fahh"** (use local `/public/audio/fahh.mp3` with a Web Audio API synth fallback beep if the file is missing).

### 5.5 Memory Wall (พูดความรู้สึก & ปิดงาน)
- **Author Identity:** **Required to show author's name** (no anonymous mode).
- **Submission (`/play`):** Write message + optionally attach a photo from the Photobooth. Hidden until revealed.
- **TV Display (`/tv`):** `/host` clicks to reveal **one full-screen card at a time** so the group can read and share feelings sequentially.
- **Archive (`/archive`):** Persist all revealed cards and photos in `localStorage` for viewing after the event.

## 6. Audio System (Custom BGM + SFX + Audio Ducking)
- **Scene-based BGM:** Separate playlist slots for `lobby`, `costume`, `game`, `gift`, and `memory`.
- **Custom Upload (`/host`):** Allow uploading local `.mp3`, `.ogg`, or `.wav` files (held in memory via `URL.createObjectURL`), toggle Loop, switch tracks, and control BGM/SFX volume independently.
- **Audio Ducking:** Automatically fade BGM volume down (e.g., to 20%) whenever a major SFX plays (`fahh`, shutter, countdown beep, confetti fanfare) and smoothly fade back up afterward.

## 7. Data Schema (`lib/types.ts`)
```typescript
export type SceneId = 'lobby' | 'costume' | 'game' | 'photobooth' | 'gift' | 'memory';

export interface Participant {
  id: string;
  name: string;
  avatarUrl: string;
  costumeName?: string;
  costumePhotoUrl?: string;
  hasVotedCostume: boolean;
}

export interface CostumeVote {
  voterId: string;
  targetId: string;
  stars: 1 | 2 | 3 | 4 | 5; // self-vote allowed
}

export interface GiftPair {
  boxNumber: number;
  giverId: string;
  receiverId: string;
  isOpened: boolean;
}

export interface PhotoItem {
  id: string;
  uploaderId: string;
  mode: 'single' | '4cut';
  imageUrl: string;
  showOnTv: boolean;
  createdAt: string;
}

export interface MemoryCard {
  id: string;
  authorId: string;
  authorName: string; // always shown
  message: string;
  photoUrl?: string;
  isShown: boolean;
  createdAt: string;
}

export interface RoomState {
  currentScene: SceneId;
  costumeRevealed: boolean;
  activeGame: 'headbanz' | 'lipread' | 'blindhit' | 'wheel' | null;
  activeWord: string | null;
  roundSeconds: number; // default 60
  timerEndAt: number | null;
  customWords: string[];
  activeGiftIndex: number | null;
  activeMemoryId: string | null;
  bgmVolume: number; // 0..1
  sfxVolume: number; // 0..1
}
