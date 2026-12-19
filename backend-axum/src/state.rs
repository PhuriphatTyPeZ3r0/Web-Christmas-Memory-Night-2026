use sqlx::PgPool;

use crate::{config::Config, sync::RoomHub};

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub hub: RoomHub,
    pub config: Config,
}
