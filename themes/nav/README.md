# xfm nav 导航主题

一套清新大方的网址导航主题：渐变首页、即时搜索、分类筛选、随机逛逛、深浅色切换，内置完整 favicon 家族与 OG 分享图，并带一个可直接用的「提交网址」入口（表单 + 留言）。

零依赖、零构建：模板用 xfm 内置的 `extend / block / include`，样式与脚本纯手写，不加载外部字体或 CDN。

## 启用

主题以 npm 包发布，装上后用短名配置即可（安装的包优先于内核自带的回退副本）：

```bash
npm i -D xfmpress-theme-nav
```

```js
// xfm.config.mjs
export default {
  site: { title: '青屿导航', description: '精选好站，一页抵达' },
  theme: 'nav',
};
```

不装包也能用内核内置的回退副本：`theme: 'themes/nav'`。完整可运行示例见仓库的 `examples/nav/`。

## 站点数据

导航链接有四种写法，按优先级依次回退：

1. 站点配置 `site.links`（数组）
2. `data/nav.json`（数组）
3. `data/links.json` 的 `groups` 字段
4. `data/links.json`（数组）

每个分组和链接的字段：

```json
[
  {
    "name": "设计灵感",
    "icon": "✿",
    "description": "找配色、找参考、找灵感的地方",
    "links": [
      { "name": "Dribbble", "url": "https://dribbble.com/", "desc": "设计师作品社区", "icon": "◐" }
    ]
  }
]
```

`icon` 可以是 emoji / 短文字，也可以是图片 URL（以 `http` 开头）；不填则取名称首字母并自动生成配色。默认不产生任何外部请求；如需真实站点图标，配置 `site.faviconService`，其中 `{domain}` 会替换为链接域名：

```js
site: {
  faviconService: 'https://www.google.com/s2/favicons?domain={domain}&sz=64',
}
```

加载失败会自动回退到字母图标。

## Favicons 与分享图

主题自带这些品牌资源（构建时复制到 `assets/`）：

| 文件 | 用途 |
| --- | --- |
| `favicon.svg` | 现代浏览器矢量图标 |
| `favicon.ico` | 传统标签页图标（含 16/32/48） |
| `favicon-16/32/48.png` | 各尺寸标签页图标 |
| `apple-touch-icon.png` | iOS 添加到主屏幕（180×180） |
| `og-default.png` | 社交分享默认图（1200×630，另有 SVG 源文件） |

站点配置 `site.favicon` 可以整体覆盖 favicon（此时只输出一个 `<link rel="icon">`）；`site.ogImage` 可以覆盖默认分享图。页面 front-matter 的 `ogTitle` / `ogDescription` / `ogImage` / `ogType` 也能逐页覆盖。

每个页面都会输出 `og:title` / `og:description` / `og:image` / `og:type` / `og:site_name` / `og:url`、`twitter:card` 系列标签和 canonical；只有配置了 `site.url` 才会输出绝对 URL 相关的标签。`site.url` 请填不带结尾斜杠的域名。

## 申请提交入口

顶部导航、首页 CTA、页脚都会出现「提交网址」按钮，指向 `/submit/`（可在 `site.submit.url` 改地址）。页面由 `content/submit.md` 提供：

```yaml
---
title: 提交网址
layout: submit.html
type: page
comments: true
---
```

表单支持两种后端，二选一：

```js
site: {
  submit: {
    // 方式一：第三方表单服务（Formspree / FormSubmit / 自建接口）
    action: 'https://formspree.io/f/your-id',
    // 方式二：没配 action 时，提交会打开邮件客户端发到这个地址
    email: 'hello@example.com',
  },
}
```

两者都没配时，表单会阻止提交并提示先配置，不会静默丢数据。

## 留言评论

提交页和 `page.html` 都预留了 `<div data-xfm-comments></div>` 挂载点。装评论插件即可启用：

```bash
npm i -D xfm-plugin-comments
```

```js
comments: { provider: 'giscus', repo: 'user/repo', repoId: 'xxx', title: '留言给站长' }
```

评论插件默认只挂文章页；提交页靠 `comments: true` 显式开启（独立页面当留言板用）。未配置插件时主题会显示一行友好提示，不会留下空白区块。

## 交互与布局

- 搜索框支持 `/` 聚焦、`Esc` 清空，按名称 / 描述 / 分类匹配，并与分类筛选叠加
- 「随机逛逛」从当前可见卡片里随机打开一个
- 深浅色跟随系统，可手动切换并记入 `localStorage`（键 `xfm-theme-nav`）
- 窄屏下导航折叠为汉堡菜单，卡片单列自适应

| 布局 | 用途 |
| --- | --- |
| `index.html` | 导航首页：hero + 搜索 + 分类分组卡片 |
| `submit.html` | 申请提交页：表单 + 留言区 |
| `page.html` | 普通页面（关于、说明等） |
| `post.html` | 文章页（可选，供站点写公告） |

主题不提供归档 / 分类索引布局，引擎不会生成这些空页面，也就不会产生死链。
