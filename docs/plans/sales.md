# Sales and ongoing management

Updated 29 November 2026. Status: implemented. This extends the [marketplace foundation](marketplace.md). Payment processing remains proposed, and [progressive navigation](progressive-navigation.md) remains recorded for later.

## The path through Flow

| Stage | Where | What carries forward |
| --- | --- | --- |
| Discuss an idea | Messages → Start project | The existing source-message/project relationship. Social use still works without creating a project. |
| Organise the work | Project conversation, tasks, schedule and Money | Private working details, planned spending and actual costs. |
| Offer the result | Project → Listings → Manage listings | The project's private Money association; a public offer containing only the seller's chosen listing information. |
| Agree a sale | My listings → Record sale, or Marketplace → Sales → New sale | Listing references, quantity, current price defaults and project. The seller enters the customer and agreed price. Free items and custom services work too. |
| Confirm | Sale draft → Confirm sale | Frozen item names and selling prices, reserved stock where enabled, and one outstanding amount in Money. |
| Receive payment | Sale → Payments → Record payment | One received-income entry, reduced amount owing, optional receipt photo or PDF. Existing income can instead be linked without duplication. |
| Deliver and follow up | Sale → fulfilment, notes and history | Delivery date, progress, private notes, returns, refunds and repeat-sale drafts. |
| Review finances | Sale → Project money, or Money → Income → Sales | Received, refunded, net received and expected income at personal, project and project-group levels. |

A casual seller can begin at a listing or sale. Creating a project, connecting a bank account or using AI is not required. Listing a product does not itself create income.

## Interface decisions

- **Sales belongs beside My listings.** No new main-menu section. Marketplace navigation uses the existing mobile page selector.
- **Tables are the working surface.** Add each item as a row in the sale table. Quantity, unit price, optional unit cost and line totals are adjacent. Add item is below the rows. The sales list has search, project filters, status filters and 25-row pages.
- **Keep agreement, money and fulfilment separate.** Draft, Open, Completed and Cancelled describe the sale. Unpaid, Part paid, Paid and refund labels describe the money. To fulfil, In progress and Fulfilled describe delivery. A payment does not silently mark work complete.
- **Reuse the receipt form.** Sales payments and refunds use the existing MoneyEntryForm in a constrained mode. It asks for amount, date, reference and receipt. It does not ask the user to choose an unrelated project or payment state. Receipt upload failure retains the saved payment ID so retrying does not create duplicate income.
- **Keep context.** Sale, listing, project and Money links retain relevant filters. Money's sale view directs payment changes back to the sale. The same owner can read a group's income and open that group's sales.
- **Expose costs when useful.** Unit costs are optional. Missing costs show an incomplete margin, not a fictional profit. Costs can be completed later without changing the agreed sale price. The margin is sales less refunds and item costs; it excludes other project spending, fees and tax adjustments. Actual spending remains in Money.
- **No new catchlines.** Headings describe the content: Sales, Items, Payments, Notes and history, Stock.

## Money rules

All initial sales use AUD and integer cents. Prices include any applicable tax; no GST allocation, invoice generation or tax reporting is claimed.

A confirmed A$100 sale initially adds A$100 expected income. A A$40 payment adds one received entry and reduces expected income to A$60. Receipt attachment and payment confirmation are separate operations, with safe retry behaviour.

A A$10 refund after that payment leaves A$30 net received and A$60 still owing. It reduces the sale value by A$10; it does not recreate a A$10 debt. Refunds are outgoing records in Activity and deductions in the Income table, not new spending against the project's cost budget.

When the original amount is fully paid, the internal outstanding row becomes zero/cancelled and disappears from normal Activity. It remains stored so an attached document or history is not discarded. Cancelling an unfulfilled sale requires any received money to be fully refunded first, then clears outstanding income and releases reserved stock.

Existing settled manual income may be linked only when it belongs to the same owner, project and currency, has no existing sale/order/expense association, and does not exceed the amount owing. A listing association, if present, must match a sale line. The existing transaction and receipts remain intact.

Money transfers do not occur in Flow. These are seller-maintained records, not proof of payment, buyer acceptance or entitlement to a paid download. They cannot unlock verified-purchase reviews or paid content.

## Stock and returns

Physical-item listings may track available quantity and a default unit cost. Services, digital items and templates do not acquire artificial stock limits.

- Drafts do not reserve anything.
- Confirmation locks all involved listings and inventory in a consistent order, then reduces available quantity atomically. Insufficient stock rolls back the entire confirmation, including Money changes.
- Confirmation and stock adjustments use versions and request keys. Retrying a response cannot reserve or adjust twice; a changed payload cannot reuse a key.
- Cancelling releases reserved items once. Fulfilled items instead have an explicit Return to stock action, bounded by the quantity sold less earlier returns.
- A refund does not automatically restock an item: it may have been consumed, damaged or still be with the customer.
- Stock counts include an adjustment reason and a movement history. Available means available for new sales, excluding existing reservations.

## Security and consistency

Sales, lines, stock, sale history and stock history are seller-private tables with owner-scoped SELECT policies. Authenticated clients cannot insert, update or delete those tables directly. Other project members do not gain access to private financial/customer records just by seeing the project.

Public mutation functions are SECURITY INVOKER wrappers. Two narrowly scoped implementations in the private schema authenticate the user, validate ownership of every project/listing/line, enforce allowed transitions and lock the sale or inventory. Their search paths are empty; objects are fully qualified; PUBLIC and anonymous execution are revoked. The private schema must remain outside the exposed Data API schemas.

A trigger prevents direct client insertion, alteration, unlinking or deletion of sale-managed Money records. Sale money cannot be attached to an expense. Totals are recomputed from server-controlled lines and payments. The seller cannot write a trusted payment-provider reference through this workflow.

Request hashes make uncertain network responses retry-safe. Sale versions reject stale edits. History records changes, payment IDs and cost changes. Stock and Money mutations commit in one database transaction. Exact financial state is shown after server confirmation; editable drafts and pending feedback respond immediately.

The sales page is lazy loaded. Sale and Money API reads page through results to avoid silently truncating financial totals at the API's default row limit. Table display is paginated; history shows the latest 100 events.

## References and reasoning

- [Shopify order statuses](https://help.shopify.com/en/manual/fulfillment/managing-orders/order-status): distinguish order, payment, fulfilment and return state. Flow follows that separation, with fewer user-facing states for manual selling.
- [Shopify inventory states](https://help.shopify.com/en/manual/inventory-and-locations/fundamentals/inventory-states): distinguish available and committed stock. Flow displays available quantity and commits it at confirmation.
- [Shopify refunds](https://help.shopify.com/en/manual/fulfillment/managing-orders/refunding-orders): support partial refunds and deliberate restocking. Flow keeps cash refunds and returned stock separate.
- The marketplace plan contains the earlier Etsy, eBay, Meta and Stripe research. This release does not introduce checkout, escrow or a platform commission.

## Validation and release

281 tests pass across 41 files, including 12 executable PostgreSQL sales tests. The automated suite includes executable PostgreSQL tests using separate seller, other-user and anonymous roles; UI tests for inline sale rows, retained drafts and receipt-only retries; finance regression tests; and route smoke tests including a populated sale. ESLint, TypeScript and the production build also pass; 23 page modules remain lazy loaded. Production migration `20261128232312_marketplace_sales_workflow` is applied. Checks confirm RLS on all five new tables, no anonymous read access or client writes, invoker public commands and no new security advisories. Supabase health checks report no findings. Existing application-wide function/password advisories remain tracked in the marketplace plan. The deployed signed-in Sales list, row-based draft form, immediate multi-item totals, project-specific sales navigation, My listings and existing project budget were checked in the browser without saving synthetic records. That review prompted a compact filter toolbar and consistent heading/navigation placement. Full sale transitions and receipt retry behaviour were exercised with synthetic data in automated tests.

The migration is additive and does not convert existing money entries into sales automatically. No real sale, payment, refund or stock movement is submitted while verifying production. Existing receipts and user financial records are preserved.

## Remaining scope

This is a seller's operational record, not a shared checkout system. Further releases can add buyer acceptance, quote-to-sale links, item-level partial fulfilment, capacity bookings, tax invoices/credit notes, shipping integrations, protected digital delivery and provider-verified payments. Record customer follow-up in notes for now; no customer message or reminder is sent automatically. Team financial permissions require a separate explicit access model.

Before live payment processing, retain the provider onboarding, webhook verification, reconciliation, refund/dispute, fee disclosure, moderation and legal/provider acceptance gates in the marketplace plan. The new manual sales tables must not be treated as verified processor events.
