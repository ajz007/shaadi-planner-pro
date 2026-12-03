ALTER TABLE wedding_memberships ADD COLUMN can_invite_family boolean NOT NULL DEFAULT false
    CHECK (role = 'co-organizer' OR NOT can_invite_family);

ALTER TABLE wedding_invites ADD COLUMN delegated_by uuid REFERENCES workspace_accounts (id) ON DELETE SET NULL
    CHECK (delegated_by IS NULL OR role = 'family');
