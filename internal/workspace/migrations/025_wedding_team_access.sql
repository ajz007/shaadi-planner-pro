ALTER TABLE wedding_memberships ADD COLUMN finance_access text NOT NULL DEFAULT 'none'
    CHECK (finance_access IN ('none', 'view', 'edit') AND (role = 'co-organizer' OR finance_access = 'none'));
