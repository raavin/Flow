import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { AppButton } from '@superapp/ui'
import { useAppStore } from '@/hooks/useAppStore'
import { createDmThread } from '@/lib/dm'
import { featureError } from '@/lib/supplier-requests'

export function ContactSeller({
  sellerId,
  title,
  label = 'Message seller',
  returnTo,
}: {
  sellerId: string
  title: string
  label?: string
  returnTo?: string
}) {
  const { session } = useAppStore()
  const navigate = useNavigate()
  const client = useQueryClient()
  const contact = useMutation({
    mutationFn: () =>
      createDmThread({
        ownerId: session!.user.id,
        title,
        threadKind: 'direct',
        memberIds: [sellerId],
      }),
    onSuccess: (thread) => {
      void client.invalidateQueries({ queryKey: ['dm-threads'] })
      void navigate({
        to: '/app/messages/dm/$threadId',
        params: { threadId: thread.id },
      })
    },
  })
  if (!sellerId || session?.user.id === sellerId) return null
  if (!session)
    return (
      <Link
        to="/signin"
        search={{ returnTo: returnTo ?? `/sellers/${sellerId}` }}
        className="ui-button ui-button--primary w-full justify-center"
      >
        {label}
      </Link>
    )
  return (
    <div className="space-y-2">
      <AppButton
        disabled={!session || contact.isPending}
        onClick={() => contact.mutate()}
        className="w-full justify-center"
      >
        {contact.isPending ? 'Opening…' : label}
      </AppButton>
      {contact.error && (
        <p role="alert" className="text-sm text-red-700">
          {featureError(contact.error)}
        </p>
      )}
    </div>
  )
}
