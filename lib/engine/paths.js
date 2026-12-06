'use strict';
/**
 * 路径安全工具（内核 / CLI 共用，零依赖）
 * -------------------------------------------------------------------
 * 静态站点生成器里最危险的两类操作：
 *   1. 删除目录（xfm clean）—— 配错 outDir 会把源码一起删掉
 *   2. 按页面 URL 写盘 —— front-matter 里的 ../ 或 %2e%2e 能写到 dist 外
 * 统一在这里做边界判断，避免每个调用点各写一份、漏一个就出事。
 */

const path = require('path');
const os = require('os');

/** base 是否等于 target 或包含 target（统一相对路径判断，跨平台） */
const within = (base, target) => {
  const r = path.relative(base, target);
  return r === '' || (r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r));
};

/** 路径里是否出现 .. 段（先按 URL 解码一次，覆盖 %2e%2e） */
function hasParentTraversal(input) {
  let s = String(input == null ? '' : input).replace(/\\/g, '/');
  try { s = decodeURIComponent(s); } catch (e) { /* 非法转义按原样检查 */ }
  return s.split('/').includes('..');
}

/**
 * 写盘防逃逸：把相对路径拼到 base 下，越界即抛错。
 * @param {string} base 绝对根目录（outDir）
 * @param {string} rel  相对路径（页面 URL 转出来的，或插件产物路径）
 * @param {string} label 错误信息里的说明，方便定位是谁写的
 */
function safeJoin(base, rel, label = '产物') {
  const absBase = path.resolve(base);
  const relStr = String(rel == null ? '' : rel);
  const target = path.resolve(absBase, relStr);
  if (!within(absBase, target)) {
    throw new Error(
      `[xfm] ${label}路径越界，拒绝写入输出目录之外：${relStr}\n` +
        '  检查 front-matter 的 url / permalink / slug，以及插件 extraFiles 的 path'
    );
  }
  return target;
}

/**
 * 校验输出目录：允许站点外的普通目录（例如 /var/www/dist），
 * 但拒绝站点自身、站点上级、系统根、用户主目录以及 .xfm 缓存目录。
 */
function assertOutputDir(root, outDir) {
  const absRoot = path.resolve(root);
  const abs = path.resolve(root, outDir);
  const fsRoot = path.parse(abs).root;
  const home = path.resolve(os.homedir());
  const xfmDir = path.resolve(absRoot, '.xfm');

  if (
    abs === absRoot ||        // 输出目录就是站点根
    within(abs, absRoot) ||   // 输出目录是站点上级（会把父目录删掉）
    abs === fsRoot ||
    abs === home || within(abs, home) ||
    within(abs, xfmDir) || within(xfmDir, abs)
  ) {
    throw new Error(
      `[xfm] outDir 不能指向站点目录、其上级、系统根目录、用户主目录或 .xfm 缓存：${outDir}\n` +
        '  用一个独立的产物目录即可，默认 dist'
    );
  }
  return abs;
}

module.exports = { within, hasParentTraversal, safeJoin, assertOutputDir };
