/* xfmpress nav theme — 交互脚本（零依赖） */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ---------- 顶部滚动状态 / 回到顶部 ---------- */
  var header = $('#site-header');
  var toTop = $('#to-top');
  function onScroll() {
    var y = window.scrollY || window.pageYOffset || 0;
    if (header) header.classList.toggle('scrolled', y > 12);
    if (toTop) toTop.classList.toggle('visible', y > 360);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  if (toTop) toTop.addEventListener('click', function () {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  /* ---------- 移动端导航 ---------- */
  var menuToggle = $('#menu-toggle');
  var topNav = $('#top-nav');
  if (menuToggle && topNav) {
    menuToggle.addEventListener('click', function () {
      var open = topNav.classList.toggle('open');
      menuToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      menuToggle.classList.toggle('active', open);
    });
    $$('a', topNav).forEach(function (a) {
      a.addEventListener('click', function () {
        topNav.classList.remove('open');
        menuToggle.setAttribute('aria-expanded', 'false');
        menuToggle.classList.remove('active');
      });
    });
  }

  /* ---------- 搜索 + 分类筛选 ---------- */
  var search = $('#nav-search');
  var filterBar = $('#filter-bar');
  var empty = $('#empty-state');
  var cards = $$('.link-card');
  var groups = $$('.link-group');
  var activeFilter = 'all';

  function apply() {
    var q = (search && search.value || '').trim().toLowerCase();
    var words = q ? q.split(/\s+/) : [];
    var visibleCards = 0;

    cards.forEach(function (card) {
      var text = (card.getAttribute('data-search') || '').toLowerCase();
      var match = words.every(function (w) { return text.indexOf(w) !== -1; });
      var inGroup = activeFilter === 'all' || card.closest('.link-group').getAttribute('data-group') === activeFilter;
      var show = match && inGroup;
      card.hidden = !show;
      if (show) visibleCards++;
    });

    groups.forEach(function (group) {
      var shown = $$('.link-card', group).some(function (c) { return !c.hidden; });
      group.hidden = !shown;
    });
    if (empty) empty.hidden = visibleCards > 0;
  }

  if (search) {
    search.addEventListener('input', apply);
    document.addEventListener('keydown', function (e) {
      if (e.key === '/' && document.activeElement !== search && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) {
        e.preventDefault();
        search.focus();
      }
      if (e.key === 'Escape' && document.activeElement === search) {
        search.value = '';
        apply();
        search.blur();
      }
    });
  }

  if (filterBar) {
    filterBar.addEventListener('click', function (e) {
      var chip = e.target.closest('.chip');
      if (!chip) return;
      activeFilter = chip.getAttribute('data-filter') || 'all';
      $$('.chip', filterBar).forEach(function (c) { c.classList.toggle('active', c === chip); });
      apply();
    });
  }

  /* ---------- 随机逛逛 ---------- */
  var randomBtn = $('#random-link');
  if (randomBtn) randomBtn.addEventListener('click', function () {
    var pool = cards.filter(function (c) { return !c.hidden; });
    if (!pool.length) pool = cards;
    if (!pool.length) return;
    var picked = pool[Math.floor(Math.random() * pool.length)];
    window.open(picked.href, '_blank', 'noopener,noreferrer');
  });

  /* ---------- 可选：按域名加载站点 favicon（默认关闭，不产生外部请求） ---------- */
  var script = document.querySelector('script[src$="main.js"]');
  var service = script ? (script.getAttribute('data-favicon-service') || '') : '';
  if (service && service.indexOf('{domain}') !== -1) {
    cards.forEach(function (card) {
      var logo = $('.link-logo', card);
      if (!logo || $('.logo-img', logo)) return;
      var domain;
      try { domain = new URL(card.href).hostname; } catch (e) { return; }
      if (!domain) return;
      var img = document.createElement('img');
      img.className = 'logo-img';
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.src = service.replace('{domain}', encodeURIComponent(domain));
      img.onerror = function () { img.remove(); };
      logo.insertBefore(img, logo.firstChild);
    });
  }

  /* ---------- 申请表单：未配置后端时回退为邮件 ---------- */
  var form = $('#apply-form');
  if (form) {
    form.addEventListener('submit', function (e) {
      var action = (form.getAttribute('action') || '').trim();
      var email = (form.getAttribute('data-mailto') || '').trim();
      if (action) return; // 交给第三方表单服务
      e.preventDefault();
      var note = $('#form-note');
      var data = new FormData(form);
      var name = data.get('name') || '';
      var url = data.get('url') || '';
      var category = data.get('category') || '';
      var contact = data.get('email') || '';
      var desc = data.get('description') || '';
      var body = '网站名称：' + name + '\n网站地址：' + url + '\n推荐分类：' + category +
        '\n联系邮箱：' + contact + '\n\n推荐理由：\n' + desc;
      if (email) {
        window.location.href = 'mailto:' + email + '?subject=' +
          encodeURIComponent('提交网址：' + name) + '&body=' + encodeURIComponent(body);
        if (note) note.textContent = '已为你打开邮件客户端，发送后我们会收到申请。';
      } else if (note) {
        note.textContent = '尚未配置提交地址：请在站点配置里设置 submit.action 或 submit.email，也可以直接在下方留言。';
        note.classList.add('warning');
      }
    });
  }
})();
