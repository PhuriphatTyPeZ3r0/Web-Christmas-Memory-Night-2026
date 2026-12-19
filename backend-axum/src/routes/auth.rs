use axum::{
    extract::{Path, State},
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::Row;
use uuid::Uuid;

use crate::{
    auth::{generate_opaque_token, verify_host_pin},
    db::resolve_room,
    error::{AppError, AppResult},
    state::AppState,
    sync::insert_room_event,
};

#[derive(Debug, Deserialize)]
pub struct HostPinRequest {
    pub pin: String,
    pub device_label: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct JoinRoomRequest {
    pub display_name: Option<String>,
    pub participant_id: Option<Uuid>,
    pub role: Option<String>,
    pub device_label: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct AuthSessionResponse {
    pub token: String,
    pub role: String,
    pub membership_id: Uuid,
    pub participant_id: Option<Uuid>,
    pub scope: String,
}

/// `POST /api/rooms/:code/auth/pin`
pub async fn host_pin_auth_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    Json(body): Json<HostPinRequest>,
) -> AppResult<Json<AuthSessionResponse>> {
    let pin = body.pin.trim();
    if pin.is_empty() {
        return Err(AppError::bad_request("PIN is required"));
    }

    let room = resolve_room(&state.pool, &code).await?;

    let host_rows = sqlx::query(
        r#"
        SELECT membership_id, participant_id, host_pin_hash
          FROM tbl_room_memberships
         WHERE room_id = $1
           AND role = 'host'
           AND status = 'active'
           AND host_pin_hash IS NOT NULL
        "#,
    )
    .bind(room.room_id)
    .fetch_all(&state.pool)
    .await?;

    let mut matched: Option<(Uuid, Option<Uuid>)> = None;
    for row in host_rows {
        let hash: String = row.try_get("host_pin_hash")?;
        if verify_host_pin(pin, &hash) {
            matched = Some((row.try_get("membership_id")?, row.try_get("participant_id")?));
            break;
        }
    }

    let (membership_id, participant_id) =
        matched.ok_or_else(|| AppError::unauthorized("Invalid Host PIN"))?;

    let (raw_token, token_hash) = generate_opaque_token();
    let device_label = body
        .device_label
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.chars().take(100).collect::<String>());

    sqlx::query(
        r#"
        INSERT INTO tbl_auth_sessions (
            room_id,
            membership_id,
            scope,
            token_hash,
            device_label,
            expires_at
        )
        VALUES ($1, $2, 'host'::session_scope_enum, $3, $4, NOW() + INTERVAL '24 hours')
        "#,
    )
    .bind(room.room_id)
    .bind(membership_id)
    .bind(&token_hash)
    .bind(device_label)
    .execute(&state.pool)
    .await?;

    Ok(Json(AuthSessionResponse {
        token: raw_token,
        role: "host".to_string(),
        membership_id,
        participant_id,
        scope: "host".to_string(),
    }))
}

/// `POST /api/rooms/:code/auth/join`
pub async fn join_room_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    Json(body): Json<JoinRoomRequest>,
) -> AppResult<Json<AuthSessionResponse>> {
    let room = resolve_room(&state.pool, &code).await?;
    let requested_role = body.role.as_deref().unwrap_or("player").trim();

    if requested_role == "host" {
        return Err(AppError::forbidden(
            "Host role cannot be acquired via /auth/join; use /auth/pin",
        ));
    }
    if requested_role != "player" && requested_role != "tv_stage" {
        return Err(AppError::bad_request(
            "Invalid role; expected 'player' or 'tv_stage'",
        ));
    }

    let device_label = body
        .device_label
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.chars().take(100).collect::<String>());

    let mut tx = state.pool.begin().await?;
    let mut created_event = None;

    let (membership_id, participant_id, scope_str, resp_role) = if requested_role == "tv_stage" {
        let existing_tv = sqlx::query(
            r#"
            SELECT membership_id
              FROM tbl_room_memberships
             WHERE room_id = $1
               AND role = 'tv_stage'
               AND status = 'active'
             ORDER BY created_at ASC
             LIMIT 1
            "#,
        )
        .bind(room.room_id)
        .fetch_optional(&mut *tx)
        .await?;

        let mid: Uuid = if let Some(row) = existing_tv {
            row.try_get("membership_id")?
        } else {
            sqlx::query_scalar(
                r#"
                INSERT INTO tbl_room_memberships (room_id, participant_id, role, status)
                VALUES ($1, NULL, 'tv_stage'::member_role_enum, 'active'::member_status_enum)
                RETURNING membership_id
                "#,
            )
            .bind(room.room_id)
            .fetch_one(&mut *tx)
            .await?
        };

        (mid, None, "tv", "tv_stage")
    } else if let Some(pid) = body.participant_id {
        let participant_exists = sqlx::query(
            r#"
            SELECT participant_id
              FROM tbl_participants
             WHERE room_id = $1 AND participant_id = $2
            "#,
        )
        .bind(room.room_id)
        .bind(pid)
        .fetch_optional(&mut *tx)
        .await?;

        if participant_exists.is_none() {
            return Err(AppError::not_found(
                "Participant not found in this room",
            ));
        }

        let membership_row = sqlx::query(
            r#"
            SELECT membership_id, status::text AS status
              FROM tbl_room_memberships
             WHERE room_id = $1 AND participant_id = $2
            "#,
        )
        .bind(room.room_id)
        .bind(pid)
        .fetch_optional(&mut *tx)
        .await?;

        let mid: Uuid = if let Some(row) = membership_row {
            let status: String = row.try_get("status")?;
            if status != "active" {
                return Err(AppError::forbidden(format!(
                    "Participant membership is {status}"
                )));
            }
            row.try_get("membership_id")?
        } else {
            sqlx::query_scalar(
                r#"
                INSERT INTO tbl_room_memberships (room_id, participant_id, role, status)
                VALUES ($1, $2, 'player'::member_role_enum, 'active'::member_status_enum)
                RETURNING membership_id
                "#,
            )
            .bind(room.room_id)
            .bind(pid)
            .fetch_one(&mut *tx)
            .await?
        };

        // Never grant host scope via /auth/join even if the participant holds a host membership.
        (mid, Some(pid), "play", "player")
    } else {
        let display_name = body
            .display_name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| {
                AppError::bad_request("Either participant_id or non-empty display_name is required")
            })?;

        if display_name.chars().count() > 60 {
            return Err(AppError::bad_request(
                "display_name exceeds maximum length of 60 characters",
            ));
        }

        let pid: Uuid = sqlx::query_scalar(
            r#"
            INSERT INTO tbl_participants (room_id, display_name)
            VALUES ($1, $2)
            RETURNING participant_id
            "#,
        )
        .bind(room.room_id)
        .bind(display_name)
        .fetch_one(&mut *tx)
        .await?;

        let mid: Uuid = sqlx::query_scalar(
            r#"
            INSERT INTO tbl_room_memberships (room_id, participant_id, role, status)
            VALUES ($1, $2, 'player'::member_role_enum, 'active'::member_status_enum)
            RETURNING membership_id
            "#,
        )
        .bind(room.room_id)
        .bind(pid)
        .fetch_one(&mut *tx)
        .await?;

        let ev = insert_room_event(
            &mut tx,
            room.room_id,
            &room.room_code,
            Some(mid),
            "participant_joined",
            json!({
                "participant_id": pid,
                "display_name": display_name,
                "role": "player"
            }),
        )
        .await?;
        created_event = Some(ev);

        (mid, Some(pid), "play", "player")
    };

    let (raw_token, token_hash) = generate_opaque_token();

    sqlx::query(
        r#"
        INSERT INTO tbl_auth_sessions (
            room_id,
            membership_id,
            scope,
            token_hash,
            device_label,
            expires_at
        )
        VALUES ($1, $2, $3::session_scope_enum, $4, $5, NOW() + INTERVAL '24 hours')
        "#,
    )
    .bind(room.room_id)
    .bind(membership_id)
    .bind(scope_str)
    .bind(&token_hash)
    .bind(device_label)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;

    if let Some(ev) = created_event {
        state.hub.publish(ev).await;
    }

    Ok(Json(AuthSessionResponse {
        token: raw_token,
        role: resp_role.to_string(),
        membership_id,
        participant_id,
        scope: scope_str.to_string(),
    }))
}
