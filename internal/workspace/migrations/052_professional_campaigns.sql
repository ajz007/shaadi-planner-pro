-- Optional first-party campaign attribution for the first observed professional visit.
-- No ad click IDs, account email, client, wedding, or free-form URL data.
CREATE TABLE professional_campaign_attribution (
    account_id uuid PRIMARY KEY REFERENCES workspace_accounts(id) ON DELETE CASCADE,
    source text NOT NULL CHECK (source ~ '^[A-Za-z0-9_.-]{1,80}$'),
    medium text NOT NULL DEFAULT '' CHECK (medium ~ '^[A-Za-z0-9_.-]{0,80}$'),
    campaign text NOT NULL DEFAULT '' CHECK (campaign ~ '^[A-Za-z0-9_.-]{0,80}$'),
    recorded_at timestamptz NOT NULL DEFAULT now()
);
