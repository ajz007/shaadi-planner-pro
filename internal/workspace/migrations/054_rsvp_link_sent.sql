-- When an organizer marks a household's RSVP link as sent. The app cannot see a
-- message leave WhatsApp, so existing links stay unmarked rather than guessed.
ALTER TABLE wedding_rsvp_links ADD COLUMN sent_at timestamptz;
