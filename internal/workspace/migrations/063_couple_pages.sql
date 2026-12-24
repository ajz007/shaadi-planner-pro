-- A wedding's couple page: a playful page about the couple, opened from a
-- household's RSVP link. A wedding without a row has none, and guests see one
-- only while enabled is true.
-- To undo this, run the earlier app version and:
--   DROP TABLE wedding_couple_pages;
--   DELETE FROM workspace_migrations WHERE version = 63;
CREATE TABLE wedding_couple_pages (
    wedding_id uuid PRIMARY KEY REFERENCES weddings(id) ON DELETE CASCADE,
    enabled boolean NOT NULL DEFAULT false,
    content jsonb NOT NULL,
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    updated_at timestamptz NOT NULL DEFAULT now()
);
