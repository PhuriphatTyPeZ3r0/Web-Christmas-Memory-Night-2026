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

const VALID_SCENES: [&str; 6] = ["lobby", "costume", "game", "photobooth", "gift", "memory"];

#[derive(Debug, Deserialize)]
pub struct UpdateSceneRequest {
    pub scene: String,
}

/// `POST /api/rooms/:code/scene` (host only, idempotent)
pub async fn update_scene_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    headers: HeaderMap,
    Json(body): Json<UpdateSceneRequest>,
) -> AppResult<Response> {
    let auth = authenticate_bearer(&state.pool, &headers, &code).await?;
    auth.require_host()?;

    let idem_key = extract_idempotency_key(&headers)?;
    if let Some(cached) =
        fetch_idempotent_response(&state.pool, auth.room_id, idem_key.as_deref()).await?
    {
        return Ok(idempotent_replay_response(cached));
    }

    let scene = body.scene.trim();
    if !VALID_SCENES.contains(&scene) {
        return Err(AppError::bad_request(format!(
            "Invalid scene '{}'; expected one of {:?}",
            scene, VALID_SCENES
        )));
    }

    let mut tx = state.pool.begin().await?;

    let row = sqlx::query(
        r#"
        UPDATE tbl_room_states
           SET current_scene = $1::scene_id_enum
         WHERE room_id = $2
        RETURNING current_scene::text AS current_scene, state_version, updated_at
        "#,
    )
    .bind(scene)
    .bind(auth.room_id)
    .fetch_one(&mut *tx)
    .await?;

    let current_scene: String = row.try_get("current_scene")?;
    let state_version: i64 = row.try_get("state_version")?;
    let updated_at: DateTime<Utc> = row.try_get("updated_at")?;

    let envelope = insert_room_event(
        &mut tx,
        auth.room_id,
        &auth.room_code,
        Some(auth.membership_id),
        "scene_changed",
        json!({
            "current_scene": current_scene,
            "state_version": state_version,
            "updated_at": updated_at
        }),
    )
    .await?;

    let response_body = json!({
        "current_scene": current_scene,
        "state_version": state_version,
        "updated_at": updated_at,
        "event_seq": envelope.event_seq
    });

    let (resp, committed) = commit_with_idempotency(
        &state.pool,
        tx,
        auth.room_id,
        Some(auth.membership_id),
        "scene.update",
        idem_key.as_deref(),
        Some(&current_scene),
        response_body,
    )
    .await?;

    if committed {
        state.hub.publish(envelope).await;
    }

    Ok(resp)
}
