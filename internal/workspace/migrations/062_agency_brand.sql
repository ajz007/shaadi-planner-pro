-- An agency's logo and colour, for its client, vendor and printed pages, and for
-- guest pages when the owner chooses so. An agency without a row looks as before.
-- To undo this, run the earlier app version and:
--   DROP TABLE professional_brands;
--   DELETE FROM workspace_migrations WHERE version = 62;
CREATE TABLE professional_brands (
    organization_id uuid PRIMARY KEY REFERENCES professional_organizations(id) ON DELETE CASCADE,
    color text NOT NULL DEFAULT '' CHECK (color ~ '^(#[0-9a-f]{6})?$'),
    logo_name text UNIQUE CHECK (logo_name ~ '^[0-9a-f]{64}$'),
    logo bytea CHECK (octet_length(logo) BETWEEN 1 AND 262144),
    guest_pages boolean NOT NULL DEFAULT false,
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((logo_name IS NULL) = (logo IS NULL))
);
