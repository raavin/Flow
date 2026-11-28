import { useState } from 'react'
import { Link, useSearch } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AppButton, AppCard, SectionHeading } from '@superapp/ui'
import { AppDialog } from '@/components/app-dialog'
import { MarketplaceOfferForm } from '@/components/marketplace-offer-form'
import { ListingStock } from '@/components/listing-stock'
import { MarketplaceViews } from '@/components/section-views'
import { QueryFeedback } from '@/components/request-feedback'
import { useAppStore } from '@/hooks/useAppStore'
import {
  deleteListingImage,
  fetchBusinessListings,
  fetchListingImages,
  fetchMarketplaceProjects,
  getListingImageUrl,
  uploadListingImage,
  updateListingPublished,
  type ListingDetail,
} from '@/lib/marketplace'
import { fetchSales, fetchInventory } from '@/lib/sales'
import { OFFER_KINDS } from '@/lib/marketplace-model'
import { featureError } from '@/lib/supplier-requests'

function ListingPhotos({ listingId, onChanged }: { listingId: string; onChanged: () => void }) {
  const images = useQuery({
    queryKey: ['listing-images', listingId],
    queryFn: () => fetchListingImages(listingId),
  })
  const remove = useMutation({
    mutationFn: deleteListingImage,
    onSuccess: async () => {
      await images.refetch()
      onChanged()
    },
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function upload(files: File[]) {
    if (!files?.length) return
    setBusy(true)
    setError('')
    try {
      if ((images.data?.length ?? 0) + files.length > 10)
        throw new Error('Use up to 10 photos per listing.')
      if (
        files.some(
          (f) =>
            !['image/jpeg', 'image/png', 'image/webp'].includes(f.type) ||
            f.size > 10 * 1024 * 1024,
        )
      )
        throw new Error('Choose JPG, PNG or WebP images up to 10 MB each.')
      for (let i = 0; i < files.length; i++)
        await uploadListingImage(listingId, files[i], (images.data?.length ?? 0) + i)
      await images.refetch()
      onChanged()
    } catch (e) {
      setError(featureError(e))
      await images.refetch()
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink/65">
        Listing photos are public. Do not upload receipts or private documents here.
      </p>
      <div className="flex flex-wrap gap-2">
        {images.data?.map((im) => (
          <div key={im.id} className="space-y-1">
            <img
              src={getListingImageUrl(im.storagePath)}
              alt={im.altText}
              className="h-20 w-20 border border-border object-cover"
              loading="lazy"
            />
            <AppButton
              variant="ghost"
              disabled={busy || remove.isPending}
              onClick={() => remove.mutate(im)}
              aria-label={`Remove ${im.altText || 'photo'}`}
            >
              Remove
            </AppButton>
          </div>
        ))}
      </div>
      <label className="ui-upload-chip cursor-pointer">
        <input
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          disabled={busy || remove.isPending || images.isPending || images.isError}
          className="sr-only"
          onChange={(e) => {
            void upload(Array.from(e.target.files ?? []))
            e.target.value = ''
          }}
        />
        {busy ? 'Uploading…' : 'Add photos'}
      </label>
      <p className="text-xs text-ink/65">JPG, PNG or WebP · up to 10 MB each</p>
      {error && <p role="alert">{error}</p>}
      {remove.error && <p role="alert">{featureError(remove.error)}</p>}
      <QueryFeedback query={images} />
    </div>
  )
}

export function ListingsManagementPage() {
  const { session } = useAppStore()
  const ownerId = session?.user.id ?? ''
  const client = useQueryClient()
  const search = useSearch({ strict: false }) as { projectId?: string }
  const listings = useQuery({
    queryKey: ['business-listings', ownerId],
    queryFn: () => fetchBusinessListings(ownerId),
    enabled: !!ownerId,
  })
  const projects = useQuery({
    queryKey: ['marketplace-projects', ownerId],
    queryFn: () => fetchMarketplaceProjects(ownerId),
    enabled: !!ownerId,
  })
  const sales = useQuery({
    queryKey: ['sales', ownerId],
    queryFn: () => fetchSales(ownerId),
    enabled: !!ownerId,
  })
  const inventory = useQuery({
    queryKey: ['inventory', ownerId],
    queryFn: () => fetchInventory(ownerId),
    enabled: !!ownerId,
  })
  const [editor, setEditor] = useState<ListingDetail | 'new' | null>(null)
  const [stock, setStock] = useState<ListingDetail | null>(null)
  const [photos, setPhotos] = useState<ListingDetail | null>(null)
  const [notice, setNotice] = useState('')
  function refresh() {
    for (const key of [
      'business-listings',
      'marketplace-browse',
      'project-listings',
      'listing',
      'listing-images',
    ])
      void client.invalidateQueries({ queryKey: [key] })
  }
  const pause = useMutation({
    mutationFn: (l: ListingDetail) => updateListingPublished(l.id, false),
    onSuccess: refresh,
  })
  const items = (listings.data ?? []).filter(
    (l) => !search.projectId || l.workspace_project_id === search.projectId,
  )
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
      <AppCard className="space-y-4">
        {search.projectId && (
          <p className="text-sm">
            Showing listings for{' '}
            {projects.data?.find((p) => p.id === search.projectId)?.title ?? 'this project'}.{' '}
            <Link to="/app/marketplace/manage" search={{}} className="underline">
              All my listings
            </Link>
          </p>
        )}
        <p className="text-sm text-ink/65">
          Sell or give away items, services, digital work, templates and experiences. Manage sales,
          stock and payments; Flow does not process payments.
        </p>
        {notice && <p role="status">{notice}</p>}
        <QueryFeedback query={listings} />
        <QueryFeedback query={sales} />
        <QueryFeedback query={inventory} />
        <QueryFeedback query={projects} />
        {pause.error && <p role="alert">{featureError(pause.error)}</p>}
        {listings.isSuccess && items.length === 0 ? (
          <div className="border border-dashed border-border p-8 text-center">
            <p className="font-semibold">No listings yet</p>
            <p className="mt-2 text-sm text-ink/65">
              Start with a draft. Add details and photos, then publish when ready.
            </p>
          </div>
        ) : null}
        {items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">
              <caption className="sr-only">Your listings, stock and sales</caption>
              <thead>
                <tr className="border-b border-border text-ink/60">
                  <th className="p-3">Listing</th>
                  <th className="p-3">Price</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Project</th>
                  <th className="p-3 text-right">Available</th>
                  <th className="p-3">Sales</th>
                  <th className="p-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((l) => {
                  const sold = sales.data?.filter((s) =>
                    s.marketplace_sale_lines.some((line) => line.listing_id === l.id),
                  ).length
                  const itemStock = inventory.data?.find((i) => i.listing_id === l.id)
                  return (
                    <tr key={l.id} className="border-b border-border align-top">
                      <td className="p-3">
                        <Link
                          to="/app/marketplace/listings/$listingId"
                          params={{ listingId: l.id }}
                          className="font-semibold underline"
                        >
                          {l.title}
                        </Link>
                        <p className="mt-1 text-xs text-ink/60">{OFFER_KINDS[l.kind]}</p>
                      </td>
                      <td className="p-3 whitespace-nowrap">{l.price_label}</td>
                      <td className="p-3">{l.is_published ? 'Published' : 'Draft'}</td>
                      <td className="p-3">
                        <Link
                          to="/app/budgets"
                          search={{
                            view: l.workspace_project_id
                              ? `project:${l.workspace_project_id}`
                              : undefined,
                          }}
                          className="underline"
                        >
                          {projects.data?.find((p) => p.id === l.workspace_project_id)?.title ??
                            'Personal money'}
                        </Link>
                      </td>
                      <td className="p-3 text-right tabular-nums">
                        {inventory.isSuccess
                          ? itemStock?.enabled
                            ? itemStock.available
                            : 'Not tracked'
                          : '—'}
                      </td>
                      <td className="p-3">
                        <Link
                          to="/app/marketplace/sales"
                          search={{ listingId: l.id }}
                          className="underline"
                        >
                          {sold ?? '—'} sales
                        </Link>
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-2">
                          <AppButton variant="secondary" onClick={() => setEditor(l)}>
                            Edit
                          </AppButton>
                          <AppButton variant="ghost" onClick={() => setPhotos(l)}>
                            Photos
                          </AppButton>
                          <Link
                            to="/app/marketplace/sales"
                            search={{
                              listingId: l.id,
                              projectId: l.workspace_project_id ?? undefined,
                              new: true,
                            }}
                            className="ui-button ui-button--secondary"
                          >
                            Record sale
                          </Link>
                          {l.kind === 'product' && (
                            <AppButton
                              variant="ghost"
                              disabled={!inventory.isSuccess}
                              onClick={() => setStock(l)}
                            >
                              Stock
                            </AppButton>
                          )}
                          {l.is_published && (
                            <AppButton
                              variant="ghost"
                              disabled={pause.isPending}
                              onClick={() => pause.mutate(l)}
                            >
                              Unpublish
                            </AppButton>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </AppCard>
      {editor && (
        <AppDialog
          title={editor === 'new' ? 'New listing' : 'Edit listing'}
          wide
          onClose={() => setEditor(null)}
        >
          <MarketplaceOfferForm
            listing={editor === 'new' ? undefined : editor}
            initialProject={search.projectId}
            onCancel={() => setEditor(null)}
            onSaved={() => {
              setEditor(null)
              setNotice('Listing saved.')
              refresh()
            }}
          />
        </AppDialog>
      )}
      {photos && (
        <AppDialog title={`Photos · ${photos.title}`} onClose={() => setPhotos(null)}>
          <ListingPhotos listingId={photos.id} onChanged={refresh} />
        </AppDialog>
      )}
      {stock && (
        <AppDialog title={`Stock · ${stock.title}`} onClose={() => setStock(null)}>
          <ListingStock
            listingId={stock.id}
            inventory={inventory.data?.find((i) => i.listing_id === stock.id)}
            onSaved={() => {
              setStock(null)
              setNotice('Stock updated.')
            }}
          />
        </AppDialog>
      )}
    </div>
  )
}
