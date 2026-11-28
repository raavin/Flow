// @vitest-environment node
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { beforeAll, afterAll, beforeEach, it, expect } from 'vitest'
const db = new PGlite()
const alice = randomUUID(),
  bob = randomUUID(),
  project = randomUUID(),
  otherProject = randomUUID()
const listing = randomUUID(),
  foreignListing = randomUUID()
async function as(id: string) {
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id])
  await db.exec('set role authenticated')
}
async function command(
  action: string,
  id: string,
  version: number | null,
  data: unknown = {},
  request = randomUUID(),
) {
  const r = await db.query<{ id: string }>(
    'select manage_marketplace_sale($1,$2,$3,$4,$5::jsonb) id',
    [action, id, request, version, JSON.stringify(data)],
  )
  return r.rows[0].id
}
async function sale(id: string) {
  return (
    await db.query<Record<string, unknown>>('select * from marketplace_sales where id=$1', [id])
  ).rows[0]
}
async function make(overrides: Record<string, unknown> = {}) {
  const id = randomUUID()
  await command('save', id, 0, {
    customer_name: 'Local customer',
    project_id: project,
    lines: [{ listing_id: listing, quantity: 2, unit_price_cents: 5000, unit_cost_cents: 2000 }],
    ...overrides,
  })
  return id
}
async function stock(available = 10, request = randomUUID(), version?: number) {
  const v =
    version ??
    (
      await db.query<{ version: number }>(
        'select version from marketplace_inventory where listing_id=$1',
        [listing],
      )
    ).rows[0]?.version ??
    0
  await db.query("select set_marketplace_inventory($1,$2,true,$3,2000,'Stock count',$4)", [
    listing,
    v,
    available,
    request,
  ])
  return v
}
beforeAll(async () => {
  await db.exec(`create role authenticated;create role anon;create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema public,auth to authenticated,anon;
 create table profiles(id uuid primary key);create table projects(id uuid primary key,owner_id uuid references profiles,title text);
 create table marketplace_listings(id uuid primary key,owner_id uuid references profiles,title text,kind text,currency_code text default 'AUD');
 create table financial_transactions(id uuid primary key default gen_random_uuid(),profile_id uuid references profiles,linked_project_id uuid references projects,linked_listing_id uuid references marketplace_listings,order_id uuid,expense_id uuid,transaction_role text default 'manual',transaction_type text default 'transfer',source_kind text default 'manual',direction text,description text,counterparty_label text,reference_number text,currency_code text default 'AUD',subtotal_cents integer default 0,tax_cents integer default 0,platform_fee_cents integer default 0,total_cents integer check(total_cents>=0),seller_net_cents integer,status text,occurred_at timestamptz default now());
 alter table financial_transactions enable row level security;create policy money_owner on financial_transactions for all to authenticated using(profile_id=auth.uid()) with check(profile_id=auth.uid());
 grant select,insert,update,delete on financial_transactions to authenticated;grant select on projects,marketplace_listings to authenticated;`)
  await db.query('insert into profiles values($1),($2)', [alice, bob])
  await db.query("insert into projects values($1,$2,'My project'),($3,$4,'Other project')", [
    project,
    alice,
    otherProject,
    bob,
  ])
  await db.query(
    "insert into marketplace_listings values($1,$2,'Desk','product','AUD'),($3,$4,'Other desk','product','AUD')",
    [listing, alice, foreignListing, bob],
  )
  const dir = new URL('../../../../supabase/migrations/', import.meta.url)
  const file = readdirSync(dir).find((f) => f.endsWith('_marketplace_sales_workflow.sql'))!
  await db.exec(readFileSync(new URL(file, dir), 'utf8'))
}, 30000)
beforeEach(async () => {
  await as(alice)
  await stock()
})
afterAll(() => db.close())
it('keeps drafts private, rejects foreign links and null versions, and grants no direct write access', async () => {
  const id = await make()
  expect((await sale(id)).total_cents).toBe(10000)
  expect(
    (await db.query('select * from financial_transactions where linked_sale_id=$1', [id])).rows,
  ).toHaveLength(0)
  await expect(command('confirm', id, null)).rejects.toThrow('Invalid sale request')
  await expect(make({ project_id: otherProject })).rejects.toThrow('project you own')
  await expect(
    make({ lines: [{ listing_id: foreignListing, quantity: 1, unit_price_cents: 1 }] }),
  ).rejects.toThrow('own listings')
  await as(bob)
  expect(await sale(id)).toBeUndefined()
  expect(
    (await db.query('select * from marketplace_sale_lines where sale_id=$1', [id])).rows,
  ).toEqual([])
  expect(
    (await db.query('select * from marketplace_sale_events where sale_id=$1', [id])).rows,
  ).toEqual([])
  expect((await db.query('select * from marketplace_inventory')).rows).toEqual([])
  await expect(command('confirm', id, 1)).rejects.toThrow('Sale not found')
  await expect(
    db.query('update marketplace_sales set total_cents=1 where id=$1', [id]),
  ).rejects.toThrow('permission denied')
  await db.exec('set role anon')
  await expect(command('confirm', id, 1)).rejects.toThrow('permission denied')
})
it('confirms atomically, reserves stock once and rejects stale or reused changed requests', async () => {
  const id = await make(),
    request = randomUUID()
  await command('confirm', id, 1, {}, request)
  await command('confirm', id, 1, {}, request)
  expect((await sale(id)).status).toBe('confirmed')
  expect(
    (await db.query('select available from marketplace_inventory where listing_id=$1', [listing]))
      .rows[0],
  ).toEqual({ available: 8 })
  expect(
    (
      await db.query(
        'select total_cents,status from financial_transactions where linked_sale_id=$1',
        [id],
      )
    ).rows,
  ).toEqual([{ total_cents: 10000, status: 'pending' }])
  await expect(command('confirm', id, 1, { changed: true }, request)).rejects.toThrow(
    'already used',
  )
  await expect(command('note', id, 1, { note: 'Stale' })).rejects.toThrow('sale changed')
  await expect(command('save', id, 2, {})).rejects.toThrow('details are fixed')
})
it('rolls back a sale with insufficient stock and validates quantity and money bounds', async () => {
  await stock(1)
  const id = await make()
  await expect(command('confirm', id, 1)).rejects.toThrow('Not enough available stock')
  expect((await sale(id)).status).toBe('draft')
  expect(
    (await db.query('select * from financial_transactions where linked_sale_id=$1', [id])).rows,
  ).toHaveLength(0)
  await expect(
    make({ lines: [{ title: 'X', quantity: 0, unit_price_cents: 5 }] }),
  ).rejects.toThrow()
  await expect(
    make({ lines: [{ title: 'X', quantity: 1.5, unit_price_cents: 5 }] }),
  ).rejects.toThrow()
  await expect(
    make({ lines: [{ title: 'X', quantity: 100000, unit_price_cents: 1000000000 }] }),
  ).rejects.toThrow('amount is too large')
})
it('reduces expected income as payments arrive, caps refunds and never reopens a refunded balance', async () => {
  const id = await make()
  await command('confirm', id, 1)
  const request = randomUUID(),
    payment = await command('payment', id, 2, { amount_cents: 4000 }, request)
  expect(await command('payment', id, 2, { amount_cents: 4000 }, request)).toBe(payment)
  expect((await sale(id)).received_cents).toBe(4000)
  expect(
    (
      await db.query(
        "select total_cents from financial_transactions where linked_sale_id=$1 and sale_entry_kind='receivable'",
        [id],
      )
    ).rows,
  ).toEqual([{ total_cents: 6000 }])
  await expect(command('payment', id, 3, { amount_cents: 6001 })).rejects.toThrow('balance owing')
  await command('payment', id, 3, { amount_cents: 6000 })
  await command('refund', id, 4, { amount_cents: 1500 })
  expect((await sale(id)).refunded_cents).toBe(1500)
  expect(
    (
      await db.query(
        "select total_cents,status from financial_transactions where linked_sale_id=$1 and sale_entry_kind='receivable'",
        [id],
      )
    ).rows,
  ).toEqual([{ total_cents: 0, status: 'cancelled' }])
  await expect(command('refund', id, 5, { amount_cents: 8501 })).rejects.toThrow(
    'exceeds the amount received',
  )
})
it('prevents direct money edits, unlinks, forged payments, deletions and expense associations', async () => {
  const id = await make()
  await command('confirm', id, 1)
  const tx = await command('payment', id, 2, { amount_cents: 3000 })
  for (const sql of [
    'update financial_transactions set total_cents=1 where id=$1',
    'update financial_transactions set linked_sale_id=null,sale_entry_kind=null where id=$1',
    'delete from financial_transactions where id=$1',
  ])
    await expect(db.query(sql, [tx])).rejects.toThrow('Manage this entry from its sale')
  await expect(
    db.query(
      "insert into financial_transactions(profile_id,linked_sale_id,sale_entry_kind,direction,total_cents,status) values($1,$2,'payment','in',9000,'settled')",
      [alice, id],
    ),
  ).rejects.toThrow('Manage this entry from its sale')
  await db.exec('reset role')
  await expect(
    db.query('update financial_transactions set expense_id=$1 where id=$2', [randomUUID(), tx]),
  ).rejects.toThrow('sale_payment_not_cost')
})
it('requires refund before cancellation and returns reserved stock once', async () => {
  const id = await make()
  await command('confirm', id, 1)
  await command('payment', id, 2, { amount_cents: 1000 })
  await expect(command('cancel', id, 3)).rejects.toThrow('refund before cancelling')
  await command('refund', id, 3, { amount_cents: 1000 })
  const request = randomUUID()
  await command('cancel', id, 4, {}, request)
  await command('cancel', id, 4, {}, request)
  expect(
    (await db.query('select available from marketplace_inventory where listing_id=$1', [listing]))
      .rows,
  ).toEqual([{ available: 10 }])
  expect((await sale(id)).status).toBe('cancelled')
  await expect(command('cancel', id, 5)).rejects.toThrow('Use returns and refunds')
})
it('tracks fulfilment, completion and bounded returned stock independently from refunds', async () => {
  const id = await make()
  await command('confirm', id, 1)
  await expect(command('complete', id, 2)).rejects.toThrow('Finish fulfillment')
  await command('payment', id, 2, { amount_cents: 10000 })
  await command('fulfil', id, 3, { fulfillment: 'fulfilled' })
  await expect(command('cancel', id, 4)).rejects.toThrow('Use returns')
  await command('complete', id, 4)
  const line = (
    await db.query<{ id: string }>('select id from marketplace_sale_lines where sale_id=$1', [id])
  ).rows[0].id
  await command('refund', id, 5, { amount_cents: 5000 })
  expect(
    (await db.query('select available from marketplace_inventory where listing_id=$1', [listing]))
      .rows,
  ).toEqual([{ available: 8 }])
  await command('restock', id, 6, { line_id: line, quantity: 1 })
  expect((await sale(id)).cost_cents).toBe(2000)
  await expect(command('restock', id, 7, { line_id: line, quantity: 2 })).rejects.toThrow(
    'valid return quantity',
  )
  expect(
    (await db.query('select available from marketplace_inventory where listing_id=$1', [listing]))
      .rows,
  ).toEqual([{ available: 9 }])
})
it('links previously recorded income without duplicating it, and rejects the wrong project', async () => {
  const id = await make()
  await command('confirm', id, 1)
  const tx = randomUUID(),
    wrong = randomUUID()
  await db.query(
    "insert into financial_transactions(id,profile_id,linked_project_id,direction,total_cents,status) values($1,$2,$3,'in',2000,'settled'),($4,$2,null,'in',1000,'settled')",
    [tx, alice, project, wrong],
  )
  await expect(command('link_payment', id, 2, { transaction_id: wrong })).rejects.toThrow(
    'same project',
  )
  expect(await command('link_payment', id, 2, { transaction_id: tx })).toBe(tx)
  expect((await sale(id)).received_cents).toBe(2000)
  expect(
    (
      await db.query(
        "select id from financial_transactions where linked_sale_id=$1 and sale_entry_kind='payment'",
        [id],
      )
    ).rows,
  ).toEqual([{ id: tx }])
})
it('makes stock adjustments retry-safe and rejects changed request payloads and stale counts', async () => {
  const request = randomUUID(),
    v = await stock(7, request)
  await stock(7, request, v)
  await expect(stock(8, request, v)).rejects.toThrow('already used')
  await expect(stock(8, randomUUID(), v)).rejects.toThrow('Stock changed')
})
it('supports free sales and multiple lines without pretending a payment was received', async () => {
  const id = await make({
    lines: [
      { title: 'Free workshop', quantity: 1, unit_price_cents: 0 },
      { listing_id: listing, quantity: 1, unit_price_cents: 0 },
    ],
  })
  await command('confirm', id, 1)
  await command('fulfil', id, 2, { fulfillment: 'fulfilled' })
  await command('complete', id, 3)
  expect((await sale(id)).status).toBe('completed')
  expect(
    (await db.query('select * from financial_transactions where linked_sale_id=$1', [id])).rows,
  ).toHaveLength(0)
})

it('lets costs be completed later without rewriting agreed prices or received income', async () => {
  const id = await make()
  await command('confirm', id, 1)
  const line = (
    await db.query<{ id: string }>('select id from marketplace_sale_lines where sale_id=$1', [id])
  ).rows[0].id
  await command('cost', id, 2, { line_id: line, unit_cost_cents: 1500 })
  expect(await sale(id)).toMatchObject({
    total_cents: 10000,
    received_cents: 0,
    cost_cents: 3000,
    cost_complete: true,
  })
  await expect(
    command('cost', id, 3, { line_id: randomUUID(), unit_cost_cents: 0 }),
  ).rejects.toThrow('Sale item not found')
  await command('cost', id, 3, { line_id: line, unit_cost_cents: null })
  expect((await sale(id)).cost_complete).toBe(false)
})

it('does not let two sales consume the same available units',async()=>{
 await stock(3)
 const first=await make(),second=await make()
 await command('confirm',first,1)
 await expect(command('confirm',second,1)).rejects.toThrow('Not enough available stock')
 expect((await db.query('select available from marketplace_inventory where listing_id=$1',[listing])).rows).toEqual([{available:1}])
 expect((await sale(second)).status).toBe('draft')
})
