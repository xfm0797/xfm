---
title: 官方主题
date: 2026-11-10
description: 博客、文档与导航三套官方主题，30 行模板语法即可派生自己的主题。
---

# 官方主题

`xfmpress-theme-default` 面向博客，`xfmpress-theme-docs` 面向文档站（侧栏分组 + 全文搜索），
`xfmpress-theme-butterfly` 仿 hexo-theme-butterfly 风格，`xfmpress-theme-nav` 是网址导航主题。
四套主题都以 npm 包发布，装上后用短名配置：

```bash
npm i -D xfmpress-theme-nav
```

```js
export default { theme: 'nav' };
```

安装的版本优先于内核自带的回退副本，老站点不装包也能继续构建。博客与文档主题都内置集合列表布局 `collection.html` 与语言切换片段 `lang-switcher.html`，自定义集合和多语言开箱即用。
