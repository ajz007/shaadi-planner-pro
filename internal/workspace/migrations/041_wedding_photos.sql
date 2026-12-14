-- The family's own photos for invitations and Save the Date. The bytes live
-- in the private video bucket under photos/ when SHAADI_PHOTO_BUCKET is set,
-- and in data otherwise (local runs and tests). name is the SHA-256 of the
-- wedding id and the image, so a photo's address never changes and nobody can
-- work it out without having the photo.
CREATE TABLE wedding_photos (
    name text PRIMARY KEY CHECK (name ~ '^[0-9a-f]{64}$'),
    wedding_id uuid NOT NULL REFERENCES weddings(id) ON DELETE CASCADE,
    bytes integer NOT NULL CHECK (bytes BETWEEN 1 AND 409600),
    width integer NOT NULL CHECK (width BETWEEN 1 AND 1600),
    height integer NOT NULL CHECK (height BETWEEN 1 AND 1600),
    object_key text CHECK (object_key ~ '^photos/[0-9a-f-]{36}/[0-9a-f]{64}\.jpg$'),
    data bytea,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((object_key IS NULL) <> (data IS NULL))
);
CREATE INDEX wedding_photos_wedding ON wedding_photos (wedding_id, created_at);

-- S3 objects of deleted photos, removed by the app's cleanup loop. A trigger
-- fills it, so photos deleted with their wedding are covered too.
CREATE TABLE photo_object_deletions (
    object_key text PRIMARY KEY,
    queued_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION queue_photo_object_deletion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.object_key IS NOT NULL THEN
        INSERT INTO photo_object_deletions (object_key) VALUES (OLD.object_key) ON CONFLICT DO NOTHING;
    END IF;
    RETURN OLD;
END
$$;

CREATE TRIGGER wedding_photos_queue_object_deletion AFTER DELETE ON wedding_photos
    FOR EACH ROW EXECUTE FUNCTION queue_photo_object_deletion();
