use axum::{
    extract::{Path, State},
    http::HeaderMap,
    response::Response,
    Json,
};
use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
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

#[derive(Debug, Deserialize)]
pub struct CreatePhotoRequest {
    pub mode: String,
    pub object_url: String,
    pub thumb_url: Option<String>,
    pub mime_type: Option<String>,
    pub sha256: Option<String>,
    pub width: Option<i32>,
    pub height: Option<i32>,
    pub byte_size: Option<i32>,
}

#[derive(Debug, Deserialize)]
pub struct PhotoConsentRequest {
    pub allow_tv: bool,
}

/// `POST /api/rooms/:code/photos` (player/host)
/// HARD CONSENT GATE: Always creates `tbl_photos` with `show_on_tv = FALSE`.
pub async fn create_photo_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    headers: HeaderMap,
    Json(body): Json<CreatePhotoRequest>,
) -> AppResult<Json<Value>> {
    let auth = authenticate_bearer(&state.pool, &headers, &code).await?;
    let uploader_id = auth.require_player_or_host()?;

    let mode = body.mode.trim();
    if mode != "single" && mode != "4cut" {
        return Err(AppError::bad_request(
            "Invalid photo mode; expected 'single' or '4cut'",
        ));
    }

    let object_url = body.object_url.trim();
    if object_url.is_empty() {
        return Err(AppError::bad_request("object_url is required"));
    }

    let mime_type = body
        .mime_type
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("image/webp");
    if mime_type.len() > 40 {
        return Err(AppError::bad_request("mime_type exceeds 40 characters"));
    }

    let sha256 = match body.sha256.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(provided) if provided.len() == 64 && provided.chars().all(|c| c.is_ascii_hexdigit()) => {
            provided.to_ascii_lowercase()
        }
        Some(_) => {
            return Err(AppError::bad_request(
                "sha256 must be a 64-character hexadecimal string",
            ));
        }
        None => {
            let mut hasher = Sha256::new();
            hasher.update(object_url.as_bytes());
            hasher.update(Uuid::new_v4().as_bytes());
            hex::encode(hasher.finalize())
        }
    };

    let mut tx = state.pool.begin().await?;

    let asset_id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO tbl_media_assets (
            room_id,
            uploader_id,
            sha256,
            mime_type,
            storage_tier,
            cv_status
        )
        VALUES ($1, $2, $3, $4, 'temp', 'ready'::cv_status_enum)
        RETURNING asset_id
        "#,
    )
    .bind(auth.room_id)
    .bind(uploader_id)
    .bind(&sha256)
    .bind(mime_type)
    .fetch_one(&mut *tx)
    .await?;

    sqlx::query(
        r#"
        INSERT INTO tbl_media_variants (asset_id, variant_type, object_url, width, height, byte_size)
        VALUES ($1, 'full_1080'::media_variant_enum, $2, $3, $4, $5)
        "#,
    )
    .bind(asset_id)
    .bind(object_url)
    .bind(body.width)
    .bind(body.height)
    .bind(body.byte_size)
    .execute(&mut *tx)
    .await?;

    let thumb_url = body
        .thumb_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    if let Some(ref t_url) = thumb_url {
        sqlx::query(
            r#"
            INSERT INTO tbl_media_variants (asset_id, variant_type, object_url)
            VALUES ($1, 'thumb_320'::media_variant_enum, $2)
            "#,
        )
        .bind(asset_id)
        .bind(t_url)
        .execute(&mut *tx)
        .await?;
    }

    // HARD GATE: Always start private (show_on_tv = FALSE) until explicit consent endpoint is called.
    let photo_row = sqlx::query(
        r#"
        INSERT INTO tbl_photos (room_id, uploader_id, asset_id, mode, show_on_tv)
        VALUES ($1, $2, $3, $4::photo_mode_enum, FALSE)
        RETURNING photo_id, show_on_tv, created_at
        "#,
    )
    .bind(auth.room_id)
    .bind(uploader_id)
    .bind(asset_id)
    .bind(mode)
    .fetch_one(&mut *tx)
    .await?;

    let photo_id: Uuid = photo_row.try_get("photo_id")?;
    let show_on_tv: bool = photo_row.try_get("show_on_tv")?;
    let created_at: DateTime<Utc> = photo_row.try_get("created_at")?;

    tx.commit().await?;

    Ok(Json(json!({
        "photo_id": photo_id,
        "asset_id": asset_id,
        "uploader_id": uploader_id,
        "mode": mode,
        "show_on_tv": show_on_tv,
        "object_url": object_url,
        "thumb_url": thumb_url,
        "created_at": created_at
    })))
}

/// `POST /api/rooms/:code/photos/:photo_id/consent` (uploader or host, idempotent)
pub async fn photo_consent_handler(
    State(state): State<AppState>,
    Path((code, photo_id)): Path<(String, Uuid)>,
    headers: HeaderMap,
    Json(body): Json<PhotoConsentRequest>,
) -> AppResult<Response> {
    let auth = authenticate_bearer(&state.pool, &headers, &code).await?;

    let idem_key = extract_idempotency_key(&headers)?;
    if let Some(cached) =
        fetch_idempotent_response(&state.pool, auth.room_id, idem_key.as_deref()).await?
    {
        return Ok(idempotent_replay_response(cached));
    }

    let mut tx = state.pool.begin().await?;

    let photo_row = sqlx::query(
        r#"
        SELECT
            ph.photo_id,
            ph.uploader_id,
            ph.asset_id,
            ph.mode::text AS mode,
            p.display_name AS uploader_name,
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
         WHERE ph.room_id = $1 AND ph.photo_id = $2
         FOR UPDATE
        "#,
    )
    .bind(auth.room_id)
    .bind(photo_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Photo not found in this room"))?;

    let uploader_id: Uuid = photo_row.try_get("uploader_id")?;
    let uploader_name: String = photo_row.try_get("uploader_name")?;
    let asset_id: Option<Uuid> = photo_row.try_get("asset_id")?;
    let mode: String = photo_row.try_get("mode")?;
    let object_url: Option<String> = photo_row.try_get("object_url")?;
    let thumb_url: Option<String> = photo_row.try_get("thumb_url")?;

    let is_uploader = auth.participant_id == Some(uploader_id);
    if !auth.is_host() && !is_uploader {
        return Err(AppError::forbidden(
            "Only the photo uploader or host may update TV display consent",
        ));
    }

    let actor_participant_id = auth.participant_id.unwrap_or(uploader_id);

    let consent_row = sqlx::query(
        r#"
        INSERT INTO tbl_photo_consents (photo_id, actor_id, allow_tv)
        VALUES ($1, $2, $3)
        RETURNING consent_id, recorded_at
        "#,
    )
    .bind(photo_id)
    .bind(actor_participant_id)
    .bind(body.allow_tv)
    .fetch_one(&mut *tx)
    .await?;

    let consent_id: Uuid = consent_row.try_get("consent_id")?;
    let recorded_at: DateTime<Utc> = consent_row.try_get("recorded_at")?;

    sqlx::query("UPDATE tbl_photos SET show_on_tv = $1 WHERE photo_id = $2")
        .bind(body.allow_tv)
        .bind(photo_id)
        .execute(&mut *tx)
        .await?;

    if let Some(aid) = asset_id {
        let tier = if body.allow_tv { "tv_ready" } else { "temp" };
        sqlx::query("UPDATE tbl_media_assets SET storage_tier = $1 WHERE asset_id = $2")
            .bind(tier)
            .bind(aid)
            .execute(&mut *tx)
            .await?;
    }

    // Only expose media URLs in the broadcast event when show_on_tv == true
    let broadcast_object_url = if body.allow_tv { object_url.clone() } else { None };
    let broadcast_thumb_url = if body.allow_tv { thumb_url.clone() } else { None };

    let envelope = insert_room_event(
        &mut tx,
        auth.room_id,
        &auth.room_code,
        Some(auth.membership_id),
        "photo_consent_updated",
        json!({
            "photo_id": photo_id,
            "consent_id": consent_id,
            "uploader_id": uploader_id,
            "uploader_name": uploader_name,
            "mode": mode,
            "show_on_tv": body.allow_tv,
            "object_url": broadcast_object_url,
            "thumb_url": broadcast_thumb_url,
            "recorded_at": recorded_at
        }),
    )
    .await?;

    let response_body = json!({
        "photo_id": photo_id,
        "consent_id": consent_id,
        "show_on_tv": body.allow_tv,
        "recorded_at": recorded_at,
        "event_seq": envelope.event_seq
    });

    let target_ref = photo_id.to_string();
    let (resp, committed) = commit_with_idempotency(
        &state.pool,
        tx,
        auth.room_id,
        Some(auth.membership_id),
        "photo.consent",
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
