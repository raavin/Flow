import { Link } from '@tanstack/react-router'
import { AppCard, SectionHeading } from '@superapp/ui'
import { FeedControls } from '@/components/feed-controls'
import { FeedAdminLink } from '@/components/feed-admin-link'
export function FeedSettingsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <AppCard className="space-y-4">
        <SectionHeading level={1} title="Feed preferences" />
        <FeedControls />
      </AppCard>
      <div className="flex flex-wrap gap-4 text-sm">
        <Link to="/app/messages" className="underline">
          Back to feed
        </Link>
        <Link to="/app/settings" className="underline">
          Account settings
        </Link>
        <FeedAdminLink />
      </div>
    </div>
  )
}
