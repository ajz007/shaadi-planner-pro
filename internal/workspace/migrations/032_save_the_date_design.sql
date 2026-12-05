-- A wedding may give its save-the-date video a different design from the
-- invitation, so guests don't get the same film twice. NULL means the
-- invitation's design. Holds {"templateId": ..., "templateVersion": ...}.
ALTER TABLE wedding_invitations ADD COLUMN save_the_date_design jsonb;

-- What each video was made from: the design, and a hash of everything the
-- render drew, so asking again with nothing changed returns the same file.
ALTER TABLE wedding_videos ADD COLUMN template_id text, ADD COLUMN snapshot_hash text;

-- Every render request, for the paid weddings' fair-use limit per day.
CREATE TABLE wedding_video_renders (
    wedding_id uuid NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
    kind text NOT NULL,
    requested_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX wedding_video_renders_recent ON wedding_video_renders (wedding_id, requested_at);
