-- Saved, explicitly reviewed organization planning structures. They are
-- independent of their source wedding and contain no foreign wedding IDs.
CREATE TABLE professional_wedding_templates (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES professional_organizations(id) ON DELETE CASCADE,
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
    contents jsonb NOT NULL CHECK (jsonb_typeof(contents) = 'object'),
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX professional_template_name
    ON professional_wedding_templates (organization_id, lower(name));
