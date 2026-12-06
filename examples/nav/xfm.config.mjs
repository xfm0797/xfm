export default {
  site: {
    title: '青屿导航',
    description: '精选设计、开发、效率与 AI 工具，一页找到真正好用的网站。',
    lang: 'zh-CN',
    // 填了 site.url 才会输出 og:url / canonical；正式站点请换成真实域名（结尾不要加斜杠）
    url: 'https://nav.example.com',

    nav: [
      { title: '发现', url: '/' },
      { title: '关于', url: '/about/' },
      { title: '提交网址', url: '/submit/' },
    ],

    // 申请提交入口：配 action 交给表单服务；不配则回退为 mailto
    submit: {
      url: '/submit/',
      // action: 'https://formspree.io/f/your-id',
      email: 'hello@example.com',
    },

    // 可选：按域名加载真实站点图标；留空则只用内置字母图标，零外部请求
    // faviconService: 'https://www.google.com/s2/favicons?domain={domain}&sz=64',
  },
  theme: 'nav',
};
