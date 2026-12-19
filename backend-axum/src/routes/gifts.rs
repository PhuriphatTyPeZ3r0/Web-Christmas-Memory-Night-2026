use axum::{
    body::Bytes,
    extract::{Path, State},
    http::HeaderMap,
    response::Response,
};
use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::json;
use sqlx::Row;
use uuid::Uuid;

use crate::{
    auth::authenticate_bearer,
    error::{AppError, AppResult},
    idempotency::{
        commit_with_idempotency, extract_idempotency_key, fetch_idempotent_response,
        idempotent_replay_response,
    },
    state::AppState,
    sync::insert_room_event,
};

#[derive(Debug, Deserialize, Default)]
pub struct OpenGiftRequest {
    pub lock_token: Option<Uuid>,
}

/// `POST /api/rooms/:code/gifts/draw-batch` (host only, idempotent)
pub async fn draw_gift_batch_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    headers: HeaderMap,
) -> AppResult<Response> {
    let auth = authenticate_bearer(&state.pool, &headers, &code).await?;
    auth.require_host()?;

    let idem_key = extract_idempotency_key(&headers)?;
    if let Some(cached) =
        fetch_idempotent_response(&state.pool, auth.room_id, idem_key.as_deref()).await?
    {
        return Ok(idempotent_replay_response(cached));
    }

    let mut tx = state.pool.begin().await?;

    let batch_id: Uuid = sqlx::query_scalar("SELECT fn_create_derangement_batch($1::uuid)")
        .bind(auth.room_id)
        .fetch_one(&mut *tx)
        .await?;

    let draw_rows = sqlx::query(
        r#"
        SELECT
            d.draw_id,
            d.box_id,
            b.box_number,
            d.open_order,
            d.reveal_state::text AS reveal_state
          FROM tbl_gift_draws d
          JOIN tbl_gift_boxes b ON b.box_id = d.box_id
         WHERE d.batch_id = $1
         ORDER BY d.open_order ASC
        "#,
    )
    .bind(batch_id)
    .fetch_all(&mut *tx)
    .await?;

    // Strictly hide receiver_id / giver_id until each draw is opened
    let mut draws_summary = Vec::with_capacity(draw_rows.len());
    for r in draw_rows {
        draws_summary.push(json!({
            "draw_id": r.try_get::<Uuid, _>("draw_id")?,
            "box_id": r.try_get::<Uuid, _>("box_id")?,
            "box_number": r.try_get::<i32, _>("box_number")?,
            "open_order": r.try_get::<i32, _>("open_order")?,
            "reveal_state": r.try_get::<String, _>("reveal_state")?,
            "receiver_id": null,
            "receiver_name": null
        }));
    }

    let draw_count = draws_summary.len();
    let envelope = insert_room_event(
        &mut tx,
        auth.room_id,
        &auth.room_code,
        Some(auth.membership_id),
        "gift_batch_created",
        json!({
            "batch_id": batch_id,
            "draw_count": draw_count,
            "draws": draws_summary
        }),
    )
    .await?;

    let response_body = json!({
        "batch_id": batch_id,
        "draw_count": draw_count,
        "draws": draws_summary,
        "event_seq": envelope.event_seq
    });

    let target_ref = batch_id.to_string();
    let (resp, committed) = commit_with_idempotency(
        &state.pool,
        tx,
        auth.room_id,
        Some(auth.membership_id),
        "gift.draw_batch",
        idem_key.as_deref(),
        Some(&target_ref),
        response_body,
    )
    .await?;

    if committed {
        state.hub.publish(envelope).await;
    }

    Ok(resp)
}

/// `POST /api/rooms/:code/gifts/:draw_id/open` (host only, idempotent, atomic lock_token)
pub async fn open_gift_draw_handler(
    State(state): State<AppState>,
    Path((code, draw_id)): Path<(String, Uuid)>,
    headers: HeaderMap,
    body_bytes: Bytes,
) -> AppResult<Response> {
    let auth = authenticate_bearer(&state.pool, &headers, &code).await?;
    auth.require_host()?;

    let idem_key = extract_idempotency_key(&headers)?;
    if let Some(cached) =
        fetch_idempotent_response(&state.pool, auth.room_id, idem_key.as_deref()).await?
    {
        return Ok(idempotent_replay_response(cached));
    }

    let body: OpenGiftRequest = if body_bytes.is_empty()
        || body_bytes.iter().all(|b| b.is_ascii_whitespace())
    {
        OpenGiftRequest::default()
    } else {
        serde_json::from_slice(&body_bytes)
            .map_err(|e| AppError::bad_request(format!("Invalid JSON body: {e}")))?
    };

    let lock_token = body.lock_token.unwrap_or_else(Uuid::new_v4);
    let mut tx = state.pool.begin().await?;

    // Verify draw exists in this room before attempting atomic lock
    let draw_in_room: Option<Uuid> = sqlx::query_scalar(
        r#"
        SELECT d.draw_id
          FROM tbl_gift_draws d
          JOIN tbl_gift_draw_batches b ON b.batch_id = d.batch_id
         WHERE d.draw_id = $1 AND b.room_id = $2
        "#,
    )
    .bind(draw_id)
    .bind(auth.room_id)
    .fetch_optional(&mut *tx)
    .await?;

    if draw_in_room.is_none() {
        return Err(AppError::not_found("Gift draw not found in this room"));
    }

    // Atomic conditional lock + open via DB function fn_open_gift_draw
    let opened = sqlx::query(
        r#"
        SELECT
            draw_id,
            batch_id,
            box_id,
            box_number,
            giver_id,
            receiver_id,
            open_order,
            reveal_state::text AS reveal_state,
            lock_token,
            opened_at
          FROM fn_open_gift_draw($1::uuid, $2::uuid)
        "#,
    )
    .bind(draw_id)
    .bind(lock_token)
    .fetch_optional(&mut *tx)
    .await?;

    let Some(row) = opened else {
        let _ = tx.rollback().await;
        return Err(AppError::conflict(
            "Gift draw is already locked or opened",
        ));
    };

    let batch_id: Uuid = row.try_get("batch_id")?;
    let box_id: Uuid = row.try_get("box_id")?;
    let box_number: i32 = row.try_get("box_number")?;
    let giver_id: Uuid = row.try_get("giver_id")?;
    let receiver_id: Uuid = row.try_get("receiver_id")?;
    let open_order: i32 = row.try_get("open_order")?;
    let reveal_state: String = row.try_get("reveal_state")?;
    let returned_lock_token: Uuid = row.try_get("lock_token")?;
    let opened_at: DateTime<Utc> = row.try_get("opened_at")?;

    let giver_name: String = sqlx::query_scalar(
        "SELECT display_name FROM tbl_participants WHERE participant_id = $1",
    )
    .bind(giver_id)
    .fetch_one(&mut *tx)
    .await?;

    let receiver_name: String = sqlx::query_scalar(
        "SELECT display_name FROM tbl_participants WHERE participant_id = $1",
    )
    .bind(receiver_id)
    .fetch_one(&mut *tx)
    .await?;

    let gift_payload = json!({
        "draw_id": draw_id,
        "batch_id": batch_id,
        "box_id": box_id,
        "box_number": box_number,
        "open_order": open_order,
        "giver_id": giver_id,
        "giver_name": giver_name,
        "receiver_id": receiver_id,
        "receiver_name": receiver_name,
        "reveal_state": reveal_state,
        "lock_token": returned_lock_token,
        "opened_at": opened_at
    });

    let gift_envelope = insert_room_event(
        &mut tx,
        auth.room_id,
        &auth.room_code,
        Some(auth.membership_id),
        "gift_opened",
        gift_payload.clone(),
    )
    .await?;

    let mut envelopes_to_publish = vec![gift_envelope.clone()];

    // Automatically queue the 'fahh' SFX ducking event on gift open
    let fahh_track = sqlx::query(
        r#"
        SELECT track_id, title, track_type::text AS track_type, file_url
          FROM tbl_audio_tracks
         WHERE room_id = $1
           AND track_type = 'sfx'
         ORDER BY CASE WHEN LOWER(title) = 'fahh' THEN 0 ELSE 1 END, title ASC
         LIMIT 1
        "#,
    )
    .bind(auth.room_id)
    .fetch_optional(&mut *tx)
    .await?;

    let mut queued_audio_event = None;
    if let Some(track) = fahh_track {
        let track_id: Uuid = track.try_get("track_id")?;
        let title: String = track.try_get("title")?;
        let track_type: String = track.try_get("track_type")?;
        let file_url: String = track.try_get("file_url")?;

        let audio_row = sqlx::query(
            r#"
            INSERT INTO tbl_audio_events (
                room_id,
                track_id,
                trigger_source,
                duck_bgm,
                duck_level,
                fade_ms,
                status
            )
            VALUES ($1, $2, 'gift_open', TRUE, 0.20, 250, 'queued')
            RETURNING event_id, triggered_at
            "#,
        )
        .bind(auth.room_id)
        .bind(track_id)
        .fetch_one(&mut *tx)
        .await?;

        let audio_event_id: Uuid = audio_row.try_get("event_id")?;
        let triggered_at: DateTime<Utc> = audio_row.try_get("triggered_at")?;

        let audio_payload = json!({
            "event_id": audio_event_id,
            "track_id": track_id,
            "title": title,
            "track_type": track_type,
            "file_url": file_url,
            "trigger_source": "gift_open",
            "duck_bgm": true,
            "duck_level": 0.20,
            "fade_ms": 250,
            "status": "queued",
            "triggered_at": triggered_at
        });

        let audio_env = insert_room_event(
            &mut tx,
            auth.room_id,
            &auth.room_code,
            Some(auth.membership_id),
            "audio_event",
            audio_payload.clone(),
        )
        .await?;

        queued_audio_event = Some(audio_payload);
        envelopes_to_publish.push(audio_env);
    }

    let response_body = json!({
        "draw_id": draw_id,
        "batch_id": batch_id,
        "box_id": box_id,
        "box_number": box_number,
        "open_order": open_order,
        "giver_id": giver_id,
        "giver_name": giver_name,
        "receiver_id": receiver_id,
        "receiver_name": receiver_name,
        "reveal_state": reveal_state,
        "lock_token": returned_lock_token,
        "opened_at": opened_at,
        "audio_event": queued_audio_event,
        "event_seq": gift_envelope.event_seq
    });

    let target_ref = draw_id.to_string();
    let (resp, committed) = commit_with_idempotency(
        &state.pool,
        tx,
        auth.room_id,
        Some(auth.membership_id),
        "gift.open",
        idem_key.as_deref(),
        Some(&target_ref),
        response_body,
    )
    .await?;

    if committed {
        state.hub.publish_many(envelopes_to_publish).await;
    }

    Ok(resp)
}
