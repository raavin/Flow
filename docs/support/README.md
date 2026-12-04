# Flow help and policy implementation

Reviewed 4 December 2026 against application source and an isolated UI preview based on main commit `2249d99`. The preview uses the existing `scripts/ui-audit` synthetic store and database; it does not read or alter customer accounts. Written for Flow's current features, including direct/group messages and project conversations.

## Finding help

| Place | Access |
| --- | --- |
| Public website | Persistent header Help centre button; sidebar and mobile footer policy links |
| Signed-in app | Help centre in the account/navigation area; expandable Privacy & policies links |
| Profile | Help and your data panel, including data/deletion requests |
| Sign-in and registration | Sign-in help, terms/community agreement, short privacy collection notice and policy links |
| Onboarding | Help and policy footer |
| Search and composer help | Existing support search uses the expanded article index; search results open a specific guide |
| Every guide | Category breadcrumb, related guides, contact route, printable version and stable URL |

Public URLs: `/help`, `/help/:slug`, `/contact`, `/privacy`, `/terms`, `/community-guidelines`, `/cookies`, `/accessibility`. The same articles also render at `/app/support` and `/app/support/:slug`. Old help hashes redirect to the appropriate guide. Search query and category are shareable URL parameters. Unknown article slugs give a recovery link, not a blank screen.

## Editorial and product decisions

- 34 task-based articles across seven topics. Search matches all entered words and prioritises title/summary/keyword matches; detailed instructions remain searchable.
- Seven screenshots accompany audience choice, messaging, projects, calendar, budget tables, listing creation and feed preferences. Text steps remain sufficient without the image. Screenshots have descriptive alternatives, captions, intrinsic dimensions, lazy loading and a full-size link.
- Policies are separate readable documents, versioned in git and dated in the interface. A summary and table of contents support layered reading. Policy text describes observed data handling, not generic promises of compliance.
- Sign-up offers policy links before submission. This change does not introduce a consent database or claim to record acceptance of a specific terms version.
- No payment/escrow/buyer-protection claim, live calendar-sync claim, end-to-end-encryption claim, verified seller claim, fixed support-response promise or independent accessibility conformance claim.
- Account export/deletion and forgotten-password assistance use the support email because complete self-service controls do not exist in the current app.
- Flow and `hello@flow.alishus.com` are the public service/contact names requested by the owner. No personal name, business registration, address or legal entity has been invented.

## Implementation evidence

| Statement | Evidence checked |
| --- | --- |
| Public content and post audiences differ from private project access | Public browse SQL, audience checks, post modal and project memberships |
| Direct/group history and project Chat use participant/member access | Conversation queries, group membership functions, project membership rules and latest inbox UI |
| Money records do not transfer funds | Budget, money-entry, marketplace and sales forms/queries; no payment processor checkout in these paths |
| Receipts and budgets use owner permissions | Private project budget and storage migrations/tests |
| Calendar import/export is a snapshot | Calendar import/export helpers, recurrence validation and in-app reminder scheduler |
| Personal feed learning starts off and is limited | Discovery configuration, preference state and event-retention migration |
| Session and view data use browser storage | Supabase session setup, visitor-state, feed preferences, theme, calendar and money/project view helpers |
| External resources receive requests | Google Fonts import in the UI theme, external post-media renderer and YouTube privacy-enhanced embeds |
| Main account/data/file provider is Supabase; current region is US West | Source configuration plus connected project metadata (`us-west-2`) inspected on the review date |
| Static frontend is served by Render | Connected service configuration: `raavin/Flow`, `main`, `apps/web/dist` |

## Research and wording basis

Sources were read on 4 December 2026. These informed original wording and navigation choices; policies were not copied from another app.

| Source | Applied decision |
| --- | --- |
| [OAIC: developing an APP privacy policy](https://www.oaic.gov.au/privacy/privacy-guidance-for-organisations-and-government-agencies/more-guidance/guide-to-developing-an-app-privacy-policy) | Plain language, layered presentation, actual collection/use/sharing, overseas processing, access/correction and complaints |
| [OAIC: collection of personal information](https://www.oaic.gov.au/privacy/your-privacy-rights/your-personal-information/collection-of-personal-information) | Short notices where an account or support request is initiated |
| [OAIC: complain to an organisation](https://www.oaic.gov.au/privacy/privacy-complaints/complain-to-an-organisation-or-agency) | Direct complaint contact and qualified escalation after 30 days |
| [ACCC: contracts](https://www.accc.gov.au/consumers/buying-products-and-services/contracts) | Understandable terms, proportionate moderation, no blanket waiver/indemnity or exclusion of mandatory rights |
| [ACCC: online purchases](https://www.accc.gov.au/consumers/buying-products-and-services/buying-online-including-apps-and-ai-tools) | Seller/payment responsibilities and truthful explanation of marketplace limitations |
| [W3C: consistent help](https://www.w3.org/WAI/WCAG22/Understanding/consistent-help.html) | Repeated help access in consistent navigation positions; no assertion of whole-app WCAG certification |
| [Slack Help](https://slack.com/help) and [Discord Support](https://support.discord.com/hc/en-us) | Search-led, task-based categories, beginner help and troubleshooting routes |
| [eSafety: safety in policies and procedures](https://www.esafety.gov.au/industry/safety-by-design/foundations/embedding-safety-in-internal-policies-and-procedures) | Clear conduct expectations, reporting, proportionate actions and a review route |
| [Supabase privacy information](https://supabase.com/privacy) | Provider role and distinction between its own website data and customer application data |
| [Render privacy information](https://render.com/privacy) | Link to the hosting provider's current information; the fetched page did not expose its full policy text, so no detailed retention promise was derived from it |
| [Google Fonts FAQ](https://fonts.google.com/faq) | Provider information link; font network requests were independently established from Flow's source |

## Owner / legal follow-up

These pages describe the current service. They are not a legal opinion or evidence that statutory requirements have been satisfied. Keep this work separate from a claim of legal sign-off.

1. Confirm the contracting/data-handling legal identity and any required business particulars. The owner requested Flow branding and did not authorise publishing a personal name. A brand and working email do not establish a separate legal entity. An About page alone may not meet required contracting disclosures.
2. Confirm Privacy Act applicability, countries for the configured email services, actual backup/log retention, and a workable request-handling schedule. Avoid inventing fixed retention periods or a blanket small-business exemption. If overseas users are actively targeted, obtain advice about additional jurisdictional requirements.
3. Assess Flow under Australia's [social media age restrictions](https://www.esafety.gov.au/about-us/industry-regulation/social-media-age-restrictions) and [official FAQs](https://www.esafety.gov.au/about-us/industry-regulation/social-media-age-restrictions/faqs). Classification depends on the service and current rules, not just its size or whether it appears in a published list. A generic minimum-age sentence is not age assurance. No exemption, compliance claim or unsupported age-verification feature is represented in this release.
4. Monitor `hello@flow.alishus.com` for support, safety, privacy and review requests. The owner selected this contact. No message was sent during this work. Verify identity securely before releasing data or deleting an account; do not request passwords or login codes.
5. Confirm who reviews saved in-app reports and how restrictions, decisions and reviews are recorded. The release provides a clear email fallback but does not create a moderation operations team or response-time guarantee.
6. Revisit these documents before adding payments, paid plans, analytics, advertising, AI providers, new data regions or new audience rules. Give appropriate notice of material changes and obtain consent when required; editing a policy alone is not consent.

## Maintenance

Article source: `apps/web/src/data/support-index.json`. Policy source: `apps/web/src/data/policies.ts`. Date/contact constants: `apps/web/src/lib/help-navigation.ts`. Screenshot capture details: [screenshots.md](screenshots.md).

For changed UI, update the instructions and screenshot together. Use fictional fixtures, never customer data. Keep screenshot file sizes small and use real UI captures rather than synthetic image generation. Review related links, search terms, page title, mobile layout and anonymous direct links. Run the public-route tests and production build after routing changes.

## Validation

- Full test suite: 78 files, 555 tests passed.
- After final navigation/scroll refinements: public and signed-in route suites, 121 tests passed.
- Production build and TypeScript: passed; 31 lazy page modules verified. Vite retains the existing large-entry-chunk advisory.
- Checked anonymous and signed-in help routes, query/category search, no-results recovery, legacy hashes, unknown guides, article images/alternatives and sign-up policy links. Public-route tests assert no private table requests.
- Browser review: desktop help and illustrations; 390px-wide anonymous navigation, search, article transitions and privacy page. Privacy's rendered body and viewport widths both measured 375px (the iframe's remaining width after its scrollbar), with no page-level horizontal overflow. A newly opened article starts at its heading; explicit section anchors are retained.
- Screenshot assets, unique slugs/section IDs and article relationships checked. Temporary responsive-preview HTML was removed before the production build.

![Help centre preview with fictional sample context](help-centre.jpg)
