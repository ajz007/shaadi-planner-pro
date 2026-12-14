-- When a guest leaves: with the arrival date, it sets their own check-in and
-- check-out in the room planner, where the hotel's dates are the fallback.
ALTER TABLE wedding_guests ADD COLUMN departure_date date;

-- Whether a hotel's confirmed rooms show on guests' RSVP links. Hotels added
-- before this switch keep showing them; new hotels start hidden.
ALTER TABLE wedding_hotels ADD COLUMN show_guests boolean NOT NULL DEFAULT true;
ALTER TABLE wedding_hotels ALTER COLUMN show_guests SET DEFAULT false;

-- Guests imported from a workbook before this keep its Departure Date
-- (column O), when it is a real date on or after their arrival. A value
-- that isn't a date is left out, as the import does now.
DO $$
DECLARE
    item record;
    day date;
BEGIN
    FOR item IN
        SELECT g.id, g.arrival_date, btrim(entry.row->'values'->>14) AS value
        FROM wedding_guests g
        JOIN wedding_imported_sections i ON i.wedding_id = g.wedding_id AND i.section_name = 'Guest List'
        CROSS JOIN LATERAL jsonb_array_elements(NULLIF(i.payload->'rows', 'null'::jsonb)) AS entry(row)
        WHERE entry.row->'values'->>0 = g.workbook_id AND g.departure_date IS NULL
            AND btrim(entry.row->'values'->>14) ~ '^\d{4}-\d{2}-\d{2}$'
    LOOP
        BEGIN
            day := item.value::date;
        EXCEPTION WHEN others THEN
            CONTINUE;
        END;
        IF item.arrival_date IS NULL OR day >= item.arrival_date THEN
            UPDATE wedding_guests SET departure_date = day WHERE id = item.id;
        END IF;
    END LOOP;
END $$;
