# xfm butterfly 主题

仿 [hexo-theme-butterfly](https://github.com/jerryc127/hexo-theme-butterfly) 视觉风格的 xfmpress 主题：毛玻璃固定导航、全屏渐变/图片横幅、封面在右的横向文章卡、右侧作者卡与标签云、时间线归档、深浅色切换、阅读进度条与回到顶部。

零依赖、零构建：模板引擎用 xfm 内置的 `{% extend %} / {% block %} / {% include %}`，样式与脚本纯手写。

## 启用

主题以 npm 包发布，装上后用短名配置即可（安装的包优先于内核自带的回退副本）：

```bash
npm i -D xfmpress-theme-butterfly
```

```js
// xfm.config.mjs
export default {
  theme: 'butterfly',
};
```

内核仍内置同名主题作回退，不装包也能用 `theme: 'themes/butterfly'` 继续构建。

## 可选站点字段

都是 `site` 配置里的普通字段，不配也能跑（横幅走渐变、头像走 ✍ 占位）：

| 字段 | 说明 |
| --- | --- |
| `site.banner` | 首页横幅背景图（建议根绝对路径 `/img/banner.jpg` 或外链） |
| `site.subtitle` | 横幅副标题；缺省回退 `site.description` |
| `site.avatar` | 侧栏作者卡头像 |
| `site.copyright` | 页脚版权行 |

## 文章封面

文章 front-matter 加 `cover` 即可，卡片与文章横幅都会用上：

```yaml
---
title: 我的第一篇文章
date: 2026-11-22
cover: /img/hello.jpg   # 建议根绝对路径或外链；Page Bundle 里可写 ./cover.png
---
```

封面只影响 butterfly 主题的展示，不影响 RSS / sitemap / 其它主题。

## 布局

| 布局 | 用途 |
| --- | --- |
| `index.html` | 首页：横幅 + 文章卡 + 侧栏 |
| `post.html` | 文章页：封面横幅 + 正文卡 + 版权框 + 上下篇 + 相关推荐 + TOC |
| `page.html` | 独立页 |
| `archives.html` | 归档时间线（按年分组） |
| `categories.html` | 分类列表页 |
| `taxonomy.html` | 单个分类/标签的文章列表 |
| `collection.html` | 自定义集合列表页 |

## 文案与能力

- `i18n/zh-CN.json` 与 `i18n/en.json` 是界面文案词典，模板里用 `t('nav.search')` 取，按页面语言自动切换；`theme.json` 声明能力清单（listing / taxonomy / archives / toc / search / i18n 等）。
- 搜索面板（`assets/search.js`）支持 `search.json` 分片清单与 `window.__XFM_I18N__` 文案。

## 与其它主题共存

主题目录互不影响；切回默认主题把配置改回 `theme: 'default'` 即可（需要时先 `npm i -D xfmpress-theme-default`）。深浅色偏好存在 `localStorage`（键 `xfm-theme-butterfly`），跟随系统 `prefers-color-scheme`。
