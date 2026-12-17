// xfmpress-theme-company 示例站点：企业产品展示落地页
// 主题数据源既支持 site.* 配置，也支持 data/*.json；本例产品用 data/products.json。
export default {
  site: {
    title: '澜图科技',
    description: '让每一家企业都能用上可靠、可控的数据基础设施。',
    slogan: '企业级数据平台',
    lang: 'zh-CN',
    url: 'https://company.example.com', // 换成真实域名才有 og:url / canonical（结尾不加斜杠）
    brandTag: '企业服务',
    copyright: '© 澜图科技有限公司',

    nav: [
      { title: '首页', url: '/' },
      { title: '产品中心', url: '/products/' },
      { title: '客户案例', url: '/cases/' },
      { title: '关于我们', url: '/about/' },
      { title: '联系我们', url: '/contact/' },
    ],
    footerLinks: [
      { title: '公司简介', url: '/about/' },
      { title: '客户案例', url: '/cases/' },
      { title: '联系我们', url: '/contact/' },
      { title: '产品中心', url: '/products/' },
    ],

    hero: {
      eyebrow: '企业级产品与服务',
      title: '把复杂的数据，变成确定的增长',
      description: '一体化数据平台，覆盖采集、治理、分析与应用的完整链路，让每个团队都能放心用数据做决策。',
      primary: { text: '预约产品演示', url: '/contact/' },
      secondary: { text: '查看产品矩阵', url: '/products/' },
      note: '已通过等保三级 · 支持私有化部署 · 7×24 技术支持',
    },

    features: [
      { icon: '◈', title: '稳定可靠', desc: '多可用区容灾与自动故障转移，服务可用性 99.99%。' },
      { icon: '◇', title: '安全合规', desc: '全链路审计、行列级权限与数据脱敏，满足监管要求。' },
      { icon: '↗', title: '弹性扩展', desc: '从部门试点到集团级规模平滑扩容，无需重构架构。' },
      { icon: '☷', title: '开放集成', desc: '标准 API 与主流生态无缝对接，保护既有投资。' },
    ],
    stats: [
      { value: '1200', suffix: '+', label: '企业客户', desc: '覆盖 60+ 细分行业' },
      { value: '99.99', suffix: '%', label: '服务可用性', desc: '多可用区容灾' },
      { value: '30', suffix: 'PB', label: '日均处理数据量', desc: '实时与离线一体' },
      { value: '42', suffix: '%', label: '平均运维成本下降', desc: '来自客户实测' },
    ],
    clients: ['华辰集团', '远海物流', '启明金融', '数创科技', '云合医疗', '恒益能源'],
    solutions: [
      { title: '集团数据中台', desc: '打通多业务系统，建立统一指标口径与数据资产目录，消除重复建设。' },
      { title: '实时经营分析', desc: '秒级数据新鲜度，让经营看板与业务变化保持同步。' },
      { title: '合规与审计', desc: '全链路留痕、细粒度授权，满足行业监管与内部风控要求。' },
    ],
    cases: [
      {
        tag: '智能制造', metric: '42%', metricLabel: '运维成本下降',
        title: '某大型制造集团的数据整合', desc: '统一 17 套业务系统的数据口径，报表产出从天级缩短到分钟级。',
        client: '华辰集团', url: '/cases/manufacturing/',
      },
      {
        tag: '金融服务', metric: '8×', metricLabel: '风控响应提速',
        title: '实时风控指标平台', desc: '把批处理风控规则迁移到实时链路，异常交易识别进入秒级。',
        client: '启明金融', url: '/cases/finance/',
      },
      {
        tag: '医疗健康', metric: '99.99%', metricLabel: '服务可用性',
        title: '多院区数据统一治理', desc: '在合规前提下完成 9 个院区的数据归集与分级授权。',
        client: '云合医疗', url: '/cases/healthcare/',
      },
    ],

    cta: {
      eyebrow: '下一步',
      title: '聊聊你的业务，我们给出可落地的方案',
      description: '留下需求，产品顾问将在一个工作日内与你联系，安排演示与试用。',
      buttonText: '预约产品演示',
      url: '/contact/',
    },
    contact: {
      phone: '400-800-1234',
      email: 'hello@lantu.example.com',
      address: '上海市浦东新区科苑路 88 号',
      hours: '工作日 09:00–18:00',
      // action: 'https://formspree.io/f/your-id', // 配了就走表单服务；留空则用 mailto 回退
      formTitle: '预约产品演示',
      formDesc: '填写以下信息，我们会尽快与你取得联系。',
      submitText: '提交需求',
    },

    productsTitle: '为不同规模的业务而构建',
    productsDesc: '从启动到规模化，模块化产品组合覆盖每一个阶段的核心需求。',
    featuresTitle: '稳定、可控、可持续',
    casesTitle: '他们正在用它创造价值',
    newsTitle: '产品与公司的近期进展',
    trustLabel: '已服务 1200+ 企业客户',
  },

  // company 是 npm-only 主题：正式站点需 npm i -D xfmpress-theme-company；
  // 在本仓库内构建时 CLI 会直接解析到本地 themes/company/ 副本。
  theme: 'company',
  // 企业站首页是落地页，不是文章流：必须关闭分页，否则 /page/2/ 会重复渲染整个落地页
  pagination: { enabled: false },
  // 主题不提供 categories.html / archives.html，关掉索引页避免空页面
  indexes: { categories: { enabled: false }, archives: { enabled: false } },
  // 集合页由主题自带 collection.html 渲染：/products/ 与 /cases/
  collections: {
    products: { title: '产品中心', description: '模块化产品组合，覆盖数据生命周期的每一环', dir: 'products', perPage: 9 },
    cases: { title: '客户案例', description: '来自不同行业的真实实践', dir: 'cases', perPage: 9 },
  },
  defaults: { layout: 'page.html' },
};
