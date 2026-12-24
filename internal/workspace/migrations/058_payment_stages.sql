-- Stages of a vendor contract: an advance, then instalments, each with its own due
-- date. What the stages leave uncovered stays due on the contract's final due date.
-- Existing contracts are unchanged. To undo this, run the earlier app version and:
--   DROP FUNCTION wedding_contract_dues(uuid); DROP FUNCTION shaadi_iso_date(text);
--   DROP TABLE wedding_contract_stages;
--   DELETE FROM workspace_migrations WHERE version = 58;
CREATE TABLE wedding_contract_stages (
    contract_id uuid NOT NULL REFERENCES wedding_contracts ON DELETE CASCADE,
    step integer NOT NULL,
    label text NOT NULL,
    amount_paise bigint NOT NULL CHECK (amount_paise > 0),
    due_on date NOT NULL,
    PRIMARY KEY (contract_id, step)
);

-- An imported final due date may be any text; one that isn't a date counts as none.
CREATE FUNCTION shaadi_iso_date(value text) RETURNS date LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
    IF btrim(value) !~ '^\d{4}-\d{2}-\d{2}$' THEN
        RETURN NULL;
    END IF;
    RETURN btrim(value)::date;
EXCEPTION WHEN others THEN
    RETURN NULL;
END $$;

-- Everything due on each contract of a wedding, and how much of it is left to pay.
-- Payments settle the earliest due first. The balance outside the stages has no label.
CREATE FUNCTION wedding_contract_dues(target_wedding uuid)
RETURNS TABLE (contract_id uuid, step integer, label text, due_on date, amount_paise bigint, left_paise bigint)
LANGUAGE sql STABLE AS $$
    WITH contracts AS (
        SELECT c.id, c.value_paise, shaadi_iso_date(c.fields->>6) AS final_due,
            c.opening_paid_paise + COALESCE((SELECT sum(p.amount_paise) FROM wedding_vendor_payments p
                WHERE p.contract_id = c.id AND p.voided_at IS NULL), 0)::bigint AS paid,
            COALESCE((SELECT sum(s.amount_paise) FROM wedding_contract_stages s WHERE s.contract_id = c.id), 0)::bigint AS staged
        FROM wedding_contracts c WHERE c.wedding_id = target_wedding
    ), dues AS (
        SELECT c.id, c.paid, s.step, s.label, s.due_on, s.amount_paise
        FROM contracts c JOIN wedding_contract_stages s ON s.contract_id = c.id
        UNION ALL
        SELECT c.id, c.paid, 2147483647, '', c.final_due, c.value_paise - c.staged
        FROM contracts c WHERE c.value_paise > c.staged
    ), running AS (
        SELECT d.*, sum(d.amount_paise) OVER (PARTITION BY d.id ORDER BY d.due_on NULLS LAST, d.step)::bigint AS through
        FROM dues d
    )
    SELECT r.id, r.step, r.label, r.due_on, r.amount_paise,
        GREATEST(0, LEAST(r.amount_paise, r.through - r.paid))
    FROM running r
$$;
