-- RSVP messages sent from the business's WhatsApp number (workspace_whatsapp.go).
-- kind 'invite' and 'reminder' start a chat and need the organizer's word that the
-- guest agreed; the others answer something a guest just did. link_hash ties a
-- message to the version of the link it was made for, as in
-- wedding_rsvp_link_addresses. A guest's own words are never stored.
CREATE TABLE whatsapp_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    wedding_id uuid REFERENCES weddings(id) ON DELETE CASCADE,
    link_id uuid,
    link_hash bytea,
    phone text NOT NULL CHECK (phone ~ '^[0-9]{8,15}$'),
    recipient text NOT NULL DEFAULT '',
    kind text NOT NULL CHECK (kind IN ('invite', 'reminder', 'saved', 'choose', 'help', 'ended', 'stopped', 'started')),
    sequence smallint NOT NULL DEFAULT 0 CHECK (sequence BETWEEN 0 AND 2),
    status text NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'sending', 'unknown', 'sent', 'delivered', 'read', 'failed', 'cancelled')),
    problem text NOT NULL DEFAULT '',
    provider_id text UNIQUE,
    attempts smallint NOT NULL DEFAULT 0,
    next_try_at timestamptz NOT NULL DEFAULT now(),
    claimed_at timestamptz,
    sent_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    -- On an invite: send up to two reminders while the household hasn't replied.
    remind boolean NOT NULL DEFAULT false,
    consent_by uuid REFERENCES workspace_accounts(id) ON DELETE SET NULL,
    consent_at timestamptz,
    FOREIGN KEY (wedding_id, link_id) REFERENCES wedding_rsvp_links (wedding_id, id) ON DELETE CASCADE,
    CHECK (kind NOT IN ('invite', 'reminder') OR (link_id IS NOT NULL AND link_hash IS NOT NULL AND consent_at IS NOT NULL))
);

CREATE INDEX whatsapp_messages_due ON whatsapp_messages (next_try_at) WHERE status IN ('queued', 'sending');
CREATE INDEX whatsapp_messages_by_link ON whatsapp_messages (wedding_id, link_id, created_at);
CREATE INDEX whatsapp_messages_by_phone ON whatsapp_messages (phone, created_at);
-- One invitation, and one of each reminder, for a version of a link. One that
-- failed or was cancelled can be sent again.
CREATE UNIQUE INDEX whatsapp_messages_once ON whatsapp_messages (link_id, link_hash, kind, sequence)
    WHERE kind IN ('invite', 'reminder') AND status NOT IN ('failed', 'cancelled');

-- Numbers that asked for no more messages, for every wedding. Kept when a
-- wedding is deleted, because the request still stands.
CREATE TABLE whatsapp_opt_outs (
    phone text PRIMARY KEY CHECK (phone ~ '^[0-9]{8,15}$'),
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Meta delivers a webhook again until it is acknowledged. Rows are removed after
-- it stops trying.
CREATE TABLE whatsapp_inbound (
    provider_id text PRIMARY KEY,
    received_at timestamptz NOT NULL DEFAULT now()
);
