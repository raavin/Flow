# Scrolling and media loading

Implemented 1 December 2026.

## Where scrolling loads more

| View | Behaviour |
| --- | --- |
| Public posts, Following/member feeds, Discover, profile and topic posts | Request the next page near the end of the loaded content. |
| Marketplace browsing, category and seller listings | Same behaviour, preserving the current search, category and sort. |
| Public search results and the public event list | Same behaviour. A new search/filter gets a fresh observer. |
| Financial tables | Keep deliberate pagination and complete totals. Scrolling does not change the financial scope. |
| Earlier direct messages | Keep **Load earlier messages**. Prepending history needs separate scroll-position handling. |
| Event month view, listing reviews, related items and listing event sections | Keep manual loading so secondary content cannot keep pushing the main page down. |

The shared `InfiniteLoadMore` component uses an Intersection Observer 480 pixels before the end. It requests one page per approach, retains the button for keyboard access and browsers without the observer API, and does not move focus. A screen-reader status announces loading. Short or empty pages cannot trigger an unbounded chain of automatic requests; the button remains usable in that case.

## Request and error handling

- Only one page request runs at a time. A background query refresh finishes before automatic pagination starts. Observer and button events cannot issue overlapping requests.
- Automatic loading pauses in hidden tabs, while offline, or when the browser reports data-saving mode. Manual loading remains available. Visibility/connection events resume a pending approach without polling.
- A failed next page keeps existing rows visible and offers **Try loading more** beside them. It does not continuously retry as the observer fires, and does not show a misleading whole-page failure at the top.
- Public list/search/event requests use the query's abort signal. Changing a filter or leaving the page can cancel obsolete work. Query keys and the existing permission-checked pagination endpoints stay unchanged.
- The manual fallback respects the same in-flight lock. Cached query errors and local promise failures both expose recovery.

## Other optimisations

- Extend existing off-screen `content-visibility` rendering to Discover wrappers and member profile/topic posts. The initial rows remain immediately rendered. This reduces off-screen layout/paint work; it does not pretend React nodes have been virtualised away.
- Post attachments continue to wait until near the viewport. Signed storage URLs are now requested in deduplicated batches, up to 100 paths per request, instead of one request per file. A normal post with several attachments needs one signing call. Private message attachments use the same batching; existing bucket permissions and URL lifetimes remain unchanged.
- Post URL results remain fresh in memory for four minutes, within their five-minute expiry; inactive results can be collected after five minutes. No private cache is persisted to disk. Existing identity-change cache clearing is retained.
- Images decode asynchronously. Lower-page videos use `preload="none"`; the first eager videos may load metadata. Audio already avoids preloading. External embeds keep native lazy loading.
- Discover reason labels use a lookup map instead of searching the ranking list for every rendered post.

No new package, paid service, database migration, background worker, analytics call or periodic timer is introduced. Infinite scrolling can naturally fetch more content than a manual button if someone keeps browsing; near-end requests, bounded pages and the error/data-saving guards limit speculative work. These are implementation improvements, not a measured Core Web Vitals result or a promised hosting-cost reduction.

## Verification

Automated coverage includes duplicate observer events, simultaneous clicks, background refreshes, offline/hidden/data-saving states, filter changes during an in-flight request, manual fallback, end-of-list cleanup, and real TanStack Query failure/retry with previous pages retained. Media tests cover batching, deduplication, video/audio path mapping, external links, per-file denial, whole-request errors and preserved URL expiry. The full suite includes public access and account route fixtures. TypeScript, ESLint, production build and lazy-chunk checks are required before release.

## References

- [TanStack Query — Infinite queries](https://tanstack.com/query/latest/docs/framework/react/guides/infinite-queries): shared cache and concurrent-fetch considerations.
- [MDN — Intersection Observer](https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API): asynchronous proximity observation without a scroll-event loop.
- [web.dev — content-visibility](https://web.dev/articles/content-visibility): defer off-screen rendering work.
- [Supabase — createSignedUrls](https://supabase.com/docs/reference/javascript/storage-from-createsignedurls): sign multiple storage paths in one request.
