-- Some weddings divide a hotel's rooms between the two families. bride_rooms
-- is how many are the bride's side's; the rest are the groom's side's. Null,
-- the default, means the hotel isn't split.
ALTER TABLE wedding_hotels ADD COLUMN bride_rooms integer CHECK (bride_rooms BETWEEN 0 AND 500);
