import { defaultFeedConfig, defaultFeedPreferences } from '../../src/lib/discovery-model'
// Synthetic data only. This module never calls Supabase and rejects all writes.
const project = {
  id: 'sample-party',
  owner_id: 'audit-owner',
  title: 'Birthday dinner',
  category: 'Personal',
  status: 'active',
  project_kind: 'general',
  target_date: '2026-12-12',
  budget_cents: 50000,
}
const rows: Record<string, Record<string, unknown>[]> = {
  profiles: [{ id: 'audit-owner', avatar_path: null, avatar_colour: null }],
  money_budget_settings: [{ owner_id: 'audit-owner', budget_cents: 200000 }],
  budget_funds: [{ id: 'sample-personal', name: 'Personal', budget_cents: 80000 }],
  project_budget_limits: [
    { project_id: 'sample-party', budget_cents: 50000, fund_id: 'sample-personal' },
    { project_id: 'sample-launch', budget_cents: 100000 },
    { project_id: 'sample-completed', budget_cents: 0 },
  ],
  projects: [
    project,
    {
      ...project,
      id: 'sample-launch',
      title: 'Business launch',
      category: 'Work',
      budget_cents: 100000,
    },
    {
      ...project,
      id: 'sample-gifts',
      title: 'Birthday presents',
      budget_cents: null,
    },
    {
      ...project,
      id: 'sample-completed',
      title: 'Weekend trip',
      status: 'completed',
      budget_cents: 0,
    },
  ],
  marketplace_sales: [
    {
      id: '00000000-0000-0000-0000-000000000050',
      owner_id: 'audit-owner',
      number: 50,
      project_id: 'sample-party',
      customer_name: 'Sam',
      status: 'confirmed',
      fulfillment: 'in_progress',
      currency_code: 'AUD',
      sale_on: '2026-11-29',
      due_on: '2026-12-01',
      deliver_on: '2026-12-12',
      notes: 'Collect from the venue.',
      total_cents: 10000,
      received_cents: 4000,
      refunded_cents: 0,
      cost_cents: 3000,
      cost_complete: true,
      version: 3,
      created_at: '2026-11-29T00:00:00Z',
      marketplace_sale_lines: [
        {
          id: 'sample-sale-line',
          sale_id: '00000000-0000-0000-0000-000000000050',
          listing_id: 'sample-listing',
          title: 'Dinner checklist',
          kind: 'template',
          quantity: 2,
          unit_price_cents: 5000,
          unit_cost_cents: 1500,
          stock_tracked: false,
          restocked_quantity: 0,
          position: 0,
        },
      ],
    },
  ],
  marketplace_listings: [
    {
      id: 'sample-listing',
      owner_id: 'sample-seller',
      title: 'Dinner checklist',
      summary: 'A checklist for a dinner with friends.',
      kind: 'template',
      category: 'Events',
      price_cents: 0,
      price_label: 'Free',
      currency_code: 'AUD',
      is_published: true,
      created_at: '2026-11-26T00:00:00Z',
      template_payload: null,
    },
  ],
  business_profiles: [
    {
      id: 'sample-seller',
      business_name: 'Sample plans',
      category: 'Events',
      service_area: 'Melbourne',
      offerings: ['Dinner planning'],
    },
  ],
  social_profiles: [
    { id: 'sample-sam', handle: 'sam', display_name: 'Sam Lee', is_private: false },
    {
      id: 'audit-owner',
      handle: 'preview',
      display_name: 'Preview user',
      bio: 'Sample account for interface review.',
      is_private: false,
    },
  ],
  posts: [
    {
      id: 'sample-post',
      author_id: 'audit-owner',
      body: 'Planning a birthday dinner. What should we cook?',
      content_kind: 'discussion',
      visibility: 'public',
      created_at: '2026-11-26T00:00:00Z',
      updated_at: '2026-11-26T00:00:00Z',
      metadata: {},
      reply_to_post_id: null,
      quote_post_id: null,
      linked_project_id: null,
      is_promoted: false,
      mislabel_flag_count: 0,
      review_state: 'clear',
    },
  ],
  jobs: [
    {
      id: 'sample-job',
      owner_id: 'audit-owner',
      title: 'Catering setup',
      customer_name: 'Sam',
      linked_project_id: 'sample-party',
      status: 'upcoming',
      payment_state: 'unpaid',
      booking_at: '2026-12-12T07:00:00Z',
      notes: 'Confirm guest numbers.',
      created_at: '2026-11-26T00:00:00Z',
    },
  ],
  project_participants: [
    {
      id: 'sample-person',
      project_id: 'sample-party',
      owner_id: 'audit-owner',
      name: 'Sam',
      participant_kind: 'person',
      role: 'helper',
      status: 'active',
      contact_hint: '@sam',
      availability_status: 'available Saturday morning',
    },
  ],
  dm_threads: [
    { id:'sample-chat',owner_id:'audit-owner',title:'Birthday dinner',thread_kind:'project',linked_project_id:'sample-party',created_at:'2026-12-03T07:00:00Z',dm_thread_members:[{user_id:'audit-owner',muted:false},{user_id:'sample-sam',muted:false}] },
    { id:'sample-group',owner_id:'audit-owner',title:'Weekend makers',thread_kind:'group',linked_project_id:null,created_at:'2026-12-03T06:00:00Z',dm_thread_members:[{user_id:'audit-owner',muted:false},{user_id:'sample-sam',muted:false}] },
    { id:'sample-direct',owner_id:'audit-owner',title:'Sam Lee',thread_kind:'direct',linked_project_id:null,created_at:'2026-12-03T05:00:00Z',dm_thread_members:[{user_id:'audit-owner',muted:false},{user_id:'sample-sam',muted:false}] },
  ],
  dm_messages: [
    {id:'message-3',thread_id:'sample-chat',author_id:'sample-sam',body:'Perfect. I can bring the drinks. Shall we add the shopping to the plan?',metadata:{},created_at:'2026-12-03T07:15:00Z',reply_to_id:'message-2',pinned_at:null,dm_reactions:[]},
    {id:'message-2',thread_id:'sample-chat',author_id:'audit-owner',body:'Let’s do a shared dinner on Saturday. I’ve added the venue and the budget to the project.',metadata:{},created_at:'2026-12-03T07:12:00Z',reply_to_id:null,pinned_at:'2026-12-03T07:14:00Z',dm_reactions:[{user_id:'sample-sam',emoji:'👍'}]},
    {id:'message-1',thread_id:'sample-chat',author_id:'sample-sam',body:'Is everyone free next Saturday? I found a nice spot for the birthday dinner.',metadata:{},created_at:'2026-12-03T07:10:00Z',reply_to_id:null,pinned_at:null,dm_reactions:[]},
    {id:'message-4',thread_id:'sample-group',author_id:'sample-sam',body:'Does anyone want to work on the zine this weekend?',metadata:{},created_at:'2026-12-03T06:00:00Z',reply_to_id:null,pinned_at:null,dm_reactions:[]},
  ],
  marketplace_requests: [
    {
      id: 'sample-request',
      owner_id: 'audit-owner',
      project_id: 'sample-party',
      title: 'Catering for 12',
      description: 'Vegan dinner for twelve people.',
      context_note: 'Kitchen available.',
      location_label: 'Melbourne',
      status: 'open',
      budget_cents: 30000,
      created_at: '2026-11-26T00:00:00Z',
    },
  ],

  project_expenses: [
    {
      id: 'sample-cost',
      owner_id: 'audit-owner',
      project_id: project.id,
      title: 'Groceries',
      category: 'Food',
      allocation_id: 'sample-food',
      estimate_cents: 15000,
      actual_cents: 13850,
      payment_status: 'paid',
      incurred_on: '2026-11-26',
      counterparty_label: 'Local grocer',
      linked_listing_id: null,
    },
    {
      id: 'sample-cake',
      owner_id: 'audit-owner',
      project_id: project.id,
      title: 'Birthday cake',
      category: 'Food',
      allocation_id: 'sample-food',
      estimate_cents: 9000,
      actual_cents: 0,
      payment_status: 'unpaid',
      incurred_on: '2026-12-10',
      linked_listing_id: null,
    },
    {
      id: 'sample-venue',
      owner_id: 'audit-owner',
      project_id: project.id,
      title: 'Venue hire',
      category: 'Venue',
      allocation_id: 'sample-venue-allocation',
      estimate_cents: 20000,
      actual_cents: 22000,
      payment_status: 'pending',
      incurred_on: '2026-12-08',
      counterparty_label: 'Town hall',
      linked_listing_id: null,
    },
    {
      id: 'sample-business-cost',
      owner_id: 'audit-owner',
      project_id: 'sample-launch',
      title: 'Equipment',
      category: 'Equipment',
      allocation_id: null,
      estimate_cents: 120000,
      actual_cents: 0,
      payment_status: 'unpaid',
      incurred_on: '2026-12-10',
      linked_listing_id: null,
    },
  ],
  project_budget_allocations: [
    {
      id: 'sample-food',
      owner_id: 'audit-owner',
      project_id: project.id,
      name: 'Food',
      limit_cents: 20000,
    },
    {
      id: 'sample-venue-allocation',
      owner_id: 'audit-owner',
      project_id: project.id,
      name: 'Venue',
      limit_cents: 25000,
    },
  ],
  financial_transactions: [
    {
      id: 'sample-payment',
      profile_id: 'audit-owner',
      transaction_role: 'manual',
      transaction_type: 'payment',
      source_kind: 'project',
      linked_project_id: project.id,
      direction: 'in',
      description: 'Guest contributions',
      counterparty_label: 'Sam',
      currency_code: 'AUD',
      subtotal_cents: 13850,
      tax_cents: 0,
      platform_fee_cents: 0,
      total_cents: 13850,
      seller_net_cents: 13850,
      status: 'settled',
      payout_status: 'not_applicable',
      occurred_at: '2026-11-26T09:00:00Z',
      created_at: '2026-11-26T09:00:00Z',
      projects: project,
    },
  ],
  coordination_objects: [
    {
      id: 'sample-plan',
      owner_id: 'audit-owner',
      kind: 'plan',
      display_kind: 'plan',
      title: 'Birthday dinner',
      summary: 'Plan the menu, invite friends and buy groceries.',
      intent: 'celebrate',
      state: 'scheduled',
      starts_at: '2026-11-26T00:00:00Z',
      ends_at: '2026-12-12T23:59:00Z',
      due_at: null,
      is_all_day: true,
      flexibility: 'shiftable',
      parent_id: null,
      linked_project_id: project.id,
      metadata: {},
      coordination_object_participants: [],
      created_at: '2026-11-26T00:00:00Z',
      updated_at: '2026-11-26T00:00:00Z',
    },
  ],
}
function query(table: string) {
  let single = false
  let data = rows[table] ?? []
  const result = new Proxy(
    {},
    {
      get: (_, key) =>
        key === 'then'
          ? (resolve: (value: unknown) => void) =>
              resolve({
                data: single ? (data[0] ?? null) : data,
                error: null,
                count: data.length,
              })
          : (...args: unknown[]) => {
              if (['insert', 'update', 'delete', 'upsert'].includes(String(key)))
                throw new Error('Visual preview: saving is disabled.')
              if (['single', 'maybeSingle'].includes(String(key))) single = true
              if (key === 'not' && args[1] === 'is' && args[2] === null) data = data.filter(row => row[String(args[0])] != null)
              if (key === 'ilike') data = data.filter(row => String(row[String(args[0])] ?? '').toLowerCase().includes(String(args[1]).replaceAll('%','').toLowerCase()))
              if (key === 'eq') data = data.filter((row) => row[String(args[0])] === args[1])
              if (key === 'in')
                data = data.filter((row) => (args[1] as unknown[]).includes(row[String(args[0])]))
              return result
            },
    },
  )
  return result
}
const channel = { on: () => channel, subscribe: () => channel }
export const supabase = {
  from: query,
  rpc: async (name: string, args?: Record<string, unknown>) => {
    if (name === 'discovery_preferences' && (!args?.p_action || args.p_action === 'get'))
      return {
        data: {
          preferences: defaultFeedPreferences,
          version: 0,
          learning_since: null,
          learned: [],
        },
        error: null,
      }
    if (name === 'feed_admin' && (!args?.p_action || args.p_action === 'status'))
      return {
        data: {
          admin: true,
          version: 1,
          config: defaultFeedConfig,
          defaults: defaultFeedConfig,
          history: [
            {
              version: 1,
              config: defaultFeedConfig,
              reason: 'Initial settings',
              created_at: '2026-11-30T00:00:00Z',
            },
          ],
        },
        error: null,
      }
    if (name === 'discovery_candidates')
      return {
        data: {
          candidates: [],
          config: defaultFeedConfig,
          config_version: 1,
          subscribed: [],
          learned: [],
          at: '2026-11-30T00:00:00Z',
        },
        error: null,
      }
    if (name === 'discovery_posts') return { data: [], error: null }
    if (name === 'discovery_trends')
      return {
        data: { mode: 'active', items: [], hours: 2, min_people: 5, min_authors: 3 },
        error: null,
      }
    if (name === 'browse_flow') {
      const options = (args?.p_options ?? {}) as Record<string, unknown>
      const listings =
        args?.p_kind === 'listings'
          ? rows.marketplace_listings
              .filter(
                (row) =>
                  row.is_published &&
                  (!options.id || row.id === options.id) &&
                  (!options.category || row.category === options.category) &&
                  (!options.kind || row.kind === options.kind),
              )
              .map((row) => ({
                id: row.id,
                seller_id: row.owner_id,
                seller_name: 'Sample plans',
                title: row.title,
                summary: row.summary,
                description: row.summary,
                kind: row.kind,
                category: row.category,
                price_cents: row.price_cents,
                price_label: row.price_label,
                pricing_mode: 'free',
                currency_code: row.currency_code,
                cover: null,
                location: 'Melbourne',
                rating_count: 0,
                rating_sum: 0,
                created_at: row.created_at,
              }))
          : []
      return { data: listings, error: null }
    }
    if (name === 'feed_post_ids') {
      const posts = rows.posts.filter(
        (post) =>
          (!args?.p_post || post.id === args.p_post) &&
          (!args?.p_project || post.linked_project_id === args.p_project) &&
          (!args?.p_author || post.author_id === args.p_author),
      )
      return { data: posts.map((post) => ({ id: post.id, sort_at: post.created_at })), error: null }
    }
    if (name === 'dm_inbox' || name === 'conversation_inbox')
      return {
        data: rows.dm_threads.map((thread) => ({
          ...thread,
          last_body: 'Let’s confirm the menu.',
          last_at: thread.created_at,
          unread: thread.id === 'sample-group' ? 2 : 0,
          muted: false,
        })),
        error: null,
      }
    if (name === 'open_project_conversation') return { data: 'sample-chat', error: null }
    if (name === 'conversation_people') return { data: rows.social_profiles, error: null }
    if (name === 'mark_conversation_read') return { data: null, error: null }
    if (name === 'project_invitations') return { data: [], error: null }
    if (name === 'mark_dm_read') return { data: null, error: null }
    if (name === 'search_flow')
      return {
        data: { people: [], topics: [], projects: [], listings: [], jobs: [], messages: [] },
        error: null,
      }
    if (!/^(get|fetch|search|browse)_/.test(name))
      throw new Error('Visual preview: saving is disabled.')
    return { data: [], error: null }
  },
  channel: () => channel,
  removeChannel: async () => {},
  auth: {
    getSession: async () => ({ data: { session: { user: { id: 'audit-owner' } } } }),
    getUser: async () => ({ data: { user: { id: 'audit-owner' } } }),
  },
  storage: {
    from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }) }),
  },
}
