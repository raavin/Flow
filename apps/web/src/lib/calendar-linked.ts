import { DateTime } from 'luxon'
import { supabase } from './supabase'
import { shiftDay } from './calendar-dates'
import { calendarDay } from './coordination-dates'
export type LinkedCalendarItem = {
  id: string
  source: 'task' | 'block' | 'plan' | 'sale'
  sourceId: string
  title: string
  startsAt: string
  endsAt: string
  isAllDay: boolean
  projectId: string | null
  detail: string
  completed: boolean
  url: string
}
type Row = Record<string, unknown>
export async function fetchCalendarLinkedItems(
  start: string,
  end: string,
  signal?: AbortSignal,
  zone = 'UTC',
): Promise<LinkedCalendarItem[]> {
  if (!supabase) return []
  const first = DateTime.fromISO(start, { zone }).toISODate()!,
    last = DateTime.fromISO(end, { zone }).toISODate()!
  async function rows(
    table: string,
    select: string,
    filter: (query: ReturnType<typeof base>) => ReturnType<typeof base>,
  ) {
    const result: Row[] = []
    for (let page = 0; ; page++) {
      let q = filter(base(table, select))
        .order('id')
        .range(page * 500, page * 500 + 499)
      if (signal) q = q.abortSignal(signal)
      const { data, error } = await q
      if (error) throw error
      result.push(...((data ?? []) as unknown as Row[]))
      if ((data?.length ?? 0) < 500) return result
    }
  }
  function base(table: string, select: string) {
    return supabase!.from(table).select(select)
  }
  const [tasks, blocks, plans, sales] = await Promise.all([
    rows('tasks', 'id,project_id,title,due_on,status', (q) =>
      q.gte('due_on', first).lt('due_on', last),
    ),
    rows('milestones', 'id,project_id,title,starts_on,ends_on,progress,lane', (q) =>
      q.lt('starts_on', last).gte('ends_on', first),
    ),
    rows(
      'coordination_objects',
      'id,source_table,source_id,title,starts_at,ends_at,due_at,is_all_day,linked_project_id,state,display_kind,metadata',
      (q) =>
        q
          .not('state', 'in', '(archived,cancelled)')
          .not('kind', 'in', '(message,dm_thread)')
          .or(
            `and(starts_at.lt.${end},ends_at.gte.${start}),and(due_at.gte.${start},due_at.lt.${end}),and(starts_at.gte.${start},starts_at.lt.${end})`,
          ),
    ),
    rows(
      'marketplace_sales',
      'id,project_id,customer_name,due_on,deliver_on,fulfillment,status,total_cents,received_cents',
      (q) =>
        q
          .eq('status', 'confirmed')
          .or(
            `and(due_on.gte.${first},due_on.lt.${last}),and(deliver_on.gte.${first},deliver_on.lt.${last})`,
          ),
    ),
  ])
  const items: LinkedCalendarItem[] = []
  for (const t of tasks)
    items.push({
      id: `task:${t.id}`,
      source: 'task',
      sourceId: String(t.id),
      title: String(t.title),
      startsAt: String(t.due_on),
      endsAt: shiftDay(String(t.due_on), 1),
      isAllDay: true,
      projectId: t.project_id as string,
      completed: t.status === 'done',
      detail: 'Task due',
      url: `/app/projects/${t.project_id}/tasks`,
    })
  for (const t of blocks)
    items.push({
      id: `block:${t.id}`,
      source: 'block',
      sourceId: String(t.id),
      title: String(t.title),
      startsAt: String(t.starts_on),
      endsAt: shiftDay(String(t.ends_on), 1),
      isAllDay: true,
      projectId: t.project_id as string,
      completed: Number(t.progress) >= 100,
      detail: 'Timeline block',
      url: `/app/projects/${t.project_id}/timeline`,
    })
  for (const p of plans) {
    if (['calendar_events', 'tasks', 'milestones'].includes(String(p.source_table))) continue
    let a = (p.starts_at ?? p.due_at) as string | null,
      b = (p.ends_at ?? p.due_at ?? p.starts_at) as string | null
    if (!a || !b) continue
    const allDay = Boolean(p.is_all_day) || !p.starts_at || !p.ends_at
    if (allDay) {
      const meta = p.metadata as Record<string, unknown> | null
      const legacy = p.is_all_day && !meta?.templateApplicationId
      a = legacy ? a.slice(0, 10) : calendarDay(a)!
      b = shiftDay(legacy ? b.slice(0, 10) : calendarDay(b)!, 1)
    }
    if (a === b) b = new Date(new Date(a).getTime() + 30 * 60000).toISOString()
    items.push({
      id: `plan:${p.id}`,
      source: 'plan',
      sourceId: String(p.id),
      title: String(p.title),
      startsAt: a,
      endsAt: b,
      isAllDay: allDay,
      projectId: p.linked_project_id as string | null,
      completed: p.state === 'completed',
      detail: String(p.display_kind),
      url: `/app/coordination/${p.id}`,
    })
  }
  for (const s of sales) {
    const common = {
      source: 'sale' as const,
      sourceId: String(s.id),
      projectId: s.project_id as string | null,
      isAllDay: true,
      completed: false,
      url: `/app/marketplace/sales?saleId=${s.id}`,
    }
    if (s.deliver_on && s.fulfillment !== 'fulfilled')
      items.push({
        ...common,
        id: `sale-delivery:${s.id}`,
        title: `Delivery · ${s.customer_name || 'Sale'}`,
        startsAt: String(s.deliver_on),
        endsAt: shiftDay(String(s.deliver_on), 1),
        detail: 'Sale delivery',
      })
    if (s.due_on && Number(s.received_cents) < Number(s.total_cents))
      items.push({
        ...common,
        id: `sale-due:${s.id}`,
        title: `Payment due · ${s.customer_name || 'Sale'}`,
        startsAt: String(s.due_on),
        endsAt: shiftDay(String(s.due_on), 1),
        detail: 'Sale payment due',
      })
  }
  return items
}
