-- Guests can say when they leave on their RSVP link, and an organizer can
-- copy a reply into the guest's record once reviewed. applied_revision is the
-- reply version last copied, so a reply changed afterwards shows as new.
ALTER TABLE wedding_guest_travel_replies
    ADD COLUMN departure_date date,
    ADD COLUMN applied_revision integer NOT NULL DEFAULT 0,
    ADD CONSTRAINT wedding_guest_travel_departure_check
        CHECK (departure_date IS NULL OR arrival_date IS NULL OR departure_date >= arrival_date);
