import { AppButton } from '@superapp/ui'
export function TablePagination({
  count,
  page,
  onPage,
  size = 25,
}: {
  count: number
  page: number
  onPage: (page: number) => void
  size?: number
}) {
  if (count <= size) return null
  return (
    <nav
      aria-label="Table pages"
      className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm"
    >
      <span>
        {page * size + 1}–{Math.min((page + 1) * size, count)} of {count}
      </span>
      <div className="flex gap-2">
        <AppButton variant="ghost" disabled={page === 0} onClick={() => onPage(page - 1)}>
          Previous page
        </AppButton>
        <AppButton
          variant="ghost"
          disabled={(page + 1) * size >= count}
          onClick={() => onPage(page + 1)}
        >
          Next page
        </AppButton>
      </div>
    </nav>
  )
}
