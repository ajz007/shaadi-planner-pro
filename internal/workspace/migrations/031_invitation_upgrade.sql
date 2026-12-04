-- An Invitation Pack wedding can be upgraded to the Family Pass. The upgrade
-- order turns the wedding's invitation pass into a family pass in place and
-- is recorded here, so a refund of the upgrade can turn it back.
ALTER TABLE family_passes ADD COLUMN upgrade_source text UNIQUE;
