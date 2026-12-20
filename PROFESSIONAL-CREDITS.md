# Professional wedding credits — Phase 3A

The pilot is opt-in and never converts existing wedding records, Family Passes, Invitation Packs or pricing. This PR implements the organization entitlement, complimentary grants, balance/grant history and atomic redemption. Self-service Razorpay packs, checkout receipts and automatic refund processing are Phase 3B; no prices or live credit sales are enabled here.

## Rules

- One non-expiring wedding credit unlocks one full planner project. A credit belongs to one organization and checkout mode (test/live), not one employee.
- The organization owner explicitly chooses an organization credit or an available personal Family Pass during project creation. Existing Family Pass flow remains available and independent.
- An authorized wedding creation locks the organization, selects an unused credit, creates the existing full planner and associates the project and credit in one transaction. A creation key can be retried without consuming another credit. Templates use the same transaction.
- Credits do not come back when the wedding is deleted. Existing access and retention are reused (through wedding date + 90 days); a future revoked credit would follow the existing export-only window. No revocation endpoint is added in this PR.
- Separate test and live credits. The owner-only grant history shows granted, available, redeemed and revoked counts. Redeemed includes credits that might later be revoked. Staff and clients cannot read the credit ledger or spend credits.

## Rollout

Deploy with SHAADI_PROFESSIONAL_CREDITS unset (default). Schema 050 is additive: two empty tables and an additional branch of the existing entitlement view. No prices, sales or new credit grants are automatic.

For a test deployment, set SHAADI_PROFESSIONAL_PILOT=1, SHAADI_FAMILY_PASS_REQUIRED=1, SHAADI_EXCEL_MODE=test (existing checkout settings), and SHAADI_PROFESSIONAL_CREDITS=1. Approved pilot owners can create organizations as before. The operator can grant a complimentary credit using the existing deployment database connection, after migration:

    shaadi-planner grant-professional-credits test <organization-uuid> 1 PILOT-001

Use a unique support case for each grant. Exact retries are idempotent; conflicting organization, mode or count are rejected. Quantity must be 1–100. The command requires DB credentials, not a public/admin HTTP endpoint. No real credits are granted by this change.

Only enable live credit redemption after confirming the test upgrade, data isolation, retry, and access tests. Don't set a live credit sales flag; checkout doesn't exist yet. Suggested packages (not final pricing): 1/5/10/25 weddings, configurable prices in Phase 3B.

## Compatibility and rollback

The two original view branches remain identical. Old wedding rows, member access, checkout and reminder data aren't changed. The first-family-wedding offer now recognizes professional credit-backed full weddings as entitled projects rather than previous unentitled family weddings. It uses the same access view, which also exists on v49.

To pause redemption, unset SHAADI_PROFESSIONAL_CREDITS, keeping schema 050 and the current binary. Existing credit-funded weddings will continue to work through the shared entitlement view. An older binary can migrate against the expanded schema, but after live credit redemption an older binary's family-offer query cannot distinguish credit-backed weddings from old free weddings. It could incorrectly suppress a planner's personal first-wedding discount. Prefer flag-off/forward fix rather than reverting to an old server after redemption. No downward migration or dropping ledger tables.

The follow-up checkout PR must keep order price/quantity immutable, isolate professional orders from personal payment fulfillment, verify Razorpay capture server-side, grant exactly once on payment, and handle verified full refunds without accidentally revoking personal entitlements. Partial refunds need an explicit policy before accepting live payments.
