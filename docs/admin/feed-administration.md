# Feed administration

Implemented 30 November 2026. Use **Settings → Feed administration**, or `/app/settings/feed-admin`. The link appears only for approved feed administrators. Personal preferences remain in **Settings → Feed preferences**. [User guide](../feed-user-guide.md) · [Research and decisions](../plans/discovery-and-reflow.md).

## Safe operating procedure

1. Start with defaults and inspect Discover with Familiar, Balanced and Explore. Check both a signed-in account and a visitor. Check Following separately: it remains chronological.
2. Change one parameter group at a time. Record what you expect to improve, such as fewer repeated authors. A higher reply count or longer session alone is not evidence of a better feed.
3. Review the old/new values in the form. Enter a reason (5–300 characters) and save. The server validates ranges and percentages and checks that nobody saved a newer version while you were editing.
4. Refresh Discover to evaluate the new selection. Existing scrolling sessions retain their candidate order. Trends invalidate their shared cache after a configuration change.
5. Check useful variety, repeated authors/topics, whether hides work, latency, errors and query cost. Use voluntary feedback and synthetic fixtures; do not manufacture public posts or reactions to make the production feed look busier.
6. If results worsen, open **Change history and restore → Load version**, review and save. This creates a new audited version; it does not rewrite history. **Load defaults** also fills the form and requires Save. If a version conflict occurs, reload current settings and reapply the intended edits.

There is no automatic experiment assignment or analytics dashboard in this release. Diversity reranking is an explicitly selectable trial, not a proven improvement. Keep written evaluation notes in the repository.

## Source proportions

Each preset row must total 100. The sources are mutually assigned in this order: an interest match, a followed author/eligible Reflow by a followed person, then unfamiliar topics or voices. Overlapping candidates are deduplicated by original post ID.

| Preset   | Interests | Nearby | New voices |
| -------- | --------: | -----: | ---------: |
| Familiar |       70% |    20% |        10% |
| Balanced |       50% |    25% |        25% |
| Explore  |       30% |    25% |        45% |

These are starting hypotheses, not scientifically optimal percentages. The first 20-post mix is shown above Discover. Author/topic limits and a sparse source can change the achieved proportions. When supply runs out, other eligible candidates fill the page; hard exclusions never relax. An empty feed is preferable to displaying prohibited content.

## Ranking parameters

| Setting               |   Default | Server range | What it changes                                                                                                  |
| --------------------- | --------: | ------------ | ---------------------------------------------------------------------------------------------------------------- |
| Interest weight       |        45 | 0–100        | Tagged topics matching subscriptions, explicit choices or enabled learned interests. All four weights total 100. |
| Relationship weight   |        25 | 0–100        | Followed authors and eligible Reflows by followed people.                                                        |
| Freshness weight      |        20 | 0–100        | Exponential decay from the original post time.                                                                   |
| Engagement weight     |        10 | 0–100        | Logarithmic, capped count of distinct other people who liked or Reflowed. Both actions by one person count once. |
| Freshness half-life   |  48 hours | 1–168        | Freshness contribution halves after this time.                                                                   |
| Engagement cap        | 20 people | 1–100        | Additional engagement above the cap adds no score.                                                               |
| Candidates per source |        60 | 20–100       | At most 180 candidate records by default, before deduplication. Full cards load in batches of 20.                |
| Posts per author      |         2 | 1–10         | Target maximum in each 20-post batch.                                                                            |
| Posts per topic       |         6 | 2–20         | Target maximum for each attached topic in a batch.                                                               |
| Repetition penalty    |       0.3 | 0–1          | Used only by the optional MMR trial; higher values favour dissimilar recent results.                             |

Explicit More adds topic relevance (post-type More adds 10 score points); Less reduces normal score to 40%. In the unfamiliar pool, seeded novelty has more influence than popularity, with a separate Less penalty. This lets posts with no reactions appear. MMR subtracts a similarity penalty based on shared tags or the same author. It applies within the selected source and does not replace the source targets or privacy checks.

The repetition caps reset every 20 candidates. They relax only after all remaining candidates violate a cap. Topic labels are author-supplied; they are not semantic detection or fact checks. The system does not infer political identity, health or other sensitive attributes.

**Pause discovery ranking** switches to chronological order within the bounded eligible candidate selection. It is an emergency ranking fallback, not a complete database-wide chronological feed. Following and public Latest are the full chronological browsing options. **Show trending** independently enables or hides that panel.

## Trending parameters

| Setting         |     Default | Server range | Meaning                                                                          |
| --------------- | ----------: | ------------ | -------------------------------------------------------------------------------- |
| Recent window   |     2 hours | 1–24         | Recent participation period.                                                     |
| Minimum people  |           5 | 5–1,000      | Distinct participants, including original authors. Cannot be reduced below five. |
| Minimum authors |           3 | 3–100        | Different original authors whose posts participated in the window.               |
| Cache duration  | 300 seconds | 60–900       | Shared snapshot, refreshed on demand. No paid worker or scheduler.               |

Only web-public root posts from public profiles that allow recommendations contribute. Private/follower/project-only content is excluded. Explicitly promoted public project posts can contribute, without exposing the project. Under-review posts do not contribute. Activity includes original publication and new positive reactions. Replies, reading time, saves and private work are excluded.

For each topic: count distinct recent participants and distinct authors; estimate normal participation from distinct people per comparable time bucket across the preceding seven days. Momentum is `ln(1 + recent_people) × max(0, ln((recent_people + 3) / (expected_people + 3)))`, multiplied by a freshness decay. The smoothing constant reduces spikes from tiny baselines. During the first seven days the label is **Active discussions**, ordered by participation; after that it is **Trending**. No existing reactions are assigned invented timestamps. No activity means no trends.

Counts are global public aggregates, not personalised counts. Each reader's hidden topics are excluded; a topic must contain an eligible post for that reader. “My topics” uses followed topics and explicit More/Normal choices, not inferred sensitive traits. Popularity does not establish accuracy.

The reaction log preserves the original event time when toggled or deleted/reinserted within eight days. Liking and Reflowing cannot multiply the same person's topic participation. After eight days, a genuinely renewed reaction can be fresh. This is not complete Sybil resistance: multiple coordinated accounts can still manipulate public engagement. Keep minimums, low engagement weights and moderation; add measured account-age/rate safeguards if abuse appears. Existing moderation and audience controls still apply.

## Access and data boundaries

- Admin authority is `flow_private.feed_admins`, outside the exposed API schema. It is not a profile field, local-storage flag or editable user metadata. Browser users cannot appoint admins or read raw configuration/activity tables.
- Public API wrappers are invoker functions; narrowly granted private helpers validate the signed-in identity and role. Preference writes are bound to the expected user and current version. Admin saves require the server role and version.
- Controls cannot change audience/RLS rules, private-profile handling, blocks, recommendation opt-outs or explicit user hides.
- Each card hydration rechecks current permission. A candidate ID is not authority to fetch a post. Public visitors never get member-only posts. Already downloaded content cannot be recalled.
- Personal learning is opt-in, restricted to public reactions since enable/reset and the last seven days. No messages, receipts, saves or private project data enter the model. Turning it off clears its learning boundary; re-enabling starts a new boundary.
- Public reaction timestamps are retained for at most eight days of active use; expired rows are deleted on the next trend refresh. When trends are disabled or unused, cleanup waits for a refresh. Ordinary like/Reflow state remains until undone.
- No paid AI, embeddings, vector database, external ranking service or per-visitor database snapshot is added. Shared trend cache, bounded candidate metadata, lazy pages/settings and optimistic reactions/preferences keep costs low. At larger traffic, measure SQL timings and consider a scheduled aggregate or caching layer before raising candidate limits.

## Grant or revoke administrator access

A trusted database operator must verify the intended person's Flow user ID/email before running either command in Supabase. Do not allow profile or user-metadata claims to supply this authority. Do not put service-role keys in the browser. App administrators do not automatically receive database access or authority to promote others.

```sql
-- Replace the placeholder with a verified auth user ID.
insert into flow_private.feed_admins(user_id)
select id from public.profiles where id = '<verified-user-uuid>'::uuid
on conflict do nothing;

-- Revoke access; the next admin RPC is denied.
delete from flow_private.feed_admins
where user_id = '<verified-user-uuid>'::uuid;
```

Audit history records the saving actor, UTC timestamp, reason, complete configuration and version. The UI lists the latest 20 entries; older history remains in the database. Reverting code alone does not revert database configuration: use history or defaults for tuning rollback. Do not drop the preference/activity schema as an emergency pause.
