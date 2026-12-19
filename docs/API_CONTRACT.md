# API Contract — คืนแห่งความทรงจำ (Christmas Memory Night 2026)

**Backend:** `backend-axum` (Rust / Axum 0.7 + SQLx 0.8 + Neon PostgreSQL 17 PgBouncer)  
**Default Base URL:** `http://localhost:8080`  
**Seeded Dev Room:** `XMAS26` (`room_id`: `11111111-1111-4111-8111-000000000001`), Host PIN: `2026`

---

## 1. Common Conventions & Headers

### Request Headers
| Header | Required | Description |
|---|---|---|
| `Authorization` | Protected routes | `Bearer <64-char-hex-opaque-token>` validated via SHA-256 hash in `tbl_auth_sessions` (`revoked_at IS NULL AND expires_at > NOW()`) + active `tbl_room_memberships` for `:code`. |
| `Idempotency-Key` | Optional (mutating routes marked *Idempotent*) | Up to 128 chars, scoped per `(room_id, idempotency_key)` in `tbl_audit_logs` (`uq_audit_idempotency`). Replayed calls return HTTP `200`, the original JSON payload, and response header `X-Idempotent-Replay: true` without duplicating state or emitting duplicate events. |
| `Content-Type` | JSON requests | `application/json` |

### Standard Error Envelope
All `4xx` / `5xx` responses return:
```json
{
  "error": "bad_request | unauthorized | forbidden | not_found | conflict | internal_error",
  "status": 400,
  "message": "Human-readable reason"
}
```

### Hard Business & Security Gates (Enforced Server-Side)
1. **Host PIN:** Argon2id PHC verification against `tbl_room_memberships.host_pin_hash`. `/auth/join` strictly forbids acquiring `host` role or `host` scope.
2. **RBAC:**
   - `host`: requires `role = 'host'` **and** `scope = 'host'`.
   - `player | host`: requires active participant identity (`participant_id != null`) and `scope ∈ {play, host}`.
   - `tv_stage`: `scope = 'tv'`, read/stream only.
3. **Costume Score Hiding:** `costume_entries` NEVER exposes star totals/averages; `costume_leaderboard` is `null` in `/snapshot` until `state.costume_revealed == true`; `costume_vote_updated` broadcasts vote counts ONLY (zero stars/scores).
4. **Photo Consent Gate:** `POST /photos` ALWAYS persists `show_on_tv = false`. `/snapshot` strictly returns `show_on_tv = true` photos (unless an authenticated participant explicitly passes `?include_own_private=true`, which adds ONLY that caller's own private uploads).
5. **Gift Derangement & Atomic Open Lock:** `gift_boxes[].hint_text` is `null` when `enable_gift_hint = false`. `gift_batch.draws[]` hides `receiver_id`, `receiver_name`, `giver_id`, `giver_name` until `reveal_state == "opened"`. `POST /gifts/:draw_id/open` uses `fn_open_gift_draw(draw_id, lock_token)` returning `200` on atomic win (plus auto-queueing the `fahh` BGM-ducking SFX event) or `409 Conflict` if already locked/opened.
6. **Named Memory Wall:** `POST /memories` rejects `anonymous: true` when `allow_anonymous_memory = false` and rejects blank messages. Memories always include `author_name` and start with `is_shown = false`.

---

## 2. Endpoint Reference Table

| Method | Path | Auth / RBAC | Idempotent | Emitted `event_type` |
|---|---|---|---|---|
| `GET` | `/health` | Public | N/A | — |
| `POST` | `/api/rooms/:code/auth/pin` | Public (Host PIN) | No | — |
| `POST` | `/api/rooms/:code/auth/join` | Public | No | `participant_joined` (new player only) |
| `GET` | `/api/rooms/:code/snapshot` | Optional Bearer | N/A | — |
| `GET` | `/api/rooms/:code/events?after_seq=<n>` | Public | N/A | — |
| `GET` | `/api/rooms/:code/stream` | Public (SSE) | N/A | Live stream + `hello` |
| `GET` | `/ws/rooms/:code` | Public (WebSocket) | N/A | Live stream + `hello` |
| `POST` | `/api/rooms/:code/scene` | Host | Yes | `scene_changed` |
| `POST` | `/api/rooms/:code/costume/entries` | Player / Host | No | `costume_entry_updated` |
| `POST` | `/api/rooms/:code/costume/votes` | Player / Host | Yes | `costume_vote_updated` |
| `POST` | `/api/rooms/:code/costume/reveal` | Host | Yes | `costume_revealed` |
| `POST` | `/api/rooms/:code/game/config` | Host | No | `game_config_updated` |
| `POST` | `/api/rooms/:code/game/words` | Player / Host | No | `game_word_added` |
| `POST` | `/api/rooms/:code/game/next-word` | Host | No | `game_word_changed` |
| `POST` | `/api/rooms/:code/game/wheel/spin` | Host | No | `wheel_spin` |
| `POST` | `/api/rooms/:code/photos` | Player / Host | No | — (`show_on_tv = false`) |
| `POST` | `/api/rooms/:code/photos/:photo_id/consent` | Uploader / Host | Yes | `photo_consent_updated` |
| `POST` | `/api/rooms/:code/gifts/draw-batch` | Host | Yes | `gift_batch_created` |
| `POST` | `/api/rooms/:code/gifts/:draw_id/open` | Host | Yes | `gift_opened` + `audio_event` (`fahh`) |
| `POST` | `/api/rooms/:code/memories` | Player / Host | Yes | `memory_created` |
| `POST` | `/api/rooms/:code/memories/:memory_id/spotlight` | Host | Yes | `memory_spotlight` |
| `POST` | `/api/rooms/:code/audio/settings` | Host | No | `audio_settings_updated` |
| `POST` | `/api/rooms/:code/audio/events` | Host | No | `audio_event` |
| `GET` | `/tv-stage/*` | Public (Static) | N/A | Serves `../tv-client/dist` |
| `GET` | `/assets-baked/*` | Public (Static) | N/A | Serves `../assets-baked` |

---

## 3. Detailed Endpoint Schemas

### 3.1 Health
- **`GET /health`** → `200 OK`
```json
{
  "status": "ok",
  "service": "christmas-memory-night-backend",
  "db": "connected",
  "timestamp": "2026-12-18T21:30:00Z"
}
```

### 3.2 Authentication
- **`POST /api/rooms/:code/auth/pin`**
  - Request: `{ "pin": "2026", "device_label": "Host iPad" }`
  - Response `200`:
    ```json
    {
      "token": "<64-hex-chars>",
      "role": "host",
      "membership_id": "33333333-3333-4333-8333-000000000001",
      "participant_id": "22222222-2222-4222-8222-000000000001",
      "scope": "host"
    }
    ```
  - Errors: `401` invalid PIN, `404` room not found.

- **`POST /api/rooms/:code/auth/join`**
  - Request (rejoin seeded player): `{ "participant_id": "22222222-2222-4222-8222-000000000003", "role": "player", "device_label": "Mint iPhone" }`
  - Request (new player): `{ "display_name": "ปั้น", "role": "player" }`
  - Request (TV stage): `{ "role": "tv_stage", "device_label": "Living Room TV" }`
  - Response `200`:
    ```json
    {
      "token": "<64-hex-chars>",
      "role": "player",
      "membership_id": "<uuid>",
      "participant_id": "<uuid-or-null-for-tv>",
      "scope": "play"
    }
    ```
  - Errors: `403` if `role: "host"` requested or membership muted/kicked; `400` if missing both `participant_id` and `display_name`.

### 3.3 Room Snapshot
- **`GET /api/rooms/:code/snapshot`**
  - Optional query: `?include_own_private=true` (alias: `include_my_private_photos=true`; only takes effect when a valid participant Bearer token is supplied).
  - Response `200`:
    ```json
    {
      "room": { "room_id": "<uuid>", "room_code": "XMAS26", "event_title": "คืนแห่งความทรงจำ", "created_at": "..." },
      "state": {
        "current_scene": "lobby",
        "costume_revealed": false,
        "active_game": "headbanz",
        "active_word": "อ้ายมาสี่คน",
        "round_seconds": 60,
        "timer_end_at": null,
        "state_version": 1,
        "updated_at": "..."
      },
      "settings": {
        "allow_self_vote": true,
        "enable_photobooth_countdown": true,
        "enable_gift_hint": false,
        "allow_anonymous_memory": false,
        "gift_budget_thb": 300
      },
      "participants": [
        { "participant_id": "<uuid>", "display_name": "อาร์ม", "avatar_url": "/assets/avatars/arm.svg", "role": "host", "joined_at": "..." }
      ],
      "costume_entries": [
        {
          "entry_id": "<uuid>",
          "participant_id": "<uuid>",
          "participant_name": "อาร์ม",
          "costume_name": "โกโจ ซาโตรุ (เวอร์ชันซานต้า)",
          "asset_id": "<uuid>",
          "image_url": "/assets/costumes/arm-gojo-santa.webp",
          "submitted_at": "...",
          "vote_count": 3
        }
      ],
      "costume_voted_ids": ["<entry_uuid>"],
      "costume_leaderboard": null,
      "game": {
        "active_game": "headbanz",
        "active_word": "อ้ายมาสี่คน",
        "round_seconds": 60,
        "timer_end_at": null,
        "words": [{ "word_id": "<uuid>", "game_type": "both", "category": "general", "word_text": "ซานต้าคลอส", "is_custom": false, "submitted_by": null, "is_used": false }],
        "penalties": [{ "penalty_id": "<uuid>", "title": "เต้น Jingle Bells 15 วิ", "slice_color": "#C62828", "is_active": true }],
        "recent_rounds": []
      },
      "photos": [
        { "photo_id": "<uuid>", "uploader_id": "<uuid>", "uploader_name": "อาร์ม", "asset_id": "<uuid>", "mode": "single", "show_on_tv": true, "object_url": "...", "thumb_url": "...", "created_at": "..." }
      ],
      "gift_boxes": [
        { "box_id": "<uuid>", "box_number": 1, "giver_id": "<uuid>", "giver_name": "อาร์ม", "hint_text": null }
      ],
      "gift_batch": {
        "batch_id": "<uuid>",
        "is_active": true,
        "created_at": "...",
        "draws": [
          {
            "draw_id": "<uuid>",
            "box_id": "<uuid>",
            "box_number": 1,
            "open_order": 1,
            "reveal_state": "pending",
            "opened_at": null,
            "giver_id": null,
            "giver_name": null,
            "receiver_id": null,
            "receiver_name": null
          }
        ]
      },
      "memories": [
        {
          "memory_id": "<uuid>",
          "author_id": "<uuid>",
          "author_name": "อาร์ม",
          "author_avatar_url": "/assets/avatars/arm.svg",
          "message": "...",
          "is_shown": true,
          "display_order": 1,
          "shown_at": "...",
          "created_at": "...",
          "attachments": [{ "photo_id": "<uuid>", "object_url": "...", "thumb_url": "...", "sort_order": 1 }]
        }
      ],
      "audio_settings": { "bgm_volume": 0.7, "sfx_volume": 0.9, "audio_owner": "tv", "updated_at": "..." },
      "audio_tracks": [{ "track_id": "<uuid>", "title": "fahh", "track_type": "sfx", "file_url": "/audio/fahh.mp3", "duration_sec": 3, "is_custom": false }],
      "scene_bgm_map": [{ "scene_id": "lobby", "track_id": "<uuid>", "play_order": 1, "is_loop": true }],
      "latest_event_seq": 1
    }
    ```
  - When `state.costume_revealed == true`, `costume_leaderboard` becomes an array of:
    `{ rank, entry_id, participant_id, participant_name, costume_name, image_url, avg_stars, total_stars, vote_count }`.

### 3.4 Scene Control
- **`POST /api/rooms/:code/scene`** *(Host, Idempotent)*
  - Request: `{ "scene": "lobby" | "costume" | "game" | "photobooth" | "gift" | "memory" }`
  - Response `200`: `{ "current_scene": "costume", "state_version": 2, "updated_at": "...", "event_seq": 2 }`

### 3.5 Costume Contest
- **`POST /api/rooms/:code/costume/entries`** *(Player/Host)*
  - Request: `{ "costume_name": "ซานต้าไซเบอร์", "participant_id": "<optional-host-only>", "asset_id": "<optional-uuid>", "image_url": "<optional-url>" }`
  - Response `200`: `{ "entry_id", "participant_id", "participant_name", "costume_name", "asset_id", "image_url", "submitted_at", "event_seq" }`
- **`POST /api/rooms/:code/costume/votes`** *(Player/Host, Idempotent)*
  - Request: `{ "entry_id": "<uuid>", "stars": 5 }` (`1..=5`; enforces `allow_self_vote`)
  - Response `200`: `{ "vote_id", "entry_id", "voter_id", "stars", "entry_vote_count", "event_seq" }`
  - Broadcast `costume_vote_updated` payload: `{ "entry_id", "entry_vote_count", "total_votes_in_room" }` (NO stars!).
- **`POST /api/rooms/:code/costume/reveal`** *(Host, Idempotent)*
  - Request: `{ "revealed": true }` (defaults to `true`)
  - Response `200`: `{ "costume_revealed": true, "state_version", "costume_leaderboard": [...], "event_seq" }`

### 3.6 Party Games & Penalty Wheel
- **`POST /api/rooms/:code/game/config`** *(Host)*
  - Request: `{ "active_game": "headbanz"|"lipread"|"blindhit"|"wheel"|null, "round_seconds": 60, "timer_end_at": "<iso8601|null>", "start_timer": true, "clear_timer": false, "active_word": "..." }`
  - Response `200`: `{ "active_game", "active_word", "round_seconds", "timer_end_at", "state_version", "updated_at", "event_seq" }`
- **`POST /api/rooms/:code/game/words`** *(Player/Host)*
  - Request: `{ "word_text": "ซานต้าลืมของขวัญ", "game_type": "headbanz"|"lipread"|"both", "category": "custom" }`
  - Response `200`: `{ "word_id", "game_type", "category", "word_text", "is_custom": true, "submitted_by", "is_used": false, "created_at", "event_seq" }`
- **`POST /api/rooms/:code/game/next-word`** *(Host)*
  - Request (optional): `{ "game_type": "headbanz"|"lipread"|"both", "category": "funny", "reset_if_exhausted": true }`
  - Response `200`: `{ "word_id", "word_text", "category", "game_type", "round_id", "state_version", "event_seq" }`
- **`POST /api/rooms/:code/game/wheel/spin`** *(Host)*
  - Request (optional): `{ "loser_participant_id": "<uuid>" }`
  - Response `200`: `{ "round_id", "penalty_id", "title", "slice_color", "slice_index", "total_slices", "spin_angle_deg", "loser_participant_id", "event_seq" }`

### 3.7 Photobooth & Consent Gate
- **`POST /api/rooms/:code/photos`** *(Player/Host)*
  - Request: `{ "mode": "single"|"4cut", "object_url": "/uploads/photo1.webp", "thumb_url": "/uploads/photo1-thumb.webp", "mime_type": "image/webp", "sha256": "<optional-64-hex>", "width": 1080, "height": 840, "byte_size": 120000 }`
  - Response `200`: `{ "photo_id", "asset_id", "uploader_id", "mode", "show_on_tv": false, "object_url", "thumb_url", "created_at" }`
- **`POST /api/rooms/:code/photos/:photo_id/consent`** *(Uploader or Host, Idempotent)*
  - Request: `{ "allow_tv": true }`
  - Response `200`: `{ "photo_id", "consent_id", "show_on_tv": true, "recorded_at", "event_seq" }`

### 3.8 Gift Exchange
- **`POST /api/rooms/:code/gifts/draw-batch`** *(Host, Idempotent)*
  - Calls `fn_create_derangement_batch(room_id)` inside transaction (zero fixed points: `giver_id != receiver_id`).
  - Response `200`: `{ "batch_id", "draw_count", "draws": [{ "draw_id", "box_id", "box_number", "open_order", "reveal_state": "pending", "receiver_id": null, "receiver_name": null }], "event_seq" }`
- **`POST /api/rooms/:code/gifts/:draw_id/open`** *(Host, Idempotent)*
  - Request (optional): `{ "lock_token": "<optional-uuid>" }`
  - Response `200` (atomic win):
    ```json
    {
      "draw_id": "<uuid>",
      "batch_id": "<uuid>",
      "box_id": "<uuid>",
      "box_number": 3,
      "open_order": 1,
      "giver_id": "<uuid>",
      "giver_name": "มิ้นท์",
      "receiver_id": "<uuid>",
      "receiver_name": "อาร์ม",
      "reveal_state": "opened",
      "lock_token": "<uuid>",
      "opened_at": "...",
      "audio_event": {
        "event_id": "<uuid>",
        "track_id": "99999999-9999-4999-8999-000000000101",
        "title": "fahh",
        "track_type": "sfx",
        "file_url": "/audio/fahh.mp3",
        "trigger_source": "gift_open",
        "duck_bgm": true,
        "duck_level": 0.2,
        "fade_ms": 250,
        "status": "queued",
        "triggered_at": "..."
      },
      "event_seq": 12
    }
    ```
  - Response `409 Conflict`: Returned if the draw was already locked/opened by another request (different or missing `Idempotency-Key`).

### 3.9 Memory Wall
- **`POST /api/rooms/:code/memories`** *(Player/Host, Idempotent)*
  - Request: `{ "message": "ขอบคุณทุกคนสำหรับคืนนี้!", "photo_id": "<optional-uuid>", "anonymous": false }`
  - Response `200`: `{ "memory_id", "author_id", "author_name", "author_avatar_url", "message", "is_shown": false, "display_order", "photo_id", "created_at", "event_seq" }`
  - Errors: `400` if `anonymous: true` (when `allow_anonymous_memory = false`) or blank message.
- **`POST /api/rooms/:code/memories/:memory_id/spotlight`** *(Host, Idempotent)*
  - Response `200`: `{ "memory_id", "author_id", "author_name", "message", "is_shown": true, "shown_at", "attachments": [...], "event_seq" }`

### 3.10 Audio Engine Control
- **`POST /api/rooms/:code/audio/settings`** *(Host)*
  - Request: `{ "bgm_volume": 0.7, "sfx_volume": 0.9, "audio_owner": "tv" | "host" }`
  - Response `200`: `{ "bgm_volume", "sfx_volume", "audio_owner", "updated_at", "event_seq" }`
- **`POST /api/rooms/:code/audio/events`** *(Host)*
  - Request: `{ "track_id": "<uuid>", "track_title": "fahh", "trigger_source": "host_soundboard", "duck_bgm": true, "duck_level": 0.2, "fade_ms": 250 }` (provide either `track_id` or `track_title`).
  - Response `200`: `{ "event_id", "track_id", "title", "track_type", "file_url", "trigger_source", "duck_bgm", "duck_level", "fade_ms", "status": "queued", "triggered_at", "event_seq" }`

---

## 4. Realtime WebSocket, SSE & Replay Envelope

All live WebSocket (`GET /ws/rooms/:code`), SSE (`GET /api/rooms/:code/stream`), and Replay (`GET /api/rooms/:code/events?after_seq=<n>`) messages share the exact same canonical envelope:

```json
{
  "event_seq": 14,
  "event_type": "scene_changed",
  "room_code": "XMAS26",
  "created_at": "2026-12-18T21:40:00.123456Z",
  "payload": {
    "current_scene": "gift",
    "state_version": 5,
    "updated_at": "2026-12-18T21:40:00.120000Z"
  }
}
```

### Initial Handshake & Reconnect Strategy
1. Upon connecting to `GET /ws/rooms/:code` or `GET /api/rooms/:code/stream`, the server immediately sends a `hello` envelope where `event_seq = latest_event_seq` and `payload = { "latest_event_seq": <n> }`.
2. Clients track `last_seen_seq`. On reconnect (or upon receiving `event_type: "resync_required"`), clients call:
   `GET /api/rooms/:code/events?after_seq=<last_seen_seq>`
   Response:
   ```json
   {
     "room_code": "XMAS26",
     "after_seq": 10,
     "latest_event_seq": 14,
     "events": [ /* ordered strictly by event_seq ASC where event_seq > after_seq */ ]
   }
   ```
3. WebSocket keepalive: server sends WebSocket `Ping` frames every 25s and responds to both binary `Ping` frames and text `"ping"` (with `event_type: "pong"`).

### Event Types Reference
- `hello` / `pong` / `resync_required` (transport control, not persisted)
- `participant_joined`
- `scene_changed`
- `costume_entry_updated`
- `costume_vote_updated` *(counts only; no star scores)*
- `costume_revealed`
- `game_config_updated`
- `game_word_added`
- `game_word_changed`
- `wheel_spin`
- `photo_consent_updated` *(media URLs present only when `show_on_tv == true`)*
- `gift_batch_created` *(receivers hidden)*
- `gift_opened` *(reveals pairing + lock_token)*
- `memory_created`
- `memory_spotlight`
- `audio_settings_updated`
- `audio_event` *(includes `duck_bgm`, `duck_level`, `fade_ms`)*
