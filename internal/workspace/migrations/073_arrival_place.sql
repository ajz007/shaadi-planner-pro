-- The station, airport or stop where a guest gets off, so a pickup knows where
-- to collect them. Guests can give it with their travel plans, and each pickup
-- keeps what it was planned with, so a later change asks for a review.
ALTER TABLE wedding_guests ADD COLUMN arrival_place text NOT NULL DEFAULT '';
ALTER TABLE wedding_guest_travel_replies ADD COLUMN arrival_place text NOT NULL DEFAULT ''
    CHECK (char_length(arrival_place) <= 120);
ALTER TABLE wedding_pickup_passengers ADD COLUMN arrival_place text NOT NULL DEFAULT '';
