(function () {
  'use strict';

  var state = null;
  var pendingPrompt = null;

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  async function api(path, body) {
    var options = body === undefined
      ? { method: 'GET' }
      : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
    var response = await fetch(path, options);
    return response.json();
  }

  function toast(message, isError) {
    var el = $('toast');
    el.textContent = message || '';
    el.className = 'toast' + (isError ? ' error' : '');
    el.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { el.hidden = true; }, 3600);
  }

  function showLog(text, open) {
    $('logBody').textContent = text || '（无输出）';
    if (open !== false) $('logDrawer').hidden = false;
  }

  function renderStats() {
    var sites = state.sites || [];
    var posts = sites.reduce(function (sum, site) { return sum + (site.posts || 0); }, 0);
    var built = sites.filter(function (site) { return site.hasDist; }).length;
    var live = (state.devs || []).length;
    var items = [
      [sites.length, '已发现站点'],
      [posts, '内容文件'],
      [built, '已构建'],
      [live, '运行中预览']
    ];
    $('stats').innerHTML = items.map(function (item) {
      return '<div class="stat"><div class="stat-value">' + item[0] + '</div><div class="stat-label">' + item[1] + '</div></div>';
    }).join('');
  }

  function runningDev(path) {
    return (state.devs || []).filter(function (dev) { return dev.path === path; })[0];
  }

  function renderSites() {
    var sites = state.sites || [];
    $('workspaceLabel').textContent = '工作区：' + (state.settings.workspace || '—');
    $('empty').hidden = sites.length > 0;
    $('siteGrid').innerHTML = sites.map(function (site) {
      var dev = runningDev(site.path);
      var initials = esc((site.title || site.name || 'x').slice(0, 1).toUpperCase());
      var meta = [
        '<span class="tag">主题 ' + esc(site.theme) + '</span>',
        '<span class="tag">' + site.posts + ' 篇内容</span>',
        '<span class="tag">' + (site.hasDist ? '已构建' : '未构建') + '</span>',
        dev ? '<span class="tag live">预览运行中</span>' : ''
      ].join('');
      var actions = [
        ['build', '构建', ''],
        [dev ? 'stop' : 'dev', dev ? '停止预览' : '预览', ''],
        ['new', '新建内容', ''],
        ['info', '信息', ''],
        ['open', '打开目录', ''],
        ['clean', '清理', 'danger']
      ].map(function (action) {
        return '<button class="action ' + action[2] + '" data-action="' + action[0] +
          '" data-path="' + esc(site.path) + '">' + action[1] + '</button>';
      }).join('');
      var preview = dev
        ? '<a class="preview-link" href="' + esc(dev.url) + '" target="_blank" rel="noreferrer">打开预览 ↗</a>'
        : '';
      return '<article class="site-card">' +
        '<div class="site-head"><div class="site-avatar">' + initials + '</div><div>' +
        '<div class="site-name">' + esc(site.title) + '</div>' +
        '<div class="site-path">' + esc(site.path) + '</div></div></div>' +
        '<div class="site-meta">' + meta + '</div>' +
        '<div class="site-actions">' + actions + '</div>' + preview +
        '</article>';
    }).join('');
  }

  function render() {
    $('versionChip').textContent = state.version ? 'xfm ' + state.version : 'CLI 未就绪';
    $('versionChip').title = state.launcher || state.error || '';
    renderStats();
    renderSites();
    if (state.error) toast(state.error, true);
  }

  async function load() {
    state = await api('/api/state');
    render();
  }

  function askPrompt(title, label, defaultValue, withSelect, callback) {
    $('promptTitle').textContent = title;
    $('promptLabel').firstChild.textContent = label;
    $('promptInput').value = defaultValue || '';
    $('promptSelectWrap').hidden = !withSelect;
    pendingPrompt = callback;
    $('promptDialog').showModal();
    setTimeout(function () { $('promptInput').focus(); $('promptInput').select(); }, 30);
  }

  function report(result, successMessage) {
    var isError = !result.ok;
    showLog((result.output || '') + (result.error ? '\n\n[错误] ' + result.error : ''));
    toast(isError ? (result.error || '操作失败') : (successMessage || result.message || '完成'), isError);
  }

  async function perform(action, sitePath) {
    var result;
    switch (action) {
      case 'build':
        result = await api('/api/build', { path: sitePath });
        report(result, '构建完成');
        break;
      case 'clean':
        result = await api('/api/clean', { path: sitePath });
        report(result, '清理完成');
        break;
      case 'info':
        result = await api('/api/info', { path: sitePath });
        report(result, '');
        break;
      case 'open':
        result = await api('/api/open', { path: sitePath });
        if (result.error) report(result, '');
        else toast(result.message);
        break;
      case 'dev':
      case 'stop':
        result = await api('/api/' + action, { path: sitePath });
        if (result.error) report(result, '');
        else {
          toast(result.message);
          if (result.url) window.open(result.url, '_blank', 'noreferrer');
          showLog(result.url ? '预览地址：' + result.url : result.message, false);
        }
        break;
      case 'new':
        askPrompt('新建内容', '标题', '', true, async function (value, layout) {
          if (!value.trim()) return;
          var res = await api('/api/new', { path: sitePath, layout: layout, title: value.trim() });
          report(res, '内容已创建');
          await load();
        });
        return;
    }
    await load();
  }

  function bind() {
    $('refreshBtn').onclick = function () { load(); toast('已刷新'); };
    $('closeLog').onclick = function () { $('logDrawer').hidden = true; };
    $('settingsBtn').onclick = function () {
      $('workspaceInput').value = (state && state.settings.workspace) || '';
      $('cliInput').value = (state && state.settings.cliHint) || '';
      $('launcherNote').textContent = (state && (state.launcher || state.error)) || '';
      $('settingsDialog').showModal();
    };
    $('settingsDialog').addEventListener('close', async function () {
      if (this.returnValue !== 'save') return;
      var result = await api('/api/settings', {
        workspace: $('workspaceInput').value.trim(),
        cliHint: $('cliInput').value.trim()
      });
      if (result.error) toast(result.error, true);
      else toast(result.message || '设置已保存');
      await load();
    });
    $('promptDialog').addEventListener('close', async function () {
      if (this.returnValue !== 'ok' || !pendingPrompt) return;
      var callback = pendingPrompt;
      pendingPrompt = null;
      var value = $('promptInput').value;
      await callback(value, $('promptSelect').value);
    });

    $('createBtn').onclick = function () {
      askPrompt('新建站点', '站点名称', '', false, async function (value) {
        if (!value.trim()) return;
        var result = await api('/api/create', { name: value.trim(), template: 'blog' });
        report(result, '站点已创建');
        await load();
      });
    };

    $('siteGrid').addEventListener('click', function (event) {
      var button = event.target.closest('[data-action]');
      if (!button) return;
      if (button.dataset.action === 'clean' && !window.confirm('确定清理该站点的输出目录？')) return;
      perform(button.dataset.action, button.dataset.path);
    });
  }

  bind();
  load();
})();
