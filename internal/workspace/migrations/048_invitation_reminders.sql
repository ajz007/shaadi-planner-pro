-- One reminder email about an unfinished, unpaid invitation, for an organizer
-- who ticked the box in the studio. sent_at is set before sending, so a crash
-- or a lost answer can cost the reminder but never send a second one.
CREATE TABLE invitation_reminders (
    wedding_id uuid NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
    account_id uuid NOT NULL REFERENCES workspace_accounts(id) ON DELETE CASCADE,
    asked_at timestamptz NOT NULL DEFAULT now(),
    attempts integer NOT NULL DEFAULT 0,
    next_try_at timestamptz,
    sent_at timestamptz,
    returned_at timestamptz,
    -- For the link in the email that stops reminders. Only its hash is kept.
    stop_hash bytea UNIQUE,
    PRIMARY KEY (wedding_id, account_id)
);
CREATE INDEX invitation_reminders_account ON invitation_reminders (account_id);
