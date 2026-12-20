-- Explicit admin decisions and transactional mail outbox. Existing requests and
-- allowlisted creators are untouched. There is no migration-time email backfill.
CREATE TABLE professional_pilot_decisions (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES professional_pilot_requests(account_id) ON DELETE CASCADE,
    decision text NOT NULL CHECK (decision IN ('approved','rejected')),
    reviewed_by uuid REFERENCES workspace_accounts(id) ON DELETE SET NULL,
    reviewed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX professional_pilot_decisions_account ON professional_pilot_decisions (account_id,id DESC);

-- One logical message of each kind per application. A claimed or uncertain
-- delivery is not silently retried: SES SendEmail has no idempotency token.
CREATE TABLE professional_pilot_mail (
    account_id uuid NOT NULL REFERENCES professional_pilot_requests(account_id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('admin_request','applicant_received','applicant_approved','applicant_rejected')),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent','failed','uncertain','cancelled')),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    due_at timestamptz NOT NULL DEFAULT now(),
    claimed_at timestamptz,
    sent_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (account_id,kind)
);
CREATE INDEX professional_pilot_mail_due ON professional_pilot_mail (due_at,created_at) WHERE status='pending';
