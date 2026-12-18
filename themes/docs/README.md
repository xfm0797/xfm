# xfmpress-theme-docs

xfmpress 文档主题：左侧栏导航 + 右侧正文，适合产品文档、知识库与 API 手册。

## 安装

```bash
npm i -D xfmpress-theme-docs
```

配置里写短名即可（装上就会优先用 npm 包里的版本）：

```js
export default {
  theme: 'docs',
};
```

内核仍内置同名主题作为回退，不装这个包也能继续构建现有站点。

## 说明

- 侧栏条目来自 `site.nav` 或内容目录的 front-matter，支持当前页高亮。
- `layouts/` 与 `partials/` 为模板，`assets/` 里的 CSS/JS 会自动复制到站点 `dist/assets/`。
- 搜索需要单独装 `xfm-plugin-search`（生成 `search.json` + Ctrl+K 面板）。
- `i18n/zh-CN.json` 与 `i18n/en.json` 是界面文案词典，模板里用 `t('nav.search')` 取；`theme.json` 声明能力清单（`listing: false` 等）。
