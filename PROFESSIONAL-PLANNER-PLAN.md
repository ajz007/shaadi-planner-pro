# Professional wedding planner: product and engineering plan

Status: proposed roadmap and Phase 0 pilot implementation. Based on the repository state at main commit `7637ecbf6f904ae2f324e17bbc9e9d6c3346be07`. No change to personal wedding ownership, family checkout, invitation pricing, or production data is part of Phase 0.

## Product hypothesis

Focus first on independent wedding planning teams that handle several weddings each year and coordinate guest logistics, accommodations, transport, timelines, RSVPs and vendors. Their recurring work is the opportunity; an invitation-only reseller is a distinct second segment with a smaller workflow. Do not replace the family product or assume willingness to pay until planners actually use the system on client weddings.

Sell the outcome (fewer spreadsheets and WhatsApp follow-ups, one shared source of wedding information), not a generic CRM. Do not promise firm administration, white-label features or professional billing before those exist.

## Audit: reuse before building

| Capability | Existing code / model | Professional gap |
| --- | --- | --- |
| Account & wedding creation | `internal/workspace/migrations/001_workspace.sql`, `Workspace.tsx` | Accounts are individual; a wedding has one owner and wedding-specific members, not an agency owner. |
| Multi-wedding entry | `GET /api/workspace/weddings`, `Workspace.tsx` | Existing authorized wedding list; Phase 0 adds search, plan type and date sorting. No cross-wedding workload, status or organization management. |
| Guest data & RSVPs | `WorkspaceGuests.tsx`, `WorkspaceRSVP.tsx`, CSV and workbook import | Reuse; validate bulk workflows, deduplication and client handoff with planners. |
| Hotel & travel logistics | `RoomPlanner.tsx`, `WorkspaceTransport.tsx`, `WorkspaceLogistics.tsx` | Reuse per wedding; avoid introducing a cross-client guest directory. |
| Schedule & tasks | `WorkspaceRunSheet.tsx`, `WorkspacePlanning.tsx`, `ScheduleBoard.tsx` | Reuse; later aggregate only authorized counts, deadlines and assignment status. |
| Budgets & vendors | `WorkspaceFinance.tsx`, `WorkspaceBudget.tsx`, `WorkspaceSettleUp.tsx` | Reuse; do not expose client/vendor financial information across projects. |
| Collaborators | `workspace_team_access.go`, migrations 025 and 026, `WorkspaceTeamAccess.tsx` | Existing wedding owner/co-organizer/family roles, finance permission and delegated family invitations. Need organization membership plus explicit wedding assignment, client boundaries and revocation. |
| Import/export & sample | `WorkspaceImport.tsx`, `WorkspaceDemo.tsx`, `/#demo` | Reuse demo for lead discovery; add safe, reusable setup templates later (no copying personal data). |
| Invitation creation | `web/src/invitations/`, `web/src/studio/` | Reuse designs, draft/publish/video/guest flow. Later investigate client-approved previews and reseller branding. |
| Payment/access | `020_family_passes.sql`, `FamilyPass.tsx`, `internal/commerce/` | Account-scoped family pass, invitation pack, upgrades and refund lifecycle already exist. Need a separate organization entitlement design: avoid silently treating a family pass as an agency credit. |
| Funnel | `028_invitation_funnel.sql`, `workspace_funnel.go`, `shopAnalytics.ts`, `ShopMeasurement.tsx` | Existing backend invitation stages and GA4 page events. Reconcile before adding instrumentation; add distinct planner CTA/activation events, no guest/client details. |

## Phase 0 — validate with the current product (this PR)

- A pilot page at `/for-wedding-planners`: real existing features, links to the fictional sample, prefilled email enquiry, no purchase promise. Linked from footer; noindex during the pilot. It is accessible via an outreach link, not an SEO launch.
- Two GA4 events (`planner_pilot_contact_click`, `planner_demo_click`) with placement only; respect current analytics choices. A mailto click is **not** a submitted lead. Use the actual mailbox / an outreach log to verify enquiries.
- Improve My weddings for accounts with multiple weddings: locally filter only server-authorized list entries by name and invitation/full planner, sort by calendar wedding date and reset. Preserve the original default list, roles, refunded/export-only behavior, and existing create/join flows. No cross-wedding data fetch.
- Add a route/caching regression test, focused filter tests and CI build.

Acceptance: a visitor can navigate from the direct pilot URL to a working sample, email the pilot contact, opt out of analytics, and keep visiting the existing family product. A signed-in user with two or more weddings can locate one without exposing new records; a user with one wedding sees the old list.

Pilot recruitment: conduct 10-15 conversations and seek 3-5 teams willing to try an actual wedding. Ask about annual volume, tools used, number of teammates, client involvement, repeated tasks, support requirements and payment preference. Record qualified enquiries, booked demos, trial project creation, import, colleague invited, return within a week, and explicit willingness to pay. These counts are validation targets, not predictions. If interviews reveal invitation production rather than operations as the core problem, validate that as a separate product/offer.

## Phase 1 — organization workspace and wedding portfolio

Build in small reviewable PRs. Suggested conceptual model (not a committed migration):
- `organizations`: stable ID, display name, created timestamp.
- `organization_memberships`: organization + existing workspace account, org owner/admin/staff; active/revoked status or explicit invitation lifecycle.
- A nullable `organization_id` on weddings or a unique organization-wedding mapping. Personal weddings remain unattached by default. No bulk auto-transfer of wedding records. An organization wedding's lifecycle must not depend on one employee's continued membership.
- Explicit wedding assignment for staff, using a carefully audited bridge to existing wedding memberships. Client members remain wedding-scoped, never implicitly organization members. Retain existing finance permission rules; an org admin's ownership/finance visibility is an explicit product and security decision.
- Atomic organization and initial-owner creation, invitation accept/revoke, member removal and auditable assignment. Reuse authentication, session and identity. Do not rely on a client-supplied organization ID or role.
- Default deny and server-side checks on every wedding read/write/export, invoice, guest access and invitation. Audit the existing owner-only logic in workspace/team access, commerce and admin. Removing an employee must revoke all derived access; guest/public token links need their existing independent scope and expiry. Resolve owner transfer and organization deletion before migration is enabled.
- Start with a read-only portfolio API aggregating authorized wedding name, date, agency staff assignment and safe status/counts; use batched queries without N+1 guest/vendor requests. Paginate by date/ID if volume requires. Do not include personal guest details, finance amounts or other clients in summaries.
- UI: switch between Personal and Professional workspaces; select portfolio wedding cards, search/date/role/status, create a new organization wedding; staff management is owner/admin only. Maintain existing per-wedding UI and links.
- Add an opt-in pilot feature flag / allowlist; no cross-account changes until deployed and tested with seeded fixtures.

Acceptance: two organizations plus a personal account can create/view only their own weddings, assigned employees cannot guess IDs or get unassigned weddings, client cannot browse portfolio, revoked users lose access, owner departure has a tested transfer flow, and users without an organization retain existing behavior. Include PostgreSQL migration tests, API isolation tests (including exports and finances), frontend E2E and rollback/forward-fix documentation.

## Phase 2 — repeatable paid delivery

Only after evidence of repeat usage and a credible paid pilot:
- Establish organization wedding entitlements separate from family passes and invitation packs, with immutable grant/use/revoke records. Write explicit business rules for trial, wedding creation, archive, renewals, retries, upgrades and refunds. Prefer grants that can be manually issued to pilot organizations before automating checkout.
- Define a uniqueness constraint and idempotency keys for payment webhook/grant and redemption; reserve and consume a credit in the same transaction as wedding creation. Test simultaneous redemptions, duplicate webhooks, failure rollback, refunds and unsettled grants.
- Use the repository's existing verified payment practices. Do not mark payments from client callbacks or expose internal prices as authority; validate provider IDs and amount/currency on server.
- Duplicate only a reusable template (task lists, function types, run-sheet structure, safe defaults) into a newly created wedding. Never copy client identity, guests, contact numbers, hotel bookings, vendor payment details, invitations or payment records. Provide explicit archive/restore and retention/export rules, with no implicit deletion.
- Pilot with a manually quoted, per-wedding or prepaid pack offer. Test pricing and usage before introducing monthly/annual subscription billing. Avoid lifetime/unlimited commitments until support, invitations/video costs and storage economics are understood.

Acceptance: paid entitlement is consumed exactly once, independent of family checkout; retries are safe; refunded access behavior remains consistent; a planner can set up a repeat wedding without inheriting another client's private data.

## Phase 3 — proven workflow improvements

Depending on pilot feedback, add client-facing share/approval flows and optional firm branding, dashboard deadlines, cross-wedding team workload, reusable task/function templates and onboarding. Evaluate invitation-only agency packs separately. Do not build a CRM, lead marketplace, vendor marketplace, accounting platform, complex subscription system or full white-label domain management without evidence they unblock sales or retention.

## Measurement and operating cadence

Funnel: targeted outreach -> pilot landing -> demo click -> actual enquiry -> demo booked -> first real wedding -> import/guest list -> team invite -> weekly return -> second wedding -> paid verified transaction. Separate invitation-only vs full-planner usage. User-level activation should be calculated from authenticated backend actions under existing privacy rules, not inferred from aggregate GA4 events or contact clicks. Never send names, emails, phone numbers, wedding IDs or client detail to GA4. Existing invitation funnel daily counts can answer stage progression directionally but are not person-level cohorts.

For pilot feedback, track which workflow was formerly manual, time to first value, problems, actual repeat use, expected price and support time. Continue to offer the existing personal planner and Excel kits while this is being validated.
