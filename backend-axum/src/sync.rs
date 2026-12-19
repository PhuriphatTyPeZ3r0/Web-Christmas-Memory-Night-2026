use std::{collections::HashMap, convert::Infallible, sync::Arc, time::Duration};

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path, Query, State,
    },
    response::{
        sse::{Event as SseEvent, KeepAlive, Sse},
        IntoResponse, Response,
    },
    Json,
};
use chrono::{DateTime, Utc};
use futures_util::{stream, Stream, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::{PgPool, Postgres, Row, Transaction};
use tokio::sync::{broadcast, RwLock};
use tokio_stream::wrappers::BroadcastStream;
use uuid::Uuid;

use crate::{
    db::resolve_room,
    error::{AppError, AppResult},
    state::AppState,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoomEventEnvelope {
    pub event_seq: i64,
    pub event_type: String,
    pub room_code: String,
    pub created_at: DateTime<Utc>,
    pub payload: Value,
}

#[derive(Clone, Default)]
pub struct RoomHub {
    channels: Arc<RwLock<HashMap<String, broadcast::Sender<RoomEventEnvelope>>>>,
}

impl RoomHub {
    pub fn new() -> Self {
        Self {
            channels: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    pub async fn subscribe(&self, room_code: &str) -> broadcast::Receiver<RoomEventEnvelope> {
        let key = room_code.to_ascii_uppercase();
        {
            let guard = self.channels.read().await;
            if let Some(tx) = guard.get(&key) {
                return tx.subscribe();
            }
        }
        let mut guard = self.channels.write().await;
        let tx = guard
            .entry(key)
            .or_insert_with(|| broadcast::channel::<RoomEventEnvelope>(256).0);
        tx.subscribe()
    }

    pub async fn publish(&self, envelope: RoomEventEnvelope) {
        let key = envelope.room_code.to_ascii_uppercase();
        let guard = self.channels.read().await;
        if let Some(tx) = guard.get(&key) {
            let _ = tx.send(envelope);
        }
    }

    pub async fn publish_many(&self, envelopes: Vec<RoomEventEnvelope>) {
        for env in envelopes {
            self.publish(env).await;
        }
    }
}

/// Persists a room event inside the active transaction; DB trigger `trg_room_events_seq`
/// atomically allocates the monotonic `event_seq` per `room_id`.
pub async fn insert_room_event(
    tx: &mut Transaction<'_, Postgres>,
    room_id: Uuid,
    room_code: &str,
    actor_membership_id: Option<Uuid>,
    event_type: &str,
    payload: Value,
) -> AppResult<RoomEventEnvelope> {
    let row = sqlx::query(
        r#"
        INSERT INTO tbl_room_events (room_id, event_type, actor_membership_id, payload_json)
        VALUES ($1, $2, $3, $4)
        RETURNING event_seq, event_type, payload_json, created_at
        "#,
    )
    .bind(room_id)
    .bind(event_type)
    .bind(actor_membership_id)
    .bind(&payload)
    .fetch_one(&mut **tx)
    .await?;

    Ok(RoomEventEnvelope {
        event_seq: row.try_get("event_seq")?,
        event_type: row.try_get("event_type")?,
        room_code: room_code.to_string(),
        created_at: row.try_get("created_at")?,
        payload: row.try_get("payload_json")?,
    })
}

pub async fn latest_event_seq(pool: &PgPool, room_id: Uuid) -> AppResult<i64> {
    let seq: i64 = sqlx::query_scalar(
        "SELECT COALESCE(MAX(event_seq), 0)::bigint FROM tbl_room_events WHERE room_id = $1",
    )
    .bind(room_id)
    .fetch_one(pool)
    .await?;
    Ok(seq)
}

#[derive(Debug, Deserialize)]
pub struct ReplayQuery {
    #[serde(default)]
    pub after_seq: i64,
    pub limit: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct ReplayResponse {
    pub room_code: String,
    pub after_seq: i64,
    pub latest_event_seq: i64,
    pub events: Vec<RoomEventEnvelope>,
}

/// `GET /api/rooms/:code/events?after_seq=<n>`
pub async fn replay_events_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
    Query(query): Query<ReplayQuery>,
) -> AppResult<Json<ReplayResponse>> {
    if query.after_seq < 0 {
        return Err(AppError::bad_request("after_seq must be >= 0"));
    }
    let room = resolve_room(&state.pool, &code).await?;
    let limit = query.limit.unwrap_or(500).clamp(1, 1000);

    let rows = sqlx::query(
        r#"
        SELECT event_seq, event_type, payload_json, created_at
          FROM tbl_room_events
         WHERE room_id = $1
           AND event_seq > $2
         ORDER BY event_seq ASC
         LIMIT $3
        "#,
    )
    .bind(room.room_id)
    .bind(query.after_seq)
    .bind(limit)
    .fetch_all(&state.pool)
    .await?;

    let mut events = Vec::with_capacity(rows.len());
    for row in rows {
        events.push(RoomEventEnvelope {
            event_seq: row.try_get("event_seq")?,
            event_type: row.try_get("event_type")?,
            room_code: room.room_code.clone(),
            created_at: row.try_get("created_at")?,
            payload: row.try_get("payload_json")?,
        });
    }

    let latest_seq = latest_event_seq(&state.pool, room.room_id).await?;

    Ok(Json(ReplayResponse {
        room_code: room.room_code,
        after_seq: query.after_seq,
        latest_event_seq: latest_seq,
        events,
    }))
}

/// `GET /ws/rooms/:code`
pub async fn ws_room_handler(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
    Path(code): Path<String>,
) -> AppResult<Response> {
    let room = resolve_room(&state.pool, &code).await?;
    let rx = state.hub.subscribe(&room.room_code).await;
    let latest_seq = latest_event_seq(&state.pool, room.room_id).await?;

    Ok(ws
        .on_upgrade(move |socket| handle_ws_connection(socket, room.room_code, latest_seq, rx))
        .into_response())
}

async fn handle_ws_connection(
    mut socket: WebSocket,
    room_code: String,
    latest_seq: i64,
    mut rx: broadcast::Receiver<RoomEventEnvelope>,
) {
    let hello = json!({
        "event_seq": latest_seq,
        "event_type": "hello",
        "room_code": room_code,
        "created_at": Utc::now(),
        "payload": {
            "latest_event_seq": latest_seq
        }
    });

    if socket.send(Message::Text(hello.to_string())).await.is_err() {
        return;
    }

    let mut keepalive = tokio::time::interval(Duration::from_secs(25));
    keepalive.tick().await; // skip immediate tick

    loop {
        tokio::select! {
            recv = rx.recv() => {
                match recv {
                    Ok(envelope) => {
                        if let Ok(text) = serde_json::to_string(&envelope) {
                            if socket.send(Message::Text(text)).await.is_err() {
                                break;
                            }
                        }
                    }
                    Err(broadcast::error::RecvError::Lagged(skipped)) => {
                        let warn_msg = json!({
                            "event_seq": 0,
                            "event_type": "resync_required",
                            "room_code": room_code,
                            "created_at": Utc::now(),
                            "payload": { "skipped": skipped }
                        });
                        if socket.send(Message::Text(warn_msg.to_string())).await.is_err() {
                            break;
                        }
                    }
                    Err(broadcast::error::RecvError::Closed) => break,
                }
            }
            _ = keepalive.tick() => {
                if socket.send(Message::Ping(Vec::new())).await.is_err() {
                    break;
                }
            }
            incoming = socket.recv() => {
                match incoming {
                    Some(Ok(Message::Ping(payload))) => {
                        if socket.send(Message::Pong(payload)).await.is_err() {
                            break;
                        }
                    }
                    Some(Ok(Message::Text(text))) => {
                        if text.trim().eq_ignore_ascii_case("ping") {
                            let pong = json!({
                                "event_seq": 0,
                                "event_type": "pong",
                                "room_code": room_code,
                                "created_at": Utc::now(),
                                "payload": {}
                            });
                            if socket.send(Message::Text(pong.to_string())).await.is_err() {
                                break;
                            }
                        }
                    }
                    Some(Ok(Message::Close(_))) | None => break,
                    Some(Ok(_)) => {}
                    Some(Err(_)) => break,
                }
            }
        }
    }
}

/// `GET /api/rooms/:code/stream` (SSE)
pub async fn sse_room_handler(
    State(state): State<AppState>,
    Path(code): Path<String>,
) -> AppResult<Sse<impl Stream<Item = Result<SseEvent, Infallible>>>> {
    let room = resolve_room(&state.pool, &code).await?;
    let rx = state.hub.subscribe(&room.room_code).await;
    let latest_seq = latest_event_seq(&state.pool, room.room_id).await?;

    let hello_env = RoomEventEnvelope {
        event_seq: latest_seq,
        event_type: "hello".to_string(),
        room_code: room.room_code.clone(),
        created_at: Utc::now(),
        payload: json!({ "latest_event_seq": latest_seq }),
    };
    let hello_event = SseEvent::default()
        .id(latest_seq.to_string())
        .event("hello")
        .json_data(&hello_env)
        .unwrap_or_else(|_| SseEvent::default().event("hello").data("{}"));

    let initial = stream::once(async move { Ok::<SseEvent, Infallible>(hello_event) });
    let room_code_for_lag = room.room_code.clone();

    let live = BroadcastStream::new(rx).filter_map(move |item| {
        let rc = room_code_for_lag.clone();
        async move {
            match item {
                Ok(envelope) => {
                    let ev = SseEvent::default()
                        .id(envelope.event_seq.to_string())
                        .event(envelope.event_type.clone())
                        .json_data(&envelope)
                        .ok()?;
                    Some(Ok::<SseEvent, Infallible>(ev))
                }
                Err(_) => {
                    let ev = SseEvent::default()
                        .event("resync_required")
                        .json_data(json!({ "room_code": rc }))
                        .ok()?;
                    Some(Ok::<SseEvent, Infallible>(ev))
                }
            }
        }
    });

    Ok(Sse::new(initial.chain(live)).keep_alive(KeepAlive::default()))
}
