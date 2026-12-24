-- Each household's one answer to each question of the couple page's quiz. The
-- questions are part of the page's content and are known by their id there, so
-- an answer to a question the couple took out no longer counts.
-- To undo this, run the earlier app version and:
--   DROP TABLE wedding_couple_answers;
--   DELETE FROM workspace_migrations WHERE version = 67;
CREATE TABLE wedding_couple_answers (
    wedding_id uuid NOT NULL,
    link_id uuid NOT NULL,
    question_id uuid NOT NULL,
    choice smallint NOT NULL CHECK (choice >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (wedding_id, link_id, question_id),
    FOREIGN KEY (wedding_id, link_id) REFERENCES wedding_rsvp_links (wedding_id, id) ON DELETE CASCADE
);
