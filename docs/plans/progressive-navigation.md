# Progressive navigation

Status: recorded for later — not approved for implementation.
Requested by Jason, 29 November 2026.

## Problem

Flow should work as a complete Twitter-style social app. Showing planning, project and finance tools before someone uses them can make the product feel cluttered and harder to understand. Hiding them completely could prevent discovery.

## Proposal to explore

- New accounts start with Messages and Marketplace as the main destinations.
- Search, notifications and account settings remain easy to reach.
- Reveal Projects when someone creates, joins or converts a message into a project.
- Reveal planning and finance tools when relevant, for example when scheduling project tasks, allocating a budget or recording a marketplace sale.
- Keep an obvious **Explore tools** entry with short explanations, previews and an explicit way to enable a tool.
- Let people pin, unpin and reorder tools. Activation should be reversible; hiding a tool must never delete its data or revoke access.
- Deep links, invitations and alerts must still open the relevant destination, even when it is not pinned. Explain how to keep the tool visible.
- Existing users retain their navigation unless they deliberately choose a simpler setup.

## Decisions still open

1. Automatic activation versus a suggested, one-click activation after a relevant action.
2. Whether project calendar and budget stay inside Projects initially or gain their own main navigation entries.
3. Whether personal and business modes share navigation preferences.
4. The best discovery placement: Explore tools, an add button, or an onboarding choice with a persistent escape route.

## Validation before implementation

Compare an always-visible menu, a compact menu with Explore tools, and contextual suggestions. Test social-only, casual project and regular business users. Measure whether they can find unused tools, understand what activation means, and return to existing work without help. Check keyboard access, mobile navigation, new invitations and direct links.

This proposal does not change current navigation. Revisit it separately after the marketplace workflow is established.
