use std::collections::HashMap;

use axum::{
    extract::{Path, Query, State},
    http::HeaderMap,
    Json,
};
use serde::Deserialize;
use sqlx::Row;
use uuid::Uuid;

use crate::{
    auth::authenticate_optional,
    db::resolve_room,
    error::AppResult,
    models::{
        filter_photos_for_snapshot, project_costume_leaderboard, project_gift_box_hint,
        project_gift_draw, AudioSettingsDto, AudioTrackDto, CostumeEntryDto,
        CostumeLeaderboardItem, GameRoundDto, GameSnapshotDto, GameWordDto, GiftBatchDto,
        GiftBoxDto, MemoryAttachmentDto, MemoryDto, ParticipantDto, PenaltyDto, PhotoDto,
        RawGiftDraw, RoomInfo, RoomSettingsDto, RoomStateDto, SceneBgmMapDto, SnapshotResponse,
    },
    state::AppState,
    sync::latest_event_seq,
};

#[derive(Debug, Deserialize, Default)]
pub struct SnapshotQuery {
    #[serde(default)]
    pub include_own_private: bool,
    #[serde(default)]
    pub include_my_private_photos: bool,
}

/// `GET /api/rooms/:code/snapshot`
pub async fn snapshot_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    headers: HeaderMap,
    Query(query): Query<SnapshotQuery>,
) -> AppResult<Json<SnapshotResponse>> {
    let room = resolve_room(&state.pool, &code).await?;
    let auth = authenticate_optional(&state.pool, &headers, &room.room_code).await?;
    let caller_participant_id = auth.as_ref().and_then(|a| a.participant_id);
    let include_own_private =
        (query.include_own_private || query.include_my_private_photos) && caller_participant_id.is_some();

    // 1. Room state
    let state_row = sqlx::query(
        r#"
        SELECT
            current_scene::text AS current_scene,
            costume_revealed,
            active_game::text AS active_game,
            active_word,
            round_seconds,
            timer_end_at,
            state_version,
            updated_at
          FROM tbl_room_states
         WHERE room_id = $1
        "#,
    )
    .bind(room.room_id)
    .fetch_one(&state.pool)
    .await?;

    let room_state = RoomStateDto {
        current_scene: state_row.try_get("current_scene")?,
        costume_revealed: state_row.try_get("costume_revealed")?,
        active_game: state_row.try_get("active_game")?,
        active_word: state_row.try_get("active_word")?,
        round_seconds: state_row.try_get("round_seconds")?,
        timer_end_at: state_row.try_get("timer_end_at")?,
        state_version: state_row.try_get("state_version")?,
        updated_at: state_row.try_get("updated_at")?,
    };

    // 2. Room settings
    let settings_row = sqlx::query(
        r#"
        SELECT
            allow_self_vote,
            enable_photobooth_countdown,
            enable_gift_hint,
            allow_anonymous_memory,
            gift_budget_thb
          FROM tbl_room_settings
         WHERE room_id = $1
        "#,
    )
    .bind(room.room_id)
    .fetch_one(&state.pool)
    .await?;

    let settings = RoomSettingsDto {
        allow_self_vote: settings_row.try_get("allow_self_vote")?,
        enable_photobooth_countdown: settings_row.try_get("enable_photobooth_countdown")?,
        enable_gift_hint: settings_row.try_get("enable_gift_hint")?,
        allow_anonymous_memory: settings_row.try_get("allow_anonymous_memory")?,
        gift_budget_thb: settings_row.try_get("gift_budget_thb")?,
    };

    // 3. Participants
    let participant_rows = sqlx::query(
        r#"
        SELECT
            p.participant_id,
            p.display_name,
            p.avatar_url,
            p.joined_at,
            COALESCE(m.role::text, 'player') AS role
          FROM tbl_participants p
          LEFT JOIN tbl_room_memberships m
                 ON m.participant_id = p.participant_id AND m.room_id = p.room_id
         WHERE p.room_id = $1
           AND (m.membership_id IS NULL OR m.status = 'active')
         ORDER BY p.joined_at ASC, p.display_name ASC
        "#,
    )
    .bind(room.room_id)
    .fetch_all(&state.pool)
    .await?;

    let mut participants = Vec::with_capacity(participant_rows.len());
    for row in participant_rows {
        participants.push(ParticipantDto {
            participant_id: row.try_get("participant_id")?,
            display_name: row.try_get("display_name")?,
            avatar_url: row.try_get("avatar_url")?,
            role: row.try_get("role")?,
            joined_at: row.try_get("joined_at")?,
        });
    }

    // 4. Costume entries (NEVER include scores here)
    let costume_rows = sqlx::query(
        r#"
        SELECT
            e.entry_id,
            e.participant_id,
            p.display_name AS participant_name,
            e.costume_name,
            e.asset_id,
            (
                SELECT v.object_url
                  FROM tbl_media_variants v
                 WHERE v.asset_id = e.asset_id
                 ORDER BY CASE v.variant_type::text
                            WHEN 'card_720' THEN 1
                            WHEN 'full_1080' THEN 2
                            WHEN 'original' THEN 3
                            ELSE 4
                          END
                 LIMIT 1
            ) AS image_url,
            e.submitted_at,
            COUNT(cv.vote_id)::bigint AS vote_count
          FROM tbl_costume_entries e
          JOIN tbl_participants p ON p.participant_id = e.participant_id
          LEFT JOIN tbl_costume_votes cv ON cv.entry_id = e.entry_id
         WHERE e.room_id = $1
         GROUP BY e.entry_id, p.display_name
         ORDER BY e.submitted_at ASC
        "#,
    )
    .bind(room.room_id)
    .fetch_all(&state.pool)
    .await?;

    let mut costume_entries = Vec::with_capacity(costume_rows.len());
    for row in costume_rows {
        costume_entries.push(CostumeEntryDto {
            entry_id: row.try_get("entry_id")?,
            participant_id: row.try_get("participant_id")?,
            participant_name: row.try_get("participant_name")?,
            costume_name: row.try_get("costume_name")?,
            asset_id: row.try_get("asset_id")?,
            image_url: row.try_get("image_url")?,
            submitted_at: row.try_get("submitted_at")?,
            vote_count: row.try_get("vote_count")?,
        });
    }

    // Caller's voted entry IDs
    let costume_voted_ids: Vec<Uuid> = if let Some(pid) = caller_participant_id {
        sqlx::query_scalar(
            r#"
            SELECT entry_id
              FROM tbl_costume_votes
             WHERE room_id = $1 AND voter_id = $2
            "#,
        )
        .bind(room.room_id)
        .bind(pid)
        .fetch_all(&state.pool)
        .await?
    } else {
        Vec::new()
    };

    // 5. Costume leaderboard — STRICTLY hidden when costume_revealed == false
    let costume_leaderboard = if room_state.costume_revealed {
        let lb_rows = sqlx::query(
            r#"
            SELECT
                e.entry_id,
                e.participant_id,
                p.display_name AS participant_name,
                e.costume_name,
                (
                    SELECT v.object_url
                      FROM tbl_media_variants v
                     WHERE v.asset_id = e.asset_id
                     ORDER BY CASE v.variant_type::text
                                WHEN 'card_720' THEN 1
                                WHEN 'full_1080' THEN 2
                                WHEN 'original' THEN 3
                                ELSE 4
                              END
                     LIMIT 1
                ) AS image_url,
                COALESCE(AVG(cv.stars)::float8, 0.0) AS avg_stars,
                COALESCE(SUM(cv.stars)::bigint, 0) AS total_stars,
                COUNT(cv.vote_id)::bigint AS vote_count
              FROM tbl_costume_entries e
              JOIN tbl_participants p ON p.participant_id = e.participant_id
              LEFT JOIN tbl_costume_votes cv ON cv.entry_id = e.entry_id
             WHERE e.room_id = $1
             GROUP BY e.entry_id, p.display_name
            "#,
        )
        .bind(room.room_id)
        .fetch_all(&state.pool)
        .await?;

        let mut items = Vec::with_capacity(lb_rows.len());
        for row in lb_rows {
            let avg_raw: f64 = row.try_get("avg_stars")?;
            items.push(CostumeLeaderboardItem {
                rank: 0,
                entry_id: row.try_get("entry_id")?,
                participant_id: row.try_get("participant_id")?,
                participant_name: row.try_get("participant_name")?,
                costume_name: row.try_get("costume_name")?,
                image_url: row.try_get("image_url")?,
                avg_stars: (avg_raw * 100.0).round() / 100.0,
                total_stars: row.try_get("total_stars")?,
                vote_count: row.try_get("vote_count")?,
            });
        }
        project_costume_leaderboard(true, items)
    } else {
        project_costume_leaderboard(false, Vec::new())
    };

    // 6. Game words, penalties, recent rounds
    let word_rows = sqlx::query(
        r#"
        SELECT word_id, game_type, category, word_text, is_custom, submitted_by, is_used
          FROM tbl_game_words
         WHERE room_id = $1
         ORDER BY created_at ASC
        "#,
    )
    .bind(room.room_id)
    .fetch_all(&state.pool)
    .await?;

    let mut words = Vec::with_capacity(word_rows.len());
    for row in word_rows {
        words.push(GameWordDto {
            word_id: row.try_get("word_id")?,
            game_type: row.try_get("game_type")?,
            category: row.try_get("category")?,
            word_text: row.try_get("word_text")?,
            is_custom: row.try_get("is_custom")?,
            submitted_by: row.try_get("submitted_by")?,
            is_used: row.try_get("is_used")?,
        });
    }

    let penalty_rows = sqlx::query(
        r#"
        SELECT penalty_id, title, slice_color, is_active
          FROM tbl_penalties
         WHERE room_id = $1
         ORDER BY penalty_id ASC
        "#,
    )
    .bind(room.room_id)
    .fetch_all(&state.pool)
    .await?;

    let mut penalties = Vec::with_capacity(penalty_rows.len());
    for row in penalty_rows {
        penalties.push(PenaltyDto {
            penalty_id: row.try_get("penalty_id")?,
            title: row.try_get("title")?,
            slice_color: row.try_get("slice_color")?,
            is_active: row.try_get("is_active")?,
        });
    }

    let round_rows = sqlx::query(
        r#"
        SELECT round_id, game_type::text AS game_type, word_id, penalty_id, duration_sec, played_at
          FROM tbl_game_rounds
         WHERE room_id = $1
         ORDER BY played_at DESC
         LIMIT 10
        "#,
    )
    .bind(room.room_id)
    .fetch_all(&state.pool)
    .await?;

    let mut recent_rounds = Vec::with_capacity(round_rows.len());
    for row in round_rows {
        recent_rounds.push(GameRoundDto {
            round_id: row.try_get("round_id")?,
            game_type: row.try_get("game_type")?,
            word_id: row.try_get("word_id")?,
            penalty_id: row.try_get("penalty_id")?,
            duration_sec: row.try_get("duration_sec")?,
            played_at: row.try_get("played_at")?,
        });
    }

    // 7. Photos — STRICTLY show_on_tv = TRUE unless caller asks for own private uploads with auth
    let photo_rows = sqlx::query(
        r#"
        SELECT
            ph.photo_id,
            ph.uploader_id,
            p.display_name AS uploader_name,
            ph.asset_id,
            ph.mode::text AS mode,
            ph.show_on_tv,
            ph.created_at,
            (
                SELECT v.object_url
                  FROM tbl_media_variants v
                 WHERE v.asset_id = ph.asset_id
                 ORDER BY CASE v.variant_type::text
                            WHEN 'full_1080' THEN 1
                            WHEN 'card_720' THEN 2
                            WHEN 'original' THEN 3
                            ELSE 4
                          END
                 LIMIT 1
            ) AS object_url,
            (
                SELECT v.object_url
                  FROM tbl_media_variants v
                 WHERE v.asset_id = ph.asset_id
                   AND v.variant_type = 'thumb_320'
                 LIMIT 1
            ) AS thumb_url
          FROM tbl_photos ph
          JOIN tbl_participants p ON p.participant_id = ph.uploader_id
         WHERE ph.room_id = $1
           AND (
                ph.show_on_tv = TRUE
                OR ($2::boolean = TRUE AND ph.uploader_id = $3)
           )
         ORDER BY ph.created_at DESC
        "#,
    )
    .bind(room.room_id)
    .bind(include_own_private)
    .bind(caller_participant_id)
    .fetch_all(&state.pool)
    .await?;

    let mut raw_photos = Vec::with_capacity(photo_rows.len());
    for row in photo_rows {
        raw_photos.push(PhotoDto {
            photo_id: row.try_get("photo_id")?,
            uploader_id: row.try_get("uploader_id")?,
            uploader_name: row.try_get("uploader_name")?,
            asset_id: row.try_get("asset_id")?,
            mode: row.try_get("mode")?,
            show_on_tv: row.try_get("show_on_tv")?,
            object_url: row.try_get("object_url")?,
            thumb_url: row.try_get("thumb_url")?,
            created_at: row.try_get("created_at")?,
        });
    }
    let photos = filter_photos_for_snapshot(raw_photos, include_own_private, caller_participant_id);

    // 8. Gift boxes (hint_text hidden when enable_gift_hint == false)
    let box_rows = sqlx::query(
        r#"
        SELECT
            b.box_id,
            b.box_number,
            b.giver_id,
            p.display_name AS giver_name,
            b.hint_text
          FROM tbl_gift_boxes b
          JOIN tbl_participants p ON p.participant_id = b.giver_id
         WHERE b.room_id = $1
         ORDER BY b.box_number ASC
        "#,
    )
    .bind(room.room_id)
    .fetch_all(&state.pool)
    .await?;

    let mut gift_boxes = Vec::with_capacity(box_rows.len());
    for row in box_rows {
        let raw_hint: Option<String> = row.try_get("hint_text")?;
        gift_boxes.push(GiftBoxDto {
            box_id: row.try_get("box_id")?,
            box_number: row.try_get("box_number")?,
            giver_id: row.try_get("giver_id")?,
            giver_name: row.try_get("giver_name")?,
            hint_text: project_gift_box_hint(settings.enable_gift_hint, raw_hint),
        });
    }

    // 9. Active gift draw batch (hides receiver_id until reveal_state == 'opened')
    let batch_row = sqlx::query(
        r#"
        SELECT batch_id, is_active, created_at
          FROM tbl_gift_draw_batches
         WHERE room_id = $1 AND is_active = TRUE
         LIMIT 1
        "#,
    )
    .bind(room.room_id)
    .fetch_optional(&state.pool)
    .await?;

    let gift_batch = if let Some(b_row) = batch_row {
        let batch_id: Uuid = b_row.try_get("batch_id")?;
        let draw_rows = sqlx::query(
            r#"
            SELECT
                d.draw_id,
                d.box_id,
                b.box_number,
                d.open_order,
                d.reveal_state::text AS reveal_state,
                d.opened_at,
                b.giver_id,
                g.display_name AS giver_name,
                d.receiver_id,
                r.display_name AS receiver_name
              FROM tbl_gift_draws d
              JOIN tbl_gift_boxes b ON b.box_id = d.box_id
              JOIN tbl_participants g ON g.participant_id = b.giver_id
              JOIN tbl_participants r ON r.participant_id = d.receiver_id
             WHERE d.batch_id = $1
             ORDER BY d.open_order ASC
            "#,
        )
        .bind(batch_id)
        .fetch_all(&state.pool)
        .await?;

        let mut draws = Vec::with_capacity(draw_rows.len());
        for row in draw_rows {
            let raw = RawGiftDraw {
                draw_id: row.try_get("draw_id")?,
                box_id: row.try_get("box_id")?,
                box_number: row.try_get("box_number")?,
                open_order: row.try_get("open_order")?,
                reveal_state: row.try_get("reveal_state")?,
                opened_at: row.try_get("opened_at")?,
                giver_id: row.try_get("giver_id")?,
                giver_name: row.try_get("giver_name")?,
                receiver_id: row.try_get("receiver_id")?,
                receiver_name: row.try_get("receiver_name")?,
            };
            draws.push(project_gift_draw(raw));
        }

        Some(GiftBatchDto {
            batch_id,
            is_active: b_row.try_get("is_active")?,
            created_at: b_row.try_get("created_at")?,
            draws,
        })
    } else {
        None
    };

    // 10. Memories (always with author_name; attachments only include consented photos)
    let memory_rows = sqlx::query(
        r#"
        SELECT
            m.memory_id,
            m.author_id,
            p.display_name AS author_name,
            p.avatar_url AS author_avatar_url,
            m.message,
            m.is_shown,
            m.display_order,
            m.shown_at,
            m.created_at
          FROM tbl_memories m
          JOIN tbl_participants p ON p.participant_id = m.author_id
         WHERE m.room_id = $1
         ORDER BY m.display_order ASC, m.created_at ASC
        "#,
    )
    .bind(room.room_id)
    .fetch_all(&state.pool)
    .await?;

    let attachment_rows = sqlx::query(
        r#"
        SELECT
            ma.memory_id,
            ma.photo_id,
            ma.sort_order,
            (
                SELECT v.object_url
                  FROM tbl_media_variants v
                 WHERE v.asset_id = ph.asset_id
                 ORDER BY CASE v.variant_type::text
                            WHEN 'full_1080' THEN 1
                            WHEN 'card_720' THEN 2
                            WHEN 'original' THEN 3
                            ELSE 4
                          END
                 LIMIT 1
            ) AS object_url,
            (
                SELECT v.object_url
                  FROM tbl_media_variants v
                 WHERE v.asset_id = ph.asset_id
                   AND v.variant_type = 'thumb_320'
                 LIMIT 1
            ) AS thumb_url
          FROM tbl_memory_attachments ma
          JOIN tbl_memories m ON m.memory_id = ma.memory_id
          JOIN tbl_photos ph ON ph.photo_id = ma.photo_id
         WHERE m.room_id = $1
           AND ph.show_on_tv = TRUE
         ORDER BY ma.sort_order ASC
        "#,
    )
    .bind(room.room_id)
    .fetch_all(&state.pool)
    .await?;

    let mut attachments_by_memory: HashMap<Uuid, Vec<MemoryAttachmentDto>> = HashMap::new();
    for row in attachment_rows {
        let memory_id: Uuid = row.try_get("memory_id")?;
        attachments_by_memory
            .entry(memory_id)
            .or_default()
            .push(MemoryAttachmentDto {
                photo_id: row.try_get("photo_id")?,
                object_url: row.try_get("object_url")?,
                thumb_url: row.try_get("thumb_url")?,
                sort_order: row.try_get("sort_order")?,
            });
    }

    let mut memories = Vec::with_capacity(memory_rows.len());
    for row in memory_rows {
        let memory_id: Uuid = row.try_get("memory_id")?;
        memories.push(MemoryDto {
            memory_id,
            author_id: row.try_get("author_id")?,
            author_name: row.try_get("author_name")?,
            author_avatar_url: row.try_get("author_avatar_url")?,
            message: row.try_get("message")?,
            is_shown: row.try_get("is_shown")?,
            display_order: row.try_get("display_order")?,
            shown_at: row.try_get("shown_at")?,
            created_at: row.try_get("created_at")?,
            attachments: attachments_by_memory.remove(&memory_id).unwrap_or_default(),
        });
    }

    // 11. Audio settings, tracks, scene BGM map
    let audio_row = sqlx::query(
        r#"
        SELECT
            bgm_volume::float8 AS bgm_volume,
            sfx_volume::float8 AS sfx_volume,
            audio_owner,
            updated_at
          FROM tbl_room_audio_settings
         WHERE room_id = $1
        "#,
    )
    .bind(room.room_id)
    .fetch_one(&state.pool)
    .await?;

    let audio_settings = AudioSettingsDto {
        bgm_volume: audio_row.try_get("bgm_volume")?,
        sfx_volume: audio_row.try_get("sfx_volume")?,
        audio_owner: audio_row.try_get("audio_owner")?,
        updated_at: audio_row.try_get("updated_at")?,
    };

    let track_rows = sqlx::query(
        r#"
        SELECT
            track_id,
            title,
            track_type::text AS track_type,
            file_url,
            duration_sec,
            is_custom
          FROM tbl_audio_tracks
         WHERE room_id = $1
         ORDER BY track_type ASC, title ASC
        "#,
    )
    .bind(room.room_id)
    .fetch_all(&state.pool)
    .await?;

    let mut audio_tracks = Vec::with_capacity(track_rows.len());
    for row in track_rows {
        audio_tracks.push(AudioTrackDto {
            track_id: row.try_get("track_id")?,
            title: row.try_get("title")?,
            track_type: row.try_get("track_type")?,
            file_url: row.try_get("file_url")?,
            duration_sec: row.try_get("duration_sec")?,
            is_custom: row.try_get("is_custom")?,
        });
    }

    let bgm_rows = sqlx::query(
        r#"
        SELECT scene_id::text AS scene_id, track_id, play_order, is_loop
          FROM tbl_scene_bgm_map
         WHERE room_id = $1
         ORDER BY scene_id ASC, play_order ASC
        "#,
    )
    .bind(room.room_id)
    .fetch_all(&state.pool)
    .await?;

    let mut scene_bgm_map = Vec::with_capacity(bgm_rows.len());
    for row in bgm_rows {
        scene_bgm_map.push(SceneBgmMapDto {
            scene_id: row.try_get("scene_id")?,
            track_id: row.try_get("track_id")?,
            play_order: row.try_get("play_order")?,
            is_loop: row.try_get("is_loop")?,
        });
    }

    let latest_seq = latest_event_seq(&state.pool, room.room_id).await?;

    Ok(Json(SnapshotResponse {
        room: RoomInfo {
            room_id: room.room_id,
            room_code: room.room_code,
            event_title: room.event_title,
            created_at: room.created_at,
        },
        game: GameSnapshotDto {
            active_game: room_state.active_game.clone(),
            active_word: room_state.active_word.clone(),
            round_seconds: room_state.round_seconds,
            timer_end_at: room_state.timer_end_at,
            words,
            penalties,
            recent_rounds,
        },
        state: room_state,
        settings,
        participants,
        costume_entries,
        costume_voted_ids,
        costume_leaderboard,
        photos,
        gift_boxes,
        gift_batch,
        memories,
        audio_settings,
        audio_tracks,
        scene_bgm_map,
        latest_event_seq: latest_seq,
    }))
}
