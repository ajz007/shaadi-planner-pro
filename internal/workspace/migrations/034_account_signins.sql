-- Per-account sign-in history for the admin report: when each Google account
-- last signed in, how many times, and on which India-time days. Accounts
-- created before this migration start with no history.
ALTER TABLE workspace_accounts ADD COLUMN last_signin_at timestamptz;
ALTER TABLE workspace_accounts ADD COLUMN signin_count bigint NOT NULL DEFAULT 0 CHECK (signin_count >= 0);

CREATE TABLE workspace_account_signin_days (
    day date NOT NULL,
    account_id uuid NOT NULL REFERENCES workspace_accounts ON DELETE CASCADE,
    PRIMARY KEY (day, account_id)
);
CREATE INDEX workspace_account_signin_days_by_account ON workspace_account_signin_days (account_id);
