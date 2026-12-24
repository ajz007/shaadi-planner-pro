-- Further addresses for a household's RSVP link, so organizers can send it again
-- while the address already shared keeps working. Only hashes are stored, as for
-- the link itself. An address belongs to the version of the link it was made for:
-- replacing the link changes link_hash, which ends every address made before.
CREATE TABLE wedding_rsvp_link_addresses (
    token_hash bytea PRIMARY KEY CHECK (length(token_hash) = 32),
    wedding_id uuid NOT NULL,
    link_id uuid NOT NULL,
    link_hash bytea NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (wedding_id, link_id) REFERENCES wedding_rsvp_links (wedding_id, id) ON DELETE CASCADE
);

CREATE INDEX wedding_rsvp_link_addresses_by_link ON wedding_rsvp_link_addresses (wedding_id, link_id);
