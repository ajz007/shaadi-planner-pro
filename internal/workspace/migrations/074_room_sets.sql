-- Who a room is for, and the nights it is booked. for_group is '' for anyone,
-- 'bride' or 'groom' for a side, or the name of a group the organizers made,
-- such as Band and crew. The dates are null when the room has the hotel's.
ALTER TABLE wedding_rooms ADD COLUMN for_group text NOT NULL DEFAULT '' CHECK (length(for_group) <= 40),
    ADD COLUMN check_in date,
    ADD COLUMN check_out date,
    ADD CHECK (check_out > check_in);

-- A hotel divided by a number (072) keeps that number of rooms for the bride's
-- side: first the rooms her side is using, then empty ones, then shared ones,
-- and the groom's last. The rest are the groom's side's. bride_rooms is not
-- read any more; it stays so the version before this one still runs.
WITH used AS (
    SELECT r.wedding_id, r.id, r.hotel_id, r.position, h.bride_rooms,
        count(g.id) AS guests,
        COALESCE(bool_or(lower(g.side) = 'bride'), false) AS bride,
        COALESCE(bool_or(lower(g.side) = 'groom'), false) AS groom
    FROM wedding_rooms r
    JOIN wedding_hotels h ON h.wedding_id = r.wedding_id AND h.id = r.hotel_id AND h.bride_rooms IS NOT NULL
    LEFT JOIN wedding_room_guests rg ON rg.wedding_id = r.wedding_id AND rg.room_id = r.id
    LEFT JOIN wedding_guests g ON g.wedding_id = rg.wedding_id AND g.id = rg.guest_id
    GROUP BY r.wedding_id, r.id, r.hotel_id, r.position, h.bride_rooms
), ranked AS (
    SELECT id, bride_rooms, row_number() OVER (PARTITION BY hotel_id ORDER BY
        CASE WHEN bride AND NOT groom THEN 0 WHEN guests = 0 THEN 1 WHEN groom AND NOT bride THEN 3 ELSE 2 END, position, id) AS place
    FROM used
)
UPDATE wedding_rooms r SET for_group = CASE WHEN ranked.place <= ranked.bride_rooms THEN 'bride' ELSE 'groom' END
FROM ranked WHERE ranked.id = r.id;
