# xfmpress 0.4.26 —— 源码包

极致性能的 Node.js 静态站点生成器。**零运行时依赖**，不需要 `npm install` 就能直接运行。

[English](./PROGRAM.md) | 简体中文

## 直接用（无需安装依赖）

```bash
cd xfmpress

node bin/xfm.js --help               # 查看命令
node bin/xfm.js build examples/blog  # 构建示例站点
node bin/xfm.js dev examples/blog    # 本地预览（默认 http://127.0.0.1:4173/）
node test/run.js                     # 跑 227 项测试
node bench/bench.js 1000             # 1000 页性能基准
```

## 装成全局命令

```bash
npm install -g .          # 在当前目录执行，之后可用 xfm 命令
xfm --help
```

或直接引用路径：`npm link`（开发调试用）。

## 目录结构

```
xfmpress/
├── bin/xfm.js            CLI 入口（build / dev / new / create / clean / info / doctor / deploy）
├── lib/
│   ├── index.js           编程式 API（build / createSite）
│   ├── cli/               站点脚手架与 CLI 命令（含 doctor.js / deploy.js）
│   ├── engine/            核心引擎
│   │   ├── markdown.js    线性扫描 Markdown 编译器 + 语法高亮
│   │   ├── template.js    模板编译为 JS 函数
│   │   ├── site.js        构建编排、增量缓存、worker 调度
│   │   ├── render.js      渲染管线（主线程与 worker 共用）
│   │   ├── worker.js      worker 线程渲染
│   │   ├── theme.js       主题加载、继承、能力清单与 i18n 词典
│   │   ├── plugins.js     插件系统（钩子 + package.json 自动发现）
│   │   ├── helpers.js     插件工具集（site.helpers：URL / 纯文本 / 安全 HTML / slugify）
│   │   ├── frontmatter.js YAML 子集解析
│   │   ├── paths.js       输出路径安全边界（统一 safeJoin / assertOutputDir）
│   │   ├── config.js      配置加载与深合并
│   │   ├── url.js         site.base 前缀（HTML / sitemap / RSS 统一补）
│   │   └── server.js      开发服务器（SSE 热更新）
├── packages/              官方插件（各自独立发布为 xfm-plugin-*，内核不带）
├── themes/                官方主题（发布为 xfmpress-theme-*，仓库内保留回退副本）
│   ├── default/           博客主题
│   ├── docs/              文档主题（左侧分组侧栏）
│   ├── butterfly/         仿 hexo-theme-butterfly 博客主题
│   └── nav/               网址导航主题
├── examples/blog/         可运行的博客示例站点
├── examples/nav/          可运行的导航主题示例站点
├── test/run.js            227 项测试
├── bench/bench.js         性能基准
├── INSTALL.md / INSTALL_CN.md  安装与使用说明（英文 / 中文）
└── README.md / README_CN.md    项目文档（英文 / 中文）
```

主题与插件都是 npm 包：`npm i -D xfmpress-theme-nav xfm-plugin-rss`，再在 `xfm.config.mjs` 里写 `theme: 'nav'`。装上的主题包优先于本仓库内置的回退副本（`default`、`docs`、`butterfly`、`nav`）。`xfmpress-theme-company`、`xfmpress-theme-enterprise`（B2B 产品目录，移植自 hexo-theme-xongyi）等后续新主题只发 npm，不打进内核包，必须自行安装。

## 从零建一个站点

```bash
node bin/xfm.js create my-blog --template=blog
cd my-blog
node ../../bin/xfm.js dev      # 或用全局命令 xfm dev
```

## 环境要求

Node.js ≥ 18（推荐 22 LTS）。运行内核不需要任何第三方依赖。

## 性能

4 核 Windows + Node 22 下，1000 篇文档冷构建约 6.2–6.6 秒（≈160 页/秒），增量命中后重复构建约 2.8–2.9 秒（≈340 页/秒）。可用 `node bench/bench.js 1000` 在自己机器上重测。

详细文档见 `INSTALL_CN.md` 与 `README_CN.md`（英文版为 `INSTALL.md` / `README.md`）。
