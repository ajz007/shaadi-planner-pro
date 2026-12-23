-- A number to call for each pickup. Existing pickups start without one.
ALTER TABLE wedding_pickups ADD COLUMN driver_phone text NOT NULL DEFAULT '';
