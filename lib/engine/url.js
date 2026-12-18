'use strict';
/**
 * URL 工具
 * -------------------------------------------------------------------
 * `site.base` 是站点部署的子路径（例如 GitHub Pages 项目页 `/xfm/`）。
 * 约定：
 *   - 页面内部（聚合、路由、落盘路径、sitemap 之外的索引）一律用"裸 URL"，
 *     即不带 base 的 `/posts/x/`，这样 urlToFilePath 与增量缓存都不受 base 影响；
 *   - 只在产出给浏览器/爬虫的字符串上补前缀：HTML 里的 href/src、
 *     sitemap/rss 的 <loc>/<link>、search.json 里的 url。
 * HTML 前缀由 Theme.render 统一做一次（主线程与 worker 共用同一处），
 * 因此模板里可以放心写 `href="/tags/x/"` 这类根绝对路径。
 */

/** 规范化 base：始终以 / 开头、以 / 结尾、无重复斜杠 */
function normalizeBase(base) {
  let b = String(base == null ? '' : base).trim();
  if (!b || b === '.') return '/';
  if (!b.startsWith('/')) b = '/' + b;
  if (!b.endsWith('/')) b += '/';
  return b.replace(/\/{2,}/g, '/');
}

/** 裸 URL → 带 base 的 URL（base 为 / 时原样返回） */
function withBase(base, url) {
  const b = normalizeBase(base);
  const u = String(url == null ? '' : url);
  if (b === '/') return u;
  const prefix = b.slice(0, -1); // 去掉结尾斜杠，保留开头的
  if (u === '/') return b;
  if (!u.startsWith('/')) return prefix + '/' + u;
  return prefix + u;
}

/** 绝对地址：site.url（源） + base + 裸 URL */
function absoluteUrl(siteConfig, url) {
  const cfg = siteConfig || {};
  const origin = String(cfg.url || '').replace(/\/+$/, '');
  return origin + withBase(cfg.base, url);
}

// 只认根绝对路径（`/x`），跳过协议相对地址（`//cdn`）与完整 URL
const ATTR_DOUBLE = /(\s(?:href|src|poster|action|data-src|data-bg)=")(\/(?!\/)[^"]*)"/g;
const ATTR_SINGLE = /(\s(?:href|src|poster|action|data-src|data-bg)=')(\/(?!\/)[^']*)'/g;
// srcset / data-srcset：值是逗号分隔的候选列表（`/a-1x.png 1x, /a-2x.png 2x`），要逐个候选补前缀；
// data: URI 本身含逗号，但不以 `/` 开头，split/join 后原样保留
const SRCSET_DOUBLE = /(\s(?:srcset|data-srcset)=")([^"]*)"/g;
const SRCSET_SINGLE = /(\s(?:srcset|data-srcset)=')([^']*)'/g;
// 内联 style="background:url(/c.png)"：主题封面、延迟加载骨架常用
const STYLE_DOUBLE = /(\sstyle=")([^"]*)"/g;
const STYLE_SINGLE = /(\sstyle=')([^']*)'/g;
const CSS_URL = /url\(\s*(&quot;|&#34;|&#39;|&#x27;|&apos;|['"]?)(\/(?!\/)[^'")]*?)\1\s*\)/gi;

/**
 * 给一个已确认以单个 `/` 开头的路径补子路径前缀。
 * 已经带前缀的不重复叠加：模板或原始 HTML 里偶尔已经手写了 base，重复调用也安全。
 */
function addPrefix(path, prefix) {
  if (path === prefix || path.startsWith(prefix + '/')) return path;
  return prefix + path;
}

function fixSrcset(value, prefix) {
  return value
    .split(',')
    .map((part) => {
      const m = /^(\s*)(\/(?!\/)[^\s,]*)(.*)$/.exec(part);
      return m ? m[1] + addPrefix(m[2], prefix) + m[3] : part;
    })
    .join(',');
}

function fixCss(value, prefix) {
  return value.replace(CSS_URL, (m, q, path) => `url(${q}${addPrefix(path, prefix)}${q})`);
}

/**
 * 给整页 HTML 的根绝对链接补 base 前缀
 * 在 Theme.render 出口调用一次：模板、Markdown、用户原始 HTML 三类来源一并覆盖。
 * 覆盖：href/src/poster/action/data-src/data-bg、srcset/data-srcset（逐候选）、
 * 内联 style 里的 url(/…)；跳过协议相对地址（//…）与绝对 URL。
 * @param {string} html
 * @param {string} base
 */
function applyBase(html, base) {
  const b = normalizeBase(base);
  if (b === '/' || !html) return html;
  const prefix = b.slice(0, -1);
  return html
    .replace(ATTR_DOUBLE, (m, lead, path) => `${lead}${addPrefix(path, prefix)}"`)
    .replace(ATTR_SINGLE, (m, lead, path) => `${lead}${addPrefix(path, prefix)}'`)
    .replace(SRCSET_DOUBLE, (m, lead, val) => `${lead}${fixSrcset(val, prefix)}"`)
    .replace(SRCSET_SINGLE, (m, lead, val) => `${lead}${fixSrcset(val, prefix)}'`)
    .replace(STYLE_DOUBLE, (m, lead, val) => `${lead}${fixCss(val, prefix)}"`)
    .replace(STYLE_SINGLE, (m, lead, val) => `${lead}${fixCss(val, prefix)}'`);
}

module.exports = { normalizeBase, withBase, absoluteUrl, applyBase };
