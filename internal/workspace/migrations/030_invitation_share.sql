-- A published invitation can also be opened from one public link, such as
-- /i/aarav-meera-k7q3xm2p, that families forward on WhatsApp. The link is made
-- at the first publish. Organizers can turn it off or replace it, and choose
-- whether it shows the contacts' phone numbers and the couple's photo.
ALTER TABLE wedding_invitations ADD COLUMN share_slug text UNIQUE;
ALTER TABLE wedding_invitations ADD COLUMN share_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE wedding_invitations ADD COLUMN share_contacts boolean NOT NULL DEFAULT true;
ALTER TABLE wedding_invitations ADD COLUMN share_photo boolean NOT NULL DEFAULT false;

-- Invitations published before share links existed get a random link now,
-- since their Publish button stays disabled until the draft changes.
UPDATE wedding_invitations SET share_slug = 'wedding-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)
WHERE published IS NOT NULL AND share_slug IS NULL;
