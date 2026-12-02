import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AppButton } from '@superapp/ui'
import { ProfileAvatar } from './profile-avatar'
import { QueryFeedback } from './request-feedback'
import { avatarColours, type AvatarColour } from '@/lib/avatar-colours'
import { fetchProfileAppearance, saveProfileAppearance } from '@/lib/profile-photos'
import { centredCrop, decodeProfilePhoto, photoCrop, prepareProfilePhoto, type DecodedPhoto } from '@/lib/prepare-profile-photo'
import { supabase } from '@/lib/supabase'

export default function ProfilePhotoEditor({ userId, name }: { userId: string; name: string }) {
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['profile-appearance', userId], queryFn: () => fetchProfileAppearance(userId) })
  const [colour, setColour] = useState<AvatarColour | null>(null)
  const [photo, setPhoto] = useState<DecodedPhoto | null>(null)
  const [crop, setCrop] = useState(centredCrop)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const currentPhoto = useRef<DecodedPhoto | null>(null)
  const generation = useRef(0)
  const initialised = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    if (query.data && !initialised.current) { setColour(query.data.avatar_colour ?? null); initialised.current = true }
  }, [query.data])
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; currentPhoto.current?.dispose() }
  }, [])
  const discard = () => { generation.current++; currentPhoto.current?.dispose(); currentPhoto.current = null; setPhoto(null); setCrop(centredCrop) }
  const choose = async (file?: File) => {
    if (!file) return
    const version = ++generation.current
    setOpening(true); setError(''); setNotice('')
    try {
      const decoded = await decodeProfilePhoto(file)
      if (!mounted.current || version !== generation.current) { decoded.dispose(); return }
      currentPhoto.current?.dispose(); currentPhoto.current = decoded; setPhoto(decoded); setCrop(centredCrop)
    } catch (cause) {
      if (mounted.current && version === generation.current) setError(cause instanceof Error ? cause.message : 'This photo could not be opened.')
    } finally { if (mounted.current && version === generation.current) setOpening(false) }
  }
  const save = useMutation({
    mutationFn: async ({ remove = false }: { remove?: boolean }) => {
      if (!query.data) throw new Error('Your profile image has not loaded yet.')
      const file = remove ? null : photo ? await prepareProfilePhoto(photo, crop) : undefined
      return saveProfileAppearance(userId, query.data, colour, file)
    },
    onMutate: () => { setError(''); setNotice('') },
    onSuccess: async (appearance) => {
      if ((await supabase?.auth.getSession())?.data.session?.user.id !== userId) return
      client.setQueryData(['profile-appearance', userId], appearance)
      await client.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'profile-photo' && q.queryKey[2] === userId })
      if (mounted.current) { discard(); setNotice('Profile image saved.'); setColour(appearance.avatar_colour) }
    },
    onError: (cause) => { if (mounted.current) setError(cause instanceof Error ? cause.message : 'Your profile image could not be saved.') },
  })
  const busy = opening || save.isPending
  const disabled = busy || !query.data
  const changed = !!photo || colour !== (query.data?.avatar_colour ?? null)
  const area = photo ? photoCrop(photo.width, photo.height, crop) : null
  const previewSize = 160
  return <section className="space-y-3 border-b border-border pb-5" aria-labelledby="profile-image-heading">
    <h2 id="profile-image-heading" className="text-sm font-semibold">Profile image</h2>
    <div className="flex flex-wrap items-center gap-4">
      <ProfileAvatar profileId={userId} label={name} size={72} eager colour={colour} />
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <AppButton type="button" variant="secondary" disabled={disabled} onClick={() => input.current?.click()}>
            {opening ? 'Opening…' : query.data?.avatar_path ? 'Change photo' : 'Add photo'}
          </AppButton>
          {query.data?.avatar_path && !photo && <AppButton type="button" variant="ghost" disabled={disabled} onClick={() => save.mutate({ remove: true })}>Remove photo</AppButton>}
        </div>
        <p className="text-xs text-muted">JPG, PNG or WebP, up to 10 MB.</p>
      </div>
    </div>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose profile photo" className="sr-only" disabled={disabled}
      onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void choose(file) }} />
    <QueryFeedback query={query} />
    {photo && area && <div className="flex flex-wrap items-start gap-5 rounded-control border border-border p-3">
      <div className="relative shrink-0 overflow-hidden rounded-full bg-cloud" style={{ width: previewSize, height: previewSize }}>
        <img alt="Profile photo preview" src={photo.url} draggable={false} style={{ position: 'absolute', maxWidth: 'none', width: photo.width / area.side * previewSize, height: photo.height / area.side * previewSize, left: -area.x / area.side * previewSize, top: -area.y / area.side * previewSize }} />
      </div>
      <div className="min-w-40 flex-1 space-y-3">
        <label className="block text-sm">Zoom<input aria-label="Photo zoom" className="mt-1 block w-full accent-interactive" type="range" min="1" max="3" step="0.05" value={crop.zoom} disabled={busy} onChange={(e) => setCrop({ ...crop, zoom: Number(e.target.value) })} /></label>
        {photo.width > area.side && <label className="block text-sm">Move left or right<input aria-label="Horizontal photo position" className="mt-1 block w-full accent-interactive" type="range" min="0" max="1" step="0.01" value={crop.x} disabled={busy} onChange={(e) => setCrop({ ...crop, x: Number(e.target.value) })} /></label>}
        {photo.height > area.side && <label className="block text-sm">Move up or down<input aria-label="Vertical photo position" className="mt-1 block w-full accent-interactive" type="range" min="0" max="1" step="0.01" value={crop.y} disabled={busy} onChange={(e) => setCrop({ ...crop, y: Number(e.target.value) })} /></label>}
        <AppButton type="button" variant="ghost" disabled={busy} onClick={() => setCrop(centredCrop)}>Centre photo</AppButton>
      </div>
    </div>}
    <fieldset disabled={disabled} className="space-y-2">
      <legend className="text-sm font-medium">Colour without a photo</legend>
      <div className="flex flex-wrap items-center gap-2">
        <ProfileAvatar profileId={userId} label={name} size={32} initialsOnly colour={colour} />
        <button type="button" className={colour === null ? 'ui-button ui-button--primary' : 'ui-button ui-button--secondary'} aria-pressed={colour === null} onClick={() => { setColour(null); setNotice('') }}>Automatic</button>
        {Object.entries(avatarColours).map(([key, value]) => <button key={key} type="button" aria-label={value.label} title={value.label} aria-pressed={colour === key}
          className="flex h-10 w-10 items-center justify-center rounded-full border-2" style={{ backgroundColor: value.background, color: '#17202B', borderColor: colour === key ? 'rgb(var(--color-interactive))' : 'transparent' }}
          onClick={() => { setColour(key as AvatarColour); setNotice('') }}><span aria-hidden="true">{colour === key ? '✓' : ''}</span></button>)}
      </div>
    </fieldset>
    <p className="text-xs text-muted">Shown with your profile and posts. Your privacy settings also apply to this image.</p>
    {changed && <div className="flex flex-wrap gap-2">
      <AppButton type="button" disabled={disabled} onClick={() => save.mutate({})}>{save.isPending ? 'Saving…' : photo ? 'Save image' : 'Save colour'}</AppButton>
      <AppButton type="button" variant="ghost" disabled={busy} onClick={() => { discard(); setColour(query.data?.avatar_colour ?? null); setError(''); setNotice('') }}>Cancel</AppButton>
    </div>}
    {save.isPending && <p role="status" className="text-sm text-muted">Saving profile image…</p>}
    {error && <p role="alert" className="text-sm text-danger">{error}{' '}<button type="button" className="underline" disabled={busy} onClick={() => void query.refetch()}>Reload current image</button></p>}
    {notice && <p role="status" className="text-sm text-success">{notice}</p>}
  </section>
}
