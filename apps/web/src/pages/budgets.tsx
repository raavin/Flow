import { useQuery } from '@tanstack/react-query'
import { useAppStore } from '@/hooks/useAppStore'
import { fetchBudgetAllocations } from '@/lib/budget-ledger'
import { budgetsRoute } from '@/route-definitions'

import { MoneyViews } from '@/components/section-views'
import { BudgetLedger } from '@/components/budget-ledger'

export function BudgetsPage() {
  const { view } = budgetsRoute.useSearch()
  const navigate = budgetsRoute.useNavigate()
  const owner = useAppStore().session?.user.id ?? ''
  // Observe the ledger's existing query only when an allocation needs project context.
  const allocations = useQuery({
    queryKey: ['allocations', owner, 'all'],
    queryFn: fetchBudgetAllocations,
    enabled: !!owner && !!view?.startsWith('allocation:'),
  })
  const allocationProject = view?.startsWith('allocation:')
    ? allocations.data?.find(row => row.id === view.slice(11))?.project_id
    : undefined
  return (
    <div className="space-y-4 min-w-0">
      <MoneyViews active="budgets" budgetView={view} activityProjectId={allocationProject} />
      <BudgetLedger
        focus={view ?? 'overall'}
        onFocus={(id) => {
          void navigate({ search: { view: id === 'overall' ? undefined : id } })
        }}
      />
    </div>
  )
}
