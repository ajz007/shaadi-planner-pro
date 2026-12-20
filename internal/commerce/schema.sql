CREATE TABLE IF NOT EXISTS excel_orders (
    razorpay_order_id text PRIMARY KEY,
    mode text NOT NULL CHECK (mode IN ('test', 'live')),
    buyer_email text NOT NULL,
    product text NOT NULL,
    amount_paise integer NOT NULL CHECK (amount_paise > 0),
    currency text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    razorpay_payment_id text UNIQUE,
    paid_at timestamptz,
    receipt_due_at timestamptz,
    receipt_version integer NOT NULL DEFAULT 0,
    receipt_requested_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((razorpay_payment_id IS NULL) = (paid_at IS NULL))
);

CREATE INDEX IF NOT EXISTS excel_orders_buyer ON excel_orders (mode, buyer_email, paid_at DESC);
ALTER TABLE excel_orders ADD COLUMN IF NOT EXISTS workspace_account_id uuid;
ALTER TABLE excel_orders ADD COLUMN IF NOT EXISTS refunded_at timestamptz;
ALTER TABLE excel_orders ADD COLUMN IF NOT EXISTS includes_essentials boolean NOT NULL DEFAULT false;
ALTER TABLE excel_orders ADD COLUMN IF NOT EXISTS bundle_product text;
ALTER TABLE excel_orders ADD COLUMN IF NOT EXISTS checkout_landed_at timestamptz;
CREATE INDEX IF NOT EXISTS excel_orders_live_created ON excel_orders (created_at) WHERE mode = 'live';
CREATE INDEX IF NOT EXISTS excel_orders_live_landed ON excel_orders (checkout_landed_at) WHERE mode = 'live' AND checkout_landed_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS excel_orders_live_paid ON excel_orders (paid_at) WHERE mode = 'live' AND paid_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS family_pass_orders ON excel_orders (workspace_account_id, mode, created_at DESC)
    WHERE workspace_account_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS excel_orders_receipt ON excel_orders (receipt_due_at) WHERE receipt_due_at IS NOT NULL;

ALTER TABLE excel_orders ADD COLUMN IF NOT EXISTS meta_attribution jsonb;
ALTER TABLE excel_orders ADD COLUMN IF NOT EXISTS meta_next_attempt timestamptz NOT NULL DEFAULT now();
ALTER TABLE excel_orders ADD COLUMN IF NOT EXISTS meta_sent_at timestamptz;
CREATE INDEX IF NOT EXISTS excel_meta_pending ON excel_orders (meta_next_attempt)
    WHERE meta_attribution IS NOT NULL AND paid_at IS NOT NULL AND meta_sent_at IS NULL AND refunded_at IS NULL;

ALTER TABLE excel_orders ADD COLUMN IF NOT EXISTS meta_checkout_sent_at timestamptz;
ALTER TABLE excel_orders ADD COLUMN IF NOT EXISTS meta_checkout_next_attempt timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS excel_family_meta_checkout_pending ON excel_orders(meta_checkout_next_attempt)
    WHERE product='wedding-pass' AND mode='live' AND meta_attribution IS NOT NULL AND meta_checkout_sent_at IS NULL;

CREATE TABLE IF NOT EXISTS excel_checkout_events (
    razorpay_order_id text NOT NULL REFERENCES excel_orders(razorpay_order_id),
    event text NOT NULL CHECK (event IN ('checkout_opened','checkout_dismissed','payment_failed','refund_processed')),
    attempt_id text NOT NULL,
    amount_paise integer,
    recorded_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (razorpay_order_id,event,attempt_id)
);

-- Invitation Pack orders are bought for one invitation-only wedding.
ALTER TABLE excel_orders ADD COLUMN IF NOT EXISTS wedding_id uuid;
CREATE INDEX IF NOT EXISTS invitation_pack_orders ON excel_orders (wedding_id, mode, created_at DESC) WHERE wedding_id IS NOT NULL;

-- Keep professional orders separate from legacy fulfillment, even on binary rollback.
CREATE TABLE IF NOT EXISTS professional_credit_orders (
    razorpay_order_id text PRIMARY KEY,
    mode text NOT NULL CHECK (mode IN ('test','live')),
    organization_id uuid NOT NULL,
    buyer_account_id uuid NOT NULL,
    buyer_email text NOT NULL,
    quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 100),
    amount_paise integer NOT NULL CHECK (amount_paise > 0),
    currency text NOT NULL CHECK (currency='INR'),
    created_at timestamptz NOT NULL DEFAULT now(),
    checkout_landed_at timestamptz,
    razorpay_payment_id text UNIQUE,
    paid_at timestamptz,
    refunded_at timestamptz,
    receipt_due_at timestamptz,
    receipt_requested_at timestamptz NOT NULL DEFAULT now(),
    receipt_version integer NOT NULL DEFAULT 0,
    CHECK ((razorpay_payment_id IS NULL) = (paid_at IS NULL))
);
CREATE INDEX IF NOT EXISTS professional_credit_orders_org ON professional_credit_orders (organization_id,mode,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS professional_credit_orders_pending_pack ON professional_credit_orders (organization_id,mode,quantity)
    WHERE paid_at IS NULL AND refunded_at IS NULL;
CREATE INDEX IF NOT EXISTS professional_credit_orders_receipts ON professional_credit_orders (mode,receipt_due_at)
    WHERE receipt_due_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS professional_credit_checkout_events (
    razorpay_order_id text NOT NULL REFERENCES professional_credit_orders,
    event text NOT NULL CHECK (event IN ('checkout_opened','checkout_dismissed','payment_failed','refund_processed')),
    attempt_id text NOT NULL,
    amount_paise integer,
    recorded_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (razorpay_order_id,event,attempt_id)
);
