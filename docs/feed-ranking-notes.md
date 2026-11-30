# Feed ranking

Implemented 30 November 2026. [User guide](feed-user-guide.md) · [Administrator guide](admin/feed-administration.md) · [Research and decisions](plans/discovery-and-reflow.md).

- Following remains chronological by original or eligible Reflow time. Saved and legacy topic/profile views retain their existing behaviour; they do not use the new Discover mixer.
- Discover uses `discovery_candidates` to retrieve at most three bounded sources (60 each by default). `discovery-model.ts` assigns pools, applies explicit controls, caps logarithmic positive engagement and mixes relevance with unfamiliar voices. Replies and dwell time add no score. The optional MMR variant is an admin-selectable trial.
- A React Query in-memory candidate snapshot stays fixed while scrolling. Full safe post DTOs hydrate 20 at a time, with server-side audience/block/preference checks on every page. No persistent per-visitor snapshot or full-media download precedes the first page. Refresh creates a new seed; changing preferences creates a new selection.
- Guest preferences are local and import once only for an account without preferences. Account preferences use identity-bound, versioned writes; optimistic rollback and a shared Undo survive an individual post being hidden. Learned interests are opt-in and resettable.
- Trending uses a shared, on-demand cache of unique public participants, a recent window and a seven-day baseline. The first seven days are labelled Active discussions. It requires at least five people and three authors. It does not backfill invented activity timestamps.
- Tuning and history live in private tables, with validated role-checked API wrappers. An admin can adjust targets and bounded parameters, review changes and restore older settings. Configuration cannot relax privacy, blocks, author opt-outs or explicit hides.
- Reflow references the original, preserves its audience and first Reflow timestamp, and supports optimistic undo. Likes use desired-state writes that preserve unrelated engagement fields. Public/member/discovery caches update together.

Implementation: `apps/web/src/lib/discovery-model.ts`, `discovery.ts`, `feed-preferences.ts`; `hooks/useFeedPreferences.ts`; `components/discover-feed.tsx`, `feed-controls.tsx`; lazy `pages/feed-settings.tsx`, `feed-admin.tsx`; migration `*_controlled_discovery.sql`.

Database role/privacy/configuration tests use the actual migration in PGlite. Pure ranking tests verify quotas, exclusions, sparse backfill, deterministic paging, novelty, decay, engagement caps and MMR. UI tests cover local controls, undo and account isolation. Measure performance on larger realistic datasets before increasing bounds; bounded responses are not a claim that query work is independent of corpus size.
