# Feed ranking

The current implementation is in [feed-ranking.ts](../apps/web/src/lib/feed-ranking.ts) and [social.ts](../apps/web/src/lib/social.ts).

- **Following** is chronological by original-post or eligible Reflow time. The old Following weight configuration is not used for sorting.
- **Discover** and **Saved** use capped relationship, engagement and freshness scores. Discover currently reranks only the 12 candidates already selected by the database, not the entire eligible corpus. Topic count is not reader-topic affinity.
- Profiles show posts and Reflows chronologically. Public browse uses a bounded safe DTO, with no private financial or project data.
- Reflow is a reference to the original. Audience checks remain authoritative; public Reflows cannot expose member-only posts. The server records its first timestamp and preserves it through undo/redo.

See [Discover, Trending and Reflow](plans/discovery-and-reflow.md) for the current implementation, primary-source research, explicit feed controls, candidate-pool design, diversity options, trend scoring, abuse protections and staged cost-conscious rollout. The proposed Discover/Trending algorithms are not enabled yet.
