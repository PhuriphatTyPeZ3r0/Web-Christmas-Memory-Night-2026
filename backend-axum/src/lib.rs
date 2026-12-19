pub mod auth;
pub mod config;
pub mod db;
pub mod error;
pub mod idempotency;
pub mod models;
pub mod routes;
pub mod state;
pub mod sync;

#[cfg(test)]
mod tests {
    use chrono::Utc;
    use uuid::Uuid;

    use crate::{
        auth::{generate_opaque_token, hash_session_token, verify_host_pin, AuthContext},
        error::AppError,
        models::{
            filter_photos_for_snapshot, project_costume_leaderboard, project_gift_box_hint,
            project_gift_draw, validate_memory_submission, AudioSettingsDto, CostumeEntryDto,
            CostumeLeaderboardItem, GameSnapshotDto, GiftBoxDto, PhotoDto, RawGiftDraw, RoomInfo,
            RoomSettingsDto, RoomStateDto, SnapshotResponse,
        },
    };

    const SEEDED_DEV_HOST_PIN_HASH: &str =
        "$argon2id$v=19$m=19456,t=2,p=1$Ce2vWoBdUmVgy6QnJgwfJQ$Nt6uhkg2ApxUEPABbhxOD1PuTz2Zlc5JvDK4fKRA2f0";

    #[test]
    fn test_argon2id_verify_seeded_dev_host_pin() {
        assert!(
            verify_host_pin("2026", SEEDED_DEV_HOST_PIN_HASH),
            "Seeded dev Host PIN '2026' must verify against the Argon2id PHC hash"
        );
        assert!(
            !verify_host_pin("0000", SEEDED_DEV_HOST_PIN_HASH),
            "Wrong PIN '0000' must fail verification"
        );
        assert!(
            !verify_host_pin("", SEEDED_DEV_HOST_PIN_HASH),
            "Blank PIN must fail verification"
        );
        assert!(
            !verify_host_pin("2026", "not-a-valid-phc-hash"),
            "Malformed hash must fail safely without panicking"
        );
    }

    #[test]
    fn test_sha256_opaque_session_token_hashing() {
        let h1 = hash_session_token("xmas-memory-night-opaque-token");
        let h2 = hash_session_token("xmas-memory-night-opaque-token");
        let h3 = hash_session_token("different-token");

        assert_eq!(h1.len(), 64, "SHA-256 hex digest must be 64 characters");
        assert!(
            h1.chars().all(|c| c.is_ascii_hexdigit() && !c.is_ascii_uppercase()),
            "SHA-256 hex digest must be lowercase hex"
        );
        assert_eq!(h1, h2, "SHA-256 hashing must be deterministic");
        assert_ne!(h1, h3, "Different tokens must produce different digests");

        let (raw, digest) = generate_opaque_token();
        assert_eq!(raw.len(), 64, "32-byte raw opaque token must hex-encode to 64 chars");
        assert_eq!(digest.len(), 64, "Token hash must be 64 hex chars");
        assert_eq!(hash_session_token(&raw), digest);
    }

    #[test]
    fn test_snapshot_hides_costume_scores_when_unrevealed() {
        let now = Utc::now();
        let entry_id = Uuid::new_v4();
        let participant_id = Uuid::new_v4();

        let raw_scores = vec![CostumeLeaderboardItem {
            rank: 0,
            entry_id,
            participant_id,
            participant_name: "มิ้นท์".to_string(),
            costume_name: "อาเนีย ฟอร์เจอร์".to_string(),
            image_url: None,
            avg_stars: 5.0,
            total_stars: 15,
            vote_count: 3,
        }];

        // Unrevealed snapshot projection
        let hidden_lb = project_costume_leaderboard(false, raw_scores.clone());
        assert!(hidden_lb.is_none());

        let snapshot = SnapshotResponse {
            room: RoomInfo {
                room_id: Uuid::new_v4(),
                room_code: "XMAS26".to_string(),
                event_title: "คืนแห่งความทรงจำ".to_string(),
                created_at: now,
            },
            state: RoomStateDto {
                current_scene: "costume".to_string(),
                costume_revealed: false,
                active_game: None,
                active_word: None,
                round_seconds: 60,
                timer_end_at: None,
                state_version: 1,
                updated_at: now,
            },
            settings: RoomSettingsDto {
                allow_self_vote: true,
                enable_photobooth_countdown: true,
                enable_gift_hint: false,
                allow_anonymous_memory: false,
                gift_budget_thb: 300,
            },
            participants: vec![],
            costume_entries: vec![CostumeEntryDto {
                entry_id,
                participant_id,
                participant_name: "มิ้นท์".to_string(),
                costume_name: "อาเนีย ฟอร์เจอร์".to_string(),
                asset_id: None,
                image_url: None,
                submitted_at: now,
                vote_count: 3,
            }],
            costume_voted_ids: vec![],
            costume_leaderboard: hidden_lb,
            game: GameSnapshotDto {
                active_game: None,
                active_word: None,
                round_seconds: 60,
                timer_end_at: None,
                words: vec![],
                penalties: vec![],
                recent_rounds: vec![],
            },
            photos: vec![],
            gift_boxes: vec![GiftBoxDto {
                box_id: Uuid::new_v4(),
                box_number: 1,
                giver_id: participant_id,
                giver_name: "มิ้นท์".to_string(),
                hint_text: project_gift_box_hint(false, Some("Secret hint".to_string())),
            }],
            gift_batch: None,
            memories: vec![],
            audio_settings: AudioSettingsDto {
                bgm_volume: 0.7,
                sfx_volume: 0.9,
                audio_owner: "tv".to_string(),
                updated_at: now,
            },
            audio_tracks: vec![],
            scene_bgm_map: vec![],
            latest_event_seq: 1,
        };

        let serialized = serde_json::to_string(&snapshot).expect("Snapshot must serialize");
        assert!(
            !serialized.contains("avg_stars") && !serialized.contains("total_stars"),
            "Unrevealed snapshot JSON must never leak costume star scores"
        );
        assert!(
            !serialized.contains("Secret hint"),
            "Gift hints must be suppressed when enable_gift_hint is false"
        );

        // Revealed projection returns ranked leaderboard
        let revealed_lb = project_costume_leaderboard(true, raw_scores).expect("Must reveal leaderboard");
        assert_eq!(revealed_lb.len(), 1);
        assert_eq!(revealed_lb[0].rank, 1);
        assert_eq!(revealed_lb[0].total_stars, 15);
    }

    #[test]
    fn test_photo_consent_gate_excludes_private_from_tv_and_others() {
        let now = Utc::now();
        let alice = Uuid::new_v4();
        let bob = Uuid::new_v4();

        let photos = vec![
            PhotoDto {
                photo_id: Uuid::new_v4(),
                uploader_id: alice,
                uploader_name: "Alice".to_string(),
                asset_id: None,
                mode: "single".to_string(),
                show_on_tv: true,
                object_url: Some("/tv-ok.webp".to_string()),
                thumb_url: None,
                created_at: now,
            },
            PhotoDto {
                photo_id: Uuid::new_v4(),
                uploader_id: alice,
                uploader_name: "Alice".to_string(),
                asset_id: None,
                mode: "4cut".to_string(),
                show_on_tv: false,
                object_url: Some("/alice-private.webp".to_string()),
                thumb_url: None,
                created_at: now,
            },
            PhotoDto {
                photo_id: Uuid::new_v4(),
                uploader_id: bob,
                uploader_name: "Bob".to_string(),
                asset_id: None,
                mode: "single".to_string(),
                show_on_tv: false,
                object_url: Some("/bob-private.webp".to_string()),
                thumb_url: None,
                created_at: now,
            },
        ];

        // TV / unauthenticated view: strictly show_on_tv == true
        let tv_view = filter_photos_for_snapshot(photos.clone(), false, None);
        assert_eq!(tv_view.len(), 1);
        assert!(tv_view.iter().all(|p| p.show_on_tv));

        // Even if unauthenticated asks for include_own_private, strictly show_on_tv == true
        let unauth_private = filter_photos_for_snapshot(photos.clone(), true, None);
        assert_eq!(unauth_private.len(), 1);

        // Authenticated Alice requesting own private uploads gets TV-consented + Alice's own private ONLY (never Bob's)
        let alice_view = filter_photos_for_snapshot(photos, true, Some(alice));
        assert_eq!(alice_view.len(), 2);
        assert!(alice_view
            .iter()
            .all(|p| p.show_on_tv || p.uploader_id == alice));
    }

    #[test]
    fn test_gift_draw_hides_receiver_until_opened() {
        let now = Utc::now();
        let raw_pending = RawGiftDraw {
            draw_id: Uuid::new_v4(),
            box_id: Uuid::new_v4(),
            box_number: 3,
            open_order: 1,
            reveal_state: "pending".to_string(),
            opened_at: None,
            giver_id: Uuid::new_v4(),
            giver_name: "อาร์ม".to_string(),
            receiver_id: Uuid::new_v4(),
            receiver_name: "มิ้นท์".to_string(),
        };

        let pending_dto = project_gift_draw(raw_pending.clone());
        assert!(pending_dto.receiver_id.is_none());
        assert!(pending_dto.receiver_name.is_none());
        assert!(pending_dto.giver_id.is_none());

        let mut raw_opened = raw_pending;
        raw_opened.reveal_state = "opened".to_string();
        raw_opened.opened_at = Some(now);
        let opened_dto = project_gift_draw(raw_opened);
        assert!(opened_dto.receiver_id.is_some());
        assert_eq!(opened_dto.receiver_name.as_deref(), Some("มิ้นท์"));
        assert_eq!(opened_dto.giver_name.as_deref(), Some("อาร์ม"));
    }

    #[test]
    fn test_memory_submission_rejects_anonymous_and_blank() {
        let anon_err = validate_memory_submission("ขอบคุณทุกคน", Some(true), false);
        assert!(matches!(anon_err, Err(AppError::BadRequest(_))));

        let blank_err = validate_memory_submission("   \n\t  ", Some(false), false);
        assert!(matches!(blank_err, Err(AppError::BadRequest(_))));

        let valid = validate_memory_submission("  คืนนี้สนุกมาก!  ", Some(false), false)
            .expect("Named non-empty memory must pass");
        assert_eq!(valid, "คืนนี้สนุกมาก!");
    }

    #[test]
    fn test_rbac_guards_enforce_role_and_scope() {
        let pid = Uuid::new_v4();
        let host_ctx = AuthContext {
            session_id: Uuid::new_v4(),
            room_id: Uuid::new_v4(),
            room_code: "XMAS26".to_string(),
            membership_id: Uuid::new_v4(),
            participant_id: Some(pid),
            role: "host".to_string(),
            scope: "host".to_string(),
        };
        assert!(host_ctx.require_host().is_ok());
        assert_eq!(host_ctx.require_player_or_host().unwrap(), pid);
        assert!(host_ctx.require_tv_or_host().is_ok());

        // Host membership joined via /auth/join (play scope only) MUST NOT pass require_host
        let downgraded_host = AuthContext {
            scope: "play".to_string(),
            ..host_ctx.clone()
        };
        assert!(matches!(
            downgraded_host.require_host(),
            Err(AppError::Forbidden(_))
        ));
        assert!(downgraded_host.require_player_or_host().is_ok());

        let tv_ctx = AuthContext {
            participant_id: None,
            role: "tv_stage".to_string(),
            scope: "tv".to_string(),
            ..host_ctx
        };
        assert!(matches!(tv_ctx.require_host(), Err(AppError::Forbidden(_))));
        assert!(matches!(
            tv_ctx.require_player_or_host(),
            Err(AppError::Forbidden(_))
        ));
        assert!(tv_ctx.require_tv_or_host().is_ok());
    }
}
