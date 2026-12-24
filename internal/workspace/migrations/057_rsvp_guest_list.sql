-- Replies to a household's functions now also set the guest's own RSVP in the
-- guest list. Bring earlier replies across, only where the list has no answer yet:
-- a Confirmed or Declined that an organizer entered stays as it is.
UPDATE wedding_guests g SET wedding_rsvp=r.answer, revision=g.revision+1
FROM (
	SELECT i.wedding_id,i.guest_id,CASE WHEN bool_or(i.status='attending') THEN 'Confirmed'
		WHEN bool_and(i.status='declined') THEN 'Declined' END AS answer
	FROM wedding_rsvp_invitations i JOIN wedding_functions f ON f.wedding_id=i.wedding_id AND f.id=i.function_id
	WHERE NOT f.family_only OR i.allow_family_only
	GROUP BY i.wedding_id,i.guest_id
) r
WHERE g.wedding_id=r.wedding_id AND g.id=r.guest_id AND r.answer IS NOT NULL AND g.wedding_rsvp IN ('','Pending','Maybe');
