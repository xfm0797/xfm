# ⚡ xfm

[![npm version](https://img.shields.io/npm/v/xfmpress?style=flat-square&color=4f46e5&label=npm)](https://www.npmjs.com/package/xfmpress)
[![npm downloads](https://img.shields.io/npm/dm/xfmpress?style=flat-square)](https://www.npmjs.com/package/xfmpress)
[![node](https://img.shields.io/node/v/xfmpress?style=flat-square)](https://nodejs.org)
[![license](https://img.shields.io/npm/l/xfmpress?style=flat-square)](./LICENSE)
[![dependencies](https://img.shields.io/badge/dependencies-0-brightgreen?style=flat-square)](package.json)
[![docs](https://img.shields.io/badge/docs-xfm.loc.cc-4f46e5?style=flat-square)](https://xfm.loc.cc/)

**A zero-dependency static site generator for Node.js.** Zero runtime dependencies, multi-threaded rendering, Nunjucks-style templates, drop-in themes and plugins.

[English](./README.md) | [简体中文](./README_CN.md)

## Install & Quick Start

```bash
npm i -g xfmpress    # install globally (Node >= 18); the command is xfm
xfm create my-blog   # scaffold a site in 30 seconds
cd my-blog && xfm dev   # instant hot reload
xfm build            # production build
```

> **Package name `xfmpress`, command `xfm`** (`npm i -g xfmpress`, then call `xfm`).
> This is a **static site generator**: it compresses Markdown into plain static HTML.
> Shares the `xfm` brand with [hexo-theme-xfm](https://github.com/xfm0797/hexo-theme-xfm).
> All three install methods, permission troubleshooting and the FAQ live in **[INSTALL.md](./INSTALL.md)**.
> Plugins are **not** bundled: install what you need in the site (`npm i -D xfm-plugin-rss`) — see [Plugins](#plugins).

## Official website & documentation

The official website **[xfm.loc.cc](https://xfm.loc.cc/)** is where the documentation lives: the xfmpress
tutorials (install, CLI, configuration, content, templates, themes, plugins, deploy), a release note for
every version, and dedicated articles for each official theme and plugin. It is the reference for every
config field, hook and CLI flag. This README is the quick tour; when the two disagree, the website wins.

| Chapter | What it covers | Read it when |
| --- | --- | --- |
| [Install & upgrade](https://xfm.loc.cc/en/2026/11/21/xfmpress-install/) | three install methods, permission troubleshooting, upgrading | first time |
| [CLI](https://xfm.loc.cc/en/2026/11/21/xfmpress-cli/) | every option of `create` / `dev` / `build` / `new` / `clean` / `info` | daily use |
| [Configuration](https://xfm.loc.cc/en/2026/11/21/xfmpress-config/) | lookup order and the default of every field | tuning the site |
| [Content & Markdown](https://xfm.loc.cc/en/2026/11/21/xfmpress-content/) | front-matter, directory conventions, URL rules, extended syntax | writing |
| [Templates](https://xfm.loc.cc/en/2026/11/21/xfmpress-templates/) | variables, filters, control flow, inheritance, context | editing layouts |
| [Theme development](https://xfm.loc.cc/en/2026/11/21/xfmpress-theme/) | directory layout, layout and partial responsibilities, bundling assets | building a theme |
| [Plugins](https://xfm.loc.cc/en/2026/11/21/xfmpress-plugins/) | hook semantics, auto-loading, the official plugins, writing your own | extending |
| [Build & deploy](https://xfm.loc.cc/en/2026/11/21/xfmpress-deploy/) | incremental cache, sub-paths, GitHub Pages / Netlify / Nginx | shipping |
| [Architecture](https://xfm.loc.cc/en/series/xfmpress%20source%20notes/) | render pipeline, worker pool, cache fingerprints, reading the bench (18 source notes) | understanding internals |
| [Changelog](https://xfm.loc.cc/en/categories/changelog/) | one post per release, from v0.1.1 onward | evaluating an upgrade |

## Performance

Benchmark: 4-core Windows machine, Node 22, 1,000 Chinese documents (~5 MB of HTML output). Reproduce with `npm run bench`.

| Metric | Value |
| --- | --- |
| Full cold build (empty `dist`) | **≈5–6.5 s** (≈160–200 pages/s) |
| Repeat build (output mostly unchanged) | **≈2.8–2.9 s** (≈340 pages/s) |
| Render phase with warm cache | **1 ms** (1,001 pages) |
| Render phase, 4 workers | **≈0.5 s** (1,000 pages) |
| Dev hot rebuild of a single page | **2–7 ms** |
| Dev save of one file (300 pages, incremental parse + change queue) | **≈30–40 ms** (308/309 pages served from the parse cache) |
| Runtime footprint | plain static HTML + CSS, **zero JavaScript** |

Per-stage timing (1,000 pages):

| Stage | Time | How |
| --- | --- | --- |
| Scan & parse | ~690 ms | Parallel directory walk + parallel source reads; each file is read once |
| Hashing | ~15 ms | Reuses the already-read source text, no second IO |
| Render | ~510 ms | Worker pool reuses threads; site context is serialized once |
| Write (cold) | ~2,600 ms | `mkdir` only for files that need writing, two-phase parallel writes |
| Write (repeat build) | ~900 ms | Identical files are neither rewritten nor re-`mkdir`ed; no sweep when nothing was deleted |

Writing still dominates on Windows/NTFS: 1,000 `mkdir` calls cost ~1.1 s and flushing 1,000 pages
~1.5 s, bounded by filesystem metadata rather than by the generator. Repeat builds therefore check
content first: an identical file is neither rewritten nor given a new directory (`stat` plus one read
is ~0.8 s, under a third of the cost). Stale-output cleanup only runs `rmdir` when something was
actually deleted — it used to try 1,000 directories blindly for ~3 s, though an empty directory
cannot exist in `dist` unless a file was just removed.

Four design decisions carry the performance:

1. **Line-scanning Markdown engine**: advances line by line at block level plus a single inline regex pass, no AST. Ships CJK and English anchors, tables, task lists (with continuation lines and nesting), reference links, footnotes, syntax highlighting and `::: callout` containers.
2. **Templates compiled to functions**: Nunjucks-style syntax is compiled into plain JS functions at build time, so rendering is string concatenation; undefined variables resolve safely to `undefined`.
3. **Worker pool**: threads and template compile caches are reused for the whole run, and the site context is serialized only once. Concurrency is calibrated by *minimum work per thread* — 2–4 threads measured fastest; forcing 8 is actually slower.
4. **Incremental builds**: a page is reused from cache when `source hash + theme fingerprint` are unchanged.

> More workers is not better: spinning up a worker and cloning the context costs ~30–60 ms each,
> which eats the parallel gain on small workloads. `pickConcurrency()` calibrates from measurements
> instead of blindly matching CPU core count.

## Features

- **Themes**: `{% extend %}` / `{% block %}` template inheritance, `{% include %}` partials, `{# comments #}`, CSS-variable light/dark themes. Official themes are npm packages (`xfmpress-theme-*`); the core keeps `default`, `docs`, `butterfly` and `nav` as bundled fallbacks. `company` (enterprise product showcase) is the first npm-only theme; `enterprise` (B2B product catalog, ported from `hexo-theme-xongyi`) follows the same rule — neither is bundled into the core. `default` / `docs` / `butterfly` ship a `theme.json` capability manifest and `zh-CN` / `en` UI dictionaries under `i18n/`, read in templates through `t('key')`; all six themes declare a capability manifest.
- **Plugins**: six hooks (`extendContext` / `markdown` / `transformHtml` / `afterCollect` / `afterBuild` / `configureServer`). **Nothing is bundled with the core** — install plugins from npm like Hexo (`npm i -D xfm-plugin-rss`) and they load themselves; eighteen official ones live in [`packages/`](./packages). Plugins declare the plugin API version they target through `apiVersion` (currently 1) and the loader rejects incompatible ones; `site.helpers` provides `slugify` / `html` / `imageUrl` and friends so plugins stop copy-pasting them.
- **Content**: YAML front-matter, drafts, tag/category/series taxonomies, automatic prev/next, `weight` ordering, and relative `.md` links resolved automatically. Every term gets a real page at `/tags/<name>/`, `/categories/<name>/` and `/series/<name>/`, with encoded URLs written out as readable directories. The default theme also ships a category index (`/categories/`) and a year-grouped archive (`/archives/`), driven by the `indexes` config block and generated only when the theme provides the layout. The post sidebar table of contents highlights the section you are currently reading as you scroll.
- **Search & reading**: `xfm-plugin-search` writes `search.json` (split automatically into a manifest plus shards once the index exceeds `search.shardSize`, default 200 items, and fetched on demand by the Ctrl/⌘+K panel); code copy buttons, image zoom, reading progress and external links in new tabs are built into the themes.
- **SEO & AI friendly**: `xfm-plugin-seo` injects canonical / Open Graph / Twitter Card / JSON-LD per page; `xfm-plugin-llms` writes `llms.txt` and `llms-full.txt`; `xfm-plugin-feed-json` serves JSON Feed 1.1. `xfm-plugin-related` scores posts by tags/category/series into `page.data.related` before rendering.
- **Sub-path deploys**: `site.base` (e.g. `/blog/`) is applied once at the render exit, covering templates, Markdown links, sitemap, RSS, search index and the dev preview.
- **Developer experience**: `xfm dev` builds in memory with SSE hot reload (keeps your scroll position), hot-swaps CSS separately, lists available routes on 404, and parses incrementally through a change queue — saving one file takes about 30–40 ms.
- **Diagnostics**: `xfm doctor` checks Node version, config, output directory, `base` / `url`, theme and capability manifest, plugin API / peer versions, content, template variable lint, theme i18n dictionaries and internal dead links in one read-only pass — nothing is written to `dist`.
- **Easy to migrate**: template syntax follows Nunjucks/Liquid conventions; config supports `.mjs/.js/.json`.

## Install

```bash
npm i -g xfmpress      # then use the xfm command (Node >= 18)
# or try without installing: npx xfmpress --help
```

> The package is `xfmpress`, the command is `xfm` — install once, use anywhere.
> Full install guide, permission troubleshooting and three install methods: **[INSTALL.md](./INSTALL.md)**.

## Commands

| Command | Description |
| --- | --- |
| `xfm create [dir]` | Scaffold a site (`--template=blog\|docs`, `--title=`). Alias: `xfm init` |
| `xfm dev [dir]` | Dev server (`--port=`). Aliases: `serve`, `server`, `preview` |
| `xfm build [dir]` | Production build. `--incremental` enables cache; `--drafts` / `--no-drafts` override draft config. `--scheduled` / `--no-scheduled` include or exclude posts whose `date` is in the future. `--dev` remains a compatibility alias for `--incremental`. Aliases: `generate`, `gen` |
| `xfm new [layout] "Title"` | New content — `post` (default) / `page` / `draft`; `--dir= --slug= --layout= --draft --force`, duplicate titles auto-number |
| `xfm deploy [dir]` | Build and deploy per the `deploy` config: `type: 'git'` force-pushes `dist` as an orphan commit to a remote branch (GitHub Pages style), `type: 'local'` syncs `dist` to a local directory **outside the site** (copy changed, delete extraneous). `--no-build` deploys the existing `dist`; `--dry-run` skips the build and prints the plan only; `--message=` sets the commit message; `--force` confirms pushing to a source branch (`main` / `master` / `trunk`); `--keep` keeps extraneous files in local mode |
| `xfm clean` / `xfm info` | Clean output / show config (including the effective `deploy` target) |
| `xfm doctor [dir]` | Health check: Node version, config, output directory, `base`/`url`, theme and capability manifest, plugins (API / peer versions), content, template variable lint, theme text i18n and dead internal links. `--json` prints structured results, `--no-links` skips link scanning; read-only, exits 1 when anything is an error |

Every flag, exit code and alias: [CLI chapter](https://xfm.loc.cc/en/2026/11/21/xfmpress-cli/).

## Configuration (`xfm.config.mjs`)

> The complete field list with defaults and the config-file lookup order: **[Configuration chapter](https://xfm.loc.cc/en/2026/11/21/xfmpress-config/)**.

```js
export default {
  site: {
    title: 'XFM Notes',
    description: 'Notes on static sites and the frontend',
    lang: 'en',
    base: '/',                       // sub-path deploy, e.g. '/blog/' prefixes every link
    url: 'https://example.com',      // origin, used by sitemap/RSS
    nav: [{ title: 'Posts', url: '/' }],
    // languages: ['en', 'zh-CN'],   // i18n: hreflang + a language switcher; a single language = no extra output
  },
  theme: 'default',                  // npm theme short name / package, or a local path
  plugins: ['sitemap', 'rss'],       // optional — installed xfm-plugin-* deps load anyway
                                     // (short name → xfm-plugin-<name>; './plugins/x.js' → local file)
  seo: { image: '/og.png', twitter: '@handle' }, // used by xfm-plugin-seo
  related: { limit: 3, minScore: 2 },   // used by xfm-plugin-related
  minify: { aggressive: false },        // used by xfm-plugin-minify; folds inter-tag newlines
  search: { path: 'search.json', maxChars: 1500, shardSize: 200 }, // used by xfm-plugin-search; shards past shardSize items (0 / false disables)
  defaults: { layout: 'post.html' },
  pagination: { perPage: 9 },        // home + tag/category/series pages paginate at /page/2/...; add taxonomy:false to paginate the home only
  dataDir: 'data',                   // *.json / *.yaml / *.js under data/ → site.data; nested dirs → nested object
  // collections: { projects: { dir: 'projects', perPage: 9 } },  // custom collection → /projects/ list + detail + pagination
  indexes: {                         // category index / archive pages
    categories: { enabled: true, url: '/categories/' },
    archives: { enabled: true, url: '/archives/' },
  },                                 // generated only if the theme has the layout
  workers: 0,                        // worker count; 0 = auto-calibrated
  server: { port: 4173 },
  templates: { strict: false },      // strict templates: throw on variables missing from the context (off by default; doctor lint still warns)
};
```

## Writing (`content/`)

```markdown
---
title: Post title
date: 2026-10-28 09:00:00
tags: [nodejs, performance]
description: Summary (used by list pages and RSS)
draft: false
---
```

Create files with `xfm new`, laid out the way Hexo does it:

```bash
xfm new "Hello"               # content/posts/hello.md         → /posts/hello/
xfm new page about            # content/about.md               → /about/
xfm new draft "Half an idea"  # content/posts/half-an-idea.md  draft: true
xfm new page intro --dir=docs # content/docs/intro.md          → /docs/intro/
```

`page` writes `layout: page.html` and `type: page`: the page gets its own URL and can be put in
`site.nav`, but it stays out of the post list, RSS, related posts and search results. `draft`
adds `draft: true`, so production builds skip it until you delete the line. A single argument is
always a title — `xfm new page` creates a *post* called “page”, and `xfm new 我的 文章` keeps the
whole string.

**Scheduled publishing** — give a post a `date` (or `published`) in the future and production
builds hold it back (out of pages, RSS, sitemap and post-list counts) until that date arrives; it
stays visible in `dev` so you can preview. Build with `--scheduled` or set `buildScheduled: true`
in `xfm.config.mjs` to publish it regardless. A build reports `调度中  N 篇` when posts are held.

The starting content comes from `scaffolds/<layout>.md` in the site, so you can adjust it once and
every `xfm new` follows: placeholders are `{{ title }}`, `{{ date }}` and `{{ layout }}`. Missing
front-matter keys are filled in automatically — a scaffold with no front-matter at all still
produces a working page.

```markdown
Body supports the common GFM syntax, plus:

::: tip Callout
A highlighted box with a title.
:::

\`\`\`js
const ok = true; // built-in syntax highlighting
\`\`\`

Fence languages (aliases normalized, case-insensitive): `js / javascript / jsx / ts / tsx / java / c / cpp / csharp / go / golang / rust / rs / swift / kotlin / scala / php / python / py / bash / sh / shell / json / yaml / yml / html / xml / svg / vue / css / scss / markdown / md / text`. Unknown languages fall back to escaped plain text instead of failing.

A fence can carry a title on its first line: \`\`\`js app.js (meta such as `{1,3-5}` is ignored).
```

Beyond GFM, the engine also understands:

- **Reference links** — `[text][id]`, shorthand `[id]`, resolved from a single `[id]: https://example.com "title"` definition (removed from the output).
- **Footnotes** — `text[^1]` with `[^1]: the note`; numbered by first reference, with a back link per reference.
- **Setext headings** — `Title` followed by `====` (h1) or `----` (h2).
- **Indented code blocks** — four leading spaces or a tab. They work inside list items too: after a blank line, indented four spaces past the item's content column, or written inline as `-     code` (five spaces after the marker; the extra space is content indentation).
- **Escapes** — `\*not italic\*`, `` \`not code\` ``.
- **Loose lists** — a blank line between items (or inside one) no longer splits the list; it renders as a loose list with `<p>`-wrapped paragraphs, and indented content after the blank line stays in the same item. Indented *and* unindented (lazy) continuation lines stay in the same item; ordered lists keep their start number.

In the `docs` theme, `group: Getting Started` plus `weight: 1` builds the sidebar navigation.

### Page Bundle assets

Files in `content/` that are not pages (anything except `.md` / `.markdown` / `.html` / `.htm`) — images, PDFs, zips — are copied to the output verbatim, preserving their path relative to `content/`. Keep an asset next to the page that uses it and link it relatively:

```text
content/posts/hello/
  index.md      → /posts/hello/
  cover.png     → /posts/hello/cover.png
```

Write `![cover](./cover.png)` in `index.md`. The relative URL resolves under the page's own URL, so the same source works with any `site.base`. Loose files elsewhere under `content/` (e.g. `content/files/doc.pdf`) are copied to the same path (`/files/doc.pdf`).

- These assets go through the same output-collision check and stale-output cleanup as pages and `public/` files.
- Editing a colocated asset invalidates the cache of pages in that directory (and the leaf-named subdirectory), so incremental builds re-render them.
- In `dev` they are served directly from the source file — nothing is written to disk.
- `xfm-plugin-image-size` and `xfm-plugin-deadlinks` already recognize them: dimensions are read from `./cover.png` and relative links are not flagged as dead.

Dotfiles (names starting with `.`) are ignored.

## Data files, collections & i18n

### Global data files (`data/`)

Put `.json`, `.yaml`/`.yml`, `.js`/`.mjs` files in `data/` (configurable via `dataDir`) and read them from any template or plugin as `site.data`. Nested directories become nested objects — `data/team/members.yml` is `site.data.team.members` — and dotfiles are ignored. `.js`/`.mjs` files use their default export:

```js
// data/meta.js
export default { version: 3, live: true };   // module.exports = {...} works too (CJS)
```
```html
<p>v{{ site.data.meta.version }}</p>
```

Changing a data file invalidates every page's cache, since any template may reference `site.data`. Values are JSON-cloned before reaching templates, so functions and circular references are dropped (keeps the worker payload clone-safe).

### Auto excerpt (`page.desc`)

When a page has no `description`, xfm truncates the rendered body to ~140 characters as an `excerpt`. Templates get `page.desc` (`description || excerpt`) — use it in list cards and meta tags instead of repeating the `||` fallback. The default and docs themes already render `post.desc` in post lists and fall back to it in `<meta name="description">`.

### Custom collections

Group files under a content subdirectory into an independent section with its own list page, pagination and layout:

```js
collections: {
  projects: {
    dir: 'projects',            // subdirectory under content/ (defaults to the collection name)
    url: '/projects/',          // list page URL (defaults to /<name>/)
    layout: 'collection.html',  // list layout; both themes ship collection.html
    perPage: 9,                 // 0 = no pagination; inherits site pagination.perPage by default
    title: 'Projects',
    description: 'Things I built',
    posts: false,               // true = also include items in the default site.posts stream
  },
}
```

`content/projects/*.md` become normal detail pages (own URL + layout from front-matter/defaults), and xfm generates `/projects/` plus `/projects/page/2/…` listing them sorted by date. Items are kept out of the default post stream, RSS, prev/next and the homepage unless `posts: true`. Templates iterate `page.data.posts` on the list page, or read `site.collections.projects` (`.count`, `.items`, `.url`) anywhere.

### Multi-language (i18n)

Declare `site.languages` to enable translations:

```js
site: { lang: 'en', languages: ['en', 'zh-CN'] }
```

- A page's language is its front-matter `lang`, falling back to `site.lang`; `<html lang>` follows the page.
- **The post stream is split per language**: `site.posts` only holds the default language (`languages[0]`). Archives, tag/category/series aggregation, prev/next, RSS and JSON Feed are filtered the same way, so a translation never shows up twice in one list. Posts in other languages are grouped in `site.postsByLang[lang]`.
- Every non-default language that has posts gets its own list page at `/<lang>/` (plus `/<lang>/page/N/`), sharing the home layout and `pagination` shape. `page.lang` is set to that language, so `<html lang>`, localized nav and the language switcher all line up. A language without posts gets no page.
- Listing templates can read `postsTotal` — the number of posts in the current list (per-language on `/<lang>/`).
- Pages sharing a `translationKey` (front-matter) are translations of each other and receive `page.translations` — `[{ lang, url, title }]`.
- With `xfm-plugin-seo`, each page gets `<link rel="alternate" hreflang="…">` for every translation plus `x-default`, and `og:locale:alternate` entries. **A single-language site outputs none of this**, so existing pages stay byte-identical.
- The default and docs themes include a `lang-switcher.html` partial in the nav (hidden when a page has no translations; on a multilingual site the home page gets a synthetic translation table pointing at each `/<lang>/`, so `/` and `/en/` switch directly).
- Localize the nav by giving an item a `translations` map: `{ title: 'About', url: '/about/', translations: { 'zh-CN': { title: '关于', url: '/about-zh/' } } }` — the engine serves the entry matching the current page's language.
- `xfm-plugin-related` only recommends posts in the same language.
- `site.languages` and `site.defaultLang` are available in every template.

**Theme text i18n**: a theme can ship its own UI strings in `i18n/<lang>.json` (nested JSON) and read them with `t('nav.search')` in templates, or with placeholders via `t('unit.minutes', { n: 3 })`. The dictionary is picked per page language: exact match → case / underscore normalized → primary language prefix (`zh` matches `zh-CN`) → `zh-CN` → `en`; a missing key falls back to `zh-CN` / `en`, and finally returns the key itself so untranslated strings stand out. Prefix keys such as `t('ui')` return the whole flattened group, which themes inject as `window.__XFM_I18N__` for client scripts (search panel, copy button). `default` / `docs` / `butterfly` ship `zh-CN` and `en` dictionaries; the i18n check in `xfm doctor` verifies every key referenced by templates exists in all dictionaries.

## Hook semantics

| Hook | Arguments | Return value |
| --- | --- | --- |
| `extendContext(ctx)` | Site context | Replaces the context (merged into `site.*`) |
| `markdown(src, page)` | Current source | Replaces the source |
| `transformHtml(html, ctx)` | Current HTML | Replaces the HTML |
| `afterBuild(site)` | Site instance (`site.documents[].html` is **body** HTML, without layout) | Returned `[{path, contents}]` are written out |
| `afterCollect(site)` | all pages collected (incl. taxonomy / pagination) | ignored; write cross-page data into `page.data` |
| `configureServer(server)` / `finish(site)` | Site / server | Ignored |

## Plugins

**The core ships no plugins.** `npm i -g xfmpress` installs the generator and the bundled fallback themes;
everything else is an npm package you opt into, the same way Hexo does it:

```bash
npm i -D xfm-plugin-sitemap xfm-plugin-rss xfm-plugin-search
```

Any `xfm-plugin-*` entry in your site's `package.json` is loaded automatically — there is
nothing to configure. Restart `xfm dev` after installing, since plugins are resolved at startup.

Prefer to be explicit (to pin the load order, or to mix in a local file):

```js
// xfm.config.mjs
export default {
  plugins: ['sitemap', 'rss', './plugins/my-plugin.js'],
};
```

A short name resolves to `xfm-plugin-<name>`, a path points at a file inside your site.
A plugin that is referenced but not installed fails loudly, with the exact `npm i` command.

### Official plugins

The plugin manual — hook semantics, load order, every option, and a full authoring guide — is the **[Plugins chapter](https://xfm.loc.cc/en/2026/11/21/xfmpress-plugins/)**.

**Site output** — feeds, indexes and files crawlers read:

| Package | What it writes | Options |
| --- | --- | --- |
| [`xfm-plugin-sitemap`](./packages/sitemap) | `sitemap.xml`, `robots.txt` | — (`site.url` makes `<loc>` absolute) |
| [`xfm-plugin-rss`](./packages/rss) | `feed.xml` (RSS 2.0, full bodies) | `site.rss.limit` |
| [`xfm-plugin-feed-json`](./packages/feed-json) | `feed.json` (JSON Feed 1.1) | `feedJson.path`, `feedJson.limit` |
| [`xfm-plugin-llms`](./packages/llms) | `llms.txt`, `llms-full.txt` | `llms.full`, `llms.maxItems` |
| [`xfm-plugin-search`](./packages/search) | `search.json` + Ctrl/⌘+K panel | `search.path`, `search.maxChars`, `search.hint` |
| [`xfm-plugin-pwa`](./packages/pwa) | `manifest.webmanifest`, `sw.js`, `offline.html`, `icon.svg` | `pwa.themeColor`, `pwa.icons`, `pwa.offline` |
| [`xfm-plugin-redirect`](./packages/redirect) | one redirect page per alias | `redirects`, front-matter `redirect_from` |
| [`xfm-plugin-reading-stats`](./packages/reading-stats) | `stats.json`, `site.stats` | — |

**Page enhancements** — markup added to pages you already build:

| Package | What it does | Options |
| --- | --- | --- |
| [`xfm-plugin-seo`](./packages/seo) | canonical, Open Graph, Twitter Card, JSON-LD | `seo.image`, `seo.twitter`, `seo.jsonLd` |
| [`xfm-plugin-related`](./packages/related) | related posts → `page.data.related` | `related.limit`, `related.minScore` |
| [`xfm-plugin-math`](./packages/math) | KaTeX formulas rendered at build time — no client JS | `math.css`, `math.path`, `math.macros`, `math.fonts` |
| [`xfm-plugin-mermaid`](./packages/mermaid) | mermaid fenced blocks → SVG diagrams in the browser | `mermaid.mode`, `mermaid.theme`, `mermaid.securityLevel` |
| [`xfm-plugin-minify`](./packages/minify) | smaller HTML (production only) | `minify.enabled`, `minify.aggressive` |
| [`xfm-plugin-image-size`](./packages/image-size) | `width`/`height` on `&lt;img&gt;`, read from the file header | `imageSize.publicDir`, `imageSize.lazy` |
| [`xfm-plugin-deadlinks`](./packages/deadlinks) | lists internal links that point nowhere | `deadlinks.strict`, `deadlinks.ignore` |
| [`xfm-plugin-comments`](./packages/comments) | comments from giscus / beaudar / utterances / Disqus / Waline / Twikoo / Valine / Gitalk / Artalk / Cusdis | `comments.provider`, `comments.repo`, `comments.serverURL`, … |
| [`xfm-plugin-analytics`](./packages/analytics) | Umami / Plausible / GA / Baidu / custom | `analytics.provider`, … |
| [`xfm-plugin-share`](./packages/share) | share bar — weibo / wechat / qq / X / telegram / copy-link and more, zero external requests | `share.networks`, `share.title`, `share.dev` |

**Upgrading from `xfm-plugin-giscus`?** That package is deprecated on npm — `xfm-plugin-comments`
replaces it. The config key is still `comments`, so an existing `provider: 'giscus'` block keeps
working; only the install line changes.

Every package has its own README with install, options and output.

`related` scores posts by shared tags (3), category (2) and series (3) and hands the result to
the template as `page.data.related` before rendering, so the worker pool stays active. Both
themes render a related block whenever the key exists. `seo` never duplicates a canonical /
`og:*` tag that your template already writes. `minify` leaves `<pre>`, `<code>`, `<textarea>`,
`<script>` and `<style>` untouched and is skipped entirely in dev.

`image-size` reads PNG / JPEG / GIF / WebP / SVG headers, so the browser can reserve space
before the image arrives — no layout jump, no extra dependency. `deadlinks` checks every
internal `href`/`src` against the real output set after the build and prints what is broken
(never fetches external URLs). `redirect` writes a `meta refresh` + `location.replace` page at
each old address, so moved posts keep their inbound links. `pwa` makes the site installable
and readable offline; `comments` and `analytics` are opt-in because they load a third-party
script — both are skipped in `xfm dev` unless you set `dev: true`.

### Per-page switches (front-matter)

| Front-matter | Effect |
| --- | --- |
| `sitemap: false` | keep the page out of `sitemap.xml` |
| `rss: false` | keep the page out of `feed.xml` and `feed.json` |
| `search: false` | keep the page out of the search index |
| `llms: false` | keep the page out of `llms.txt` |
| `related: false` / `related: [url, ...]` | disable recommendations / pin a manual list |
| `seo: false`, `noindex: true`, `image`, `canonical` | SEO plugin behaviour |
| `pwa: false` | skip the manifest link on that page |
| `comments: false` | no comment widget on that page |
| `analytics: false` | no analytics on that page |
| `imageSize: false` | leave `&lt;img&gt;` untouched |

The themes only test `site.search` and `page.data.related`, so uninstalling those two plugins
degrades gracefully instead of breaking the build.

## Writing a plugin

A plugin is a module exporting `(site) => ({ name, apiVersion: 1, ...hooks })`. `apiVersion` states the plugin API version it targets (the core's `API_VERSION` is 1; omitted means 1, and incompatible plugins are rejected with a clear message). Publish it as `xfm-plugin-<name>` and install it like any dependency, or drop it into `plugins/` inside the site. `site.helpers` exposes the URL, text and safe-HTML utilities the official plugins use — `normalizeBase` / `withBase` / `absoluteUrl` / `applyBase` / `imageUrl` (idempotent with `base`) / `plainText` / `markdownPlain` / `escapeHtml` / `html` (tagged template that escapes interpolations) / `slugify` / `localDay` — so a plugin never has to reach into the generator internals:

```js
// plugins/reading-index.js — loaded automatically from plugins/
module.exports = (site) => {
  const { plainText, absoluteUrl } = site.helpers;
  return {
    name: 'reading-index',
    apiVersion: 1,
    afterBuild(site) {
      const index = site.documents.map((d) => ({
        title: d.title,
        url: absoluteUrl(site.config.site, d.url),
        text: plainText(d.html).slice(0, 800),
      }));
      return [{ path: 'index.json', contents: JSON.stringify(index) }];
    },
  };
};
```

## Theme structure

> Layout and partial responsibilities, asset bundling and a step-by-step theme walkthrough: **[Theme development](https://xfm.loc.cc/en/2026/11/21/xfmpress-theme/)**.

### Installing themes

Themes are published as npm packages, just like plugins. Install the one you need and use its
short name in the config — the installed package takes priority over the copy bundled in the core:

```bash
npm i -D xfmpress-theme-nav
```

```js
export default { theme: 'nav' };
```

Available: `xfmpress-theme-default`, `xfmpress-theme-docs`, `xfmpress-theme-butterfly`,
`xfmpress-theme-nav`, `xfmpress-theme-company` (enterprise product showcase, npm-only),
`xfmpress-theme-enterprise` (B2B product catalog, npm-only). Existing configs using `theme: 'themes/default'` or a local directory
keep working. New themes ship on npm only — they are no longer bundled into the core.

```
themes/my-theme/
├── layouts/        # base.html (skeleton), index/post/page.html (extend base)
├── partials/       # reusable fragments (toc, cards, ...)
├── assets/         # style.css and friends, copied to /assets/ on build
├── i18n/           # optional: <lang>.json UI dictionaries, read via {{ t('key') }}
└── theme.json      # optional: capability manifest and layout map (capabilities / layouts)
```

Template context: `site.*` (site config and aggregated data), `page.*` (current page metadata), `content` (body HTML), `headings` (table of contents), `t(key, vars)` (theme text). Optional layouts `taxonomy.html`, `categories.html` and `archives.html` opt a theme into taxonomy, category-index and archive pages — if a layout is missing, the corresponding pages are simply not generated.

**Theme capability manifest (`theme.json`)**: declares what the theme supports so the engine and `xfm doctor` no longer have to guess by grepping template sources:

```json
{
  "name": "my-theme",
  "capabilities": { "listing": true, "taxonomy": true, "archives": true, "toc": true, "search": true, "darkMode": true, "i18n": ["zh-CN", "en"] },
  "layouts": { "index": "index.html", "post": "post.html", "page": "page.html" }
}
```

Themes without `theme.json` keep the old source-probing behaviour.

**Strict templates & lint**: undefined variables render as empty by default. Set `templates: { strict: true }` and a template that references a root variable missing from the context throws instead (with template name and variable name, on both the main thread and the worker path). `xfm doctor` statically scans layouts and partials and warns about undefined root variables whether strict is on or not (`set` / `for` / `loop` and function parameters are never flagged).

## Project layout

```
xfm/
├── bin/xfm.js         # CLI (build/dev/new/create/clean/info/doctor/deploy)
├── lib/engine/         # markdown / template / render / frontmatter / theme / plugins / site / worker / server / config
├── lib/cli/scaffold.js # create scaffolding
├── lib/cli/doctor.js   # xfm doctor health check
├── packages/           # official plugins, published separately as xfm-plugin-*
├── themes/default/     # blog theme (light/dark)
├── themes/butterfly/   # blog theme styled after hexo-theme-butterfly
├── themes/docs/        # docs theme (sidebar navigation)
├── themes/nav/         # link directory theme (search, favicons, OG cards, submit page)
├── themes/company/     # enterprise product showcase theme (npm-only, not in core pack)
├── themes/enterprise/  # B2B product catalog theme (npm-only, ported from hexo-theme-xongyi)
├── examples/blog/      # buildable blog example
├── examples/nav/       # buildable navigation example
├── examples/company/   # buildable enterprise showcase example
├── examples/enterprise/# buildable B2B product catalog example
├── bench/bench.js      # benchmark (per-stage timings)
└── test/run.js         # 227 tests (zero dependencies)
```

## Deployment

> Recipes for GitHub Pages, Netlify, Vercel, Nginx and object storage: **[Build & deploy](https://xfm.loc.cc/en/2026/11/21/xfmpress-deploy/)**.

`xfm build` emits plain static files in `dist/` — Nginx, object storage, Vercel, Netlify and GitHub Pages all work without a runtime.

This repository ships a ready-made GitHub Pages pipeline: `.github/workflows/pages.yml` runs the test suite, builds `examples/blog` and deploys the artifact on every push to `main` that touches the site, the engine or the themes. To turn it on, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions** once.

> **Project pages need a path prefix.** Page URLs are root-absolute (`/posts/x/`); the workflow injects `SITE_BASE=/<repo>/` and the engine's `site.base` support prefixes every link, `sitemap.xml` and `search.json` at build time. Fork it, set the same variable, and the same pipeline deploys your own copy.

## Local development

```bash
npm test               # 227 tests
npm run bench          # 1,000-page benchmark (per-stage timings)
npm run build:example  # build the example site
npm run dev            # dev-server the example site
```

MIT License
