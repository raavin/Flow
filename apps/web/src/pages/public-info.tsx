import { FeedHelp } from '@/components/feed-help'
import { Link } from '@tanstack/react-router'
export function PublicAboutPage() {
  return (
    <article className="public-panel public-info">
      <h1 className="text-2xl font-bold">About Flow</h1>
      <p>
        Flow is a place to share ideas, have conversations and put plans into action. You can use it
        just for the conversations, or turn a discussion into a task, project or event.
      </p>
      <h2>Browse before joining</h2>
      <p>
        Read public posts, find people and explore products, services and templates in the
        marketplace. An account lets you reply, follow people, contact sellers and organise your own
        projects.
      </p>
      <Link to="/">Browse the feed</Link>
    </article>
  )
}
export function PublicPrivacyPage() {
  return (
    <article className="public-panel public-info">
      <h1 className="text-2xl font-bold">Privacy and audiences</h1>
      <h2>Public content</h2>
      <p>
        Posts marked “Public — anyone” , published listings and explicitly published events can be
        viewed without an account. Anyone can copy or share public content. Blocking an account
        prevents interactions while signed in; it cannot prevent someone viewing public content
        while signed out.
      </p>
      <h2>Your private work</h2>
      <p>
        Direct messages, private and followers-only posts, projects, calendars, budgets, receipts,
        sales records and integrations require sign-in and permission. Sharing a public post about a
        project does not share the project.
      </p>
      <h2>Browser saves</h2>
      <p>
        Before signing in, Save keeps item identifiers on this browser. Your display choices are
        stored here too. They are added to the first account you sign into, without creating public
        likes or follows. A failed transfer keeps your saves for retry. You can clear them on the
        Saved page. People using this browser can see its saved items.
      </p>
      <p>
        Signing out clears account data from the app’s memory. Account bookmarks and private content
        are not copied back into browser saves.
      </p>
      <h2>Feed preferences and public engagement</h2>
      <p>
        Discover uses the topics and post types you choose. Learning from your likes and Reflows is
        off by default and can be enabled or reset in Feed preferences. Public engagement also
        contributes to aggregate popularity and trending; personal learning being off does not
        remove those public signals. Private messages, saves, private projects and financial records
        are excluded.
      </p>
      <p>
        Recent public engagement timestamps are kept for up to eight days, then removed during the
        next trend refresh. Your likes and Reflows remain until you undo them. Account preferences
        are private. Browser preferences import only when an account has no saved choices.
      </p>
      <Link to="/help" hash="feed">
        Feed controls and recommendation opt-out
      </Link>
      <h2>Change an audience</h2>
      <p>
        Posts previously marked public remain member-only until their author changes the audience.
        Private, followers-only and project posts keep their existing restrictions. Edit a post and
        choose “Public — anyone” to publish it on the web. Choose a narrower audience to remove it
        from public browsing. Previously copied content cannot be recalled; attachment links may
        remain usable briefly after an audience changes.
      </p>
      <Link to="/saved">Manage browser saves</Link>
    </article>
  )
}
export function PublicHelpPage() {
  return (
    <article className="public-panel public-info">
      <h1 className="text-2xl font-bold">Help</h1>
      <h2>Reading and saving</h2>
      <p>
        Use Feed for the latest public posts, Explore for people and topics, and Search to find
        something specific. Save keeps an item privately; it does not like or endorse it.
      </p>
      <h2>Join a conversation</h2>
      <p>
        Open a post and select Reply or act on this post. Sign in when prompted, and Flow returns
        you to that conversation.
      </p>
      <h2>Marketplace</h2>
      <p>
        Browse listings and seller pages, save items, then sign in to contact a seller or use a
        template. Flow records plans and spending; payment arrangements are made directly with the
        seller.
      </p>
      <h2>Events and launches</h2>
      <p>
        Events shows public dates in a list or calendar. Free events can stand alone. Tickets,
        bookings and product launches can link to a marketplace listing. Adding an event to your
        calendar saves a private copy; it does not book a ticket or RSVP. Check the public event for
        updates.
      </p>
      <p>
        To publish, create an entry in your calendar, open it and choose Public event. Only the
        details in that publishing form are shared. Private notes, guests and meeting links stay
        private.
      </p>
      <FeedHelp />
      <h2>Unavailable content</h2>
      <p>
        A post or listing can disappear when its owner changes the audience, unpublishes it or
        removes it. Private projects and financial records are not available through public links.
      </p>
      <Link to="/signin" search={{ returnTo: '/app/support' }}>
        Sign in for account support
      </Link>
    </article>
  )
}
