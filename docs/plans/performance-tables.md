# Loading, tables and listing photos

Implemented 29 November 2026. Follow-up: [30 November interface and cost pass](ux-performance-review.md) adds server-side marketplace pagination and photo sizing; the public-browsing release made listing-image access conditional on publication and fixed Render direct-path refresh. This follows the calendar performance work and Jason's request for compact financial tables and expandable rows.

## Observed problems

- Desktop budget rows measured 89–90 px in the signed-in Mono theme. Wrapped titles, repeated type labels and secondary financial amounts inflated each line.
- The project budget's “Group / No group” looked like a tab switch. The shared select deliberately removed its native arrow without providing a replacement.
- My listings fetched full descriptions/template payloads, sales and inventory before the user opened anything.
- The feed requested 40 posts initially and signed media URLs twice. Hidden desktop-only panels still fetched on mobile.
- Project navigation used a full detail query covering the project, tasks, milestones, notes, activity and budget just to display a heading.
- New listings required a save/edit cycle before photos could be attached.

## Behaviour

| Area | Initial load | On demand |
| --- | --- | --- |
| Feed | 12 posts, first visible media eager | Further pages through the existing load-more control; media signed near the viewport; composer data on opening; desktop panels only when visible |
| Project shell | Shared project metadata only | Each project page fetches its own work; private budgets remain owner-only |
| My listings | Table columns and private project links | Expanding a row fetches description, photos and that listing's stock; every reopening revalidates. Editing loads the form separately. |
| Sales | Financial summary columns, item titles/IDs for complete search and listing filters | Expand a row for full line details, notes, delivery and payment information; reopen to refresh. Open sale retains the management workflow. |
| Money activity | Matching financial rows and cash totals | Open a row for related links and receipts; receipt metadata refreshes each opening, files receive short-lived signed URLs only when viewed. |
| Budget | Financial summary data needed for the entire hierarchy | 25 rows rendered per page; cost rows expand in place; forms and receipts load when opened. Group/project names still open the next budget level. |
| Listing detail | Listing and gallery | Reviews, purchase eligibility and more from the seller mount near the viewport. |

Visible marketplace images load eagerly; other images use native lazy loading. Below-fold feed entries/cards use `content-visibility: auto` to avoid unnecessary layout/paint. This does not replace data pagination or remove content from the DOM.

The data tables share compact spacing, aligned amounts and truncated titles with full titles available on hover or in expanded details. Desktop controls are 32 px high inside tables; coarse-pointer controls remain 44 px. Expanded details fit the scroll container on smaller screens. Calendar grids are excluded from these table styles.

“Budget group” is a labelled dropdown with a visible arrow and an “Ungrouped” option. Allocation and cost entry remain table rows, in the columns where the saved values appear.

## Totals and correctness

- Budget footers cover the **whole selected budget**, including rows hidden by search or pagination. The UI states this when filtering. Budget, Allocated and Unallocated are shown above the table.
- Sales footers cover all matching confirmed/completed sales, across all pages. Draft/cancelled orders are excluded and labelled. Gross total, net received and owing remain distinct.
- Money activity has separate Money in / Money out columns. Cash totals include paid/received/refunded records, omit unpaid/receivable entries, and exclude a parent cost when separate payment records exist. Different currencies have separate totals; no implicit conversion.
- Full financial summary records still load before totals are shown. Fetching only visible financial rows would produce misleading totals. A future aggregate API could return totals alongside a server-paginated row list; that requires equivalent permission checks and reconciliation tests.
- Marketplace browse still searches/sorts the complete retrieved metadata set. This change parallelises seller lookups; it does not claim server-side search or unlimited marketplace pagination.

## New listing photos

Photos can be chosen, previewed, removed and reordered before the first save. The form also provides a camera input. It accepts up to 10 JPG/PNG/WebP files, at most 10 MB each.

When publishing a new listing with photos, Flow saves a draft, uploads the photos, then publishes. Progress is explicit. A failed upload keeps the draft ID, chosen files and successful uploads for retry within the open editor. Each photo has a stable ID/path, so retrying after an unknown upload or cover response does not create another photo. The editor cannot close through Escape or its close button during a save. Uploaded photos remain public assets; financial receipts remain in their private bucket.

No file upload is presented as completed until the server confirms it. Existing optimistic record edits and rollback behaviour are preserved, including the new lightweight project/listing caches.

## Verification and limits

Regression tests cover deferred mounting, details refreshed on reopening, financial totals across pages/currencies, cost/payment deduplication, new-listing photo order, partial failure/retry, stable upload IDs, and forbidden uploads. Existing route and database permission suites remain required. The build checks lazy feature pages and separate listing, sale, money and rich-text editor chunks.

Baseline main JavaScript: approximately 545 kB minified / 160 kB gzip. The main application bundle remains approximately this size; this change primarily removes avoidable requests, delays secondary work and reduces rendering rather than claiming a root bundle reduction. Production round-trip latency and Core Web Vitals need field measurements; no percentage speedup is claimed from synthetic estimates.

## Live verification

The production pass measured budget data rows at **45 px**, down from **89–90 px** in the same desktop Mono view. The native select arrow is visible. Cost details and private receipt controls expand in the table; listing details fetch correctly, and the new-listing form shows Add photos / Take photo before a first save. No test listings, sales or payments were added to the live account.

A follow-up corrects Tailwind's output order, which initially overrode the compact table spacing and select appearance. The inline panel also leaves room for cell padding so it does not force a needless horizontal scrollbar. Activity opened from an allocation stays scoped to that allocation's project.

Direct-path refresh still returns a hosting 404. The Render connector requires confirmation of “Jason Keenan's Workspace” before the existing site's rewrite can be applied. The request is pending; application navigation does work. See [the routing diagnosis](../performance-and-loading.md#render-refresh-issue).

## References

- [web.dev: The performance effects of too much lazy loading](https://web.dev/articles/lcp-lazy-loading) — eagerly load visible content; reserve lazy loading for offscreen content.
- [TanStack Query: Request waterfalls](https://tanstack.com/query/latest/docs/framework/react/guides/request-waterfalls) — parallel independent requests and avoid unnecessary dependent fetches.
- [Chrome: Defer rendering heavy content](https://developer.chrome.com/docs/modern-web-guidance/guides/performance/defer-rendering-heavy-content) — defer offscreen rendering and reserve sensible intrinsic space.
