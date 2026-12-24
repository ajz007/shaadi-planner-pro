-- A call sheet for each vendor of a wedding: which functions they work at, when to
-- arrive and who to ask for. The link's address is kept so it can be sent again;
-- it is empty while the sheet isn't shared.
-- To undo this, run the earlier app version and:
--   DROP TABLE wedding_call_sheet_functions; DROP TABLE wedding_call_sheets;
--   DELETE FROM workspace_migrations WHERE version = 61;
CREATE TABLE wedding_call_sheets (
    wedding_id uuid NOT NULL,
    vendor_id uuid NOT NULL,
    share_token text UNIQUE CHECK (share_token ~ '^[A-Za-z0-9_-]{43}$'),
    contact_name text NOT NULL DEFAULT '',
    contact_phone text NOT NULL DEFAULT '',
    notes text NOT NULL DEFAULT '',
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (wedding_id, vendor_id),
    FOREIGN KEY (wedding_id, vendor_id) REFERENCES wedding_vendors (wedding_id, id) ON DELETE CASCADE
);

CREATE TABLE wedding_call_sheet_functions (
    wedding_id uuid NOT NULL,
    vendor_id uuid NOT NULL,
    function_id uuid NOT NULL,
    arrive_at time,
    PRIMARY KEY (wedding_id, vendor_id, function_id),
    FOREIGN KEY (wedding_id, vendor_id) REFERENCES wedding_call_sheets (wedding_id, vendor_id) ON DELETE CASCADE,
    FOREIGN KEY (wedding_id, function_id) REFERENCES wedding_functions (wedding_id, id) ON DELETE CASCADE
);
CREATE INDEX wedding_call_sheet_by_function ON wedding_call_sheet_functions (wedding_id, function_id);
