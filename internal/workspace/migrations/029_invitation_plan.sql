-- A wedding is either a full planner (family) or an invitation-only wedding.
-- Invitation-only weddings are free to design; publishing and clean videos
-- need an invitation pass linked to the wedding.
ALTER TABLE weddings ADD COLUMN plan text NOT NULL DEFAULT 'family' CHECK (plan IN ('family', 'invitation'));
ALTER TABLE family_passes ADD COLUMN kind text NOT NULL DEFAULT 'family' CHECK (kind IN ('family', 'invitation'));

-- Whether a finished video carries the "made with" watermark. Unpaid
-- invitation-only weddings get watermarked previews made from their draft.
ALTER TABLE wedding_videos ADD COLUMN watermarked boolean NOT NULL DEFAULT false;

-- Unpaid invitation-only weddings have no pass, so they would otherwise never
-- expire. They are removed 60 days after creation, or 91 days after the
-- wedding date if that comes first, like paid weddings.
CREATE OR REPLACE VIEW family_wedding_access AS
SELECT p.wedding_id, p.revoked_at,
    LEAST((w.wedding_date + 91)::timestamp AT TIME ZONE w.time_zone,
          p.revoked_at + interval '720 hours') AS delete_at
FROM family_passes p
JOIN weddings w ON w.id = p.wedding_id
UNION ALL
SELECT w.id, NULL::timestamptz,
    LEAST((w.wedding_date + 91)::timestamp AT TIME ZONE w.time_zone, w.created_at + interval '60 days')
FROM weddings w
WHERE w.plan = 'invitation' AND NOT EXISTS (SELECT 1 FROM family_passes p WHERE p.wedding_id = w.id);
