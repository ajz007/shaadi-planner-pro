-- Replies to a household's functions now also set the guest's own RSVP in the
-- guest list. Bring earlier replies across, only where the list has no firm answer:
-- a Confirmed or Declined that an organizer entered stays as it is.

-- What each changed guest had before, so this can be undone. A guest whose revision
-- has moved on since was edited or replied again, and should be left alone:
--   UPDATE wedding_guests g SET wedding_rsvp=b.previous_rsvp, revision=g.revision+1
--   FROM wedding_rsvp_guest_list_backfill b
--   WHERE g.wedding_id=b.wedding_id AND g.id=b.guest_id AND g.revision=b.new_revision;
CREATE TABLE wedding_rsvp_guest_list_backfill (
    wedding_id uuid NOT NULL,
    guest_id uuid NOT NULL,
    previous_rsvp text NOT NULL,
    new_rsvp text NOT NULL,
    new_revision integer NOT NULL,
    changed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (wedding_id, guest_id),
    FOREIGN KEY (wedding_id, guest_id) REFERENCES wedding_guests (wedding_id, id) ON DELETE CASCADE
);

INSERT INTO wedding_rsvp_guest_list_backfill (wedding_id, guest_id, previous_rsvp, new_rsvp, new_revision)
SELECT g.wedding_id, g.id, g.wedding_rsvp, r.answer, g.revision+1
FROM (
	SELECT i.wedding_id,i.guest_id,CASE WHEN bool_or(i.status='attending') THEN 'Confirmed'
		WHEN bool_and(i.status='declined') THEN 'Declined' END AS answer
	FROM wedding_rsvp_invitations i JOIN wedding_functions f ON f.wedding_id=i.wedding_id AND f.id=i.function_id
	WHERE NOT f.family_only OR i.allow_family_only
	GROUP BY i.wedding_id,i.guest_id
) r JOIN wedding_guests g ON g.wedding_id=r.wedding_id AND g.id=r.guest_id
WHERE r.answer IS NOT NULL AND g.wedding_rsvp IN ('','Pending','Maybe')
FOR UPDATE OF g;

UPDATE wedding_guests g SET wedding_rsvp=b.new_rsvp, revision=b.new_revision
FROM wedding_rsvp_guest_list_backfill b WHERE g.wedding_id=b.wedding_id AND g.id=b.guest_id;
