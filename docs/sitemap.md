# Google XML sitemap

The production sitemap is available at <https://flow.alishus.com/sitemap.xml>.
The root <https://flow.alishus.com/robots.txt> advertises it to search engines.

`npm run build` generates `apps/web/dist/sitemap.xml` after Vite builds the site.
The generator at `apps/web/scripts/generate-sitemap.mjs` includes 12 public pages
and every guide in `apps/web/src/data/support-index.json` (currently 34 guides).
Adding or removing a help guide updates the sitemap on the next deployment.
When adding another permanent public page, update the generator's `publicPaths`.

Only the preferred HTTPS URLs on `flow.alishus.com` are listed. Sign-in, private
app pages, saved items, search/filter variants, demo content and the duplicate
authenticated help URLs are excluded. Individual community posts, profiles,
listings and events are discovered through public links; they are not snapshotted
from the database into this build-time sitemap. Private data is never queried.
Sitemap exclusion and robots.txt are not access controls or noindex directives;
existing authentication and database access rules continue to protect private data.

The sitemap uses UTF-8 XML with the sitemap namespace and absolute, unique URLs.
It intentionally omits `lastmod` because build dates do not represent content
changes, and omits `priority` and `changefreq`, which Google ignores. The build
fails on invalid or duplicate guide slugs or sitemap size-limit violations.

To submit it in Google Search Console, select the property covering
`https://flow.alishus.com/`, open **Sitemaps**, and submit
`https://flow.alishus.com/sitemap.xml` (or `sitemap.xml` if the domain is already
prefilled). This requires a verified Search Console property. Publishing the
sitemap and robots.txt does not claim that it has been submitted in Search
Console or that Google has indexed the pages.

Validate production with an unauthenticated GET: sitemap.xml must return HTTP 200
and XML rather than the app's HTML fallback; robots.txt must return HTTP 200,
plain text and the matching Sitemap URL. Sitemap pages remain rendered by the
existing JavaScript app. No server rendering, ranking guarantees or changes to
public visibility are introduced by this sitemap.

References:

- [Google: Build and submit a sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap)
- [Google: What is a sitemap?](https://developers.google.com/search/docs/crawling-indexing/sitemaps/overview)
- [Google: robots.txt specification](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec)
