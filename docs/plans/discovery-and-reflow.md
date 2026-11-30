# Reflow, Discover and Trending

Reviewed 30 November 2026. **Reflow, controlled Discover, Trending, user controls and admin tuning are implemented.** The design research below records the rationale; [implementation notes](../feed-ranking-notes.md), [user help](../feed-user-guide.md) and the [admin guide](../admin/feed-administration.md) describe the shipped behaviour and limits. MMR is available as an opt-in admin trial, not an established improvement.

Flow should work as a social network on its own. Turning a conversation into a project or something for sale is optional. The feed should help people find worthwhile conversations and broaden their interests; it should not reward endless scrolling or push project tools into every interaction.

## What ships with Reflow

- A visible **Reflow** action on member feeds, post details/replies, profiles, topics and public post cards. Visitors sign in and return to the original post; signing in does not automatically publish a Reflow.
- **Reflowed** state, a count, an accessible pressed state, **Undo Reflow**, immediate cache updates and rollback/error feedback when saving fails. No confirmation modal for this reversible action.
- The original post appears in followers' feeds and the reposter's profile with attribution. It is a reference, not a copied post, so the author retains control. Multiple Reflows do not create duplicate originals in one feed page.
- Public, unrestricted originals can be reflowed. Private/follower/project-only posts, private authors and replies under restricted parents cannot. Linking a post to a project does not make that project's content public. Promoted project posts must already be public.
- Members-only public posts stay members-only: Reflow never changes `web_public`. Public profiles show only web-visible originals. Private reposter profiles remain private. Original deletion, changed audience and blocks are checked again when feeds load.
- The server uses the signed-in identity, preserves unrelated engagement, and sets the timestamp. Repeating the same request is safe. Undo/redo preserves the first Reflow time instead of repeatedly bumping a post. Owners can undo after losing access to the original.
- A partial index supports Reflows by person and date. Public counts/state travel in the existing bounded browse response; there is no per-card request or new hosted service. Member hydration fetches profiles for relevant reposters rather than every person who liked a post.

Existing persisted names such as `reposted` remain for compatibility; the interface calls the action Reflow. Quote posts remain a separate existing composer feature. This release does not add a quoting menu or notifications for Reflows.

## Previous Discover implementation

Before this change, `feed_post_ids` selected up to 12 candidates by date; `fetchFeed` hydrates them and `feed-ranking.ts` reranks that page. Following is chronological. Discover scores freshness, relationships, likes, replies and Reflows, with caps. It strongly boosts one's own/followed content. It rewards the number of topics attached to a post, rather than matching a reader's chosen topics. There is no variety target or genuine trend detection.

Changing those weights alone cannot fix discovery: a relevant post absent from the 12 candidates can never rank. Counting replies also cannot distinguish a useful conversation from an argument. Existing opinion/claim/review/update labels describe the author's intent, not whether the content is true.

## Reference findings

These are public descriptions, not claims to reproduce another service's current proprietary model.

| Reference                                                                                                                                                                   | Relevant finding                                                                                                                                                          | Application to Flow                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Bluesky custom feeds](https://bsky.social/about/blog/7-27-2023-custom-feeds), July 2023                                                                                    | People can choose and pin different feed generators. Its initial Discover description mixed popular content, followed people and nearby social connections.               | Preserve a chronological option and make discovery replaceable/configurable. Do not assume social proximity alone escapes a silo.                                                |
| [Bluesky healthier social media update](https://bsky.social/about/blog/10-31-2025-building-healthier-social-media-update), October 2025                                     | Describes developing/testing social-neighborhood reply ranking and private, mainly personal dislike signals.                                                              | Keep negative preference feedback private. Do not treat criticism or every reply as endorsement. These were described as experiments, not a published universal ranking formula. |
| [Bluesky recommendation visibility](https://bsky.network/blog/content-visibility-declaration/), September 2026                                                              | Authors can ask not to be recommended to strangers; this differs from hiding public posts or deliberate topic/list discovery.                                             | Provide a separate author setting for recommendation distribution. It must be separate from audience/privacy controls.                                                           |
| [X Trends](https://help.x.com/en/resources/recommender-systems/trends-recommendations)                                                                                      | Distinguishes emerging attention from persistent popularity, tracks activity over different periods, and provides personalized and nonpersonalized trends.                | Separate Trending from Discover. Measure recent growth and show the time window. Avoid copying follower-count exclusions that disadvantage new voices.                           |
| [Mastodon trends API](https://docs.joinmastodon.org/methods/trends/)                                                                                                        | Separate bounded lists for tags, posts and links; scores are periodically recalculated.                                                                                   | Use small, cached trend summaries rather than a continuously running per-reader ranking service.                                                                                 |
| [Meta Your Algorithm](https://engineering.fb.com/2026/11/10/ml-applications/your-algorithm-giving-people-more-ways-to-personalize-facebook-recommendations/), November 2026 | Describes editable interest lists, one preference store and controls that prevent a new interest flooding the feed.                                                       | Apply explicit preferences throughout candidate selection, ranking and cached results. Flow can do this with tags and rules without adopting Meta's LLM infrastructure.          |
| [PILOT](https://arxiv.org/html/2509.19615v2), revised September 2026                                                                                                        | Small qualitative studies (7 participants, then 10) suggest broad controls, in-post feedback and filters serve different jobs; people need to inspect and repair results. | Pair simple presets with “Why this post?” and reversible feedback. Evidence supports prototyping, not a guarantee of widespread adoption.                                        |
| [Carbonell and Goldstein: MMR](https://www.cs.cmu.edu/~jgc/publication/MMR_DiversityBased_Reranking_SIGIR_1998.pdf), 1998                                                   | Reranks for relevance and reduced redundancy with an adjustable trade-off.                                                                                                | A useful candidate for a later diversity pass. The original work concerns retrieval/summarization, not proof of social-media well-being.                                         |

## Recommended experience

Keep the main feed choices **Following** and **Discover**. Put **Trending** in Explore, alongside topics and people; it need not be another permanent navigation item. Show **Feed settings** next to Discover. Remember the chosen feed and settings.

Following stays chronological and includes Reflows from followed people. Provide a **Show Reflows** switch and per-person **Hide Reflows** control without unfollowing them.

Discover begins with three presets. These percentages are test hypotheses, not established optimal weights:

| Preset             | Chosen interests | Nearby conversations | New topics and voices |
| ------------------ | ---------------: | -------------------: | --------------------: |
| Familiar           |              70% |                  20% |                   10% |
| Balanced (default) |              50% |                  25% |                   25% |
| Explore            |              30% |                  25% |                   45% |

A 20-post Balanced batch would aim for 10 interest matches, 5 nearby conversations and 5 exploration posts. A post belongs to one pool for quota purposes. Deduplicate before mixing. If a pool is empty, backfill eligible posts and show the actual mix in settings; never relax privacy, blocks or explicit exclusions to fill a quota. Keep a chronological fallback when there are too few posts.

Settings:

- **Topics:** More / Normal / Less / Hide. Following a topic establishes an explicit interest; hide is a hard filter, less is a ranking preference.
- **Post types:** separate choices for notes, updates, opinions, claims, reviews and products using Flow's existing self-categorisation. Do not infer political identity or other sensitive traits.
- **Use my activity:** optional; explain that likes, Reflows and follows may refine interests. Start with explicit choices and ask before enabling learned interests. Allow learned interests to be inspected, edited and reset independently of follows/saves.
- **More variety:** the preset handles this initially; advanced custom percentages can follow if testing justifies the extra controls.
- Per-post menu: **Why this post?**, **More like this**, **Less like this**, **Hide this topic**, **Mute person**. “Less” should let someone select topic, author or post type, instead of silently guessing which aspect they disliked. Undo the last preference change.
- Author setting: **Recommend my posts to people who don't follow me**. Disabling it limits algorithmic amplification; it does not revoke existing public links or deliberate Reflows. Wording must explain that distinction.

Explanation examples should derive from the actual winning candidate/score reason: “You follow Gardening”, “Reflowed by someone you follow”, or “New topic from your Explore mix”. Avoid made-up AI summaries.

For guests, use local explicit preferences and web-public candidates only. Merge preferences at sign-in without overwriting newer account settings, following the existing browsing-state pattern. Do not use private project, calendar, budget or message activity for public-feed learning.

## Algorithms worth trying

| Option                                     | Benefits                                                                                  | Limitations                                                                                                           | Decision                                             |
| ------------------------------------------ | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Transparent scored pools plus quota mixing | Easy to explain, cheap, works with tags and small datasets; explicit room for exploration | Hand-tuned weights and imperfect tags; needs careful backfill                                                         | Start here                                           |
| Tag-based MMR reranking                    | Reduces repetition while allowing a relevance/variety trade-off                           | Tag overlap is a crude similarity signal; does not guarantee viewpoint diversity                                      | Compare after the baseline                           |
| Learned contextual bandit                  | Can adapt an exploration strategy to feedback                                             | Requires enough unbiased observations, exposure logging, evaluation and abuse controls; may reinforce a narrow reward | Defer until justified by measured failures and scale |

### Candidate selection and ranking

1. Apply access, block, mute, moderation and preference filters before ranking. Public endpoints operate exclusively on the web-public allowlist. Recheck access when hydrating cached IDs. Exclude recommendation-opt-out authors from nonfollower algorithmic pools.
2. Retrieve bounded candidates from three pools using indexed SQL: chosen topics; followed-person Reflows/nearby discussions; recent eligible posts from other topics/authors. A starting budget is 60 IDs per pool (at most 180 before deduplication), returning 20 cards. Measure query plans before adopting these limits.
3. Score within each pool using normalized topic preference, social relevance, capped unique positive engagement and time decay. Fix the current tag-count bonus: adding more tags must not inherently improve rank. A suggested starting relevance mix is 45% explicit topic/type fit, 25% relationship, 20% freshness and 10% positive engagement. These are tuning hypotheses. Use each actor's strongest action per post so liking and reflowing cannot count twice as independent support. Exclude self-engagement. Reflow can carry a little more weight than a like because it is deliberate distribution, but counts remain capped/log-scaled.
4. Start without a raw reply-count boost. Distinct participants can help identify an active discussion, but activity is not quality, truth or endorsement. Private saves can inform that reader's choices only if enabled; never expose others' save counts or use hidden financial/project activity as a popularity signal.
5. Interleave to the selected mix, limiting repetition (starting target: at most two posts per author and six per topic in 20, when supply allows). Rotate across the reader's chosen topics so a dominant interest cannot crowd out smaller interests. Include zero-engagement posts in exploration; use deterministic rotating samples so the same new voices do not always win.
6. Freeze score inputs/time/seed for a feed session. Return an opaque cursor for a bounded ranked-ID snapshot, not a date cursor over a changing score. Reuse snapshot pages and deduplicate originals across them; expire them shortly and show “New posts” rather than reshuffling while reading. Preference changes start a new session and remove newly hidden cached posts immediately. A date cutoff alone cannot freeze changing engagement scores.
7. Optional MMR trial: select the next item by `lambda * relevance - (1-lambda) * max_similarity_to_selected`. Normalize both terms; estimate similarity from topic overlap and author identity before considering embeddings. Measure useful variety, not just tag entropy. More diverse topics do not necessarily mean more diverse viewpoints.

### Trending

Trending answers “What is attracting attention now?” rather than “What will this person click?” Start with **Across Flow** and **My topics** scopes; add location only when people explicitly choose it and there is enough activity to avoid exposing small groups.

Use public topic activity in a recent two-hour window against an equal-length historical baseline, smoothed over the previous seven days. Deduplicate people across actions and posts within a topic window; exclude self-actions, removed content, known spam and account clusters confirmed as abusive. Historical data may be missing at launch: show **Active discussions** instead of claiming statistical trends.

A test formula is:

`momentum = log(1 + unique_people_recent) * max(0, log((unique_people_recent + 3) / (expected_people_per_two_hours + 3))) * decay`

Use a fixed snapshot time for decay, clip outliers and require a participation floor (initial experiment: at least five people and three original authors). Compare with a simpler recent unique-actor count. These floors will need tuning for Flow's scale. Never silently lower safety/privacy floors to populate an empty widget.

The engagement table currently stores state, not a complete event history. `created_at` is not a reliable like/reflow event clock. This release adds a server-controlled first-Reflow time, but a robust velocity model needs distinct action timestamps or compact hourly aggregates maintained on state transitions. Do not backfill invented events. Count each actor once per window, make undo remove current contributions, and prevent toggle spam from creating fresh momentum. Store only the history needed for the seven-day baseline, with a short expiry on raw deduplication records.

Trend summaries should have topic, time window, recent participant count above the privacy threshold, and a link to varied representative posts. Do not publish an arbitrary “credibility” score or label opinions as verified facts. Blocked, private and deleted content must be removed from hydration even if an aggregate cache is stale.

## Implementation sequence and cost controls

1. **This release:** consistent Reflow, permission enforcement, optimistic rollback, timestamp integrity and regression coverage. Existing Discover weights remain unchanged.
2. **Preferences:** an owner-only `feed_preferences` record (versioned preset, topic/type weights, activity opt-in); bounded hidden-post records; recommendation opt-out on the social profile. Implement settings, explanations and local-to-account merge. Test accessibility and reset/undo before personalized ranking.
3. **Discover trial:** server-side candidate pools and pure deterministic scoring/mixing functions. Use a feature flag and test with synthetic feeds including small/new accounts, repetitive topics and low activity. Keep Following available. Never accept caller-supplied user IDs as authorization.
4. **Trending trial:** bounded hourly aggregates, private deduplication records and a 3–5 minute shared snapshot. Use existing Postgres capacity; first measure the on-demand query. A scheduler/cache should be added only if query load justifies it and the available hosting plan supports it without an unexpected charge. No AI calls, embedding service, full event firehose or separate ranking server is needed for the first version.
5. **Evaluate:** cost/request, p95 latency, duplicate rate, author/topic coverage, explicit hide/less feedback, preference compliance and small voluntary “Was this useful?” samples. More follows/conversations may be supporting signals. Time spent and total replies are not primary success measures. A project or sale conversion is optional downstream value, not the definition of a good social feed.

Acceptance checks: no unauthorized post enters any candidate pool; blocks and opt-outs hold after caching; guests cannot mutate accounts; no preference crosses accounts; retry/undo does not inflate counts; a new interest actually changes candidates; every shown reason matches scoring; exploration includes eligible zero-engagement/new-author content; sparse feeds do not loop/duplicate; mobile controls remain usable; reverting the feature flag restores chronological browsing.

Thresholds, percentages and formulas above are proposed experiments. The cited systems inform the design; they do not establish that these choices will prevent filter bubbles. Flow should make breadth visible and user-controlled, then validate the result with its own community.

## Release verification

- Database migration: `20261130082305_reflow.sql`, applied to Flow. Anonymous execution of the write RPC and direct engagement-table reads remain denied.
- Automated coverage includes guest/sign-in behaviour, pending/undo/error states, optimistic cache rollback, idempotent writes, preservation of likes/saves, private audiences/authors/parents, blocks, private reposters, member-only visibility, profile pagination, and account isolation.
- The Supabase security advisory baseline is unchanged: no new exposed-definer or anonymous-access warning. Existing project advisories are outside this change.
- Discover/Trending remains a proposal; none of the proposed engagement learning or aggregate jobs has been switched on.
