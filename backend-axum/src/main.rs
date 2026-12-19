use std::net::SocketAddr;

use christmas_memory_night_backend::{
    config::Config,
    db::create_pool,
    routes::build_router,
    state::AppState,
    sync::RoomHub,
};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();

    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "christmas_memory_night_backend=debug,tower_http=info".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = Config::from_env().unwrap_or_else(|err| {
        tracing::error!(error = %err, "Failed to load configuration");
        std::process::exit(1);
    });

    tracing::info!(
        port = config.port,
        tv_stage_dir = %config.tv_stage_dir,
        assets_baked_dir = %config.assets_baked_dir,
        audio_dir = %config.audio_dir,
        "Connecting to Neon PostgreSQL pool (statement_cache_capacity = 0)"
    );

    let pool = create_pool(&config).await.unwrap_or_else(|err| {
        tracing::error!(error = %err, "Failed to connect to PostgreSQL");
        std::process::exit(1);
    });

    let state = AppState {
        pool,
        hub: RoomHub::new(),
        config: config.clone(),
    };

    let app = build_router(state);
    let addr = SocketAddr::from(([0, 0, 0, 0], config.port));
    tracing::info!(%addr, "Christmas Memory Night Axum backend listening");

    let listener = tokio::net::TcpListener::bind(addr).await.unwrap_or_else(|err| {
        tracing::error!(error = %err, %addr, "Failed to bind TCP listener");
        std::process::exit(1);
    });

    axum::serve(listener, app).await.unwrap_or_else(|err| {
        tracing::error!(error = %err, "Server error");
        std::process::exit(1);
    });
}
