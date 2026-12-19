-- =============================================================================
-- Migration: 001_christmas_memory_neon_rbac_v5.sql
-- Project:   คืนแห่งความทรงจำ (Christmas Memory Night 2026)
-- Target:    Neon Serverless PostgreSQL 17 (Free Plan)
-- Source:    db/christmas_memory_neon_rbac_v5.json (27 tables, 49 relations, 10 enums)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. ENUM TYPES (10 enums)
-- -----------------------------------------------------------------------------
CREATE TYPE scene_id_enum AS ENUM (
    'lobby',
    'costume',
    'game',
    'photobooth',
    'gift',
    'memory'
);

CREATE TYPE game_type_enum AS ENUM (
    'headbanz',
    'lipread',
    'blindhit',
    'wheel'
);

CREATE TYPE member_role_enum AS ENUM (
    'host',
    'player',
    'tv_stage'
);

CREATE TYPE member_status_enum AS ENUM (
    'active',
    'muted',
    'kicked'
);

CREATE TYPE session_scope_enum AS ENUM (
    'play',
    'host',
    'tv',
    'archive'
);

CREATE TYPE cv_status_enum AS ENUM (
    'pending',
    'processing',
    'ready',
    'failed'
);

CREATE TYPE media_variant_enum AS ENUM (
    'original',
    'thumb_320',
    'card_720',
    'full_1080',
    'rgba_compiled'
);

CREATE TYPE photo_mode_enum AS ENUM (
    'single',
    '4cut'
);

CREATE TYPE reveal_state_enum AS ENUM (
    'pending',
    'spinning',
    'opened'
);

CREATE TYPE track_type_enum AS ENUM (
    'bgm',
    'sfx'
);

-- -----------------------------------------------------------------------------
-- 2. TABLES (27 tables) + 49 EXPLICIT FOREIGN KEYS + CHECK CONSTRAINTS
-- -----------------------------------------------------------------------------

-- [01] tbl_rooms
CREATE TABLE tbl_rooms (
    room_id     UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    room_code   VARCHAR(12)  NOT NULL UNIQUE,
    event_title VARCHAR(120) NOT NULL DEFAULT 'คืนแห่งความทรงจำ',
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- [02] tbl_room_states
CREATE TABLE tbl_room_states (
    state_id         UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id          UUID           NOT NULL UNIQUE,
    current_scene    scene_id_enum  NOT NULL DEFAULT 'lobby',
    costume_revealed BOOLEAN        NOT NULL DEFAULT FALSE,
    active_game      game_type_enum,
    active_word      VARCHAR(200),
    round_seconds    INTEGER        NOT NULL DEFAULT 60,
    timer_end_at     TIMESTAMPTZ,
    state_version    BIGINT         NOT NULL DEFAULT 1,
    updated_at       TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_room_states_round_seconds CHECK (round_seconds > 0),
    CONSTRAINT fk_rel_xmas_01_room_states_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE
);

-- [03] tbl_room_settings
CREATE TABLE tbl_room_settings (
    setting_id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id                     UUID        NOT NULL UNIQUE,
    allow_self_vote             BOOLEAN     NOT NULL DEFAULT TRUE,
    enable_photobooth_countdown BOOLEAN     NOT NULL DEFAULT TRUE,
    enable_gift_hint            BOOLEAN     NOT NULL DEFAULT FALSE,
    allow_anonymous_memory      BOOLEAN     NOT NULL DEFAULT FALSE,
    gift_budget_thb             INTEGER     NOT NULL DEFAULT 300,
    updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_room_settings_gift_budget CHECK (gift_budget_thb >= 0),
    CONSTRAINT fk_rel_xmas_02_room_settings_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE
);

-- [04] tbl_participants
CREATE TABLE tbl_participants (
    participant_id UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id        UUID        NOT NULL,
    display_name   VARCHAR(60) NOT NULL,
    avatar_url     TEXT,
    joined_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_rel_xmas_04_participants_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE
);

-- [05] tbl_room_memberships
CREATE TABLE tbl_room_memberships (
    membership_id  UUID               PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id        UUID               NOT NULL,
    participant_id UUID,
    role           member_role_enum   NOT NULL DEFAULT 'player',
    status         member_status_enum NOT NULL DEFAULT 'active',
    host_pin_hash  TEXT,
    created_at     TIMESTAMPTZ        NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ        NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_rel_xmas_05_memberships_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_06_memberships_participant
        FOREIGN KEY (participant_id) REFERENCES tbl_participants (participant_id) ON DELETE SET NULL
);

-- [06] tbl_auth_sessions
CREATE TABLE tbl_auth_sessions (
    session_id    UUID               PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id       UUID               NOT NULL,
    membership_id UUID               NOT NULL,
    scope         session_scope_enum NOT NULL,
    token_hash    CHAR(64)           NOT NULL,
    device_label  VARCHAR(100),
    ip_hint       VARCHAR(45),
    last_seen_at  TIMESTAMPTZ        NOT NULL DEFAULT NOW(),
    expires_at    TIMESTAMPTZ        NOT NULL,
    revoked_at    TIMESTAMPTZ,
    created_at    TIMESTAMPTZ        NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_rel_xmas_07_auth_sessions_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_08_auth_sessions_membership
        FOREIGN KEY (membership_id) REFERENCES tbl_room_memberships (membership_id) ON DELETE CASCADE
);

-- [07] tbl_media_assets
CREATE TABLE tbl_media_assets (
    asset_id     UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id      UUID           NOT NULL,
    uploader_id  UUID,
    sha256       CHAR(64)       NOT NULL,
    mime_type    VARCHAR(40)    NOT NULL,
    storage_tier VARCHAR(16)    NOT NULL DEFAULT 'temp',
    cv_status    cv_status_enum NOT NULL DEFAULT 'pending',
    created_at   TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_media_assets_storage_tier CHECK (storage_tier IN ('temp', 'tv_ready', 'archive')),
    CONSTRAINT fk_rel_xmas_09_media_assets_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_10_media_assets_uploader
        FOREIGN KEY (uploader_id) REFERENCES tbl_participants (participant_id) ON DELETE SET NULL
);

-- [08] tbl_media_variants
CREATE TABLE tbl_media_variants (
    variant_id   UUID               PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_id     UUID               NOT NULL,
    variant_type media_variant_enum NOT NULL,
    object_url   TEXT               NOT NULL,
    width        INTEGER,
    height       INTEGER,
    byte_size    INTEGER,
    CONSTRAINT fk_rel_xmas_11_media_variants_asset
        FOREIGN KEY (asset_id) REFERENCES tbl_media_assets (asset_id) ON DELETE CASCADE
);

-- [09] tbl_costume_entries
CREATE TABLE tbl_costume_entries (
    entry_id       UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id        UUID         NOT NULL,
    participant_id UUID         NOT NULL UNIQUE,
    costume_name   VARCHAR(120) NOT NULL,
    asset_id       UUID,
    submitted_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_rel_xmas_12_costume_entries_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_13_costume_entries_participant
        FOREIGN KEY (participant_id) REFERENCES tbl_participants (participant_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_14_costume_entries_asset
        FOREIGN KEY (asset_id) REFERENCES tbl_media_assets (asset_id) ON DELETE SET NULL
);

-- [10] tbl_costume_votes
CREATE TABLE tbl_costume_votes (
    vote_id    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id    UUID        NOT NULL,
    entry_id   UUID        NOT NULL,
    voter_id   UUID        NOT NULL,
    stars      SMALLINT    NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_costume_votes_stars CHECK (stars BETWEEN 1 AND 5),
    CONSTRAINT fk_rel_xmas_15_costume_votes_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_16_costume_votes_entry
        FOREIGN KEY (entry_id) REFERENCES tbl_costume_entries (entry_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_17_costume_votes_voter
        FOREIGN KEY (voter_id) REFERENCES tbl_participants (participant_id) ON DELETE CASCADE
);

-- [11] tbl_game_words
CREATE TABLE tbl_game_words (
    word_id      UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id      UUID         NOT NULL,
    game_type    VARCHAR(20)  NOT NULL,
    category     VARCHAR(40)  NOT NULL DEFAULT 'general',
    word_text    VARCHAR(200) NOT NULL,
    is_custom    BOOLEAN      NOT NULL DEFAULT FALSE,
    submitted_by UUID,
    is_used      BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_game_words_game_type CHECK (game_type IN ('headbanz', 'lipread', 'both')),
    CONSTRAINT fk_rel_xmas_18_game_words_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_19_game_words_submitted_by
        FOREIGN KEY (submitted_by) REFERENCES tbl_participants (participant_id) ON DELETE SET NULL
);

-- [12] tbl_penalties
CREATE TABLE tbl_penalties (
    penalty_id  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id     UUID         NOT NULL,
    title       VARCHAR(160) NOT NULL,
    slice_color VARCHAR(7)   NOT NULL DEFAULT '#C62828',
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    CONSTRAINT fk_rel_xmas_20_penalties_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE
);

-- [13] tbl_game_rounds
CREATE TABLE tbl_game_rounds (
    round_id     UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id      UUID           NOT NULL,
    game_type    game_type_enum NOT NULL,
    word_id      UUID,
    penalty_id   UUID,
    duration_sec INTEGER,
    played_at    TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_rel_xmas_21_game_rounds_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_22_game_rounds_word
        FOREIGN KEY (word_id) REFERENCES tbl_game_words (word_id) ON DELETE SET NULL,
    CONSTRAINT fk_rel_xmas_23_game_rounds_penalty
        FOREIGN KEY (penalty_id) REFERENCES tbl_penalties (penalty_id) ON DELETE SET NULL
);

-- [14] tbl_game_round_players
CREATE TABLE tbl_game_round_players (
    round_player_id UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    round_id        UUID        NOT NULL,
    participant_id  UUID        NOT NULL,
    team_slot       VARCHAR(10),
    is_loser        BOOLEAN     NOT NULL DEFAULT FALSE,
    CONSTRAINT fk_rel_xmas_24_round_players_round
        FOREIGN KEY (round_id) REFERENCES tbl_game_rounds (round_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_25_round_players_participant
        FOREIGN KEY (participant_id) REFERENCES tbl_participants (participant_id) ON DELETE CASCADE
);

-- [15] tbl_photos
CREATE TABLE tbl_photos (
    photo_id    UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id     UUID            NOT NULL,
    uploader_id UUID            NOT NULL,
    asset_id    UUID,
    mode        photo_mode_enum NOT NULL,
    show_on_tv  BOOLEAN         NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_rel_xmas_26_photos_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_27_photos_uploader
        FOREIGN KEY (uploader_id) REFERENCES tbl_participants (participant_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_28_photos_asset
        FOREIGN KEY (asset_id) REFERENCES tbl_media_assets (asset_id) ON DELETE SET NULL
);

-- [16] tbl_photo_consents
CREATE TABLE tbl_photo_consents (
    consent_id  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    photo_id    UUID        NOT NULL,
    actor_id    UUID        NOT NULL,
    allow_tv    BOOLEAN     NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_rel_xmas_29_photo_consents_photo
        FOREIGN KEY (photo_id) REFERENCES tbl_photos (photo_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_30_photo_consents_actor
        FOREIGN KEY (actor_id) REFERENCES tbl_participants (participant_id) ON DELETE CASCADE
);

-- [17] tbl_gift_boxes
CREATE TABLE tbl_gift_boxes (
    box_id     UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id    UUID         NOT NULL,
    box_number INTEGER      NOT NULL,
    giver_id   UUID         NOT NULL,
    hint_text  VARCHAR(200),
    created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_gift_boxes_box_number CHECK (box_number > 0),
    CONSTRAINT uq_gift_boxes_room_number UNIQUE (room_id, box_number),
    CONSTRAINT uq_gift_boxes_room_giver  UNIQUE (room_id, giver_id),
    CONSTRAINT fk_rel_xmas_31_gift_boxes_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_32_gift_boxes_giver
        FOREIGN KEY (giver_id) REFERENCES tbl_participants (participant_id) ON DELETE RESTRICT
);

-- [18] tbl_gift_draw_batches
CREATE TABLE tbl_gift_draw_batches (
    batch_id   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id    UUID        NOT NULL,
    is_active  BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_rel_xmas_33_gift_draw_batches_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE
);

-- [19] tbl_gift_draws
CREATE TABLE tbl_gift_draws (
    draw_id      UUID              PRIMARY KEY DEFAULT gen_random_uuid(),
    batch_id     UUID              NOT NULL,
    box_id       UUID              NOT NULL,
    receiver_id  UUID              NOT NULL,
    open_order   INTEGER           NOT NULL,
    reveal_state reveal_state_enum NOT NULL DEFAULT 'pending',
    lock_token   UUID,
    opened_at    TIMESTAMPTZ,
    CONSTRAINT chk_gift_draws_open_order CHECK (open_order > 0),
    CONSTRAINT uq_gift_draws_batch_box      UNIQUE (batch_id, box_id),
    CONSTRAINT uq_gift_draws_batch_receiver UNIQUE (batch_id, receiver_id),
    CONSTRAINT uq_gift_draws_batch_order    UNIQUE (batch_id, open_order),
    CONSTRAINT fk_rel_xmas_34_gift_draws_batch
        FOREIGN KEY (batch_id) REFERENCES tbl_gift_draw_batches (batch_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_35_gift_draws_box
        FOREIGN KEY (box_id) REFERENCES tbl_gift_boxes (box_id) ON DELETE RESTRICT,
    CONSTRAINT fk_rel_xmas_36_gift_draws_receiver
        FOREIGN KEY (receiver_id) REFERENCES tbl_participants (participant_id) ON DELETE RESTRICT
);

-- [20] tbl_memories
CREATE TABLE tbl_memories (
    memory_id     UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id       UUID        NOT NULL,
    author_id     UUID        NOT NULL,
    message       TEXT        NOT NULL,
    is_shown      BOOLEAN     NOT NULL DEFAULT FALSE,
    display_order INTEGER     NOT NULL DEFAULT 0,
    shown_at      TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_rel_xmas_37_memories_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_38_memories_author
        FOREIGN KEY (author_id) REFERENCES tbl_participants (participant_id) ON DELETE CASCADE
);

-- [21] tbl_memory_attachments
CREATE TABLE tbl_memory_attachments (
    attachment_id UUID    PRIMARY KEY DEFAULT gen_random_uuid(),
    memory_id     UUID    NOT NULL,
    photo_id      UUID    NOT NULL,
    sort_order    INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT fk_rel_xmas_39_memory_attachments_memory
        FOREIGN KEY (memory_id) REFERENCES tbl_memories (memory_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_40_memory_attachments_photo
        FOREIGN KEY (photo_id) REFERENCES tbl_photos (photo_id) ON DELETE CASCADE
);

-- [22] tbl_room_audio_settings
CREATE TABLE tbl_room_audio_settings (
    audio_setting_id UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id          UUID         NOT NULL UNIQUE,
    bgm_volume       NUMERIC(3,2) NOT NULL DEFAULT 0.70,
    sfx_volume       NUMERIC(3,2) NOT NULL DEFAULT 0.90,
    audio_owner      VARCHAR(10)  NOT NULL DEFAULT 'tv',
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_audio_settings_bgm_vol CHECK (bgm_volume BETWEEN 0 AND 1),
    CONSTRAINT chk_audio_settings_sfx_vol CHECK (sfx_volume BETWEEN 0 AND 1),
    CONSTRAINT chk_audio_settings_owner   CHECK (audio_owner IN ('tv', 'host')),
    CONSTRAINT fk_rel_xmas_03_audio_settings_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE
);

-- [23] tbl_audio_tracks
CREATE TABLE tbl_audio_tracks (
    track_id     UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id      UUID            NOT NULL,
    title        VARCHAR(120)    NOT NULL,
    track_type   track_type_enum NOT NULL,
    file_url     TEXT            NOT NULL,
    duration_sec INTEGER,
    is_custom    BOOLEAN         NOT NULL DEFAULT FALSE,
    CONSTRAINT fk_rel_xmas_41_audio_tracks_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE
);

-- [24] tbl_scene_bgm_map
CREATE TABLE tbl_scene_bgm_map (
    map_id     UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id    UUID          NOT NULL,
    scene_id   scene_id_enum NOT NULL,
    track_id   UUID          NOT NULL,
    play_order INTEGER       NOT NULL DEFAULT 1,
    is_loop    BOOLEAN       NOT NULL DEFAULT TRUE,
    CONSTRAINT fk_rel_xmas_42_scene_bgm_map_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_43_scene_bgm_map_track
        FOREIGN KEY (track_id) REFERENCES tbl_audio_tracks (track_id) ON DELETE CASCADE
);

-- [25] tbl_audio_events
CREATE TABLE tbl_audio_events (
    event_id       UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id        UUID         NOT NULL,
    track_id       UUID         NOT NULL,
    trigger_source VARCHAR(30)  NOT NULL,
    duck_bgm       BOOLEAN      NOT NULL DEFAULT TRUE,
    duck_level     NUMERIC(3,2) NOT NULL DEFAULT 0.20,
    fade_ms        INTEGER      NOT NULL DEFAULT 250,
    status         VARCHAR(12)  NOT NULL DEFAULT 'queued',
    triggered_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_audio_events_duck_level CHECK (duck_level BETWEEN 0 AND 1),
    CONSTRAINT chk_audio_events_fade_ms    CHECK (fade_ms >= 0),
    CONSTRAINT chk_audio_events_status     CHECK (status IN ('queued', 'playing', 'done')),
    CONSTRAINT fk_rel_xmas_44_audio_events_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_45_audio_events_track
        FOREIGN KEY (track_id) REFERENCES tbl_audio_tracks (track_id) ON DELETE CASCADE
);

-- [26] tbl_room_events
CREATE TABLE tbl_room_events (
    event_id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id             UUID        NOT NULL,
    event_seq           BIGINT      NOT NULL DEFAULT 0,
    event_type          VARCHAR(40) NOT NULL,
    actor_membership_id UUID,
    payload_json        JSONB       NOT NULL DEFAULT '{}'::jsonb,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_rel_xmas_46_room_events_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_47_room_events_actor
        FOREIGN KEY (actor_membership_id) REFERENCES tbl_room_memberships (membership_id) ON DELETE SET NULL
);

-- [27] tbl_audit_logs
CREATE TABLE tbl_audit_logs (
    audit_id            UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id             UUID         NOT NULL,
    actor_membership_id UUID,
    action              VARCHAR(50)  NOT NULL,
    idempotency_key     VARCHAR(128),
    target_ref          VARCHAR(120),
    metadata_json       JSONB        NOT NULL DEFAULT '{}'::jsonb,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_rel_xmas_48_audit_logs_room
        FOREIGN KEY (room_id) REFERENCES tbl_rooms (room_id) ON DELETE CASCADE,
    CONSTRAINT fk_rel_xmas_49_audit_logs_actor
        FOREIGN KEY (actor_membership_id) REFERENCES tbl_room_memberships (membership_id) ON DELETE SET NULL
);

-- -----------------------------------------------------------------------------
-- 3. CRITICAL UNIQUE INDEXES & PERFORMANCE INDEXES
-- -----------------------------------------------------------------------------

-- Critical unique indexes (exact names required by architecture)
CREATE UNIQUE INDEX uq_audit_idempotency
    ON tbl_audit_logs (room_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX uq_costume_vote
    ON tbl_costume_votes (room_id, entry_id, voter_id);

CREATE UNIQUE INDEX uq_room_event_seq
    ON tbl_room_events (room_id, event_seq);

CREATE UNIQUE INDEX uq_active_gift_batch
    ON tbl_gift_draw_batches (room_id)
    WHERE is_active = TRUE;

CREATE UNIQUE INDEX uq_auth_session_token_hash
    ON tbl_auth_sessions (token_hash);

-- 1:1 participant membership guard (while allowing NULL participant_id for tv_stage)
CREATE UNIQUE INDEX uq_membership_participant
    ON tbl_room_memberships (participant_id)
    WHERE participant_id IS NOT NULL;

-- Foreign-key & query performance indexes matching v5 ix flags
CREATE INDEX ix_participants_room_name       ON tbl_participants (room_id, display_name);
CREATE INDEX ix_memberships_room             ON tbl_room_memberships (room_id);
CREATE INDEX ix_auth_sessions_room           ON tbl_auth_sessions (room_id);
CREATE INDEX ix_auth_sessions_membership     ON tbl_auth_sessions (membership_id);
CREATE INDEX ix_media_assets_room_sha256     ON tbl_media_assets (room_id, sha256);
CREATE INDEX ix_media_assets_uploader        ON tbl_media_assets (uploader_id);
CREATE INDEX ix_media_variants_asset_type    ON tbl_media_variants (asset_id, variant_type);
CREATE INDEX ix_costume_entries_room         ON tbl_costume_entries (room_id);
CREATE INDEX ix_costume_entries_asset        ON tbl_costume_entries (asset_id);
CREATE INDEX ix_costume_votes_entry          ON tbl_costume_votes (entry_id);
CREATE INDEX ix_costume_votes_voter          ON tbl_costume_votes (voter_id);
CREATE INDEX ix_game_words_room              ON tbl_game_words (room_id);
CREATE INDEX ix_game_words_submitted_by      ON tbl_game_words (submitted_by);
CREATE INDEX ix_penalties_room               ON tbl_penalties (room_id);
CREATE INDEX ix_game_rounds_room             ON tbl_game_rounds (room_id);
CREATE INDEX ix_game_rounds_word             ON tbl_game_rounds (word_id);
CREATE INDEX ix_game_rounds_penalty          ON tbl_game_rounds (penalty_id);
CREATE INDEX ix_round_players_round          ON tbl_game_round_players (round_id);
CREATE INDEX ix_round_players_participant    ON tbl_game_round_players (participant_id);
CREATE INDEX ix_photos_room                  ON tbl_photos (room_id);
CREATE INDEX ix_photos_uploader              ON tbl_photos (uploader_id);
CREATE INDEX ix_photos_asset                 ON tbl_photos (asset_id);
CREATE INDEX ix_photo_consents_photo         ON tbl_photo_consents (photo_id);
CREATE INDEX ix_photo_consents_actor         ON tbl_photo_consents (actor_id);
CREATE INDEX ix_gift_boxes_room_number       ON tbl_gift_boxes (room_id, box_number);
CREATE INDEX ix_gift_boxes_giver             ON tbl_gift_boxes (giver_id);
CREATE INDEX ix_gift_draw_batches_room       ON tbl_gift_draw_batches (room_id);
CREATE INDEX ix_gift_draws_batch_order       ON tbl_gift_draws (batch_id, open_order);
CREATE INDEX ix_gift_draws_box               ON tbl_gift_draws (box_id);
CREATE INDEX ix_gift_draws_receiver          ON tbl_gift_draws (receiver_id);
CREATE INDEX ix_memories_room                ON tbl_memories (room_id);
CREATE INDEX ix_memories_author              ON tbl_memories (author_id);
CREATE INDEX ix_memory_attachments_memory    ON tbl_memory_attachments (memory_id);
CREATE INDEX ix_memory_attachments_photo     ON tbl_memory_attachments (photo_id);
CREATE INDEX ix_audio_tracks_room            ON tbl_audio_tracks (room_id);
CREATE INDEX ix_scene_bgm_map_room_scene     ON tbl_scene_bgm_map (room_id, scene_id, play_order);
CREATE INDEX ix_scene_bgm_map_track          ON tbl_scene_bgm_map (track_id);
CREATE INDEX ix_audio_events_room            ON tbl_audio_events (room_id);
CREATE INDEX ix_audio_events_track           ON tbl_audio_events (track_id);
CREATE INDEX ix_room_events_actor            ON tbl_room_events (actor_membership_id);
CREATE INDEX ix_audit_logs_room              ON tbl_audit_logs (room_id);
CREATE INDEX ix_audit_logs_actor             ON tbl_audit_logs (actor_membership_id);

-- -----------------------------------------------------------------------------
-- 4. TRIGGERS
-- -----------------------------------------------------------------------------

-- 4.1 Optimistic concurrency state_version bump on tbl_room_states
CREATE OR REPLACE FUNCTION fn_bump_room_state_version()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.state_version := OLD.state_version + 1;
    NEW.updated_at    := NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_room_states_version
    BEFORE UPDATE ON tbl_room_states
    FOR EACH ROW
    EXECUTE FUNCTION fn_bump_room_state_version();

-- 4.2 Atomic monotonic event_seq per room_id on tbl_room_events
CREATE OR REPLACE FUNCTION fn_assign_room_event_seq()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.event_seq IS NULL OR NEW.event_seq <= 0 THEN
        -- Serialize sequence allocation per room to prevent gaps/collisions under concurrency
        PERFORM pg_advisory_xact_lock(hashtext(NEW.room_id::text));
        SELECT COALESCE(MAX(event_seq), 0) + 1
          INTO NEW.event_seq
          FROM tbl_room_events
         WHERE room_id = NEW.room_id;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_room_events_seq
    BEFORE INSERT ON tbl_room_events
    FOR EACH ROW
    EXECUTE FUNCTION fn_assign_room_event_seq();

-- -----------------------------------------------------------------------------
-- 5. ATOMIC GIFT-DRAW HELPERS (DERANGEMENT + CONCURRENT-SAFE OPEN LOCK)
-- -----------------------------------------------------------------------------

-- 5.1 Create a new active derangement batch guaranteeing giver_id <> receiver_id
CREATE OR REPLACE FUNCTION fn_create_derangement_batch(p_room_id UUID)
RETURNS UUID
LANGUAGE plpgsql
AS $$
DECLARE
    v_box_ids      UUID[];
    v_giver_ids    UUID[];
    v_receiver_ids UUID[];
    v_n            INTEGER;
    v_attempt      INTEGER := 0;
    v_has_fixed    BOOLEAN := TRUE;
    v_tmp          UUID;
    v_j            INTEGER;
    v_i            INTEGER;
    v_batch_id     UUID;
BEGIN
    -- Serialize batch regeneration per room to respect uq_active_gift_batch
    PERFORM pg_advisory_xact_lock(hashtext('gift_batch:' || p_room_id::text));

    SELECT array_agg(b.box_id ORDER BY b.ord),
           array_agg(b.giver_id ORDER BY b.ord)
      INTO v_box_ids, v_giver_ids
      FROM (
          SELECT box_id, giver_id, random() AS ord
            FROM tbl_gift_boxes
           WHERE room_id = p_room_id
      ) b;

    v_n := COALESCE(array_length(v_box_ids, 1), 0);
    IF v_n < 2 THEN
        RAISE EXCEPTION 'Derangement requires at least 2 gift boxes in room %, found %', p_room_id, v_n;
    END IF;

    v_receiver_ids := v_giver_ids;

    -- Uniform rejection-sampled Fisher-Yates shuffle (expected ~2.72 tries)
    WHILE v_has_fixed AND v_attempt < 50 LOOP
        v_attempt := v_attempt + 1;
        FOR v_i IN REVERSE v_n..2 LOOP
            v_j := 1 + floor(random() * v_i)::INTEGER;
            v_tmp := v_receiver_ids[v_i];
            v_receiver_ids[v_i] := v_receiver_ids[v_j];
            v_receiver_ids[v_j] := v_tmp;
        END LOOP;

        v_has_fixed := FALSE;
        FOR v_i IN 1..v_n LOOP
            IF v_receiver_ids[v_i] = v_giver_ids[v_i] THEN
                v_has_fixed := TRUE;
                EXIT;
            END IF;
        END LOOP;
    END LOOP;

    -- Deterministic cyclic shift fallback on randomized order guarantees zero fixed points
    IF v_has_fixed THEN
        v_receiver_ids := v_giver_ids[2:v_n] || ARRAY[v_giver_ids[1]];
    END IF;

    -- Deactivate previous active batch for this room
    UPDATE tbl_gift_draw_batches
       SET is_active = FALSE
     WHERE room_id = p_room_id
       AND is_active = TRUE;

    INSERT INTO tbl_gift_draw_batches (room_id, is_active)
    VALUES (p_room_id, TRUE)
    RETURNING batch_id INTO v_batch_id;

    -- Insert draws (box order was already randomized via ORDER BY random())
    FOR v_i IN 1..v_n LOOP
        IF v_giver_ids[v_i] = v_receiver_ids[v_i] THEN
            RAISE EXCEPTION 'Derangement invariant violated at index %', v_i;
        END IF;

        INSERT INTO tbl_gift_draws (
            batch_id,
            box_id,
            receiver_id,
            open_order,
            reveal_state
        )
        VALUES (
            v_batch_id,
            v_box_ids[v_i],
            v_receiver_ids[v_i],
            v_i,
            'pending'
        );
    END LOOP;

    RETURN v_batch_id;
END;
$$;

-- 5.2 Atomically lock and open a gift draw (returns 0 rows if already claimed/opened)
CREATE OR REPLACE FUNCTION fn_open_gift_draw(
    p_draw_id    UUID,
    p_lock_token UUID
)
RETURNS TABLE (
    draw_id      UUID,
    batch_id     UUID,
    box_id       UUID,
    box_number   INTEGER,
    giver_id     UUID,
    receiver_id  UUID,
    open_order   INTEGER,
    reveal_state reveal_state_enum,
    lock_token   UUID,
    opened_at    TIMESTAMPTZ
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    WITH claimed AS (
        UPDATE tbl_gift_draws d
           SET reveal_state = 'opened',
               lock_token   = p_lock_token,
               opened_at    = NOW()
         WHERE d.draw_id = p_draw_id
           AND d.reveal_state = 'pending'
           AND d.lock_token IS NULL
        RETURNING
            d.draw_id,
            d.batch_id,
            d.box_id,
            d.receiver_id,
            d.open_order,
            d.reveal_state,
            d.lock_token,
            d.opened_at
    )
    SELECT
        c.draw_id,
        c.batch_id,
        c.box_id,
        b.box_number,
        b.giver_id,
        c.receiver_id,
        c.open_order,
        c.reveal_state,
        c.lock_token,
        c.opened_at
    FROM claimed c
    JOIN tbl_gift_boxes b ON b.box_id = c.box_id;
END;
$$;
