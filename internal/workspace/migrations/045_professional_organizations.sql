-- Ensure migration 044 is the invitation-preview migration on main. A
-- separately deployed old pilot draft also used version 044; do not silently
-- proceed on a database whose recorded version does not match its schema.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_attribute
        WHERE attrelid = 'wedding_invitations'::regclass AND attname = 'preview_slug' AND NOT attisdropped)
        OR NOT EXISTS (SELECT 1 FROM pg_attribute
        WHERE attrelid = 'wedding_invitations'::regclass AND attname = 'preview_expires_at' AND NOT attisdropped) THEN
        RAISE EXCEPTION 'Migration 044 must contain invitation preview columns before professional migration 045';
    END IF;
END $$;

-- Independent professional pilot records. Existing weddings, memberships,
-- passes and invitations are neither altered nor backfilled.
CREATE TABLE professional_organizations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_account_id uuid NOT NULL REFERENCES workspace_accounts(id),
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX professional_organization_owner_name
    ON professional_organizations (owner_account_id, lower(name));

-- A single immutable owner is stored on the organization. Staff membership is
-- separate and never implies membership of an existing wedding.
CREATE TABLE professional_organization_staff (
    organization_id uuid NOT NULL REFERENCES professional_organizations(id) ON DELETE CASCADE,
    account_id uuid NOT NULL REFERENCES workspace_accounts(id) ON DELETE CASCADE,
    joined_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, account_id)
);
CREATE INDEX professional_staff_account ON professional_organization_staff (account_id, organization_id);

CREATE TABLE professional_organization_invites (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES professional_organizations(id) ON DELETE CASCADE,
    email text NOT NULL CHECK (length(email) BETWEEN 3 AND 254 AND email = lower(btrim(email))),
    state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'accepted', 'revoked')),
    created_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    UNIQUE (organization_id, email)
);
CREATE INDEX professional_invite_email ON professional_organization_invites (email) WHERE state = 'pending';
