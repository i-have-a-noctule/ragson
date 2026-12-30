# site

The public site of Ragson: the landing page at `/`. It is an [Astro](https://astro.build) project with [Starlight](https://starlight.astro.build) for the documentation. It builds as static files for Cloudflare Pages.

The landing is option 7, "The pipeline", and its hero is a duel of two contenders on the question bars of an experiment (`src/landing/sections/duel.js`). It follows the root `DESIGN.md` tokens and the icon rules of the root `ICONS.md`.

## Layout

| Path | Holds |
| --- | --- |
| `src/pages/index.astro` | The landing page: the hero, the stage rail, What you get, then one section for each stage |
| `src/landing/` | The sections with a scene. `sections/<name>.js` exports `markup()`, which the page renders on the server, and `mount(k)`, which starts it in the browser; `<name>.css` beside it applies only inside that section. `kit.js` and `kit.css` hold what they share |
| `src/landing/results/` | The results of the sample experiment, which See results opens in the run window: the eight tabs, the Compare answers drawer and the audit of one answer, with the markup of `apps/console/src/features/experiments/ui`. They load on the first click. `console.css` is generated: after a change to the results of the console or to this folder, run `node apps/site/scripts/copy-console-css.mjs` |
| `src/content/docs/` | The documentation pages (Markdown). `running-locally/` holds the admin account and the upgrade notes. No page may be `index.md`, because the landing owns `/` |
| `src/icons/` | The Ragson icons of the site (`icon-drawings.ts`) and their SVG renderer |
| `src/data/sample.ts` | The one sample experiment that the whole page shows, and the lists of product facts (embedding models, rerankers, architectures, metrics) |
| `src/data/sample-questions.ts`, `src/data/sample-results.ts` | The 40 questions of the sample experiment, and the runs that every tab of its results counts from |
| `src/data/logos.ts` | The vendor marks (providers, stores, agent hosts) and their tone |
| `src/scripts/landing.js` | The nav, the provider rows and the reveal on scroll; it starts the sections of `src/landing/` |
| `src/styles/landing.css` | The hero, the rail and the shared landing styles; `docs.css` themes Starlight with the same tokens |
| `public/logos/` | Official vendor SVGs, copied from `apps/console/public/logos`. The mark of the Model Context Protocol (`mcp.svg`) is not in the console: it comes from Simple Icons |
| `public/brand/`, `public/img/` | Ragson brand files and the marble renders. The icons and `favicon.ico` are copies of `apps/console/public/brand/icons/` |
| `public/brand/og-image.png` | The 1200 x 630 link preview of every page: the logo, the hero title and the hero lede over `img/hats-duel.webp`. Change it when the hero changes |
| `public/robots.txt`, `public/site.webmanifest` | The crawler rules (they name the sitemap) and the web app manifest |

## Search engines

`site` in `astro.config.mjs` is `https://ragson.dev`. With it, the build writes the canonical URL of each page and `sitemap-index.xml` (Starlight adds the sitemap integration). The landing sets its own head: title, description, Open Graph and Twitter card tags, and JSON-LD (`WebSite` and `SoftwareApplication`). The docs pages take the same social image from the `head` option of Starlight. If the domain changes, change `site` and the `Sitemap` line of `robots.txt`.

## Commands

Astro 7 needs Node 22.23.4 or later. Run from the repository root:

```bash
pnpm --filter site dev       # http://localhost:4321
pnpm --filter site build     # static files in apps/site/dist
pnpm --filter site preview
```

## Deploy on Cloudflare Pages

Create a Pages project connected to the repository with these settings:

| Setting | Value |
| --- | --- |
| Root directory | `/` (the repository root, so pnpm sees the workspace) |
| Build command | `pnpm install --frozen-lockfile && pnpm --filter site build` |
| Build output directory | `apps/site/dist` |
| Environment variable | `NODE_VERSION=22.23.4` or later |

The site is static, so it needs no adapter.
