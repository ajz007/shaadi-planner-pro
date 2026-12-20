-- Agency entitlements are independent of personal Family Passes and Invitation Packs.
-- Keep grants and spent units even when retention deletes a wedding.
CREATE TABLE professional_credit_grants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES professional_organizations,
    mode text NOT NULL CHECK (mode IN ('test', 'live')),
    source text NOT NULL UNIQUE,
    kind text NOT NULL CHECK (kind IN ('complimentary', 'purchase')),
    quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 100),
    granted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX professional_credit_grants_org ON professional_credit_grants (organization_id, mode, granted_at, id);

CREATE TABLE professional_wedding_credits (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    grant_id uuid NOT NULL REFERENCES professional_credit_grants,
    wedding_id uuid UNIQUE REFERENCES weddings ON DELETE SET NULL,
    consumed_at timestamptz,
    revoked_at timestamptz,
    CHECK (wedding_id IS NULL OR consumed_at IS NOT NULL)
);
CREATE INDEX professional_credits_grant ON professional_wedding_credits (grant_id);
CREATE INDEX professional_credits_available ON professional_wedding_credits (grant_id, id)
    WHERE consumed_at IS NULL AND revoked_at IS NULL;

-- Preserve both existing branches verbatim and append the new entitlement.
-- A professional credit follows the existing full-planner access window.
CREATE OR REPLACE VIEW family_wedding_access AS
SELECT p.wedding_id, p.revoked_at,
    LEAST((w.wedding_date + 91)::timestamp AT TIME ZONE w.time_zone,
          p.revoked_at + interval '720 hours') AS delete_at
FROM family_passes p
JOIN weddings w ON w.id = p.wedding_id
UNION ALL
SELECT w.id, NULL::timestamptz,
    LEAST((w.wedding_date + 91)::timestamp AT TIME ZONE w.time_zone, w.created_at + interval '60 days')
FROM weddings w
WHERE w.plan = 'invitation' AND NOT EXISTS (SELECT 1 FROM family_passes p WHERE p.wedding_id = w.id)
UNION ALL
SELECT c.wedding_id, c.revoked_at,
    LEAST((w.wedding_date + 91)::timestamp AT TIME ZONE w.time_zone,
          c.revoked_at + interval '720 hours')
FROM professional_wedding_credits c
JOIN weddings w ON w.id = c.wedding_id
WHERE c.consumed_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM family_passes p WHERE p.wedding_id = w.id);
