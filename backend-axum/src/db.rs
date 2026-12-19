use std::{str::FromStr, time::Duration};

use chrono::{DateTime, Utc};
use sqlx::{
    postgres::{PgConnectOptions, PgPoolOptions, PgSslMode},
    PgPool, Row,
};
use uuid::Uuid;

use crate::{
    config::Config,
    error::{AppError, AppResult},
};

#[derive(Debug, Clone)]
pub struct RoomRecord {
    pub room_id: Uuid,
    pub room_code: String,
    pub event_title: String,
    pub created_at: DateTime<Utc>,
}

/// Creates a Neon-compatible PgBouncer connection pool with prepared statement cache disabled.
pub async fn create_pool(config: &Config) -> Result<PgPool, sqlx::Error> {
    let mut connect_options = PgConnectOptions::from_str(&config.database_url)?
        .statement_cache_capacity(0);

    // Enforce SSL Require by default for Neon pooled endpoints unless explicitly overridden in URL.
    if !config.database_url.to_ascii_lowercase().contains("sslmode=") {
        connect_options = connect_options.ssl_mode(PgSslMode::Require);
    }

    PgPoolOptions::new()
        .max_connections(10)
        .acquire_timeout(Duration::from_secs(10))
        .idle_timeout(Duration::from_secs(300))
        .connect_with(connect_options)
        .await
}

pub async fn resolve_room(pool: &PgPool, code: &str) -> AppResult<RoomRecord> {
    let normalized = code.trim();
    if normalized.is_empty() || normalized.len() > 12 {
        return Err(AppError::bad_request("Invalid room code"));
    }

    let row = sqlx::query(
        r#"
        SELECT room_id, room_code, event_title, created_at
          FROM tbl_rooms
         WHERE UPPER(room_code) = UPPER($1)
        "#,
    )
    .bind(normalized)
    .fetch_optional(pool)
    .await?;

    let row = row.ok_or_else(|| AppError::not_found(format!("Room '{normalized}' not found")))?;

    Ok(RoomRecord {
        room_id: row.try_get("room_id")?,
        room_code: row.try_get("room_code")?,
        event_title: row.try_get("event_title")?,
        created_at: row.try_get("created_at")?,
    })
}
