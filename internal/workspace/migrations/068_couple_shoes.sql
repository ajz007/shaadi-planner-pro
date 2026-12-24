-- The households that found the groom's shoes in the couple page's game, which
-- earns its points once.
-- To undo this, run the earlier app version and:
--   DROP TABLE wedding_couple_finds;
--   DELETE FROM workspace_migrations WHERE version = 68;
CREATE TABLE wedding_couple_finds (
    wedding_id uuid NOT NULL,
    link_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (wedding_id, link_id),
    FOREIGN KEY (wedding_id, link_id) REFERENCES wedding_rsvp_links (wedding_id, id) ON DELETE CASCADE
);
