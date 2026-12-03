-- Who paid each vendor payment. Earlier payments and imported opening balances stay unattributed.
-- Payments sit two cascades below the wedding, so their person links must not block deleting a wedding.
ALTER TABLE wedding_vendor_payments
    ADD COLUMN paid_by uuid REFERENCES wedding_people (id) ON DELETE SET NULL,
    ADD COLUMN recorded_by uuid REFERENCES workspace_accounts (id) ON DELETE SET NULL;

-- Who paid the amount imported from the workbook's "Paid" column, once someone says.
ALTER TABLE wedding_contracts ADD COLUMN opening_paid_by uuid,
    ADD FOREIGN KEY (wedding_id, opening_paid_by) REFERENCES wedding_people (wedding_id, id);

-- How the wedding's vendor costs are shared between people, as relative weights.
CREATE TABLE wedding_cost_shares (
    wedding_id uuid NOT NULL REFERENCES weddings ON DELETE CASCADE,
    person_id uuid NOT NULL,
    weight integer NOT NULL CHECK (weight BETWEEN 1 AND 1000),
    PRIMARY KEY (wedding_id, person_id),
    FOREIGN KEY (wedding_id, person_id) REFERENCES wedding_people (wedding_id, id)
);

-- A vendor-specific split that replaces the wedding's default split for one contract.
CREATE TABLE wedding_contract_shares (
    wedding_id uuid NOT NULL,
    contract_id uuid NOT NULL REFERENCES wedding_contracts ON DELETE CASCADE,
    person_id uuid NOT NULL,
    weight integer NOT NULL CHECK (weight BETWEEN 1 AND 1000),
    PRIMARY KEY (contract_id, person_id),
    FOREIGN KEY (wedding_id, person_id) REFERENCES wedding_people (wedding_id, id) ON DELETE CASCADE
);

-- Money passed between people to even out what they have paid. Voided, never deleted.
CREATE TABLE wedding_settlements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    wedding_id uuid NOT NULL REFERENCES weddings ON DELETE CASCADE,
    from_person uuid NOT NULL,
    to_person uuid NOT NULL CHECK (to_person <> from_person),
    amount_paise bigint NOT NULL CHECK (amount_paise > 0),
    settled_on date NOT NULL,
    notes text NOT NULL,
    recorded_by uuid REFERENCES workspace_accounts (id) ON DELETE SET NULL,
    voided_at timestamptz,
    FOREIGN KEY (wedding_id, from_person) REFERENCES wedding_people (wedding_id, id),
    FOREIGN KEY (wedding_id, to_person) REFERENCES wedding_people (wedding_id, id)
);

CREATE INDEX wedding_settlements_by_wedding ON wedding_settlements (wedding_id);
