# xfmpress company 企业产品展示主题

面向企业官网与产品落地页的主题：深蓝渐变 Hero + 纯 CSS 产品界面示意、产品矩阵、核心能力、数据指标、解决方案、客户案例、新闻动态、行动号召与预约演示表单。整体走「深蓝 + 大留白 + 细边框 + 克制阴影」的企业视觉，不加载任何外部字体或 CDN。

零依赖、零构建：模板使用 xfm 内置的 `extend / block / include`，样式与脚本纯手写。

## 启用

主题以 npm 包发布，安装后用短名配置即可（npm 包优先于内核内置回退副本）：

```bash
npm i -D xfmpress-theme-company
```

```js
// xfm.config.mjs
export default {
  site: { title: '澜图科技', description: '面向企业级业务的智能数据平台' },
  theme: 'company',
  // 企业站首页是落地页，不是文章流，建议关闭首页分页
  pagination: { enabled: false },
};
```

这是**首个 npm-only 主题**：内核 npm 包通过 `files` 的 `!themes/company` 排除了它的副本，正式站点必须装包（`theme: 'company'` 会提示 `npm i -D xfmpress-theme-company`）。在本仓库里开发时，CLI 直接解析到本地 `themes/company/`，所以 `examples/company/` 可以直接构建；也可以用 `theme: 'themes/company'` 显式指向仓库副本。

## 首页区块与数据源

首页每个区块都由数据驱动，未配置时自动隐藏，不会留下空标题。数据源统一支持「站点配置 `site.<name>` 优先，其次 `data/<name>.json`」；产品数据还支持 `data/products.json` 的 `items` 字段。

| 区块 | 站点配置 / 数据文件 | 说明 |
| --- | --- | --- |
| Hero | `site.hero` | 标题/描述默认取 `site.title` / `site.description` |
| 客户信任栏 | `site.clients` / `data/clients.json` | 字符串数组或 `{ name }` 数组，纯文字 logo |
| 产品矩阵 | `site.products` / `data/products.json` | 3 列卡片，支持图标、徽标、特性列表 |
| 核心能力 | `site.features` / `data/features.json` | 4 列图标卡 |
| 数据指标 | `site.stats` / `data/stats.json` | 深蓝指标条，数字入场动画 |
| 解决方案 | `site.solutions` / `data/solutions.json` | 左文右条目列表 |
| 客户案例 | `site.cases` / `data/cases.json` | 带指标数字的案例卡 |
| 新闻动态 | 默认文章流（`site.posts`） | 自动取最新 3 篇，无需配置 |
| 行动号召 | `site.cta` | 深蓝面板 + 主按钮 |

区块文案可用 `site.<区块>Label` / `site.<区块>Title` / `site.<区块>Desc` 覆盖，例如 `productsTitle`、`casesDesc`、`newsTitle`。

## 配置示例

```js
export default {
  site: {
    title: '澜图科技',
    description: '让每一家企业都能用上可靠、可控的数据基础设施。',
    lang: 'zh-CN',
    url: 'https://company.example.com', // 填了才有 og:url / canonical，结尾不要加斜杠
    brandTag: '企业服务',
    slogan: '企业级数据平台',
    nav: [
      { title: '首页', url: '/' },
      { title: '产品中心', url: '/products/' },
      { title: '客户案例', url: '/cases/' },
      { title: '关于我们', url: '/about/' },
      { title: '联系我们', url: '/contact/' },
    ],
    hero: {
      eyebrow: '企业级产品与服务',
      title: '把复杂的数据，变成确定的增长',
      description: '一体化数据平台，覆盖采集、治理、分析与应用的完整链路。',
      primary: { text: '预约演示', url: '/contact/' },
      secondary: { text: '查看产品', url: '/products/' },
      note: '已通过等保三级 · 支持私有化部署',
    },
    products: [
      {
        name: '澜图云', tagline: '数据底座', icon: '▦', badge: '旗舰',
        desc: '统一的数据接入、存储与计算底座。',
        url: '/products/lantu-cloud/',
        features: ['多源实时接入', '弹性算力调度', '细粒度权限'],
      },
      // ... 建议 3 或 6 个
    ],
    features: [
      { icon: '◈', title: '稳定可靠', desc: '多可用区容灾，服务可用性 99.99%。' },
      { icon: '◇', title: '安全合规', desc: '全链路审计与行列级权限控制。' },
      { icon: '↗', title: '弹性扩展', desc: '从试点到集团级规模，无需重构。' },
      { icon: '☷', title: '开放集成', desc: '标准 API 与主流生态无缝对接。' },
    ],
    stats: [
      { value: '1200', suffix: '+', label: '企业客户' },
      { value: '99.99', suffix: '%', label: '服务可用性' },
      { value: '60', suffix: '+', label: '覆盖行业' },
      { value: '30', suffix: 'PB', label: '日均处理数据量' },
    ],
    clients: ['华辰集团', '远海物流', '启明金融', '数创科技', '云合医疗'],
    solutions: [
      { title: '集团数据中台', desc: '打通多业务系统，建立统一指标与资产目录。' },
      { title: '实时经营分析', desc: '秒级数据新鲜度，让决策跟上业务变化。' },
      { title: '合规与审计', desc: '全链路留痕，满足行业监管与内部风控要求。' },
    ],
    cases: [
      { tag: '制造', metric: '42%', metricLabel: '运维成本下降', title: '某大型制造集团的数据整合',
        desc: '统一 17 套业务系统的数据口径，报表产出从天级缩短到分钟级。', client: '华辰集团' },
    ],
    cta: {
      eyebrow: '下一步', title: '聊聊你的业务，我们给出可落地的方案',
      description: '留下需求，产品顾问将在一个工作日内与你联系。',
      buttonText: '预约演示', url: '/contact/',
    },
    contact: {
      phone: '400-800-1234', email: 'hello@example.com',
      address: '上海市浦东新区科苑路 88 号', hours: '工作日 09:00–18:00',
      // action: 'https://formspree.io/f/your-id', // 配了就走表单服务
      formTitle: '预约产品演示', submitText: '提交需求',
    },
    copyright: '© 澜图科技',
    newsUrl: '/news/',
    newsTitle: '产品与公司的近期进展',
  },
  theme: 'company',
  pagination: { enabled: false }, // 首页是落地页，见下方说明
  indexes: { categories: { enabled: false }, archives: { enabled: false } },
};
```

`site.hero`、`site.products` 等字段会原样进入模板上下文；也可以把任意数组拆到 `data/*.json`，主题会按上表自动回退。

## 预约演示表单

`content/contact.md` 使用 `layout: contact.html`，主题自带表单（姓名、公司、邮箱、电话、需求）。两种后端二选一：

```js
site: {
  contact: {
    // 方式一：第三方表单服务（Formspree / FormSubmit / 自建接口），POST 提交
    action: 'https://formspree.io/f/your-id',
    // 方式二：没配 action 时用 mailto 打开邮件客户端
    email: 'hello@example.com',
  },
}
```

两者都没配时，表单阻止提交并提示先配置，不会静默丢数据。

## Favicons 与分享图

主题自带品牌资源（构建时复制到 `assets/`）：

| 文件 | 用途 |
| --- | --- |
| `favicon.svg` | 现代浏览器矢量图标 |
| `favicon.ico` | 传统标签页图标 |
| `favicon-16/32/48.png` | 各尺寸标签页图标 |
| `apple-touch-icon.png` | iOS 主屏幕图标（180×180） |
| `og-default.png` | 社交分享默认图（1200×630，另有 SVG 源文件） |
| `cover-default.svg` | 文章/案例默认封面占位 |

`site.favicon` 可整体覆盖 favicon，`site.ogImage` 可覆盖默认分享图；页面 front-matter 的 `ogTitle` / `ogDescription` / `ogImage` / `ogType` 也能逐页覆盖。每个页面都会输出 OG / Twitter Card / canonical，只有配置了 `site.url` 才输出绝对 URL 相关标签。

## 布局

| 布局 | 用途 |
| --- | --- |
| `index.html` | 企业首页（全部落地页区块） |
| `page.html` | 普通页面（关于、说明等），带面包屑与联系侧栏 |
| `post.html` | 新闻 / 文章详情，带日期、阅读时长、更多动态 |
| `collection.html` | 自定义集合列表页（产品中心、案例、新闻中心） |
| `contact.html` | 联系 / 预约演示页（表单 + 联系方式） |
| `taxonomy.html` | 分类 / 标签 / 系列词条页（新闻写了 `category` 时必需） |

主题不提供 `archives.html` / `categories.html`，引擎不会生成归档与分类索引空页面；但**提供** `taxonomy.html`，因为只要文章写了 `category` / `tags` / `series`，引擎就会生成词条页，缺布局会直接构建失败。建议同时关掉 `indexes`，并把 `nav` 只指向真实存在的页面，避免死链。

若需要集合页，在配置里声明（引擎检测到 `collection.html` 才会生成）：

```js
collections: {
  products: { title: '产品中心', dir: 'products', perPage: 9 },
  cases: { title: '客户案例', dir: 'cases', perPage: 9 },
  news: { title: '新闻动态', dir: 'news', perPage: 9 },
},
```

## 交互与约定

- 顶部导航滚动后加边框阴影，窄屏折叠为汉堡菜单；回到顶部按钮滚动 360px 后出现
- 指标数字用 `IntersectionObserver` 入场递增，尊重 `prefers-reduced-motion` 之外的默认值，不支持时直接显示原值
- 页脚年份由脚本填当前年，不需要每次改配置
- 首页是落地页而非文章流：**必须设 `pagination: { enabled: false }`**。引擎会检测首页模板是否渲染文章列表来决定要不要生成 `/page/N/`，而本主题首页会取最新 3 篇新闻，开着分页会在 `/page/2/` 重复渲染整个落地页
- 新闻动态取默认文章流最新 3 篇；不想显示新闻就不写 `content/posts/` 下的文章
- 响应式断点 1080 / 900 / 680px，产品、案例、新闻卡片在窄屏自动降为 2 列 / 1 列
