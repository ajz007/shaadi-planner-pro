# Professional workflow: reusable templates and operations dashboard (Phase 2A)

> Phase 2B adds a private, read-only client progress portal. See [Professional client portal](PROFESSIONAL-CLIENT-PORTAL.md).

## Pilot workflow

Keep the existing professional-pilot feature flag and approved-creator configuration. From `/#professional`, select an organization. Projects and Team retain Phase 1B functionality. Operations is available to its owner and assigned staff; Templates is owner-only.

### Templates
- Create a template manually or load an editable structure from one currently accessible organization wedding. Review, edit, remove or add events and tasks, and explicitly confirm that all free-text labels are reusable and do not contain client details. The system cannot automatically detect personal information in free text.
- A template stores only event names, relative calendar-day offsets, local start times, optional duration and family-only visibility; task titles, optional relative due days and links to the template's own events. A task with no deadline remains undated. All new tasks start incomplete, unassigned and non-claimable. The new wedding's local timezone and date determine actual timestamps.
- Limits: 30 templates per organization, 40 events and 200 tasks per template, offsets within +/-730 calendar days. A source larger than these limits cannot be silently truncated; create a smaller reusable structure manually. A non-existent local event time (e.g. a daylight-saving gap) is rejected, not shifted.
- It never copies actual guest names/contact records, payments/finance, venue/address records, vendor documents, membership or staff assignment, completed/claimed status, invitation assets, RSVP/share tokens, imported workbook records, readiness people/items, or existing run-sheet activities. Free-text labels are included only after explicit owner review.
- Select a template when creating a **new** wedding in Projects. The existing Family Pass requirements, confirmation, retention, refunds and idempotency remain. Applying the template and consuming a pass are one transaction. The organization owner must use the current template revision, even when editing/deleting from another browser; retrying a successfully created wedding returns the existing ID.
- Editing or deleting a template never mutates weddings previously created from it. Personal weddings, refunded/expired weddings and other organizations cannot be source projects. No template is applied to an existing wedding or shared across organizations.

### Operations
- Live portfolio totals: incomplete tasks, overdue tasks, tasks due today or next seven venue-calendar days, incomplete tasks without a currently joined assignee, and events beginning in the next 14 days.
- Per-wedding workload, prioritized deadlines and upcoming event list with direct links into the existing planner. The project filter scopes deadlines and events server-side. Each list is capped at 50; per-project counts remain complete. No background reminders or notification system are introduced.
- Owner sees all active projects in their selected organization; staff see only explicitly assigned active projects with genuine wedding membership. Independently granted access remains valid in the normal planner but does not reveal a project in the agency dashboard. Export-only refunded and deleted/expired projects are excluded.
- This is a read-only operational view, not a separate task system. Edit/complete tasks and events in the existing wedding. Refresh on focus or manually.

## Compatibility and release
Migration 047 creates only the independent organization template table. Existing wedding records, roles, invitations, payments and prior migrations are not modified. No changes to family or invitation-only creation requests; no changes to Family Pass or agency billing. Old Phase 1B binaries do not expose the new routes and continue to work with the expanded schema, including existing weddings created from templates. Disabling the professional flag hides routes without deleting data.

The CI workflow checks the existing v44/v45 upgrade paths, a dedicated database prepared by the merged v46 binary, feature-off response compatibility, template calendar and permission checks, pass isolation/retry, independent template edits/deletion, operational metrics and assignment isolation, refunded projects, and old migrator startup. Test with separate real Google accounts in a staging/pilot environment before onboarding clients.

## Deferred features
A client-facing progress portal, dedicated planner subscriptions/credits, fully reusable run sheets/vendor catalog, automated reminders, project transfer/handover, and white-label branding are separate product decisions. This phase does not grant passes, deploy anything, or change commercial terms.
