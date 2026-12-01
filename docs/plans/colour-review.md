# Colour in Mono Dark

Approved and implemented 1 December 2026. Mono Dark remains the default; existing appearance preferences are preserved. The review and original recommendations are retained below.

## Implementation notes

- Added a separate interaction token and shared labelled status icons. Selected navigation, filters, reactions, follows and saved items use blue. Unread notifications and direct messages have a blue dot, an unread label and stronger titles. Ordinary primary actions remain white in Mono Dark.
- Added consistent project/task/job, publication, quote, sale and fulfilment states. Error messages use the danger token, including receipt and listing-photo uploads. Actual failed/saved states are separate from neutral pending writes. Money records retain the pending marker when derived from optimistic data; status-changing edits keep that marker until the write settles.
- Kept financial tables, their columns and totals. Negative remaining balances show **Over budget** and overdue sale amounts show **Overdue**, alongside the amount. Other figures remain neutral. Payment recording and fulfilment are separate; a coloured record does not claim Flow processed the payment.
- Task deadlines use the viewer's local calendar. A date-only task is overdue after that date ends. A timestamp deadline is overdue at its exact instant. **Due soon** means the next three local calendar dates; **Due today** is separate. Completed, cancelled, archived and paused tasks are excluded. No background polling was added.
- Calendar and Timeline now share stable project/item colours, independent of row order and filtering. Calendar keeps explicitly chosen event colours and computes readable text from the actual fill. Today uses the interaction accent. Calendar's free/busy distinction remains dashed; removing whole-event opacity preserves the text contrast.
- Timeline projections currently do not contain a calendar event's custom colour. They use the stable project/item colour without fetching extra event records. Persisted cross-view custom project colours remain a possible later enhancement.
- Stock shows **Out of stock** only for an enabled stock record with zero available. No arbitrary low-stock threshold or forecast-warning threshold was introduced. Unsupported integrations stay neutral and no AI features were enabled.

### Verification

The full suite passed (488 tests across 68 files), including all authenticated/public route-render checks, deadline and daylight-saving boundaries, pending-payment rendering, and actual Mono/Mono Dark token contrast. Event foreground checks cover every shorthand RGB colour and the generated palette. Production build and lint pass; all 30 page modules and the existing editor/form chunks remain lazy-loaded. Compiled styles are checked for the semantic selectors so production CSS pruning cannot silently remove them.

Live public pages are checked in the browser. Signed-in page coverage comes from source review and the existing isolated route fixtures; the browser cannot connect to this workspace's local preview, and its live session is signed out. This is not a claim of a complete authenticated visual or colour-vision audit. No database migration, new API request, background worker, added package or new external service is required.

## Recommendation

Keep the charcoal canvas, neutral panels, white primary buttons, compact financial tables and existing navigation. Use one cool blue accent for selected controls and unread content. Reserve green, amber and red for useful status information. Keep photos, avatars, listing images and user-selected event colours unchanged.

Colour should help someone answer one of three questions: where am I, what have I selected, or what needs my attention? Most pages should remain overwhelmingly neutral. A normal budget should look calm; an overdue amount should stand out without turning the table into a dashboard of coloured boxes.

## What was reviewed

The route definitions, all page modules, shared UI tokens and reusable components were inspected. This includes public and signed-in social views, project workspaces, calendars, templates, marketplace, quotes, sales, money, settings, integrations, support and feed administration. Source findings below are distinguished from proposed behaviour. Public pages were also inspected in the live browser. Signed-in views were assessed from implementation and the route-render tests, not a new authenticated visual walkthrough.

### Findings before this change

- Mono Dark already has accessible `info`, `success`, `warning` and `danger` colours. They are used in some message notices, but many older components still use `berry` or `teal`. In this theme those two tokens are grey and near-white. As a result, errors and positive states can look much like ordinary text.
- In `components/budget-ledger.tsx`, a negative remaining budget uses `text-berry`. In `pages/sales.tsx`, an overdue amount uses the same token. These are particularly valuable places to add a clear exception colour and a visible label.
- `components/request-feedback.tsx`, receipt/listing-photo errors and several deletion prompts also use a general accent instead of a semantic status colour. Change the individual uses, not the meaning of `berry` everywhere: it is also used for ordinary headings and metadata.
- The social Like button fills its heart, while Reflow uses `text-teal`. Both already have accessible selected-state information, but a restrained accent would make the selected state easier to spot.
- Notification rows currently distinguish read state mainly through the Mark read action versus the Read label. An unread dot plus a stronger title would improve scanning.
- `pages/gantt.tsx` selects colours with `TRACK_COLORS[index % TRACK_COLORS.length]`. Filtering or reordering can therefore change the colour assigned to a row. Calendar uses a different palette by source. Consistent identity is more useful than adding extra colours.
- Calendar supplies white text for all event colours, including colours chosen by users. Each actual colour needs a foreground-contrast check; pastel blocks need dark text, not white text.
- Listing photographs already provide the marketplace's main visual interest. Empty image placeholders, prices and every category do not need their own accent colours.

## Proposed palette

These reuse the existing dark-theme semantic values. Blue would also have a separately named interaction token, so changing an informational notice later would not silently recolour every control.

| Role | Colour | Intended use | Text contrast on #222222 |
| --- | --- | --- | ---: |
| Selected / unread | Blue `#93C5FD` | Active marker, selected reaction, unread dot, important inline link | 8.82:1 |
| Confirmed | Green `#86EFAC` | Completed task, successful save, payment recorded, connected service | 11.33:1 |
| Needs attention | Amber `#FDBA74` | Due soon, awaiting action, stock warning when applicable | 9.43:1 |
| Error / overdue | Red `#FCA5A5` | Failed save, overdue item, over-budget balance, destructive confirmation | 8.38:1 |

Ratios are calculated for opaque foreground colours against the current field background, the lightest of the three main dark surfaces. They are palette checks, not a claim that every application state passes an accessibility audit. Opacity, tinted backgrounds, hover states and user colours must be tested independently. These pale colours are for dark surfaces; light themes need darker paired tokens.

## Page-by-page proposal

| Area and routes | Suggested change | Why / implementation |
| --- | --- | --- |
| Main navigation, mobile menu and section tabs | Thin blue active marker, with the existing selected background and label treatment. Keep other icons neutral. | A consistent location cue. Apply to shared navigation components and public navigation; retain `aria-current`. No new menu layout. |
| Feed, Following, Discover and post details | Blue only on a selected Like, Reflow or Save control. Keep counts and inactive actions grey. Continue using filled icons and selected labels. | Confirms the person's own actions without making popularity the most prominent part of the post. Share the state styles across public/member cards and full post views. |
| Topic feeds, profiles and seller/business profiles | Neutral topic tags and profile headings; blue followed/selected control. | Content and identity stay prominent. Avoid making a topic colour imply truth, quality or endorsement. |
| Direct messages and conversation lists | Blue unread dot plus stronger unread title; a subtle blue-tinted outgoing bubble is optional, not required. | Unread state is useful. Keep full-colour message bubbles out of the first pass; alignment and sender labels already distinguish speakers. |
| Notifications and Overview | Blue unread marker; amber only for an actual action due; red only for an actual failure/overdue condition. | Unread is not automatically urgent. Do not colour every notification or add permanent red counters. |
| Explore, trending and feed preferences | Blue selected scope/preset and selected preference controls. Neutral topic names, counts and explanations. | Shows control without presenting trending content as important or verified. Avoid flames, heat gradients and popularity colours. |
| Search and Saved | Blue selected filter and saved state; subtle search-match emphasis if text highlighting is added. | Clear state without coloured result cards. Preserve visible labels and existing item types. |
| Projects list and project shell | Small status icon and label: active/in progress blue, completed green, paused neutral, overdue red where derived from an actual due date. | The current stage becomes easier to scan. Avoid colouring whole project cards or assigning every page a different theme. |
| Project conversation, notes, people and updates | Keep content neutral. Use the social interaction colours in conversations; small pending-invite or access-state labels when those states exist. | These are reading and collaboration surfaces. People should not be colour-coded by role throughout the page. |
| Tasks and jobs | Small icon plus status text; green completed check, blue in progress, amber due soon, red overdue. | Gives lists a usable hierarchy. Share a task/status component instead of decorating each list separately. Specify one consistent date-only due-soon rule before implementing; use the user's local date and avoid moving dates across time zones. |
| Calendar and project calendar | Keep event colour choice. Use a stable project colour when an event has no explicit colour. Blue Today outline; red overdue badge only when relevant. | Distinguishes calendar identity from urgency. Calculate readable event text for the actual fill; keep titles and source icons visible. |
| Timeline and project timeline | Replace row-index colour assignment with a stable project/item identity mapping. Use the same mapping as Calendar where linked. | Sorting and filtering should not change identity. Use a modest categorical palette without borrowing the error red or warning amber for arbitrary projects. Status remains a separate labelled marker. |
| Availability | Small available/unavailable indicators with their text. Neutral unsupplied response. | Unavailable is not an error. Avoid colouring a person's entire row red or treating a missing response as a refusal. |
| Templates, plans and template editor | Neutral category chips and content. Blue selection/connection markers; green only when an applied template has actually saved. | Planning structures stay readable. Do not colour every template stage or imply that a proposed action is already completed. |
| Marketplace, category browsing and listing detail | Let photos supply colour. Blue saved/selected filter state. Small amber availability warning only when supported by stock/date data. | Keeps the product prominent. Prices and Free stay neutral; free does not mean better or verified. |
| My listings, stock and project store | Small labelled published, draft, low-stock and unavailable states. | Helps management tables without adding tall chips or coloured rows. Publication and availability are separate states. |
| Requests, quote comparison and quote details | Blue selected quote, amber awaiting a decision, green accepted quote; declined/closed neutral. | Supports comparison. Acceptance must not look like paid, booked or delivered. Keep amounts neutral and comparisons aligned. |
| Budgets: overall, fund, project, allocation and cost | Red negative remaining amount plus “Over budget”; an optional small amber notice for a clearly defined forecast warning. Keep budgets, expected costs, ordinary spending and positive balances neutral. | Financial exceptions deserve attention. Spending is not inherently bad; income is not necessarily profit. Use the same rules at every level and keep totals aligned and white. |
| Money activity, costs, payments and receipts | Blue selected row/edit state; green only after a save is confirmed; red failed save/upload with Retry. Neutral saving/uploading state. | Supports optimistic inputs honestly: pending is not confirmed. Attachments and receipts retain their original colours. Keep the existing compact tables. |
| Sales and fulfilment | Red overdue amount plus due label; amber awaiting payment/fulfilment; green recorded/fulfilled states with text. | Payment and delivery must remain separate. Flow records financial activity; a green badge must not imply it processed or guaranteed a payment. |
| Cart / listed prices | Neutral item prices and totals, blue selection only. | These views are planning/listed-price tools, not proof of a completed checkout. Do not introduce “payment successful” treatment. |
| Settings, privacy, account and onboarding | Neutral sections. Blue selected option, clear focus ring, red field-specific validation, green completed save. | Colour should clarify choices and errors, not decorate every setting. Public/private audience stays an explicit label and icon; public is not automatically a green “safe” state. |
| Integrations and optional AI | Green connected, amber reconnection required, red failed connection, neutral unavailable/not configured. | Reflect actual connection state. Do not reveal AI buttons or add AI sparkles when AI has not been set up. |
| Feed administration | Blue edited/focused controls; amber unsaved changes; red validation; green confirmed save. | A versioned configuration change needs clear state. Draft parameter edits must not appear applied before the server confirms them. |
| Support, Help, About and Privacy | Mostly neutral. Blue underlined links and selected search results; semantic warnings only when necessary. | Long-form reading benefits from restraint. No decorative colour panels or catchline headings. |
| Shared dialogs, forms and errors | Consistent semantic icon, short label and recovery action. Preserve visible focus outlines and sufficient field contrast. | Fixes the same problem across many pages through shared components, including the older grey error labels. |

## Implementation approach

1. **Status clarity first.** Update shared query/mutation feedback, upload errors, over-budget balances and overdue sales. Use dedicated status tokens with visible words/icons. Do not globally recolour `berry` or `teal`.
2. **One interaction accent.** Add an `interactive` token, selected-state class and focus treatment; apply them to navigation, selected feed actions, filters and unread markers. Keep white primary buttons in the first pass. No additional setting or colour picker is needed.
3. **Stable calendar identity.** Share a small deterministic colour helper across Calendar, Timeline and project views. Honour explicit event colours first. Key automatic colours by stable project/item ID rather than row position. Derive readable foreground text from the actual fill; avoid a database migration unless stored user project colours are later requested.
4. **Check the result in context.** Review desktop and mobile in both Mono themes, financial rows with mixed states, colour-vision simulation, keyboard focus, disabled/pending/error states and print output. Check actual rendered contrast, not only isolated palette values.

This is primarily a token/component change. It should require no new service, tracking, image processing, database query or background polling. New status calculations should use data already returned for the view. Keep loading placeholders neutral and avoid animated attention indicators.

## Keep unchanged

The navigation order, compact table layout, ordinary headings, white primary buttons, logo, neutral page backgrounds and user media. Avoid a different colour for each app section, coloured full-row financial backgrounds, coloured monetary totals by sign alone, and decorative gradients. Optional reaction pink or a broader brand accent could be considered later, but is unnecessary for the first pass.

## References

- [IBM Carbon — Colour overview](https://www.carbondesignsystem.com/building-blocks/foundations/color/overview): a neutral foundation with deliberately limited interaction and status colours.
- [IBM Carbon — Status indicators](https://www.carbondesignsystem.com/building-blocks/core/patterns/status-indicators): small labelled indicators suited to tables and lists, with shape/symbol cues alongside colour.
- [W3C — Use of Color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html): colour must not be the only visual way to communicate meaning.
- [W3C — Contrast (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html): check text against its actual background.
- [W3C — Non-text Contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html): distinguish meaningful control boundaries, states and graphics.

The particular palette, page assignments and rollout order above are design recommendations for Flow, not claims that these sources prescribe those exact choices.
