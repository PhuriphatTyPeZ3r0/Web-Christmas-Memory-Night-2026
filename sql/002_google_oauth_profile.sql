-- Minimal migration: add Google OAuth + user profile fields to tbl_participants
-- Safe to run multiple times (ADD COLUMN IF NOT EXISTS).

ALTER TABLE tbl_participants
    ADD COLUMN IF NOT EXISTS google_sub TEXT,
    ADD COLUMN IF NOT EXISTS email TEXT,
    ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS pronouns_or_tag VARCHAR(60),
    ADD COLUMN IF NOT EXISTS costume_title VARCHAR(120),
    ADD COLUMN IF NOT EXISTS gift_box_number INTEGER,
    ADD COLUMN IF NOT EXISTS default_show_on_tv BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS audio_pref_muted BOOLEAN NOT NULL DEFAULT FALSE;

-- Unique email for verified OAuth users; allow NULL for legacy/dev rows.
CREATE UNIQUE INDEX IF NOT EXISTS ux_participants_email
    ON tbl_participants (email)
    WHERE email IS NOT NULL;
