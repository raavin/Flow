# Profile images and unfinished features

Reviewed 2 December 2026 against `e7d040d`. Profile images and hiding Integrations are authorised for implementation. Other unfinished features are recorded for a later decision; their data and routes have not been removed.

Update 3 December: the owner approved cleanup. The unused prototypes are now
removed from the working tree and retained in Git history; sellerless samples are
unpublished without deleting their records. See the [release review](release-readiness.md)
for current findings. The sections below preserve the earlier review context.

## Profile image workflow

Profile → Profile image provides Add/change photo, a circular crop preview, zoom and horizontal/vertical positioning, Save image, and Remove photo. Changes preview before saving. A failed upload leaves the current photo and editable draft intact.

Without a photo, initials use a stable colour generated from the account ID. People can choose blue, sage, violet, rose, sand or slate, or return to Automatic. These muted colours suit Mono Dark and remain readable on light themes; all six meet WCAG AA normal-text contrast against the initials colour. The selection survives adding, replacing and removing a photo. Saved appearance is shared across public/member posts, replies, profiles, marketplace sellers/reviews, plan discussions and the account navigation icon. Conversation-list icons represent the conversation, not an inferred participant.

The image editor is a separate lazy chunk. Visible avatars batch metadata and signing requests (up to 100 people), deduplicate identical profile IDs, share viewer-scoped query cache and defer off-screen work. Initials reserve the final image size. Original photos remain on the device; the upload is a re-encoded 512px square, capped at 512 KB, with the original metadata removed. No AI, transformation service or paid image provider is involved.

## Access and failures

- Existing `profiles.avatar_path` stores the current photo; `avatar_colour` stores an optional palette key. Only an uploaded file belonging to the account may be attached. Updates compare the previous photo and colour to avoid overwriting another device's changes.
- Storage is private. Owner-only uploads use unique filenames; overwrites are prohibited. The owner can remove unlinked files, but cleanup cannot delete a photo that an ambiguous save already committed.
- A bounded public metadata function returns only ID, current path and colour. It does not expose private profile fields or grant anonymous access to `profiles`. Its public wrapper is security invoker; privileged reading is isolated in the existing private schema.
- Visibility matches the existing product: profiles hidden from public browsing are excluded for anonymous visitors; signed-in members retain normal profile access unless either person has blocked the other. Hiding a profile is not a followers-only setting.
- Signed URLs last five minutes. A previously issued URL can remain usable until expiry, and downloaded copies cannot be recalled. Only the current image receives new links. Failed image loads fall back to initials.
- Requests include the expected viewer, observe cancellation and use separate cache keys for guests and each account. A late request cannot populate the next account's cache.

## Integrations hidden now

Removed the Integrations menu item and the inactive calendar/contacts/notifications connection preferences. Those switches only stored flags; they did not connect services or enable/disable tools. Existing values remain stored. `/app/integrations` redirects to `/app/settings`, so bookmarks still open a useful page. No external connections were revoked or user data deleted. The optional OpenRouter plan remains recorded for later.

## Other findings — decision needed before removal

| Finding | Evidence | Recommendation |
| --- | --- | --- |
| Five published sample marketplace listings have no seller | Read-only production count: `is_published and owner_id is null` = 5. Listing details already explain that purchase and delivery are unavailable. | Unpublish these samples from normal browsing, or move them to an explicitly labelled demo area. Do not delete them without deciding whether they are useful examples. |
| Old AI suggestions are fixed examples | `apps/web/src/lib/ai.ts` chooses canned moving-house suggestions from keywords. No current page imports it. `/app/ai` now hosts working manual templates. | Remove/archive the unused prototype in a cleanup change. Keep manual templates; do not present the prototype as AI. |
| Payment/accounting/API/webhook foundation is incomplete | The linked Supabase project reports zero deployed Edge Functions and zero active connections. OAuth handlers explicitly return 503. The dormant Stripe webhook contains `metadata: db.rpc as never`; prototype files are not deployment-ready. | Keep disconnected. Require an end-to-end implementation and security review before exposing any provider. Existing money and sales records are useful manual records, not fake payment buttons. |

There are zero published template listings missing template steps in the production query used for this review. Empty lists and manual project/budget/sales tools are not classified as placeholders merely because they have no records. This is a code/route and targeted database audit, not a claim that every production workflow was manually exercised.

## Validation

The full web suite passed 520 tests across 73 files, followed by passing focused checks including an additional reviewer identity regression test (521 tests across 74 files in total). Coverage includes real PostgreSQL/RLS tests through PGlite, crop and upload failures, concurrent updates, chosen colours, image fallback, viewer switching, batching, cancellation, route redirects and public-route isolation. TypeScript, ESLint and the production build pass. The build verifies 29 lazy page modules plus separate editor/form chunks; Integrations is no longer a downloaded page. Existing unrelated warnings remain for a legacy business-route redirect during React rendering and the main bundle size.

The migration was applied before the frontend release. Live checks confirm the private bucket, file cap/MIME allowlist, owner-write policies, anonymous metadata access without private-table access, and the security-invoker public wrapper. The Supabase security report introduces no new warning groups: the existing leaked-password-protection warning and 21 callable public security-definer functions remain. See [password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) and [function-access guidance](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable).

References used: Supabase [storage access control](https://supabase.com/docs/guides/storage/security/access-control), [private buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals), [signed downloads](https://supabase.com/docs/guides/storage/serving/downloads) and [JavaScript upload API](https://supabase.com/docs/reference/javascript/storage-from-upload).
