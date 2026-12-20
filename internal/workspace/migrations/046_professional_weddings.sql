-- Only newly created professional projects get an association. No existing
-- wedding records or existing wedding membership roles are backfilled.
CREATE TABLE professional_organization_weddings (
    organization_id uuid NOT NULL REFERENCES professional_organizations(id),
    wedding_id uuid NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
    creation_key uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (organization_id, wedding_id),
    UNIQUE (wedding_id),
    UNIQUE (organization_id, creation_key)
);

-- A row records only a co-organizer membership granted by explicit agency
-- assignment. Independently invited family/co-organizers are never adopted.
CREATE TABLE professional_wedding_assignments (
    organization_id uuid NOT NULL,
    wedding_id uuid NOT NULL,
    account_id uuid NOT NULL,
    assigned_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (wedding_id, account_id),
    FOREIGN KEY (organization_id, wedding_id)
        REFERENCES professional_organization_weddings (organization_id, wedding_id) ON DELETE CASCADE,
    FOREIGN KEY (organization_id, account_id)
        REFERENCES professional_organization_staff (organization_id, account_id),
    FOREIGN KEY (wedding_id, account_id)
        REFERENCES wedding_memberships (wedding_id, account_id) ON DELETE CASCADE
);
CREATE INDEX professional_assignments_staff
    ON professional_wedding_assignments (organization_id, account_id);

-- Unassigning revokes only memberships created by professional assignments.
-- Keep wedding_people and task history, and withdraw pending family
-- invitations delegated by the removed staff member. Previously accepted
-- direct client memberships and public guest links are unchanged.
CREATE FUNCTION revoke_professional_wedding_access(p_organization uuid, p_account uuid, p_wedding uuid)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    -- Serialize with the existing invitation writer (FOR SHARE OF m) so
    -- an in-flight delegated invite cannot survive revocation.
    PERFORM m.account_id FROM wedding_memberships m
    JOIN professional_wedding_assignments a ON a.wedding_id=m.wedding_id AND a.account_id=m.account_id
    WHERE a.organization_id=p_organization AND a.account_id=p_account
      AND (p_wedding IS NULL OR a.wedding_id=p_wedding)
    ORDER BY m.wedding_id FOR UPDATE OF m;

    UPDATE wedding_invites i SET revoked_at = now()
    WHERE i.delegated_by = p_account AND i.consumed_at IS NULL AND i.revoked_at IS NULL
      AND EXISTS (SELECT 1 FROM professional_wedding_assignments a
          WHERE a.organization_id = p_organization AND a.account_id = p_account
            AND a.wedding_id = i.wedding_id AND (p_wedding IS NULL OR a.wedding_id = p_wedding));

    DELETE FROM wedding_memberships m USING professional_wedding_assignments a
    WHERE a.organization_id = p_organization AND a.account_id = p_account
      AND (p_wedding IS NULL OR a.wedding_id = p_wedding)
      AND m.wedding_id = a.wedding_id AND m.account_id = a.account_id;
END;
$$;

-- Enforce revocation even through the previous professional-workspace
-- binary's existing staff-removal endpoint after a rollback.
CREATE FUNCTION revoke_professional_staff_assignments()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM revoke_professional_wedding_access(OLD.organization_id, OLD.account_id, NULL);
    RETURN OLD;
END;
$$;

CREATE TRIGGER professional_staff_remove_assignments
BEFORE DELETE ON professional_organization_staff
FOR EACH ROW EXECUTE FUNCTION revoke_professional_staff_assignments();
