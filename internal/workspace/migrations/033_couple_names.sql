-- The couple's names a paid invitation was first published or filmed with.
-- One payment is for one couple: later, the names may get small spelling
-- fixes but not become another couple's. NULL until the first paid publish
-- or video. Holds {"groom": [...], "bride": [...]}, see workspace_names.go.
ALTER TABLE wedding_invitations ADD COLUMN couple_names jsonb;
