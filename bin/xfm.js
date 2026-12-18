#!/usr/bin/env node
'use strict';
/**
 * xfm CLI
 * -------------------------------------------------------------------
 * xfm dev        启动开发服务器（热更新）
 * xfm build      生产构建（并行 worker 渲染）
 * xfm new <path> 新建文章
 * xfm create     交互式/非交互式创建站点脚手架
 * xfm clean      清理缓存与产物
 * xfm info       查看配置与主题信息
 * xfm doctor     体检：Node / 配置 / base / 主题 / 插件 / 站内死链
 * xfm deploy     构建并部署（git 远程分支 / 本地目录）
 */

const fs = require('fs');
const path = require('path');
const { loadConfig } = require('../lib/engine/config');
const { Site } = require('../lib/engine/site');
const { discover } = require('../lib/engine/plugins');
const { assertOutputDir } = require('../lib/engine/paths');
const {
  NEW_LAYOUTS,
  templateFor,
  renderTemplate,
  ensureFrontMatter,
  normalizeFrontMatter,
} = require('../lib/cli/scaffolds');

const C = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  bold: '\x1b[1m',
  green: '\x1b[32m',
  cyan: '\x1b[36m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  magenta: '\x1b[35m',
};
const tty = process.stdout.isTTY;
const paint = (color, s) => (tty ? color + s + C.reset : s);
const logo = `${paint(C.cyan, '⚡')} ${paint(C.bold, 'xfm')}`;

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      if (v !== undefined) args[k] = v;
      else if (argv[i + 1] && !argv[i + 1].startsWith('-')) args[k] = argv[++i];
      else args[k] = true;
    } else if (a.startsWith('-') && a.length > 1) {
      args[a.slice(1)] = true;
    } else {
      args._.push(a);
    }
  }
  return args;
}

function human(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(2) + ' MB';
}

async function dirSize(dir) {
  let total = 0;
  let count = 0;
  async function walk(d) {
    let entries;
    try { entries = await fs.promises.readdir(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const abs = path.join(d, e.name);
      if (e.isDirectory()) await walk(abs);
      else { const st = await fs.promises.stat(abs); total += st.size; count++; }
    }
  }
  await walk(dir);
  return { total, count };
}

/* ------------------------------------------------------------------ */
/* build                                                               */
/* ------------------------------------------------------------------ */

async function cmdBuild(args) {
  const root = path.resolve(args._[0] || process.cwd());
  const t0 = performance.now();
  const config = await loadConfig(root);

  console.log(`\n${logo} ${paint(C.dim, 'build')}  ${paint(C.dim, root)}\n`);

  // build 始终保持生产语义；--dev 仅为旧版 --incremental 的兼容别名。
  // 草稿只由配置或显式 CLI 选项控制，不再随缓存开关意外发布。
  if (args.drafts !== undefined) config.buildDrafts = truthy(args.drafts);
  if (truthy(args['no-drafts'])) config.buildDrafts = false;
  if (args.scheduled !== undefined) config.buildScheduled = truthy(args.scheduled);
  if (truthy(args['no-scheduled'])) config.buildScheduled = false;
  const site = new Site(config, root, {
    mode: 'production',
    incremental: truthy(args.incremental) || truthy(args.dev),
  });
  await site.init();
  await site.build();

  const outDir = path.resolve(root, config.outDir);
  const ms = performance.now() - t0;
  const size = await dirSize(outDir);
  console.log(`  ${paint(C.green, '✓')} 页面      ${paint(C.bold, String(site.pages.length))} 个`);
  if (site.scheduledCount) console.log(`  ${paint(C.dim, '调度中')}  ${site.scheduledCount} 篇（未来日期，未发布；--scheduled 可纳入）`);
  // 插件是外部包，装没装、生效没生效要看得见
  const loaded = site.plugins.names();
  console.log(`  ${paint(C.green, '✓')} 插件      ${loaded.length ? loaded.join(', ') : paint(C.dim, '无（npm i -D xfm-plugin-xxx 按需安装）')}`);
  const extras = (site.extraFiles || []).map((f) => f.path);
  const extraLabel = !extras.length
    ? paint(C.dim, '无（插件产出，装了插件才有）')
    : extras.length <= 6
      ? extras.join(', ')
      : `${extras.length} 个（${extras.slice(0, 4).join(', ')} …）`;
  console.log(`  ${paint(C.green, '✓')} 附加产物  ${extraLabel}`);
  console.log(`  ${paint(C.green, '✓')} 静态资源  ${site.stats.assets} 个`);
  if (site.stats.unchanged) console.log(`  ${paint(C.green, '✓')} 未变化    ${site.stats.unchanged} 个文件（内容一致，未重写）`);
  console.log(`  ${paint(C.green, '✓')} 输出目录  ${paint(C.dim, path.relative(process.cwd(), outDir) || outDir)}（共 ${human(size.total)}）`);
  if (site.stats.workers) console.log(`  ${paint(C.green, '✓')} 并行渲染  ${site.stats.workers} 个 worker 线程`);
  if (site.stats.cached) console.log(`  ${paint(C.green, '✓')} 缓存命中  ${site.stats.cached} 页（增量构建）`);
  console.log(`\n  ${paint(C.magenta, '耗时')} ${paint(C.bold, ms.toFixed(0) + ' ms')}  ${paint(C.dim, `(${(site.pages.length / (ms / 1000)).toFixed(0)} 页/秒)`)}\n`);
  return site;
}

/* ------------------------------------------------------------------ */
/* dev                                                                 */
/* ------------------------------------------------------------------ */

async function cmdDev(args) {
  const root = path.resolve(args._[0] || process.cwd());
  const { DevServer } = require('../lib/engine/server');
  const port = args.port ? Number(args.port) : undefined;
  const cfg = port ? { port } : {};
  console.log(`\n${logo} ${paint(C.dim, 'dev')}  ${paint(C.dim, root)}\n`);
  const t0 = performance.now();
  const dev = new DevServer(root, cfg);
  await dev.start();
  console.log(`  ${paint(C.green, '✓')} 首次构建 ${(performance.now() - t0).toFixed(0)}ms，${dev.site.pages.length} 个页面`);
  const loaded = dev.site.plugins.names();
  console.log(`  ${paint(C.green, '✓')} 插件      ${loaded.length ? loaded.join(', ') : paint(C.dim, '无（npm i -D xfm-plugin-xxx 按需安装）')}`);
  console.log(`  ${paint(C.green, '➜')} 本地访问  ${paint(C.cyan, dev.url)}`);
  console.log(`  ${paint(C.dim, '  监听 content/ themes/ plugins/ 变更，保存即刷新')}\n`);

  const shutdown = async () => {
    console.log(`\n${paint(C.dim, '已停止')}\n`);
    await dev.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  return dev;
}

/* ------------------------------------------------------------------ */
/* new                                                                 */
/* ------------------------------------------------------------------ */

/** `--flag` 可能被解析成 true 或字符串 "true"，统一判定 */
const truthy = (v) => v === true || v === 'true' || v === '1' || v === 'yes';

async function cmdNew(args) {
  const root = path.resolve(process.cwd());
  const config = await loadConfig(root);

  // 在随便一个目录里 xfm new 会静默造出 content/posts/x.md，然后提示"xfm build 即可看到"，
  // 实际 build 找不到主题直接报错 —— 先确认脚下真是站点
  const contentDir = path.resolve(root, config.contentDir);
  if (!config.__source && !fs.existsSync(contentDir)) {
    throw new Error(
      `[xfm] 当前目录不是 xfm 站点：${root}\n` +
        `  新建站点：xfm create <目录>\n` +
        `  已经有站点：cd 到站点根目录（有 xfm.config.mjs 或 content/ 的那层）再执行`
    );
  }

  // `xfm new [布局] <标题>`：布局只在「有两个以上位置参数、且第一个是已知布局」时生效，
  // 所以 `xfm new 我的文章` 仍然是一篇文章，而不是一个叫「我的文章」的布局。
  const positional = (args._ || []).map(String);
  let layout = args.layout ? String(args.layout).toLowerCase() : '';
  let title = positional[0] || '';
  let typo = '';
  if (!layout && positional.length > 1 && NEW_LAYOUTS[positional[0].toLowerCase()]) {
    layout = positional[0].toLowerCase();
    title = positional.slice(1).join(' ');
  } else if (!layout && positional.length > 1) {
    // 第一个词不是布局：整体当作标题（`xfm new 我的 文章` 不该只剩「我的」）
    const guess = Object.keys(NEW_LAYOUTS).find((k) => editDistance(positional[0].toLowerCase(), k) <= 2);
    if (guess) typo = guess;
    title = positional.join(' ');
  }
  if (!layout) layout = 'post';
  if (!NEW_LAYOUTS[layout]) {
    throw new Error(
      `[xfm] 未知布局：${layout}\n  可用：${Object.keys(NEW_LAYOUTS).join(' / ')}（不写默认 post）`
    );
  }
  const spec = NEW_LAYOUTS[layout];

  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:00`;

  if (!title) title = layout === 'page' ? '未命名页面' : '未命名文章';

  // 页面默认落在 content 根目录（URL 就是 /<slug>/），文章与草稿落在 posts/
  // 统一成 URL 风格的正斜杠：Windows 下 --dir=docs\sub 会把反斜杠带进提示里的 URL
  const dir = (args.dir !== undefined ? String(args.dir) : spec.dir)
    .replace(/\\/g, '/')
    .replace(/^\.?\/+|\/+$/g, '');
  if (dir.split('/').includes('..')) {
    throw new Error(`[xfm] --dir 不能跳出内容目录：${args.dir}`);
  }
  const draft = truthy(args.draft) || spec.draft;

  // slug：显式指定优先，否则由标题生成；纯符号标题回落到 post
  const slug =
    String(args.slug || title)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '') || 'post';

  const dirPath = path.join(root, config.contentDir, dir);
  let file = path.join(dirPath, `${slug}.md`);
  // 同名不再直接失败：自动追加 -2 / -3，随时新建同题文章；--force 覆盖原文件
  if (!args.force) {
    let n = 2;
    while (fs.existsSync(file)) file = path.join(dirPath, `${slug}-${n++}.md`);
  }
  const renamed = path.basename(file, '.md') !== slug;

  // 站点 scaffolds/<layout>.md 优先，否则用内置模板
  const tpl = templateFor(root, layout);
  // 脚手架里本来就有 draft 字段：非草稿布局要把它按 false 写回去，
  // 否则从草稿模板改来的 post 会一直是"已发布却不进产物"的状态
  const scaffoldDraft = /^draft\s*:/m.test(tpl.text);
  let text = renderTemplate(tpl.text, { title, date, layout: spec.layout });
  text = normalizeFrontMatter(text);
  // layout / type / draft 由命令里的布局决定：脚手架里写反了（比如 draft.md 里留着
  // draft: false）也要覆盖，否则"草稿"会被直接发布出去
  text = ensureFrontMatter(
    text,
    {
      title: JSON.stringify(String(title)),
      date,
      layout: spec.layout,
      type: spec.type,
      draft: draft ? 'true' : scaffoldDraft ? 'false' : undefined,
    },
    ['layout', 'type', 'draft']
  );

  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  await fs.promises.writeFile(file, text);

  const url = '/' + [dir.replace(/^\/+|\/+$/g, ''), path.basename(file, '.md')].filter(Boolean).join('/') + '/';
  console.log(
    `${paint(C.green, '✓')} 已创建 ${paint(C.cyan, path.relative(root, file))}  ${paint(C.dim, `[${layout}] → ${url}`)}`
  );
  if (tpl.from) console.log(`  ${paint(C.dim, `模板：${tpl.from}`)}`);
  if (renamed) {
    console.log(`  ${paint(C.dim, `同名文件已存在，自动改名为 ${path.basename(file)}（想覆盖原文件用 --force）。`)}`);
  }
  if (typo) {
    console.log(
      `  ${paint(C.dim, `没有名为「${positional[0]}」的布局，已按文章标题处理；想建${typo === 'page' ? '页面' : '内容'}用 xfm new ${typo} <标题>。`)}`
    );
  }
  if (draft) {
    console.log(`  ${paint(C.dim, '草稿状态：不会出现在构建产物里。发布时把 front-matter 的 draft 改成 false 或删掉该行。')}`);
  } else if (spec.type === 'page') {
    console.log(`  ${paint(C.dim, '页面不进文章列表、RSS 与相关推荐；想让它出现在导航里，加进 xfm.config.mjs 的 site.nav。')}`);
  } else {
    console.log(`  ${paint(C.dim, '已是可发布状态：xfm build 即可看到；想先写半成品用 xfm new draft。')}`);
  }
}

/* ------------------------------------------------------------------ */
/* clean                                                               */
/* ------------------------------------------------------------------ */

async function cmdClean(args) {
  const root = path.resolve(args._[0] || process.cwd());
  const config = await loadConfig(root);
  // 先校验再删：outDir 配成 . / .. / ~ 时，递归删除会连源码或父目录一起端掉
  const out = assertOutputDir(root, config.outDir);
  const targets = [out, path.join(root, '.xfm')];
  for (const t of targets) {
    await fs.promises.rm(t, { recursive: true, force: true });
    console.log(`${paint(C.green, '✓')} 已删除 ${paint(C.dim, path.relative(root, t) || t)}`);
  }
}

/* ------------------------------------------------------------------ */
/* info                                                                */
/* ------------------------------------------------------------------ */

async function cmdInfo(args) {
  const root = path.resolve(args._[0] || process.cwd());
  const config = await loadConfig(root);
  console.log(`\n${logo} ${paint(C.dim, 'info')}\n`);
  console.log(`  站点      ${config.site.title}`);
  console.log(`  主题      ${config.theme}`);
  console.log(`  内容目录  ${config.contentDir}`);
  console.log(`  输出目录  ${config.outDir}`);
  console.log(`  配置文件  ${config.__source ? path.relative(root, config.__source) : paint(C.dim, '（默认值）')}`);
  // 插件：配置里显式声明的 + package.json 里自动发现的，都列出来（去重保序）
  const declared = (config.plugins || []).filter((p) => typeof p === 'string');
  const auto = discover(root).map((n) => n.replace(/^(@[^/]+\/)?xfm-plugin-/, ''));
  const plugins = [...new Set([...declared, ...auto])];
  console.log(
    `  插件      ${
      plugins.length
        ? plugins.map((n) => (declared.includes(n) ? n : `${n}${paint(C.dim, '（自动）')}`)).join(', ')
        : paint(C.dim, '无（npm i -D xfm-plugin-xxx 按需安装）')
    }`
  );
  // 部署目标：配置排错时常要确认实际生效的 repo / dest，别让人翻配置文件
  const dep = config.deploy;
  if (!dep || !dep.type) {
    console.log(`  部署      ${paint(C.dim, '未配置（xfm deploy 需要 deploy 字段）')}`);
  } else if (dep.type === 'git') {
    console.log(`  部署      git → ${dep.repo}#${dep.branch || 'gh-pages'}`);
  } else if (dep.type === 'local') {
    console.log(`  部署      local → ${path.resolve(root, dep.dest)}${dep.keep ? '（保留多余文件）' : ''}`);
  } else {
    console.log(`  部署      ${paint(C.yellow, `未知类型 ${dep.type}`)}`);
  }
  console.log(`  Node      ${process.version}  (${require('os').cpus().length} 核)\n`);
}

/* ------------------------------------------------------------------ */
/* doctor                                                              */
/* ------------------------------------------------------------------ */

/** 中英文混排的标题按显示宽度补空格（中文占 2 列） */
function padTitle(s, width) {
  const w = [...s].reduce((n, ch) => n + (/[\u2e80-\u9fff\uff00-\uffef]/.test(ch) ? 2 : 1), 0);
  return s + ' '.repeat(Math.max(0, width - w));
}

async function cmdDoctor(args) {
  const root = path.resolve(args._[0] || process.cwd());
  const { runDoctor } = require('../lib/cli/doctor');
  const links = !(truthy(args['no-links']) || args.links === 'false');
  const report = await runDoctor(root, { links });

  if (truthy(args.json)) {
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) process.exitCode = 1;
    return report;
  }

  console.log(`\n${logo} ${paint(C.dim, 'doctor')}  ${paint(C.dim, root)}\n`);
  const icons = { ok: paint(C.green, '✓'), warn: paint(C.yellow, '!'), error: paint(C.red, '✗') };
  const counts = { ok: 0, warn: 0, error: 0 };
  for (const c of report.checks) {
    counts[c.level] = (counts[c.level] || 0) + 1;
    console.log(`  ${icons[c.level] || '?'} ${padTitle(c.title, 10)}  ${c.level === 'error' ? paint(C.red, c.message) : c.level === 'warn' ? paint(C.yellow, c.message) : c.message}`);
    for (const line of c.detail || []) console.log(`      ${paint(C.dim, line)}`);
  }
  const summary = [
    `${counts.ok} 项通过`,
    counts.warn ? `${counts.warn} 项警告` : '',
    counts.error ? `${counts.error} 项错误` : '',
  ].filter(Boolean).join('，');
  const tail = `xfm v${report.coreVersion}${report.pages ? ` · ${report.pages} 个页面` : ''}${links ? '' : ' · 已跳过链接检查'}`;
  console.log(`\n  ${report.ok ? paint(C.green, '体检通过') : paint(C.red, '体检未通过')}：${summary}  ${paint(C.dim, `(${tail})`)}`);
  if (!report.ok) console.log(paint(C.dim, '  按上面的提示修复后重新运行 xfm doctor\n'));
  else console.log('');
  if (!report.ok) process.exitCode = 1;
  return report;
}

/* ------------------------------------------------------------------ */
/* create（脚手架）                                                     */
/* ------------------------------------------------------------------ */

async function cmdCreate(args) {
  const { scaffold } = require('../lib/cli/scaffold');
  await scaffold(args);
}

/* ------------------------------------------------------------------ */
/* deploy                                                              */
/* ------------------------------------------------------------------ */

async function cmdDeploy(args) {
  const root = path.resolve(args._[0] || process.cwd());
  const config = await loadConfig(root);
  const { runDeploy, shouldBuild } = require('../lib/cli/deploy');

  // 默认先构建（保证产物新鲜）；--no-build / --dry-run 跳过构建：
  // dry-run 承诺不改动任何东西，构建会重写 dist 与缓存，所以只看现有产物。
  if (shouldBuild(args)) {
    await cmdBuild(args);
    console.log('');
  }

  console.log(`${logo} ${paint(C.dim, 'deploy')}`);
  const res = await runDeploy({ root, config, args });

  if (res.dryRun) {
    console.log(`  ${paint(C.yellow, '◇')} 试运行（--dry-run），未做任何改动`);
  }
  if (res.type === 'git') {
    console.log(`  ${paint(C.green, '✓')} 目标      ${paint(C.cyan, res.target)}`);
    console.log(`  ${paint(C.green, '✓')} 提交      ${res.message}${res.sha ? paint(C.dim, ` (${res.sha})`) : ''}`);
    if (!res.dryRun) console.log(`  ${paint(C.dim, '  产物已强推为该分支的最新提交（孤儿历史，只含静态文件）')}`);
  } else {
    console.log(`  ${paint(C.green, '✓')} 目标      ${paint(C.cyan, res.target)}`);
    console.log(`  ${paint(C.green, '✓')} 变化      新增 ${res.copied}，更新 ${res.updated}，未变 ${res.unchanged}${res.deleted ? `，删除 ${res.deleted}` : ''}`);
    if (!res.copied && !res.updated && !res.deleted) console.log(`  ${paint(C.dim, '  目标目录已是最新状态')}`);
  }
  console.log('');
}

const COMMANDS = { build: cmdBuild, dev: cmdDev, new: cmdNew, clean: cmdClean, info: cmdInfo, doctor: cmdDoctor, create: cmdCreate, deploy: cmdDeploy, help };

// 别名：来自 Hexo 的使用习惯（hexo init / hexo generate / hexo server），
// 让 npx xfm init 这类最自然的手势直接生效，而不是丢一份帮助就退出。
const ALIASES = {
  init: 'create',
  generate: 'build',
  gen: 'build',
  serve: 'dev',
  server: 'dev',
  preview: 'dev',
};

function editDistance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    prev = cur;
  }
  return prev[b.length];
}

/** 未知命令时给一个最可能的候选：前缀命中优先，其次编辑距离足够近 */
function suggestCommand(name) {
  const pool = [...Object.keys(COMMANDS).filter((k) => k !== 'help'), ...Object.keys(ALIASES)];
  const lower = name.toLowerCase();
  const prefix = pool.filter((k) => k.startsWith(lower) && k !== lower).sort((a, b) => a.length - b.length)[0];
  if (prefix) return prefix;
  let best = null;
  let bestD = Infinity;
  for (const k of pool) {
    const d = editDistance(lower, k);
    if (d < bestD) { best = k; bestD = d; }
  }
  return bestD <= 2 ? best : null;
}

async function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0];
  const args = parseArgs(argv.slice(1));

  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') return help();
  if (cmd === '--version' || cmd === '-v' || cmd === 'version') {
    return console.log(require('../package.json').version);
  }

  // 未知选项（xfm --port=4173 这类把选项当命令写）
  if (cmd.startsWith('-')) {
    console.error(`\n${paint(C.red, '✗')} 未知选项：${paint(C.bold, cmd)}`);
    console.error(paint(C.dim, '  用 xfm <命令> [选项]，例如 xfm dev --port=4173；查看 xfm --help\n'));
    process.exit(1);
  }

  // 别名解析：init → create，generate → build，serve/preview → dev
  // 用 own property 判定：否则 xfm constructor / toString 会命中原型链上的函数
  const own = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);
  const resolved = own(COMMANDS, cmd) ? cmd : own(ALIASES, cmd) ? ALIASES[cmd] : null;
  const fn = resolved ? COMMANDS[resolved] : null;
  if (!fn) {
    console.error(`\n${paint(C.red, '✗')} 未知命令：${paint(C.bold, cmd)}`);
    const guess = suggestCommand(cmd);
    if (guess) console.error(`  你是不是想用 ${paint(C.cyan, 'xfm ' + guess)}？`);
    console.error(paint(C.dim, '  运行 xfm --help 查看全部命令\n'));
    process.exit(1);
  }
  try {
    await fn(args);
  } catch (e) {
    const msg = String((e && e.message) || e);
    // 引擎主动抛出的 [xfm] 错误已经写明怎么修，不必再糊一屏调用栈
    const detail = msg.startsWith('[xfm]') ? msg : e.stack || msg;
    console.error(`\n${paint(C.red, '✗ 出错了')}\n${detail}\n`);
    process.exit(1);
  }
}

function help(code = 0) {
  const pkg = require('../package.json');
  console.log(`
${logo} v${pkg.version} ${paint(C.dim, '— 极致性能的静态站点生成器')}

${paint(C.bold, '用法')}
  xfm <命令> [选项]

${paint(C.bold, '命令')}
  dev [目录]           启动开发服务器，文件变更秒级热更新
  build [目录]         生产构建（多线程并行渲染）
  new [布局] <标题>    新建内容：post 文章（默认）/ page 页面 / draft 草稿
  create [目录]        创建新站点（--template=blog|docs）
  clean [目录]         清理 dist 与增量缓存
  info [目录]          查看站点配置
  doctor [目录]        体检：Node / 配置 / base / 主题 / 插件 / 站内死链
  deploy [目录]        构建并部署：git 推远程分支 / local 同步本地目录

${paint(C.bold, '别名')}
  init = create        generate / gen = build        serve / server / preview = dev

${paint(C.bold, '选项')}
  --port=4173          dev 端口（默认 4173）
  --incremental        build 时启用增量缓存，不改变生产与草稿语义
  --dev                等价于 --incremental（兼容旧用法）
  --drafts             build 时包含草稿
  --no-drafts          build 时排除草稿（覆盖 buildDrafts 配置）
  --scheduled          build 时包含未来日期的文章（定时发布）
  --no-scheduled       build 时排除未来日期的文章（覆盖 buildScheduled 配置）
  --template=docs      create 时使用文档模板
  --layout=page        new 的布局，等价于写在标题前的 post / page / draft
  --dir=posts          new 的落地目录（page 默认在 content 根目录）
  --slug=hello         new 的文件名，默认由标题生成
  --draft              new 时生成草稿（默认直接可发布）
  --force              new 时覆盖同名文件，而不是自动编号
  --no-build           deploy 跳过构建，直接部署现有 dist
  --dry-run            deploy 跳过构建，只打印计划，不做任何改动
  --json               doctor 输出 JSON 报告（供 CI / 脚本消费）
  --no-links           doctor 跳过渲染与站内死链检查（只做静态检查，更快）
  --force              deploy 确认强推 main / master / trunk 等源码分支
  --message=txt        deploy 的 git 提交信息（默认 xfm deploy + 当前时间）
  --keep               deploy local 模式保留目标目录里的多余文件
  -h, --help           帮助
  -v, --version        显示版本号

${paint(C.bold, '示例')}
  xfm create my-blog --template=blog
  xfm init my-blog            # 同 create，Hexo 习惯
  cd my-blog && xfm dev

  xfm new "你好世界"           # content/posts/你好世界.md
  xfm new page about          # content/about.md      → /about/
  xfm new draft "写一半的想法"  # 带 draft: true，生产构建不输出
  xfm new page intro --dir=docs        # content/docs/intro.md → /docs/intro/

  xfm deploy                            # 先 build，再按 deploy 配置发布
  xfm deploy --dry-run                  # 只看计划不发布
`);
  process.exit(code);
}

if (require.main === module) main();

module.exports = { parseArgs, cmdBuild };
