use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoomInfo {
    pub room_id: Uuid,
    pub room_code: String,
    pub event_title: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoomStateDto {
    pub current_scene: String,
    pub costume_revealed: bool,
    pub active_game: Option<String>,
    pub active_word: Option<String>,
    pub round_seconds: i32,
    pub timer_end_at: Option<DateTime<Utc>>,
    pub state_version: i64,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoomSettingsDto {
    pub allow_self_vote: bool,
    pub enable_photobooth_countdown: bool,
    pub enable_gift_hint: bool,
    pub allow_anonymous_memory: bool,
    pub gift_budget_thb: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParticipantDto {
    pub participant_id: Uuid,
    pub display_name: String,
    pub avatar_url: Option<String>,
    pub role: String,
    pub joined_at: DateTime<Utc>,
}

/// Public costume entry card — intentionally excludes star scores so scores are never leaked.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CostumeEntryDto {
    pub entry_id: Uuid,
    pub participant_id: Uuid,
    pub participant_name: String,
    pub costume_name: String,
    pub asset_id: Option<Uuid>,
    pub image_url: Option<String>,
    pub submitted_at: DateTime<Utc>,
    pub vote_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CostumeLeaderboardItem {
    pub rank: usize,
    pub entry_id: Uuid,
    pub participant_id: Uuid,
    pub participant_name: String,
    pub costume_name: String,
    pub image_url: Option<String>,
    pub avg_stars: f64,
    pub total_stars: i64,
    pub vote_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameWordDto {
    pub word_id: Uuid,
    pub game_type: String,
    pub category: String,
    pub word_text: String,
    pub is_custom: bool,
    pub submitted_by: Option<Uuid>,
    pub is_used: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PenaltyDto {
    pub penalty_id: Uuid,
    pub title: String,
    pub slice_color: String,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameRoundDto {
    pub round_id: Uuid,
    pub game_type: String,
    pub word_id: Option<Uuid>,
    pub penalty_id: Option<Uuid>,
    pub duration_sec: Option<i32>,
    pub played_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GameSnapshotDto {
    pub active_game: Option<String>,
    pub active_word: Option<String>,
    pub round_seconds: i32,
    pub timer_end_at: Option<DateTime<Utc>>,
    pub words: Vec<GameWordDto>,
    pub penalties: Vec<PenaltyDto>,
    pub recent_rounds: Vec<GameRoundDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PhotoDto {
    pub photo_id: Uuid,
    pub uploader_id: Uuid,
    pub uploader_name: String,
    pub asset_id: Option<Uuid>,
    pub mode: String,
    pub show_on_tv: bool,
    pub object_url: Option<String>,
    pub thumb_url: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GiftBoxDto {
    pub box_id: Uuid,
    pub box_number: i32,
    pub giver_id: Uuid,
    pub giver_name: String,
    pub hint_text: Option<String>,
}

#[derive(Debug, Clone)]
pub struct RawGiftDraw {
    pub draw_id: Uuid,
    pub box_id: Uuid,
    pub box_number: i32,
    pub open_order: i32,
    pub reveal_state: String,
    pub opened_at: Option<DateTime<Utc>>,
    pub giver_id: Uuid,
    pub giver_name: String,
    pub receiver_id: Uuid,
    pub receiver_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GiftDrawDto {
    pub draw_id: Uuid,
    pub box_id: Uuid,
    pub box_number: i32,
    pub open_order: i32,
    pub reveal_state: String,
    pub opened_at: Option<DateTime<Utc>>,
    pub giver_id: Option<Uuid>,
    pub giver_name: Option<String>,
    pub receiver_id: Option<Uuid>,
    pub receiver_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GiftBatchDto {
    pub batch_id: Uuid,
    pub is_active: bool,
    pub created_at: DateTime<Utc>,
    pub draws: Vec<GiftDrawDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemoryAttachmentDto {
    pub photo_id: Uuid,
    pub object_url: Option<String>,
    pub thumb_url: Option<String>,
    pub sort_order: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MemoryDto {
    pub memory_id: Uuid,
    pub author_id: Uuid,
    pub author_name: String,
    pub author_avatar_url: Option<String>,
    pub message: String,
    pub is_shown: bool,
    pub display_order: i32,
    pub shown_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub attachments: Vec<MemoryAttachmentDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioSettingsDto {
    pub bgm_volume: f64,
    pub sfx_volume: f64,
    pub audio_owner: String,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioTrackDto {
    pub track_id: Uuid,
    pub title: String,
    pub track_type: String,
    pub file_url: String,
    pub duration_sec: Option<i32>,
    pub is_custom: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SceneBgmMapDto {
    pub scene_id: String,
    pub track_id: Uuid,
    pub play_order: i32,
    pub is_loop: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SnapshotResponse {
    pub room: RoomInfo,
    pub state: RoomStateDto,
    pub settings: RoomSettingsDto,
    pub participants: Vec<ParticipantDto>,
    pub costume_entries: Vec<CostumeEntryDto>,
    pub costume_voted_ids: Vec<Uuid>,
    pub costume_leaderboard: Option<Vec<CostumeLeaderboardItem>>,
    pub game: GameSnapshotDto,
    pub photos: Vec<PhotoDto>,
    pub gift_boxes: Vec<GiftBoxDto>,
    pub gift_batch: Option<GiftBatchDto>,
    pub memories: Vec<MemoryDto>,
    pub audio_settings: AudioSettingsDto,
    pub audio_tracks: Vec<AudioTrackDto>,
    pub scene_bgm_map: Vec<SceneBgmMapDto>,
    pub latest_event_seq: i64,
}

/// Hard Gate 1: Costume leaderboard MUST be hidden (`None`) whenever `costume_revealed == false`.
pub fn project_costume_leaderboard(
    costume_revealed: bool,
    mut leaderboard: Vec<CostumeLeaderboardItem>,
) -> Option<Vec<CostumeLeaderboardItem>> {
    if !costume_revealed {
        return None;
    }
    leaderboard.sort_by(|a, b| {
        b.avg_stars
            .partial_cmp(&a.avg_stars)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| b.total_stars.cmp(&a.total_stars))
            .then_with(|| b.vote_count.cmp(&a.vote_count))
    });
    for (idx, item) in leaderboard.iter_mut().enumerate() {
        item.rank = idx + 1;
    }
    Some(leaderboard)
}

/// Hard Gate 2: Photos strictly require `show_on_tv == true` for TV/Archive/unauthenticated callers.
/// Only an authenticated caller explicitly requesting own private uploads receives their own `show_on_tv == false` photos.
pub fn filter_photos_for_snapshot(
    photos: Vec<PhotoDto>,
    include_own_private: bool,
    caller_participant_id: Option<Uuid>,
) -> Vec<PhotoDto> {
    photos
        .into_iter()
        .filter(|p| {
            if p.show_on_tv {
                true
            } else if include_own_private {
                caller_participant_id == Some(p.uploader_id)
            } else {
                false
            }
        })
        .collect()
}

/// Hard Gate 3: Gift hint is suppressed when `enable_gift_hint == false`.
pub fn project_gift_box_hint(enable_gift_hint: bool, hint_text: Option<String>) -> Option<String> {
    if enable_gift_hint {
        hint_text
    } else {
        None
    }
}

/// Hard Gate 4: Gift draw receiver (and pairing identities) stay hidden until `reveal_state == "opened"`.
pub fn project_gift_draw(raw: RawGiftDraw) -> GiftDrawDto {
    let is_opened = raw.reveal_state == "opened";
    GiftDrawDto {
        draw_id: raw.draw_id,
        box_id: raw.box_id,
        box_number: raw.box_number,
        open_order: raw.open_order,
        reveal_state: raw.reveal_state,
        opened_at: if is_opened { raw.opened_at } else { None },
        giver_id: if is_opened { Some(raw.giver_id) } else { None },
        giver_name: if is_opened {
            Some(raw.giver_name)
        } else {
            None
        },
        receiver_id: if is_opened {
            Some(raw.receiver_id)
        } else {
            None
        },
        receiver_name: if is_opened {
            Some(raw.receiver_name)
        } else {
            None
        },
    }
}

/// Hard Gate 5: Memories require a non-blank message and MUST reject anonymous submissions when `allow_anonymous_memory == false`.
pub fn validate_memory_submission(
    message: &str,
    anonymous: Option<bool>,
    allow_anonymous_memory: bool,
) -> AppResult<String> {
    if anonymous == Some(true) && !allow_anonymous_memory {
        return Err(AppError::bad_request(
            "Anonymous memories are disabled for this room; author identity is required",
        ));
    }

    let trimmed = message.trim();
    if trimmed.is_empty() {
        return Err(AppError::bad_request("Memory message cannot be empty"));
    }
    if trimmed.chars().count() > 2000 {
        return Err(AppError::bad_request(
            "Memory message exceeds 2000 characters",
        ));
    }

    Ok(trimmed.to_string())
}
