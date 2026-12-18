'use strict';
/**
 * 插件可用的工具集
 * -------------------------------------------------------------------
 * 插件是独立发布的 npm 包（`xfm-plugin-*`），既不能也不该去 require
 * xfmpress 的内部文件路径：
 *
 *   - 用户可能只装了全局 CLI，站点目录里没有 node_modules/xfmpress；
 *   - 内部路径一旦调整，所有插件包会集体炸掉。
 *
 * 所以引擎在 `site.helpers` 上挂一份稳定的工具集，插件只依赖它：
 *
 *   module.exports = (site) => {
 *     const { absoluteUrl, escapeHtml, html } = site.helpers;
 *     return { name: 'my-plugin', afterBuild() {} };
 *   };
 *
 * 这里只收「与站点语义强相关、插件普遍需要」的工具，保持面窄：
 * 面越窄，越不容易在版本升级时变成破坏性变更。
 * 插件 API 的兼容版本见 plugins.js 的 API_VERSION（插件用 `apiVersion` 声明）。
 */

const { normalizeBase, withBase, absoluteUrl, applyBase } = require('./url');
const { plainText, markdownPlain } = require('./render');
const { escapeHtml } = require('./markdown');

/** 文案 → URL 片段：保留中英文与数字，其余折叠为 -（与 `xfm new` 的 slug 同规则） */
function slugify(text, fallback = '') {
  const s = String(text == null ? '' : text)
    .replace(/<[^>]*>/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return s || fallback;
}

const SAFE_HTML = Symbol.for('xfm.helpers.html');

function markSafe(s) {
  const o = new String(String(s));
  o[SAFE_HTML] = true;
  return o;
}

function inlineValue(v) {
  if (v == null || v === false || v === true) return '';
  if (typeof v === 'object' && v[SAFE_HTML]) return String(v);
  if (Array.isArray(v)) return v.map(inlineValue).join('');
  return escapeHtml(String(v));
}

/**
 * 安全 HTML 模板标签：插值默认转义，嵌套的 html`` 结果与 html.safe() 不再二次转义
 *
 *   const { html } = site.helpers;
 *   const link = html`<a href="${url}">${title}</a>`;   // title 里的 < > & " 会被转义
 *   const page = html`<ul>${items.map((x) => html`<li>${x}</li>`)}</ul>`;
 *   const raw = html`<div>${html.safe(trustedHtml)}</div>`;
 *
 * 返回值是带标记的 String 对象，直接拼字符串 / 写文件时按普通字符串用即可。
 */
function html(strings, ...values) {
  let out = '';
  for (let i = 0; i < strings.length; i++) {
    out += strings[i];
    if (i < values.length) out += inlineValue(values[i]);
  }
  return markSafe(out);
}
/** 标记一段已信任的 HTML 原样嵌入（不再转义） */
html.safe = (s) => (s && s[SAFE_HTML] ? s : markSafe(s == null ? '' : s));
html.escape = escapeHtml;

/**
 * 图片 / 资源地址 → 可直接写进 og:image、JSON-LD、feed 的 URL
 * 完整 URL / //cdn / data: 原样返回；站内路径补 site.url + base（没配 url 时只补 base）
 */
function imageUrl(src, siteConfig) {
  const s = String(src == null ? '' : src).trim();
  if (!s) return '';
  if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(s)) return s;
  const cfg = siteConfig || {};
  const b = normalizeBase(cfg.base);
  let p = s.startsWith('/') ? s : '/' + s;
  // 已经带了 base 前缀的路径不再叠加（插件产物 / 用户配置偶尔会写成 /blog/og.png）
  if (b !== '/' && p.startsWith(b)) p = '/' + p.slice(b.length);
  return cfg.url ? absoluteUrl(cfg, p) : withBase(b, p);
}

/** 本地日历日 YYYY-MM-DD（不做 UTC 换算；与站内日期展示保持一致） */
function localDay(value) {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

module.exports = Object.freeze({
  // URL：site.base 补前缀、site.url 拼绝对地址、图片地址归一
  normalizeBase,
  withBase,
  absoluteUrl,
  applyBase,
  imageUrl,
  // 文本：HTML → 纯文本、Markdown → 纯文本、HTML 转义、安全 HTML 模板、slug
  plainText,
  markdownPlain,
  escapeHtml,
  html,
  slugify,
  localDay,
});
