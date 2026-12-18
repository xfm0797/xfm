'use strict';
/**
 * 站内搜索插件（xfm-plugin-search）
 * -------------------------------------------------------------------
 * 构建时把全部页面压缩成一份 search.json（标题 / 摘要 / 标签 / 正文前 N 字），
 * 主题里的 search.js 打开面板时按需拉取，纯前端筛选 —— 没有服务端，也不引入依赖。
 *
 * 安装：npm i -D xfm-plugin-search（package.json 里有了依赖，构建时自动加载）
 * 关闭某篇：front-matter 写 search: false。
 */
const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };

module.exports = (site) => {
  const { plainText, withBase } = site.helpers;

  return {
    name: 'search',
    apiVersion: 1,
    /** 让模板知道要不要引入搜索脚本、索引在哪个地址 */
    extendContext(siteContext) {
      const cfg = site.config.site || {};
      const conf = site.config.search || {};
      const file = String(conf.path || 'search.json').replace(/^\/+/, '');
      siteContext.search = {
        url: withBase(cfg.base, '/' + file),
        file,
        hint: conf.hint || '',
      };
      return siteContext;
    },

    afterBuild(site) {
      const cfg = site.config.site || {};
      const conf = site.config.search || {};
      const maxChars = Number(conf.maxChars) || 1500;
      const file = String(conf.path || 'search.json').replace(/^\/+/, '');

      const items = [];
      for (const p of site.documents) {
        // 聚合页 / 索引页 / 分页页不是内容，不进搜索
        if (p.data && (p.data.type === 'taxonomy' || p.data.type === 'index' || p.data.type === 'pagination')) continue;
        if (p.data && p.data.search === false) continue;
        if (p.url === '/') continue; // 首页是列表，不参与检索

        const text = plainText(p.html || '').replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m] || ' ');
        items.push({
          url: withBase(cfg.base, p.url),
          title: p.title,
          description: p.description || '',
          tags: p.tags || [],
          category: p.category || '',
          date: p.date || '',
          text: text.slice(0, maxChars),
        });
      }

      const payload = {
        version: 1,
        // 不能用 new Date()：每次构建 search.json 都会变，增量写出永远判定为已变更。
        // 用内容最新更新时间（或 SOURCE_DATE_EPOCH 覆盖）保证产物可复现
        generated: generatedAt(site),
        count: items.length,
        items,
      };

      // 分片：大站点把正文拆成多个文件，前端按需顺序拉取；
      // 小站（≤ shardSize）保持单文件结构不变，旧版 search.js 也能直接用
      const rawShard = conf.shardSize;
      const shardSize =
        rawShard === false || rawShard === 0
          ? 0
          : Number(rawShard) > 0 && Number.isFinite(Number(rawShard))
            ? Math.floor(Number(rawShard))
            : 200;
      if (!shardSize || items.length <= shardSize) {
        return [{ path: file, contents: JSON.stringify(payload) }];
      }

      const dir = file.includes('/') ? file.slice(0, file.lastIndexOf('/') + 1) : '';
      const stem = file.slice(dir.length).replace(/\.json$/i, '') || 'search';
      const files = [];
      const shards = [];
      for (let i = 0, n = 0; i < items.length; i += shardSize, n++) {
        const name = `${stem}-${n}.json`;
        const part = items.slice(i, i + shardSize);
        files.push({
          path: dir + name,
          contents: JSON.stringify({
            version: 1,
            generated: payload.generated,
            count: items.length,
            index: n,
            items: part,
          }),
        });
        shards.push(name);
      }
      const manifest = {
        version: 2, // 2 = 清单模式：items 在 shards 指向的分片文件里
        generated: payload.generated,
        count: items.length,
        shardSize,
        shards,
      };
      return [{ path: file, contents: JSON.stringify(manifest) }, ...files];
    },
  };
};

/** 确定性时间戳：优先 SOURCE_DATE_EPOCH（秒），否则取全站内容最新更新/发布时间 */
function generatedAt(site) {
  const epoch = process.env.SOURCE_DATE_EPOCH;
  if (epoch && Number.isFinite(Number(epoch))) return new Date(Number(epoch) * 1000).toISOString();
  let latest = 0;
  for (const d of site.documents || []) {
    const t = Date.parse(d.updated || d.date || '');
    if (Number.isFinite(t) && t > latest) latest = t;
  }
  return new Date(latest).toISOString();
}
