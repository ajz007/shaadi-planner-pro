# Professional credit checkout — Phase 3B

Depends on PR #154 (migration 050). All new sales are disabled by default. This PR adds a separate professional order store that never enters the old Family Pass/Excel order fulfillment table, owner-only checkout, server-configured package prices and verified payment fulfillment.

## Enable in test mode (after merging/deploying 3A and 3B)

Existing checkout credentials, private test code and receipt settings still apply. Set:

    SHAADI_PROFESSIONAL_PILOT=1
    SHAADI_FAMILY_PASS_REQUIRED=1
    SHAADI_PROFESSIONAL_CREDITS=1
    SHAADI_EXCEL_MODE=test
    SHAADI_PROFESSIONAL_CREDITS_ACCEPT_ORDERS=1
    SHAADI_PROFESSIONAL_CREDIT_PACKS=1:199900,5:749900,10:1299900,25:2499900

Prices above are illustrative paise examples (not committed production prices). Use explicit quantities/prices. Packs appear only to the organization owner. Buyer can resume pending orders or inspect receipts from Professional workspace. A pending order's amount and quantity remain fixed even if pack prices change. Test and live purchases/credits are isolated.

The existing signed Razorpay webhook and payment-status/callback verification are reused. Professional order capture verifies ID, amount, currency, captured state and zero refund; the paid order update, purchased grant and individual credits commit atomically. No client flag can mark a payment paid. Order data is separate, so old servers cannot accidentally fulfill these purchases. Existing non-professional orders are still processed through their original tables. Checkout GA events contain product/price only (no client, agency, guest or wedding details); admin live revenue includes the separate product.

## Refunds and operational decisions before launch

This implementation does not initiate refunds. The verified existing refund webhook records partial refund events for manual review (no automatic revocation because there is no agreed per-credit partial-refund allocation). A verified full refund revokes only that pack's unspent and spent credits. Redeemed weddings use the existing export-only/retention policy. Existing Family Passes and other packs are unchanged. If a provider captures and partially refunds a payment before any fulfillment, no credits are granted automatically: contact support for reconciliation.

Before live orders, confirm prices, displayed checkout/refund terms, partial-refund handling, taxation/invoicing and support process. Enabling live sales requires SHAADI_PROFESSIONAL_CREDITS_POLICY_READY=1 in addition to the feature flags. Do not enable it until reviewed.

## Pause / rollback

Unset SHAADI_PROFESSIONAL_CREDITS_ACCEPT_ORDERS first to pause new purchases and checkout openings; signed callbacks, status recovery, verified refunds and receipts still work. If necessary unset SHAADI_PROFESSIONAL_CREDITS to hide credits/redemption, retaining schema and data. Previous binary won't understand professional orders or their webhook notifications, so prefer flag-off/forward-fix; after a rollback, use purchase history/status to reconcile captured pending orders, and verify missed refunds with support. Never drop the order or credit tables and never migrate credits back to family passes. No live purchase or refund is made by this PR.
