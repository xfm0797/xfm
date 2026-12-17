/* xfmpress company theme — 交互脚本（零依赖） */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ---------- 顶部导航状态 / 回到顶部 ---------- */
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

  /* ---------- 页脚年份 ---------- */
  var year = $('#year');
  if (year) year.textContent = String(new Date().getFullYear());

  /* ---------- 数据指标入场动画 ---------- */
  var counters = $$('[data-count]');
  function animate(el) {
    var raw = String(el.getAttribute('data-count') || el.textContent || '').trim();
    var target = parseFloat(raw.replace(/,/g, ''));
    if (!isFinite(target)) return;
    var decimals = (raw.split('.')[1] || '').replace(/[^0-9]/g, '').length;
    var suffix = raw.replace(/[0-9.,\s-]/g, '');
    var duration = 1100;
    var start = null;
    function step(ts) {
      if (start === null) start = ts;
      var p = Math.min(1, (ts - start) / duration);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = (target * eased).toFixed(decimals) + suffix;
      if (p < 1) requestAnimationFrame(step);
      else el.textContent = target.toFixed(decimals) + suffix;
    }
    requestAnimationFrame(step);
  }
  if (counters.length && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        io.unobserve(entry.target);
        animate(entry.target);
      });
    }, { threshold: 0.4 });
    counters.forEach(function (el) { io.observe(el); });
  }

  /* ---------- 预约/咨询表单 ----------
     配置 site.contact.action 时交给表单服务（POST）；
     否则回退到 site.contact.email 的 mailto，两者都没配置时明确提示，不静默丢数据。 */
  var form = $('#lead-form');
  if (form) {
    form.addEventListener('submit', function (event) {
      var action = form.getAttribute('data-action');
      var email = form.getAttribute('data-email');
      var hint = $('#form-hint');
      if (action) {
        form.setAttribute('method', 'post');
        form.setAttribute('action', action);
        return;
      }
      event.preventDefault();
      if (!email) {
        if (hint) {
          hint.textContent = '尚未配置表单服务或联系邮箱，请先在站点配置里设置 site.contact。';
          hint.className = 'form-hint error';
        }
        return;
      }
      var d = new FormData(form);
      var name = d.get('name') || '';
      var company = d.get('company') || '';
      var lines = [
        '姓名：' + name,
        '公司：' + company,
        '邮箱：' + (d.get('email') || ''),
        '电话：' + (d.get('phone') || ''),
        '',
        '需求描述：',
        d.get('message') || ''
      ];
      var subject = '【官网咨询】' + (company || name);
      if (hint) {
        hint.textContent = '正在打开邮件客户端，发送后我们会在一个工作日内回复。';
        hint.className = 'form-hint ok';
      }
      window.location.href = 'mailto:' + email +
        '?subject=' + encodeURIComponent(subject) +
        '&body=' + encodeURIComponent(lines.join('\n'));
    });
  }
})();
