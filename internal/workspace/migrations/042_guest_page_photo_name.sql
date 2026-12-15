-- The couple photo moves from weddings.guest_page_photo into wedding_photos.
-- The app moves existing photos itself (moveGuestPagePhotos), because it
-- reads each photo's size and may store it in S3. The old column stays empty
-- for new photos and is dropped once every photo has moved.
ALTER TABLE weddings ADD COLUMN guest_page_photo_name text REFERENCES wedding_photos(name) ON DELETE SET NULL;
