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
      <div className="flex flex-wrap gap-5"><Link to="/">Browse the feed</Link><Link to="/help">Visit the help centre</Link><Link to="/contact">Contact Flow</Link></div>
    </article>
  )
}
