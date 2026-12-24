-- A phone number for each vendor of a wedding, and a vendor list that an agency
-- keeps for all its weddings. Existing vendors get an empty number.
-- To undo this, run the earlier app version and:
--   DROP TABLE professional_vendors; ALTER TABLE wedding_vendors DROP COLUMN phone;
--   DELETE FROM workspace_migrations WHERE version = 59;
-- The replaced function at the end can stay: it gives the same answers as before
-- for every contract that version 58 can save.
ALTER TABLE wedding_vendors ADD COLUMN phone text NOT NULL DEFAULT '';

-- Prices belong to a wedding, so this list has none: every member of the agency reads it.
CREATE TABLE professional_vendors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES professional_organizations(id) ON DELETE CASCADE,
    category text NOT NULL CHECK (length(btrim(category)) BETWEEN 1 AND 120),
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
    phone text NOT NULL DEFAULT '',
    notes text NOT NULL DEFAULT '',
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX professional_vendor_name
    ON professional_vendors (organization_id, lower(category), lower(name));

-- What is left to pay never exceeds the contract, even if an app version from before
-- payment stages lowered its value below them.
CREATE OR REPLACE FUNCTION wedding_contract_dues(target_wedding uuid)
RETURNS TABLE (contract_id uuid, step integer, label text, due_on date, amount_paise bigint, left_paise bigint)
LANGUAGE sql STABLE AS $$
    WITH contracts AS (
        SELECT c.id, c.value_paise, shaadi_iso_date(c.fields->>6) AS final_due,
            c.opening_paid_paise + COALESCE((SELECT sum(p.amount_paise) FROM wedding_vendor_payments p
                WHERE p.contract_id = c.id AND p.voided_at IS NULL), 0)::bigint AS paid,
            COALESCE((SELECT sum(s.amount_paise) FROM wedding_contract_stages s WHERE s.contract_id = c.id), 0)::bigint AS staged
        FROM wedding_contracts c WHERE c.wedding_id = target_wedding
    ), dues AS (
        SELECT c.id, c.paid, c.value_paise, s.step, s.label, s.due_on, s.amount_paise
        FROM contracts c JOIN wedding_contract_stages s ON s.contract_id = c.id
        UNION ALL
        SELECT c.id, c.paid, c.value_paise, 2147483647, '', c.final_due, c.value_paise - c.staged
        FROM contracts c WHERE c.value_paise > c.staged
    ), running AS (
        SELECT d.*, sum(d.amount_paise) OVER (PARTITION BY d.id ORDER BY d.due_on NULLS LAST, d.step)::bigint AS through
        FROM dues d
    )
    SELECT r.id, r.step, r.label, r.due_on, r.amount_paise,
        GREATEST(0, LEAST(r.through, r.value_paise) - GREATEST(r.through - r.amount_paise, r.paid))
    FROM running r
$$;
