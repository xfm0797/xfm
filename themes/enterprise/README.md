# xfmpress-theme-enterprise

企业级 **B2B 产品目录 / 展示**主题，移植自 Hexo 主题 `hexo-theme-xongyi`（`E:/my-work/cn.xongyi.com/themes/xongyi`），沿用同一套设计理念：浅色专业蓝、克制的橙色强调、信息密度高的产品目录、以「找产品 → 看参数 → 咨询」为主线。

> 只发 npm，不进内核包。安装：`npm i -D xfmpress-theme-enterprise`，配置里写 `theme: 'enterprise'`。

## 设计理念与移植对应

| xongyi (Hexo) | enterprise (xfmpress) |
| --- | --- |
| `_config.yml` 的 `theme.*` 配置 | `xfm.config.mjs` 的 `site.*` 配置 |
| `layout/_partial/head.ejs` | `partials/head.html`（meta / OG / canonical / favicons） |
| `layout/_partial/header.ejs` | `partials/header.html`（topbar + 品牌栏 + 下拉导航 + 导航搜索） |
| `layout/_partial/footer.ejs` | `partials/footer.html`（prefooter CTA + 深色四列页脚） |
| `layout/_partial/page-head.ejs` | 内联在各布局的 `.pagehero` 面包屑（引擎 include 不传参） |
| `layout/_partial/product-card.ejs` | 内联在各布局的 `.pcard`（同上） |
| `layout/index.ejs` | `layouts/index.html`（Hero / 分类 / 热销 / 最新上架+侧栏 / 服务保障） |
| `layout/category.ejs` + `tag.ejs` | `layouts/taxonomy.html` |
| `layout/categories.ejs` | `layouts/categories.html` |
| `layout/archive.ejs` | `layouts/archives.html` |
| `layout/search.ejs` | `layouts/search.html` |
| `layout/page.ejs` / `post.ejs` | `layouts/page.html` / `post.html` |
| `scripts/theme-helpers.js` 的 `cat_icon` | `assets/main.js` 的 `ICON_PATHS` + `[data-icon]` 注入 |
| `scripts/search-generator.js` 的 `/search.json` | `xfm-plugin-search` 插件产出的 `search.json` |
| `source/css/style.css` / `js/main.js` | `assets/style.css` / `assets/main.js`（原样移植 + 适配） |

视觉与交互保持一致：sticky 头部、8 色分类图标、4 列产品卡（热销徽标 / 占位图标）、双栏新闻与咨询面板、信任条、分页、返回顶部、图片灯箱（左右切换 / Esc / 方向键）、移动端抽屉导航、响应式 1080/820/520 断点、打印样式。

## 安装

```bash
npm i -D xfmpress-theme-enterprise xfm-plugin-search
```

```js
// xfm.config.mjs
export default {
  site: { /* 见下 */ },
  theme: 'enterprise',
  pagination: { enabled: false },   // 首页是落地页，不要生成 /page/N/
  indexes: { categories: {}, archives: {} }, // 主题自带 categories.html / archives.html
};
```

完整可运行示例见仓库的 `examples/enterprise/`。

## 配置（`site.*`）

### 品牌与 Meta

| 字段 | 说明 |
| --- | --- |
| `title` / `description` / `keywords` / `author` / `lang` / `url` | 站点基本信息；配了 `url` 才有 canonical / og:url，og:image 自动补成绝对地址 |
| `brand.name` / `brand.logoText` / `brand.logoSub` / `brand.slogan` | 品牌名、导航字标、英文副标、Hero 眉标 |
| `favicon` / `ogImage` | 覆盖主题自带的 favicon 家族 / OG 默认图 |

### 公司信息（topbar / 页脚 / 侧栏）

`company.fullName` / `address` / `postcode` / `phone` / `mobile` / `fax` / `email` / `site` / `contacts`。
`aboutUrl`（默认 `/about/`）、`contactUrl`（默认 `/contact/`）、`searchUrl`（默认 `/search/`）。

### 首页（`home.*`）

`heroTitle` / `heroSub` / `heroDesc` / `searchPlaceholder` / `categoryTitle` / `categoryDesc` / `hotTitle` / `hotDesc` / `latestTitle` / `latestDesc` / `newsTitle`。

另有：`hotKeywords`（Hero 热门词与搜索页快捷词）、`stats`（Hero 2×2 数据面板 `[{value,label}]`，不配则用产品数/分类数/20+/1000+）、`hotCount`（默认 8）、`latestCount`（默认 8）、`trust`（`[{icon,title,desc}]` 覆盖默认 4 项服务保障）、`prefooter` / `inquiry`（CTA 与侧栏文案）。

### 分类体系（核心）

| 字段 | 说明 |
| --- | --- |
| `productCategories` | 产品分类名数组，决定导航下拉、分类卡、页脚产品分类、更多产品区显示哪些分类 |
| `newsCategories` | 新闻分类名数组，决定资讯下拉、首页新闻面板、分类目录的「新闻资讯」区 |
| `categoryNames` | `{ 分类名: 中文显示名 }`，对应原主题 `cat_names` |
| `categoryDescs` | `{ 分类名: 简短说明 }`，对应原主题 `cat_desc` |
| `categoryIcons` | `{ 分类名: 图标 key }`，对应原主题 `cat_icon`；可用 key 见下表 |

图标 key（取自原主题 `ICON_PATHS`）：`paint-detection`、`general-analysis`、`optical-experiments`、`climate-experiment`、`oil-detection`、`electronic-balance`、`rubber-testing`、`consumable-supplies`、`product`、`hot-product`、`company-news`、`trade-news`、`news`。未配置或未知 key 回退到 `product` 网格图标。

分类名用 front-matter 的 `category`（单值）声明，引擎会自动生成 `/categories/<name>/` 词条页（URL 编码）；模板用 `site.categories[].url` 取真实地址，不要手写中文路径。

### 功能开关与页脚

`features.search` / `features.lightbox` / `features.backToTop`（默认全开）、`footer.copyrightStart` / `copyright` / `icp` / `note`。

## 内容约定

- 产品 / 新闻写成带 `date` 的 Markdown（进 `site.posts`、文章流、分类页与归档页），推荐 `layout: post.html`；
  自定义字段写在 front-matter，模板通过 `page.data.*` / `p.data.*` 读取：
  - `cover`：产品封面图（无则显示分类图标占位）
  - `hot: true`：热销徽标 + 进入首页「热销产品」（没有热销标记时回退为最新 N 个）
  - `showSidebar: true`：让普通页也显示联系方式侧栏
  - `subheading`：页面面包屑标题下的副标
- 静态页必须写 `type: page`（如 `about.md` / `contact.md`），否则会混进产品流；`search.md` 还要写 `layout: search.html`。
- 页面间 prev/next 由引擎注入 `page.data.prev` / `page.data.next`，详情侧栏「同类产品」按同 `category` 自动取 4 篇。

## 搜索

搜索页读取 `search.json`：

- 装 `xfm-plugin-search` 后，插件产出 `{ version, count, items: [{url,title,description,tags,category,date,text}] }`，并通过 `site.search.url` 注入地址；
- 主题脚本也兼容原 Hexo 版 `{ count, posts: [{url,title,cover,categories,date,text}] }`，自建索引同样可用；
- 未生成索引时搜索页会提示安装插件，不会静默失败。

导航搜索框、Hero 大搜索框、搜索页共用 `/search/?q=关键词`，纯前端筛选（支持多词 AND、最多 60 条结果）。

## 布局清单

| 布局 | 用途 |
| --- | --- |
| `base.html` | HTML 骨架、head/header/footer、totop 与灯箱、`window.XY` 运行参数 |
| `index.html` | 首页落地页 |
| `page.html` | 企业介绍 / 联系我们等静态页 |
| `post.html` | 产品 / 文章详情（含咨询侧栏、同类产品、更多产品分类） |
| `taxonomy.html` | 分类 / 标签 / 系列词条页 |
| `collection.html` | 自定义集合列表页 |
| `categories.html` | 分类目录页（`indexes.categories`） |
| `archives.html` | 全部产品页（`indexes.archives`） |
| `search.html` | 产品搜索页 |

`partials/`：`head.html`、`header.html`、`footer.html`、`pager.html`、`floating.html`。

> 引擎的 `{% include %}` 不传参（复用同一渲染上下文），所以产品卡片与面包屑没有拆成 partial，而是内联在布局里；这与原主题的 `partial()` 传参写法不同，但输出完全一致。

## 品牌资产

`assets/` 内含 favicon 家族（`favicon.svg` / `ico` / 16/32/48 png / apple-touch-icon）、`og-default.svg|png`（1200×630）、`cover-default.svg`、`style.css`、`main.js`；主题根目录有 `screenshot.png`。图标沿用原主题的蓝色渐变方块 + 折线 + 黄色圆点，与品牌字标一致。

## 构建

```bash
node bin/xfm.js build examples/enterprise
```
