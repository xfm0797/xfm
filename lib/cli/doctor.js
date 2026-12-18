'use strict';
/**
 * xfm doctor —— 一条命令把站点里容易踩的坑查一遍
 * -------------------------------------------------------------------
 * 检查项（每项给出 ok / warn / error 与可执行的修复建议）：
 *   node     Node 版本是否满足 package.json engines
 *   config   配置文件能否加载、站点标题等
 *   outdir   输出目录是否安全（不能是站点根 / 上级 / 系统目录 / .xfm）
 *   base     site.base 写法与 site.url 的搭配（子路径部署最容易错的地方）
 *   theme    主题解析、theme.json 能力清单、内容用到的布局是否都存在
 *   plugins  插件能否加载、版本 / API 版本 / peer 范围是否兼容
 *   content  内容目录、页面数量、定时发布提示
 *   lint     模板里引用了但上下文没有的根变量（静态扫描，只警告）
 *   i18n     主题声明的语言是否有词典、模板 t('key') 在各语言词典里是否齐全
 *   links    渲染到内存（不写盘）后扫描站内链接，对不上任何产物的算死链
 *
 * 只读：doctor 不写 dist、不动 .xfm 缓存，纯粹做诊断。
 * 退出码：有 error 时 1，否则 0（warn 不影响退出码）。
 */

const fs = require('fs');
const path = require('path');
const { loadConfig, hasConfig } = require('../engine/config');
const { Site, resolveTheme } = require('../engine/site');
const { Theme } = require('../engine/theme');
const { discover, API_VERSION, isPluginPackage } = require('../engine/plugins');
const { normalizeBase } = require('../engine/url');
const { assertOutputDir } = require('../engine/paths');
const { buildContext } = require('../engine/render');

const CORE = require('../../package.json');
const CORE_VERSION = CORE.version;

/** 常见插件产物：与 deadlinks 插件保持同一份白名单，避免因插件顺序/缺装误报 */
const KNOWN_OUTPUTS = [
  'sitemap.xml',
  'robots.txt',
  'feed.xml',
  'feed.json',
  'search.json',
  'llms.txt',
  'llms-full.txt',
  'manifest.webmanifest',
  'sw.js',
  'offline.html',
  'icon.svg',
  'stats.json',
  '404.html',
];

const RE_LINK = /\s(?:href|src)\s*=\s*"([^"]*)"|\s(?:href|src)\s*=\s*'([^']*)'/gi;
const SKIP_SCHEME = /^(?:[a-z][\w+.-]*:|\/\/)/i; // http:、mailto:、data:、//cdn…

/* ------------------------------------------------------------------ */
/* 极简 semver（只覆盖 peerDependencies 里常见的写法）                   */
/* ------------------------------------------------------------------ */

function toVer(v) {
  const m = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(String(v == null ? '' : v).trim());
  return m ? [Number(m[1]), Number(m[2] || 0), Number(m[3] || 0)] : null;
}

function cmpVer(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

/** version 是否满足 range（支持 >= <= > < = ^ ~、空格取与、|| 取或） */
function satisfies(version, range) {
  const ver = toVer(version);
  if (!ver) return false;
  const groups = String(range || '').split('||');
  return groups.some((g) => {
    const parts = g.trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return true;
    return parts.every((p) => {
      const m = /^(>=|<=|>|<|=|\^|~)?\s*v?(\d+(?:\.\d+){0,2})$/.exec(p);
      if (!m) return true; // 不认识的写法不误报
      const op = m[1] || '=';
      const n = toVer(m[2]);
      const c = cmpVer(ver, n);
      if (op === '>=') return c >= 0;
      if (op === '<=') return c <= 0;
      if (op === '>') return c > 0;
      if (op === '<') return c < 0;
      if (op === '=') return c === 0;
      if (op === '^') {
        if (c < 0) return false;
        if (n[0] > 0) return ver[0] === n[0];
        if (n[1] > 0) return ver[0] === 0 && ver[1] === n[1];
        return ver[0] === 0 && ver[1] === 0 && ver[2] === n[2];
      }
      if (op === '~') {
        if (c < 0) return false;
        return ver[0] === n[0] && ver[1] === n[1];
      }
      return true;
    });
  });
}

/* ------------------------------------------------------------------ */
/* 站内死链扫描（与 xfm-plugin-deadlinks 同规则，内置于 doctor）           */
/* ------------------------------------------------------------------ */

async function scanLinks(site, config) {
  const base = normalizeBase((config.site || {}).base);
  const dlCfg = config.deadlinks || {};
  const ignore = (dlCfg.ignore || []).map((it) => (it instanceof RegExp ? it : String(it)));
  const ignored = (u) => ignore.some((it) => (it instanceof RegExp ? it.test(u) : u.startsWith(it)));

  const dec = (u) => {
    try { return decodeURI(u); } catch (e) { return u; }
  };
  const ok = new Set(['/']);
  const add = (p) => {
    const clean = dec('/' + String(p).replace(/\\/g, '/').replace(/^\/+/, ''));
    ok.add(clean);
    if (clean.endsWith('/index.html')) {
      const dir = clean.slice(0, -'index.html'.length);
      ok.add(dir);
      ok.add(dir.replace(/\/$/, ''));
    }
  };

  for (const p of site.pages || []) {
    add(p.url);
    const u = dec(p.url);
    ok.add(u);
    ok.add(u.replace(/\/$/, ''));
    if (u.endsWith('/')) ok.add(u + '/index.html');
  }
  try {
    const { themeAssets, publicFiles, contentAssets } = await site.assets();
    for (const a of themeAssets) add(a.dest);
    for (const f of publicFiles) add(f.dest);
    for (const f of contentAssets || []) add(f.dest);
  } catch (e) { /* 资源清单拿不到就只比页面 */ }
  for (const f of site.extraFiles || []) add(f.path);
  for (const f of KNOWN_OUTPUTS) add(f);
  // doctor 只读：sitemap / robots.txt 之类即使没装插件也会被模板链接到，按白名单放行

  const toBare = (raw, pageUrl) => {
    let u = String(raw).trim();
    if (!u || u.startsWith('#')) return null;
    if (SKIP_SCHEME.test(u)) return null;
    // 相对地址、带 query/hash 的地址都丢给 URL 解析成 pathname
    if (!u.startsWith('/') || u.includes('#') || u.includes('?')) {
      try {
        u = new URL(u, 'http://x.invalid' + (pageUrl || '/')).pathname;
      } catch (e) {
        return null;
      }
    }
    try { u = decodeURI(u); } catch (e) { /* 保留原样 */ }
    if (base !== '/') {
      const bare = base.slice(0, -1);
      if (u === bare) u = '/';
      else if (u.startsWith(base)) u = '/' + u.slice(base.length);
    }
    return u;
  };

  const dead = [];
  const seen = new Set();
  let scanned = 0;
  for (const p of site.pages || []) {
    if (!p.html) continue;
    scanned++;
    RE_LINK.lastIndex = 0;
    let m;
    while ((m = RE_LINK.exec(p.html))) {
      const raw = m[1] !== undefined ? m[1] : m[2];
      const u = toBare(raw, p.url);
      if (!u || ignored(u)) continue;
      const hit = ok.has(u) || ok.has(u.replace(/\/$/, '') + '/') || ok.has(u.replace(/\/$/, '') + '/index.html');
      if (hit) continue;
      if (seen.has(u)) continue;
      seen.add(u);
      dead.push({ from: p.url, href: u });
    }
  }
  return { dead, scanned };
}

/* ------------------------------------------------------------------ */
/* 主流程                                                              */
/* ------------------------------------------------------------------ */

/**
 * @param {string} root 站点根目录
 * @param {{links?: boolean}} opts links=false 跳过渲染与链接扫描（只做静态检查）
 * @returns {Promise<object>} 报告
 */
async function runDoctor(root, opts = {}) {
  const absRoot = path.resolve(root || process.cwd());
  const checks = [];
  const add = (id, level, title, message, detail) => {
    const item = { id, level, title, message };
    if (detail && detail.length) item.detail = detail;
    checks.push(item);
    return item;
  };
  const report = (extra = {}) => ({
    ok: !checks.some((c) => c.level === 'error'),
    root: absRoot,
    coreVersion: CORE_VERSION,
    apiVersion: API_VERSION,
    node: process.version,
    checks,
    ...extra,
  });

  // ---- 1. Node 版本 ----
  const nodeRange = (CORE.engines && CORE.engines.node) || '>=18.0.0';
  if (satisfies(process.versions.node, nodeRange)) {
    add('node', 'ok', 'Node 版本', `${process.version}（要求 ${nodeRange}）`);
  } else {
    add('node', 'error', 'Node 版本', `${process.version} 不满足要求 ${nodeRange}，请升级 Node.js`);
  }

  // ---- 2. 配置 ----
  let config;
  try {
    config = await loadConfig(absRoot);
  } catch (e) {
    add('config', 'error', '配置', `读取配置失败：${String(e.message || e).split('\n')[0]}`, String(e.message || e).split('\n').slice(1));
    return report();
  }
  const siteConf = config.site || {};
  if (hasConfig(absRoot)) {
    const src = config.__source ? path.relative(absRoot, config.__source) : 'package.json（xfm 字段）';
    add('config', 'ok', '配置', `${src} · 站点「${siteConf.title || '未命名'}」`);
  } else {
    add('config', 'warn', '配置', '未找到配置文件（xfm.config.mjs / .js / .cjs / .json 或 package.json 的 "xfm" 字段），使用默认配置');
  }

  // ---- 3. 输出目录安全 ----
  try {
    const out = assertOutputDir(absRoot, config.outDir || 'dist');
    add('outdir', 'ok', '输出目录', `${path.relative(absRoot, out) || out}（不会覆盖源码或系统目录）`);
  } catch (e) {
    add('outdir', 'error', '输出目录', String(e.message || e).replace(/^\[xfm\]\s*/, ''));
  }

  // ---- 4. base 与 site.url ----
  {
    const rawBase = siteConf.base;
    const base = normalizeBase(rawBase);
    const url = String(siteConf.url || '').trim();
    const detail = [];
    let level = 'ok';
    const rawStr = rawBase == null ? '' : String(rawBase).trim();
    if (rawStr && rawStr !== base && rawStr !== '.') {
      level = 'warn';
      detail.push(`site.base 当前写作 "${rawStr}"，实际按 "${base}" 生效（应以 / 开头并以 / 结尾）`);
    }
    if (!url) {
      if (base !== '/') {
        level = 'warn';
        detail.push(`配置了子路径 ${base} 但未设置 site.url：RSS / sitemap / canonical 无法生成绝对地址`);
      } else {
        detail.push('未配置 site.url：RSS / sitemap / canonical / 分享链接只能输出相对地址（发布前建议补上，如 https://example.com）');
      }
    } else {
      const m = /^(https?):\/\/([^/]+)(\/.*)?$/i.exec(url);
      if (!m) {
        level = 'warn';
        detail.push(`site.url "${url}" 不是 http(s)://域名 形式，拼出的绝对地址可能无效`);
      } else {
        const extraPath = (m[3] || '').replace(/\/+$/, '');
        if (extraPath) {
          if (base !== '/' && extraPath + '/' === base) {
            level = 'warn';
            detail.push(`site.url 已带路径 ${extraPath}，与 site.base=${base} 叠加会重复前缀（应写 ${m[1]}://${m[2]}）`);
          } else {
            detail.push(`site.url 带路径 ${extraPath}：绝对地址会拼成 ${url} + base + 页面路径，确认这是预期`);
          }
        }
        if (url.endsWith('/')) detail.push('site.url 结尾的 / 会被自动去掉，写不写都行');
      }
    }
    add('base', level, 'base 配置', `base ${base} · site.url ${url || '未配置'}`, detail);
  }

  // ---- 5. 主题 ----
  let theme = null;
  let themeDir = null;
  let themeLevel = 'ok';
  const themeDetail = [];
  let themeMsg = '';
  try {
    themeDir = resolveTheme(absRoot, config.theme);
    theme = await Theme.load(themeDir, config.site);
    const pkgFile = path.join(themeDir, 'package.json');
    let pkg = null;
    try { pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8')); } catch (e) { /* 非包主题 */ }
    if (pkg && /^xfmpress-theme-/.test(pkg.name || '') && pkg.version) {
      themeMsg = `${pkg.name}@${pkg.version}`;
    } else {
      const builtinDir = path.resolve(__dirname, '..', '..', 'themes');
      themeMsg = themeDir.startsWith(builtinDir) ? `内置主题 ${path.basename(themeDir)}` : `主题 ${path.relative(absRoot, themeDir) || themeDir}`;
    }
  } catch (e) {
    const lines = String(e.message || e).split('\n');
    add('theme', 'error', '主题', lines[0].replace(/^\[xfm\]\s*/, ''), lines.slice(1));
    theme = null;
  }

  // theme.json 能力清单：缺失只是警告（旧主题回退到模板源码探测）
  let manifest = null;
  if (theme) {
    const mf = path.join(themeDir, 'theme.json');
    if (!fs.existsSync(mf)) {
      themeLevel = 'warn';
      themeDetail.push('缺少 theme.json 能力清单：分页/列表页判断会回退到模板源码探测，建议主题补充 theme.json');
    } else {
      try {
        manifest = JSON.parse(fs.readFileSync(mf, 'utf8'));
        if (!manifest || typeof manifest !== 'object') throw new Error('内容不是对象');
        const caps = manifest.capabilities && typeof manifest.capabilities === 'object' ? manifest.capabilities : null;
        if (!caps) {
          themeLevel = 'warn';
          themeDetail.push('theme.json 缺少 capabilities 字段（应声明 listing / toc / search 等主题能力）');
        }
        const touched = [];
        for (const [k, v] of Object.entries(caps || {})) {
          if (v === true) touched.push(k);
          else if (Array.isArray(v)) touched.push(`${k}[${v.join(',')}]`);
        }
        themeMsg += ` · 能力清单 theme.json${touched.length ? `（${touched.join(' ')}）` : ''}`;
        // 声明了 layouts 映射就核对文件是否存在
        if (manifest.layouts && typeof manifest.layouts === 'object') {
          const missing = [];
          for (const file of Object.values(manifest.layouts)) {
            if (!theme.has(file)) missing.push(String(file));
          }
          if (missing.length) {
            themeLevel = 'error';
            themeDetail.push(`theme.json 声明的模板不存在：${missing.join(', ')}`);
          }
        }
      } catch (e) {
        themeLevel = 'error';
        themeDetail.push(`theme.json 解析失败：${e.message}`);
      }
    }
  }

  // ---- 6. 插件 ----
  const site = new Site(config, absRoot, { mode: 'production', incremental: false });
  if (theme) site.theme = theme;
  const loadErrors = [];
  const tryLoad = (spec) => {
    try {
      site.plugins.load(spec, absRoot);
    } catch (e) {
      loadErrors.push({ spec: typeof spec === 'string' ? spec : '[inline]', message: String(e.message || e) });
    }
  };
  for (const spec of config.plugins || []) tryLoad(spec);
  for (const pkg of discover(absRoot)) tryLoad(pkg);
  const pluginsDir = path.join(absRoot, 'plugins');
  if (fs.existsSync(pluginsDir)) {
    let files = [];
    try { files = fs.readdirSync(pluginsDir).filter((f) => f.endsWith('.js')).sort(); } catch (e) { /* ignore */ }
    for (const f of files) tryLoad(path.join(pluginsDir, f));
  }

  const pluginInfos = [];
  {
    let level = 'ok';
    const detail = [];
    for (const p of site.plugins.plugins) {
      let pkg = null;
      if (p.__file) {
        try {
          const j = JSON.parse(fs.readFileSync(path.join(path.dirname(p.__file), 'package.json'), 'utf8'));
          if (j && j.name && isPluginPackage(j.name)) pkg = j;
        } catch (e) { /* 本地裸插件 */ }
      }
      const info = {
        name: p.name,
        version: p.version || (pkg && pkg.version) || '',
        apiVersion: p.apiVersion === undefined || p.apiVersion === null ? null : Number(p.apiVersion),
        peer: (pkg && pkg.peerDependencies && pkg.peerDependencies.xfmpress) || '',
        file: p.__file || '',
      };
      pluginInfos.push(info);
      if (info.peer && !satisfies(CORE_VERSION, info.peer)) {
        level = 'warn';
        detail.push(`插件 ${info.name} 声明 peerDependencies.xfmpress "${info.peer}"，当前内核 ${CORE_VERSION} 可能不兼容，建议升级插件或内核`);
      }
    }
    if (loadErrors.length) {
      level = 'error';
      for (const err of loadErrors) {
        const lines = err.message.split('\n');
        detail.push(`加载 ${err.spec} 失败：${lines[0].replace(/^\[xfm\]\s*/, '')}`, ...lines.slice(1).map((l) => `  ${l.trim()}`));
      }
      add('plugins', level, '插件', `${loadErrors.length} 个插件加载失败`, detail);
    } else if (!pluginInfos.length) {
      add('plugins', 'ok', '插件', '未加载插件（可选安装 xfm-plugin-xxx，装上即自动生效）');
    } else {
      const list = pluginInfos
        .map((p) => `${p.name}${p.version ? '@' + p.version : ''}（API v${p.apiVersion == null ? 1 : p.apiVersion}${p.apiVersion == null ? ' 默认' : ''}）`)
        .join('，');
      add('plugins', level, '插件', `${pluginInfos.length} 个：${list}`, detail);
    }
  }

  // ---- 7. 内容 / 布局 / 渲染 / 死链 ----
  let collected = false;
  if (theme) {
    try {
      await site.collect();
      collected = true;
    } catch (e) {
      const lines = String(e.message || e).split('\n');
      add('content', 'error', '内容', `收集内容失败：${lines[0].replace(/^\[xfm\]\s*/, '')}`, lines.slice(1));
    }
  }

  let missingLayouts = [];
  if (collected) {
    missingLayouts = [...new Set(site.pages.map((p) => p.layout).filter(Boolean))].filter((layout) => {
      try { return !theme.has(layout); } catch (e) { return true; }
    });

    const contentDir = path.resolve(absRoot, config.contentDir || 'content');
    const contentPages = site.pages.filter((p) => p.rel);
    const generated = site.pages.length - contentPages.length;
    if (!fs.existsSync(contentDir)) {
      add('content', 'error', '内容', `内容目录不存在：${config.contentDir || 'content'}`);
    } else if (!contentPages.length) {
      add('content', 'error', '内容', `内容目录里没有页面：${config.contentDir || 'content'}（用 xfm new 新建一篇）`);
    } else {
      const detail = [];
      if (site.scheduledCount) detail.push(`${site.scheduledCount} 篇文章日期在未来，生产构建不会输出（xfm build --scheduled 可包含）`);
      add(
        'content',
        'ok',
        '内容',
        `${contentPages.length} 个内容页${generated ? `，生成 ${generated} 个索引/分页/聚合页` : ''}`,
        detail
      );
    }
  }

  if (theme) {
    if (missingLayouts.length) {
      themeLevel = 'error';
      themeDetail.push(`以下布局在主题里找不到：${missingLayouts.join(', ')}（检查 front-matter 的 layout 或 defaults.layout）`);
    }
    add('theme', themeLevel, '主题', themeMsg || path.basename(themeDir), themeDetail);
  }

  // ---- 模板未定义变量 lint（静态扫描，只警告不阻断） ----
  if (theme && collected) {
    try {
      const known = Object.keys(buildContext({ view: { data: {}, title: '' }, bodyHtml: '', headings: [], site: {} }));
      const issues = theme.lint(known);
      const strict = !!(config.templates && config.templates.strict);
      if (!issues.length) {
        add('lint', 'ok', '模板变量', `模板引用的变量都在上下文中${strict ? '（templates.strict 已开启）' : ''}`);
      } else {
        const total = issues.reduce((n, it) => n + it.ids.length, 0);
        add(
          'lint',
          'warn',
          '模板变量',
          `${issues.length} 个模板引用了 ${total} 个未定义变量（渲染时为空${strict ? '，strict 模式下会直接报错' : ''}）`,
          issues.map((it) => `${it.file}: ${it.ids.join(', ')}`)
        );
      }
    } catch (e) {
      add('lint', 'warn', '模板变量', `lint 未完成：${String(e.message || e).split('\n')[0]}`);
    }
  }

  // ---- 主题文案 i18n：模板 t('key') 在各语言词典里是否齐全 ----
  if (theme && collected) {
    const dictLangs = Object.keys(theme.i18n || {});
    const declRaw = theme.capability('i18n');
    const declared = Array.isArray(declRaw) ? declRaw : [];
    if (dictLangs.length || declared.length) {
      const keys = theme.i18nKeys();
      const detail = [];
      let level = 'ok';
      if (!dictLangs.length) {
        detail.push(`主题声明支持 i18n（${declared.join(' / ')}），但没有 i18n/<lang>.json 词典，模板文案不会随页面语言切换`);
        add('i18n', 'warn', '主题文案', '未找到主题词典', detail);
      } else {
        for (const l of declared) {
          if (!theme.i18n[l]) {
            level = 'warn';
            detail.push(`声明的语言 ${l} 没有对应词典（i18n/${l}.json）`);
          }
        }
        for (const l of dictLangs) {
          const dict = theme.i18n[l];
          const hasKey = (k) => Object.keys(dict).some((dk) => dk === k || dk.startsWith(k + '.'));
          const miss = keys.filter((k) => !hasKey(k));
          if (miss.length) {
            level = 'warn';
            detail.push(`${l} 缺少 ${miss.length} 个词条：${miss.join(', ')}`);
          }
        }
        if (level === 'ok') {
          add('i18n', 'ok', '主题文案', `${dictLangs.length} 种语言（${dictLangs.join(' / ')}），模板引用 ${keys.length} 个词条，无缺失`);
        } else {
          add('i18n', level, '主题文案', `词典与模板不一致（${dictLangs.length} 种语言，模板引用 ${keys.length} 个词条）`, detail);
        }
      }
    }
  }

  let rendered = false;
  const wantLinks = opts.links !== false;
  if (collected && wantLinks && !missingLayouts.length) {
    try {
      await site.prepare();
      await site.renderAll();
      await site.collectExtras();
      rendered = true;
    } catch (e) {
      const lines = String(e.message || e).split('\n');
      add('render', 'error', '渲染', `渲染失败：${lines[0].replace(/^\[xfm\]\s*/, '')}`, lines.slice(1));
    }
  }

  if (rendered) {
    try {
      const { dead, scanned } = await scanLinks(site, config);
      const limit = Math.min(20, Math.max(1, Number((config.deadlinks || {}).limit) || 20));
      if (!dead.length) {
        add('links', 'ok', '站内链接', `检查 ${scanned} 个页面，未发现站内死链`);
      } else {
        const detail = dead.slice(0, limit).map((d) => `${d.href}  ← ${d.from}`);
        if (dead.length > limit) detail.push(`… 其余 ${dead.length - limit} 条省略`);
        add('links', 'error', '站内链接', `发现 ${dead.length} 处站内死链`, detail);
      }
    } catch (e) {
      add('links', 'warn', '站内链接', `链接检查未完成：${String(e.message || e).split('\n')[0]}`);
    }
  } else if (collected && wantLinks && !missingLayouts.length) {
    // 渲染失败时已在 render 里报错，这里不重复
  } else if (wantLinks && missingLayouts.length) {
    add('links', 'warn', '站内链接', '主题缺少布局，未能完成渲染，跳过链接检查');
  }

  const pagesForSummary = collected ? site.pages.length : 0;
  return report({ pages: pagesForSummary, plugins: pluginInfos, theme: themeDir || null, scheduled: site.scheduledCount || 0 });
}

module.exports = { runDoctor, satisfies, scanLinks };
