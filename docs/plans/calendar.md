# Calendar

Status: implemented, 29 November 2026.

Flow's calendar shows scheduled work without making people create it twice. The existing Messages → action → project path stays intact. Calendar events have one editor; tasks, timeline blocks, plans and sales deadlines retain their own source records.

## Interaction

| Item | Calendar behaviour | Where changes are made |
| --- | --- | --- |
| Personal or project event | Timed, all-day or multi-day; repeats; location, meeting link, notes, colour, availability, reminders and guests | Calendar editor; drag or resize a one-off event; recurring changes ask for scope |
| Task | Due date, with completed work optionally visible | Project tasks |
| Timeline block | Inclusive start/end dates shown across the matching days | Project timeline |
| Plan or template step | Scheduled dates or due date | Original plan |
| Sale | Delivery date until fulfilled; payment deadline while money remains outstanding | Sale record |
| Event created from a discussion | The same event, with its source-action connection retained | Calendar editor |

Month, Week, Day and Agenda use FullCalendar's standard layout and navigation. Mobile starts with Agenda; a chosen view is remembered. Search, project/source filters, a date picker, display timezone, first weekday, weekends and ISO week numbers are available without changing the app's main navigation. Clicking an entry opens details and links to its source, project, timeline and budget as applicable. Guests do not acquire project access by being invited to an event.

The project task list also reads older tasks that have no plan projection, reusing the project cache. Owners can edit their title, due date, status and assignee; shared readers see the same tasks without edit access. Existing linked tasks are deduplicated.

The timeline keeps one projection for a calendar series, at its original anchor. Its Calendar link opens the canonical series editor. Individual repeating occurrences are expanded in Calendar; they are not materialised as duplicate timeline records.

## Dates and recurrence

- RFC 5545 RRULE storage and the `rrule` library for daily, weekly, monthly and yearly rules. The editor supports intervals, chosen weekdays, date or nth/last weekday monthly patterns, count and end-date limits.
- Keep each event's IANA timezone. Expand recurrence in wall-clock time, then convert each occurrence to UTC with Luxon. An 8 am Melbourne event remains at 8 am across daylight saving.
- Skip nonexistent spring-forward times without consuming COUNT. Choose the first instant for ambiguous fall-back times, as specified by RFC 5545. Invalid monthly dates and leap days follow RRULE rules rather than rolling into another month.
- Treat ends as exclusive. A three-day all-day event has an inclusive “Last day” input, translated to the next midnight for storage and layout. Read legacy inclusive end timestamps safely.
- Retain original occurrence identity when an occurrence moves to a different day or month. Fetch exceptions separately so moved-in occurrences are not lost.
- “This event” creates an exception; “This and following events” atomically ends the original series and creates its successor; “Entire series” edits the master. Preserve unchanged imported repeat patterns, including BYSETPOS, and deduct elapsed occurrences when splitting a counted series.
- Reject unsupported high-frequency/compound imports instead of silently approximating them.

## Loading and responsiveness

- Keep route definitions and the small application shell eager. Existing router intent preloading starts a likely next page on hover/focus after 80 ms.
- Calendar UI is a lazy route. The iCalendar parser and import dialog load only when Import is opened. In-app reminders are a separate lazy component.
- Fetch events and linked work for the visible period, in bounded pages; recurring masters and their exceptions are needed to calculate that period. Reminder queries only request the current user's events that have reminders.
- Fetch independent sources concurrently, cancel abandoned requests, reuse TanStack Query's in-memory cache, defer search and memoise recurrence/layout inputs. Private data is not persisted in a browser cache across accounts.
- Optimistically update ordinary event creation, edits, deletion and individual exceptions using Flow's existing layered write queue. Failed writes roll back their own changes. Failed form submissions retain the draft.
- Series splits and file imports are single database transactions, with visible pending states. Avoid optimistic multi-step writes that could leave half a series or half an import.
- Invalidate affected calendar queries after source changes. Subscribe to source-table changes while Calendar is open and coalesce notifications before refetching.
- Keep 24 hours available in time views, with a morning starting scroll position, 15-minute drag snapping and touch long-press support. Use the same modal editor for keyboard, pointer and touch workflows.

## Integrity and access

Calendar commands use security-invoker database functions and existing row-level access policies. Only the event owner edits or deletes it; project readers and invited guests can view it. A guest can change only their own RSVP. Row locks and version checks prevent a stale draft overwriting a newer edit.

Database validation checks title, finite dates, duration, timezone, links, colour, reminder bounds and exception fields. Unknown exception keys cannot override ownership or project identity. Calendar-backed plan/timeline projections stay in sync in the same transaction; direct date/deletion changes to a projection are rejected and the interface routes those actions through Calendar. Imports use owner-scoped stable UIDs, skip repeats, and roll back the whole file on failure.

## Interchange and reminders

Import `.ics` files with a preview (up to 1 MB / 250 events or series), common recurrence rules, exclusions, changed instances and relative reminders. Imports do not send invitations or copy attendees. Existing imported UIDs are skipped rather than silently overwritten. Unsupported custom timezone definitions, additional RDATE rules and range exceptions produce an explicit error.

Export the filtered visible period, or an individual occurrence, as an RFC-compatible snapshot. Include exclusive all-day ends, UTC timed values, escaped/folded text and reminder alarms. This is not a subscription feed or two-way Google/Outlook sync.

Reminders appear while Flow is open. Browser push, closed-tab notifications, email invitations and external calendar account sync are separate integrations; they are not implied by this release.

## Verification

Automated coverage includes DST boundaries, month-end/leap dates, overlapping multi-day entries, moved/deleted occurrences, exclusive ends, ICS round trips and stable import IDs; real calendar Day/Week navigation; recurring edit scopes and failed-save draft preservation; PostgreSQL row-level isolation, guest restrictions, stale versions, atomic series splits and imports, and projection integrity. Production build checks verify that page modules remain lazy-loaded. Production data is not used for synthetic event or invitation tests.

## References

- [RFC 5545 — Internet Calendaring and Scheduling](https://www.rfc-editor.org/rfc/rfc5545): event endpoints, recurrence and timezone rules.
- [FullCalendar React](https://fullcalendar.io/docs/react) and [v7 upgrade guide](https://fullcalendar.io/docs/upgrading-from-v6-js): standard calendar layouts and supported API.
- [FullCalendar time zones](https://fullcalendar.io/docs/timeZone), [selection](https://fullcalendar.io/docs/select), [drag](https://fullcalendar.io/docs/eventDrop) and [resize](https://fullcalendar.io/docs/eventResize): inclusive/exclusive interaction boundaries and rollback hooks.
- [rrule](https://github.com/jkbrzt/rrule): RFC recurrence generation and custom pattern preservation.
- [Luxon API](https://moment.github.io/luxon/api-docs/index.html): IANA-zone calculations and ambiguous offsets.
- [ICAL.js](https://github.com/kewisch/ical.js): structured iCalendar parsing.
- [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security): permissions remain database-enforced for every command.
