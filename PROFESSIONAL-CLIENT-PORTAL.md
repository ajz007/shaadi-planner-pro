# Professional Phase 2B: client progress portal

## Workflow

Enable the existing professional pilot feature flag. In `/#professional`, an organization owner opens **Clients**, selects an active organization wedding and creates a private portal with an external-facing title and planner update. Select individual planner tasks and wedding events. Write separate client-facing labels, explicitly choose whether to share each milestone due date and review all shared text and selections. Publish or save a private draft.

The client sees a read-only checklist (live completion of selected tasks), an aggregate of **shared** milestones only, selected event dates/times/durations and the planner's curated update. Dates and times are venue-local. A task or event deleted from the wedding disappears from the portal. Changing its internal name will never change the client-facing label. Selection of a family-only event intentionally shares its time only with the invited clients; it never changes visibility on family/guest links.

Once published, invite a client's verified Google email. No email is sent automatically. Send the client the generic sign-in URL `/#client-portal` and tell them to sign in with the exact invited Google email, then accept their invitation. The seven-day pending invitation is bound to that verified email. Once accepted, it remains bound to the original verified Google account and matching email until revoked, unpublished, or the project becomes inaccessible. Expired/revoked invitations can be reissued intentionally; accepted invitations are not reset by duplicate invites. An owner can revoke access individually or unpublish immediately, including if a task selection has become stale. Republishing restores previously accepted, nonrevoked grants.

The portal has no public/forwardable access token. Client grants do not create wedding membership, staff membership, or any normal planner permissions, and never supersede existing independent membership. Every portal API checks the owner/project or accepted client identity, publication, active Family Pass retention/refund conditions, and organization ownership. Unpublished, refunded and expired projects are absent from the client's inbox and cannot be read. A successful response is no-store; the client view refreshes on focus or manually. Revocation prevents later requests; it cannot erase data already viewed or saved by a client.

Sensitive information remains in its original planner workflow: guest and family lists, phone/email details, vendor/finance/budget records, assigned people, internal task/event labels, venue addresses, invitation assets and guest/RSVP/share links are not exposed by this API. The planner must review manually written title, update and labels; software does not detect personal information in free text. Sharing limits are 50 selected milestones and 40 selected events per portal.

## Compatibility and validation

Migration 049 follows the already merged migration 048 (invitation reminders) and adds only independent client portal and invitation records referencing the existing organization-wedding association. No prior migration or wedding data, customer pass, checkout, invitations or direct family/team access is rewritten. Deleting a retained wedding cascades its portal and client grants. The normal sign-in and setup/admin redirects are preserved; only the explicit pilot clientPortal=1 Google sign-in request uses a fixed client-portal return destination. The feature flag hides the new endpoints when disabled, leaving the normal planner and guest links unchanged.

CI verifies upgrades from v44/v45/v46 as well as the exact merged v48 reminder-enabled release, preservation of an existing invitation reminder record, invitation reminder lifecycle, legacy API response compatibility, tenant/owner isolation, selected-item validation, verified-email acceptance/expiry/account binding, cross-origin write protection, independent membership preservation, unpublish/revoke, refund and retention behavior, previous migrator compatibility and frontend builds. Run a hosted staging/pilot test with real planner and separate client Google accounts before using it with clients.

## Scope

No client edits, approvals, chat, payments, vendor access, document sharing, automatic invitation emails, reminder system, branding, ownership transfer, or new professional billing model. No production deployment or pass grant is performed by this change.
