# Themes

Mono Dark is the default for a new browser, invalid saved choices and the page before sign-in. It uses Mono's typography, layout and square controls with a charcoal canvas, darker panels and light text. Existing saved theme choices are retained.

Choose a theme in the **Theme** selector in the sidebar/menu, or **Appearance** on the public site. No account is needed to switch. Browser preferences apply before the stylesheet and React load, so a dark refresh does not briefly show a white page. Signed-in choices save to the account; signing out retains the last device theme. An existing stored Mono choice remains Mono: older releases did not distinguish automatically stored defaults from deliberate selections, so this update does not overwrite stored preferences.

The theme covers public posts, marketplace, projects, financial tables, timeline, calendar, dialogs, menus and rich-text editing. Photos, receipts, videos and user-selected event colours are not inverted. Semantic error and status colours remain readable. The logo alone receives a dark-surface treatment.

Theme names and the default are defined in `apps/web/src/lib/themes.ts`; the small pre-paint allowlist in `apps/web/index.html` is checked by the persistence tests. UI colours live in `packages/ui/src/theme.css`. Use surface, ink, border and on-accent tokens for UI, reserving literal white for text/handles over deliberately coloured media. The account preference RPC allowlist includes `mono-dark`.

No system-theme auto-switching is enabled: Mono Dark stays the default even when the device uses light mode, unless the person chooses a different theme. No new service or background polling is needed.
