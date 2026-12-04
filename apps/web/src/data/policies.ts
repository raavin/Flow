import type { HelpSection } from '@/lib/support'

export type PolicyDocument = {
  path: string
  title: string
  summary: string
  sections: HelpSection[]
}

export const policyDocuments: PolicyDocument[] = [
  {
    path: '/privacy',
    title: 'Privacy policy',
    summary: 'What Flow collects, how sharing works and how to ask for access, correction or deletion.',
    sections: [
      { id: 'overview', title: 'The essentials', paragraphs: [
        'Flow is a service for conversations, projects, events and marketplace listings. This policy covers the Flow website and app. For privacy questions or a copy in another format, contact hello@flow.alishus.com.',
        'You choose the audience of a post. Public posts, published listings and published events can be read without an account. Private messages and project work have access controls, but messages are not end-to-end encrypted. Money records and receipts have separate owner permissions.',
        'Flow uses Supabase for accounts, data and file storage, and Render to serve the website. The current Supabase project is hosted in the United States. Do not assume information stays in Australia.',
      ] },
      { id: 'collection', title: 'Information we collect', table: {
        headers: ['Information', 'How it reaches Flow and why it is used'],
        rows: [
          ['Account and profile', 'The email and password you provide for authentication; name, username, bio, location, time zone, profile image and preferences you supply to set up and personalise your account. Password authentication is handled by Supabase.'],
          ['Conversations and collaboration', 'Posts, messages, replies, reactions, follows, group membership, read state, invitations, project tasks, notes and dates that you or other participants create. These enable the features you use.'],
          ['Money and marketplace', 'Listing details, photos, enquiries, quotes, sales records, budget amounts, payments, income and receipts you enter or upload. These organise your records; Flow does not collect card details to process a payment.'],
          ['Safety and support', 'Reports, account restrictions and information you provide when requesting help. These are used to investigate problems, protect users and respond to requests.'],
          ['Technical information', 'Hosting and authentication services handle connection information such as IP addresses, device/browser details, request times and error or security logs to deliver and protect the service.'],
        ],
      }, paragraphs: [
        'Most information is provided directly by you. Other people can also mention you, invite you, include you in a conversation or enter details in a shared record. Please only provide another person’s information when you have a legitimate reason and permission where required.',
        'Basic public browsing does not require an account. Without the information needed for an account or a particular feature, we cannot provide that feature. A profile photo and bio are optional. Avoid entering sensitive health, identity or financial information that is not needed for the activity.',
      ] },
      { id: 'use', title: 'How information is used', bullets: [
        'Authenticate accounts and provide the conversations, plans, dates, listings and records you request.',
        'Apply access permissions, remember preferences and show relevant content.',
        'Deliver account-related messages, respond to support requests and investigate errors or abuse.',
        'Maintain the service and meet applicable legal obligations or respond to valid legal requests.',
      ], paragraphs: ['This version of Flow has no connected AI assistant, advertising pixels or third-party audience analytics integration. External media and service providers can still receive technical information as described below.'] },
      { id: 'audiences', title: 'Public and private audiences', paragraphs: [
        'Public — anyone means a post is available to visitors without an account, subject to your public visibility settings. Only me, Followers, Flow members and Project members have different access rules. Review the audience each time you share.',
        'Publishing a post about a project does not publish the project itself. A project link does not grant access. Group members can read the group history; new people added to a group or project conversation can see earlier messages. Consider that history before adding someone.',
        'Profile visibility controls public browsing, not every interaction with signed-in members. Published listings and events have their own publishing controls. A marketplace photo is public when the listing is published; private receipts belong in Money.',
        'Anyone can copy, screenshot or reshare information they can see. Changing an audience, deleting a record or blocking someone cannot recall those copies. Temporary attachment links can remain usable until they expire. Blocking cannot prevent signed-out access to public content.',
      ], links: [{ label: 'Guide to audiences and access', href: '/help/message-audiences' }] },
      { id: 'recommendations', title: 'Feed preferences and learning', paragraphs: [
        'Discover uses explicit topic and post-type preferences. Learning from likes and Reflows is off by default. If enabled, it uses eligible activity from that point for up to seven days. You can turn it off or reset learned interests in Feed preferences.',
        'Private messages, bookmarks, private projects, budgets and receipts are excluded from feed learning. Public engagement can still contribute to aggregate popularity and trending while personal learning is off. Recent engagement timestamps are kept for up to eight days and removed at the next trend refresh; the underlying like or Reflow remains until you undo it.',
      ], links: [{ label: 'Control learned interests', href: '/help/feed-learning' }] },
      { id: 'providers', title: 'Service providers and overseas processing', table: {
        headers: ['Recipient', 'Purpose and information involved'],
        rows: [
          ['Supabase', 'Account authentication, database, uploaded files and live updates. The current database region is US West (Oregon, United States).'],
          ['Render', 'Website hosting and content delivery, including connection and request information. Delivery and operational processing can occur outside Australia, including the United States.'],
          ['Email providers', 'Routing account and support emails, including addresses, message contents and delivery information. Processing locations depend on the mail services involved.'],
          ['Google Fonts', 'The site loads web fonts from Google. Font requests disclose technical connection information, such as IP address and browser details, to Google.'],
          ['External media and linked services', 'A post can include external media, including YouTube. Loading it can disclose your IP address and browser information to its provider. Following a link takes you to that service’s own practices and policies.'],
        ],
      }, paragraphs: [
        'Providers process information to perform their services. Their infrastructure, support teams and subprocessors can be in other countries. The table identifies the current main services and known hosting location; it is not a promise that every support operation or backup stays in that location. Contact us for more information about a particular transfer.',
        'Authorised operators and providers can access information when needed to run the service, investigate a problem or handle a legal or safety matter. Information can also be disclosed where required by law or necessary to address unlawful conduct or a serious safety issue, subject to applicable law.',
      ], links: [{ label: 'Supabase privacy information', href: 'https://supabase.com/privacy' }, { label: 'Render privacy information', href: 'https://render.com/privacy' }] },
      { id: 'storage', title: 'Storage and security', paragraphs: [
        'Flow uses HTTPS, authenticated access and database/storage permission rules to restrict private records. These measures reduce risk; no online service can promise absolute security. Private messages are stored so authorised participants can read them and are not end-to-end encrypted.',
        'The browser stores sign-in session information, visitor saves, preferences and some view or record identifiers. Signing out clears account data from app memory, but some local settings remain. Clear site data on a shared device if you need to remove local traces. See Cookies & storage for details.',
      ], links: [{ label: 'Cookies & storage', href: '/cookies' }] },
      { id: 'retention', title: 'Retention and deletion', paragraphs: [
        'Account content is generally retained while the account and relevant records exist. You can use the available edit, delete and unpublish controls, or request help with account deletion. Flow does not currently provide a complete self-service account export or deletion button.',
        'Deletion is not an instant erasure of every copy. Shared records, other people’s contributions, security or support records, disputes and legal obligations can affect what must be retained or de-identified. Backups and provider logs follow their own retention arrangements. We will explain relevant limits when handling your request.',
        'Clearing browser storage does not delete server-side records. Where information is no longer needed and can lawfully be removed, we will take reasonable steps to delete or de-identify it.',
      ] },
      { id: 'requests', title: 'Access, correction and privacy requests', paragraphs: [
        'Email hello@flow.alishus.com to request access to your information, a correction, an account deletion or help with a privacy choice. Use your account email where possible and explain the request. Do not send a password, sign-in code, payment-card number or identity document in your first message.',
        'We may need to verify that the account or information is yours. We will explain any additional information needed, any lawful limits on the request and the next steps. You can update many profile details yourself in Profile. If you are concerned that a child has shared personal information, contact us with enough detail to identify the concern without sending unnecessary sensitive information.',
      ], links: [{ label: 'Request data or account deletion', href: '/help/data-requests' }, { label: 'Contact Flow', href: '/contact' }] },
      { id: 'complaints', title: 'Privacy complaints', paragraphs: [
        'Send a complaint to hello@flow.alishus.com with the subject Privacy complaint. Describe what happened, when it happened and the outcome you are seeking. We will review the concern, seek further information where needed and respond to the email you provide.',
        'If you are not satisfied, or have not received a response within 30 days, you can ask the Office of the Australian Information Commissioner (OAIC) about your options. Its ability to investigate depends on whether the matter falls within its jurisdiction. Other rights may apply where you live.',
      ], links: [{ label: 'OAIC privacy complaints', href: 'https://www.oaic.gov.au/privacy/privacy-complaints' }] },
      { id: 'changes', title: 'Changes to this policy', paragraphs: ['The date at the top identifies this version. We will update this policy when Flow’s information practices change. Material changes will be brought to users’ attention through an appropriate notice. A new policy does not authorise a use of existing information that requires separate consent.'] },
    ],
  },
  {
    path: '/terms', title: 'Terms of use', summary: 'The ground rules for using Flow, sharing content and arranging activities with other people.',
    sections: [
      { id: 'service', title: 'Using Flow', paragraphs: [
        'These terms describe use of the Flow website and app. Flow provides tools for conversations, collaboration, scheduling and records. Contact hello@flow.alishus.com with a question about the service or these terms.',
        'Use Flow lawfully, provide accurate account information and keep your sign-in details secure. Do not share credentials or impersonate another person. If using Flow for an organisation, make sure you have authority to act for it. You must meet the legal eligibility and minimum-age requirements that apply to your use of the service.',
        'Review the Privacy policy to understand information handling and the Community guidelines for acceptable behaviour. If you do not wish to use the service on these terms, you can stop using it and contact us about closing your account.',
      ], links: [{ label: 'Privacy policy', href: '/privacy' }, { label: 'Community guidelines', href: '/community-guidelines' }] },
      { id: 'content', title: 'Your content and permissions', paragraphs: [
        'You retain ownership of content you create. By adding it to Flow, you give Flow permission to store, copy, format and display it as needed to provide the service and make it available to your selected audience. This permission is limited to operating the service; it is not a transfer of ownership.',
        'Only upload content you have the right to share. Respect copyright, privacy, confidentiality and other people’s permissions. You are responsible for checking an audience before publishing and for keeping your listings and statements accurate.',
        'When you delete content or restrict its audience, we will stop making it available through the normal service to the extent the controls allow. Existing recipient copies, necessary shared-record context, backups and lawful retention can remain as explained in the Privacy policy.',
      ] },
      { id: 'collaboration', title: 'Conversations, projects and records', paragraphs: [
        'Project and group owners should explain the purpose of their space and only invite appropriate people. New members can read existing conversation history. A private link does not grant access, and creating work from a conversation does not automatically invite everyone in it.',
        'Check important dates, permissions and financial records before relying on them. Calendar imports and exports are snapshots, not continuous synchronisation. Reminders depend on the app being open. Budget and payment entries are records, not bank balances or proof of transfer.',
        'Keep copies of information you need. Flow is not an emergency communication service and support is not monitored continuously.',
      ] },
      { id: 'marketplace', title: 'Marketplace, payments and consumer rights', paragraphs: [
        'Listings and offers are provided by their sellers. Before agreeing to a transaction, confirm the seller’s identity, the final price and currency, what is included, delivery, cancellation and any refund arrangements. A saved item or budget entry does not place an order or reserve stock.',
        'Flow currently does not process payments, hold funds, provide escrow or offer buyer protection. Payment and fulfilment are arranged directly between the parties. A manually recorded payment or fulfilled status is not independent verification.',
        'Sellers are responsible for the goods or services they offer and for applicable disclosure, tax, safety, licensing and consumer obligations. They must not describe mandatory consumer rights as optional or exclude rights that cannot lawfully be excluded. Businesses and private sellers can have different obligations.',
        'For an order problem, contact the seller first and keep the agreement and payment evidence. You can also contact your payment provider and the relevant consumer authority. Report suspected misuse of Flow to us so we can review it. We cannot reverse an off-platform payment.',
        'Nothing in these terms excludes, restricts or modifies rights or remedies that cannot lawfully be excluded, including applicable Australian Consumer Law guarantees. These rights also apply to Flow where the law requires; responsibility is not removed simply because another provider is involved.',
      ], links: [{ label: 'Buying through an online marketplace — ACCC', href: 'https://www.accc.gov.au/consumers/buying-products-and-services/buying-online-including-apps-and-ai-tools' }] },
      { id: 'safety', title: 'Misuse and moderation', paragraphs: [
        'Do not harass, threaten, exploit or defraud people; publish unlawful material; expose private information without permission; send spam; or interfere with the security or normal operation of Flow. The Community guidelines explain these expectations and how to report a concern.',
        'Where reasonably necessary to address a breach, safety risk or legal obligation, Flow may restrict content or account access. We will consider the context and seriousness of the issue, and explain the reason and review route where appropriate. Immediate action may be needed for serious harm, security incidents or legal requirements.',
        'To challenge a restriction or report outcome, email support with the relevant link or reference and explain why it should be reviewed. We will consider the information you provide. We may be unable to disclose information that would harm another person’s privacy or safety.',
      ] },
      { id: 'availability', title: 'Changes, availability and responsibility', paragraphs: [
        'Features can change and the service can be interrupted for maintenance, faults or circumstances outside our reasonable control. We will take reasonable care in providing the service and communicate material changes where practicable. We do not promise uninterrupted availability or that another user’s content is accurate.',
        'Any future paid feature will have its price and relevant conditions disclosed before you choose it. These terms do not authorise an undisclosed charge.',
        'We are responsible for our conduct as required by applicable law. These terms do not impose a blanket waiver of liability, remove mandatory consumer remedies or require you to indemnify Flow for every use of the service.',
      ] },
      { id: 'leaving', title: 'Leaving Flow and resolving concerns', paragraphs: [
        'You can stop using Flow at any time. For account deletion or data access, contact hello@flow.alishus.com. Shared records and lawful retention may affect deletion, as described in the Privacy policy.',
        'Please contact us about a problem so we can try to resolve it. This does not prevent you from contacting a regulator, using an available dispute process or exercising legal rights.',
        'The version date is shown above. Material changes to these terms will be notified appropriately before they apply where practicable. Changes will not retrospectively remove accrued rights; urgent legal or safety changes may need to take effect sooner.',
      ] },
    ],
  },
  {
    path: '/community-guidelines', title: 'Community guidelines', summary: 'Make room for useful conversations, creative work and respectful disagreement.',
    sections: [
      { id: 'respect', title: 'Treat people with respect', paragraphs: ['Disagree with ideas without attacking people. Do not harass, threaten, stalk or target someone with hateful abuse. Do not encourage violence, exploitation or harm. Respect a person’s decision to end a conversation.'] },
      { id: 'privacy', title: 'Respect privacy and consent', paragraphs: ['Do not publish someone’s address, private contact details, identity documents, intimate material or private conversations without an appropriate right and consent where required. Ask before adding people to groups that expose their details or conversation history. Never share sexual content involving children or material that exploits them.'] },
      { id: 'honesty', title: 'Be clear about what you are sharing', bullets: [
        'Use your own identity or a clearly described project or business identity. Do not impersonate or mislead.',
        'Distinguish opinion from factual claims. Provide relevant sources when presenting a fact claim and correct material mistakes.',
        'Make commercial relationships and what you are offering clear. Avoid spam, mass unsolicited messages, fake reviews and manipulated engagement.',
        'Only share work, photos and templates you have the right to use. Give credit where required and respect creators’ licences.',
      ] },
      { id: 'marketplace', title: 'Keep offers lawful and accurate', paragraphs: ['Do not offer unlawful, stolen, counterfeit or exploitative goods or services, or anything you cannot lawfully supply through Flow. Do not use listings to facilitate fraud or dangerous conduct. Describe the price, condition, limitations and fulfilment honestly. Obtain required licences and follow applicable safety and consumer rules.'] },
      { id: 'report', title: 'Report a concern', paragraphs: [
        'On a signed-in post, open the actions menu and select Report post. Explain the concern and check for the saved confirmation. For a message, listing, event, account or other issue, email hello@flow.alishus.com with the relevant link or identifier and a short account of what happened.',
        'Include only evidence relevant to the report. Do not download or forward illegal abuse imagery to prove a concern; provide a link or description and use the appropriate authority’s reporting guidance. Keep copies of ordinary correspondence where it is safe and lawful to do so.',
        'Mute and Block are available in post actions. You can manage them in Profile. Blocking limits supported signed-in interactions; it cannot prevent signed-out viewing of public content.',
      ], links: [{ label: 'Reporting, muting and blocking guide', href: '/help/report-block' }, { label: 'Contact Flow', href: '/contact' }] },
      { id: 'review', title: 'What happens next', paragraphs: [
        'Flow reviews reports in context. Possible responses include asking for clarification, taking no action, requesting a change, removing content or restricting an account when reasonably necessary. A report does not automatically remove content. Serious safety or legal concerns may require immediate action.',
        'You can ask for a review of an action or report outcome by replying to support or sending an email with the relevant reference and reasons. We will consider new information and explain the outcome where privacy, safety and legal restrictions allow. We do not guarantee a fixed response time or continuous monitoring.',
      ] },
      { id: 'external', title: 'When outside help is needed', paragraphs: ['Flow is not an emergency service. If someone is in immediate danger, contact local emergency services. In Australia, eSafety explains which forms of serious online harm it can help with and how to report them. A report to Flow does not prevent you seeking help from an appropriate authority.'], links: [{ label: 'Report online harm to eSafety', href: 'https://www.esafety.gov.au/report' }] },
    ],
  },
  {
    path: '/cookies', title: 'Cookies & storage', summary: 'What Flow remembers in your browser and what happens when you clear it.',
    sections: [
      { id: 'overview', title: 'Browser storage in this version', paragraphs: ['Flow uses browser storage to keep you signed in, remember display choices and support the features you use. Local storage and session storage are different from cookies, but both can remember information on a device. This page covers them together.','Flow does not currently include advertising pixels or a third-party audience analytics integration. Use the controls below to manage preferences and stored information. External media providers have separate practices.'] },
      { id: 'items', title: 'What is stored', table: {
        headers: ['Purpose', 'Information and duration'],
        rows: [
          ['Sign-in', 'Supabase session credentials in browser storage, maintained and refreshed to keep the session active. Signing out removes the active local authentication session. Treat a signed-in shared device as access to your account.'],
          ['Visitor saves', 'Public post, listing and event identifiers, display preferences and a pending import association. These persist until cleared, imported successfully or removed with site data.'],
          ['Appearance and feed choices', 'Theme, chosen topics, hidden post/account identifiers and related feed preferences. Stored until changed, imported where applicable or cleared.'],
          ['Views and navigation', 'Calendar view choices, the last project/tab and locally saved money-group selections or identifiers. These can remain after sign-out until changed or site data is cleared.'],
          ['Dismissed reminders', 'Reminder dismissal markers in session storage, normally for the current tab session.'],
        ],
      } },
      { id: 'choices', title: 'Your controls', bullets: [
        'Change Theme or Appearance using Flow’s menu or public-page controls.',
        'Manage visitor saves on Saved. Check them before signing into a different person’s account.',
        'Change learning and explicit choices in Feed preferences. Personal learning starts off.',
        'Sign out when finished on a shared device. Use your browser’s site-data settings to remove remaining local information.',
      ], paragraphs: ['Clearing site data signs you out, removes browser-only saves and resets local choices. It does not delete your account, server-side bookmarks, conversations or financial records. Blocking all storage can prevent sign-in or saving preferences. Browser settings, backup and restore can affect how long local data remains.'], links: [{ label: 'Browser saves guide', href: '/help/browser-saves' }, { label: 'Request account deletion', href: '/help/data-requests' }] },
      { id: 'external', title: 'External media, fonts and links', paragraphs: ['Posts may contain third-party media. For example, YouTube videos use its privacy-enhanced embed domain, but loading an embed still connects your browser to the provider and can share connection information. Other external image, audio or video URLs can also contact their host. The site also requests web fonts from Google Fonts.','External services may use their own storage when media loads or plays, or when you follow a link. Their policies apply to that processing. Media may load as you browse a post, before you press play. Flow’s feed-learning switch does not control third-party media providers.'] },
    ],
  },
  {
    path: '/accessibility', title: 'Accessibility', summary: 'Ways to use Flow and how to tell us when something gets in the way.',
    sections: [
      { id: 'approach', title: 'Our approach', paragraphs: ['We aim to make Flow understandable and usable with different devices and ways of interacting. This is an ongoing effort. We have not completed an independent accessibility audit and do not claim that every page meets a particular WCAG conformance level.'] },
      { id: 'controls', title: 'Available options', bullets: [
        'Use keyboard navigation and the Skip to content link to reach main content.',
        'Choose a light or dark theme from Appearance or Theme, and use your browser’s zoom and text-size controls.',
        'Use Menu on a small screen. Project navigation adapts to the space available.',
        'Help guides include text instructions alongside screenshots, with descriptions and full-size image links. Policies and guides can be printed or saved as PDF through your browser.',
      ] },
      { id: 'limits', title: 'Areas that may need alternatives', paragraphs: ['Dense financial tables, calendar grids, uploaded media and content written by other users can present barriers. Agenda view may be easier than a calendar grid, and tables may need horizontal scrolling on a small screen. Some user-provided images, audio or video may lack useful descriptions or captions.'] },
      { id: 'feedback', title: 'Report an accessibility barrier', paragraphs: ['Email hello@flow.alishus.com with the page, what you were trying to do, what prevented it and the browser or assistive technology involved. You do not need to disclose a disability or medical information. Tell us what format or alternative would help.','We will review the issue and discuss a practical way to access the information or complete the task where possible.'], links: [{ label: 'Contact Flow', href: '/contact' }] },
    ],
  },
]
