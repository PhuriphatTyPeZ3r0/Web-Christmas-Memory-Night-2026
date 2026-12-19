use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Redirect, Response},
    Json,
};
use chrono::Utc;
use rand::{rngs::OsRng, RngCore};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::Row;
use uuid::Uuid;

use crate::{
    auth::{
        generate_opaque_token, sign_oauth_state, verify_host_pin, verify_oauth_state,
    },
    idempotency::{
        commit_with_idempotency, extract_idempotency_key, fetch_idempotent_response,
        idempotent_replay_response,
    },
    sync::insert_room_event,
    db::resolve_room,
    error::{AppError, AppResult},
    state::AppState,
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

// ---------- Google OAuth ----------

#[derive(Debug, serde::Deserialize)]
pub struct GoogleStartQuery {
    pub room: Option<String>,
    pub next: Option<String>,
}

#[derive(Debug, serde::Deserialize)]
pub struct GoogleCallbackQuery {
    pub code: Option<String>,
    pub state: Option<String>,
    pub error: Option<String>,
}

fn sanitize_next(next: &str) -> String {
    let trimmed = next.trim();
    if trimmed.starts_with('/') && !trimmed.starts_with("//") {
        trimmed.chars().take(200).collect()
    } else {
        "/play".to_string()
    }
}

fn percent_encode(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char)
            }
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

pub async fn google_start_handler(
    State(state): State<AppState>,
    Query(q): Query<GoogleStartQuery>,
) -> AppResult<Response> {
    if state.config.google_oauth_client_id.is_empty() {
        return Err(AppError::internal("GOOGLE_OAUTH_CLIENT_ID is not configured"));
    }
    let room_code = q.room.clone().unwrap_or_else(|| "XMAS26".to_string());
    let room = resolve_room(&state.pool, &room_code).await?;
    let next = sanitize_next(q.next.as_deref().unwrap_or("/play"));

    let mut verifier_bytes = [0u8; 32];
    OsRng.fill_bytes(&mut verifier_bytes);
    let verifier = hex::encode(verifier_bytes);
    let challenge = crate::auth::base64url_encode(&{
        use sha2::Digest;
        sha2::Sha256::digest(verifier.as_bytes())
    });

    let mut nonce_bytes = [0u8; 16];
    OsRng.fill_bytes(&mut nonce_bytes);
    let nonce = hex::encode(nonce_bytes);

    let now = Utc::now().timestamp();
    let payload = serde_json::json!({
        "room": room.room_code,
        "next": next,
        "nonce": nonce,
        "verifier": verifier,
        "iat": now,
    })
    .to_string();
    let signed_state = sign_oauth_state(&state.config.oauth_state_secret, &payload);

    let redirect_uri = percent_encode(&state.config.google_oauth_redirect_uri);
    let url = format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope=openid%20email%20profile&state={}&code_challenge={}&code_challenge_method=S256&access_type=online&prompt=select_account",
        percent_encode(&state.config.google_oauth_client_id),
        redirect_uri,
        percent_encode(&signed_state),
        challenge,
    );
    Ok(Redirect::temporary(&url).into_response())
}

pub async fn google_callback_handler(
    State(state): State<AppState>,
    Query(q): Query<GoogleCallbackQuery>,
) -> AppResult<Response> {
    if let Some(err) = q.error.as_deref() {
        let loc = format!("/play?oauth_error={}", percent_encode(err));
        return Ok(Redirect::temporary(&loc).into_response());
    }
    let code = q.code.as_deref().ok_or_else(|| AppError::bad_request("Missing code"))?;
    let state_param = q.state.as_deref().ok_or_else(|| AppError::bad_request("Missing state"))?;
    let payload_str = verify_oauth_state(&state.config.oauth_state_secret, state_param)
        .ok_or_else(|| AppError::unauthorized("Invalid OAuth state"))?;
    let payload: serde_json::Value = serde_json::from_str(&payload_str)
        .map_err(|_| AppError::bad_request("Malformed OAuth state"))?;
    let room_code = payload["room"].as_str().unwrap_or("XMAS26").to_string();
    let next = sanitize_next(payload["next"].as_str().unwrap_or("/play"));
    let verifier = payload["verifier"].as_str().ok_or_else(|| AppError::bad_request("Missing verifier"))?;
    let iat = payload["iat"].as_i64().unwrap_or(0);
    let now = Utc::now().timestamp();
    if now - iat > 600 {
        return Err(AppError::unauthorized("OAuth state expired"));
    }

    let room = resolve_room(&state.pool, &room_code).await?;

    // Exchange code for tokens
    let client = reqwest::Client::new();
    let token_resp = client
        .post("https://oauth2.googleapis.com/token")
        .form(&[
            ("code", code),
            ("client_id", state.config.google_oauth_client_id.as_str()),
            ("client_secret", state.config.google_oauth_client_secret.as_str()),
            ("redirect_uri", state.config.google_oauth_redirect_uri.as_str()),
            ("grant_type", "authorization_code"),
            ("code_verifier", verifier),
        ])
        .send()
        .await
        .map_err(|e| AppError::internal(format!("Token exchange failed: {e}")))?;
    if !token_resp.status().is_success() {
        let body = token_resp.text().await.unwrap_or_default();
        return Err(AppError::bad_request(format!("Token exchange rejected: {body}")));
    }
    let token_json: serde_json::Value = token_resp
        .json()
        .await
        .map_err(|e| AppError::internal(format!("Bad token JSON: {e}")))?;
    let access_token = token_json["access_token"]
        .as_str()
        .ok_or_else(|| AppError::internal("No access_token from Google"))?;

    // Fetch userinfo
    let user_resp = client
        .get("https://openidconnect.googleapis.com/v1/userinfo")
        .bearer_auth(access_token)
        .send()
        .await
        .map_err(|e| AppError::internal(format!("Userinfo request failed: {e}")))?;
    if !user_resp.status().is_success() {
        let body = user_resp.text().await.unwrap_or_default();
        return Err(AppError::bad_request(format!("Userinfo rejected: {body}")));
    }
    let user_info: serde_json::Value = user_resp
        .json()
        .await
        .map_err(|e| AppError::internal(format!("Bad userinfo JSON: {e}")))?;

    let google_sub = user_info["sub"].as_str().unwrap_or("").to_string();
    let email = user_info["email"].as_str().unwrap_or("").to_string();
    let email_verified = user_info["email_verified"].as_bool().unwrap_or(false);
    let name = user_info["name"].as_str().unwrap_or("").to_string();
    let picture = user_info["picture"].as_str().map(|s| s.to_string());

    if google_sub.is_empty() || email.is_empty() {
        return Err(AppError::bad_request("Google userinfo missing sub/email"));
    }

    // Upsert participant
    let display_name_fallback = if !name.is_empty() {
        name.clone()
    } else {
        email.split('@').next().unwrap_or("Player").to_string()
    };

    let mut tx = state.pool.begin().await?;

    // Find existing participant by google_sub or email
    let existing_pid: Option<uuid::Uuid> = sqlx::query_scalar(
        "SELECT participant_id FROM tbl_participants WHERE (google_sub = $1 OR (email IS NOT NULL AND email = $2)) AND room_id = $3 LIMIT 1",
    )
    .bind(&google_sub)
    .bind(&email)
    .bind(room.room_id)
    .fetch_optional(&mut *tx)
    .await?;

    let participant_id = if let Some(pid) = existing_pid {
        sqlx::query(
            r#"
            UPDATE tbl_participants
               SET google_sub = $1,
                   email = $2,
                   email_verified = $3,
                   avatar_url = COALESCE($4, avatar_url),
                   display_name = CASE WHEN display_name IS NULL OR display_name = '' THEN $5 ELSE display_name END
             WHERE participant_id = $6
            "#,
        )
        .bind(&google_sub)
        .bind(&email)
        .bind(email_verified)
        .bind(&picture)
        .bind(&display_name_fallback)
        .bind(pid)
        .execute(&mut *tx)
        .await?;
        pid
    } else {
        sqlx::query_scalar(
            r#"
            INSERT INTO tbl_participants (room_id, display_name, avatar_url, google_sub, email, email_verified)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING participant_id
            "#,
        )
        .bind(room.room_id)
        .bind(&display_name_fallback)
        .bind(&picture)
        .bind(&google_sub)
        .bind(&email)
        .bind(email_verified)
        .fetch_one(&mut *tx)
        .await?
    };

    // Membership
    let existing_mid: Option<uuid::Uuid> = sqlx::query_scalar(
        "SELECT membership_id FROM tbl_room_memberships WHERE room_id = $1 AND participant_id = $2 LIMIT 1",
    )
    .bind(room.room_id)
    .bind(participant_id)
    .fetch_optional(&mut *tx)
    .await?;

    let membership_id = if let Some(mid) = existing_mid {
        if email_verified && email.to_lowercase() == state.config.host_bootstrap_email.to_lowercase() {
            sqlx::query(
                "UPDATE tbl_room_memberships SET role = 'host'::member_role_enum, status = 'active'::member_status_enum WHERE membership_id = $1",
            )
            .bind(mid)
            .execute(&mut *tx)
            .await?;
        }
        mid
    } else {
        let role_str = if email_verified && email.to_lowercase() == state.config.host_bootstrap_email.to_lowercase() {
            "host"
        } else {
            "player"
        };
        sqlx::query_scalar(&format!(
            "INSERT INTO tbl_room_memberships (room_id, participant_id, role, status) VALUES ($1, $2, '{}'::member_role_enum, 'active'::member_status_enum) RETURNING membership_id",
            role_str
        ))
        .bind(room.room_id)
        .bind(participant_id)
        .fetch_one(&mut *tx)
        .await?
    };

    // Create session (host scope for bootstrap host, otherwise play)
    let session_scope = if email_verified && email.to_lowercase() == state.config.host_bootstrap_email.to_lowercase() {
        "host"
    } else {
        "play"
    };
    let (raw_token, token_hash) = generate_opaque_token();
    let scope_sql = format!("'{}'::session_scope_enum", session_scope);
    sqlx::query(&format!(
        r#"
        INSERT INTO tbl_auth_sessions (room_id, membership_id, scope, token_hash, expires_at)
        VALUES ($1, $2, {}, $3, NOW() + INTERVAL '24 hours')
        "#,
        scope_sql
    ))
    .bind(room.room_id)
    .bind(membership_id)
    .bind(&token_hash)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;

    // Fetch display_name to decide redirect
    let display_name: Option<String> = sqlx::query_scalar(
        "SELECT display_name FROM tbl_participants WHERE participant_id = $1",
    )
    .bind(participant_id)
    .fetch_optional(&state.pool)
    .await?
    .flatten();

    let redirect_target = if display_name.unwrap_or_default().trim().is_empty() {
        "/profile/setup".to_string()
    } else {
        next
    };

    let cookie = format!(
        "xmas_session={}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400",
        raw_token
    );

    let mut resp = Redirect::temporary(&redirect_target).into_response();
    resp.headers_mut().insert(
        header::SET_COOKIE,
        cookie.parse().unwrap(),
    );
    Ok(resp)
}

pub async fn logout_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> AppResult<Response> {
    let token = headers
        .get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .and_then(|c| {
            c.split(';').find_map(|p| {
                let p = p.trim();
                p.strip_prefix("xmas_session=").map(|t| t.to_string())
            })
        })
        .or_else(|| crate::auth::extract_bearer_token(&headers));

    if let Some(raw) = token {
        let hash = crate::auth::hash_session_token(&raw);
        let _ = sqlx::query("UPDATE tbl_auth_sessions SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL")
            .bind(&hash)
            .execute(&state.pool)
            .await;
    }

    let mut resp = StatusCode::NO_CONTENT.into_response();
    resp.headers_mut().insert(
        header::SET_COOKIE,
        "xmas_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0".parse().unwrap(),
    );
    Ok(resp)
}

// ---------- /api/me ----------

#[derive(Debug, serde::Serialize)]
pub struct MeResponse {
    pub participant_id: Option<uuid::Uuid>,
    pub membership_id: uuid::Uuid,
    pub role: String,
    pub scope: String,
    pub display_name: String,
    pub email: Option<String>,
    pub email_verified: bool,
    pub avatar_url: Option<String>,
    pub pronouns_or_tag: Option<String>,
    pub costume_title: Option<String>,
    pub gift_box_number: Option<i32>,
    pub default_show_on_tv: bool,
    pub audio_pref_muted: bool,
}

pub async fn me_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> AppResult<Json<MeResponse>> {
    let raw_token = headers
        .get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .and_then(|c| {
            c.split(';').find_map(|p| {
                let p = p.trim();
                p.strip_prefix("xmas_session=").map(|t| t.to_string())
            })
        })
        .or_else(|| crate::auth::extract_bearer_token(&headers))
        .ok_or_else(|| AppError::unauthorized("Missing session"))?;

    let token_hash = crate::auth::hash_session_token(&raw_token);

    let row = sqlx::query(
        r#"
        SELECT s.membership_id, s.scope::text AS scope, m.role::text AS role,
               m.participant_id, p.display_name, p.email, p.email_verified,
               p.avatar_url, p.pronouns_or_tag, p.costume_title, p.gift_box_number,
               p.default_show_on_tv, p.audio_pref_muted
          FROM tbl_auth_sessions s
          JOIN tbl_room_memberships m ON m.membership_id = s.membership_id
          LEFT JOIN tbl_participants p ON p.participant_id = m.participant_id
         WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > NOW()
         LIMIT 1
        "#,
    )
    .bind(&token_hash)
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(|| AppError::unauthorized("Invalid session"))?;

    Ok(Json(MeResponse {
        participant_id: row.try_get("participant_id").ok(),
        membership_id: row.try_get("membership_id")?,
        role: row.try_get("role")?,
        scope: row.try_get("scope")?,
        display_name: row.try_get::<Option<String>, _>("display_name").ok().flatten().unwrap_or_default(),
        email: row.try_get("email").ok(),
        email_verified: row.try_get("email_verified").unwrap_or(false),
        avatar_url: row.try_get("avatar_url").ok(),
        pronouns_or_tag: row.try_get("pronouns_or_tag").ok(),
        costume_title: row.try_get("costume_title").ok(),
        gift_box_number: row.try_get("gift_box_number").ok(),
        default_show_on_tv: row.try_get("default_show_on_tv").unwrap_or(false),
        audio_pref_muted: row.try_get("audio_pref_muted").unwrap_or(false),
    }))
}

// ---------- Profile PATCH ----------

#[derive(Debug, serde::Deserialize)]
pub struct ProfilePatchRequest {
    pub display_name: Option<String>,
    pub pronouns_or_tag: Option<String>,
    pub costume_title: Option<String>,
    pub gift_box_number: Option<i32>,
    pub default_show_on_tv: Option<bool>,
    pub audio_pref_muted: Option<bool>,
}

pub async fn update_profile_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<ProfilePatchRequest>,
) -> AppResult<Response> {
    // Resolve session from cookie/bearer
    let raw_token = headers
        .get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .and_then(|c| {
            c.split(';').find_map(|p| {
                let p = p.trim();
                p.strip_prefix("xmas_session=").map(|t| t.to_string())
            })
        })
        .or_else(|| crate::auth::extract_bearer_token(&headers))
        .ok_or_else(|| AppError::unauthorized("Missing session"))?;

    let token_hash = crate::auth::hash_session_token(&raw_token);
    let sess = sqlx::query(
        r#"
        SELECT s.room_id, r.room_code, s.membership_id, m.participant_id
          FROM tbl_auth_sessions s
          JOIN tbl_room_memberships m ON m.membership_id = s.membership_id
          JOIN tbl_rooms r ON r.room_id = s.room_id
         WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > NOW()
         LIMIT 1
        "#,
    )
    .bind(&token_hash)
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(|| AppError::unauthorized("Invalid session"))?;

    let room_id: uuid::Uuid = sess.try_get("room_id")?;
    let room_code: String = sess.try_get("room_code")?;
    let membership_id: uuid::Uuid = sess.try_get("membership_id")?;
    let participant_id: Option<uuid::Uuid> = sess.try_get("participant_id")?;

    let pid = participant_id.ok_or_else(|| AppError::bad_request("Session has no participant"))?;

    // Validate display_name if provided
    if let Some(name) = body.display_name.as_deref() {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err(AppError::bad_request("display_name must be non-empty"));
        }
        if trimmed.chars().count() > 60 {
            return Err(AppError::bad_request("display_name exceeds 60 characters"));
        }
    }

    let idem_key = extract_idempotency_key(&headers)?;
    if let Some(cached) =
        fetch_idempotent_response(&state.pool, room_id, idem_key.as_deref()).await?
    {
        return Ok(idempotent_replay_response(cached));
    }

    let mut tx = state.pool.begin().await?;

    // Build dynamic update
    if let Some(name) = body.display_name.as_deref() {
        let trimmed = name.trim();
        sqlx::query("UPDATE tbl_participants SET display_name = $1 WHERE participant_id = $2")
            .bind(trimmed)
            .bind(pid)
            .execute(&mut *tx)
            .await?;
    }
    if let Some(v) = body.pronouns_or_tag.as_deref() {
        sqlx::query("UPDATE tbl_participants SET pronouns_or_tag = $1 WHERE participant_id = $2")
            .bind(v)
            .bind(pid)
            .execute(&mut *tx)
            .await?;
    }
    if let Some(v) = body.costume_title.as_deref() {
        sqlx::query("UPDATE tbl_participants SET costume_title = $1 WHERE participant_id = $2")
            .bind(v)
            .bind(pid)
            .execute(&mut *tx)
            .await?;
    }
    if let Some(v) = body.gift_box_number {
        sqlx::query("UPDATE tbl_participants SET gift_box_number = $1 WHERE participant_id = $2")
            .bind(v)
            .bind(pid)
            .execute(&mut *tx)
            .await?;
    }
    if let Some(v) = body.default_show_on_tv {
        sqlx::query("UPDATE tbl_participants SET default_show_on_tv = $1 WHERE participant_id = $2")
            .bind(v)
            .bind(pid)
            .execute(&mut *tx)
            .await?;
    }
    if let Some(v) = body.audio_pref_muted {
        sqlx::query("UPDATE tbl_participants SET audio_pref_muted = $1 WHERE participant_id = $2")
            .bind(v)
            .bind(pid)
            .execute(&mut *tx)
            .await?;
    }

    let envelope = insert_room_event(
        &mut tx,
        room_id,
        &room_code,
        Some(membership_id),
        "profile_updated",
        serde_json::json!({ "participant_id": pid }),
    )
    .await?;

    // Build response from updated row
    let row = sqlx::query(
        r#"
        SELECT display_name, email, email_verified, avatar_url, pronouns_or_tag, costume_title,
               gift_box_number, default_show_on_tv, audio_pref_muted
          FROM tbl_participants WHERE participant_id = $1
        "#,
    )
    .bind(pid)
    .fetch_one(&mut *tx)
    .await?;

    let response_body = serde_json::json!({
        "participant_id": pid,
        "display_name": row.try_get::<String,_>("display_name").unwrap_or_default(),
        "pronouns_or_tag": row.try_get::<Option<String>,_>("pronouns_or_tag").ok().flatten(),
        "costume_title": row.try_get::<Option<String>,_>("costume_title").ok().flatten(),
        "gift_box_number": row.try_get::<Option<i32>,_>("gift_box_number").ok().flatten(),
        "default_show_on_tv": row.try_get::<bool,_>("default_show_on_tv").unwrap_or(false),
        "audio_pref_muted": row.try_get::<bool,_>("audio_pref_muted").unwrap_or(false),
        "event_seq": envelope.event_seq,
    });

    let target_ref = pid.to_string();
    let (resp, committed) = commit_with_idempotency(
        &state.pool,
        tx,
        room_id,
        Some(membership_id),
        "profile.update",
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
