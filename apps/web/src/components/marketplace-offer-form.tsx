import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AppButton, AppInput, AppSelect, AppTextarea, FieldLabel } from '@superapp/ui'
import type { MarketplaceKind, PricingMode } from '@superapp/types'
import { useAppStore } from '@/hooks/useAppStore'
import {
  fetchMarketplaceProjects,
  saveMarketplaceOffer,
  fetchListingImages,
  uploadListingImage,
  type ListingDetail,
} from '@/lib/marketplace'
import { OFFER_KINDS, PRICE_MODES, DELIVERY_METHODS } from '@/lib/marketplace-model'
import { featureError } from '@/lib/supplier-requests'
import { ListingPhotoField, type PendingListingPhoto } from './listing-photo-field'

export function MarketplaceOfferForm({
  listing,
  initialProject = '',
  onSaved,
  onCancel,
  onBusyChange,
}: {
  listing?: ListingDetail
  initialProject?: string
  onSaved: (id: string) => void
  onCancel: () => void
  onBusyChange?: (busy: boolean) => void
}) {
  const { session } = useAppStore()
  const client = useQueryClient()
  const savedId = useRef<string | undefined>(listing?.id)
  const [photoListingId, setPhotoListingId] = useState(listing?.id)
  const [photos, setPhotos] = useState<PendingListingPhoto[]>([])
  const uploaded = useRef(new Map<string, string>())
  const uploadOrders = useRef(new Map<string, number>())
  const [progress, setProgress] = useState('')
  const projects = useQuery({
    queryKey: ['marketplace-projects', session?.user.id],
    queryFn: () => fetchMarketplaceProjects(session!.user.id),
    enabled: !!session,
  })
  const [title, setTitle] = useState(listing?.title ?? '')
  const [summary, setSummary] = useState(listing?.description || listing?.summary || '')
  const [kind, setKind] = useState<MarketplaceKind>(listing?.kind ?? 'product')
  const [category, setCategory] = useState(listing?.category ?? '')
  const [pricingMode, setPricing] = useState<PricingMode>(
    listing?.pricing_mode ?? (listing?.price_cents ? 'fixed' : 'free'),
  )
  const [amount, setAmount] = useState(
    listing?.price_cents ? String(listing.price_cents / 100) : '',
  )
  const [projectId, setProject] = useState(listing?.workspace_project_id ?? initialProject)
  const [sellerType, setSellerType] = useState<ListingDetail['seller_type']>(
    listing?.seller_type ?? 'personal',
  )
  const [deliveryMethod, setDelivery] = useState<ListingDetail['delivery_method']>(
    listing?.delivery_method ?? 'arrange',
  )
  const [itemCondition, setCondition] = useState<ListingDetail['item_condition']>(
    listing?.item_condition ?? 'not_applicable',
  )
  const [location, setLocation] = useState(listing?.location_label ?? '')
  const [deliveryNotes, setDeliveryNotes] = useState(listing?.fulfillment_notes ?? '')
  const [returnPolicy, setReturns] = useState(listing?.return_policy ?? '')
  const [steps, setSteps] = useState([
    ...(listing?.template_payload?.milestones ?? []).map((s) => ({ ...s })),
    ...(listing?.template_payload?.tasks ?? []).map((s) => ({
      ...s,
      durationDays: 1,
      lane: 'General',
    })),
  ])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(publish: boolean) {
    if (busy) return
    setError('')
    setBusy(true)
    onBusyChange?.(true)
    try {
      if (!title.trim()) throw new Error('Enter a title.')
      if (publish && !summary.trim())
        throw new Error('Describe what you are offering before publishing.')
      if (kind === 'template' && publish && (!steps.length || steps.some((s) => !s.title.trim())))
        throw new Error('Add a title for each template step before publishing.')
      if (
        steps.some(
          (s) =>
            !Number.isInteger(s.offsetDays) ||
            !Number.isInteger(s.durationDays) ||
            s.durationDays < 1,
        )
      )
        throw new Error('Use whole days for each step, with a duration of at least one day.')
      const offer = {
        listingId: savedId.current,
        title,
        summary,
        kind,
        category,
        pricingMode,
        amount,
        isPublished: publish,
        projectId,
        sellerType,
        deliveryMethod,
        itemCondition,
        location,
        deliveryNotes,
        returnPolicy,
        templatePayload: { milestones: steps },
      }
      const pending = photos.filter((photo) => !uploaded.current.has(photo.id))
      // A new listing stays a draft until every selected photo is attached.
      // Keep its ID and successful uploads when retrying a partial failure.
      setProgress('Saving listing…')
      const id = await saveMarketplaceOffer({
        ...offer,
        isPublished: pending.length && !listing?.is_published ? false : publish,
      })
      savedId.current = id
      setPhotoListingId(id)
      if (pending.length) {
        const existing = await fetchListingImages(id)
        const newPhotoCount = pending.filter(
          (photo) => !existing.some((image) => image.id === photo.id),
        ).length
        if (existing.length + newPhotoCount > 10)
          throw new Error('Use up to 10 photos per listing.')
        const firstOrder = existing.length
          ? Math.max(...existing.map((image) => image.sortOrder)) + 1
          : 0
        for (let i = 0; i < pending.length; i++) {
          const photo = pending[i]
          setProgress(`Uploading photo ${i + 1} of ${pending.length}…`)
          if (!uploadOrders.current.has(photo.id))
            uploadOrders.current.set(photo.id, firstOrder + i)
          const path = await uploadListingImage(
            id,
            photo.file,
            uploadOrders.current.get(photo.id)!,
            photo.id,
          )
          uploaded.current.set(photo.id, path)
          setPhotos((current) =>
            current.map((item) => (item.id === photo.id ? { ...item, uploadedPath: path } : item)),
          )
        }
        if (publish && !listing?.is_published) {
          setProgress('Publishing listing…')
          await saveMarketplaceOffer({ ...offer, listingId: id, isPublished: true })
        }
      }
      onSaved(id)
    } catch (e) {
      setError(
        `${savedId.current && !listing ? 'Your draft is saved. ' : ''}${featureError(e)}${photos.length ? ' Retry to finish saving the remaining photos.' : ''}`,
      )
    } finally {
      if (savedId.current)
        void client.invalidateQueries({ queryKey: ['listing-images', savedId.current] })
      setBusy(false)
      onBusyChange?.(false)
      setProgress('')
    }
  }
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault()
        void save(listing?.is_published ?? false)
      }}
    >
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
        <FieldLabel className="sm:col-span-2">
          Title
          <AppInput
            required
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="What are you offering?"
          />
        </FieldLabel>
        <FieldLabel>
          Type
          <AppSelect value={kind} onChange={(e) => setKind(e.target.value as MarketplaceKind)}>
            {Object.entries(OFFER_KINDS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </AppSelect>
        </FieldLabel>
        <FieldLabel>
          Selling as
          <AppSelect
            value={sellerType}
            onChange={(e) => setSellerType(e.target.value as typeof sellerType)}
          >
            <option value="personal">An individual</option>
            <option value="business">A business</option>
          </AppSelect>
        </FieldLabel>
        <FieldLabel className="sm:col-span-2">
          Description
          <AppTextarea
            maxLength={5000}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="What is included, and what should someone know?"
            className="min-h-28"
          />
        </FieldLabel>
        <div className="sm:col-span-2">
          <ListingPhotoField
            listingId={photoListingId}
            photos={photos}
            onChange={setPhotos}
            busy={busy}
          />
        </div>
        <FieldLabel>
          Price type
          <AppSelect
            value={pricingMode}
            onChange={(e) => setPricing(e.target.value as PricingMode)}
          >
            {Object.entries(PRICE_MODES).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </AppSelect>
        </FieldLabel>
        {['fixed', 'from'].includes(pricingMode) && (
          <FieldLabel>
            Price (AUD)
            <AppInput
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
            />
            <span className="text-xs font-normal text-ink/65">
              Include any applicable tax. Explain delivery costs below.
            </span>
          </FieldLabel>
        )}
        <FieldLabel>
          Category
          <AppInput
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="e.g. Furniture, design or events"
          />
        </FieldLabel>
        {kind === 'product' && (
          <FieldLabel>
            Condition
            <AppSelect
              value={itemCondition}
              onChange={(e) => setCondition(e.target.value as typeof itemCondition)}
            >
              <option value="not_applicable">Not specified</option>
              <option value="new">New</option>
              <option value="used">Used</option>
              <option value="refurbished">Refurbished</option>
            </AppSelect>
          </FieldLabel>
        )}
        <FieldLabel>
          Delivery or location
          <AppSelect
            value={deliveryMethod}
            onChange={(e) => setDelivery(e.target.value as typeof deliveryMethod)}
          >
            {Object.entries(DELIVERY_METHODS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </AppSelect>
        </FieldLabel>
        <FieldLabel>
          Area (optional)
          <AppInput
            maxLength={150}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Suburb or region, not your street address"
          />
        </FieldLabel>
        <FieldLabel className="sm:col-span-2">
          Delivery details
          <AppTextarea
            maxLength={2000}
            value={deliveryNotes}
            onChange={(e) => setDeliveryNotes(e.target.value)}
            placeholder="How and when will the buyer receive it? Include delivery charges or booking details."
          />
        </FieldLabel>
        <FieldLabel className="sm:col-span-2">
          Returns or cancellations
          <AppTextarea
            maxLength={2000}
            value={returnPolicy}
            onChange={(e) => setReturns(e.target.value)}
            placeholder="Explain your terms. These do not replace applicable consumer rights."
          />
        </FieldLabel>
      </fieldset>
      {kind === 'template' && (
        <fieldset disabled={busy} className="space-y-3">
          <legend className="font-semibold">Template steps</legend>
          <p className="text-sm text-ink/65">
            Days are relative to the buyer’s event date. Use negative days for preparation. Step
            titles are shown in the public preview.
          </p>
          {steps.map((step, i) => (
            <div key={i} className="grid grid-cols-[1fr_5rem_5rem_auto] gap-2 items-end">
              <FieldLabel>
                Step {i + 1}
                <AppInput
                  value={step.title}
                  onChange={(e) =>
                    setSteps(steps.map((s, n) => (n === i ? { ...s, title: e.target.value } : s)))
                  }
                />
              </FieldLabel>
              <FieldLabel>
                Days +/−
                <AppInput
                  type="number"
                  value={step.offsetDays}
                  onChange={(e) =>
                    setSteps(
                      steps.map((s, n) =>
                        n === i ? { ...s, offsetDays: Number(e.target.value) } : s,
                      ),
                    )
                  }
                />
              </FieldLabel>
              <FieldLabel>
                Duration
                <AppInput
                  type="number"
                  min={1}
                  value={step.durationDays}
                  onChange={(e) =>
                    setSteps(
                      steps.map((s, n) =>
                        n === i ? { ...s, durationDays: Number(e.target.value) } : s,
                      ),
                    )
                  }
                />
              </FieldLabel>
              <AppButton
                type="button"
                variant="ghost"
                aria-label={`Remove step ${i + 1}`}
                onClick={() => setSteps(steps.filter((_, n) => n !== i))}
              >
                ×
              </AppButton>
            </div>
          ))}
          <AppButton
            type="button"
            variant="secondary"
            onClick={() =>
              setSteps([...steps, { title: '', offsetDays: 0, durationDays: 1, lane: 'General' }])
            }
          >
            Add step
          </AppButton>
          {pricingMode !== 'free' && (
            <p className="text-sm text-ink/65">
              Paid template access must be arranged with the buyer. Flow does not collect payment or
              unlock paid templates automatically.
            </p>
          )}
        </fieldset>
      )}
      <fieldset disabled={busy} className="space-y-2 border-t border-border pt-4">
        <legend className="font-semibold">Money records · private</legend>
        <FieldLabel>
          Record income under
          <AppSelect value={projectId} onChange={(e) => setProject(e.target.value)}>
            <option value="">Personal money</option>
            {projects.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </AppSelect>
        </FieldLabel>
        <p className="text-sm text-ink/65">
          Income can be recorded against this listing in Money. Linking a project does not share its
          conversations, budget or receipts with buyers.
        </p>
      </fieldset>
      {progress && (
        <p role="status" className="text-sm">
          {progress}
        </p>
      )}
      {projects.error && <p role="alert" className="text-danger">Could not load your projects. Try again before saving.</p>}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <AppButton type="submit" disabled={busy || !!projects.error}>
          {busy ? 'Saving…' : listing?.is_published ? 'Save changes' : 'Save draft'}
        </AppButton>
        {!listing?.is_published && (
          <AppButton
            type="button"
            variant="secondary"
            disabled={busy || !!projects.error}
            onClick={() => void save(true)}
          >
            Publish listing
          </AppButton>
        )}
        <AppButton type="button" variant="ghost" disabled={busy} onClick={onCancel}>
          Cancel
        </AppButton>
      </div>
    </form>
  )
}
