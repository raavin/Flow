import { StatusIndicator } from '@/components/status-indicator'
import { ListingImage } from '@/components/listing-image'
import { Fragment, lazy, Suspense, useState } from 'react'
import { Link, useSearch } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { AppButton, AppCard, AppInput, SectionHeading } from '@superapp/ui'
import { AppDialog } from '@/components/app-dialog'
import { ListingStock } from '@/components/listing-stock'
import { TablePagination } from '@/components/table-pagination'
import { MarketplaceViews } from '@/components/section-views'
import { QueryFeedback } from '@/components/request-feedback'
import { useAppStore } from '@/hooks/useAppStore'
import {
  fetchManagedListings,
  fetchListingDetail,
  fetchListingImages,
  fetchMarketplaceProjects,
  updateListingPublished,
  type ManagedListing,
} from '@/lib/marketplace'
import { fetchListingInventory } from '@/lib/sales'
import { OFFER_KINDS } from '@/lib/marketplace-model'
import { featureError } from '@/lib/supplier-requests'

const MarketplaceOfferForm = lazy(() =>
  import('@/components/marketplace-offer-form').then((m) => ({ default: m.MarketplaceOfferForm })),
)

function ListingDetails({ item, onEdit }: { item: ManagedListing; onEdit: () => void }) {
  const [stockOpen, setStockOpen] = useState(false)
  const detail = useQuery({
    queryKey: ['listing', item.id],
    queryFn: () => fetchListingDetail(item.id),
    staleTime: 0,
    refetchOnMount: 'always',
  })
  const photos = useQuery({
    queryKey: ['listing-images', item.id],
    queryFn: () => fetchListingImages(item.id),
    staleTime: 0,
    refetchOnMount: 'always',
  })
  const inventory = useQuery({
    queryKey: ['inventory', 'listing', item.id],
    queryFn: () => fetchListingInventory(item.id),
    enabled: item.kind === 'product',
    staleTime: 0,
    refetchOnMount: 'always',
  })
  return (
    <div id={`listing-details-${item.id}`} className="table-row-details space-y-3 bg-cloud/40 p-4">
      <h3 className="font-semibold">{item.title}</h3>
      <QueryFeedback query={detail} />
      {detail.data && (
        <p className="max-w-3xl whitespace-pre-wrap text-sm">
          {detail.data.description || detail.data.summary || 'No description.'}
        </p>
      )}
      <QueryFeedback query={photos} />
      <div className="flex gap-2 overflow-x-auto">
        {photos.data?.map((photo) => (
          <ListingImage
            key={photo.id}
            path={photo.storagePath}
            alt={photo.altText || item.title}
            width={112}
            height={112}
            loading="lazy"
            decoding="async"
            className="h-28 w-28 shrink-0 object-cover border border-border"
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <AppButton variant="secondary" onClick={onEdit}>
          Edit listing & photos
        </AppButton>
        <Link
          to="/app/marketplace/listings/$listingId"
          params={{ listingId: item.id }}
          className="underline"
        >
          View listing
        </Link>
        <Link to="/app/marketplace/sales" search={{ listingId: item.id }} className="underline">
          View sales
        </Link>
        {item.kind === 'product' && (
          <>
            <QueryFeedback query={inventory} />
            {inventory.isSuccess && (
              <StatusIndicator tone={inventory.data?.enabled && inventory.data.available === 0 ? "warning" : "neutral"}>
                {inventory.data?.enabled
                  ? inventory.data.available === 0 ? 'Out of stock' : `${inventory.data.available} available`
                  : 'Stock not tracked'}
              </StatusIndicator>
            )}
            <AppButton
              variant="ghost"
              disabled={!inventory.isSuccess}
              onClick={() => setStockOpen(true)}
            >
              Manage stock
            </AppButton>
          </>
        )}
      </div>
      {stockOpen && (
        <AppDialog title={`Stock · ${item.title}`} onClose={() => setStockOpen(false)}>
          <ListingStock
            listingId={item.id}
            inventory={inventory.data ?? undefined}
            onSaved={() => {
              setStockOpen(false)
              void inventory.refetch()
            }}
          />
        </AppDialog>
      )}
    </div>
  )
}
function ListingEditor({
  id,
  projectId,
  onSaved,
  onCancel,
  onBusyChange,
}: {
  id: string
  projectId?: string
  onSaved: () => void
  onCancel: () => void
  onBusyChange: (busy: boolean) => void
}) {
  const detail = useQuery({
    queryKey: ['listing', id],
    queryFn: () => fetchListingDetail(id),
    enabled: id !== 'new',
    staleTime: 0,
    refetchOnMount: 'always',
  })
  if (id !== 'new' && !detail.data)
    return (
      <>
        <QueryFeedback query={detail} />
        {detail.isSuccess && <p>This listing is unavailable.</p>}
      </>
    )
  return (
    <Suspense fallback={<p role="status">Loading editor…</p>}>
      <MarketplaceOfferForm
        listing={
          id === 'new' ? undefined : { ...detail.data!, workspace_project_id: projectId ?? null }
        }
        initialProject={projectId}
        onSaved={onSaved}
        onCancel={onCancel}
        onBusyChange={onBusyChange}
      />
    </Suspense>
  )
}
export function ListingsManagementPage() {
  const ownerId = useAppStore().session?.user.id ?? ''
  const client = useQueryClient()
  const search = useSearch({ strict: false }) as { projectId?: string }
  const listings = useQuery({
    queryKey: ['managed-listings', ownerId],
    queryFn: () => fetchManagedListings(ownerId),
    enabled: !!ownerId,
  })
  const projects = useQuery({
    queryKey: ['marketplace-projects', ownerId],
    queryFn: () => fetchMarketplaceProjects(ownerId),
    enabled: !!ownerId,
  })
  const [editor, setEditor] = useState<ManagedListing | 'new' | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [needle, setNeedle] = useState('')
  const [page, setPage] = useState(0)
  const [notice, setNotice] = useState('')
  const [editorBusy, setEditorBusy] = useState(false)
  function refresh() {
    for (const key of [
      'managed-listings',
      'business-listings',
      'marketplace-browse',
      'project-listings',
      'listing',
      'listing-images',
      'public-listings',
      'public-listing-detail',
      'public-saved',
      'public-events',
    ])
      void client.invalidateQueries({ queryKey: [key] })
  }
  const pause = useMutation({
    mutationFn: (item: ManagedListing) => updateListingPublished(item.id, false),
    onSuccess: refresh,
  })
  const items = (listings.data ?? []).filter(
    (item) =>
      (!search.projectId || item.workspace_project_id === search.projectId) &&
      item.title.toLowerCase().includes(needle.toLowerCase()),
  )
  const currentPage = Math.min(page, Math.max(0, Math.ceil(items.length / 25) - 1))
  const toggle = (id: string) => setExpanded((current) => (current === id ? null : id))
  return (
    <div className="space-y-4">
      <AppCard>
        <SectionHeading
          level={1}
          title="My listings"
          action={
            <AppButton
              onClick={() => {
                setNotice('')
                setEditor('new')
              }}
            >
              New listing
            </AppButton>
          }
        />
      </AppCard>
      <MarketplaceViews active="listings" />
      <AppCard className="space-y-4 min-w-0">
        {search.projectId && (
          <p className="text-sm">
            {projects.data?.find((p) => p.id === search.projectId)?.title ?? 'This project'} ·{' '}
            <Link to="/app/marketplace/manage" search={{}} className="underline">
              All my listings
            </Link>
          </p>
        )}
        <AppInput
          type="search"
          className="max-w-md"
          aria-label="Search my listings"
          placeholder="Search listings"
          value={needle}
          onChange={(e) => {
            setNeedle(e.target.value)
            setPage(0)
          }}
        />
        {notice && <p role="status">{notice}</p>}
        <QueryFeedback query={listings} />
        <QueryFeedback query={projects} />
        {pause.error && <p role="alert" className="text-danger">{featureError(pause.error)}</p>}
        <div className="ui-ledger-shell" role="region" aria-label="My listings table" tabIndex={0}>
          <table className="ui-data-table min-w-[760px]">
            <caption className="sr-only">
              Listings. Expand a row for photos, details and stock.
            </caption>
            <thead>
              <tr>
                <th scope="col">Listing</th>
                <th scope="col">Type</th>
                <th scope="col" className="text-right">
                  Price
                </th>
                <th scope="col">Status</th>
                <th scope="col">Project</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.slice(currentPage * 25, currentPage * 25 + 25).map((item) => (
                <Fragment key={item.id}>
                  <tr
                    className="cursor-pointer"
                    onClick={(e) => {
                      if (!(e.target as Element).closest('a,button,input,select')) toggle(item.id)
                    }}
                  >
                    <th scope="row" className="table-name">
                      <button
                        type="button"
                        className="budget-drill"
                        aria-label={`Details for ${item.title}`}
                        aria-expanded={expanded === item.id}
                        aria-controls={`listing-details-${item.id}`}
                        onClick={() => toggle(item.id)}
                      >
                        <span className="table-truncate" title={item.title}>
                          {item.title}
                        </span>
                        {expanded === item.id ? (
                          <ChevronDown size={16} />
                        ) : (
                          <ChevronRight size={16} />
                        )}
                      </button>
                    </th>
                    <td className="whitespace-nowrap">{OFFER_KINDS[item.kind]}</td>
                    <td className="text-right whitespace-nowrap tabular-nums">
                      {item.price_label}
                    </td>
                    <td><StatusIndicator tone={pause.isPending && pause.variables?.id === item.id ? 'neutral' : item.is_published ? 'success' : 'neutral'}>{pause.isPending && pause.variables?.id === item.id ? 'Saving…' : item.is_published ? 'Published' : 'Draft'}</StatusIndicator></td>
                    <td>
                      <Link
                        to="/app/budgets"
                        search={{
                          view: item.workspace_project_id
                            ? `project:${item.workspace_project_id}`
                            : undefined,
                        }}
                        className="table-truncate underline"
                      >
                        {projects.data?.find((p) => p.id === item.workspace_project_id)?.title ??
                          'Personal money'}
                      </Link>
                    </td>
                    <td>
                      <div className="flex gap-1 whitespace-nowrap">
                        <AppButton variant="ghost" onClick={() => setEditor(item)}>
                          Edit
                        </AppButton>
                        <Link
                          to="/app/marketplace/sales"
                          search={{
                            listingId: item.id,
                            projectId: item.workspace_project_id ?? undefined,
                            new: true,
                          }}
                          className="ui-button ui-button--secondary"
                        >
                          Record sale
                        </Link>
                        {item.is_published && (
                          <AppButton
                            variant="ghost"
                            disabled={pause.isPending}
                            onClick={() => pause.mutate(item)}
                          >
                            Unpublish
                          </AppButton>
                        )}
                      </div>
                    </td>
                  </tr>
                  {expanded === item.id && (
                    <tr>
                      <td colSpan={6} className="!p-0">
                        <ListingDetails item={item} onEdit={() => setEditor(item)} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
            {items.length > 0 && (
              <tfoot>
                <tr>
                  <th scope="row" colSpan={6}>
                    {items.length} listing{items.length === 1 ? '' : 's'} ·{' '}
                    {items.filter((item) => item.is_published).length} published
                  </th>
                </tr>
              </tfoot>
            )}
          </table>
          {listings.isSuccess && !items.length && (
            <p className="p-4 text-sm text-ink/65">
              {needle
                ? 'No matching listings.'
                : 'No listings yet. Choose New listing to add details and photos.'}
            </p>
          )}
        </div>
        <TablePagination count={items.length} page={currentPage} onPage={setPage} />
      </AppCard>
      {editor && (
        <AppDialog
          title={editor === 'new' ? 'New listing' : 'Edit listing'}
          wide
          busy={editorBusy}
          onClose={() => setEditor(null)}
        >
          <ListingEditor
            onBusyChange={setEditorBusy}
            id={editor === 'new' ? 'new' : editor.id}
            projectId={
              editor === 'new' ? search.projectId : (editor.workspace_project_id ?? undefined)
            }
            onCancel={() => setEditor(null)}
            onSaved={() => {
              setEditor(null)
              setNotice('Listing saved.')
              refresh()
            }}
          />
        </AppDialog>
      )}
    </div>
  )
}
