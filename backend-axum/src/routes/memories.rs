use axum::{
    extract::{Path, State},
    http::HeaderMap,
    response::Response,
    Json,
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
    models::validate_memory_submission,
    state::AppState,
    sync::insert_room_event,
};

#[derive(Debug, Deserialize)]
pub struct CreateMemoryRequest {
    pub message: String,
    pub photo_id: Option<Uuid>,
    pub anonymous: Option<bool>,
}

/// `POST /api/rooms/:code/memories` (player/host, idempotent)
/// HARD GATE: Rejects anonymous or blank memory messages (`allow_anonymous_memory = false`), starts with `is_shown = false`.
pub async fn create_memory_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    headers: HeaderMap,
    Json(body): Json<CreateMemoryRequest>,
) -> AppResult<Response> {
    let auth = authenticate_bearer(&state.pool, &headers, &code).await?;
    let author_id = auth.require_player_or_host()?;

    let idem_key = extract_idempotency_key(&headers)?;
    if let Some(cached) =
        fetch_idempotent_response(&state.pool, auth.room_id, idem_key.as_deref()).await?
    {
        return Ok(idempotent_replay_response(cached));
    }

    let allow_anonymous_memory: bool = sqlx::query_scalar(
        "SELECT allow_anonymous_memory FROM tbl_room_settings WHERE room_id = $1",
    )
    .bind(auth.room_id)
    .fetch_one(&state.pool)
    .await?;

    let message = validate_memory_submission(&body.message, body.anonymous, allow_anonymous_memory)?;

    let mut tx = state.pool.begin().await?;

    if let Some(pid) = body.photo_id {
        let photo_exists: Option<Uuid> = sqlx::query_scalar(
            "SELECT photo_id FROM tbl_photos WHERE room_id = $1 AND photo_id = $2",
        )
        .bind(auth.room_id)
        .bind(pid)
        .fetch_optional(&mut *tx)
        .await?;

        if photo_exists.is_none() {
            return Err(AppError::bad_request(
                "Attached photo_id does not exist in this room",
            ));
        }
    }

    let next_order: i32 = sqlx::query_scalar(
        "SELECT COALESCE(MAX(display_order), 0) + 1 FROM tbl_memories WHERE room_id = $1",
    )
    .bind(auth.room_id)
    .fetch_one(&mut *tx)
    .await?;

    let mem_row = sqlx::query(
        r#"
        INSERT INTO tbl_memories (room_id, author_id, message, is_shown, display_order)
        VALUES ($1, $2, $3, FALSE, $4)
        RETURNING memory_id, is_shown, display_order, created_at
        "#,
    )
    .bind(auth.room_id)
    .bind(author_id)
    .bind(&message)
    .bind(next_order)
    .fetch_one(&mut *tx)
    .await?;

    let memory_id: Uuid = mem_row.try_get("memory_id")?;
    let is_shown: bool = mem_row.try_get("is_shown")?;
    let display_order: i32 = mem_row.try_get("display_order")?;
    let created_at: DateTime<Utc> = mem_row.try_get("created_at")?;

    if let Some(pid) = body.photo_id {
        sqlx::query(
            r#"
            INSERT INTO tbl_memory_attachments (memory_id, photo_id, sort_order)
            VALUES ($1, $2, 1)
            "#,
        )
        .bind(memory_id)
        .bind(pid)
        .execute(&mut *tx)
        .await?;
    }

    let author_row = sqlx::query(
        "SELECT display_name, avatar_url FROM tbl_participants WHERE participant_id = $1",
    )
    .bind(author_id)
    .fetch_one(&mut *tx)
    .await?;

    let author_name: String = author_row.try_get("display_name")?;
    let author_avatar_url: Option<String> = author_row.try_get("avatar_url")?;

    let envelope = insert_room_event(
        &mut tx,
        auth.room_id,
        &auth.room_code,
        Some(auth.membership_id),
        "memory_created",
        json!({
            "memory_id": memory_id,
            "author_id": author_id,
            "author_name": author_name,
            "author_avatar_url": author_avatar_url,
            "message": message,
            "is_shown": is_shown,
            "display_order": display_order,
            "photo_id": body.photo_id,
            "created_at": created_at
        }),
    )
    .await?;

    let response_body = json!({
        "memory_id": memory_id,
        "author_id": author_id,
        "author_name": author_name,
        "author_avatar_url": author_avatar_url,
        "message": message,
        "is_shown": is_shown,
        "display_order": display_order,
        "photo_id": body.photo_id,
        "created_at": created_at,
        "event_seq": envelope.event_seq
    });

    let target_ref = memory_id.to_string();
    let (resp, committed) = commit_with_idempotency(
        &state.pool,
        tx,
        auth.room_id,
        Some(auth.membership_id),
        "memory.create",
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

/// `POST /api/rooms/:code/memories/:memory_id/spotlight` (host only, idempotent)
pub async fn spotlight_memory_handler(
    State(state): State<AppState>,
    Path((code, memory_id)): Path<(String, Uuid)>,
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

    let row = sqlx::query(
        r#"
        UPDATE tbl_memories
           SET is_shown = TRUE,
               shown_at = NOW()
         WHERE room_id = $1 AND memory_id = $2
        RETURNING memory_id, author_id, message, is_shown, display_order, shown_at, created_at
        "#,
    )
    .bind(auth.room_id)
    .bind(memory_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Memory not found in this room"))?;

    let author_id: Uuid = row.try_get("author_id")?;
    let message: String = row.try_get("message")?;
    let is_shown: bool = row.try_get("is_shown")?;
    let display_order: i32 = row.try_get("display_order")?;
    let shown_at: DateTime<Utc> = row.try_get("shown_at")?;
    let created_at: DateTime<Utc> = row.try_get("created_at")?;

    let author_row = sqlx::query(
        "SELECT display_name, avatar_url FROM tbl_participants WHERE participant_id = $1",
    )
    .bind(author_id)
    .fetch_one(&mut *tx)
    .await?;

    let author_name: String = author_row.try_get("display_name")?;
    let author_avatar_url: Option<String> = author_row.try_get("avatar_url")?;

    // Only include consented TV attachments (show_on_tv = TRUE)
    let att_rows = sqlx::query(
        r#"
        SELECT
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
            ) AS object_url
          FROM tbl_memory_attachments ma
          JOIN tbl_photos ph ON ph.photo_id = ma.photo_id
         WHERE ma.memory_id = $1
           AND ph.show_on_tv = TRUE
         ORDER BY ma.sort_order ASC
        "#,
    )
    .bind(memory_id)
    .fetch_all(&mut *tx)
    .await?;

    let mut attachments = Vec::with_capacity(att_rows.len());
    for a in att_rows {
        attachments.push(json!({
            "photo_id": a.try_get::<Uuid, _>("photo_id")?,
            "sort_order": a.try_get::<i32, _>("sort_order")?,
            "object_url": a.try_get::<Option<String>, _>("object_url")?
        }));
    }

    let envelope = insert_room_event(
        &mut tx,
        auth.room_id,
        &auth.room_code,
        Some(auth.membership_id),
        "memory_spotlight",
        json!({
            "memory_id": memory_id,
            "author_id": author_id,
            "author_name": author_name,
            "author_avatar_url": author_avatar_url,
            "message": message,
            "is_shown": is_shown,
            "display_order": display_order,
            "shown_at": shown_at,
            "created_at": created_at,
            "attachments": attachments
        }),
    )
    .await?;

    let response_body = json!({
        "memory_id": memory_id,
        "author_id": author_id,
        "author_name": author_name,
        "message": message,
        "is_shown": is_shown,
        "shown_at": shown_at,
        "attachments": attachments,
        "event_seq": envelope.event_seq
    });

    let target_ref = memory_id.to_string();
    let (resp, committed) = commit_with_idempotency(
        &state.pool,
        tx,
        auth.room_id,
        Some(auth.membership_id),
        "memory.spotlight",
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
