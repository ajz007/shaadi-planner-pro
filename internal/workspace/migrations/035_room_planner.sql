-- The accommodation planner. Gender and child (under 16) are optional on a
-- guest: the planner uses them only to suggest who can share a room and to
-- warn about combinations, never to block one.
ALTER TABLE wedding_guests ADD COLUMN gender text NOT NULL DEFAULT '' CHECK (gender IN ('', 'male', 'female'));
ALTER TABLE wedding_guests ADD COLUMN child boolean NOT NULL DEFAULT false;

-- Planned rooms. A room needs no hotel yet: organizers plan the sharing
-- first, to see how many rooms to book.
CREATE TABLE wedding_rooms (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    wedding_id uuid NOT NULL REFERENCES weddings ON DELETE CASCADE,
    label text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 60),
    beds integer NOT NULL CHECK (beds BETWEEN 1 AND 12),
    position integer NOT NULL DEFAULT 0,
    UNIQUE (wedding_id, id)
);
CREATE INDEX wedding_rooms_by_wedding ON wedding_rooms (wedding_id, position);

-- Each guest is in at most one room.
CREATE TABLE wedding_room_guests (
    wedding_id uuid NOT NULL,
    guest_id uuid NOT NULL,
    room_id uuid NOT NULL,
    PRIMARY KEY (wedding_id, guest_id),
    FOREIGN KEY (wedding_id, room_id) REFERENCES wedding_rooms (wedding_id, id) ON DELETE CASCADE,
    FOREIGN KEY (wedding_id, guest_id) REFERENCES wedding_guests (wedding_id, id) ON DELETE CASCADE
);
CREATE INDEX wedding_room_guests_by_room ON wedding_room_guests (room_id);
