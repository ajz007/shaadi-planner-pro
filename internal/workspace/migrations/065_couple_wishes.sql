-- Wishes households write on the couple page, and their emoji reactions.
-- A waiting wish is seen only by the household that wrote it until an
-- organizer shows it; a hidden one is seen only by the organizers.
-- To undo this, run the earlier app version and:
--   DROP TABLE wedding_couple_reactions;
--   DROP TABLE wedding_couple_wishes;
--   DELETE FROM workspace_migrations WHERE version = 65;
CREATE TABLE wedding_couple_wishes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    wedding_id uuid NOT NULL,
    link_id uuid NOT NULL,
    name text NOT NULL,
    message text NOT NULL,
    status text NOT NULL CHECK (status IN ('shown', 'waiting', 'hidden')),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (wedding_id, link_id) REFERENCES wedding_rsvp_links (wedding_id, id) ON DELETE CASCADE
);

CREATE INDEX wedding_couple_wishes_by_wedding ON wedding_couple_wishes (wedding_id, created_at DESC);

CREATE TABLE wedding_couple_reactions (
    wish_id uuid NOT NULL REFERENCES wedding_couple_wishes (id) ON DELETE CASCADE,
    link_id uuid NOT NULL REFERENCES wedding_rsvp_links (id) ON DELETE CASCADE,
    emoji text NOT NULL,
    PRIMARY KEY (wish_id, link_id, emoji)
);
