use axum::{
    http::{header::HeaderName, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde_json::{json, Value};
use sqlx::{PgPool, Postgres, Row, Transaction};
use uuid::Uuid;

use crate::error::{AppError, AppResult};

pub const IDEMPOTENCY_KEY_HEADER: &str = "idempotency-key";
pub const IDEMPOTENT_REPLAY_HEADER: &str = "x-idempotent-replay";

pub enum AuditInsertError {
    DuplicateIdempotencyKey,
    App(AppError),
}

/// Extracts and validates an optional `Idempotency-Key` header (<= 128 chars).
pub fn extract_idempotency_key(headers: &HeaderMap) -> AppResult<Option<String>> {
    let Some(raw) = headers.get(IDEMPOTENCY_KEY_HEADER) else {
        return Ok(None);
    };
    let val = raw
        .to_str()
        .map_err(|_| AppError::bad_request("Idempotency-Key header must be valid ASCII/UTF-8"))?
        .trim();
    if val.is_empty() {
        return Ok(None);
    }
    if val.len() > 128 {
        return Err(AppError::bad_request(
            "Idempotency-Key header exceeds maximum length of 128 characters",
        ));
    }
    Ok(Some(val.to_string()))
}

/// Looks up an existing idempotent response stored in `tbl_audit_logs.metadata_json->'response'`.
pub async fn fetch_idempotent_response(
    pool: &PgPool,
    room_id: Uuid,
    idempotency_key: Option<&str>,
) -> AppResult<Option<Value>> {
    let Some(key) = idempotency_key else {
        return Ok(None);
    };

    let row = sqlx::query(
        r#"
        SELECT metadata_json->'response' AS response
          FROM tbl_audit_logs
         WHERE room_id = $1
           AND idempotency_key = $2
        "#,
    )
    .bind(room_id)
    .bind(key)
    .fetch_optional(pool)
    .await?;

    if let Some(row) = row {
        let resp: Option<Value> = row.try_get("response")?;
        if let Some(val) = resp {
            if !val.is_null() {
                return Ok(Some(val));
            }
        }
        return Ok(Some(json!({ "ok": true, "replayed": true })));
    }

    Ok(None)
}

/// Inserts an audit record with stored response payload inside the mutation transaction.
/// Detects unique violation on `uq_audit_idempotency` for concurrent replay safety.
pub async fn record_audit_in_tx(
    tx: &mut Transaction<'_, Postgres>,
    room_id: Uuid,
    actor_membership_id: Option<Uuid>,
    action: &str,
    idempotency_key: Option<&str>,
    target_ref: Option<&str>,
    response_body: &Value,
) -> Result<(), AuditInsertError> {
    let metadata = json!({
        "response": response_body,
    });

    let res = sqlx::query(
        r#"
        INSERT INTO tbl_audit_logs (
            room_id,
            actor_membership_id,
            action,
            idempotency_key,
            target_ref,
            metadata_json
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        "#,
    )
    .bind(room_id)
    .bind(actor_membership_id)
    .bind(action)
    .bind(idempotency_key)
    .bind(target_ref)
    .bind(metadata)
    .execute(&mut **tx)
    .await;

    match res {
        Ok(_) => Ok(()),
        Err(sqlx::Error::Database(db_err))
            if db_err.code().as_deref() == Some("23505")
                && (db_err.constraint() == Some("uq_audit_idempotency")
                    || db_err.message().contains("uq_audit_idempotency")) =>
        {
            Err(AuditInsertError::DuplicateIdempotencyKey)
        }
        Err(e) => Err(AuditInsertError::App(AppError::from(e))),
    }
}

/// Finalizes a mutation transaction with idempotent audit logging and concurrent-replay fallback.
/// Returns `(Response, bool)` where the bool indicates whether this was a fresh commit (true)
/// vs a concurrent idempotent replay (false — caller must NOT broadcast events).
pub async fn commit_with_idempotency(
    pool: &PgPool,
    mut tx: Transaction<'_, Postgres>,
    room_id: Uuid,
    actor_membership_id: Option<Uuid>,
    action: &str,
    idempotency_key: Option<&str>,
    target_ref: Option<&str>,
    response_body: Value,
) -> AppResult<(Response, bool)> {
    match record_audit_in_tx(
        &mut tx,
        room_id,
        actor_membership_id,
        action,
        idempotency_key,
        target_ref,
        &response_body,
    )
    .await
    {
        Ok(()) => {
            tx.commit().await?;
            Ok((json_ok_response(response_body), true))
        }
        Err(AuditInsertError::DuplicateIdempotencyKey) => {
            let _ = tx.rollback().await;
            if let Some(stored) = fetch_idempotent_response(pool, room_id, idempotency_key).await? {
                Ok((idempotent_replay_response(stored), false))
            } else {
                Err(AppError::conflict(
                    "Concurrent request with identical Idempotency-Key in progress",
                ))
            }
        }
        Err(AuditInsertError::App(err)) => {
            let _ = tx.rollback().await;
            Err(err)
        }
    }
}

pub fn json_ok_response(body: Value) -> Response {
    (StatusCode::OK, Json(body)).into_response()
}

pub fn idempotent_replay_response(body: Value) -> Response {
    let mut resp = (StatusCode::OK, Json(body)).into_response();
    resp.headers_mut().insert(
        HeaderName::from_static(IDEMPOTENT_REPLAY_HEADER),
        HeaderValue::from_static("true"),
    );
    resp
}
