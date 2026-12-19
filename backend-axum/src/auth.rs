use argon2::{Argon2, PasswordHash, PasswordVerifier};
use axum::http::{header, HeaderMap};
use rand::{rngs::OsRng, RngCore};
use sha2::{Digest, Sha256};
use sqlx::{PgPool, Row};
use uuid::Uuid;

use crate::error::{AppError, AppResult};

#[derive(Debug, Clone)]
pub struct AuthContext {
    pub session_id: Uuid,
    pub room_id: Uuid,
    pub room_code: String,
    pub membership_id: Uuid,
    pub participant_id: Option<Uuid>,
    pub role: String,
    pub scope: String,
}

impl AuthContext {
    /// Strict host check: requires both host membership role AND host-scoped session issued via PIN.
    pub fn require_host(&self) -> AppResult<()> {
        if self.role == "host" && self.scope == "host" {
            Ok(())
        } else {
            Err(AppError::forbidden("Host privileges required"))
        }
    }

    /// Requires an active participant (player or host) and returns their participant_id.
    pub fn require_player_or_host(&self) -> AppResult<Uuid> {
        let allowed_role_scope = (self.role == "host" && (self.scope == "host" || self.scope == "play"))
            || (self.role == "player" && self.scope == "play");

        if !allowed_role_scope {
            return Err(AppError::forbidden("Player or host role required"));
        }

        self.participant_id
            .ok_or_else(|| AppError::forbidden("Action requires a participant identity"))
    }

    /// Requires either TV stage display or Host session.
    #[allow(dead_code)]
    pub fn require_tv_or_host(&self) -> AppResult<()> {
        let allowed = (self.role == "host" && self.scope == "host")
            || (self.role == "tv_stage" && self.scope == "tv");

        if allowed {
            Ok(())
        } else {
            Err(AppError::forbidden("TV stage or host privileges required"))
        }
    }

    pub fn is_host(&self) -> bool {
        self.role == "host" && self.scope == "host"
    }
}

/// Verifies a plaintext Host PIN against an Argon2id PHC hash string.
pub fn verify_host_pin(pin: &str, phc_hash: &str) -> bool {
    let Ok(parsed_hash) = PasswordHash::new(phc_hash) else {
        return false;
    };
    Argon2::default()
        .verify_password(pin.as_bytes(), &parsed_hash)
        .is_ok()
}

/// Computes the deterministic lowercase 64-character SHA-256 hex digest of an opaque token.
pub fn hash_session_token(raw_token: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(raw_token.as_bytes());
    hex::encode(hasher.finalize())
}

/// Generates a 32-byte CSPRNG opaque bearer token (64 hex chars) and its SHA-256 hash.
pub fn generate_opaque_token() -> (String, String) {
    let mut bytes = [0u8; 32];
    OsRng.fill_bytes(&mut bytes);
    let raw_token = hex::encode(bytes);
    let token_hash = hash_session_token(&raw_token);
    (raw_token, token_hash)
}

pub fn extract_bearer_token(headers: &HeaderMap) -> Option<String> {
    let raw = headers.get(header::AUTHORIZATION)?.to_str().ok()?.trim();
    let token = raw
        .strip_prefix("Bearer ")
        .or_else(|| raw.strip_prefix("bearer "))?
        .trim();
    if token.is_empty() {
        None
    } else {
        Some(token.to_string())
    }
}

/// Validates Bearer token against `tbl_auth_sessions` + `tbl_room_memberships` for the target room.
pub async fn authenticate_bearer(
    pool: &PgPool,
    headers: &HeaderMap,
    room_code: &str,
) -> AppResult<AuthContext> {
    let raw_token = extract_bearer_token(headers)
        .ok_or_else(|| AppError::unauthorized("Missing or invalid Authorization Bearer token"))?;
    let token_hash = hash_session_token(&raw_token);

    let row = sqlx::query(
        r#"
        SELECT
            s.session_id,
            s.room_id,
            r.room_code,
            s.membership_id,
            m.participant_id,
            m.role::text AS role,
            s.scope::text AS scope
          FROM tbl_auth_sessions s
          JOIN tbl_room_memberships m ON m.membership_id = s.membership_id
          JOIN tbl_rooms r ON r.room_id = s.room_id
         WHERE s.token_hash = $1
           AND s.revoked_at IS NULL
           AND s.expires_at > NOW()
           AND m.status = 'active'
           AND UPPER(r.room_code) = UPPER($2)
        "#,
    )
    .bind(&token_hash)
    .bind(room_code.trim())
    .fetch_optional(pool)
    .await?;

    let row = row.ok_or_else(|| {
        AppError::unauthorized("Session token is invalid, expired, revoked, or belongs to another room")
    })?;

    let ctx = AuthContext {
        session_id: row.try_get("session_id")?,
        room_id: row.try_get("room_id")?,
        room_code: row.try_get("room_code")?,
        membership_id: row.try_get("membership_id")?,
        participant_id: row.try_get("participant_id")?,
        role: row.try_get("role")?,
        scope: row.try_get("scope")?,
    };

    // Best-effort heartbeat update; never fail the request if last_seen update races.
    let _ = sqlx::query("UPDATE tbl_auth_sessions SET last_seen_at = NOW() WHERE session_id = $1")
        .bind(ctx.session_id)
        .execute(pool)
        .await;

    Ok(ctx)
}

/// Optional Bearer authentication (used on `/snapshot`).
/// If no `Authorization` header is present, returns `Ok(None)`.
/// If a header IS present, validates it strictly (invalid token returns 401).
pub async fn authenticate_optional(
    pool: &PgPool,
    headers: &HeaderMap,
    room_code: &str,
) -> AppResult<Option<AuthContext>> {
    if headers.get(header::AUTHORIZATION).is_none() {
        return Ok(None);
    }
    authenticate_bearer(pool, headers, room_code).await.map(Some)
}
