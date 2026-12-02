import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAppStore } from '@/hooks/useAppStore'
import { avatarColour, avatarInitials, type AvatarColour } from '@/lib/avatar-colours'
import { loadProfilePhoto, validProfileId } from '@/lib/profile-photos'
import { useNearViewport } from './deferred-section'

export function ProfileAvatar({ profileId, label, size = 48, eager = false, colour, initialsOnly = false, className = '' }: {
  profileId?: string | null; label: string; size?: number; eager?: boolean; colour?: AvatarColour | null; initialsOnly?: boolean; className?: string
}) {
  const { session, loading } = useAppStore()
  const viewport = useNearViewport<HTMLSpanElement>()
  const [failed, setFailed] = useState<string | null>(null)
  const query = useQuery({
    queryKey: ['profile-photo', session?.user.id ?? null, profileId],
    queryFn: ({ signal }) => loadProfilePhoto(profileId!, session?.user.id ?? null, signal),
    enabled: !loading && validProfileId(profileId) && !initialsOnly && (eager || viewport.visible),
    staleTime: 240_000, gcTime: 300_000, retry: false,
  })
  const src = initialsOnly ? null : query.data?.url
  return <span ref={viewport.ref} aria-hidden="true" className={`ui-avatar-badge relative overflow-hidden ${className}`} style={{
    width: size, height: size, fontSize: Math.max(11, Math.round(size * .34)), borderRadius: '50%',
    backgroundColor: avatarColour(profileId || label, colour === undefined ? query.data?.colour : colour), color: '#17202B',
  }}>
    {avatarInitials(label)}
    {src && failed !== src && <img key={src} src={src} alt="" width={size} height={size} decoding="async" loading={eager ? 'eager' : 'lazy'}
      className="absolute inset-0 h-full w-full object-cover" onError={() => {
        setFailed(src)
        if (!query.isFetching && Date.now() - query.dataUpdatedAt > 240_000) void query.refetch()
      }} />}
  </span>
}
