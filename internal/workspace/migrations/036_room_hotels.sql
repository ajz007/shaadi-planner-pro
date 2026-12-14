-- Hotels for the accommodation planner. Adding a hotel books a number of
-- rooms by size; the plan's rooms are then fitted into them.
CREATE TABLE wedding_hotels (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    wedding_id uuid NOT NULL REFERENCES weddings ON DELETE CASCADE,
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
    place_id uuid,
    check_in date,
    check_out date CHECK (check_out IS NULL OR check_in IS NULL OR check_out >= check_in),
    position integer NOT NULL DEFAULT 0,
    UNIQUE (wedding_id, id),
    FOREIGN KEY (wedding_id, place_id) REFERENCES wedding_places (wedding_id, id)
);

-- A room with no hotel is planned; with a hotel it is booked there, and may
-- have the hotel's room number. source_record marks a room brought in from
-- the older Accommodation list, so it is brought in only once.
ALTER TABLE wedding_rooms ADD COLUMN hotel_id uuid,
    ADD COLUMN number text NOT NULL DEFAULT '' CHECK (length(number) <= 20),
    ADD COLUMN source_record uuid,
    ADD FOREIGN KEY (wedding_id, hotel_id) REFERENCES wedding_hotels (wedding_id, id);
CREATE UNIQUE INDEX wedding_rooms_by_source ON wedding_rooms (wedding_id, source_record) WHERE source_record IS NOT NULL;
