# xfmpress 0.4.26 — source package

An extremely fast static site generator for Node.js. **Zero runtime dependencies** — it runs straight from the source tree, no `npm install` required.

[English](./PROGRAM.md) | [简体中文](./PROGRAM_CN.md)

## Run it directly (no dependency install)

```bash
cd xfmpress

node bin/xfm.js --help               # list commands
node bin/xfm.js build examples/blog  # build the example site
node bin/xfm.js dev examples/blog    # preview locally (http://127.0.0.1:4173/)
node test/run.js                     # run the 227 tests
node bench/bench.js 1000             # 1,000-page benchmark
```

## Install as a global command

```bash
npm install -g .          # run inside this directory, then the xfm command is available
xfm --help
```

Or reference it by path with `npm link` (handy while debugging).

## Directory layout

```
xfmpress/
├── bin/xfm.js            CLI entry (build / dev / new / create / clean / info / doctor / deploy)
├── lib/
│   ├── index.js           programmatic API (build / createSite)
│   ├── cli/               scaffolding and CLI commands (incl. doctor.js / deploy.js)
│   ├── engine/            core engine
│   │   ├── markdown.js    line-scanning Markdown compiler + syntax highlighting
│   │   ├── template.js    templates compiled to JS functions
│   │   ├── site.js        build orchestration, incremental cache, worker scheduling
│   │   ├── render.js      render pipeline (shared by main thread and workers)
│   │   ├── worker.js      worker-thread rendering
│   │   ├── theme.js       theme loading, inheritance, capability manifest and i18n dictionaries
│   │   ├── plugins.js     plugin system (hooks + package.json auto-discovery)
│   │   ├── helpers.js     plugin helper set exposed as site.helpers
│   │   ├── frontmatter.js YAML subset parser
│   │   ├── paths.js       shared output-path safety boundary
│   │   ├── config.js      config loading and deep merge
│   │   └── server.js      dev server (SSE hot reload)
├── packages/              official plugins (published separately as xfm-plugin-*, not bundled)
├── themes/                official themes (published as xfmpress-theme-*, bundled copies kept as fallback)
│   ├── default/           blog theme
│   ├── docs/              docs theme (grouped left sidebar)
│   ├── butterfly/         blog theme styled after hexo-theme-butterfly
│   └── nav/               link-directory theme
├── examples/blog/         runnable blog example
├── examples/nav/          runnable nav-theme example
├── test/run.js            227 tests
├── bench/bench.js         benchmark
├── INSTALL.md / INSTALL_CN.md  installation and usage (English / Chinese)
└── README.md / README_CN.md    project docs (English / Chinese)
```

Themes and plugins are npm packages: `npm i -D xfmpress-theme-nav xfm-plugin-rss`, then set
`theme: 'nav'` in `xfm.config.mjs`. An installed theme package takes priority over the copy
bundled in this repository (`default`, `docs`, `butterfly`, `nav`). Newer themes such as
`xfmpress-theme-company` and `xfmpress-theme-enterprise` (B2B product catalog, ported from
`hexo-theme-xongyi`) are npm-only and not bundled into the core package.

## Build a site from scratch

```bash
node bin/xfm.js create my-blog --template=blog
cd my-blog
node ../../bin/xfm.js dev      # or the global command: xfm dev
```

## Requirements

Node.js >= 18 (22 LTS recommended). No third-party dependencies needed to run the core.

## Performance

On a 4-core Windows machine with Node 22, 1,000 documents take about 6.2–6.6 s cold
(~160 pages/s); a repeat build with a warm cache takes about 2.8–2.9 s (~340 pages/s).
Run `node bench/bench.js 1000` for numbers on your own hardware.

Full docs: `INSTALL.md` and `README.md` (Chinese versions: `INSTALL_CN.md` / `README_CN.md`).
