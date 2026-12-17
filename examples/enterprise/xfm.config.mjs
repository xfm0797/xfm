// xfmpress-theme-enterprise 示例站点：B2B 检测仪器产品目录
// 主题全部区块由 site.* 驱动；分类用英文 slug，中文名走 categoryNames 映射。
export default {
  site: {
    title: '衡科仪器',
    description: '二十余年行业经验，为涂料、橡塑、电镀、电子等行业提供检测仪器与实验耗材整体配套服务。',
    keywords: '检测仪器,实验设备,粘度计,测厚仪,色差仪,试验箱,电子天平',
    author: 'xfm0797',
    lang: 'zh-CN',
    url: 'https://instruments.example.com',

    brand: {
      name: '衡科仪器',
      logoText: '衡科仪器',
      logoSub: 'HENGKE INSTRUMENTS',
      slogan: '检测仪器 · 实验设备专业供应商',
      since: '2001',
    },

    company: {
      fullName: '佛山市衡科检测仪器有限公司',
      address: '广东省佛山市顺德区大良环市北路 279 号',
      postcode: '528300',
      phone: '0757-22333012',
      mobile: '13727437137',
      fax: '0757-22333012 转 375',
      email: 'sales@hengke.example.com',
      site: 'https://instruments.example.com',
      contacts: '梁先生 / 覃先生 / 江小姐',
    },

    home: {
      heroTitle: '专业检测仪器一站式采购',
      heroSub: '涂料检测 · 橡塑检测 · 光学仪器 · 实验室通用分析仪器 · 实验耗材',
      heroDesc: '二十余年行业经验，专业销售与代理，为涂料、橡塑、电镀、电子等行业提供检测仪器及实验耗材整体配套服务。',
      searchPlaceholder: '输入产品名称，如「粘度计」「测厚仪」「色差仪」',
      categoryTitle: '产品分类',
      categoryDesc: '按应用领域快速查找所需检测仪器',
      hotTitle: '热销产品',
      hotDesc: '客户咨询与采购最多的仪器设备',
      latestTitle: '最新上架',
      latestDesc: '持续更新的产品与资讯',
      newsTitle: '新闻资讯',
    },

    hotKeywords: ['粘度计', '测厚仪', '色差仪', '光泽度仪', '试验箱', '电子天平'],
    stats: [
      { value: '1200+', label: '在售产品' },
      { value: '9', label: '产品分类' },
      { value: '20+', label: '年行业经验' },
      { value: '1000+', label: '服务客户' },
    ],

    // 分类中文名 / 描述 / 图标（对应原 Hexo 主题 cat_names / cat_desc / cat_icon）
    categoryNames: {
      'paint-detection': '涂料检测仪器',
      'general-analysis': '通用分析仪器',
      'optical-experiments': '光学仪器',
      'climate-experiment': '环境试验箱',
      'oil-detection': '石油产品检测',
      'electronic-balance': '电子天平',
      'rubber-testing': '橡胶检测仪器',
      'consumable-supplies': '实验耗材',
      product: '综合产品展示',
      'company-news': '公司新闻',
      'trade-news': '行业动态',
    },
    categoryDescs: {
      'paint-detection': '粘度计、测厚仪、色差仪、光泽度仪、硬度计等',
      'general-analysis': '天平、干燥箱、培养箱、搅拌器等实验通用设备',
      'optical-experiments': '分光光度计、比色箱、反射率仪等光学分析仪器',
      'climate-experiment': '高低温、恒温恒湿、盐雾、紫外老化等试验箱',
      'oil-detection': '闪点、粘度、蒸馏、针入度等石油产品试验器',
      'electronic-balance': '分析天平、精密电子秤、密度天平',
      'rubber-testing': '橡胶、塑料及相关材料检测仪器',
      'consumable-supplies': '玻璃器皿、化学试剂、实验耗材',
      product: '综合产品展示',
      'company-news': '公司动态与公告',
      'trade-news': '行业资讯与动态',
    },
    categoryIcons: {
      'paint-detection': 'paint-detection',
      'general-analysis': 'general-analysis',
      'optical-experiments': 'optical-experiments',
      'climate-experiment': 'climate-experiment',
      'oil-detection': 'oil-detection',
      'electronic-balance': 'electronic-balance',
      'rubber-testing': 'rubber-testing',
      'consumable-supplies': 'consumable-supplies',
      product: 'product',
      'company-news': 'company-news',
      'trade-news': 'trade-news',
    },

    productCategories: [
      'paint-detection', 'general-analysis', 'optical-experiments',
      'climate-experiment', 'oil-detection', 'electronic-balance',
      'rubber-testing', 'consumable-supplies', 'product',
    ],
    newsCategories: ['company-news', 'trade-news'],

    hotCount: 8,
    latestCount: 8,
    aboutUrl: '/about/',
    contactUrl: '/contact/',
    searchUrl: '/search/',

    features: { search: true, lightbox: true, backToTop: true },
    footer: {
      copyrightStart: '2001',
      note: '本站所售仪器均可提供技术选型与售后支持',
    },
    prefooter: {
      title: '需要选型建议或产品报价？',
      desc: '我们的技术销售团队可为您提供仪器选型、参数对比与售后支持。',
    },
    inquiry: {
      title: '仪器选型 · 技术咨询',
      desc: '不确定该选哪款仪器？把您的检测需求告诉我们，工程师为您推荐合适机型。',
    },
  },

  // enterprise 是 npm-only 主题：正式站点需 npm i -D xfmpress-theme-enterprise；
  // 在仓库内构建时 CLI 会解析到本地 themes/enterprise/ 副本作回退。
  theme: 'enterprise',
  // 首页是落地页而非文章流，关闭分页避免 /page/N/ 重复渲染整个首页
  pagination: { enabled: false },
  // 主题自带 categories.html / archives.html，让引擎生成分类目录与全部产品页
  indexes: {
    categories: { title: '产品分类', description: '按应用领域浏览全部检测仪器与实验设备' },
    archives: { title: '全部产品' },
  },
  defaults: { layout: 'post.html' },
};
