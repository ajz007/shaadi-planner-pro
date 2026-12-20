# Professional pilot launch readiness — Phase 4B

## What is new

- /for-wedding-planners/demo: interactive, entirely fictional, read-only agency showing a portfolio, sample operations, templates, client portal and team. It never creates a wedding or accesses actual client data. The full existing guest planner sample remains separate.
- /for-wedding-planners/pricing: pay-per-wedding explanation, actual configurable packs or pilot-only enquiry. Public preview is deliberately separate from checkout. No test rates, secrets, order IDs, or order history are exposed. All existing server checkout gates apply; no public "buy" endpoint is added.
- Staff invitations show the exact existing seven-day expiry, copyable manual invitation text, and a user-operated email draft. No automatic message is sent. Generic link carries no invite secret; acceptance still verifies the invited Google account, and an owner must separately assign a wedding.
- Professional visitors who allow Site analytics can associate sanitized UTM source/medium/campaign labels from a public professional page with their first observed signed-in professional visit. Same-tab, same-origin only; no GA user ID, gclid, fbclid, email, free-form URL or cross-site cookie. Session storage expires after 24 hours, is cleared after submission or opting out. Unavailable or missing attribution is shown as Unattributed; no historical attribution is inferred. Existing GA consent is unchanged. Use ordinary campaign labels such as utm_source=google&utm_medium=cpc&utm_campaign=planner-pilot (avoid names or contact information).
- Admin campaign cohorts: one row per source/medium/campaign (top 50, including unattributed if among the top 50) for first observed professional visitors in the selected period. Each visitor falls in one **current** onboarding stage: no request, requested without observed approval, approved without organization, staff only, organization without active wedding, wedding without guests, or wedding with guests. Approval is recorded on visits, not an independent allowlist audit. Repeat projects and live purchased grants are overlapping milestones. This is a snapshot (existing organizations are included, retention can remove projects, recent cohorts have less time); not a chronological drop-off funnel or proof of a paid ad conversion.

## Rollout

No new sales or pricing are enabled by default. For a real pilot, retain SHAADI_PROFESSIONAL_PILOT=1 and SHAADI_PROFESSIONAL_ONBOARDING=1 plus the existing creator allowlist. To show reviewed real planned pack prices without enabling purchases:

    SHAADI_EXCEL_MODE=live               # existing live shop configuration
    SHAADI_PROFESSIONAL_CREDITS=1
    SHAADI_FAMILY_PASS_REQUIRED=1
    SHAADI_PROFESSIONAL_PUBLIC_PRICES=1
    SHAADI_PROFESSIONAL_CREDIT_PACKS=<reviewed quantity:amount-in-paise entries>

Do not copy illustrative test prices into production. Missing/invalid preview configuration hides public prices and does not block the existing shop. Turning off PUBLIC_PRICES hides them again. Actual sale still requires existing order and policy flags; do not change these until pricing/refunds/payment handling are approved. If prices are published while orders are paused, the page states they are planned pilot rates. Browser checkout remains owner-only and uses the server-authoritative quote.

Migration 052 adds one independent attribution table, no changes to existing records/entitlements. Old binaries ignore it. Unset onboarding to disable capture/submission, or opt out of Site analytics to clear browser-side attribution; stored aggregate records remain admin-only and account deletion cascades. The public sample, pricing information and manual invite-sharing improvements do not require live sales. No actual emails, purchases, credit grants or deploy performed as part of this PR.

CI: production frontend/route tests; real public pages at 390px and 1440px in Chromium and synthetic authenticated onboarding cases; public preview feature gating; PostgreSQL v51-to-v52 upgrade and older binary migration check; CSRF, account isolation, no retroactive attribution, idempotent labels and campaign stage count regression. After deployment verify canonical host and real Google sign-in, real team invitation acceptance, private test-credit checkout and expiry/retention. Do not enable live sales just to test.
