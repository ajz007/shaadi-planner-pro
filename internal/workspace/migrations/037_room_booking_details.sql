-- Booking details on a room: whether the hotel has confirmed it, who in the
-- family is handling it, and its rate per night in paise (0 when not known).
ALTER TABLE wedding_rooms
    ADD COLUMN status text NOT NULL DEFAULT '' CHECK (status IN ('', 'tentative', 'confirmed')),
    ADD COLUMN managed_by text NOT NULL DEFAULT '' CHECK (length(managed_by) <= 120),
    ADD COLUMN rate_paise bigint NOT NULL DEFAULT 0 CHECK (rate_paise BETWEEN 0 AND 100000000);
