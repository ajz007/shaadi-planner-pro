# Professional onboarding and activation — Phase 4A

## Pilot flow

The public page at /for-wedding-planners now describes implemented professional projects, templates, operations and client portals. With onboarding disabled it retains the existing mailto enquiry; with onboarding enabled a new CTA opens /#professional and supports a fixed professional Google sign-in return. The fictional existing sample remains available without sign-in. Prices/sales are not enabled or changed.

Enable only in an intended pilot/staging environment:

    SHAADI_PROFESSIONAL_PILOT=1
    SHAADI_PROFESSIONAL_ONBOARDING=1

Existing approved creator email configuration remains the only authority for organization creation. Unapproved verified Google users can submit a business name, annual wedding-volume band and explicit permission to contact them about the request. A single application per account is safely updated; no automatic approvals, credits, payments or emails. Approval is still the existing server allowlist. Admin sees the latest 100 applications (all dates) and verified contact emails only on the existing authenticated admin page. For the first real wedding, an operator may grant one complimentary organization credit using the existing 3A CLI after the organization is created. Existing personal pass access is unchanged. Do not enable live pack sales as part of this release.

Approved first-time owners see business setup and an initial-project checklist. It uses visible active projects and current guest/portal/staff state; optional teammate/client steps never block wedding creation. Existing teammates are invited exactly as before. Automated invitation emails and a multi-organization demo are separate follow-ups.

## Measurement

Public GA page measurement and consent remain unchanged. The new planner_pilot_open_click event carries only placement; email and sample events retain their existing labels. A click is not an application, and submitted applications are not linked to GA identity or campaign parameters.

New first-party tables record distinct authenticated verified Google professional-home visit days (and whether creation was approved during a visit), and authorized organization-detail visit days (owner/staff flags, no personal wedding/client data). Refreshes and multiple devices on the same India day do not inflate visits. No tracking on feature-off routes, normal My weddings, unauthenticated requests, client portal or local test sessions. Optional tracking is best effort. Admin-only reporting applies the existing 7/30/90-day date selector.

- Home visitor counts are distinct accounts; returning means another observed day (earlier than period or multiple days within period). First observed is not necessarily a new user.
- The seven-day return denominator is first observed visitors in the period with a fully elapsed subsequent seven-day window. Numerator is those returning on a later tracked calendar day within seven days. Immature cohorts are excluded and zero denominator is visible.
- Actual submitted applications use original submission date; an edit never adds another lead. Applications displayed all dates, latest 100.
- Organization opening counts are distinct organizations; multiple days are distinct authorized detail opens, not all planner usage. Existing workflows can be used directly without a professional visit.
- Organization activation snapshot uses organizations created in selected period and their retained active weddings with guests, staff invite/join, template, published portal, repeated project, live purchase grant. These are independent milestones rather than a sequential funnel or totally historical event log. Retention/deletion can reduce current counts. Live purchase grant includes later refunds; no test purchases counted.
- Public GA metrics and authenticated metrics have different denominators; do not calculate a person-level conversion rate between them.

Privacy page describes explicit application/contact and private professional activity. No organization, account, guest or client identifiers are sent to Google Analytics.

## Compatibility & validation

Migration 051 adds three independent tables, no rewrites, backfill or payment configuration. All onboarding functionality is default-off behind the new flag (landing-page factual content update and privacy disclosure always apply). The pilot flag remains required. Pause by unsetting SHAADI_PROFESSIONAL_ONBOARDING; stored applications/metrics remain available in admin while professional pilot stays active. Existing family, invitation and checkout routes and independent permissions are unchanged. CI migrates from actual merged v50, exercises auth redirects and feature gates, consent, non-approval, application deduplication, account isolation, owner/staff activity, true cohort retention, first-project funding and private admin display, and runs earlier regression suites. Verify hosted real Google accounts, mobile flow, actual test payment before launch. No live deployments/approval/grant/payment made by this PR.
