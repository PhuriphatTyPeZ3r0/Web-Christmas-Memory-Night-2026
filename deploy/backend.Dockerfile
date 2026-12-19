# Rust/Axum backend + static TV Stage (/tv-stage) + baked assets (/assets-baked)
# Build context: project root
FROM rust:1-bookworm AS build
WORKDIR /src/backend-axum
COPY backend-axum/Cargo.toml backend-axum/Cargo.lock ./
# Pre-fetch and compile dependencies with a stub main so source edits rebuild fast.
RUN mkdir src && echo 'fn main() {}' > src/main.rs && cargo build --release --locked || true
COPY backend-axum/src ./src
# Touch main.rs so cargo rebuilds the real binary even when timestamps collide.
RUN touch src/main.rs && cargo build --release --locked

FROM debian:bookworm-slim AS runtime
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /src/backend-axum/target/release/christmas-memory-night-backend /usr/local/bin/christmas-memory-night-backend
COPY tv-client/dist /app/static/tv-client/dist
COPY assets-baked /app/static/assets-baked
COPY public/audio /app/static/audio
ENV TV_STAGE_DIR=/app/static/tv-client/dist \
    ASSETS_BAKED_DIR=/app/static/assets-baked \
    AUDIO_DIR=/app/static/audio \
    PORT=8080 \
    RUST_LOG=christmas_memory_night_backend=info,tower_http=warn
EXPOSE 8080
CMD ["christmas-memory-night-backend"]
