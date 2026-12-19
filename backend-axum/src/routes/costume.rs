use axum::{
    extract::{Path, State},
    http::HeaderMap,
    response::Response,
    Json,
};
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
    models::{project_costume_leaderboard, CostumeLeaderboardItem},
    state::AppState,
    sync::insert_room_event,
};

#[derive(Debug, Deserialize)]
pub struct UpsertCostumeEntryRequest {
    pub costume_name: String,
    pub participant_id: Option<Uuid>,
    pub asset_id: Option<Uuid>,
    pub image_url: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct SubmitCostumeVoteRequest {
    pub entry_id: Uuid,
    pub stars: i16,
}

#[derive(Debug, Deserialize)]
pub struct RevealCostumeRequest {
    #[serde(default = "default_true")]
    pub revealed: bool,
}

fn default_true() -> bool {
    true
}

/// `POST /api/rooms/:code/costume/entries` (player/host)
pub async fn upsert_costume_entry_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    headers: HeaderMap,
    Json(body): Json<UpsertCostumeEntryRequest>,
) -> AppResult<Json<Value>> {
    let auth = authenticate_bearer(&state.pool, &headers, &code).await?;
    let caller_pid = auth.require_player_or_host()?;

    let costume_name = body.costume_name.trim();
    if costume_name.is_empty() || costume_name.chars().count() > 120 {
        return Err(AppError::bad_request(
            "costume_name must be between 1 and 120 characters",
        ));
    }

    let target_pid = if auth.is_host() {
        body.participant_id.unwrap_or(caller_pid)
    } else {
        if let Some(req_pid) = body.participant_id {
            if req_pid != caller_pid {
                return Err(AppError::forbidden(
                    "Players can only update their own costume entry",
                ));
            }
        }
        caller_pid
    };

    let mut tx = state.pool.begin().await?;

    let participant_name: String = sqlx::query_scalar(
        "SELECT display_name FROM tbl_participants WHERE room_id = $1 AND participant_id = $2",
    )
    .bind(auth.room_id)
    .bind(target_pid)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Participant not found in this room"))?;

    let mut resolved_asset_id = body.asset_id;
    let mut resolved_image_url: Option<String> = None;

    if resolved_asset_id.is_none() {
        if let Some(url) = body
            .image_url
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            let mut hasher = Sha256::new();
            hasher.update(url.as_bytes());
            let sha = hex::encode(hasher.finalize());

            let aid: Uuid = sqlx::query_scalar(
                r#"
                INSERT INTO tbl_media_assets (room_id, uploader_id, sha256, mime_type, storage_tier, cv_status)
                VALUES ($1, $2, $3, 'image/webp', 'tv_ready', 'ready'::cv_status_enum)
                RETURNING asset_id
                "#,
            )
            .bind(auth.room_id)
            .bind(target_pid)
            .bind(&sha)
            .fetch_one(&mut *tx)
            .await?;

            sqlx::query(
                r#"
                INSERT INTO tbl_media_variants (asset_id, variant_type, object_url)
                VALUES ($1, 'card_720'::media_variant_enum, $2)
                "#,
            )
            .bind(aid)
            .bind(url)
            .execute(&mut *tx)
            .await?;

            resolved_asset_id = Some(aid);
            resolved_image_url = Some(url.to_string());
        }
    } else if let Some(aid) = resolved_asset_id {
        let valid_asset: Option<Uuid> = sqlx::query_scalar(
            "SELECT asset_id FROM tbl_media_assets WHERE room_id = $1 AND asset_id = $2",
        )
        .bind(auth.room_id)
        .bind(aid)
        .fetch_optional(&mut *tx)
        .await?;
        if valid_asset.is_none() {
            return Err(AppError::bad_request("Referenced asset_id does not exist in this room"));
        }
    }

    let row = sqlx::query(
        r#"
        INSERT INTO tbl_costume_entries (room_id, participant_id, costume_name, asset_id)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (participant_id)
        DO UPDATE SET
            costume_name = EXCLUDED.costume_name,
            asset_id = COALESCE(EXCLUDED.asset_id, tbl_costume_entries.asset_id),
            submitted_at = NOW()
        RETURNING entry_id, asset_id, submitted_at
        "#,
    )
    .bind(auth.room_id)
    .bind(target_pid)
    .bind(costume_name)
    .bind(resolved_asset_id)
    .fetch_one(&mut *tx)
    .await?;

    let entry_id: Uuid = row.try_get("entry_id")?;
    let final_asset_id: Option<Uuid> = row.try_get("asset_id")?;
    let submitted_at: chrono::DateTime<chrono::Utc> = row.try_get("submitted_at")?;

    if resolved_image_url.is_none() {
        if let Some(aid) = final_asset_id {
            resolved_image_url = sqlx::query_scalar(
                "SELECT object_url FROM tbl_media_variants WHERE asset_id = $1 LIMIT 1",
            )
            .bind(aid)
            .fetch_optional(&mut *tx)
            .await?;
        }
    }

    let envelope = insert_room_event(
        &mut tx,
        auth.room_id,
        &auth.room_code,
        Some(auth.membership_id),
        "costume_entry_updated",
        json!({
            "entry_id": entry_id,
            "participant_id": target_pid,
            "participant_name": participant_name,
            "costume_name": costume_name,
            "asset_id": final_asset_id,
            "image_url": resolved_image_url,
            "submitted_at": submitted_at
        }),
    )
    .await?;

    tx.commit().await?;
    state.hub.publish(envelope.clone()).await;

    Ok(Json(json!({
        "entry_id": entry_id,
        "participant_id": target_pid,
        "participant_name": participant_name,
        "costume_name": costume_name,
        "asset_id": final_asset_id,
        "image_url": resolved_image_url,
        "submitted_at": submitted_at,
        "event_seq": envelope.event_seq
    })))
}

/// `POST /api/rooms/:code/costume/votes` (player/host, idempotent)
pub async fn submit_costume_vote_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    headers: HeaderMap,
    Json(body): Json<SubmitCostumeVoteRequest>,
) -> AppResult<Response> {
    let auth = authenticate_bearer(&state.pool, &headers, &code).await?;
    let voter_id = auth.require_player_or_host()?;

    let idem_key = extract_idempotency_key(&headers)?;
    if let Some(cached) =
        fetch_idempotent_response(&state.pool, auth.room_id, idem_key.as_deref()).await?
    {
        return Ok(idempotent_replay_response(cached));
    }

    if !(1..=5).contains(&body.stars) {
        return Err(AppError::bad_request("stars must be an integer between 1 and 5"));
    }

    let mut tx = state.pool.begin().await?;

    let entry_owner: Option<Uuid> = sqlx::query_scalar(
        "SELECT participant_id FROM tbl_costume_entries WHERE room_id = $1 AND entry_id = $2",
    )
    .bind(auth.room_id)
    .bind(body.entry_id)
    .fetch_optional(&mut *tx)
    .await?;

    let entry_owner = entry_owner
        .ok_or_else(|| AppError::not_found("Costume entry not found in this room"))?;

    let allow_self_vote: bool = sqlx::query_scalar(
        "SELECT allow_self_vote FROM tbl_room_settings WHERE room_id = $1",
    )
    .bind(auth.room_id)
    .fetch_one(&mut *tx)
    .await?;

    if !allow_self_vote && entry_owner == voter_id {
        return Err(AppError::forbidden(
            "Self-voting is disabled for this room",
        ));
    }

    let vote_id: Uuid = sqlx::query_scalar(
        r#"
        INSERT INTO tbl_costume_votes (room_id, entry_id, voter_id, stars)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (room_id, entry_id, voter_id)
        DO UPDATE SET
            stars = EXCLUDED.stars,
            updated_at = NOW()
        RETURNING vote_id
        "#,
    )
    .bind(auth.room_id)
    .bind(body.entry_id)
    .bind(voter_id)
    .bind(body.stars)
    .fetch_one(&mut *tx)
    .await?;

    let entry_vote_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*)::bigint FROM tbl_costume_votes WHERE room_id = $1 AND entry_id = $2",
    )
    .bind(auth.room_id)
    .bind(body.entry_id)
    .fetch_one(&mut *tx)
    .await?;

    let total_votes_in_room: i64 = sqlx::query_scalar(
        "SELECT COUNT(*)::bigint FROM tbl_costume_votes WHERE room_id = $1",
    )
    .bind(auth.room_id)
    .fetch_one(&mut *tx)
    .await?;

    // HARD GATE: Broadcast strictly carries vote counts ONLY — ZERO stars/score payload!
    let envelope = insert_room_event(
        &mut tx,
        auth.room_id,
        &auth.room_code,
        Some(auth.membership_id),
        "costume_vote_updated",
        json!({
            "entry_id": body.entry_id,
            "entry_vote_count": entry_vote_count,
            "total_votes_in_room": total_votes_in_room
        }),
    )
    .await?;

    let response_body = json!({
        "vote_id": vote_id,
        "entry_id": body.entry_id,
        "voter_id": voter_id,
        "stars": body.stars,
        "entry_vote_count": entry_vote_count,
        "event_seq": envelope.event_seq
    });

    let target_ref = body.entry_id.to_string();
    let (resp, committed) = commit_with_idempotency(
        &state.pool,
        tx,
        auth.room_id,
        Some(auth.membership_id),
        "costume.vote",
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

/// `POST /api/rooms/:code/costume/reveal` (host only, idempotent)
pub async fn reveal_costume_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    headers: HeaderMap,
    Json(body): Json<RevealCostumeRequest>,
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
        UPDATE tbl_room_states
           SET costume_revealed = $1
         WHERE room_id = $2
        RETURNING costume_revealed, state_version
        "#,
    )
    .bind(body.revealed)
    .bind(auth.room_id)
    .fetch_one(&mut *tx)
    .await?;

    let costume_revealed: bool = row.try_get("costume_revealed")?;
    let state_version: i64 = row.try_get("state_version")?;

    let leaderboard = if costume_revealed {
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
        .bind(auth.room_id)
        .fetch_all(&mut *tx)
        .await?;

        let mut items = Vec::with_capacity(lb_rows.len());
        for r in lb_rows {
            let avg_raw: f64 = r.try_get("avg_stars")?;
            items.push(CostumeLeaderboardItem {
                rank: 0,
                entry_id: r.try_get("entry_id")?,
                participant_id: r.try_get("participant_id")?,
                participant_name: r.try_get("participant_name")?,
                costume_name: r.try_get("costume_name")?,
                image_url: r.try_get("image_url")?,
                avg_stars: (avg_raw * 100.0).round() / 100.0,
                total_stars: r.try_get("total_stars")?,
                vote_count: r.try_get("vote_count")?,
            });
        }
        project_costume_leaderboard(true, items)
    } else {
        project_costume_leaderboard(false, Vec::new())
    };

    let envelope = insert_room_event(
        &mut tx,
        auth.room_id,
        &auth.room_code,
        Some(auth.membership_id),
        "costume_revealed",
        json!({
            "costume_revealed": costume_revealed,
            "state_version": state_version,
            "costume_leaderboard": leaderboard
        }),
    )
    .await?;

    let response_body = json!({
        "costume_revealed": costume_revealed,
        "state_version": state_version,
        "costume_leaderboard": leaderboard,
        "event_seq": envelope.event_seq
    });

    let target_ref = if costume_revealed { "revealed" } else { "hidden" };
    let (resp, committed) = commit_with_idempotency(
        &state.pool,
        tx,
        auth.room_id,
        Some(auth.membership_id),
        "costume.reveal",
        idem_key.as_deref(),
        Some(target_ref),
        response_body,
    )
    .await?;

    if committed {
        state.hub.publish(envelope).await;
    }

    Ok(resp)
}
