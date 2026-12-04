import { createRoute, lazyRouteComponent } from '@tanstack/react-router'
import { rootRoute } from '@/components/layout'
import { signInDestination } from '@/lib/navigation'
import { helpSearch } from '@/lib/help-navigation'
export const publicRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'public',
  component: lazyRouteComponent(() => import('@/pages/public-layout'), 'PublicLayout'),
})
export const publicHomeRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: '/',
  validateSearch: (s: Record<string, unknown>): { returnTo?: string } => ({
    returnTo: signInDestination(s.returnTo),
  }),
  component: lazyRouteComponent(() => import('@/pages/public-social'), 'PublicFeedPage'),
})
export const publicExploreRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: 'explore',
  component: lazyRouteComponent(() => import('@/pages/public-social'), 'PublicExplorePage'),
})
export const publicPostRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: 'post/$postId',
  component: lazyRouteComponent(() => import('@/pages/public-social'), 'PublicPostPage'),
})
export const publicProfileRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: 'people/$profileId',
  component: lazyRouteComponent(() => import('@/pages/public-social'), 'PublicProfilePage'),
})
export const publicTopicRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: 'topics/$slug',
  component: lazyRouteComponent(() => import('@/pages/public-social'), 'PublicTopicPage'),
})
export const publicSearchRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: 'search',
  validateSearch: (s: Record<string, unknown>): { q?: string; tab?: string } => ({
    q: typeof s.q === 'string' ? s.q.slice(0, 120) : '',
    tab: ['posts', 'people', 'listings', 'events'].includes(String(s.tab))
      ? String(s.tab)
      : 'posts',
  }),
  component: lazyRouteComponent(() => import('@/pages/public-social'), 'PublicSearchPage'),
})
export const publicMarketplaceRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: 'marketplace',
  validateSearch: (s: Record<string, unknown>): { q?: string; category?: string } => ({
    q: typeof s.q === 'string' ? s.q.slice(0, 120) : '',
    category: typeof s.category === 'string' ? s.category.slice(0, 100) : '',
  }),
  component: lazyRouteComponent(
    () => import('@/pages/public-marketplace'),
    'PublicMarketplacePage',
  ),
})
export const publicListingRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: 'marketplace/$listingId',
  component: lazyRouteComponent(() => import('@/pages/listings'), 'PublicListingDetailPage'),
})
export const publicSellerRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: 'sellers/$sellerId',
  component: lazyRouteComponent(() => import('@/pages/public-marketplace'), 'PublicSellerPage'),
})
export const publicSavedRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: 'saved',
  component: lazyRouteComponent(() => import('@/pages/public-saved'), 'PublicSavedPage'),
})
export const publicAboutRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: 'about',
  component: lazyRouteComponent(() => import('@/pages/public-info'), 'PublicAboutPage'),
})
export const publicPrivacyRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: 'privacy',
  component: lazyRouteComponent(() => import('@/pages/policies'), 'PolicyPage'),
})
export const publicHelpRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: 'help',
  validateSearch: helpSearch,
  component: lazyRouteComponent(() => import('@/pages/support'), 'SupportPage'),
})
export const publicHelpArticleRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: 'help/$slug',
  component: lazyRouteComponent(() => import('@/pages/support'), 'SupportArticlePage'),
})
export const termsRoute = createRoute({ getParentRoute: () => publicRoute, path: 'terms', component: lazyRouteComponent(() => import('@/pages/policies'), 'PolicyPage') })
export const guidelinesRoute = createRoute({ getParentRoute: () => publicRoute, path: 'community-guidelines', component: lazyRouteComponent(() => import('@/pages/policies'), 'PolicyPage') })
export const cookiesRoute = createRoute({ getParentRoute: () => publicRoute, path: 'cookies', component: lazyRouteComponent(() => import('@/pages/policies'), 'PolicyPage') })
export const accessibilityRoute = createRoute({ getParentRoute: () => publicRoute, path: 'accessibility', component: lazyRouteComponent(() => import('@/pages/policies'), 'PolicyPage') })
export const contactRoute = createRoute({ getParentRoute: () => publicRoute, path: 'contact', component: lazyRouteComponent(() => import('@/pages/policies'), 'ContactPage') })
export const publicEventsRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: 'events',
  component: lazyRouteComponent(() => import('@/pages/public-events'), 'PublicEventsPage'),
})
export const publicEventRoute = createRoute({
  getParentRoute: () => publicRoute,
  path: 'events/$eventId',
  component: lazyRouteComponent(() => import('@/pages/public-events'), 'PublicEventPage'),
})
export const publicRoutes = [
  publicEventsRoute,
  publicEventRoute,
  publicHomeRoute,
  publicExploreRoute,
  publicPostRoute,
  publicProfileRoute,
  publicTopicRoute,
  publicSearchRoute,
  publicMarketplaceRoute,
  publicListingRoute,
  publicSellerRoute,
  publicSavedRoute,
  publicAboutRoute,
  publicPrivacyRoute,
  publicHelpRoute,
  publicHelpArticleRoute,
  termsRoute,
  guidelinesRoute,
  cookiesRoute,
  accessibilityRoute,
  contactRoute,
]
