/* ============================================================
   xfmpress-theme-enterprise · 交互脚本
   移植自 hexo-theme-xongyi，图标集与搜索交互保持一致；
   模板以 data-icon 标记图标位，由本脚本注入 SVG（零构建、零依赖）。
   ============================================================ */
(function () {
  'use strict';

  var CFG = window.XY || {};

  /* ---------------------------------------------------------
     分类图标（对应参考主题 scripts/theme-helpers.js 的 ICON_PATHS）
     --------------------------------------------------------- */
  var ICON_PATHS = {
    'paint-detection': '<path d="M12 3s5.5 6.4 5.5 10.2A5.5 5.5 0 0 1 6.5 13.2C6.5 9.4 12 3 12 3z"/>',
    'general-analysis': '<path d="M9 3h6M10.5 3v6.2L5.4 18A2 2 0 0 0 7.2 21h9.6a2 2 0 0 0 1.8-3L13.5 9.2V3"/><path d="M8 15h8"/>',
    'optical-experiments': '<path d="M2.5 12S6 6.2 12 6.2 21.5 12 21.5 12 18 17.8 12 17.8 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    'climate-experiment': '<path d="M14.5 14.3V4.8a2.5 2.5 0 1 0-5 0v9.5a4.5 4.5 0 1 0 5 0z"/><path d="M12 8v7"/>',
    'oil-detection': '<path d="M6 4h12M8 4v13a4 4 0 0 0 8 0V4"/><path d="M8 13h8"/>',
    'electronic-balance': '<path d="M12 4v16M8 20h8M12 7l8 4H4z"/><path d="M6.5 11 4 16.5h5zM17.5 11 15 16.5h5z"/>',
    'rubber-testing': '<path d="M3 16c2.5 0 3.5-8 6-8s3.5 8 6 8 2.5-4 3-4"/><path d="M3 20h18"/>',
    'consumable-supplies': '<path d="M21 8.5 12 3 3 8.5v7L12 21l9-5.5v-7z"/><path d="M3 8.5 12 14l9-5.5M12 14v7"/>',
    'product': '<rect x="3" y="3" width="7" height="7" rx="1.2"/><rect x="14" y="3" width="7" height="7" rx="1.2"/><rect x="3" y="14" width="7" height="7" rx="1.2"/><rect x="14" y="14" width="7" height="7" rx="1.2"/>',
    'hot-product': '<path d="M12 22c4 0 7-2.7 7-6.7 0-3.6-2.6-6-4.5-8.2C12.9 5.3 12 3 12 3s-.8 2.6-2.5 4.7C7.4 10 5 12.3 5 15.3 5 19.3 8 22 12 22z"/><path d="M12 22c-1.7 0-3-1.2-3-2.9 0-1.5 1.2-2.5 2-3.7.6-.9.9-2 .9-2s1.6 2 2.2 3.1c.5 1 .9 1.9.9 2.8 0 1.6-1.3 2.7-3 2.7z"/>',
    'company-news': '<path d="M4 5h12v14H4z"/><path d="M16 9h4v8a2 2 0 0 1-2 2h-2"/><path d="M7 9h6M7 12h6M7 15h4"/>',
    'trade-news': '<path d="M3 17l6-6 4 4 8-8"/><path d="M21 7v5h-5"/>',
    news: '<path d="M3 11v2a1 1 0 0 0 1 1h2l4 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M14 9a4 4 0 0 1 0 6"/>'
  };
  var SVG_OPEN = '<svg class="xy-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';

  function initIcons() {
    document.querySelectorAll('[data-icon]').forEach(function (el) {
      var body = ICON_PATHS[el.getAttribute('data-icon')] || ICON_PATHS.product;
      // 模板里图标位本身就是一个 .xy-icon svg：补齐 viewBox / 描边属性再补内部路径，
      // 否则 SVG 会用默认 fill（黑色实心）和默认 viewBox，图标被裁成一团黑块。
      if (el.tagName.toLowerCase() === 'svg') {
        el.setAttribute('viewBox', '0 0 24 24');
        el.setAttribute('fill', 'none');
        el.setAttribute('stroke', 'currentColor');
        el.setAttribute('stroke-width', '1.6');
        el.setAttribute('stroke-linecap', 'round');
        el.setAttribute('stroke-linejoin', 'round');
        el.innerHTML = body;
      } else el.innerHTML = SVG_OPEN + body + '</svg>';
    });
  }

  /* ---------------------------------------------------------
     移动端导航
     --------------------------------------------------------- */
  function initNav() {
    var toggle = document.getElementById('navToggle');
    var nav = document.getElementById('nav');
    if (!toggle || !nav) return;

    function close() {
      nav.classList.remove('is-open');
      toggle.setAttribute('aria-expanded', 'false');
      document.body.style.overflow = '';
    }

    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      document.body.style.overflow = open ? 'hidden' : '';
    });

    // 移动端：带子菜单的父项点击展开，而不是跳转
    nav.querySelectorAll('.nav__item.has-sub > .nav__link').forEach(function (link) {
      link.addEventListener('click', function (e) {
        if (window.innerWidth > 820) return;
        e.preventDefault();
        var item = link.parentNode;
        var willOpen = !item.classList.contains('is-open');
        nav.querySelectorAll('.nav__item.has-sub').forEach(function (it) {
          it.classList.remove('is-open');
        });
        if (willOpen) item.classList.add('is-open');
      });
    });

    document.addEventListener('click', function (e) {
      if (!nav.classList.contains('is-open')) return;
      if (nav.contains(e.target) || toggle.contains(e.target)) return;
      close();
    });

    window.addEventListener('resize', function () {
      if (window.innerWidth > 820) close();
    });
  }

  /* ---------------------------------------------------------
     返回顶部
     --------------------------------------------------------- */
  function initToTop() {
    if (CFG.backToTop === false) return;
    var btn = document.getElementById('toTop');
    if (!btn) return;

    function onScroll() {
      if (window.scrollY > 420) btn.removeAttribute('hidden');
      else btn.setAttribute('hidden', '');
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    btn.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  /* ---------------------------------------------------------
     图片放大预览
     --------------------------------------------------------- */
  function initLightbox() {
    if (CFG.lightbox === false) return;
    var box = document.getElementById('lightbox');
    if (!box) return;

    var imgEl = box.querySelector('.lightbox__img');
    var btnClose = box.querySelector('.lightbox__close');
    var btnPrev = box.querySelector('.lightbox__nav--prev');
    var btnNext = box.querySelector('.lightbox__nav--next');
    var sources = [];
    var index = 0;

    function collect() {
      var scope = document.getElementById('postContent') || document.querySelector('.post-content');
      if (!scope) return [];
      var out = [];
      scope.querySelectorAll('img').forEach(function (im) {
        var src = im.getAttribute('src');
        if (src && out.indexOf(src) === -1) out.push(src);
      });
      return out;
    }

    function show(i) {
      if (!sources.length) return;
      index = (i + sources.length) % sources.length;
      imgEl.setAttribute('src', sources[index]);
      imgEl.setAttribute('alt', '');
    }

    function open(src) {
      sources = collect();
      var i = sources.indexOf(src);
      show(i < 0 ? 0 : i);
      box.removeAttribute('hidden');
      document.body.style.overflow = 'hidden';
    }

    function close() {
      box.setAttribute('hidden', '');
      document.body.style.overflow = '';
      imgEl.setAttribute('src', '');
    }

    document.addEventListener('click', function (e) {
      var img = e.target.closest ? e.target.closest('.post-content img, .page-content img') : null;
      if (!img) return;
      var link = img.closest('a');
      var src = img.getAttribute('src');
      var target = (link && link.getAttribute('href')) || src;
      e.preventDefault();
      open(src);
    });

    btnClose.addEventListener('click', close);
    btnPrev.addEventListener('click', function () { show(index - 1); });
    btnNext.addEventListener('click', function () { show(index + 1); });
    box.addEventListener('click', function (e) {
      if (e.target === box) close();
    });

    document.addEventListener('keydown', function (e) {
      if (box.hasAttribute('hidden')) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowLeft') show(index - 1);
      if (e.key === 'ArrowRight') show(index + 1);
    });
  }

  /* ---------------------------------------------------------
     产品搜索
     --------------------------------------------------------- */
  function initSearch() {
    var form = document.getElementById('searchPage');
    if (!form || CFG.search === false) return;

    var input = document.getElementById('searchInput');
    var results = document.getElementById('searchResults');
    var status = document.getElementById('searchStatus');
    var emptyEl = document.getElementById('searchEmpty');
    var data = null;

    // 兼容两种索引：xfm-plugin-search 的 { items: [...] } 与 Hexo 版 { posts: [...] }
    function normalize(json) {
      var raw = (json && (json.items || json.posts)) || [];
      return raw.map(function (p) {
        return {
          url: p.url || '',
          title: p.title || '',
          cover: p.cover || '',
          categories: p.categories || (p.category ? [p.category] : (p.tags || [])),
          text: p.text || p.description || '',
          date: p.date || ''
        };
      });
    }

    function esc(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
      });
    }

    function card(p) {
      var media = p.cover
        ? '<img src="' + esc(p.cover) + '" alt="' + esc(p.title) + '" loading="lazy">'
        : '<span class="pcard__ph"><svg class="xy-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="7" height="7" rx="1.2"/><rect x="14" y="3" width="7" height="7" rx="1.2"/><rect x="3" y="14" width="7" height="7" rx="1.2"/><rect x="14" y="14" width="7" height="7" rx="1.2"/></svg></span>';
      var chip = p.categories && p.categories.length
        ? '<span class="chip">' + esc(p.categories[0]) + '</span>'
        : '';
      return '' +
        '<article class="pcard">' +
        '<a class="pcard__media" href="' + esc(p.url) + '">' + media + '</a>' +
        '<div class="pcard__body">' +
        '<h3 class="pcard__title"><a href="' + esc(p.url) + '">' + esc(p.title) + '</a></h3>' +
        '<p class="pcard__desc">' + esc((p.text || '').slice(0, 60)) + '</p>' +
        '<div class="pcard__foot">' + chip +
        '<span class="pcard__more">查看详情<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg></span>' +
        '</div></div></article>';
    }

    function render(q) {
      q = (q || '').trim().toLowerCase();
      if (!q) {
        status.textContent = '';
        results.innerHTML = '';
        emptyEl.setAttribute('hidden', '');
        return;
      }
      var words = q.split(/\s+/).filter(Boolean);
      var hits = data.filter(function (p) {
        var hay = (p.title + ' ' + (p.categories || []).join(' ') + ' ' + (p.text || '')).toLowerCase();
        return words.every(function (w) { return hay.indexOf(w) !== -1; });
      });
      status.textContent = '共找到 ' + hits.length + ' 个结果';
      if (!hits.length) {
        results.innerHTML = '';
        emptyEl.removeAttribute('hidden');
        return;
      }
      emptyEl.setAttribute('hidden', '');
      results.innerHTML = hits.slice(0, 60).map(card).join('');
    }

    function search(q) {
      input.value = q || '';
      if (!data) {
        status.textContent = '正在加载产品数据…';
        fetch(CFG.searchUrl || '/search.json')
          .then(function (r) { return r.json(); })
          .then(function (json) {
            data = normalize(json);
            render(q);
          })
          .catch(function () {
            status.textContent = '产品数据加载失败，请安装 xfm-plugin-search 并重新构建站点。';
          });
      } else {
        render(q);
      }
      if (window.history && window.history.replaceState) {
        var url = window.location.pathname + (q ? '?q=' + encodeURIComponent(q) : '');
        window.history.replaceState(null, '', url);
      }
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      search(input.value);
    });

    input.addEventListener('input', function () {
      clearTimeout(input._t);
      input._t = setTimeout(function () { search(input.value); }, 220);
    });

    form.querySelectorAll('.js-hot').forEach(function (b) {
      b.addEventListener('click', function () {
        search(b.getAttribute('data-q'));
        input.focus();
      });
    });

    var params = new URLSearchParams(window.location.search);
    var initial = params.get('q') || '';
    if (initial) search(initial);
  }

  /* ---------------------------------------------------------
     启动
     --------------------------------------------------------- */
  function ready(fn) {
    if (document.readyState !== 'loading') fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }

  ready(function () {
    initIcons();
    initNav();
    initToTop();
    initLightbox();
    initSearch();
  });
})();
