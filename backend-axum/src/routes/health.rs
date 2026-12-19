use axum::{extract::State, Json};
use chrono::Utc;
use serde_json::{json, Value};

use crate::{error::AppResult, state::AppState};

/// `GET /health`
pub async fn health_handler(State(state): State<AppState>) -> AppResult<Json<Value>> {
    let ping: i32 = sqlx::query_scalar("SELECT 1")
        .fetch_one(&state.pool)
        .await?;

    Ok(Json(json!({
        "status": "ok",
        "service": "christmas-memory-night-backend",
        "db": if ping == 1 { "connected" } else { "degraded" },
        "timestamp": Utc::now()
    })))
}
