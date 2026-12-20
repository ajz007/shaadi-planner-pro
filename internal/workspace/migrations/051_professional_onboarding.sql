-- Explicit pilot applications and minimal first-party professional usage.
-- Nothing in these tables grants access, changes payment or changes a wedding.
CREATE TABLE professional_pilot_requests (
    account_id uuid PRIMARY KEY REFERENCES workspace_accounts(id) ON DELETE CASCADE,
    business_name text NOT NULL CHECK (length(btrim(business_name)) BETWEEN 1 AND 120),
    wedding_volume text NOT NULL CHECK (wedding_volume IN ('starting', '1-5', '6-15', '16-30', '31+')),
    submitted_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX professional_pilot_requests_submitted ON professional_pilot_requests (submitted_at DESC);

-- One authenticated home visit per Google account and India calendar day.
-- Approved indicates the account was eligible to create an organization
-- on at least one visit that day. It is not an authorization source.
CREATE TABLE professional_home_visit_days (
    account_id uuid NOT NULL REFERENCES workspace_accounts(id) ON DELETE CASCADE,
    day date NOT NULL,
    approved boolean NOT NULL DEFAULT false,
    PRIMARY KEY (account_id, day)
);
CREATE INDEX professional_home_visit_day ON professional_home_visit_days (day, account_id);

-- Distinct organizations that opened their authorized detail page. Do not
-- store guest/client information or activity in the normal personal planner.
CREATE TABLE professional_organization_visit_days (
    organization_id uuid NOT NULL REFERENCES professional_organizations(id) ON DELETE CASCADE,
    day date NOT NULL,
    owner_opened boolean NOT NULL DEFAULT false,
    staff_opened boolean NOT NULL DEFAULT false,
    PRIMARY KEY (organization_id, day)
);
CREATE INDEX professional_organization_visit_day ON professional_organization_visit_days (day, organization_id);
