# Professional pilot approval and notifications

## Rollout / existing requests

The existing professional pilot + onboarding flags enable the admin review actions. A verified admin Google account configured by SHAADI_ADMIN_GOOGLE_EMAIL sees a direct link to **Professional pilot requests** in /admin. Existing SHAADI_PROFESSIONAL_PILOT_EMAILS allowlisted verified Google accounts retain their access. Accounts not on the allowlist can receive explicit approval tied to their stable verified Google account. Nothing automatically grants credits, issues payments, changes orders, assigns team access, or changes personal wedding permissions.

Enable transactional pilot emails after deploying this change:

    SHAADI_PROFESSIONAL_PILOT=1
    SHAADI_PROFESSIONAL_ONBOARDING=1
    SHAADI_PROFESSIONAL_PILOT_EMAIL_NOTIFICATIONS=1

The existing SHAADI_ADMIN_GOOGLE_EMAIL is the admin notification recipient. The existing shop SES sender / reply-to / AWS setup is used; the checkout configuration must instantiate the shop for email delivery. No separate SMTP credentials or changes to Razorpay purchasing flags. If the mailer is unavailable, queued messages stay saved and the admin page reports it. Email delivery is opt-in, disabled by default. No migration backfill emails are sent.

**For an existing pending request, such as Test Org, click Queue missing / retry failed email in the admin queue.** This queues its admin notice and applicant receipt once. Then click Approve or Reject request. The applicant can reload Professional workspace to see the decision; an approved account can set up an organization immediately without modifying the environment allowlist. If an older request is already reviewed, the queue action queues its current decision message instead. No email is sent by viewing the dashboard.

## Review and messaging rules

- Only the configured verified admin session, with a POST from the canonical origin and current decision version, can review. Target must be an existing verified applicant. Repeated identical decisions are idempotent; conflicting stale forms require refresh.
- Approved is terminal in this workflow. Rejected can be reconsidered and approved, retaining history. Rejecting cannot revoke existing creator approval, legacy allowlist permission or an owned organization. Staff and family access are unaffected. Editing a rejected request does not implicitly reopen/approve it.
- New applications queue one admin request notice and one applicant receipt in the same database transaction when notifications are enabled. Edits and retries don't create duplicate emails. Approval or rejection queues its corresponding transactional email. A pending rejection is cancelled if the account is approved before it is claimed. If already in flight, a prior rejection could arrive as well as the newer approval; the current workspace status is authoritative.
- The private admin page shows recent applications (pending decisions first, up to 100), effective approval, decision history, and per-message delivery status. A missing email or a definitive failed delivery can be queued deliberately. The worker claims rows across replicas using row locks and commits before contacting SES. Confirmed SES client refusal retries up to 3 attempts, 15 minutes apart. Unknown delivery or abandoned claims become uncertain, not automatically resent; follow up manually. SES acceptance does not ensure inbox delivery.
- Transactional messages only to the verified applicant and configured admin. No new marketing subscription, no duplicate messages on refresh, no account/wedding secret links. The approval email links to Professional workspace for normal verified login. It is a formatted page with a plain-text copy, and lists the next steps (professional_approved_email.html). When `all-in-one-en-v1` is in `SHAADI_SHOP_PRODUCTS`, it also has a private link to those files, the same ones a paid Family Pass includes. Agency owners also find the download on their agency page, whether or not emails are on. The link downloads them without signing in, only while that planner is approved or owns an agency; the other notices are plain text. No PII is sent to analytics.

## Compatibility and operational checks

Migration 053 only creates decisions and mail tables, explicitly registered in the existing migration runner. Existing v52 requests and credentials remain unchanged. No migrations rewrite weddings or entitlements. Older binaries ignore the new tables, but cannot recognize database-approved creators for new organization creation; if rollback is necessary, preserve those verified email addresses in the legacy allowlist first (existing organizations already created keep their own access). Prefer forward-fix; never drop decision or mail history. Unsetting notifications pauses the queue (records remain); pausing onboarding disables new applications/review actions but does not revoke existing approvals as long as the professional pilot remains enabled.

CI covers earlier family/professional regressions plus actual v52-to-v53 upgrade, old binary migration compatibility, private admin forms, CSRF and session isolation, approval/rejection/reconsideration, allowlist preservation, no credit issuance, old-request queueing, idempotent notices, safe retries, uncertain claim recovery and multi-worker claim isolation with synthetic email sender. Production SES delivery and real Google flow are post-deploy smoke tests. No actual email, applicant decision, credit grant, purchase or deployment is performed by this PR.
