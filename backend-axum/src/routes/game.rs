use axum::{
    body::Bytes,
    extract::{Path, State},
    http::HeaderMap,
    Json,
};
use chrono::{DateTime, Duration, Utc};
use rand::Rng;
use serde::{de::DeserializeOwned, Deserialize};
use serde_json::{json, Value};
use sqlx::Row;
use uuid::Uuid;

use crate::{
    auth::authenticate_bearer,
    error::{AppError, AppResult},
    state::AppState,
    sync::insert_room_event,
};

const VALID_GAMES: [&str; 4] = ["headbanz", "lipread", "blindhit", "wheel"];
const VALID_WORD_GAME_TYPES: [&str; 3] = ["headbanz", "lipread", "both"];

fn parse_optional_json<T: DeserializeOwned + Default>(bytes: &[u8]) -> AppResult<T> {
    if bytes.is_empty() || bytes.iter().all(|b| b.is_ascii_whitespace()) {
        return Ok(T::default());
    }
    serde_json::from_slice(bytes)
        .map_err(|e| AppError::bad_request(format!("Invalid JSON body: {e}")))
}

#[derive(Debug, Deserialize)]
pub struct GameConfigRequest {
    pub active_game: Option<Option<String>>,
    pub round_seconds: Option<i32>,
    pub timer_end_at: Option<Option<DateTime<Utc>>>,
    pub start_timer: Option<bool>,
    pub clear_timer: Option<bool>,
    pub active_word: Option<Option<String>>,
}

#[derive(Debug, Deserialize)]
pub struct SubmitWordRequest {
    pub word_text: String,
    pub game_type: Option<String>,
    pub category: Option<String>,
}

#[derive(Debug, Deserialize, Default)]
pub struct NextWordRequest {
    pub game_type: Option<String>,
    pub category: Option<String>,
    pub reset_if_exhausted: Option<bool>,
}

#[derive(Debug, Deserialize, Default)]
pub struct WheelSpinRequest {
    pub loser_participant_id: Option<Uuid>,
}

/// `POST /api/rooms/:code/game/config` (host only)
pub async fn game_config_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    headers: HeaderMap,
    Json(body): Json<GameConfigRequest>,
) -> AppResult<Json<Value>> {
    let auth = authenticate_bearer(&state.pool, &headers, &code).await?;
    auth.require_host()?;

    let mut tx = state.pool.begin().await?;

    let current = sqlx::query(
        r#"
        SELECT
            active_game::text AS active_game,
            active_word,
            round_seconds,
            timer_end_at
          FROM tbl_room_states
         WHERE room_id = $1
         FOR UPDATE
        "#,
    )
    .bind(auth.room_id)
    .fetch_one(&mut *tx)
    .await?;

    let mut active_game: Option<String> = current.try_get("active_game")?;
    let mut active_word: Option<String> = current.try_get("active_word")?;
    let mut round_seconds: i32 = current.try_get("round_seconds")?;
    let mut timer_end_at: Option<DateTime<Utc>> = current.try_get("timer_end_at")?;

    if let Some(game_opt) = body.active_game {
        if let Some(ref g) = game_opt {
            let trimmed = g.trim();
            if !VALID_GAMES.contains(&trimmed) {
                return Err(AppError::bad_request(format!(
                    "Invalid active_game '{}'; expected one of {:?}",
                    trimmed, VALID_GAMES
                )));
            }
            active_game = Some(trimmed.to_string());
        } else {
            active_game = None;
        }
    }

    if let Some(secs) = body.round_seconds {
        if secs <= 0 || secs > 3600 {
            return Err(AppError::bad_request(
                "round_seconds must be between 1 and 3600",
            ));
        }
        round_seconds = secs;
    }

    if let Some(word_opt) = body.active_word {
        if let Some(w) = word_opt {
            let trimmed = w.trim();
            if trimmed.chars().count() > 200 {
                return Err(AppError::bad_request(
                    "active_word exceeds maximum length of 200 characters",
                ));
            }
            active_word = if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            };
        } else {
            active_word = None;
        }
    }

    if let Some(end_opt) = body.timer_end_at {
        timer_end_at = end_opt;
    }
    if body.start_timer == Some(true) {
        timer_end_at = Some(Utc::now() + Duration::seconds(i64::from(round_seconds)));
    }
    if body.clear_timer == Some(true) {
        timer_end_at = None;
    }

    let updated = sqlx::query(
        r#"
        UPDATE tbl_room_states
           SET active_game   = $1::game_type_enum,
               active_word   = $2,
               round_seconds = $3,
               timer_end_at  = $4
         WHERE room_id = $5
        RETURNING state_version, updated_at
        "#,
    )
    .bind(&active_game)
    .bind(&active_word)
    .bind(round_seconds)
    .bind(timer_end_at)
    .bind(auth.room_id)
    .fetch_one(&mut *tx)
    .await?;

    let state_version: i64 = updated.try_get("state_version")?;
    let updated_at: DateTime<Utc> = updated.try_get("updated_at")?;

    let payload = json!({
        "active_game": active_game,
        "active_word": active_word,
        "round_seconds": round_seconds,
        "timer_end_at": timer_end_at,
        "state_version": state_version,
        "updated_at": updated_at
    });

    let envelope = insert_room_event(
        &mut tx,
        auth.room_id,
        &auth.room_code,
        Some(auth.membership_id),
        "game_config_updated",
        payload.clone(),
    )
    .await?;

    tx.commit().await?;
    state.hub.publish(envelope.clone()).await;

    Ok(Json(json!({
        "active_game": active_game,
        "active_word": active_word,
        "round_seconds": round_seconds,
        "timer_end_at": timer_end_at,
        "state_version": state_version,
        "updated_at": updated_at,
        "event_seq": envelope.event_seq
    })))
}

/// `POST /api/rooms/:code/game/words` (player/host)
pub async fn submit_game_word_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    headers: HeaderMap,
    Json(body): Json<SubmitWordRequest>,
) -> AppResult<Json<Value>> {
    let auth = authenticate_bearer(&state.pool, &headers, &code).await?;
    let participant_id = auth.require_player_or_host()?;

    let word_text = body.word_text.trim();
    if word_text.is_empty() || word_text.chars().count() > 200 {
        return Err(AppError::bad_request(
            "word_text must be between 1 and 200 characters",
        ));
    }

    let game_type = body.game_type.as_deref().unwrap_or("both").trim();
    if !VALID_WORD_GAME_TYPES.contains(&game_type) {
        return Err(AppError::bad_request(format!(
            "Invalid game_type '{}'; expected one of {:?}",
            game_type, VALID_WORD_GAME_TYPES
        )));
    }

    let category = body
        .category
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("custom");
    if category.chars().count() > 40 {
        return Err(AppError::bad_request(
            "category exceeds maximum length of 40 characters",
        ));
    }

    let mut tx = state.pool.begin().await?;

    let row = sqlx::query(
        r#"
        INSERT INTO tbl_game_words (room_id, game_type, category, word_text, is_custom, submitted_by, is_used)
        VALUES ($1, $2, $3, $4, TRUE, $5, FALSE)
        RETURNING word_id, created_at
        "#,
    )
    .bind(auth.room_id)
    .bind(game_type)
    .bind(category)
    .bind(word_text)
    .bind(participant_id)
    .fetch_one(&mut *tx)
    .await?;

    let word_id: Uuid = row.try_get("word_id")?;
    let created_at: DateTime<Utc> = row.try_get("created_at")?;

    let envelope = insert_room_event(
        &mut tx,
        auth.room_id,
        &auth.room_code,
        Some(auth.membership_id),
        "game_word_added",
        json!({
            "word_id": word_id,
            "game_type": game_type,
            "category": category,
            "word_text": word_text,
            "is_custom": true,
            "submitted_by": participant_id,
            "created_at": created_at
        }),
    )
    .await?;

    tx.commit().await?;
    state.hub.publish(envelope.clone()).await;

    Ok(Json(json!({
        "word_id": word_id,
        "game_type": game_type,
        "category": category,
        "word_text": word_text,
        "is_custom": true,
        "submitted_by": participant_id,
        "is_used": false,
        "created_at": created_at,
        "event_seq": envelope.event_seq
    })))
}

/// `POST /api/rooms/:code/game/next-word` (host only)
pub async fn next_game_word_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    headers: HeaderMap,
    body_bytes: Bytes,
) -> AppResult<Json<Value>> {
    let auth = authenticate_bearer(&state.pool, &headers, &code).await?;
    auth.require_host()?;

    let body: NextWordRequest = parse_optional_json(&body_bytes)?;
    let filter_game_type = body.game_type.as_deref().map(str::trim).filter(|s| !s.is_empty());
    if let Some(gt) = filter_game_type {
        if !VALID_WORD_GAME_TYPES.contains(&gt) {
            return Err(AppError::bad_request(format!(
                "Invalid game_type '{}'; expected one of {:?}",
                gt, VALID_WORD_GAME_TYPES
            )));
        }
    }
    let filter_category = body.category.as_deref().map(str::trim).filter(|s| !s.is_empty());
    let reset_if_exhausted = body.reset_if_exhausted.unwrap_or(true);

    let mut tx = state.pool.begin().await?;

    let query_pick = r#"
        SELECT word_id, game_type, category, word_text
          FROM tbl_game_words
         WHERE room_id = $1
           AND is_used = FALSE
           AND ($2::text IS NULL OR game_type = $2 OR game_type = 'both' OR $2 = 'both')
           AND ($3::text IS NULL OR category = $3)
         ORDER BY random()
         LIMIT 1
         FOR UPDATE
    "#;

    let mut picked = sqlx::query(query_pick)
        .bind(auth.room_id)
        .bind(filter_game_type)
        .bind(filter_category)
        .fetch_optional(&mut *tx)
        .await?;

    if picked.is_none() && reset_if_exhausted {
        sqlx::query(
            r#"
            UPDATE tbl_game_words
               SET is_used = FALSE
             WHERE room_id = $1
               AND ($2::text IS NULL OR game_type = $2 OR game_type = 'both' OR $2 = 'both')
               AND ($3::text IS NULL OR category = $3)
            "#,
        )
        .bind(auth.room_id)
        .bind(filter_game_type)
        .bind(filter_category)
        .execute(&mut *tx)
        .await?;

        picked = sqlx::query(query_pick)
            .bind(auth.room_id)
            .bind(filter_game_type)
            .bind(filter_category)
            .fetch_optional(&mut *tx)
            .await?;
    }

    let word_row = picked
        .ok_or_else(|| AppError::not_found("No matching game words available in this room"))?;

    let word_id: Uuid = word_row.try_get("word_id")?;
    let word_game_type: String = word_row.try_get("game_type")?;
    let word_category: String = word_row.try_get("category")?;
    let word_text: String = word_row.try_get("word_text")?;

    sqlx::query("UPDATE tbl_game_words SET is_used = TRUE WHERE word_id = $1")
        .bind(word_id)
        .execute(&mut *tx)
        .await?;

    let state_row = sqlx::query(
        r#"
        UPDATE tbl_room_states
           SET active_word = $1
         WHERE room_id = $2
        RETURNING COALESCE(active_game::text, 'headbanz') AS active_game, round_seconds, state_version
        "#,
    )
    .bind(&word_text)
    .bind(auth.room_id)
    .fetch_one(&mut *tx)
    .await?;

    let active_game: String = state_row.try_get("active_game")?;
    let round_seconds: i32 = state_row.try_get("round_seconds")?;
    let state_version: i64 = state_row.try_get("state_version")?;

    let round_id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO tbl_game_rounds (room_id, game_type, word_id, duration_sec)
        VALUES ($1, $2::game_type_enum, $3, $4)
        RETURNING round_id
        "#,
    )
    .bind(auth.room_id)
    .bind(&active_game)
    .bind(word_id)
    .bind(round_seconds)
    .fetch_one(&mut *tx)
    .await?;

    let envelope = insert_room_event(
        &mut tx,
        auth.room_id,
        &auth.room_code,
        Some(auth.membership_id),
        "game_word_changed",
        json!({
            "word_id": word_id,
            "word_text": word_text,
            "category": word_category,
            "game_type": word_game_type,
            "active_game": active_game,
            "round_id": round_id,
            "state_version": state_version
        }),
    )
    .await?;

    tx.commit().await?;
    state.hub.publish(envelope.clone()).await;

    Ok(Json(json!({
        "word_id": word_id,
        "word_text": word_text,
        "category": word_category,
        "game_type": word_game_type,
        "round_id": round_id,
        "state_version": state_version,
        "event_seq": envelope.event_seq
    })))
}

/// `POST /api/rooms/:code/game/wheel/spin` (host only)
pub async fn wheel_spin_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    headers: HeaderMap,
    body_bytes: Bytes,
) -> AppResult<Json<Value>> {
    let auth = authenticate_bearer(&state.pool, &headers, &code).await?;
    auth.require_host()?;

    let body: WheelSpinRequest = parse_optional_json(&body_bytes)?;
    let mut tx = state.pool.begin().await?;

    let penalty_rows = sqlx::query(
        r#"
        SELECT penalty_id, title, slice_color
          FROM tbl_penalties
         WHERE room_id = $1 AND is_active = TRUE
         ORDER BY penalty_id ASC
        "#,
    )
    .bind(auth.room_id)
    .fetch_all(&mut *tx)
    .await?;

    if penalty_rows.is_empty() {
        return Err(AppError::not_found(
            "No active penalties configured for this room",
        ));
    }

    let total_slices = penalty_rows.len();
    let (slice_index, extra_turns) = {
        let mut rng = rand::thread_rng();
        (rng.gen_range(0..total_slices), rng.gen_range(5..=8))
    };

    let selected = &penalty_rows[slice_index];
    let penalty_id: Uuid = selected.try_get("penalty_id")?;
    let title: String = selected.try_get("title")?;
    let slice_color: String = selected.try_get("slice_color")?;

    let slice_deg = 360.0 / (total_slices as f64);
    let spin_angle_deg =
        (extra_turns as f64) * 360.0 + (slice_index as f64) * slice_deg + (slice_deg / 2.0);

    let round_id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO tbl_game_rounds (room_id, game_type, penalty_id)
        VALUES ($1, 'wheel'::game_type_enum, $2)
        RETURNING round_id
        "#,
    )
    .bind(auth.room_id)
    .bind(penalty_id)
    .fetch_one(&mut *tx)
    .await?;

    if let Some(loser_pid) = body.loser_participant_id {
        let exists: Option<Uuid> = sqlx::query_scalar(
            "SELECT participant_id FROM tbl_participants WHERE room_id = $1 AND participant_id = $2",
        )
        .bind(auth.room_id)
        .bind(loser_pid)
        .fetch_optional(&mut *tx)
        .await?;

        if exists.is_none() {
            return Err(AppError::bad_request(
                "loser_participant_id does not belong to this room",
            ));
        }

        sqlx::query(
            r#"
            INSERT INTO tbl_game_round_players (round_id, participant_id, is_loser)
            VALUES ($1, $2, TRUE)
            "#,
        )
        .bind(round_id)
        .bind(loser_pid)
        .execute(&mut *tx)
        .await?;
    }

    sqlx::query(
        r#"
        UPDATE tbl_room_states
           SET active_game = 'wheel'::game_type_enum
         WHERE room_id = $1
        "#,
    )
    .bind(auth.room_id)
    .execute(&mut *tx)
    .await?;

    let envelope = insert_room_event(
        &mut tx,
        auth.room_id,
        &auth.room_code,
        Some(auth.membership_id),
        "wheel_spin",
        json!({
            "round_id": round_id,
            "penalty_id": penalty_id,
            "title": title,
            "slice_color": slice_color,
            "slice_index": slice_index,
            "total_slices": total_slices,
            "spin_angle_deg": spin_angle_deg,
            "loser_participant_id": body.loser_participant_id
        }),
    )
    .await?;

    tx.commit().await?;
    state.hub.publish(envelope.clone()).await;

    Ok(Json(json!({
        "round_id": round_id,
        "penalty_id": penalty_id,
        "title": title,
        "slice_color": slice_color,
        "slice_index": slice_index,
        "total_slices": total_slices,
        "spin_angle_deg": spin_angle_deg,
        "loser_participant_id": body.loser_participant_id,
        "event_seq": envelope.event_seq
    })))
}
