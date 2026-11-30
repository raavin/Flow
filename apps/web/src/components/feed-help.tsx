import { Link } from '@tanstack/react-router'
export function FeedHelp() {
  return (
    <section id="feed" className="space-y-3 scroll-mt-6">
      <h2>Feeds and Reflows</h2>
      <p>
        Following shows posts and Reflows from people you follow, newest first. Discover adds
        eligible public posts from your topics, nearby conversations and unfamiliar voices. Latest
        on the public home page is a chronological list of web-published posts.
      </p>
      <p>
        Reflow shares the original post with your followers. Select it again to undo. It does not
        copy the post or widen its audience. Private, followers-only and unpromoted project posts
        cannot be Reflowed. A like is a reaction; Save is a private bookmark.
      </p>
      <h3 className="font-semibold">Change what you see</h3>
      <ol className="list-decimal space-y-2 pl-5">
        <li>
          Open Discover, then Feed settings. Signed-in users can also go to Settings → Feed
          preferences.
        </li>
        <li>
          Choose Familiar for more of your interests, Balanced for a broader mix, or Explore for
          more unfamiliar topics and voices. These are targets, so a small community may not fill
          every part of the mix.
        </li>
        <li>
          Add a topic or choose More, Normal, Less or Hide for a topic or post type. Hide excludes
          it from Discover; Less lowers its priority. Topic filters use the tags on a post, so they
          cannot catch every untagged mention.
        </li>
        <li>
          Open Why this post? to see the main reason for a recommendation, adjust a topic, hide the
          author from Discover or hide the post. Undo is above the feed. Hidden posts and accounts
          can be cleared in Feed settings.
        </li>
        <li>
          Refresh feed for a new selection. The order stays fixed while you scroll; posts already
          shown do not move as their counts change.
        </li>
      </ol>
      <p>
        Discover exclusions do not block people or hide them from every page. Use an account’s mute
        or block controls for broader restrictions. Following has a separate switch for Reflows; its
        post menu can hide Reflows from a particular person.
      </p>
      <h3 className="font-semibold">Activity and privacy</h3>
      <p>
        Learning is off by default. If you enable it, your likes and Reflows after enabling it can
        suggest topics for up to seven days. Feed settings lists the learned topics and lets you
        reset them. Reset keeps your chosen topics and follows. Turning learning off stops personal
        use of this activity.
      </p>
      <p>
        Private messages, saves, private projects, budgets and receipts do not affect ranking.
        Public engagement can contribute to aggregate popularity and trending whether or not
        personal learning is enabled. Engagement timestamps are retained for up to eight days for
        trends and toggle deduplication, then removed during the next trend refresh. Likes and
        Reflows themselves remain until you undo them.
      </p>
      <p>
        Visitors’ feed choices stay on this browser. On first sign-in they are imported only if the
        account has no saved feed preferences; existing account choices win. Account preferences are
        not copied back to the browser after sign-out.
      </p>
      <p>
        In Settings → Public visibility, turn off recommendations to people who do not follow you to
        keep your posts out of new-audience recommendations and trending. This does not make a
        public post private or prevent direct links and manual Reflows.
      </p>
      <h3 className="font-semibold">Trending</h3>
      <p>
        Explore shows topics with recent public participation. The default window is two hours,
        compared with a seven-day baseline. A topic needs at least five different people and three
        original authors. The same person liking and Reflowing a post counts once; toggling a
        reaction does not create a fresh signal. Until Flow has seven days of collected activity,
        the panel is called Active discussions.
      </p>
      <p>
        Choose Across Flow or My topics. Hidden topics are excluded. Counts are shared public
        aggregates and may include people you have muted; the topic must still contain content you
        can see. An empty panel means there is not enough activity. Popularity and author-chosen
        post labels do not establish accuracy.
      </p>
      <p>
        Site administrators can tune source proportions, weights, repetition targets and trending
        thresholds. They cannot override audiences, blocks or your explicit exclusions.{' '}
        <Link to="/app/settings/feed" className="underline">
          Open feed preferences
        </Link>
        .
      </p>
    </section>
  )
}
