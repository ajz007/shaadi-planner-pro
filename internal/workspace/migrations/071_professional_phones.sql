-- Optional phone numbers for a planner's sign-up request, their agency, its staff
-- and each client. Everything saved before this has none, which is always allowed.
-- To undo this, run the earlier app version and:
--   ALTER TABLE professional_pilot_requests DROP COLUMN phone;
--   ALTER TABLE professional_organizations DROP COLUMN phone;
--   ALTER TABLE professional_organization_staff DROP COLUMN phone;
--   ALTER TABLE professional_organization_invites DROP COLUMN phone;
--   ALTER TABLE professional_organization_weddings DROP COLUMN client_phone;
--   DELETE FROM workspace_migrations WHERE version = 71;
ALTER TABLE professional_pilot_requests ADD COLUMN phone text NOT NULL DEFAULT '' CHECK (length(phone) <= 40);
ALTER TABLE professional_organizations ADD COLUMN phone text NOT NULL DEFAULT '' CHECK (length(phone) <= 40);
ALTER TABLE professional_organization_staff ADD COLUMN phone text NOT NULL DEFAULT '' CHECK (length(phone) <= 40);
-- Kept with the invitation until the person joins, then copied to their staff row.
ALTER TABLE professional_organization_invites ADD COLUMN phone text NOT NULL DEFAULT '' CHECK (length(phone) <= 40);
ALTER TABLE professional_organization_weddings ADD COLUMN client_phone text NOT NULL DEFAULT '' CHECK (length(client_phone) <= 40);
