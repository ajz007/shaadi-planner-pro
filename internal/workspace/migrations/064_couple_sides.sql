-- The side each household joined in the couple page's contest, bride's or
-- groom's. Points aren't stored: they come from this row and the household's
-- RSVP replies. Whether the contest is on is part of the page's content.
-- To undo this, run the earlier app version and:
--   DROP TABLE wedding_couple_sides;
--   DELETE FROM workspace_migrations WHERE version = 64;
CREATE TABLE wedding_couple_sides (
    wedding_id uuid NOT NULL,
    link_id uuid NOT NULL,
    side text NOT NULL CHECK (side IN ('bride', 'groom')),
    joined_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (wedding_id, link_id),
    FOREIGN KEY (wedding_id, link_id) REFERENCES wedding_rsvp_links (wedding_id, id) ON DELETE CASCADE
);
