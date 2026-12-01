import { UnreadIndicator } from '@/components/status-indicator'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { AppCard, SectionHeading } from '@superapp/ui'
import { TwoColumnGrid } from '@/components/page-primitives'
import { DeferredSection } from '@/components/deferred-section'
import { QueryFeedback } from '@/components/request-feedback'
import { useAppStore } from '@/hooks/useAppStore'
import { fetchProjects } from '@/lib/projects'
import { fetchWalletEntries } from '@/lib/wallet'
import { fetchNotifications } from '@/lib/coordination'
import { fetchJobs } from '@/lib/jobs'
import { fetchDmThreads } from '@/lib/dm'
import { fetchFeed } from '@/lib/social'
import { fetchCoordinationObjects } from '@/lib/coordination-objects'

function OverviewMetric({
  label,
  to,
  count,
  query,
}: {
  label: string
  to: string
  count: number
  query: { isPending: boolean; isError: boolean; refetch: () => unknown }
}) {
  return (
    <div className="ui-panel space-y-2">
      <Link to={to} className="block font-semibold underline underline-offset-4">
        {label}
      </Link>
      <QueryFeedback query={query} />
      {!query.isPending && !query.isError && (
        <p className="text-2xl font-semibold tabular-nums">{count}</p>
      )}
    </div>
  )
}
function RecentNotifications() {
  const query = useQuery({ queryKey: ['notifications'], queryFn: fetchNotifications })
  const unread = (query.data ?? []).filter((item) => !item.is_read)
  return (
    <AppCard className="space-y-3">
      <SectionHeading
        title="Notifications"
        action={
          <Link to="/app/notifications" className="text-sm underline">
            View all
          </Link>
        }
      />
      <QueryFeedback query={query} />
      {unread.slice(0, 3).map((item) => (
        <p className="border-b border-border py-2 text-sm" key={item.id}>
          <span className="mr-2"><UnreadIndicator /></span>{item.body}
        </p>
      ))}
      {query.isSuccess && !unread.length && (
        <p className="text-sm text-ink/65">No unread notifications.</p>
      )}
    </AppCard>
  )
}

export function HomePage() {
  const { profile, session } = useAppStore()
  const business = profile?.active_mode === 'business'
  const projects = useQuery({ queryKey: ['projects'], queryFn: fetchProjects })
  const plans = useQuery({
    queryKey: ['coordination-objects'],
    queryFn: () => fetchCoordinationObjects(),
    enabled: !!session,
  })
  const wallet = useQuery({
    queryKey: ['wallet'],
    queryFn: fetchWalletEntries,
    enabled: !!session && business,
  })
  const jobs = useQuery({ queryKey: ['jobs'], queryFn: fetchJobs, enabled: !!session && business })
  const feed = useQuery({
    queryKey: ['social-feed', session?.user.id, 'following'],
    queryFn: () => fetchFeed(session!.user.id, 'following'),
    enabled: !!session && !business,
  })
  const threads = useQuery({
    queryKey: ['dm-threads'],
    queryFn: fetchDmThreads,
    enabled: !!session && !business,
  })
  if (!profile) return null
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Overview</h1>
      <TwoColumnGrid>
        <div className="space-y-4">
          <AppCard className="grid gap-3 sm:grid-cols-2">
            <OverviewMetric
              label="Projects"
              to="/app/projects"
              query={projects}
              count={projects.data?.length ?? 0}
            />
            <OverviewMetric
              label="Plans"
              to="/app/coordination"
              query={plans}
              count={plans.data?.length ?? 0}
            />
            {business ? (
              <>
                <OverviewMetric
                  label="Today's jobs"
                  to="/app/jobs"
                  query={jobs}
                  count={jobs.data?.filter((job) => job.status === 'today').length ?? 0}
                />
                <OverviewMetric
                  label="Unpaid entries"
                  to="/app/wallet"
                  query={wallet}
                  count={wallet.data?.filter((entry) => entry.status === 'pending').length ?? 0}
                />
              </>
            ) : (
              <>
                <OverviewMetric
                  label="Recent posts"
                  to="/app/messages"
                  query={feed}
                  count={feed.data?.length ?? 0}
                />
                <OverviewMetric
                  label="Conversations"
                  to="/app/messages/dm"
                  query={threads}
                  count={threads.data?.length ?? 0}
                />
              </>
            )}
          </AppCard>
          <AppCard className="space-y-3">
            <SectionHeading title="Shortcuts" />
            <div className="flex flex-wrap gap-2">
              <Link to="/app/messages" className="ui-button ui-button--secondary">
                Messages
              </Link>
              <Link to="/app/calendar" className="ui-button ui-button--secondary">
                Calendar
              </Link>
              <Link to="/app/projects" className="ui-button ui-button--secondary">
                Projects
              </Link>
              <Link to="/app/marketplace" className="ui-button ui-button--secondary">
                Marketplace
              </Link>
            </div>
          </AppCard>
        </div>
        <DeferredSection label="Notifications">
          <RecentNotifications />
        </DeferredSection>
      </TwoColumnGrid>
    </div>
  )
}
