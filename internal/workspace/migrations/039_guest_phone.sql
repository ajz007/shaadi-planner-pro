-- A guest's mobile number, for organizers: the rooming list sent to a hotel
-- and the follow-up list use it. Guests never see each other's numbers.
ALTER TABLE wedding_guests ADD COLUMN phone text NOT NULL DEFAULT '' CHECK (length(phone) <= 40);

-- Guests imported from a workbook keep its Mobile Number (column G).
UPDATE wedding_guests g
-- On one line and at most 40 characters, as numbers imported from now on are.
SET phone = btrim(left(btrim(regexp_replace(entry.row->'values'->>6, '[[:cntrl:]]+', ' ', 'g')), 40))
FROM wedding_imported_sections i
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(i.payload->'rows') = 'array'
    THEN i.payload->'rows' ELSE '[]'::jsonb END) AS entry(row)
WHERE i.wedding_id = g.wedding_id AND i.section_name = 'Guest List'
  AND entry.row->'values'->>0 = g.workbook_id AND g.phone = ''
  AND COALESCE(btrim(entry.row->'values'->>6), '') <> '';
