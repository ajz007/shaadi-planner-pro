# Professional workspace foundation (Phase 1A)

> Historical Phase 1A contract. Phase 1B extends staff removal and wedding association for newly created organization projects only; see [Professional wedding portfolio](PROFESSIONAL-WEDDING-PORTFOLIO.md).

## Rollout

The professional workspace is disabled by default. The application still applies additive migration 045 on startup, following the invitation-preview migration 044; it creates only new organization, staff and invitation tables. No existing wedding, account, invitation, guest or payment records are changed. The previous server can run against the expanded schema because existing tables and constraints are unchanged. The upgrade test seeds an existing version-44 wedding and a working family preview; it verifies the preview's content, slug and expiry before and after migration 045.

Before deployment, confirm version 044, if present, is the invitation-preview schema. If the old, unmerged professional pilot branch was deployed separately with version 044, stop and reconcile that database explicitly; do not renumber or delete its migration history manually.

To enable the pilot in a test environment (then a limited rollout after review):
- Set `SHAADI_PROFESSIONAL_PILOT=1`.
- Set `SHAADI_PROFESSIONAL_PILOT_EMAILS` to a comma-separated list of verified Google account emails approved to **create** organizations. An empty list permits no hosted account to create an organization. Local test sign-in permits creation only when the flag is on.
- An invited user with a verified Google account can accept their own invitation even if they are not an approved creator.
- Sign in using the existing My weddings flow. A Professional workspace link appears when the flag is enabled. Direct link: `/#professional`.
- An owner creates an organization and enters a teammate's Google email. No email is sent; ask the teammate to sign in with that exact address and open the professional workspace. The invite expires after seven days; withdrawal and removal are owner-only. Local test identities do not have verified Google emails, so actual invite acceptance requires a verified account or the isolated integration test.
- Disable the flag to remove the entry point and all professional endpoints. Do not drop the pilot tables or delete data as part of disabling the flag.

## Contract and safety

This slice creates organizations and owner/staff roles, invitation/acceptance, owner-only team views, invite withdrawal and staff removal. Only an explicitly approved creator can create an organization; retries with the same name are idempotent per owner. Owner is immutable in this slice. Organization staff have no implicit wedding access; existing wedding memberships, finance permissions, public guest links, family/invitation entitlements, checkout and refunds are unchanged. No personal wedding is attached to an organization automatically or manually in this phase. Removing staff revokes only professional membership and does not change actual wedding access. No account or organization deletion/ownership transfer endpoint is added.

The existing verified session is used for all new APIs, with same-origin writes, no-store responses and organization membership checks. Owner mutations and invitation acceptance serialize on the relevant organization row; invitations are bound to verified email and checked again when accepted. Staff do not receive member rosters or pending invite emails. There is no account lookup exposed to clients.

## Next slice (separate review)

1. Decide organization wedding ownership, employee departure, client access, and organization deletion before building organization-owned weddings.
2. Introduce a separately scoped wedding association/assignment model and read-only portfolio. Maintain the current personal wedding list and entitlement behavior.
3. Add new professional wedding creation and access checks, backed by explicit grants before commercial payment packs.
4. Establish real planner testing and measurement; no billing or pricing assumptions are introduced here.

If organizational ownership would require reinterpreting existing personal ownership, migration of existing wedding data, or changing current paid access, pause for product/authorization review rather than make those changes in this foundation.
