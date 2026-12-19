use axum::{
    extract::{Multipart, Path, State},
    http::HeaderMap,
    response::Response,
    Json,
};
use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::json;
use sqlx::Row;
use std::path::Path as FsPath;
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
pub struct UpdateAudioSettingsRequest {
    pub bgm_volume: Option<f64>,
    pub sfx_volume: Option<f64>,
    pub audio_owner: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct TriggerAudioEventRequest {
    pub track_id: Option<Uuid>,
    pub track_title: Option<String>,
    pub trigger_source: Option<String>,
    pub duck_bgm: Option<bool>,
    pub duck_level: Option<f64>,
    pub fade_ms: Option<i32>,
}

/// `POST /api/rooms/:code/audio/settings` (host only)
pub async fn update_audio_settings_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    headers: HeaderMap,
    Json(body): Json<UpdateAudioSettingsRequest>,
) -> AppResult<Response> {
    let auth = authenticate_bearer(&state.pool, &headers, &code).await?;
    auth.require_host()?;

    let idem_key = extract_idempotency_key(&headers)?;
    if let Some(cached) =
        fetch_idempotent_response(&state.pool, auth.room_id, idem_key.as_deref()).await?
    {
        return Ok(idempotent_replay_response(cached));
    }

    if let Some(v) = body.bgm_volume {
        if !(0.0..=1.0).contains(&v) || v.is_nan() {
            return Err(AppError::bad_request("bgm_volume must be between 0.0 and 1.0"));
        }
    }
    if let Some(v) = body.sfx_volume {
        if !(0.0..=1.0).contains(&v) || v.is_nan() {
            return Err(AppError::bad_request("sfx_volume must be between 0.0 and 1.0"));
        }
    }
    if let Some(ref owner) = body.audio_owner {
        let o = owner.trim();
        if o != "tv" && o != "host" {
            return Err(AppError::bad_request(
                "audio_owner must be either 'tv' or 'host'",
            ));
        }
    }

    let mut tx = state.pool.begin().await?;

    let row = sqlx::query(
        r#"
        UPDATE tbl_room_audio_settings
           SET bgm_volume  = COALESCE($1::numeric(3,2), bgm_volume),
               sfx_volume  = COALESCE($2::numeric(3,2), sfx_volume),
               audio_owner = COALESCE($3, audio_owner),
               updated_at  = NOW()
         WHERE room_id = $4
        RETURNING
            bgm_volume::float8 AS bgm_volume,
            sfx_volume::float8 AS sfx_volume,
            audio_owner,
            updated_at
        "#,
    )
    .bind(body.bgm_volume)
    .bind(body.sfx_volume)
    .bind(body.audio_owner.as_deref().map(str::trim))
    .bind(auth.room_id)
    .fetch_one(&mut *tx)
    .await?;

    let bgm_volume: f64 = row.try_get("bgm_volume")?;
    let sfx_volume: f64 = row.try_get("sfx_volume")?;
    let audio_owner: String = row.try_get("audio_owner")?;
    let updated_at: DateTime<Utc> = row.try_get("updated_at")?;

    let envelope = insert_room_event(
        &mut tx,
        auth.room_id,
        &auth.room_code,
        Some(auth.membership_id),
        "audio_settings_updated",
        json!({
            "bgm_volume": bgm_volume,
            "sfx_volume": sfx_volume,
            "audio_owner": audio_owner,
            "updated_at": updated_at
        }),
    )
    .await?;

    let response_body = json!({
        "bgm_volume": bgm_volume,
        "sfx_volume": sfx_volume,
        "audio_owner": audio_owner,
        "updated_at": updated_at,
        "event_seq": envelope.event_seq
    });

    let (resp, committed) = commit_with_idempotency(
        &state.pool,
        tx,
        auth.room_id,
        Some(auth.membership_id),
        "audio.settings",
        idem_key.as_deref(),
        Some("audio_settings"),
        response_body,
    )
    .await?;

    if committed {
        state.hub.publish(envelope).await;
    }

    Ok(resp)
}

/// `POST /api/rooms/:code/audio/events` (host only)
pub async fn trigger_audio_event_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    headers: HeaderMap,
    Json(body): Json<TriggerAudioEventRequest>,
) -> AppResult<Response> {
    let auth = authenticate_bearer(&state.pool, &headers, &code).await?;
    auth.require_host()?;

    let idem_key = extract_idempotency_key(&headers)?;
    if let Some(cached) =
        fetch_idempotent_response(&state.pool, auth.room_id, idem_key.as_deref()).await?
    {
        return Ok(idempotent_replay_response(cached));
    }

    let duck_bgm = body.duck_bgm.unwrap_or(true);
    let duck_level = body.duck_level.unwrap_or(0.20);
    let fade_ms = body.fade_ms.unwrap_or(250);
    let trigger_source = body
        .trigger_source
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("host_soundboard");

    if !(0.0..=1.0).contains(&duck_level) || duck_level.is_nan() {
        return Err(AppError::bad_request(
            "duck_level must be between 0.0 and 1.0",
        ));
    }
    if fade_ms < 0 || fade_ms > 10_000 {
        return Err(AppError::bad_request(
            "fade_ms must be between 0 and 10000",
        ));
    }
    if trigger_source.len() > 30 {
        return Err(AppError::bad_request(
            "trigger_source exceeds maximum length of 30 characters",
        ));
    }

    let mut tx = state.pool.begin().await?;

    let track_row = if let Some(tid) = body.track_id {
        sqlx::query(
            r#"
            SELECT track_id, title, track_type::text AS track_type, file_url
              FROM tbl_audio_tracks
             WHERE room_id = $1 AND track_id = $2
            "#,
        )
        .bind(auth.room_id)
        .bind(tid)
        .fetch_optional(&mut *tx)
        .await?
    } else if let Some(ref title) = body.track_title {
        sqlx::query(
            r#"
            SELECT track_id, title, track_type::text AS track_type, file_url
              FROM tbl_audio_tracks
             WHERE room_id = $1 AND LOWER(title) = LOWER($2)
             LIMIT 1
            "#,
        )
        .bind(auth.room_id)
        .bind(title.trim())
        .fetch_optional(&mut *tx)
        .await?
    } else {
        return Err(AppError::bad_request(
            "Either track_id or track_title is required",
        ));
    };

    let track_row = track_row
        .ok_or_else(|| AppError::not_found("Audio track not found in this room"))?;

    let track_id: Uuid = track_row.try_get("track_id")?;
    let title: String = track_row.try_get("title")?;
    let track_type: String = track_row.try_get("track_type")?;
    let file_url: String = track_row.try_get("file_url")?;

    let event_row = sqlx::query(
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
        VALUES ($1, $2, $3, $4, $5::numeric(3,2), $6, 'queued')
        RETURNING event_id, triggered_at
        "#,
    )
    .bind(auth.room_id)
    .bind(track_id)
    .bind(trigger_source)
    .bind(duck_bgm)
    .bind(duck_level)
    .bind(fade_ms)
    .fetch_one(&mut *tx)
    .await?;

    let event_id: Uuid = event_row.try_get("event_id")?;
    let triggered_at: DateTime<Utc> = event_row.try_get("triggered_at")?;

    let envelope = insert_room_event(
        &mut tx,
        auth.room_id,
        &auth.room_code,
        Some(auth.membership_id),
        "audio_event",
        json!({
            "event_id": event_id,
            "track_id": track_id,
            "title": title,
            "track_type": track_type,
            "file_url": file_url,
            "trigger_source": trigger_source,
            "duck_bgm": duck_bgm,
            "duck_level": duck_level,
            "fade_ms": fade_ms,
            "status": "queued",
            "triggered_at": triggered_at
        }),
    )
    .await?;

    let response_body = json!({
        "event_id": event_id,
        "track_id": track_id,
        "title": title,
        "track_type": track_type,
        "file_url": file_url,
        "trigger_source": trigger_source,
        "duck_bgm": duck_bgm,
        "duck_level": duck_level,
        "fade_ms": fade_ms,
        "status": "queued",
        "triggered_at": triggered_at,
        "event_seq": envelope.event_seq
    });

    let target_ref = event_id.to_string();
    let (resp, committed) = commit_with_idempotency(
        &state.pool,
        tx,
        auth.room_id,
        Some(auth.membership_id),
        "audio.trigger_event",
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

/// `POST /api/rooms/:code/audio/tracks` (host only, multipart upload)
pub async fn upload_audio_track_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    headers: HeaderMap,
    mut multipart: Multipart,
) -> AppResult<Response> {
    let auth = authenticate_bearer(&state.pool, &headers, &code).await?;
    auth.require_host()?;

    let mut title: Option<String> = None;
    let mut track_type: Option<String> = None;
    let mut scene: Option<String> = None;
    let mut file_name: Option<String> = None;
    let mut file_bytes: Option<Vec<u8>> = None;

    while let Some(field) = multipart.next_field().await.map_err(|e| {
        AppError::bad_request(&format!("multipart error: {}", e))
    })? {
        let name = field.name().unwrap_or("").to_string();
        match name.as_str() {
            "title" => {
                title = Some(field.text().await.map_err(|e| {
                    AppError::bad_request(&format!("title read error: {}", e))
                })?);
            }
            "track_type" => {
                track_type = Some(field.text().await.map_err(|e| {
                    AppError::bad_request(&format!("track_type read error: {}", e))
                })?);
            }
            "scene" => {
                scene = Some(field.text().await.map_err(|e| {
                    AppError::bad_request(&format!("scene read error: {}", e))
                })?);
            }
            "file" => {
                file_name = field.file_name().map(|s| s.to_string());
                file_bytes = Some(field.bytes().await.map_err(|e| {
                    AppError::bad_request(&format!("file read error: {}", e))
                })?.to_vec());
            }
            _ => {}
        }
    }

    let file_bytes = file_bytes.ok_or_else(|| AppError::bad_request("file is required"))?;
    if file_bytes.is_empty() {
        return Err(AppError::bad_request("uploaded file is empty"));
    }
    if file_bytes.len() > 25 * 1024 * 1024 {
        return Err(AppError::bad_request("file exceeds 25 MB limit"));
    }

    let track_type = track_type.unwrap_or_else(|| "bgm".to_string());
    if track_type != "bgm" && track_type != "sfx" {
        return Err(AppError::bad_request("track_type must be 'bgm' or 'sfx'"));
    }

    let title = title
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| file_name.clone().unwrap_or_else(|| "uploaded-track".to_string()));

    // Determine extension from original filename (allow common audio types only).
    let ext = file_name
        .as_deref()
        .and_then(|n| FsPath::new(n).extension())
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_else(|| "mp3".to_string());
    let allowed = ["mp3", "wav", "ogg", "m4a", "aac", "flac"];
    if !allowed.contains(&ext.as_str()) {
        return Err(AppError::bad_request("unsupported audio file extension"));
    }

    let new_name = format!("custom-{}.{}", Uuid::new_v4(), ext);
    let audio_dir = FsPath::new(&state.config.audio_dir);
    tokio::fs::create_dir_all(audio_dir)
        .await
        .map_err(|e| AppError::internal(&format!("cannot create audio dir: {}", e)))?;
    let dest = audio_dir.join(&new_name);
    tokio::fs::write(&dest, &file_bytes)
        .await
        .map_err(|e| AppError::internal(&format!("cannot write file: {}", e)))?;

    let file_url = format!("/audio/{}", new_name);

    let mut tx = state.pool.begin().await?;

    let row = sqlx::query(
        r#"
        INSERT INTO tbl_audio_tracks (track_id, room_id, title, track_type, file_url, duration_sec, is_custom)
        VALUES (gen_random_uuid(), $1, $2, $3::track_type_enum, $4, NULL, TRUE)
        RETURNING track_id
        "#,
    )
    .bind(auth.room_id)
    .bind(&title)
    .bind(&track_type)
    .bind(&file_url)
    .fetch_one(&mut *tx)
    .await?;

    let track_id: Uuid = row.try_get("track_id")?;

    // Optional scene mapping
    if let Some(ref sc) = scene {
        let sc = sc.trim();
        if !sc.is_empty() {
            // Remove previous mapping for this scene to keep one active track per scene.
            sqlx::query(
                r#"
                DELETE FROM tbl_scene_bgm_map
                 WHERE room_id = $1 AND scene_id = $2::scene_id_enum
                "#,
            )
            .bind(auth.room_id)
            .bind(sc)
            .execute(&mut *tx)
            .await?;

            sqlx::query(
                r#"
                INSERT INTO tbl_scene_bgm_map (map_id, room_id, scene_id, track_id, play_order, is_loop)
                VALUES (gen_random_uuid(), $1, $2::scene_id_enum, $3, 1, TRUE)
                "#,
            )
            .bind(auth.room_id)
            .bind(sc)
            .bind(track_id)
            .execute(&mut *tx)
            .await?;
        }
    }

    let envelope = insert_room_event(
        &mut tx,
        auth.room_id,
        &auth.room_code,
        Some(auth.membership_id),
        "audio_track_uploaded",
        json!({
            "track_id": track_id,
            "title": title,
            "track_type": track_type,
            "file_url": file_url,
            "scene": scene,
        }),
    )
    .await?;

    tx.commit().await?;

    let event_seq = envelope.event_seq;
    state.hub.publish(envelope).await;

    let resp_body = json!({
        "track_id": track_id,
        "title": title,
        "track_type": track_type,
        "file_url": file_url,
        "scene": scene,
        "event_seq": event_seq
    });

    Ok(Response::builder()
        .status(201)
        .header("content-type", "application/json")
        .body(axum::body::Body::from(resp_body.to_string()))
        .unwrap())
}
