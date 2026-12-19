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
    let raw_token = headers
        .get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .and_then(|c| {
            c.split(';').find_map(|p| {
                let p = p.trim();
                p.strip_prefix("xmas_session=").map(|t| t.to_string())
            })
        })
        .or_else(|| extract_bearer_token(headers))
        .ok_or_else(|| AppError::unauthorized("Missing or invalid session token"))?;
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

/// Minimal HMAC-SHA256 (RFC 2104) using the sha2 crate.
pub fn hmac_sha256(key: &[u8], msg: &[u8]) -> [u8; 32] {
    const BLOCK_SIZE: usize = 64;
    let mut key_block = [0u8; BLOCK_SIZE];
    if key.len() > BLOCK_SIZE {
        let digest = sha2::Sha256::digest(key);
        key_block[..32].copy_from_slice(&digest);
    } else {
        key_block[..key.len()].copy_from_slice(key);
    }

    let mut ipad = [0x36u8; BLOCK_SIZE];
    let mut opad = [0x5cu8; BLOCK_SIZE];
    for i in 0..BLOCK_SIZE {
        ipad[i] ^= key_block[i];
        opad[i] ^= key_block[i];
    }

    let mut inner = sha2::Sha256::new();
    use sha2::Digest as _;
    inner.update(ipad);
    inner.update(msg);
    let inner_hash = inner.finalize();

    let mut outer = sha2::Sha256::new();
    outer.update(opad);
    outer.update(inner_hash);
    let outer_hash = outer.finalize();

    let mut out = [0u8; 32];
    out.copy_from_slice(&outer_hash);
    out
}

/// URL-safe base64 (no padding) for PKCE code challenge.
pub fn base64url_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::new();
    let mut i = 0;
    while i + 3 <= bytes.len() {
        let n = ((bytes[i] as usize) << 16) | ((bytes[i + 1] as usize) << 8) | (bytes[i + 2] as usize);
        out.push(TABLE[(n >> 18) & 63] as char);
        out.push(TABLE[(n >> 12) & 63] as char);
        out.push(TABLE[(n >> 6) & 63] as char);
        out.push(TABLE[n & 63] as char);
        i += 3;
    }
    let rem = bytes.len() - i;
    if rem == 1 {
        let n = (bytes[i] as usize) << 16;
        out.push(TABLE[(n >> 18) & 63] as char);
        out.push(TABLE[(n >> 12) & 63] as char);
    } else if rem == 2 {
        let n = ((bytes[i] as usize) << 16) | ((bytes[i + 1] as usize) << 8);
        out.push(TABLE[(n >> 18) & 63] as char);
        out.push(TABLE[(n >> 12) & 63] as char);
        out.push(TABLE[(n >> 6) & 63] as char);
    }
    out
}

/// Sign a UTF-8 payload string with HMAC-SHA256(secret, payload), returns `hex(payload).hex(sig)`.
pub fn sign_oauth_state(secret: &str, payload: &str) -> String {
    let sig = hmac_sha256(secret.as_bytes(), payload.as_bytes());
    format!("{}.{}", hex::encode(payload.as_bytes()), hex::encode(sig))
}

/// Verify signed state; returns the payload string if signature matches.
pub fn verify_oauth_state(secret: &str, state: &str) -> Option<String> {
    let (payload_hex, sig_hex) = state.split_once('.')?;
    let payload_bytes = hex::decode(payload_hex).ok()?;
    let sig_bytes = hex::decode(sig_hex).ok()?;
    if sig_bytes.len() != 32 {
        return None;
    }
    let expected = hmac_sha256(secret.as_bytes(), &payload_bytes);
    if !crate::auth::constant_time_eq(&expected, &sig_bytes) {
        return None;
    }
    String::from_utf8(payload_bytes).ok()
}

pub fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}
