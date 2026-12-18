# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Versioning note: patches roll from `0.4.0` up to `0.4.99`, then the minor bumps
to `0.5.0`; the cycle repeats (`0.5.1` … `0.5.99` → `0.6.0`).

## [Unreleased]

### Changed

- **Official website and documentation unified at [xfm.loc.cc](https://xfm.loc.cc/)** — the old manual host
  `doc.lovou.pw/docs/xfmpress/` is gone. `package.json` `homepage`, the `docs` badge and chapter table in
  `README.md` / `README_CN.md`, the manual links in `INSTALL.md` / `INSTALL_CN.md`, and the README generated
  by `xfm create` now all point to the website; chapter links target the corresponding tutorial posts (English
  README uses the `/en/` versions).

## [0.4.27] - 2026-12-18

### Added

- **`xfm doctor` health check**: one read-only command that inspects the Node version, config,
  output directory, `site.base` / `site.url` pairing, theme resolution and capability manifest,
  plugin loading / API version / `peerDependencies`, content directory, template variable lint,
  theme text dictionaries and internal dead links. `--json` prints structured results (for CI),
  `--no-links` skips the render + link pass, and the exit code is 1 when any check is an error
  (warnings do not fail). Nothing is written to `dist/` or `.xfm/`. `runDoctor` and `satisfies`
  are exported from the programmatic API; the dead-link scanner shares the plugin's rules and
  honours `deadlinks.ignore`.
- **Theme capability manifest (`theme.json`)**: themes can declare `capabilities` (listing,
  langListing, taxonomy, categories, archives, collections, toc, search, darkMode, i18n) and a
  `layouts` map instead of the engine probing template sources. `Theme#capability(name)` and
  `Theme#has(name)` expose the manifest; `_layoutUsesPosts()` prefers it, and themes without a
  manifest keep the old probing behaviour. All six built-in themes ship `theme.json`.
- **Template strict mode and undefined-variable lint**: `templates: { strict: true }` makes a
  template throw `TemplateError` when it reads a root variable missing from the context (both on
  the main thread and in the worker pool). `lintTemplate(source, name, { known })` and
  `Theme#lint(known)` statically report undefined root variables without executing anything —
  property accesses, object-literal keys, function parameters, `set` / `for` / `loop` bindings,
  `{# comments #}` and `{% raw %}` blocks are ignored. `xfm doctor` runs the lint as a warning.
- **Versioned plugin API and richer `site.helpers`**: plugins declare `apiVersion` (the core
  exports `API_VERSION = 1`); incompatible or non-integer versions are rejected at load time with
  a clear message, and every official plugin now declares `apiVersion: 1`. `site.helpers` gains
  `slugify(text, fallback)`, `html` (a tagged template that escapes interpolated values, plus
  `html.safe()` and `html.escape()`) and `localDay(date)`, so plugins stop copying their own
  `esc` / slug helpers. The official packages reuse them.
- **Theme text i18n**: a theme can ship `i18n/<lang>.json` dictionaries (nested JSON, flattened to
  dotted keys) and read them with `t('key', vars)` in templates — `{n}`-style placeholders are
  interpolated, prefix keys such as `t('ui')` return the whole flattened group, and a missing key
  falls back through exact match → case/underscore normalization → primary language prefix
  (`zh` → `zh-CN`) → `zh-CN` → `en`, finally returning the key itself. The current page language
  selects the dictionary (main thread and worker alike). `default`, `docs` and `butterfly` now
  ship `zh-CN` / `en` dictionaries and their UI strings (pager, TOC, footer, empty states, search
  panel, copy button) were moved to `t()`; each base layout injects `window.__XFM_I18N__` for
  client scripts. `xfm doctor` checks that every key referenced by templates exists in all
  declared dictionaries, and `theme.json` of the three themes declares `i18n`.
- **Search index sharding**: `xfm-plugin-search` accepts `search.shardSize` (default 200; `0` /
  `false` disables). When the index exceeds the threshold, `search.json` becomes a manifest
  (`{ version: 2, generated, count, shardSize, shards }`) and items move into `search-0.json`,
  `search-1.json`, … next to the index path. Small sites keep the single-file
  `{ version: 1, count, items }` format, so older search panels keep working. The theme search
  panel (`assets/search.js`) fetches shards in order and shows load progress.
  **`xfm-plugin-search` 0.4.4**.

### Changed

- **Dev editing is incremental**: `xfm dev` now caches parsed Markdown by content hash and runs
  rebuilds through a coalescing change queue, so saving one file on a 300-page site completes in
  about 30–40 ms (308 of 309 pages served from the parse cache; `bench/bench.js` reports the
  number as "dev single-file save"). The production build path is unchanged.
- **`applyBase()` once**: theme templates now write root-absolute URLs without a base prefix in
  the source; the render exit applies `site.base` uniformly.
- **Theme packages** `xfmpress-theme-default`, `xfmpress-theme-docs` and
  `xfmpress-theme-butterfly` 0.4.27 include their `i18n/` dictionaries in the npm `files` list and
  require `xfmpress >= 0.4.27`. The `nav`, `company` and `enterprise` themes drive their copy from
  `site.*` / `data/*.json` and do not declare an `i18n` capability yet.

### Fixed

- **`xfm-plugin-seo` no longer double-prefixes the default share image**: `site.helpers.imageUrl`
  is now idempotent with respect to `site.base` (a path already starting with the base is not
  prefixed twice), and the SEO plugin computes the fallback image in one pass.

## [0.4.26] - 2026-12-18

### Added

- **New `xfmpress-theme-company` theme** (npm-only): an enterprise product showcase theme with a
  deep-blue hero and CSS-only product preview, product matrix, capability cards, animated metrics,
  solutions, customer cases, news, CTA panel and a lead/contact form. Driven by `site.*` config or
  `data/*.json`; ships a favicon family, OG card, cover and screenshot. See `themes/company/README.md`
  and the buildable `examples/company/` site. The core npm package excludes this theme via
  `files: ["!themes/company"]`, so it must be installed with `npm i -D xfmpress-theme-company`.
- **New `xfmpress-theme-enterprise` theme** (npm-only): a B2B product catalog theme ported from
  the Hexo theme `hexo-theme-xongyi`, keeping the same design language — topbar, dropdown
  navigation, hero search, category and product card grids, news/inquiry sidebar, trust strip,
  CTA and a dark four-column footer. Category names, descriptions and icon keys are driven by
  `site.*` config; the search page consumes `xfm-plugin-search`'s `search.json`. Ships a favicon
  family, OG card, cover and screenshot, plus the buildable `examples/enterprise/` site.
  Excluded from the core pack with `files: ["!themes/enterprise"]`.

### Security

- **Template expressions can no longer reach the Node.js runtime**: the global allow-list in
  `lib/engine/template.js` now contains only pure ECMAScript data built-ins. `process`, `require`,
  `Function`, `globalThis`, `global`, `Buffer`, `eval`, timers and `fetch` used to be reachable
  from `{{ … }}` (an npm-installed theme could read environment variables or run arbitrary code
  at build time); they are now rejected at compile time with a `TemplateError`. `constructor`,
  `__proto__` and `prototype` are rejected the same way, in expressions and string literals
  alike, closing the `({}).constructor.constructor("return process")()` escape.
- **Markdown fence language names can no longer break out of the `class` attribute**:
  characters outside `[a-z0-9_+#.-]` are stripped before the name is written into
  `<pre class="language-…">`.

### Fixed

- **Deterministic RSS and search output**: `feed.xml`'s `<lastBuildDate>` and `search.json`'s
  `generated` no longer call `new Date()`; they use `SOURCE_DATE_EPOCH` when set, otherwise the
  latest `updated`/`date` across the site (RSS omits the element when no dated content exists).
  Unchanged builds now leave both files untouched (`stats.written === 0`) and outputs are
  reproducible. **`xfm-plugin-rss` 0.4.4**, **`xfm-plugin-search` 0.4.3** — the RSS plugin also
  accepts `rss: { limit }` at the top level, matching other plugins, while `site.rss.limit`
  keeps working.
- **`applyBase()` now covers `srcset`, `data-src`, `data-srcset`, `data-bg` and inline style
  `url(/…)`**: previously only `href`/`src`/`poster`/`action` were prefixed, so responsive images
  and lazily-loaded assets broke under a non-`/` `site.base`. Prefixing is idempotent (a path that
  already carries the base is left alone) and `//cdn` URLs are still skipped.
- **Dev server no longer drops edits made during a rebuild**: `rebuild()` now tracks a dirty flag
  and queues a follow-up pass when a change arrives while a build is in flight (builds are
  commonly longer than the 40 ms debounce window); the returned promise resolves after the pass
  that includes the caller's change.

## [0.4.25] - 2026-12-17

### Changed

- **Themes are now separate npm packages**: `xfmpress-theme-default`, `xfmpress-theme-docs`,
  `xfmpress-theme-butterfly` and `xfmpress-theme-nav`. Install one with
  `npm i -D xfmpress-theme-<name>` and use the short name in `theme:`. An installed package
  takes priority over the copy bundled in the core, so existing sites keep working without
  installing anything; new themes will ship on npm only.
- The dev server also watches installed `xfmpress-theme-*` packages, so editing a theme
  package's templates or CSS triggers live reload.

## [0.4.24] - 2026-12-06

### Added

- **New built-in `nav` theme**: a fresh link-directory theme with gradient hero, instant
  search, category filters, random pick, light/dark mode, a full favicon family
  (SVG / ICO / PNG / apple-touch-icon), a 1200×630 default OG image, complete OG and
  Twitter Card tags, and a `/submit/` page with a form (form service or mailto fallback)
  plus a comments-based guestbook. See `themes/nav/README.md` and `examples/nav/`.
- **Comments plugin supports standalone pages**: front-matter `comments: true` explicitly
  mounts the guestbook on a `type: page` page (used by the nav theme's submit page).
- **`xfm-plugin-comments` 0.4.18** — ships the standalone-page guestbook support.

## [0.4.23] - 2026-12-06

### Fixed

- **Worker and cached renders now expose the same TOC data as the main thread**: worker
  results carry `headings` and the incremental cache stores `tocData`, so `transformHtml`
  plugins and `page.toc` no longer receive an empty heading list on large or cached builds.
- **Markdown links reject dangerous protocols**: `javascript:`, `data:`, `vbscript:` and
  `file:` URLs (including reference-style links and images) are replaced with `#`.
  Inline raster images via `data:image/...` remain supported.

## [0.4.22] - 2026-12-06

### Fixed

- **`xfm clean` can no longer delete source files**: an `outDir` pointing at the site root,
  one of its ancestors, the filesystem root, the home directory or `.xfm/` is rejected
  before anything is removed. The same check now guards `build` output as well.
- **Output paths can no longer escape `dist/`**: front-matter `url` / `permalink` / `slug`
  containing `..` (including `%2e%2e`) is rejected during collection, and every write
  target — pages, assets and plugin `extraFiles` — goes through a shared `safeJoin()`
  boundary check.
- **Front-matter block scalars no longer swallow following keys**: `description: |` with a
  leading blank line used to pick indent 0 and absorb the next `date:` / `tags:` key;
  the base indent now comes from the first non-empty line.
- **Template inheritance no longer mangles dollar-sign replacement tokens in blocks**:
  `{% block %}` overrides are applied with a replacement callback, so `$&`, `$1` and
  backtick sequences inside content are no longer expanded by the regex engine.

## [0.4.21] - 2026-12-06

### Fixed

- **`git commit` fallback no longer swallows real errors**: the fallback commit identity was
  previously retried for *every* commit failure, hiding pre-commit hook failures, disk-full
  errors and other genuine problems behind a second (also failing) commit. It now retries
  only when git's stderr actually reports a missing `user.name` / `user.email` identity.
- **`syncLocal` no longer loads whole large files into memory**: files above 1 MB are now
  compared in 64 KB streaming chunks instead of `readFile()`-ing both sides into buffers.
  Memory use is constant regardless of file size, and the first differing chunk short-circuits.
- **Concurrent deploys are blocked**: a `.xfm/deploy.lock` file lock (with stale-pid cleanup)
  ensures only one deploy runs per site at a time, so two simultaneous runs can no longer
  delete each other's temp repo or clobber the same destination.

### Added

- **`xfm info` now shows the effective `deploy` target** — `git → repo#branch`,
  `local → /absolute/path` (with a keep-files marker), or "未配置" — so config mistakes can
  be diagnosed without opening `xfm.config.mjs`.
- Four regression tests covering the above (195 tests total).

## [0.4.20] - 2026-12-06

### Fixed

- **`xfm deploy` safety guards** — local deployment would delete everything in `dest` that
  wasn't in `dist`, so a typo such as `dest: '.'` could wipe the site's own source and
  content (99 files in the smoke test). `dest` is now rejected when it points at the site
  root, any ancestor or descendant of it, the filesystem root, or the user home directory;
  the error message explains where to point instead. `outDir` is likewise rejected if it
  resolves to the site root or into `.xfm/` (the latter could make git deployment copy its
  own temp repo recursively). Git deployment now refuses to force-push `main` / `master` /
  `trunk` without an explicit `--force`, and refuses a local `repo` pointing at the site
  itself. Finally, `--dry-run` now skips the build as documented — previously it still
  rewrote `dist` and the incremental cache while claiming "no changes were made".

### Added

- `--force` flag for `xfm deploy` to confirm pushing to a source branch.
- Five regression tests for the guards above (191 tests total).

## [0.4.19] - 2026-11-29

### Added

- **`xfm deploy` command** — build and publish in one step, zero dependencies, driven by a
  new `deploy` config block. Two target types: `type: 'git'` (with `repo` and optional
  `branch`, default `gh-pages`) copies `dist` into a temp repo under `.xfm/deploy`, makes an
  orphan commit containing only the built files, and force-pushes it to the remote branch
  (classic GitHub Pages project-site flow; commit identity falls back automatically on
  machines without `git user.name/email` configured); `type: 'local'` (with `dest`) syncs
  `dist` to a local directory — changed files are rewritten, extraneous files deleted, and
  empty directories pruned. Shared flags: `--dry-run` prints the plan without touching
  anything, `--no-build` deploys the existing `dist` as-is, `--message=` overrides the git
  commit message, and `--keep` preserves extraneous files in local mode. Validation errors
  point at the exact config to add; a `dest` inside `outDir` is rejected.

## [0.4.18] - 2026-11-22

### Added

- **`xfm-plugin-share`** (first release, 0.4.18) — a share bar at the end of every post,
  twelve targets behind one `share.networks` list: `weibo`, `wechat`, `qq`, `qzone`,
  `twitter`, `facebook`, `linkedin`, `telegram`, `whatsapp`, `reddit`, `email`, `copy`
  (aliases `x` → `twitter`, `mail` → `email`). Zero dependencies and zero external requests:
  outbound links are plain `<a>` tags, and copy-type buttons (`copy`, `wechat`) use a small
  inline script — clipboard API with an `execCommand` fallback plus a toast — embedding the
  page URL in `data-share-url` at build time. Mounts only on posts (front-matter `share: false`
  opts a page out; a template's `<div data-xfm-share></div>` overrides placement and the plugin
  only appends the script). Share links need `site.url` for a full address; the plugin still
  renders without it but logs one reminder per build. The core itself has no code changes in
  this release.

## [0.4.17] - 2026-11-21

### Changed

- **The post stream is split per language.** On a site that declares `site.languages`, `site.posts`
  now only contains posts in the default language (`languages[0]`); archives, tag/category/series
  aggregation, `prev`/`next`, RSS and JSON Feed are filtered the same way, so a translation no
  longer shows up a second time in the home list, the category counts or the feed. Posts in other
  languages stay reachable (and keep their `hreflang`) and are grouped in `site.postsByLang[lang]`.
  Single-language sites take the old code path untouched — the filter only engages when more than
  one language is declared, so existing output stays byte-identical.
- **Per-language list pages.** Every non-default language that has posts gets `/<lang>/` plus
  `/<lang>/page/N/`, rendered with the home layout and the same `pagination` shape, with
  `page.lang` set so `<html lang>`, localized nav labels and the language switcher all match. The
  page is skipped when the language has no posts, or when a content file already owns that URL.
  A multilingual home page also gets a synthetic `page.translations` table (`/` ↔ `/en/`), so the
  switcher works from the front page.
- **`postsTotal`** is available in listing templates — the post count of the current list, which is
  the per-language number on `/<lang>/` (the default theme's sidebar uses it instead of
  `site.posts.length`).
- **`documents[].inStream`** tells plugins whether a document belongs to the default stream;
  `xfm-plugin-rss`, `xfm-plugin-feed-json` (0.4.3) filter on it, and `xfm-plugin-related` (0.4.3)
  only recommends posts in the same language. `search.json` and `llms.txt` still index every page.
- **`xfm-plugin-comments` 0.4.17** — README only, no code change: the plugin now states that it
  replaces the deprecated `xfm-plugin-giscus` and that the `comments` config key is unchanged, so
  upgrading is just a new install line.

## [0.4.16] - 2026-11-21

### Changed

- **`xfm-plugin-giscus` → `xfm-plugin-comments`** — the same plugin now serves ten comment
  systems behind one `comments.provider` switch: `giscus`, `beaudar`, `utterances`, `disqus`,
  `waline`, `twikoo`, `valine`, `gitalk`, `artalk`, `cusdis`. The config key is unchanged, so
  existing `provider: 'giscus'` setups keep working; the package rename only changes the
  install line. New options: `comments.identifier` (`path` | `url` | `title`) decides what a
  thread is bound to. Required fields are validated per provider — a missing `repoId` / `envId`
  warns and skips the widget instead of emitting a broken one, and unknown providers list the
  supported names. Stylesheets (Waline, Gitalk, Artalk) are injected into `<head>` only on
  pages that mount a widget.

## [0.4.15] - 2026-11-21

### Added

- **`xfm-plugin-math`** — KaTeX rendering at build time. Inline `$a^2$`, display `$$…$$` and
  the LaTeX `\(…\)` / `\[…\]` forms all work; formulas are swapped for private-use
  placeholders before Markdown runs, so `$a_1$` no longer turns its underscore into
  emphasis, and code blocks plus `\$` are left alone. Pages get plain KaTeX HTML with the
  stylesheet and woff2 fonts copied into `assets/katex/` — no client-side JS, no CDN.
- **`xfm-plugin-mermaid`** — fenced `mermaid` blocks become `<pre class="mermaid">` and are
  drawn in the browser. The renderer is injected only on pages that contain a diagram,
  served locally from `assets/mermaid/` (or from a CDN with `mermaid.mode: 'cdn'`), and can
  be disabled per page with `mermaid: false`.
- Both plugins ship with READMEs, tests (`test/run.js`) and a demo post on the example site.
- **Example site demos for 0.4.14** — `examples/blog` now exercises every new feature: a
  `projects` custom collection (`/projects/` in the nav, kept out of the post stream), a
  Chinese/English `about` translation pair with localized nav labels and `hreflang`, an
  `authors.json` data file consumed by a site-local `plugins/author-byline.js` plugin that
  injects the byline into posts, and a feature post whose list-card summary is the automatic
  excerpt. The example changelog page is synced through 0.4.14.

### Fixed

- **Later `afterBuild` plugins could not see earlier plugin output.** `site.extraFiles` was
  only filled after the whole hook ran, so `xfm-plugin-deadlinks` reported assets generated
  by other plugins (e.g. `assets/katex/katex.min.css`) as dead links. Outputs are now
  accumulated during the hook, in plugin order.
- **Collection items leaked into RSS / JSON Feed.** Both feed plugins read `site.documents`
  (not the post stream), so collection entries marked as independent still appeared in
  `feed.xml` / `feed.json`. Non-`posts` collections now mark their items `rss: false`
  (respecting an explicit front-matter `rss` value), which the feed plugins already honor.

## [0.4.14] - 2026-11-21

### Added

- **Global data files (`data/`)** — `.json` / `.yaml` / `.yml` / `.js` / `.mjs` files under `data/`
  (configurable via `dataDir`) are exposed to every template and plugin as `site.data`; nested
  directories become nested objects (`data/team/members.yml` → `site.data.team.members`). Editing a
  data file invalidates all page caches; values are JSON-cloned so the worker payload stays safe.
- **Custom collections** — `collections: { projects: { dir, url, layout, perPage, title, posts } }`
  turns a content subdirectory into an independent section with its own list page `/projects/`,
  real static pagination `/projects/page/2/…`, and `site.collections.<name>` in templates. Items
  stay out of the default post stream, RSS and prev/next unless `posts: true`. Both themes ship a
  `collection.html` layout.
- **Multi-language (i18n)** — declare `site.languages`; per-page `lang` front-matter drives
  `<html lang>`, pages sharing a `translationKey` become each other's translations
  (`page.translations`), and `xfm-plugin-seo` injects `hreflang` alternates + `x-default` and
  `og:locale:alternate`. A single-language site outputs none of this. Themes include a
  `lang-switcher.html` partial, and nav items accept a `translations` map for localized labels/URLs.
- **Auto excerpt fallback (`page.desc`)** — pages without `description` get an `excerpt` truncated
  from the rendered body; templates can use `page.desc` (`description || excerpt`) in list cards
  and meta tags. Both themes render `post.desc` in post lists.

### Fixed

- **Stale-output cleanup raced on directories.** `pruneStale` sorted directories deepest-first but
  removed them with `Promise.all`, so a parent `rmdir` could run before its children were gone and
  fail with `ENOTEMPTY` (silently swallowed), leaving empty directories behind — e.g. an old
  `/tags/x/page/` shell surviving after `pagination.taxonomy` was turned off. Directories are now
  removed sequentially, deepest first.

## [0.4.13] - 2026-11-15

Write phase on a 1,000-page site: **5.3 s → 0.9 s** for a repeat build, with the cold build
unchanged. Two separate wastes were found by counting filesystem calls.

### Fixed

- **`pruneStale` tried `rmdir` on every directory in `dist` on every build.** With 1,000 page
  directories that is 1,000 failing `rmdir` calls, ~3.3 s sequentially on NTFS. A directory can
  only become empty because a file inside it was deleted, so the sweep now runs only when
  something was actually deleted, and only over the ancestors of those files (deepest first,
  in parallel). No deletions → no `rmdir` at all.
- **Unchanged pages were rewritten every time.** Every build flushed all pages to disk
  (~1.5 s) and `mkdir`'d their directories (~1.1 s) even when the bytes were identical.
  Output is now compared per file (size, then content) and skipped when it already matches;
  a skipped file needs no directory either. Assets use the same idea with the make rule
  (size equal and destination not older than source → leave it alone), so large images are
  not read.

### Added

- `xfm build` reports `未变化 N 个文件（内容一致，未重写）` when files were skipped.
- `bench/bench.js` now reports cold (`dist` removed) and repeat builds separately instead of
  mixing them into one median.

## [0.4.12] - 2026-11-15

Indented (four-space) code blocks now behave the same inside list items as outside,
and the last "only fenced code works here" limitation is gone.

### Fixed

- **`-     code` (five spaces after the marker) rendered as plain text.** The item regex
  swallowed every space after the marker, so the extra indentation that makes the first line
  a code block was lost (`<li>code</li>`). Per CommonMark, 1–4 spaces after the marker are
  padding while 5+ means one space of padding and the rest belongs to the content — the item
  now starts with a code block, and following lines indented four past the content column
  join it.
- **Leading spaces leaked into paragraphs.** A paragraph line starting with 1–3 spaces kept
  them (`<p>  code</p>`), which also showed up after a list item's content indent was
  stripped. Up to three leading spaces are indentation and are dropped.

Indented code blocks already worked in items after a blank line, inside blockquotes,
`:::` containers and footnotes; those paths are unchanged.

## [0.4.11] - 2026-11-15

Loose lists: a blank line no longer ends a list. Everything is still in
`lib/engine/markdown.js`.

### Fixed

- **A blank line between items split one list into two `<ul>`s.** `- a` + blank line + `- b`
  produced two separate lists, which broke `ol` numbering, nested lists and any CSS that
  styles `li + li`. Items separated by blank lines now stay in one list.
- **Content after a blank line inside an item fell out of the list.** `- 第一段` + blank line +
  ` 第二段` rendered the second paragraph outside the `li` (and at the wrong indent). Indented
  content after a blank line now belongs to the item and is rendered by the block parser, so
  a follow-up paragraph, a sub-list, a fenced code block or a quote all work.

### Changed

- Loose lists follow CommonMark's tight/loose rule: if any item is separated from its
  neighbour by a blank line, or contains a blank line, every paragraph in that list is wrapped
  in `<p>`. Tight lists are untouched (`<li>a</li>`), and an item with block content keeps the
  `<p>` it already had. Blank lines after a list still end it, and lazy continuation is still
  not allowed after a blank line.
- A blank line that belongs to an outer list (e.g. `- a` / `  - b` / blank / `- d`) is handed
  back to the outer list instead of marking the inner one loose.

## [0.4.10] - 2026-11-15

The three Markdown edge cases that had been sitting on the known-issues list, all in
`lib/engine/markdown.js`.

### Fixed

- **Block content inside a list item is rendered as blocks.** `- 安装：` followed by an indented
  fence used to be flattened into one text run (`<li>安装： npm i -g xfmpress</li>`), and an
  indented `>` was escaped to `&gt;`. List items now collect their content at the item's content
  indent and hand quote / fenced code / `:::` container / rule blocks to the block parser:
  `<li><p>安装：</p><div class="code-block">…</div></li>`. `- 标题` + `  ---` keeps its Setext
  meaning instead of turning into a rule.
- **Footnote block content requires the canonical 4-space indent.** The old rule accepted 2
  spaces and dedented up to 4, so a two-space nested list right after a footnote definition was
  swallowed into the note. 4 spaces (or a tab) now means block content, 1–3 spaces still means
  "same paragraph, next line" (no break for existing prose), and a following unindented paragraph
  stays a paragraph.
- **A link reference definition no longer interrupts a paragraph.** `collectDefinitions` pulled
  every `[a]: /url` line out of the text, so one mid-paragraph definition split the paragraph in
  two and removed a line from it. Definitions are now only collected at paragraph start, which is
  also what CommonMark requires — a mid-paragraph `[a]: /url` stays literal text and does not
  register a reference.
- Default and docs themes: list items with block children no longer get extra leading/trailing
  space from the child's `p` margin.

### Tests

128 → 131: list-item blocks (quote / fence / callout), paragraph-safe definitions, footnote
indent boundaries.

## [0.4.9] - 2026-11-15

A review pass over the CLI and the dev server: the eight fixes below are all cases where the
tool happily produced the wrong result instead of complaining.

### Fixed

- **`xfm new` outside a site now errors out.** In an empty directory it used to create
  `content/posts/<slug>.md` and then print "already publishable — `xfm build` and you'll see it",
  while the build itself failed on the missing theme. It stops with the path, a hint to
  `xfm create`, and creates nothing.
- **`xfm create` recognises every config form.** Only `xfm.config.mjs` was checked, so a site
  configured through `xfm.config.js` / `.cjs` / `.json`, or through a `"xfm"` field in
  `package.json`, was overwritten without `--force` (`content/index.md`, `content/about.md`, the
  starter post). `hasConfig()` now backs both this check and the dev-server config watcher.
- **UTF-8 BOM no longer swallows front-matter.** A file saved as "UTF-8 with BOM" — the default of
  several Windows editors — lost the whole block: the title fell back to the file path and
  `date` / `layout` / `tags` vanished. The BOM is stripped before looking for `---`.
- **The layout wins over a contradicting scaffold.** `scaffolds/draft.md` that still says
  `draft: false` or `layout: page.html` (usual when it was copied from another template) produced
  a *published* page while the CLI reported "won't appear in the build output". `layout`, `type`
  and `draft` are now forced from the requested layout, and the reverse case — a `post` scaffold
  with a leftover `draft: true` — is written back to `false` so the two never disagree.
- **`--dir=` with backslashes** (`xfm new page about --dir=docs\sub`) echoed `/docs\sub/about/`
  while the real URL was `/docs/sub/about/`. Paths are normalised before the summary, and `--dir`
  now refuses to climb out of the content directory.
- **Date-only front-matter is a local calendar day.** By spec `new Date('2026-11-10')` is UTC
  midnight, so everything west of UTC rendered those posts one day early. Date-only and
  `YYYY-MM-DD HH:mm` values are now constructed in local time explicitly; timestamped values keep
  their time.
- **dev server under a sub-path** (`site.base: '/blog/'`): the live-reload event stream follows
  the base (`/blog/__xfm/events`), 404-page links carry the prefix, a half-closed browser
  connection can no longer abort a rebuild, and `xfm.config.cjs` / `config.js` are watched like
  the other config files instead of silently ignored.

### Added

- `xfm create` writes a `.gitignore` (`node_modules/`, `dist/`, `.xfm/`, OS junk) so the first
  build no longer floods `git status`; an existing `.gitignore` is left untouched.
- Tests 120 → 128 (BOM, date parsing, scaffold/layout conflicts, `--dir` normalisation, non-site
  guard, config detection, `.gitignore`).

## [0.4.8] - 2026-11-10

### Added

- **`xfm new [layout] <title>` — pages now have a first-class command**, the same shape as
  `hexo new [layout] <title>`:
  - `xfm new page about` → `content/about.md`, published at `/about/`
  - `xfm new draft "Half an idea"` → `content/posts/half-an-idea.md` with `draft: true`
  - `xfm new "Hello"` / `xfm new post "Hello"` → a post, unchanged
  - `--layout=` for when the title itself starts with a layout name, `--dir=` still points the
    file at any subdirectory.
- Pages get `layout: page.html` **and** `type: page`, so they have their own URL and can be added
  to `site.nav`, but never appear in the post list, RSS, JSON Feed, related posts or the search
  index. Previously this had to be remembered by hand.
- **`scaffolds/`** — the initial content of `xfm new` now comes from `scaffolds/<layout>.md` in
  the site, with `{{ title }}` / `{{ date }}` / `{{ layout }}` placeholders, exactly like Hexo.
  `xfm create` writes the three default scaffolds so they can be edited; a site without the
  directory falls back to the built-in templates.
- Missing front-matter keys are filled in when a custom scaffold omits them (title, date, layout,
  `type: page`, `draft`), so a bare scaffold cannot silently produce a page that behaves like a
  post or a draft that gets published.

### Changed

- `xfm new` prints the layout and the resulting URL (`[page] → /about/`), names the scaffold it
  used, and suggests the right command when the first word looks like a misspelled layout.
- A multi-word title is kept whole: `xfm new 我的 文章` creates 「我的 文章」 instead of dropping
  everything after the first word. A single argument is always a title (`xfm new page` is a post
  named “page”), which matches Hexo.
- The starter post body no longer repeats an `# H1` that the theme already renders from
  `page.title`.

## [0.4.7] - 2026-11-10

### Added

- **Official manual at [doc.lovou.pw/docs/xfmpress](https://doc.lovou.pw/docs/xfmpress/)** — ten
  chapters covering install, CLI, configuration, content, templates, themes, plugins, deploy and
  architecture. Both READMEs gained a `docs` badge and a Documentation table, and the sections for
  CLI / configuration / plugins / themes / deployment now link to the matching chapter.
- The npm `homepage` field and the scaffolded site README point at the manual.
- The scaffold's README now lists all fifteen official plugins (it stopped at nine).

### Fixed

- README test counts were stale (111 → 118).

## [0.4.6] - 2026-11-09

### Added

Six new plugin packages (nine → fifteen), all zero-dependency:

- `xfm-plugin-analytics` — one place for page views: Umami, Plausible, Google Analytics,
  Baidu, or a raw snippet. `provider` accepts an array, so a migration can run two at once.
- `xfm-plugin-giscus` — GitHub Discussions comments (giscus or utterances) on post pages
  only. The iframe follows the theme toggle through `postMessage`, so dark mode stays dark.
- `xfm-plugin-redirect` — writes a redirect page at every alias (`redirect_from` in
  front-matter, or a global `redirects` map): `meta refresh` + `location.replace` + a
  visible link, `noindex,follow`, canonical to the new URL.
- `xfm-plugin-pwa` — `manifest.webmanifest`, a service worker (network-first for pages,
  cache-first for assets, precache list built from the real theme assets and `public/`),
  `offline.html`, and an `icon.svg` generated from the site title when you bring no icons.
- `xfm-plugin-deadlinks` — after the build, resolves every internal `href`/`src` against the
  real output set and prints the ones that point nowhere. `strict: true` turns it into a
  build failure for CI. External URLs are never fetched.
- `xfm-plugin-image-size` — parses PNG / JPEG / GIF / WebP / SVG headers and writes
  `width`/`height` onto `<img>` so the browser reserves space (CLS). Reads at most the first
  64 KB of a local file; no network, no decode.

### Fixed

- `xfm dev` only answered plugin output at its exact file path, so a redirect page emitted at
  `old/index.html` returned 404 for `/old/` even though the build was correct. Extra files
  now also answer at their directory URL, and the MIME type is taken from the real file
  (`/old/` used to be served as `application/octet-stream`).
- The dev server knows `.webmanifest` → `application/manifest+json`; Chrome refuses to
  install a manifest served as octet-stream.

### Changed

- `README` / `README_CN` split the plugin list into **site output** and **page enhancements**
  (fifteen packages), and the front-matter switch table gained `pwa` / `comments` /
  `analytics` / `imageSize`.
- The example site enables `pwa` and `deadlinks`, so every build of it doubles as a PWA demo
  and a dead-link self-check.

## [0.4.5] - 2026-11-09

### Changed

- `xfm create` output: no more `cd .` when scaffolding into the current directory, and plugins
  already present in `package.json` are listed instead of repeating the install hint.

## [0.4.4] - 2026-11-09

### Fixed

- `xfm create` no longer overwrites an existing `package.json`. The file is merged instead, so
  a site that installed plugins before scaffolding keeps its `xfm-plugin-*` dependencies —
  previously the generated file replaced them and the plugins silently stopped loading.

### Added

- One test (111 → 112) covering the merge and the "plugins still load after `create`" path.

## [0.4.3] - 2026-11-09

### Changed

- `xfm build` and `xfm dev` print the plugins that actually loaded, plus the files they
  emitted (`sitemap.xml, robots.txt, feed.xml, …`). Now that plugins are external packages,
  "installed but not picked up" has to be visible without opening the config.

## [0.4.2] - 2026-11-09

### Breaking

- **Plugins are no longer bundled with the core.** `lib/plugins/` is gone: the nine plugins
  now live in `packages/` as independent npm packages (`xfm-plugin-sitemap`, `-rss`,
  `-feed-json`, `-search`, `-seo`, `-related`, `-llms`, `-minify`, `-reading-stats`) and are
  published separately. A site that used to write `plugins: ['rss']` must run
  `npm i -D xfm-plugin-rss`; a missing plugin now fails the build with the exact `npm i`
  command instead of silently falling back to a bundled copy.
- `xfm create` writes a `package.json` and **no** `plugins` entry — new sites start with zero
  plugins. The `xfm:<name>` prefix and the `lib/plugins/<name>.js` fallback were removed.

### Added

- Hexo-style plugin discovery: every `xfm-plugin-*` (or `@scope/xfm-plugin-*`) dependency in
  the site's `package.json` is loaded automatically, with no config change. Short names in
  `plugins: ['rss']` resolve to `xfm-plugin-rss`.
- Resolution order is explicit: site-local file (`./plugins/x.js`) → site `node_modules` →
  the CLI's own `node_modules`, so globally installed plugins work too.
- `site.helpers` — a frozen, public helper set (`absoluteUrl`, `withBase`, `normalizeBase`,
  `applyBase`, `plainText`, `markdownPlain`, `escapeHtml`). Plugin packages no longer reach
  into `xfm/lib/...`, which keeps them working regardless of how the CLI was installed.
- `xfm info` now lists declared and auto-discovered plugins side by side.
- Four new tests (107 → 111): auto-discovery, duplicate registration, missing-plugin error,
  and "the core depends on no plugin package".

### Changed

- The repository is an npm workspace (`packages/*`); `npm publish --workspaces` releases the
  whole plugin set, each package with its own README.
- README / README_CN gained a complete Plugins chapter: install commands, a table of all nine
  official plugins (package, output, options), per-page front-matter switches and a
  plugin-authoring example built on `site.helpers`.
- The scaffold's console output and the generated site README both document
  `npm i -D xfm-plugin-…`.

### Fixed

- The deployment note still described `scripts/pages-base.js`, removed back in 0.4.0.

## [0.4.1] - 2026-11-09

### Added

- Five new built-in plugins, all zero-dependency and covered by the test suite:
  - `seo` — per-page canonical, Open Graph, Twitter Card and JSON-LD (Article
    for posts, WebSite + SearchAction for the home page). A hand-written
    `canonical` / `og:title` in the template is respected; front-matter can set
    `image`, `canonical`, `noindex` or skip the page with `seo: false`.
  - `related` — scores every post by shared tags (3), category (2) and series
    (3) before rendering and exposes the result as `page.data.related`, so the
    worker pool stays active. `related.limit` / `related.minScore` tune it;
    front-matter can pass an explicit list or opt out with `related: false`.
  - `llms` — writes `llms.txt` and `llms-full.txt` following the llmstxt.org
    convention (grouped post index, optional full text, `llms.full: false`).
  - `feed-json` — JSON Feed 1.1 next to the existing RSS output.
  - `minify` — production-only HTML minifier (comments, trailing whitespace,
    blank lines, indentation) that leaves `<pre>` / `<code>` / `<textarea>` /
    `<script>` / `<style>` untouched; `minify.aggressive` also folds newlines
    between tags.
- New `afterCollect` plugin hook: runs once every page is collected (including
  taxonomy, index and pagination pages) and before rendering, so plugins can
  write cross-page data into `page.data`.
- Both themes render a related-posts block when the `related` plugin is on.
- The scaffold now enables the modern set: `sitemap`, `rss`, `feed-json`,
  `search`, `seo`, `related`, `llms`, `minify`.

### Changed

- `transformHtml` plugins no longer disable the worker pool: workers handle
  Markdown and template rendering, and the hook runs once per page on the main
  thread afterwards. Large sites keep their parallelism with `seo` / `minify`.
- Related-post URLs are folded into the page hash, so a post that gains or
  loses a neighbour is re-rendered by the incremental cache.

### Fixed

- `xfm dev` now serves plugin outputs (`search.json`, `sitemap.xml`,
  `feed.xml`, `feed.json`, `llms.txt`, ...) from memory. `afterBuild` never ran
  in dev before, so the search panel returned 404 locally.
- `minify` normalises CRLF before collapsing whitespace (templates and Markdown
  output used mixed line endings) and drops whitespace-only lines.

## [0.4.0] - 2026-11-09

### Added

- Built-in site search: the new `search` plugin compiles every content page into
  a single `search.json` (title / description / tags / first N chars of body,
  `search.maxChars` to tune), and both themes ship a zero-dependency
  Ctrl/⌘+K (or `/`) search panel that lazily fetches the index and filters it
  client-side. Excluded by default: home, taxonomy, index and pagination pages;
  a page opts out with `search: false` in front-matter.
- Listing pagination: `pagination: { perPage }` splits the post list into real
  static pages at `/page/2/`, `/page/3/`, ... with a pager (prev / numbered /
  next, gaps ellipsized). Page 1 is the home page itself, so templates read the
  same `pagination` structure everywhere. Pagination is skipped when the home
  layout does not render a post list (e.g. the docs theme), and paged pages
  stay out of RSS, nav groups, prev/next and the search index.
- Reading-experience polish shipped in both themes via a shared `ux.js`:
  copy button on code blocks, click-to-zoom images, a reading progress bar on
  posts, and external links opened in a new tab with `noopener noreferrer`.
  Markdown images now render with `loading="lazy" decoding="async"`.

### Changed

- `site.base` is now applied by the engine itself: after rendering, every
  root-absolute `href`/`src` in the page HTML is prefixed once (templates,
  Markdown links and raw HTML all covered), sitemap/RSS/search index URLs are
  joined through the same helper, and the dev server serves the site under the
  configured prefix. Output paths on disk are unchanged. The build-time
  patcher `scripts/pages-base.js` is gone; the Pages workflow passes
  `SITE_BASE` to the build instead. Note: `robots.txt` now emits the
  `Sitemap:` line only when `site.url` is configured.

## [0.3.0] - 2026-11-04

### Added

- Category index and archive pages: the default theme's navigation now ships
  with 首页 / 分类 / 归档 / 关于, and the engine generates `/categories/`
  (term cards with post counts) and `/archives/` (posts grouped by year) from
  a new `indexes` config block. Pages are only generated when the theme
  provides the matching layout, so custom themes keep working, and
  `indexes.categories.enabled: false` turns them off. Index pages go into
  `sitemap.xml` but not RSS, nav groups or prev/next.
- Redesigned default theme: calm jade-green palette, two-column card grid on
  the home page with a sticky widget sidebar (site intro, categories, tags,
  archive link), refreshed header navigation with pill highlight, category
  chips on post cards, and responsive breakpoints down to mobile widths.
- Tag, category and series pages: every term now gets a real page at
  `/tags/<name>/`, `/categories/<name>/` and `/series/<name>/`, rendered with
  the theme's `taxonomy.html` layout and listing its posts newest first.
  Previously the templates linked to those URLs but nothing generated them,
  so every tag link on a post was a 404.
- GitHub Pages workflow (`.github/workflows/pages.yml`): tests, builds
  `examples/blog` and deploys the artifact when the site, engine or themes
  change, with `SITE_URL` injected from the repository coordinates.
- `scripts/pages-base.js`: temporary build-time prefixer for the root-absolute
  links produced today, so the example site works under a project page path.
  It should be removed once `site.base` is applied during URL generation.
- Table of contents that follows the reading position: `assets/toc.js` marks
  the section currently at the top of the viewport (sticky header height plus
  a small breathing gap), forces the last entry when the page bottom is
  reached, scrolls the entry back into view if the TOC itself overflows, and
  is only requested by pages that actually have headings. Styled through
  `.toc a.is-active` in both themes.

### Fixed

- Dev-server config hot reload could keep serving the old config: `.mjs`
  configs were imported with `?t=Date.now()`, so two saves in the same
  millisecond produced the same URL and Node's ESM cache returned the stale
  module. Cache-busting now uses a monotonically increasing counter.
- Percent-encoded URLs wrote percent-encoded directories
  (`dist/tags/%E6%8F%92%E4%BB%B6/`), which no static server resolves because
  they decode the request path first. Output paths are now decoded
  (`dist/tags/插件/`), while URLs and `sitemap.xml` stay encoded.
- `sitemap.xml` and `feed.xml` emitted relative `<loc>` values when
  `site.url` was unset; the example site now reads `SITE_URL` from the
  environment so CI builds produce absolute links.

## [0.2.1] - 2026-11-04

### Added

- Command aliases matching Hexo muscle memory: `init` → `create`,
  `generate` / `gen` → `build`, `serve` / `server` / `preview` → `dev`.
- Unknown commands now suggest the closest match (`xfm buils` →
  "did you mean `xfm build`?") instead of reprinting the whole help text.
- npm / Node / license / zero-dependency badges in both READMEs.

### Fixed

- `xfm constructor` (or any `Object.prototype` key) was resolved as a command
  and invoked the prototype method; command lookup now uses own properties.
- Leading-dash input such as `xfm --port=4173` is reported as an unknown
  *option* with a usage hint, rather than dumping the command list.

## [0.2.0] - 2026-11-04

### Added

- Reference-style links and images: `[text][id]`, shorthand `[id]`,
  `![alt][id]`, resolved from a single `[id]: url "title"` definition
  (definitions no longer leak into the rendered body).
- Footnotes: `text[^1]` with `[^1]: note`, numbered by first reference,
  with a back link for every reference and a `.footnotes` section at the end.
- Setext headings: a paragraph line followed by `====` (h1) or `----` (h2).
- Four-space / tab indented code blocks.
- Backslash escapes (`\*literal\*`, `` \`literal\` ``).
- Lazy (unindented) list continuation lines, as in CommonMark.
- Ordered lists keep their start number (`3.` renders `<ol start="3">`).
- `xfm new` auto-numbers duplicate titles (`title.md`, `title-2.md`, …)
  instead of exiting with an error.

### Changed

- Heading anchors and TOC entries ignore inline markup, so
  `## Use [xfm](/x) **now**` becomes `use-xfm-now` instead of `use-xfmx-now`.
- Auto-generated excerpts strip link definitions, footnote definitions and
  footnote markers instead of exposing `[id]: https://…` as body text.
- Front-matter parser now unescapes double-quoted strings with JSON semantics
  (`\"`, `\n`) and `''` inside single quotes.
- New posts write the title double-quoted, so `Hexo: 入门` stays valid YAML.
- README benchmark numbers re-measured on a 4-core Windows machine and the
  stage breakdown corrected (writing, not rendering, is the bottleneck).
- Theme CSS gains footnote styling in both `default` and `docs`.

### Fixed

- A title containing YAML special characters (`:` / `#`) produced
  unparsable front-matter.
- Referenced links inside blockquotes, callouts and tables were not resolved
  because nested rendering started from an empty definition scope.

## [0.1.1] - 2026-11-03

### Changed

- English `README.md` is now the default document shown on the npm page;
  the Chinese version ships as `README_CN.md`, and both link to each other.
- Documentation split into English/Chinese pairs: `README` / `README_CN`,
  `INSTALL` / `INSTALL_CN`, `PROGRAM` / `PROGRAM_CN`.
- Dev server port corrected to `4173` in all docs and scaffolds
  (previously documented inconsistently as `4000` / `4321`).
- Package description rewritten in English to match the npm-facing README.

### Fixed

- Docs referenced the wrong install target (`npm i -D xfm`); the installable
  package is `xfmpress` while the CLI command remains `xfm`.
- Configuration examples now consistently use the `site: {}` shape with
  a top-level `outDir`.

## [0.1.0] - 2026-11-02

### Added

- Initial release: zero-dependency static site generator with a shared
  render pipeline used by both the main thread and worker threads.
- Multi-threaded page rendering with content-hashed incremental builds.
- Nunjucks-style template engine compiled to JavaScript functions at build
  time, with optional-chaining guards generated at compile time.
- Plugin system with `markdown`, `transformHtml`, `extendContext`,
  `afterBuild`, `configureServer` and `finish` hooks.
- Built-in `default` and `docs` themes, plus `xfm create` scaffolding.
- Dev server with SSE live reload and configuration hot reload.
- `xfm new`, `xfm build`, `xfm dev`, `xfm clean` commands.

[0.3.0]: https://github.com/xfm0797/xfm/compare/v0.2.1...v0.3.0
[0.2.1]: https://github.com/xfm0797/xfm/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/xfm0797/xfm/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/xfm0797/xfm/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/xfm0797/xfm/releases/tag/v0.1.0
