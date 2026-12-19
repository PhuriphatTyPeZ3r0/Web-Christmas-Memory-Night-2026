use axum::{
    extract::{Path, State},
    http::{header, HeaderMap, StatusCode},
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use sqlx::Row;
use uuid::Uuid;

use crate::{
    auth::hash_session_token,
    db::resolve_room,
    error::{AppError, AppResult},
    state::AppState,
    sync::insert_room_event,
};

#[derive(Debug, Deserialize)]
pub struct ParticipantPatchRequest {
    pub display_name: Option<String>,
}

pub async fn update_participant_handler(
    State(state): State<AppState>,
    Path((code, participant_id)): Path<(String, Uuid)>,
    headers: HeaderMap,
    Json(body): Json<ParticipantPatchRequest>,
) -> AppResult<impl IntoResponse> {
    let room = resolve_room(&state.pool, &code).await?;
    let (membership_id, is_host) = resolve_host_session(&state, &headers, room.room_id).await?;
    if !is_host {
        return Err(AppError::forbidden("Host role required"));
    }

    let mut tx = state.pool.begin().await?;
    if let Some(name) = body.display_name.as_deref() {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err(AppError::bad_request("display_name must be non-empty"));
        }
        if trimmed.chars().count() > 60 {
            return Err(AppError::bad_request("display_name exceeds 60 characters"));
        }
        sqlx::query("UPDATE tbl_participants SET display_name = $1 WHERE participant_id = $2 AND room_id = $3")
            .bind(trimmed)
            .bind(participant_id)
            .bind(room.room_id)
            .execute(&mut *tx)
            .await?;
    }

    let updated_name = body.display_name.as_deref().map(str::trim).filter(|s| !s.is_empty());
    let envelope = insert_room_event(
        &mut tx,
        room.room_id,
        &room.room_code,
        Some(membership_id),
        "participant_updated",
        serde_json::json!({
            "participant_id": participant_id,
            "display_name": updated_name
        }),
    )
    .await?;
    tx.commit().await?;
    state.hub.publish(envelope).await;

    Ok(StatusCode::NO_CONTENT)
}

pub async fn delete_participant_handler(
    State(state): State<AppState>,
    Path((code, participant_id)): Path<(String, Uuid)>,
    headers: HeaderMap,
) -> AppResult<impl IntoResponse> {
    let room = resolve_room(&state.pool, &code).await?;
    let (membership_id, is_host) = resolve_host_session(&state, &headers, room.room_id).await?;
    if !is_host {
        return Err(AppError::forbidden("Host role required"));
    }

    let mut tx = state.pool.begin().await?;
    // Soft delete: mark membership as kicked instead of removing rows.
    sqlx::query("UPDATE tbl_room_memberships SET status = 'kicked'::member_status_enum WHERE room_id = $1 AND participant_id = $2")
        .bind(room.room_id)
        .bind(participant_id)
        .execute(&mut *tx)
        .await?;

    let envelope = insert_room_event(
        &mut tx,
        room.room_id,
        &room.room_code,
        Some(membership_id),
        "participant_removed",
        serde_json::json!({ "participant_id": participant_id }),
    )
    .await?;
    tx.commit().await?;
    state.hub.publish(envelope).await;

    Ok(StatusCode::NO_CONTENT)
}

async fn resolve_host_session(
    state: &AppState,
    headers: &HeaderMap,
    room_id: uuid::Uuid,
) -> AppResult<(Uuid, bool)> {
    let raw_token = headers
        .get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .and_then(|c| {
            c.split(';').find_map(|p| {
                let p = p.trim();
                p.strip_prefix("xmas_session=").map(|t| t.to_string())
            })
        })
        .or_else(|| crate::auth::extract_bearer_token(headers))
        .ok_or_else(|| AppError::unauthorized("Missing session"))?;

    let token_hash = hash_session_token(&raw_token);
    let row = sqlx::query(
        r#"
        SELECT s.membership_id, m.role::text AS role
          FROM tbl_auth_sessions s
          JOIN tbl_room_memberships m ON m.membership_id = s.membership_id
         WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > NOW() AND m.room_id = $2
         LIMIT 1
        "#,
    )
    .bind(&token_hash)
    .bind(room_id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(|| AppError::unauthorized("Invalid session"))?;

    let mid: Uuid = row.try_get("membership_id")?;
    let role: String = row.try_get("role")?;
    Ok((mid, role == "host"))
}