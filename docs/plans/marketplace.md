# Marketplace: offers, money and payments

Updated 29 November 2026. Status: foundation implemented in this change; payment processing and monetisation remain proposals. See [the plans index](README.md) for other planned work.

## Product decision

Flow's marketplace is where something discussed or made in Flow can become an offer: an item, service, digital product, reusable template or experience. People can also start with an ordinary listing without creating a project. Free offers are first-class. New and used goods belong here; it is not limited to creative goods or professional services.

Keep the social app useful on its own. Projects provide the optional working space behind an offer; Money records its costs and income. Publishing does not publish the source conversation, invite a buyer into the project, change the project's type, or expose its budget.

“Anything” means a broad category model, subject to lawful-content and payment-provider restrictions. It must not promise unrestricted sale of regulated, unsafe, stolen or counterfeit goods. A moderation operation, reporting and prohibited-item policy are required before broad public recruitment.

## What the existing app actually did

The signed-in marketplace contained five seeded templates, four priced but without a seller able to fulfil a sale. It already had listing images, reviews, saved items, supplier requests, project expenses and manual money records. There was no deployed checkout. The demo order RPC had already been revoked.

Problems found in the code and live interface:

- Only product, service and template types; no explicit free/quoted/starting-price model.
- A free-text price was parsed for its first number. “From”, quantity and tax were ambiguous.
- Saving a product could increase quantity. Selecting no project used a fragile null comparison.
- A large creation form preceded the seller's work, and a single image-file state was shared by all listing cards.
- Publishing could silently change the linked project's type.
- Seller-facing project IDs were stored on the public listing row.
- “Message seller” led to the feed, while a service's quote button led to general public requests rather than that seller.
- Saved totals added an assumed tax amount and combined currencies.
- Personal sellers without a business profile did not have a usable seller identity.
- An obsolete purchase check queried the wrong table. The revised check excludes mock orders and explicitly checks the buyer; manual income does not grant purchase access.
- An unused payment-link RPC allowed buyers to set their own order payment provider. Client access is now revoked, and order tables are read-only to client roles. Only trusted backend processing can record provider references.
- Image uploads were allowed for any signed-in user without checking ownership of the listing folder.

## Reference decisions

| Reference | Useful pattern | Decision for Flow |
| --- | --- | --- |
| [Etsy seller guide](https://www.etsy.com/au/sell) and [fees policy](https://www.etsy.com/au/legal/fees) | Clear seller identity, listing details and fulfilment terms; a published fee model. Etsy's transaction fee is 6.5%, with payment processing and other applicable fees separate. | Keep clear offers and seller pages. Do not copy Etsy's creative-goods restrictions or listing fees. |
| [eBay Australia selling fees](https://www.ebay.com.au/help/selling/fees-credits-invoices/fees-private-sellers?id=4822) | Category breadth, new/used goods, seller tools and organised money records. Eligible casual Australian sellers currently have free selling, subject to thresholds and exceptions. | Support casual sellers as well as businesses. Do not assume every established marketplace takes a percentage of every sale. |
| [Meta marketplace safety guidance](https://www.meta.com/safety/scam-protection-center/marketplace-trust-safety/) | Conversation-led arrangements, with a clear distinction between arranging a sale and evidence of payment. | Open the seller's conversation directly. A receipt image or manually marked income is not verified payment. |
| [Stripe Connect charge types](https://docs.stripe.com/connect/charges) | Direct charges support a seller transacting with a buyer while the platform collects an application fee; destination charges make the platform more central. | Prefer a seller-led, single-seller checkout first, subject to provider acceptance and the final account/liability configuration. |
| [Stripe manual payouts](https://docs.stripe.com/connect/manual-payouts) | Payout timing can be controlled, but Stripe explicitly does not provide escrow accounts. | Do not call delayed payouts escrow and do not build a Flow-held wallet. |
| [ACCC selling online](https://www.accc.gov.au/business/selling-products-and-services/selling-online) and [consumer guarantees](https://www.accc.gov.au/business/selling-products-and-services/consumer-rights-and-guarantees) | Seller identity, accurate descriptions and fair remedies matter; business and private sales have different obligations. | Let sellers identify themselves as an individual or business, state delivery and cancellation terms, and preserve statutory rights. Self-description is not legal verification. |
| [ASIC non-cash payment facilities](https://www.asic.gov.au/regulatory-resources/find-a-document/regulatory-guides/rg-185-non-cash-payment-facilities) | Holding or arranging payments is a separate regulated design question, with exemptions and changing rules. | Obtain Australian legal and provider review before introducing custody, protection promises, payment facilitation or dispute operations. This design is not a licensing determination. |

Sources were checked during this review. Fees and provider rules must be rechecked before launch.

## The workflow now

1. **Discuss or start directly.** A message can already become a project. From the project's Listings tab, open Manage listings with that project carried through. A casual seller can instead start in Marketplace.
2. **Describe the offer.** Choose Items, Services, Digital items, Templates or Experiences. Set Free, Fixed price, From a price or Price on request. Price is a validated number, in AUD for new listings. Include applicable tax in the displayed amount; explain delivery separately.
3. **Save a draft.** Add photos to that listing before publishing. Templates use editable steps around an event date instead of requiring JSON. Buyers can see the public preview; paid delivery/access is currently arranged directly.
4. **Publish deliberately.** The seller chooses when the listing is visible. The public information is the offer, price, seller identity and fulfilment terms. Unpublish reversibly when it is no longer available.
5. **Discover and discuss.** Search title, description, category, location and seller. Filter by type or Free only; sort by price or rating. Unknown prices come after known prices. Message seller opens the relevant direct conversation; it does not send a message automatically.
6. **Save or plan a purchase.** Save is idempotent for the same listing and project and never increments quantity. Saved items retain explicit quantity/date/note controls. Add to budget uses the shared entry form to record an estimate; it does not place an order or transfer money.
7. **Manage the sale.** My listings now opens a sale draft, carrying its private project through. Confirm the agreed items and price, then manage payment, receipts, fulfilment, refunds and stock from that sale. Money shows received income and the outstanding balance separately. Buyers keep their own spending records. See [Sales and ongoing management](sales.md) for the implemented workflow and limits.

Paid digital delivery, capacity-based bookings, buyer-facing order acceptance and processor verification remain future work. Seller-recorded sales and optional physical stock reservations are now implemented in the [sales follow-up](sales.md). A product listed as available can still require agreement with its seller. Existing ownerless paid seed templates remain catalogue previews, not purchasable stock.

## Must a listing connect to Money?

**Yes to a private bookkeeping identity; no to mandatory banking setup.** Each listing saved through the editor has an owner-scoped `listing_money_links` row. The default is Personal money. A seller can choose a project they own, which lets recorded income appear in that project's activity and existing budget-group context.

The project choice is optional. Requiring project creation to give away a chair would add friction. Requiring bank details for a free template would be worse. Only enabling real paid checkout should require a verified payout account.

The private link is stored separately from public listing data and protected by row-level security. The former public project column is kept empty by a database constraint. Neither a buyer nor another seller can read the mapping. Connecting a project never copies its notes, budget or receipts into the offer.

Publishing creates no income. A price is an offer, not a receivable. An accepted quote is a commitment, not cash. Recording income does not increase an allocated spending limit automatically. Changes to a listing's project affect future entry defaults; existing financial records retain their original attribution.

## Payment model to build later

Recommended first paid release: provider-hosted onboarding and checkout, one seller per order, one launch currency, and no stored-value Flow balance. Start with straightforward fixed-price offers and accepted quotes. Free items remain payment-free.

| Model | Advantages | Costs and risks | Recommendation |
| --- | --- | --- | --- |
| Direct arrangement or seller invoice outside Flow | Simple, works now; preserves seller control. | Flow cannot verify payment, collect a reliable transaction cut or promise payment protection. | Keep available with accurate wording. No percentage fee on these arrangements. |
| Provider-managed seller payment with a Flow application fee | Payment confirmation, reconciliation and a collectible fee; seller can remain the supplier. | Seller onboarding, disputes, refunds, tax and fraud still need deliberate ownership. Liability depends on charge type and account configuration. | Preferred first integrated option. Evaluate Stripe Connect direct charges with current account APIs and provider approval. |
| Platform charges with transfers and delayed payouts | More control over customer experience and release timing. | More operational exposure to disputes, negative balances and seller support; delayed payouts are not legal escrow. | Consider only when evidence shows a need for platform-managed fulfilment protection. |
| Actual escrow | Potentially suitable for high-value or milestone transactions. | Specialist legal, licensing, operational and provider arrangements. | Do not build or advertise this as the default. Evaluate a specialist provider only for a demonstrated use case. |

Current Stripe guidance favours current account APIs for new direct-charge designs; do not copy an old Express/Custom tutorial without checking compatibility. A processor integration does not automatically make Flow a merchant of record or remove all payment obligations.

### Payment architecture and acceptance gates

- Maintain separate order, payment, fulfilment and refund states. A successful redirect is not proof of payment. An invoice sent is not a paid order; delivery is not a payout.
- Freeze price, currency, tax treatment, shipping, seller, fee and item description in an immutable order snapshot. Revalidate availability and amount on the server.
- Create checkout sessions on the server with idempotency keys. Never accept a client-supplied seller account or trusted amount.
- Verify signed provider webhooks, deduplicate event IDs, handle retries and out-of-order events, and reconcile against the provider. Keep test and live accounts separate.
- Use verified successful payment to create a payment record linked to the existing cost/order. Do not add another unrelated expense. Preserve gross, fees, refunds and net separately; a bank payout is settlement of existing income, not new revenue.
- Add partial refunds, cancellation states, disputes, negative balances and a reconciliation queue before accepting live payments.
- Keep seller credentials and payout details with the provider. Store only necessary account IDs/capability state; use hosted onboarding rather than collecting bank details in Flow.
- Protect paid files/templates in private storage with server-side entitlements and expiring download links. Public previews are separate assets. No client-only paywall.
- Require terms, seller verification, supported categories/countries, abuse reporting, moderation ownership, refund responsibilities, customer support and Australian legal review before enabling the feature.
- For local collection, add explicit handover confirmation. For services, record scope, delivery milestones and changes. Avoid long card-authorisation holds as a substitute for an order/payment design.

## Revenue recommendation

Keep browsing, conversation, ordinary listings and free offers free initially. Charge for value that Flow can actually deliver and measure.

1. **Integrated payments:** test a **3% Flow fee**, separately and clearly disclosed from the payment-provider cost, only on successful payments processed through Flow. This is a proposal, not an enabled fee. Define refund treatment and the exact fee base before implementation; show the seller an estimated net amount before enabling checkout.
2. **Business tools:** later test an optional subscription for recurring workflows, richer reporting, team administration, bulk listings and useful integrations. Core social use and essential safety features remain available without it.
3. **Avoid initially:** per-listing charges, buyer surprise fees, charging for every quote, paid ranking disguised as relevance, and commissions on private arrangements that cannot be verified.

Illustrative economics, not a price commitment: the Australian Stripe pricing page checked during this review advertises 1.65% + A$0.30 for domestic cards. At A$100, a hypothetical 3% Flow fee is A$3 and that card fee is A$1.95, leaving A$95.05 before any additional Connect costs, tax on Flow's fee or other adjustments. At A$10, the same assumptions leave about A$9.23 after rounding to cents. Small transactions are proportionally expensive. Do not promise an all-inclusive 3% price on this basis.

[Stripe payment pricing](https://stripe.com/au/pricing) and [Connect pricing](https://stripe.com/au/connect/pricing) distinguish processing and platform/account/payout costs. The Connect pricing option, charge configuration, refunds, disputes and negotiated terms can change the economics. Model these using real seller volume before finalising pricing.

## Validation

- 259 tests passed across 38 files, including executable PostgreSQL row-level security tests with separate seller and buyer roles.
- Tests cover private project mappings, another seller's income, image-folder ownership, draft visibility, exact prices, quote/free distinctions and repeat saves.
- Form tests cover draft/publish validation, template steps, failed saves, linked income with a receipt and buyer estimates.
- ESLint, TypeScript and the production build passed. The build check confirms 22 page modules remain lazy loaded and the rich editor stays in a separate chunk.
- Production schema checks confirmed owner-only money mappings, invoker functions, no anonymous save access and owner-checked upload folders. Existing listing and financial records were preserved.
- The deployed signed-in browse page, type/pricing options, template editor, saved items, listing details and shared budget/receipt form were checked in the browser. Browser review led to a final cleanup of duplicate search controls and sample-template wording. No test listing, message or money record was submitted. The schema was applied and checked before releasing the frontend.

## Iteration and outstanding work

Implemented in this change: five offer types; explicit pricing; draft/publish editor; template-step editing; per-listing photo upload and validation; personal seller identity; direct seller conversation; searchable/filterable browse; saved-item semantics and accurate totals; shared budget/income forms with receipt support; listing activity links; private project associations; owner-checked image uploads; regression tests.

Next product iteration: buyer-visible acceptance of the seller's sale record; capacity-based availability; complete listing reporting and moderation operations; meaningful category filters and server-side search/pagination when catalogue size requires it. These should precede live payment launch. Do not infer verified reviews from self-recorded sales.

Payment release remains a separate decision after provider and legal review. No processor account was connected, fee enabled, money moved, or real listing published during development. Tests use synthetic records locally. Existing user financial records are preserved.

The separate [progressive navigation proposal](progressive-navigation.md) is recorded for later. This change keeps current navigation.

Security follow-up: Supabase still reports existing authenticated SECURITY DEFINER functions for review and disabled leaked-password protection. Do not blindly revoke the application’s permission helpers. Review the [function advisory](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable) and [password protection setting](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) before a paid launch. The original marketplace foundation introduced no new SECURITY DEFINER function. The sales follow-up uses two narrowly scoped command implementations in the private schema, with public invoker wrappers and owner checks; see its security notes.
