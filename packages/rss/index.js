'use strict';
/**
 * RSS 插件（xfm-plugin-rss）
 *
 * 安装：npm i -D xfm-plugin-rss —— 装了就生效（也可在 config.plugins 写 'rss'）
 * 生成 feed.xml（RSS 2.0）。取最近 N 篇带日期的文章。
 */
module.exports = (site) => {
  const { absoluteUrl } = site.helpers;
  // 配置既支持顶层 rss: { limit }（与 search/comments 等插件一致），也兼容旧的 site.rss
  const topCfg = site.config.rss || {};
  const siteCfg = (site.config.site && site.config.site.rss) || {};
  const limit = Number(topCfg.limit || siteCfg.limit) || 20;
  return {
    name: 'rss',

    afterBuild(site) {
      const cfg = site.config.site || {};
      // 站点根：有 url 时是绝对地址，没配则退回带 base 的相对路径
      const root = absoluteUrl(cfg, '/').replace(/\/$/, '') || '/';
      const posts = site.documents
        // inStream=false：多语言站的翻译版本不进默认语言的订阅源
        .filter((p) => p.date && p.inStream !== false && p.data.type !== 'page' && p.data.rss !== false && p.url !== '/')
        .slice(0, limit);

      const items = posts
        .map((p) => {
          const link = absoluteUrl(cfg, p.url);
          return (
            '    <item>\n' +
            `      <title>${esc(p.title)}</title>\n` +
            `      <link>${esc(link)}</link>\n` +
            `      <guid isPermaLink="true">${esc(link)}</guid>\n` +
            (p.date ? `      <pubDate>${new Date(p.date).toUTCString()}</pubDate>\n` : '') +
            `      <description>${esc(p.description || p.excerpt || '')}</description>\n` +
            (p.tags && p.tags.length
              ? p.tags.map((t) => `      <category>${esc(t)}</category>`).join('\n') + '\n'
              : '') +
            `      <content:encoded><![CDATA[${p.html || ''}]]></content:encoded>\n` +
            '    </item>'
          );
        })
        .join('\n');

      // lastBuildDate 不能用 new Date()：那样每次构建 feed.xml 内容都变，
      // 增量写出永远判定为「已变更」，产物也不再可复现（可设 SOURCE_DATE_EPOCH 覆盖）
      const buildDate = lastContentDate(site);
      const xml =
        '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">\n' +
        '  <channel>\n' +
        `    <title>${esc(cfg.title)}</title>\n` +
        `    <link>${esc(root || '/')}</link>\n` +
        `    <description>${esc(cfg.description || '')}</description>\n` +
        `    <language>${esc(cfg.lang || 'zh-CN')}</language>\n` +
        (buildDate ? `    <lastBuildDate>${buildDate.toUTCString()}</lastBuildDate>\n` : '') +
        `    <atom:link href="${esc(absoluteUrl(cfg, '/feed.xml'))}" rel="self" type="application/rss+xml"/>\n` +
        `${items}\n` +
        '  </channel>\n' +
        '</rss>\n';

      return [{ path: 'feed.xml', contents: xml }];
    },
  };
};

/**
 * 确定性构建时间：优先 SOURCE_DATE_EPOCH（可复现构建规范，单位秒），
 * 否则取全站内容的最新更新/发布时间；没有带日期的内容返回 null。
 */
function lastContentDate(site) {
  const epoch = process.env.SOURCE_DATE_EPOCH;
  if (epoch && Number.isFinite(Number(epoch))) return new Date(Number(epoch) * 1000);
  let latest = 0;
  for (const d of site.documents || []) {
    const t = Date.parse(d.updated || d.date || '');
    if (Number.isFinite(t) && t > latest) latest = t;
  }
  return latest ? new Date(latest) : null;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
}
