'use strict';
/**
 * 主题加载器
 * -------------------------------------------------------------------
 * 主题目录结构：
 *   theme.config.js   可选，暴露 layout 映射与 hooks
 *   layouts/          页面骨架（可 extend base.html）
 *   partials/         局部片段
 *   assets/           静态资源（打包时复制到站点 assets/）
 *
 * 支持 {% extend "base.html" %} + {% block name %} 覆盖，
 * 编译期拼接，运行期零额外开销。
 */

const fs = require('fs');
const path = require('path');
const { compile, lintTemplate } = require('./template');
const { applyBase } = require('./url');

/** 把嵌套的 i18n JSON 拍平成点分键：{ ui: { search: { label: '…' } } } → { 'ui.search.label': '…' } */
function flattenDict(obj, prefix, out) {
  for (const k of Object.keys(obj || {})) {
    const v = obj[k];
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flattenDict(v, key, out);
    else out[key] = String(v == null ? '' : v);
  }
  return out;
}

class Theme {
  constructor(dir, site) {
    this.dir = dir;
    this.site = site;
    this.config = {};
    this.manifest = null; // theme.json 能力清单（可选；缺失时回退到模板源码探测）
    this.strictTemplates = false; // 模板 strict 模式（配置 templates.strict: true 时打开）
    this.i18n = {}; // 主题文案词典：lang → { '点分键': '文案' }（来自 i18n/<lang>.json）
    this.fileCache = new Map(); // absPath -> { mtime, source, blocks }
    this.tplCache = new Map(); // absPath -> render fn
    this.includeIndex = new Map(); // include 名称 -> 绝对路径（避免每页 existsSync）
  }

  static async load(dir, site) {
    const theme = new Theme(dir, site);
    const cfgFile = path.join(dir, 'theme.config.js');
    if (fs.existsSync(cfgFile)) {
      delete require.cache[require.resolve(cfgFile)];
      const mod = require(cfgFile);
      theme.config = typeof mod === 'function' ? mod(site) : mod;
    }
    // 能力清单：声明主题支持哪些能力（listing / taxonomy / toc / search / i18n…），
    // 让引擎不必靠读模板源码猜（旧主题没有该文件时行为不变）
    const mf = path.join(dir, 'theme.json');
    if (fs.existsSync(mf)) {
      try {
        const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
        if (m && typeof m === 'object' && !Array.isArray(m)) theme.manifest = m;
      } catch (e) {
        // 清单损坏不阻断构建：回退到源码探测，`xfm doctor` 会报告具体错误
      }
    }
    // 主题文案：i18n/<lang>.json → 拍平成点分键，模板里用 {{ t('key') }} 取
    const i18nDir = path.join(dir, 'i18n');
    if (fs.existsSync(i18nDir)) {
      for (const f of fs.readdirSync(i18nDir).filter((n) => n.endsWith('.json')).sort()) {
        try {
          const obj = JSON.parse(fs.readFileSync(path.join(i18nDir, f), 'utf8'));
          if (obj && typeof obj === 'object' && !Array.isArray(obj)) theme.i18n[f.slice(0, -5)] = flattenDict(obj, '', {});
        } catch (e) {
          // 词典损坏同样不阻断构建；doctor 的 i18n 检查会报出
        }
      }
    }
    return theme;
  }

  /** 按语言挑词典：精确匹配 → 大小写/下划线归一 → 主语言前缀（zh-CN 匹配 zh）→ zh-CN → 第一个 */
  _dictFor(lang) {
    const langs = Object.keys(this.i18n || {});
    if (!langs.length) return null;
    const want = String(lang || '').trim().replace(/_/g, '-');
    if (want && this.i18n[want]) return this.i18n[want];
    const low = want.toLowerCase();
    const base = low.split('-')[0];
    for (const l of langs) if (l.toLowerCase() === low) return this.i18n[l];
    if (base) for (const l of langs) if (l.toLowerCase().split('-')[0] === base) return this.i18n[l];
    return this.i18n['zh-CN'] || this.i18n['en'] || this.i18n[langs[0]];
  }

  /**
   * 取主题文案
   * - 精确键：t('pager.prev') → "上一页"
   * - 前缀键：该键本身不是字符串、但有子键时返回 { 子键: 文案 }（如 t('ui') 输出整组给前端脚本）
   * - vars 插值：{n} / {count} 等占位符替换
   * - 当前语言缺失时回退到 zh-CN / en，再没有则返回键名本身（便于发现漏翻）
   * @param {string} key
   * @param {string} [lang] 页面语言（默认站点语言）
   * @param {object} [vars]
   * @returns {string|object}
   */
  t(key, lang, vars) {
    const k = String(key == null ? '' : key);
    const useLang = lang || (this.site && this.site.lang) || 'zh-CN';
    const dict = this._dictFor(useLang);
    if (!dict) return k;
    let v = Object.prototype.hasOwnProperty.call(dict, k) ? dict[k] : undefined;
    if (v === undefined) {
      const prefix = k + '.';
      const out = {};
      let n = 0;
      for (const dk of Object.keys(dict)) {
        if (dk.startsWith(prefix)) { out[dk.slice(prefix.length)] = dict[dk]; n++; }
      }
      if (n) return out;
      for (const fb of [this.i18n['zh-CN'], this.i18n['en']]) {
        if (fb && Object.prototype.hasOwnProperty.call(fb, k)) { v = fb[k]; break; }
      }
    }
    if (v === undefined) return k;
    if (typeof v === 'string' && vars && typeof vars === 'object') {
      v = v.replace(/\{(\w+)\}/g, (m, name) => (Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : m));
    }
    return v;
  }

  /**
   * 查询 theme.json 声明的主题能力；未声明返回 undefined（调用方回退到旧逻辑）
   * @param {string} name capabilities 里的键，如 listing / toc / search
   */
  capability(name) {
    const caps = this.manifest && this.manifest.capabilities;
    if (!caps || typeof caps !== 'object' || Array.isArray(caps)) return undefined;
    return Object.prototype.hasOwnProperty.call(caps, name) ? caps[name] : undefined;
  }

  /** 模板是否存在（layouts/、partials/、主题根；不抛错，供诊断与能力清单用） */
  has(name) {
    if (!name) return false;
    return [
      path.join(this.dir, 'layouts', name),
      path.join(this.dir, 'partials', name),
      path.join(this.dir, name),
    ].some((p) => fs.existsSync(p));
  }

  /** 解析模板路径：layouts/ 与 partials/ 都能被直接引用 */
  resolve(name) {
    const cached = this.includeIndex.get(name);
    if (cached) return cached;
    const candidates = [
      path.join(this.dir, 'layouts', name),
      path.join(this.dir, 'partials', name),
      path.join(this.dir, name),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) {
        this.includeIndex.set(name, c);
        return c;
      }
    }
    throw new Error(`[xfm] 模板不存在：${name}（主题：${this.dir}）`);
  }

  /** 读取并拆分模板：返回 { source, parent, blocks } */
  read(absPath) {
    const st = fs.statSync(absPath);
    const cached = this.fileCache.get(absPath);
    if (cached && cached.mtime === st.mtimeMs) return cached;
    let source = fs.readFileSync(absPath, 'utf8');
    let parent = null;

    const ext = /^\s*{%\s*extend[s]?\s+["'](.+?)["']\s*%}/.exec(source);
    if (ext) parent = ext[1];

    const blocks = new Map();
    const blockRe = /{%\s*block\s+([\w-]+)\s*%}([\s\S]*?){%\s*endblock\s*%}/g;
    let m;
    while ((m = blockRe.exec(source))) blocks.set(m[1], m[2]);

    const entry = { mtime: st.mtimeMs, source, parent, blocks };
    this.fileCache.set(absPath, entry);
    return entry;
  }

  /**
   * 解析继承链，得到最终模板源码
   * 子模板 block 覆盖父模板同名 block，父模板其余内容保留
   */
  flatten(absPath, depth = 0) {
    if (depth > 10) throw new Error('[xfm] 模板继承层级过深');
    const tpl = this.read(absPath);
    if (!tpl.parent) return tpl.source;
    const parentAbs = this.resolve(tpl.parent);
    let parentSrc = this.flatten(parentAbs, depth + 1);
    for (const [name, content] of tpl.blocks) {
      const re = new RegExp(`{%\\s*block\\s+${name.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}\\s*%}([\\s\\S]*?){%\\s*endblock\\s*%}`, 'g');
      re.lastIndex = 0;
      const hasBlock = re.test(parentSrc);
      // 必须用函数式替换：block 内容里出现 $& / $1 / $` 时，
      // 字符串替换会把它们当元字符展开，产物直接错乱。
      if (hasBlock) {
        re.lastIndex = 0;
        parentSrc = parentSrc.replace(re, () => content);
      } else parentSrc += content; // 父模板没有该 block：追加到末尾
    }
    return parentSrc;
  }

  /** 取渲染函数（带 mtime 缓存） */
  template(name) {
    return this.templateAbs(this.resolve(name));
  }

  /** 按绝对路径取渲染函数（include 直接走这里，避免二次 resolve） */
  templateAbs(abs) {
    const tpl = this.read(abs);
    const cached = this.tplCache.get(abs);
    if (cached && cached.mtime === tpl.mtime) return cached.fn;
    const src = this.flatten(abs);
    const fn = compile(src, abs);
    this.tplCache.set(abs, { mtime: tpl.mtime, fn });
    return fn;
  }

  /** 渲染布局 */
  render(layout, ctx) {
    const fn = this.template(layout);
    // include 递归复用同一个 env：局部片段里再 include 也能正常展开
    const env = {
      globals: { site: this.site },
      strict: !!this.strictTemplates,
      include: (name) => this.templateAbs(this.resolve(name))(ctx, env),
    };
    // 出口统一补 site.base 前缀：模板里的根绝对路径、Markdown 链接、
    // 用户原始 HTML 三类来源都在这一处归一，模板层不必关心部署子路径。
    return applyBase(fn(ctx, env), this.site && this.site.base);
  }

  /**
   * 静态 lint 主题模板：返回 [{ file, ids }]，ids 为模板引用了但 known / 模板内
   * set·for 都没定义的根变量。布局先 flatten 展开继承链，partials 单独检查。
   * @param {Iterable<string>|object} known 模板上下文已知的根变量（见 buildContext）
   */
  lint(known) {
    const out = [];
    for (const sub of ['layouts', 'partials']) {
      const dir = path.join(this.dir, sub);
      if (!fs.existsSync(dir)) continue;
      for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.html')).sort()) {
        const abs = path.join(dir, f);
        let src;
        try {
          src = sub === 'layouts' ? this.flatten(abs) : this.read(abs).source;
        } catch (e) {
          continue; // 坏模板交给编译/doctor 的 theme 检查报错
        }
        const ids = lintTemplate(src, `${sub}/${f}`, { known });
        if (ids.length) out.push({ file: `${sub}/${f}`, ids });
      }
    }
    return out;
  }

  /**
   * 模板里通过 t('key') 引用的词条键（去重排序；跳过注释与 raw 块）
   * 供 doctor 检查各语言词典有没有漏翻
   */
  i18nKeys() {
    const keys = new Set();
    const re = /\bt\(\s*['"]([\w.-]+)['"]/g;
    for (const sub of ['layouts', 'partials']) {
      const dir = path.join(this.dir, sub);
      if (!fs.existsSync(dir)) continue;
      for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.html')).sort()) {
        const abs = path.join(dir, f);
        let src;
        try {
          src = sub === 'layouts' ? this.flatten(abs) : this.read(abs).source;
        } catch (e) {
          continue;
        }
        src = src
          .replace(/\{#[\s\S]*?#\}/g, '')
          .replace(/{%\s*raw\s*%}[\s\S]*?{%\s*endraw\s*%}/g, '');
        let m;
        re.lastIndex = 0;
        while ((m = re.exec(src))) keys.add(m[1]);
      }
    }
    return [...keys].sort();
  }

  /** 清空缓存（dev 热更新用） */
  invalidate() {
    this.fileCache.clear();
    this.tplCache.clear();
    this.includeIndex.clear();
  }
}

module.exports = { Theme };
