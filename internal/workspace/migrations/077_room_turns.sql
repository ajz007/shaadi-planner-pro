-- A guest may change rooms during their stay. wedding_room_guests is the room
-- they start in; from each from_night here they are in another one, until the
-- next. Without a room_id they have no room from that night.
CREATE TABLE wedding_room_turns (
    wedding_id uuid NOT NULL,
    guest_id uuid NOT NULL,
    from_night date NOT NULL,
    room_id uuid,
    PRIMARY KEY (wedding_id, guest_id, from_night),
    FOREIGN KEY (wedding_id, room_id) REFERENCES wedding_rooms (wedding_id, id) ON DELETE CASCADE,
    FOREIGN KEY (wedding_id, guest_id) REFERENCES wedding_guests (wedding_id, id) ON DELETE CASCADE
);
CREATE INDEX wedding_room_turns_by_room ON wedding_room_turns (room_id);

-- Who is in which room from which night until which day; NULL is the start or end of their stay.
CREATE VIEW wedding_room_stays AS
SELECT wedding_id, guest_id, room_id, from_night, until_night FROM (
    SELECT wedding_id, guest_id, room_id, from_night,
        lead(from_night) OVER (PARTITION BY wedding_id, guest_id ORDER BY from_night NULLS FIRST) AS until_night
    FROM (SELECT wedding_id, guest_id, room_id, NULL::date AS from_night FROM wedding_room_guests
        UNION ALL SELECT wedding_id, guest_id, room_id, from_night FROM wedding_room_turns) placed
) turns WHERE room_id IS NOT NULL;
