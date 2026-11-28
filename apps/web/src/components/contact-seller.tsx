import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { AppButton } from '@superapp/ui'
import { useAppStore } from '@/hooks/useAppStore'
import { createDmThread } from '@/lib/dm'
import { featureError } from '@/lib/supplier-requests'

export function ContactSeller({
  sellerId,
  title,
  label = 'Message seller',
}: {
  sellerId: string
  title: string
  label?: string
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
