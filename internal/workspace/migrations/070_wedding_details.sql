-- Outfits and jewellery, gifts, and emergency contacts, which could only be read
-- from an imported workbook. Imported rows are copied here, and the import itself
-- is kept as it was, so Import history doesn't change.
-- To undo this, run the earlier app version and:
--   DROP FUNCTION shaadi_seed_wedding_details(uuid); DROP TABLE wedding_details;
--   DELETE FROM workspace_migrations WHERE version = 70;
CREATE TABLE wedding_details (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    wedding_id uuid NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
    section text NOT NULL CHECK (section IN ('Outfits & Jewellery', 'Gifts', 'Emergency Contacts')),
    fields jsonb NOT NULL CHECK (jsonb_typeof(fields) = 'array'),
    workbook_row integer,
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX wedding_details_by_wedding ON wedding_details (wedding_id, section);

CREATE FUNCTION shaadi_seed_wedding_details(target_wedding uuid) RETURNS void LANGUAGE sql AS $$
    INSERT INTO wedding_details (wedding_id, section, fields, workbook_row)
    SELECT i.wedding_id, i.section_name, entry.row->'values', (entry.row->>'number')::integer
    FROM wedding_imported_sections i
    CROSS JOIN LATERAL jsonb_array_elements(NULLIF(i.payload->'rows', 'null'::jsonb)) AS entry(row)
    WHERE i.wedding_id = target_wedding AND i.section_name IN ('Outfits & Jewellery', 'Gifts', 'Emergency Contacts');
$$;

SELECT shaadi_seed_wedding_details(id) FROM weddings;
