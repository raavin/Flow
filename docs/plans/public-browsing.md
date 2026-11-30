# Public browsing and events

Status: implemented and deployed, 30 November 2026. [Implementation PR #25](https://github.com/raavin/Flow/pull/25).

Flow should work as a social network before someone creates an account. The home page opens the public feed. Projects, planning and money remain optional steps after a conversation. Public content has its own small navigation: Feed, Explore, Marketplace, Search, Events and Saved. Existing workspace navigation stays intact.

## References and decisions

Reviewed 30 November 2026. These sources inform the design; Flow does not import their data or assume their exact implementation.

| Reference | Relevant behaviour | Flow decision |
| --- | --- | --- |
| [Bluesky public web view](https://bsky.social/about/blog/12-21-2023-butterfly) | Posts can be opened and shared without signing in; profile visibility has a separate control. | Read first, sign in when replying, following, messaging or doing work. Give authors a public visibility control. Unlike Bluesky's open protocol, Flow enforces private data access at its database boundary. |
| [X public and protected posts](https://help.x.com/en/safety-and-security/public-and-protected-posts) | Public and restricted audiences are distinct; changing audience changes access. | Explicit “Public — anyone” versus “Flow members”, followers, project and private audiences. Do not silently expose older member-visible posts. |
| [X bookmarks](https://help.x.com/en/using-x/bookmarks) | Bookmarks are private. | A guest Save is a local bookmark, never a queued public like or follow. Account post bookmarks move to a separate owner-only table. |
| [Meta public content taxonomy](https://developers.facebook.com/docs/content-library-and-api/content-library-api/overview/) | Public profiles, posts/comments, events and marketplace listings are separate public surfaces. | Expose the corresponding read-only surfaces where Flow has them. This documentation describes Meta's research API, not a guarantee that all Facebook browser pages are accessible without login. Private Flow projects are not reclassified as public groups. |
| [Eventbrite event creation](https://support.eventbrite.com/hc/en-us/articles/34824366421522-Create-an-event) | Event details/date/location and ticket types are related but separate; tickets can be free or paid. | A public event can stand alone. Tickets or bookings link to a marketplace listing; a launch date can link to its product. Prices come from that listing, not a second event price field. |
| [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [storage access](https://supabase.com/docs/guides/storage/security/access-control), [OWASP authorisation](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) | Authorisation must be enforced server-side for each resource, including attachments. | Anonymous access is an allowlisted read API, not a copy of the authenticated application with buttons hidden. |

## Public and private boundaries

| Surface | Logged-out visitor | Signed-in account |
| --- | --- | --- |
| Feed, post, replies, public profile, topics and search | Read explicitly web-public content; search is scoped to the same audience. | Same public view, subject to blocks, with links into conversation/actions. |
| Marketplace, listing, seller and public reviews | Published content only; no drafts, inventory, internal project links, paid template payloads, orders or financial metadata. | Contact seller/use template through existing account workflows and permissions. |
| Events list, month view and event page | Published announcement fields only. Save locally. | Save privately or add a private calendar copy. |
| Saved | Public identifiers and display settings on this browser only. | Owner-only bookmarks and unassigned saved marketplace items. Project-linked saved items remain in the workspace. |
| Projects, private calendars, DMs, money, receipts, sales and integrations | No raw table reads or action access. | Existing authentication, ownership and membership controls. |
| About, Help, Privacy | Readable without an account. | Same. |

Public page titles use the content's name: Feed, Events, Marketplace, Saved. There are no campaign-style headings and no financial tools in guest navigation. Listings and events remain reachable from search and from each other.

## Events, launches and marketplace links

1. Create or open a calendar entry, then choose **Public event**. Only the entry owner can publish it.
2. Choose **Event** or **Launch date**, and provide a public title, description and location. Private notes, meeting links, guests and project details are not prefilled or copied.
3. Select **Free**, **Tickets or booking required**, or **Not applicable**. A booking requires a published marketplace listing owned by the organiser. Free events and launch dates do not need a listing.
4. Link a booking, product or other related listing if useful. The event displays the listing's current price and leads to its existing seller-contact workflow. The listing displays the related events and launch dates. No duplicate price or second public event date is maintained in the listing.
5. Publish one occurrence. A recurring private event does not automatically publish its entire series. Updating the calendar does not silently publish private changes; use **Update public event** to update the announcement.
6. Visitors can save the event locally. Signing in allows **Add to my calendar**, which creates one private copy with a link back to the public announcement. This is not a ticket, RSVP, payment, capacity reservation or subscription to automatic date updates.
7. Unpublish removes the announcement from subsequent public reads. Unpublished listings stop appearing in the event's booking/related link. Removing the linked listing unpublishes an event that requires booking details. Existing personal calendar copies remain with their owners.

Event publishing keeps a deliberate public snapshot separate from the private calendar. This is an audience boundary, not an automatic private-to-public sync. Native calendar events continue to use the existing RRULE, exceptions and timezone logic. Public browsing uses bounded date ranges, exclusive all-day end dates, overlap checks and stable pagination. The month view labels when further events need loading rather than displaying incomplete counts as totals.

Future additions: RSVP/capacity, cancellation notices, opt-in update subscriptions and external calendar feeds. Tickets, checkout, platform fees and refunds require the payment work in [marketplace.md](marketplace.md); no new payment processing is implied by this release.

## Saves, preferences and sign-in

- Guest storage holds UUIDs for up to 200 posts, listings and events each, plus validated theme, review-display and marketplace-type choices. No private content or payment data is persisted there.
- Writes are immediate. If storage is blocked or full, the same interaction works in memory and the UI explains it is saved for this visit.
- The first account to claim guest saves is recorded before import. A failed request retains them for that account; switching accounts cannot import those saves into a second account. The database checks the expected account as well as the request's actual JWT user.
- Import is idempotent. Retries do not duplicate bookmarks or saved listings. Existing project links, quantities and saved-item notes are preserved. Missing/unavailable content is skipped.
- Acknowledgement removes only the imported snapshot, preserving newer browser saves/preferences. No public reaction is replayed.
- Account bookmarks are separate from public reactions. Signing out clears the application's account query cache and does not export account bookmarks to guest storage.
- Sign-in return destinations are allowlisted local routes. Legacy shared post/profile/topic/listing links redirect to their public equivalents; private deep links retain their intended destination through sign-in.

## Implementation and performance

The `browse_flow` API returns explicit DTO fields. It supports posts, people, topics, listings, sellers, reviews and events. Results default to 12 and are capped at 24 per request. Post/listing/review pages use timestamp-and-ID cursors; people and events use their own stable cursors. Post visibility checks include every ancestor, so a reply or quote cannot reveal a private parent. Public rendering sanitises rich text.

Anonymous application table/sequence grants and legacy function execution privileges are removed. Approved wrappers run as invoker; their narrowly scoped implementations live outside the public API schema with fixed search paths. Private actions still require authentication and enforce the current user. No service key ships to the browser.

All public route modules load on demand. Images near the viewport request five-minute signed URLs, and lower page sections mount when needed. Published listing photos are readable; drafts and unattached uploads are owner-only. Post attachment access follows the post's public audience. Existing signed URLs or downloaded copies cannot be recalled immediately. Local saves and account saves update optimistically, with isolated rollback on failure.

This is a client-rendered release. Search-engine indexing and rich social link previews are not claimed: a later server/edge rendering layer should publish metadata only after the same visibility checks. Anonymous rate limiting at the edge, richer ranking and full-text search indexes should be added when traffic warrants them; current RPCs bound result sizes and inputs but are not an abuse-rate limiter.

## Validation and deployment

- Database tests execute the actual migration with anonymous and authenticated roles in PGlite. Cases cover raw table denial, legacy function denial, private quotes/ancestors, private profiles, bookmark isolation, expected-account checks, event ownership, optional listing links, draft photo isolation and cursor stability.
- Browser-state and React tests cover unavailable storage, bounded input, retry, StrictMode import, account changes and concurrent optimistic rollback.
- Guest route tests exercise every public page, private-route sign-in guards, save/reopen behaviour, return destinations and event-to-listing links.
- Validation: 378 tests pass, TypeScript and lint pass, and the production build verifies 28 lazy page modules plus separate editor/form chunks. Initial application JS is 568.06 kB / 166.62 kB gzip (up about 7 kB gzip from the preceding release).
- Applied `public_browsing` and `private_listing_photos` to the hosted database on 30 November 2026. The listing photo table was empty at rollout, so changing the bucket to private before the web deployment did not invalidate existing listing photos. All new uploads use signed URLs. Anonymous role checks return only explicitly published content and deny raw posts, calendars, finance records and save actions.
- Render must serve `/index.html` for `/*` direct requests. The repository's `_redirects` file alone does not configure a Render static site. Jason confirmed the workspace; the catch-all rewrite was saved in Flow's Render dashboard and verified after reloading the settings. The Render MCP supports service/deploy inspection but not editing existing redirect rules, so the dashboard was used for that specific setting.
- Production checks: Render reports the release live. Browser checks verified the public feed, discovery/profile, marketplace/detail, search, saved items, Events calendar and the existing private calendar. Full refresh succeeds for a public listing and the exact project-budget URL previously reported as “Not found”, preserving the selected project. Existing calendar data was not published for testing. Public-event publish/copy permissions are covered by database tests; live ticketing/payment actions are not part of this release.
- Supabase's existing leaked-password protection warning requires an Auth configuration change; no paid plan change has been made. [Remediation](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
