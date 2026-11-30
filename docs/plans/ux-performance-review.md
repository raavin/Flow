# Interface and operating-cost review

30 November 2026. Implementation follows the request to make the full photo-and-details listing the main marketplace view, and review the rest of Flow for usability and avoidable cost.

## Changes

| Area | Problem | Change and reason |
| --- | --- | --- |
| Listing details | Guests saw a reduced page and were sent to a second detail page for actions. | Public and account routes render the same full gallery, description, price, seller, delivery and reviews layout. Sign-in returns to that same item. Project and budget actions remain optional and account-only. |
| Photos | Covers without a photo-metadata row disappeared; large camera originals were uploaded unchanged. | Cover fallback, keyboard-accessible gallery, thumbnails and enlargement. New large listing photos are resized to a maximum 1920-pixel edge and encoded on-device; use the result only if smaller and the MIME type is preserved. Receipt uploads are unchanged. |
| Marketplace browsing | The account browse fetched all listings plus separate seller lookups, then searched/sorted locally. Category browse fetched five full catalogues. | One bounded public DTO request per page: 24 listings in account browse, 12 in category/public browse. Search, free-only and sorting run before the database limit. Search waits 300 ms and obsolete requests can abort. Unknown prices remain last in either price direction. Seller names respect public profile visibility. |
| Messages | Every refresh requested the entire conversation. The existing realtime listener had no corresponding database publication. | Fetch the latest 50 messages; load earlier history explicitly with a timestamp-and-ID cursor. Enable the existing member-protected table's publication. Refresh immediately on events/reconnection, poll every 60 seconds while connected, and fall back to 15 seconds on connection failure. A slow refresh remains because filtered DELETE events are not supported by Supabase. Hidden tabs neither mark incoming messages read nor refetch on each event. |
| Calendar | Every open account page re-fetched reminder data every minute, and the local clock kept running when hidden. | Poll reminder data every five minutes; existing local writes invalidate it immediately. The local clock still checks every 30 seconds while visible, pauses when hidden and catches up on return. Other-device edits can take up to five minutes to appear in reminders. |
| Overview | Loaded personal and business datasets together, showed zeros during loading, and repeated passive advice panels. | Mode-specific queries, clickable metrics with loading/retry states, plain headings and deferred notifications. Remove duplicate advice panels. |
| Jobs, plans, quotes | Project pickers fetched while their create forms were closed. | Fetch when the form opens. Reuse the two-minute in-memory directory cache across relevant pages; writes still invalidate cached data. |
| Listing edits | Public browse caches could keep an old title/photo after a local edit. | Invalidate public listing, saved-item and linked-event queries alongside the existing account queries. |
| Category / saved-item tools | The same route module eagerly included a money form even when browsing or changing settings. | Use the existing lazy money-form boundary. Category results reuse the photo-card list and common listing detail. |

No paid image transformation service, new host, background worker, AI call or analytics subscription was added. No existing photos were rewritten and no real account records were created for testing.

## Full-page pass

The existing registered-route coverage test checks every account page with representative fixture data, including accessible input names, broken links, invalid nested controls and failed requests. Public-route tests separately assert that visitors never read private tables. Source review covered the routes and their shared loading/navigation components.

| Pages reviewed | Result |
| --- | --- |
| Feed, post, profile, topics, inbox, conversation | Preserve social-first navigation and existing paginated feeds/near-viewport media. Fix conversation history, realtime delivery and refresh behaviour. |
| Projects; conversation, tasks, calendar, timeline, notes, listings, people, participants, availability, budget, updates | Retain the familiar project chooser and shared metadata query. The participants alias still redirects to People. Keep heavy editors and section-specific data out of unrelated project views. |
| Plans, plan detail, templates, template editor | Delay the hidden project picker. Retain manual templates and the optional AI plan; no AI service is enabled or charged. |
| Calendar and timeline | Keep RRULE recurrence, visible-range queries, cancellation and linked-project filtering. Improve the cross-app reminder polling; calendar edits continue to invalidate reminder data immediately. |
| Money overview, fund/project/allocation drill-down, activity and receipts | Keep compact tables, totals, scope-preserving links and detail fetched on expansion. Keep full receipt originals and signed private access. Do not calculate totals from only a visible page of financial rows. |
| Marketplace, kinds/categories, listing, seller/business profile, saved items | Consolidate listing details and images; bound browse queries; preserve local saves, account saves and return-to-listing sign-in. |
| My listings and sales, sale creation/detail, inventory | Retain expandable rows, lazy editors, confirmed server writes and retry IDs. Refresh public caches after edits. |
| Requests, quotes and request detail | Keep the action with the list. Defer create-form project/allocation data. Preserve private quote conversations. |
| Jobs, job detail and customer updates | Defer new-job project lookup; retain inline editing and shared money entry. |
| Notifications, search, settings, integrations, help, sign-in and onboarding | Preserve existing error/retry, debounced search, theme persistence and account cache isolation. Unavailable integrations remain clearly labelled; no credentials collected for unimplemented services. |
| Public feed, explore, posts, profiles, topics, search, marketplace, sellers, saved items, events, event detail, about, privacy and help | Preserve the public allowlist and sign-in gates. Full listing tests prove guest details do not fetch private tables. Event announcements remain separate from private calendar entries. |

This distinguishes source/fixture coverage from live visual inspection. Live inspection in this pass uses the available guest session; it is not a claim that every private page was visually retested against Jason's live data.

## Cost and correctness checks

- Healthy realtime conversations: periodic message refreshes drop from 240 to 60 per visible hour (75% fewer), plus event-triggered refreshes. Fallback remains 240/hour while disconnected. Loaded older pages may also revalidate; this is not a guarantee of a fixed request total.
- Reminder polling drops from 60 to 12 cycles per visible hour (80% fewer). Reminder firing still uses the local clock, and immediate local edits refresh the cache.
- Marketplace responses contain at most 24 lightweight records. Seller names are included in the same response. Paid template payloads, project IDs, internal financial metadata and unpublished items are excluded.
- Two targeted indexes support the actual conversation cursor and published-listing date order. Do not add every advisory-suggested index: unnecessary indexes consume storage and increase write work.
- Query caches stay in memory and are cleared when identity changes. No private response cache is persisted across accounts.
- Financial rows continue to be complete before totals are shown. If volume grows, the next step is a permission-checked aggregate API returning reconciled totals plus paged rows. Client-only pagination must not silently truncate totals.
- The application entry bundle is approximately unchanged (568.40 kB minified / 166.72 kB gzip); the build verifies 28 lazy page modules and separate heavy editors. These changes reduce requests, payloads and offscreen work, not a claimed measured Core Web Vitals improvement or a promised dollar saving.

## Validation

- Full automated suite: 393 tests across 58 files, including every registered account route and guest routes.
- Actual migration SQL executed in isolated PostgreSQL-compatible tests: publication exclusions, private seller details, sort/filter-before-page behaviour, bounded responses, quote ordering and disjoint stable-data pages.
- Gallery interaction, photo resize/fallback/retry, message cursor/cancellation, realtime disconnect/reconnect and old-thread cleanup tests.
- TypeScript, ESLint, production build and lazy-chunk checks required before release.
- Existing database security-advisor baseline: 21 warnings for callable authenticated SECURITY DEFINER functions and disabled leaked-password protection. This change does not broaden those functions' privileges. Password protection is a separate account setting; no paid plan change is made.

## References

- [TanStack Query: Important defaults](https://tanstack.com/query/latest/docs/framework/react/guides/important-defaults) — freshness, invalidation and focus refresh.
- [Supabase: Manage egress](https://supabase.com/docs/guides/platform/manage-your-usage/egress) — avoid unnecessary responses and large media transfers.
- [Supabase: Storage bandwidth](https://supabase.com/docs/guides/storage/serving/bandwidth) — size media appropriately and avoid repeated downloads.
- [Supabase: Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes) — publication setup, RLS and filtered-delete limitations.
- [Supabase: SECURITY DEFINER advisor](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable) and [password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) — remaining advisory context.

## Release verification

PR #27 deployed successfully on Render, commit `1991ccf548fe31961038aa7b31a4d0fc5bdcc3fa`. Migration `20261130034056` is applied; live checks confirm the DM publication is enabled, anonymous raw-table reads remain denied, and the security-advisor baseline is unchanged.

The live guest listing shows the full gallery/details layout, price, seller and delivery section. Its Message seller link returns sign-in to the same public listing. Direct-path reload succeeds. The inspected item has no uploaded photos, so gallery selection/enlargement is covered with fixtures rather than a claim about live photos. No app-origin errors appeared in the inspected console. A final visual cleanup hides empty related-listing sections and removes payment wording from free listings.
