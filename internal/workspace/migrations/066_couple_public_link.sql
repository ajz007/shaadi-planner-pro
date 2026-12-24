-- A couple page can also be opened by anyone from one public link, such as
-- /c/juhi-parth-k7q3xm2p, once an organizer makes it. Organizers can turn it
-- off or replace it. Households' own links don't change.
-- To undo this, run the earlier app version and:
--   ALTER TABLE wedding_couple_pages DROP COLUMN share_slug, DROP COLUMN share_enabled;
--   DELETE FROM workspace_migrations WHERE version = 66;
ALTER TABLE wedding_couple_pages ADD COLUMN share_slug text UNIQUE;
ALTER TABLE wedding_couple_pages ADD COLUMN share_enabled boolean NOT NULL DEFAULT false;
