# Release review — 3 December 2026

This review covers the registered public and member pages, frontend dependencies,
the linked production Supabase database and Storage configuration, and the Render
deployment. It is a targeted release review, not a penetration-test certificate or
a claim that every workflow has been exercised against live customer data.

## Changes implemented

| Area | Change and reason |
| --- | --- |
| Calendars | Public and member calendars use a thin loading line inside the calendar frame, stable date cells, large Inter dates, hover/focus shading and whole-cell date actions. Event links remain separate targets. Public loading no longer pushes the calendar down. |
| Mobile layouts | Keep post-label tooltips inside the feed, allow the admin fieldset to shrink, and contain screen-reader-only table labels inside their scrolling ledger. Financial columns remain aligned and scroll within the table. |
| Unfinished features | Remove unused AI examples, integration components and undeployed provider/API/webhook prototypes. Keep their history in Git and their product plans. Old Integrations bookmarks still open Profile. No active external integrations were disconnected. |
| Marketplace samples | Unpublish five sellerless sample listings without deleting them; stop seeding published demo listings into a real account. |
| Review integrity | Require an actual fulfilled, non-mock purchase with matching buyer, listing and seller. Protect review identity, timestamps and seller responses in PostgreSQL. Prevent clients from forging rating/sales totals. Correct the client eligibility lookup to `commerce_order_items`. |
| Private uploads | Enforce server-side MIME and file-size limits. Validate complete batches before upload, resize non-GIF images on the device, and attempt cleanup after partial failures. Originals are not sent to an image-processing service. |
| Profile settings | Refresh the shared account state after a successful save without clearing private caches or applying a late response to a different account. A failed refresh does not misreport the save as failed. |
| Messages | Coalesce bursts of realtime notifications into one inbox refresh, and cancel pending work on cleanup. Existing foreground/fallback checks remain. |
| Runtime stability | Move legacy business redirects into an effect. Place lazy component declarations after imports to avoid a development-module initialization error. |
| Dependencies and checks | Update `cross-spawn` to 7.1.2. Add pinned GitHub Actions for lint, types, tests, build and high-severity dependency auditing. Limit local test workers to avoid concurrent PostgreSQL-test memory spikes. |

## Database and cost findings

Three release migrations are applied to the linked Supabase project and stored in
`supabase/migrations/20261202*.sql`. They retain the existing private-data boundary.
Tests exercise owner/member/anonymous access and negative cross-account cases in
PostgreSQL through PGlite.

| Supabase finding | Before | After |
| --- | ---: | ---: |
| Uncached authentication checks in RLS | 100 | 0 |
| Multiple permissive-policy findings | 164 | 25 |
| Public authenticated security-definer function findings | 21 | 19 |
| Unindexed foreign-key findings | 87 | 83 |
| Unused-index findings | 35 | 39 |

Authentication identity is evaluated once per statement where it is independent
of the row. Row-dependent membership helpers are unchanged. Nineteen redundant
SELECT policies were removed only where an ALL policy had the identical predicate,
roles and mode. Policy count fell from 170 to 151. Four indexes support owner/time,
project/time and purchase/listing lookups. The increase in unused-index findings is
expected immediately after adding indexes, and is not a reason to remove them.

The remaining findings require workload-specific review. Multiple policies can
represent necessary owner/member/public access; security-definer helpers require
explicit authorization checks. Do not indiscriminately remove policies, add every
possible foreign-key index, or drop indexes unused in a small observation window.
Six tables with RLS but no client policy are intentionally inaccessible to clients.

All public tables checked have RLS. Storage buckets remain private. Unused OAuth
token/API-key RPCs and prototype integration tables no longer permit client access.
Message/DM images are limited to 10 MiB per object; post media to 25 MiB at Storage,
with stricter client limits for images. These are per-file limits, not a per-user
storage quota. Storage cleanup is best effort if a network request itself fails.

At review time the database was 18,361,491 bytes (about 17.5 MiB), and two post
objects totalled 4,809,138 bytes. This is a small dataset. Historical query samples
included `browse_flow` at about 104 ms over 139 calls, discovery candidates at
232 ms over nine calls, and search at 292 ms over four calls. These are different
query/role samples, not a benchmark or a before/after speed comparison. No cost
reduction percentage or production load-test result is claimed.

Lazy page and editor chunks, bounded queries, cancellation, cached signed URLs and
deferred off-screen rows are retained. The main production bundle is still above
Vite's 500 kB warning threshold; further work should use measured transfer/parse
profiles before splitting more code. There is no new paid service in this release.

## Verification

Final local validation passed: 531 tests across 77 files, lint, TypeScript,
production build and dependency audit (zero reported vulnerabilities). The build
verified 29 lazy page modules plus separate editor/form chunks. An isolated browser
sweep covered 68 routes at 1440 px and 390 px: 136 page checks with no page errors
or document-width overflow after the fixes. Deployment and CI status belong in the
release pull request.
The browser sweep uses test fixtures and rejects writes; it does not expose or
mutate production records. The calendars also receive separate date-click and
hover checks. Route coverage does not mean every mutation was manually performed.

Two PostgreSQL test workers were killed when the first final run competed with a
browser sweep for memory. The test script now caps concurrency at two; the complete
suite then passed. The earlier failed run is not counted as a passing run.

## Remaining release work

| Priority | Work | Why / completion condition |
| --- | --- | --- |
| Before open sign-ups | Configure production SMTP and verify confirmation/recovery delivery | Supabase currently uses its built-in test email service. A mailbox alone does not configure application email. |
| Before open sign-ups | Add and test a forgot/reset-password workflow | The current sign-in UI has no recovery flow. Require expired-link, wrong-user and successful reset checks. |
| Before open sign-ups | Verify abuse limits, moderation and account lifecycle | Confirm rate-limit/CAPTCHA choices, report triage, account deletion/export and the actual privacy/retention terms. Avoid adding paid controls without a decision. |
| Before relying on customer records | Document and test backup/restore | No restore drill was performed in this review. Record recovery ownership and retention. |
| Follow-up | Review password protection options | Email confirmation is enabled and anonymous sign-in is disabled. Leaked-password protection is disabled; the dashboard offers it on a paid plan. No plan upgrade was made. Secure password change/current-password requirements also need review with recovery. |
| Follow-up | Watch actual workload and storage growth | Use query plans, request counts and slow-query samples to prioritize remaining indexes and bundle changes. Add quotas/retention if upload growth warrants them. |
| Follow-up | Verify CI enforcement and security headers | Adding a workflow does not enable branch protection. Check deployed headers and repository rule enforcement separately. |

## Domain and email

`https://flow.alishus.com/` is verified in Render, has an issued TLS certificate,
and serves Flow. Its A record points to Render's `216.24.57.1`. An A record allows
the same hostname to carry mail MX/TXT records; a CNAME would conflict with those.
The approved additional-domain charge is US$0.25/month. Existing apex-domain
website/email records and the original Render URL are unchanged.

Mail DNS is configured through cPanel: MX points to `mail.flow.alishus.com`, that
host points to the existing mail server, and DKIM/SPF are published. SPF deliberately
does not authorize the Render web address. DMARC starts at `p=none`, which monitors
rather than rejects spoofed mail. Public DNS was checked independently.

The `hello@flow.alishus.com` form is prepared with a 500 MB mailbox quota. The owner
must choose and submit the new password before mailbox creation can complete.
Supabase's canonical Site URL now points to `https://flow.alishus.com` for auth
email links. Application SMTP credentials and delivery testing remain separate
setup steps; neither is implied by publishing DNS. Existing sign-ins are stored
per browser origin, so users moving from the Render URL will need to sign in again.

References: [Supabase RLS performance](https://supabase.com/docs/guides/database/postgres/row-level-security#rls-performance-recommendations),
[production checklist](https://supabase.com/docs/guides/platform/going-into-prod),
[Storage restrictions](https://supabase.com/docs/guides/storage/buckets/creating-buckets),
[SMTP](https://supabase.com/docs/guides/auth/auth-smtp),
[Render DNS](https://render.com/docs/configure-other-dns), and
[cPanel email routing](https://docs.cpanel.net/cpanel/email/email-routing/).
