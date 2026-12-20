-- Migration 048 on main is the invitation reminder schema. Do not proceed
-- with a database that recorded a separately deployed draft under version 048.
DO $$
BEGIN
    IF to_regclass('invitation_reminders') IS NULL THEN
        RAISE EXCEPTION 'Migration 048 must be invitation reminders before client portal migration 049';
    END IF;
END $$;

-- An explicitly published, read-only client view of a NEW organization
-- project. Never create ordinary wedding or organization membership.
CREATE TABLE professional_client_portals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    wedding_id uuid NOT NULL UNIQUE REFERENCES professional_organization_weddings(wedding_id) ON DELETE CASCADE,
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
    update_message text NOT NULL DEFAULT '' CHECK (length(update_message) <= 2000),
    contents jsonb NOT NULL CHECK (jsonb_typeof(contents) = 'object'),
    published boolean NOT NULL DEFAULT false,
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE professional_client_portal_invites (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    portal_id uuid NOT NULL REFERENCES professional_client_portals(id) ON DELETE CASCADE,
    email text NOT NULL CHECK (length(email) BETWEEN 3 AND 254 AND email = lower(btrim(email))),
    state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','accepted','revoked')),
    accepted_account_id uuid REFERENCES workspace_accounts(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (portal_id,email),
    CHECK ((state = 'accepted' AND accepted_account_id IS NOT NULL) OR
        (state <> 'accepted' AND accepted_account_id IS NULL))
);
CREATE INDEX professional_client_invite_email ON professional_client_portal_invites (email)
    WHERE state IN ('pending','accepted');
