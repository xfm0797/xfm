'use strict';
/**
 * create 脚手架：生成一个可运行的新站点
 * 用法：xfm create my-blog --template=blog|docs [--title="我的站点"]
 */

const fs = require('fs');
const path = require('path');
const { discover } = require('../engine/plugins');
const { hasConfig } = require('../engine/config');
const { DEFAULT_SCAFFOLDS } = require('./scaffolds');

// 只在这里做一点弱化着色：非 TTY（CI、管道）下原样输出，避免控制字符污染日志
const paintDim = (s) => (process.stdout.isTTY ? `\x1b[2m${s}\x1b[0m` : s);

const TEMPLATES = ['blog', 'docs'];

async function scaffold(args) {
  const target = path.resolve(args._[1] || args._[0] || '.');
  const template = args.template || 'blog';
  if (!TEMPLATES.includes(template)) {
    console.error(`未知模板：${template}（可选：${TEMPLATES.join(' / ')}）`);
    process.exit(1);
  }
  // 只认 xfm.config.mjs 会漏掉用 .js / .cjs / .json 或 package.json "xfm" 字段
  // 配的站点，接着往下走就会把人家已有的 content/ 整个覆盖掉
  if (hasConfig(target) && !args.force) {
    console.error(`目录已是一个 xfm 站点：${target}\n  确实要重新生成（会覆盖 content/ 里的同名文件）就加 --force`);
    process.exit(1);
  }

  const name = path.basename(target);
  const title = args.title || name;

  const files = new Map();

  const layout = template === 'docs' ? 'page.html' : 'post.html';
  const nav = template === 'docs'
    ? `[
      { title: '首页', url: '/' },
      { title: '关于', url: '/about/' },
    ]`
    : `[
      { title: '首页', url: '/' },
      { title: '分类', url: '/categories/' },
      { title: '归档', url: '/archives/' },
      { title: '关于', url: '/about/' },
    ]`;
  files.set(
    'xfm.config.mjs',
    `export default {
  site: {
    title: ${JSON.stringify(title)},
    description: '由 xfm 生成的站点',
    lang: 'zh-CN',
    base: '/',
    nav: ${nav},
  },
  theme: '${template === 'docs' ? 'docs' : 'default'}',
  // 主题也支持 npm 安装：npm i -D xfmpress-theme-${template === 'docs' ? 'docs' : 'default'}，装上就优先于内置副本。
  // 插件不随内核发布：npm i -D xfm-plugin-rss 装上即自动加载，这里不用写。
  // 需要固定加载顺序或用站点内的本地插件时，再显式声明：
  //   plugins: ['sitemap', 'rss', './plugins/my-plugin.js'],
  pagination: { perPage: 9 },
  defaults: { layout: '${layout}' },
  server: { port: 4173 },
};
`
  );

  files.set(
    'content/index.md',
    `---
title: 首页
layout: index.html
---
`
  );

  files.set(
    'content/about.md',
    `---
title: 关于
layout: page.html
description: 关于这个站点。
---

# 关于

这是用 [xfm](https://github.com/xfm0797/xfm) 搭建的站点。

## 开始写作

\`\`\`bash
xfm new 我的第一篇文章
xfm dev
\`\`\`
`
  );

  if (template === 'blog') {
    const today = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    files.set(
      'content/posts/hello-world.md',
      `---
title: 你好，世界
date: ${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}
tags: [随笔]
category: 随笔
description: 第一篇文章。
---

# 你好，世界

这是第一篇文章。直接写 Markdown 即可，支持：

- **强调**、[链接](https://example.com)、\`行内代码\`
- 表格、任务列表、提示容器

::: tip 提示
保存文件后，dev 模式会在毫秒级内自动刷新浏览器。
:::
`
    );
  } else {
    files.set(
      'content/docs/getting-started.md',
      `---
title: 快速开始
group: 使用指南
weight: 1
layout: page.html
---

# 快速开始

安装与初始化：

\`\`\`bash
npm i -g xfmpress
xfm create my-site
\`\`\`
`
    );
    files.set(
      'content/docs/configuration.md',
      `---
title: 配置
group: 使用指南
weight: 2
layout: page.html
---

# 配置

编辑 \`xfm.config.mjs\` 即可，所有字段都有合理默认值。
`
    );
  }

  files.set('plugins/.gitkeep', '');
  files.set('public/.gitkeep', '');
  // 产物与缓存不该进版本库：没有这份文件，第一次 build 后 git status 会一片红
  files.set(
    '.gitignore',
    ['node_modules/', 'dist/', '.xfm/', '.DS_Store', 'Thumbs.db', ''].join('\n')
  );
  // 新建内容的模板：xfm new <布局> <标题> 会读这里，改完立刻生效（Hexo 的 scaffolds/ 同款）
  for (const [layout, text] of Object.entries(DEFAULT_SCAFFOLDS)) {
    files.set(`scaffolds/${layout}.md`, text);
  }
  files.set(
    'README.md',
    `# ${title}

由 [xfm](https://github.com/xfm0797/xfm) 驱动。

## 命令

\`\`\`bash
xfm dev      # 本地开发（热更新）
xfm build    # 生产构建 → dist/
\`\`\`

## 插件

内核不带插件，按需安装（装进 package.json，构建时自动加载）：

\`\`\`bash
npm i -D xfm-plugin-sitemap xfm-plugin-rss xfm-plugin-search
\`\`\`

可选：\`xfm-plugin-sitemap\`（sitemap.xml + robots.txt）、\`xfm-plugin-rss\`、
\`xfm-plugin-feed-json\`、\`xfm-plugin-search\`（站内搜索）、\`xfm-plugin-seo\`、
\`xfm-plugin-related\`（相关文章）、\`xfm-plugin-llms\`（llms.txt）、\`xfm-plugin-minify\`、
\`xfm-plugin-image-size\`（图片宽高）、\`xfm-plugin-redirect\`（旧地址跳转）、
\`xfm-plugin-pwa\`（可安装 + 离线）、\`xfm-plugin-deadlinks\`（死链检查）、
\`xfm-plugin-comments\`（评论：giscus / Waline / Twikoo / Disqus 等十家）、\`xfm-plugin-analytics\`（统计）、\`xfm-plugin-reading-stats\`、
\`xfm-plugin-math\`（KaTeX 数学公式）、\`xfm-plugin-mermaid\`（流程图 / 时序图）、
\`xfm-plugin-share\`（文章分享栏：微博 / 微信 / QQ / X 等）。

## 文档

完整手册：https://doc.lovou.pw/docs/xfmpress/
`
  );

  for (const [rel, content] of files) {
    const abs = path.join(target, rel);
    // 已有 .gitignore 保持原样：用户可能加了 dist/ 之外的规则
    if (rel === '.gitignore' && fs.existsSync(abs)) continue;
    await fs.promises.mkdir(path.dirname(abs), { recursive: true });
    await fs.promises.writeFile(abs, content);
  }

  // package.json 单独处理：目录里已有的话必须合并进原文件，
  // 否则会把用户先装好的 xfm-plugin-* 依赖一起冲掉
  await writePackageJson(target);

  const rel = path.relative(process.cwd(), target) || '.';
  // 已经在目标目录里创建时不必再提示 cd .
  const cdLine = rel === '.' ? '' : `    cd ${rel}\n`;
  // 目录里本来就装好插件的话（先 npm i 再 create），直接把结果说出来
  const installed = discover(target).map((n) => n.replace(/^(@[^/]+\/)?xfm-plugin-/, ''));
  const pluginLine = installed.length
    ? `${installed.join(', ')}${paintDim('（来自 package.json）')}`
    : '内核不带插件，按需安装，装了就生效：';

  console.log(`
⚡ ${'站点已创建'}：${rel}

  模板        ${template}
  插件        ${pluginLine}${installed.length ? '' : '\n                npm i -D xfm-plugin-sitemap xfm-plugin-rss xfm-plugin-search'}
  下一步

${cdLine}    xfm dev          # 启动开发服务器
    xfm build        # 生产构建
`);
}

/**
 * 生成/合并站点的 package.json
 * 只补必要字段，已有的 name / version / dependencies / scripts 原样保留
 */
async function writePackageJson(target) {
  const file = path.join(target, 'package.json');
  let pkg = null;
  try {
    pkg = JSON.parse(await fs.promises.readFile(file, 'utf8'));
  } catch (e) { /* 不存在或不是合法 JSON：新建 */ }

  const out = pkg && typeof pkg === 'object' && !Array.isArray(pkg) ? pkg : {};
  const fallback = path.basename(target).replace(/[^a-zA-Z0-9._-]/g, '-').toLowerCase() || 'xfm-site';
  if (!out.name) out.name = fallback;
  if (!out.version) out.version = '1.0.0';
  if (out.private === undefined) out.private = true;
  out.scripts = Object.assign({}, out.scripts);
  if (!out.scripts.dev) out.scripts.dev = 'xfm dev';
  if (!out.scripts.build) out.scripts.build = 'xfm build';

  await fs.promises.writeFile(file, JSON.stringify(out, null, 2) + '\n');
}

module.exports = { scaffold, TEMPLATES };
