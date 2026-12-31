-- How a wedding's organizers like rooms filled. A wedding without a row has
-- the defaults. spare_rooms is how many rooms of each side or group stay
-- empty; hold_early counts an arrival before 6 am as the night before.
CREATE TABLE wedding_room_rules (
    wedding_id uuid PRIMARY KEY REFERENCES weddings(id) ON DELETE CASCADE,
    keep_sides boolean NOT NULL DEFAULT true,
    reuse_rooms boolean NOT NULL DEFAULT true,
    borrow_rooms boolean NOT NULL DEFAULT false,
    extra_mattresses smallint NOT NULL DEFAULT 0 CHECK (extra_mattresses BETWEEN 0 AND 1),
    spare_rooms smallint NOT NULL DEFAULT 0 CHECK (spare_rooms BETWEEN 0 AND 10),
    guess_dates boolean NOT NULL DEFAULT true,
    hold_early boolean NOT NULL DEFAULT false
);
