# Conversations in Flow

Implemented 4 December 2026.

## User workflow

- **Home** is the social feed: public posts, replies, following, discovery and reflows. Existing URLs and post audiences are preserved.
- **Messages** is the private inbox for people, groups and projects. Groups do not require projects. On desktop the inbox and chat sit beside each other; mobile opens one conversation with a back button.
- A project's **Conversation → Chat** uses the same thread, messages and read state as its entry in Messages. **Posts** preserves the previous project feed. No existing posts or DMs are migrated or republished.
- Reply quotes a message in the same conversation. Messages support photos, reactions, pins, full-conversation text search, edit/delete of your own messages and per-user muting of unread badges.
- A message's action menu opens the existing task/event/project workflow. Project owners get that project preselected. Source links retain the original audience and never add group members to a project automatically.
- Group owners can rename the group and add people. Adding people explicitly states that they can read history. Members can leave; ownership passes to an existing member when the owner leaves.

## Privacy and permissions

Project conversations have a distinct `project` kind and one canonical thread per project. Access is checked against current active participants/ownership, not historical inbox receipt rows. Former members cannot read/send/search/pin/react or convert messages after removal. Direct and group chat membership remains independent. Project financial permissions remain unchanged.

New privileged routines live in `flow_private` behind authenticated wrappers, with explicit authorization checks, fixed search paths and no anonymous execution. Direct mutation grants on threads/membership/messages are narrowed to prevent changing authors or moving messages between threads. Reply targets must belong to the same conversation. Reactions use RLS. Private photo storage now permits recipients through the conversation’s current access rules and uses five-minute signed URLs. Upload paths must belong to the sender, preventing forged messages from exposing another person’s photos.

## Responsiveness and cost

Conversation screens are separate lazy route chunks. Opening a chat fetches the latest 50 messages; scrolling up loads earlier history. The inbox is keyset-paginated and supports server-side filtering/search. Recipients load only when choosing people; search/pins load on demand. Related work is fetched in a bounded batch, not once per message.

Realtime is scoped to the open conversation and coalesces bursts. Background polling pauses in hidden tabs; the inbox refreshes once per minute while visible. Sending appears immediately; failures preserve the draft and reuse the client ID and uploaded photo paths when retrying. Reactions update optimistically with rollback. Read receipts advance only through rendered messages while at the bottom of the visible conversation.

## Deliberately deferred

Voice/video, public community servers/channels, bots, polls, typing indicators, arbitrary file formats and push notifications. They need separate cost, moderation and permission decisions. This release supplies familiar text conversations without a second project-management structure.

## References

- [Slack: threads](https://slack.com/help/articles/115000769927-Use-threads-to-organize-discussions): keeping reply context; Flow initially uses in-stream quoted replies rather than separate thread panes.
- [Discord: starting a server](https://discord.com/blog/starting-your-first-discord-server): start with a small understandable structure; don't expose an empty channel hierarchy to every user.
- [Supabase: row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security): authorization remains in the database for every private read and write.

## Validation

Database tests exercise real PostgreSQL RLS under distinct users: project membership removal, forged membership/writes, cross-conversation reply rejection, edit permissions, reactions, group ownership/leave, mute isolation, read boundaries, keyset pagination and anonymous access. UI checks cover every app route and conversation sending/retry, replies and shared project history. The synthetic preview is read-only and is never deployed.

## Existing security notices

The pre-release Supabase advisor also reports existing authenticated security-definer endpoints, intentionally closed private feed tables, and [disabled leaked-password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). This change adds no public privileged endpoints. Password-protection configuration remains a separate release item.
