-- When a household's current RSVP link was known to be shared: an organizer marked
-- it as sent, or a guest replied through it. The app cannot see a message leave
-- WhatsApp. Replacing a link clears this, because nobody has the new address yet.
ALTER TABLE wedding_rsvp_links ADD COLUMN sent_at timestamptz;

-- Links a guest has already answered were clearly shared. Revision 1 means the
-- address was never replaced, so the reply came through the one still in use.
UPDATE wedding_rsvp_links l SET sent_at=r.first_reply
FROM (SELECT wedding_id,link_id,min(replied_at) AS first_reply FROM wedding_rsvp_invitations
	WHERE reply_source='guest' GROUP BY wedding_id,link_id) r
WHERE r.wedding_id=l.wedding_id AND r.link_id=l.id AND l.revision=1;
