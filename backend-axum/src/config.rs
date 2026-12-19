use std::env;

#[derive(Debug, Clone)]
pub struct Config {
    pub database_url: String,
    pub port: u16,
    pub cors_origins: Vec<String>,
    pub tv_stage_dir: String,
    pub assets_baked_dir: String,
    pub audio_dir: String,
    pub google_oauth_client_id: String,
    pub google_oauth_client_secret: String,
    pub google_oauth_redirect_uri: String,
    pub host_bootstrap_email: String,
    pub oauth_state_secret: String,
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        let database_url = env::var("DATABASE_URL")
            .map_err(|_| "DATABASE_URL environment variable is required".to_string())?;

        let port = env::var("PORT")
            .ok()
            .and_then(|v| v.parse::<u16>().ok())
            .unwrap_or(8080);

        let cors_raw = env::var("CORS_ORIGIN")
            .unwrap_or_else(|_| "http://localhost:3000".to_string());
        let cors_origins = cors_raw
            .split(',')
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();

        let tv_stage_dir = env::var("TV_STAGE_DIR")
            .unwrap_or_else(|_| "../tv-client/dist".to_string());
        let assets_baked_dir = env::var("ASSETS_BAKED_DIR")
            .unwrap_or_else(|_| "../assets-baked".to_string());
        let audio_dir = env::var("AUDIO_DIR")
            .unwrap_or_else(|_| "../public/audio".to_string());

        let google_oauth_client_id = env::var("GOOGLE_OAUTH_CLIENT_ID").unwrap_or_default();
        let google_oauth_client_secret = env::var("GOOGLE_OAUTH_CLIENT_SECRET").unwrap_or_default();
        let google_oauth_redirect_uri = env::var("GOOGLE_OAUTH_REDIRECT_URI")
            .unwrap_or_else(|_| "http://localhost:8080/api/auth/google/callback".to_string());
        let host_bootstrap_email =
            env::var("HOST_BOOTSTRAP_EMAIL").unwrap_or_else(|_| "phuriphathem@gmail.com".to_string());
        let oauth_state_secret =
            env::var("OAUTH_STATE_SECRET").unwrap_or_else(|_| "change-me-32-bytes".to_string());

        Ok(Self {
            database_url,
            port,
            cors_origins,
            tv_stage_dir,
            assets_baked_dir,
            audio_dir,
            google_oauth_client_id,
            google_oauth_client_secret,
            google_oauth_redirect_uri,
            host_bootstrap_email,
            oauth_state_secret,
        })
    }
}
