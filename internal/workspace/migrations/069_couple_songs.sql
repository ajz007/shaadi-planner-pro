-- Songs households ask for on the couple page, and the votes for them. The
-- status works as it does for wishes: a waiting song is seen only by the
-- household that asked until an organizer shows it, a hidden one only by the
-- organizers.
-- To undo this, run the earlier app version and:
--   DROP TABLE wedding_couple_song_votes;
--   DROP TABLE wedding_couple_songs;
--   DELETE FROM workspace_migrations WHERE version = 69;
CREATE TABLE wedding_couple_songs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    wedding_id uuid NOT NULL,
    link_id uuid NOT NULL,
    name text NOT NULL,
    title text NOT NULL,
    status text NOT NULL CHECK (status IN ('shown', 'waiting', 'hidden')),
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (wedding_id, link_id) REFERENCES wedding_rsvp_links (wedding_id, id) ON DELETE CASCADE
);

CREATE INDEX wedding_couple_songs_by_wedding ON wedding_couple_songs (wedding_id);

CREATE TABLE wedding_couple_song_votes (
    song_id uuid NOT NULL REFERENCES wedding_couple_songs (id) ON DELETE CASCADE,
    link_id uuid NOT NULL REFERENCES wedding_rsvp_links (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (song_id, link_id)
);

CREATE INDEX wedding_couple_song_votes_by_link ON wedding_couple_song_votes (link_id);
