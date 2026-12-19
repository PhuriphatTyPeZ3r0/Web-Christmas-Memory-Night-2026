-- =============================================================================
-- Production seed: empty room + host and TV-stage access + audio configuration. No demo party content.
-- Guests join at runtime. No sample participants, game words, penalties, gifts, photos, costumes, votes, or memories are inserted.
-- Room:      XMAS26 ("คืนแห่งความทรงจำ")
-- Prod Host: อาร์ม (PIN: 2026 -> verified RFC 9106 Argon2id PHC hash)
-- =============================================================================

BEGIN;

-- Stable IDs for the production room XMAS26
-- Room:        11111111-1111-4111-8111-000000000001
-- Host participant: 22222222-2222-4222-8222-000000000001
-- Memberships: host 001, TV stage 009

-- -----------------------------------------------------------------------------
-- 1. Room, State, Settings, Audio Settings
-- -----------------------------------------------------------------------------
INSERT INTO tbl_rooms (room_id, room_code, event_title)
VALUES (
    '11111111-1111-4111-8111-000000000001',
    'XMAS26',
    'Christmas Memory Night 2026'
);

INSERT INTO tbl_room_states (
    room_id,
    current_scene,
    costume_revealed,
    active_game,
    active_word,
    round_seconds,
    timer_end_at,
    state_version
)
VALUES (
    '11111111-1111-4111-8111-000000000001',
    'lobby',
    FALSE,
    NULL,
    NULL,
    60,
    NULL,
    1
);

INSERT INTO tbl_room_settings (
    room_id,
    allow_self_vote,
    enable_photobooth_countdown,
    enable_gift_hint,
    allow_anonymous_memory,
    gift_budget_thb
)
VALUES (
    '11111111-1111-4111-8111-000000000001',
    TRUE,
    TRUE,
    FALSE,
    FALSE,
    300
);

INSERT INTO tbl_room_audio_settings (
    room_id,
    bgm_volume,
    sfx_volume,
    audio_owner
)
VALUES (
    '11111111-1111-4111-8111-000000000001',
    0.70,
    0.90,
    'tv'
);

-- -----------------------------------------------------------------------------
-- 2. Production identities: host and TV stage only. Guests join at runtime.
-- -----------------------------------------------------------------------------
INSERT INTO tbl_participants (participant_id, room_id, display_name, avatar_url)
VALUES (
    '22222222-2222-4222-8222-000000000001',
    '11111111-1111-4111-8111-000000000001',
    'Host',
    NULL
);

INSERT INTO tbl_room_memberships (membership_id, room_id, participant_id, role, status, host_pin_hash)
VALUES
    (
        '33333333-3333-4333-8333-000000000001',
        '11111111-1111-4111-8111-000000000001',
        '22222222-2222-4222-8222-000000000001',
        'host',
        'active',
        '$argon2id$v=19$m=19456,t=2,p=1$Ce2vWoBdUmVgy6QnJgwfJQ$Nt6uhkg2ApxUEPABbhxOD1PuTz2Zlc5JvDK4fKRA2f0'
    ),
    (
        '33333333-3333-4333-8333-000000000009',
        '11111111-1111-4111-8111-000000000001',
        NULL,
        'tv_stage',
        'active',
        NULL
    );

-- Wheel penalties (required for the penalty wheel to work)
INSERT INTO tbl_penalties (penalty_id, room_id, title, slice_color, is_active)
VALUES
    ('44444444-4444-4444-8444-000000000001', '11111111-1111-4111-8111-000000000001', 'เต้น Jingle Bells 15 วิ', '#C62828', TRUE),
    ('44444444-4444-4444-8444-000000000002', '11111111-1111-4111-8111-000000000001', 'ร้องเพลงท่อนฮุคเสียงเป็ด', '#1B5E20', TRUE),
    ('44444444-4444-4444-8444-000000000003', '11111111-1111-4111-8111-000000000001', 'ทำหน้าตลกให้เพื่อนถ่ายรูป', '#E69F00', TRUE),
    ('44444444-4444-4444-8444-000000000004', '11111111-1111-4111-8111-000000000001', 'ดื่มน้ำมะนาวเพียว 1 ช็อต', '#AD1457', TRUE),
    ('44444444-4444-4444-8444-000000000005', '11111111-1111-4111-8111-000000000001', 'พูดชมเพื่อนข้างขวา 3 ข้อ', '#2E7D32', TRUE),
    ('44444444-4444-4444-8444-000000000006', '11111111-1111-4111-8111-000000000001', 'เลียนแบบท่าซานต้าแจกของ', '#B71C1C', TRUE);

-- No sample words, participants, gifts, photos, votes, costumes, or memories are seeded.

-- 9. Audio Tracks (BGM per scene + SFX including 'fahh') & Scene BGM Map
-- -----------------------------------------------------------------------------
INSERT INTO tbl_audio_tracks (track_id, room_id, title, track_type, file_url, duration_sec, is_custom)
VALUES
    ('99999999-9999-4999-8999-000000000001', '11111111-1111-4111-8111-000000000001', 'Cozy Fireplace Jazz',      'bgm', '/audio/bgm-lobby.mp3',      185, FALSE),
    ('99999999-9999-4999-8999-000000000002', '11111111-1111-4111-8111-000000000001', 'Festive Runway Swing',     'bgm', '/audio/bgm-costume.mp3',    162, FALSE),
    ('99999999-9999-4999-8999-000000000003', '11111111-1111-4111-8111-000000000001', 'Party Game Upbeat Bells',  'bgm', '/audio/bgm-game.mp3',       148, FALSE),
    ('99999999-9999-4999-8999-000000000004', '11111111-1111-4111-8111-000000000001', 'Gift Suspense Carousel',   'bgm', '/audio/bgm-gift.mp3',       154, FALSE),
    ('99999999-9999-4999-8999-000000000005', '11111111-1111-4111-8111-000000000001', 'Warm Memory Piano',        'bgm', '/audio/bgm-memory.mp3',     210, FALSE),
    -- SFX tracks (including required 'fahh')
    ('99999999-9999-4999-8999-000000000101', '11111111-1111-4111-8111-000000000001', 'fahh',                     'sfx', '/audio/fahh.mp3',             3, FALSE),
    ('99999999-9999-4999-8999-000000000102', '11111111-1111-4111-8111-000000000001', 'Camera Shutter Flash',     'sfx', '/audio/shutter.mp3',          1, FALSE),
    ('99999999-9999-4999-8999-000000000103', '11111111-1111-4111-8111-000000000001', 'Countdown Beep',           'sfx', '/audio/countdown-beep.mp3',   1, FALSE),
    ('99999999-9999-4999-8999-000000000104', '11111111-1111-4111-8111-000000000001', 'Confetti Fanfare',         'sfx', '/audio/confetti-fanfare.mp3', 4, FALSE);

INSERT INTO tbl_scene_bgm_map (room_id, scene_id, track_id, play_order, is_loop)
VALUES
    ('11111111-1111-4111-8111-000000000001', 'lobby',      '99999999-9999-4999-8999-000000000001', 1, TRUE),
    ('11111111-1111-4111-8111-000000000001', 'costume',    '99999999-9999-4999-8999-000000000002', 1, TRUE),
    ('11111111-1111-4111-8111-000000000001', 'game',       '99999999-9999-4999-8999-000000000003', 1, TRUE),
    ('11111111-1111-4111-8111-000000000001', 'photobooth', '99999999-9999-4999-8999-000000000001', 1, TRUE),
    ('11111111-1111-4111-8111-000000000001', 'gift',       '99999999-9999-4999-8999-000000000004', 1, TRUE),
    ('11111111-1111-4111-8111-000000000001', 'memory',     '99999999-9999-4999-8999-000000000005', 1, TRUE);

-- -----------------------------------------------------------------------------
-- 10. Initial Room Event (triggers trg_room_events_seq -> event_seq = 1) & Audit Log
-- -----------------------------------------------------------------------------
INSERT INTO tbl_room_events (room_id, event_type, actor_membership_id, payload_json)
VALUES (
    '11111111-1111-4111-8111-000000000001',
    'room.seeded',
    '33333333-3333-4333-8333-000000000001',
    '{"room_code":"XMAS26","participants":1,"gift_boxes":0}'::jsonb
);

INSERT INTO tbl_audit_logs (room_id, actor_membership_id, action, idempotency_key, target_ref, metadata_json)
VALUES (
    '11111111-1111-4111-8111-000000000001',
    '33333333-3333-4333-8333-000000000001',
    'room.seed_prod_empty',
    'seed-prod-xmas26-v2',
    'XMAS26',
    '{"event_title":"Christmas Memory Night 2026"}'::jsonb
);

COMMIT;
