# xfmpress-theme-default

xfmpress 默认博客主题：清爽的双栏/单栏布局，深浅色切换，首页文章卡片、归档、分类与标签页齐全。

## 安装

```bash
npm i -D xfmpress-theme-default
```

配置里写短名即可（装上就会优先用 npm 包里的版本）：

```js
export default {
  theme: 'default',
};
```

内核仍内置同名主题作为回退，不装这个包也能继续构建现有站点。

## 说明

- `layouts/` 与 `partials/` 为模板，`assets/` 里的 CSS/JS 会自动复制到站点 `dist/assets/`。
- 首页卡片依赖 `post-list.html`；自定义主题时保留这个 partial 才能生成分页与语言首页。
- `i18n/zh-CN.json` 与 `i18n/en.json` 是界面文案词典，模板里用 `t('nav.search')` 取；`theme.json` 声明能力清单（listing / taxonomy / archives / toc / search / i18n 等）。
- 适合博客与通用内容站；需要侧栏文档导航可以换 `xfmpress-theme-docs`。
