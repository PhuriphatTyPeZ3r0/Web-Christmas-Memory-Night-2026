pub mod audio;
pub mod auth;
pub mod costume;
pub mod game;
pub mod gifts;
pub mod health;
pub mod memories;
pub mod participants;
pub mod photos;
pub mod scene;
pub mod snapshot;

use axum::{
    http::{header, HeaderName, HeaderValue, Method},
    routing::{get, patch, post},
    Router,
};
use tower_http::{
    cors::{AllowOrigin, CorsLayer},
    services::ServeDir,
    trace::TraceLayer,
};

use crate::{
    state::AppState,
    sync::{replay_events_handler, sse_room_handler, ws_room_handler},
};

pub fn build_router(state: AppState) -> Router {
    let cors = build_cors_layer(&state.config.cors_origins);
    let tv_stage_dir = state.config.tv_stage_dir.clone();
    let assets_baked_dir = state.config.assets_baked_dir.clone();
    let audio_dir = state.config.audio_dir.clone();

    Router::new()
        .route("/health", get(health::health_handler))
        // Auth
        .route("/api/rooms/:code/auth/pin", post(auth::host_pin_auth_handler))
        .route("/api/rooms/:code/auth/join", post(auth::join_room_handler))
        .route("/api/auth/google/start", get(auth::google_start_handler))
        .route("/api/auth/google/callback", get(auth::google_callback_handler))
        .route("/api/auth/logout", post(auth::logout_handler))
        .route("/api/me", get(auth::me_handler))
        .route("/api/me/profile", patch(auth::update_profile_handler))
        .route(
            "/api/rooms/:code/participants/:participant_id",
            patch(participants::update_participant_handler)
                .delete(participants::delete_participant_handler),
        )
        // Snapshot & Realtime Sync / Replay
        .route("/api/rooms/:code/snapshot", get(snapshot::snapshot_handler))
        .route("/api/rooms/:code/events", get(replay_events_handler))
        .route("/api/rooms/:code/stream", get(sse_room_handler))
        .route("/ws/rooms/:code", get(ws_room_handler))
        // Scene Control
        .route("/api/rooms/:code/scene", post(scene::update_scene_handler))
        // Costume Contest
        .route(
            "/api/rooms/:code/costume/entries",
            post(costume::upsert_costume_entry_handler),
        )
        .route(
            "/api/rooms/:code/costume/votes",
            post(costume::submit_costume_vote_handler),
        )
        .route(
            "/api/rooms/:code/costume/reveal",
            post(costume::reveal_costume_handler),
        )
        // Party Games & Wheel
        .route(
            "/api/rooms/:code/game/config",
            post(game::game_config_handler),
        )
        .route(
            "/api/rooms/:code/game/words",
            post(game::submit_game_word_handler),
        )
        .route(
            "/api/rooms/:code/game/next-word",
            post(game::next_game_word_handler),
        )
        .route(
            "/api/rooms/:code/game/wheel/spin",
            post(game::wheel_spin_handler),
        )
        // Photobooth & Consent Gate
        .route("/api/rooms/:code/photos", post(photos::create_photo_handler))
        .route(
            "/api/rooms/:code/photos/:photo_id/consent",
            post(photos::photo_consent_handler),
        )
        // Gift Exchange (Atomic Derangement & Open Lock)
        .route(
            "/api/rooms/:code/gifts/draw-batch",
            post(gifts::draw_gift_batch_handler),
        )
        .route(
            "/api/rooms/:code/gifts/:draw_id/open",
            post(gifts::open_gift_draw_handler),
        )
        // Memory Wall
        .route(
            "/api/rooms/:code/memories",
            post(memories::create_memory_handler),
        )
        .route(
            "/api/rooms/:code/memories/:memory_id/spotlight",
            post(memories::spotlight_memory_handler),
        )
        // Audio Engine Control
        .route(
            "/api/rooms/:code/audio/settings",
            post(audio::update_audio_settings_handler),
        )
        .route(
            "/api/rooms/:code/audio/events",
            post(audio::trigger_audio_event_handler),
        )
        .route(
            "/api/rooms/:code/audio/tracks",
            post(audio::upload_audio_track_handler),
        )
        // Static TV Stage & Baked Assets
        .nest_service("/tv-stage", ServeDir::new(tv_stage_dir))
        .nest_service("/assets-baked", ServeDir::new(assets_baked_dir))
        .nest_service("/audio", ServeDir::new(audio_dir))
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

fn build_cors_layer(origins: &[String]) -> CorsLayer {
    let allow_headers = [
        header::AUTHORIZATION,
        header::CONTENT_TYPE,
        header::ACCEPT,
        HeaderName::from_static("idempotency-key"),
    ];
    let expose_headers = [HeaderName::from_static("x-idempotent-replay")];

    let base = CorsLayer::new()
        .allow_credentials(true)
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers(allow_headers)
        .expose_headers(expose_headers);

    if origins.iter().any(|o| o == "*") {
        return base.allow_origin(AllowOrigin::any());
    }

    let parsed: Vec<HeaderValue> = origins
        .iter()
        .filter_map(|o| HeaderValue::from_str(o).ok())
        .collect();

    if parsed.is_empty() {
        base.allow_origin(AllowOrigin::any())
    } else {
        base.allow_origin(AllowOrigin::list(parsed))
    }
}
