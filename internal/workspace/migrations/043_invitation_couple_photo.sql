-- The couple photo becomes part of the invitation, so it changes for guests
-- only when the invitation is published. Invitations take over the photo
-- their wedding page shows today, in the draft and in what is published, so
-- nothing changes for guests on the day this ships.
UPDATE wedding_invitations i SET
    content = jsonb_set(i.content, '{couplePhoto}',
        jsonb_build_object('name', w.guest_page_photo_name, 'focusX', 50, 'focusY', 50)),
    published = CASE WHEN i.published ? 'content' THEN jsonb_set(i.published, '{content,couplePhoto}',
        jsonb_build_object('name', w.guest_page_photo_name, 'focusX', 50, 'focusY', 50)) ELSE i.published END
FROM weddings w
WHERE w.id = i.wedding_id AND w.guest_page_photo_name IS NOT NULL AND NOT (i.content ? 'couplePhoto');

-- A video renders the photo chosen when it was asked for, even if the
-- invitation changes while it renders.
ALTER TABLE wedding_videos ADD COLUMN photo_name text;
