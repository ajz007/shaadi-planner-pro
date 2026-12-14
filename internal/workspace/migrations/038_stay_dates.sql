-- When a guest leaves: with the arrival date, it sets their own check-in and
-- check-out in the room planner, where the hotel's dates are the fallback.
ALTER TABLE wedding_guests ADD COLUMN departure_date date;

-- Whether a hotel's confirmed rooms show on guests' RSVP links. Hotels added
-- before this switch keep showing them; new hotels start hidden.
ALTER TABLE wedding_hotels ADD COLUMN show_guests boolean NOT NULL DEFAULT true;
ALTER TABLE wedding_hotels ALTER COLUMN show_guests SET DEFAULT false;
