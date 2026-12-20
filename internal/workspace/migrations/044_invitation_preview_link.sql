-- Before publishing (and before paying), an organizer can send the family a
-- link to the saved draft, such as /p/aarav-meera-k7q3xm2p, to check it. The
-- page is marked as a preview and the link stops working after a week.
ALTER TABLE wedding_invitations ADD COLUMN preview_slug text UNIQUE;
ALTER TABLE wedding_invitations ADD COLUMN preview_expires_at timestamptz;
ALTER TABLE wedding_invitations ADD CONSTRAINT wedding_invitations_preview_link
    CHECK ((preview_slug IS NULL) = (preview_expires_at IS NULL));
