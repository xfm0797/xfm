(function () {
  'use strict';

  var state = null;
  var detail = null;
  var managePath = '';
  var editorState = null;
  var pendingPrompt = null;
  var envPollTimer = null;
  var lastEnvBusy = false;
  var envWarnDismissed = false;
  var deployTargetDetail = null;
  var previewState = null;
  var previewRetryTimer = null;

  var OFFICIAL_SITE = 'https://xfm.loc.cc';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  // In the Wails window the backend is injected as window.go.main.App.
  // Keep the HTTP fallback so the same UI can be debugged in a browser.
  function bindings() {
    return (window.go && window.go.main && window.go.main.App) || null;
  }

  function waitForBindings() {
    return new Promise(function (resolve) {
      var tries = 0;
      (function check() {
        var b = bindings();
        if (b || tries++ > 60) return resolve(b);
        setTimeout(check, 50);
      })();
    });
  }

  async function api(path, body) {
    var b = bindings();
    if (b) {
      switch (path) {
        case '/api/state':
        case '/api/refresh': return b.GetState();
        case '/api/settings': return b.SaveSettings(body.workspace, body.cliHint);
        case '/api/create': return b.CreateSite(body.name, body.template || '');
        case '/api/build': return b.BuildSite(body.path, body.flags || '');
        case '/api/clean': return b.CleanSite(body.path);
        case '/api/info': return b.GetInfo(body.path);
        case '/api/new': return b.NewContent(body.path, body.layout, body.title);
        case '/api/dev': return b.StartDev(body.path, body.port || '');
        case '/api/stop': return b.StopDev(body.path);
        case '/api/open': return b.OpenFolder(body.path);
        case '/api/openurl': return b.OpenURL(body.url);
        case '/api/site/detail': return b.GetSiteDetail(body.path);
        case '/api/site/config': return b.SaveSiteConfig(body.path, body.content);
        case '/api/site/fields': return b.SaveSiteFields(body.path, JSON.stringify(body.fields || {}));
        case '/api/site/install': return b.InstallPackage(body.path, body.kind, body.name, !!body.dev);
        case '/api/site/uninstall': return b.UninstallPackage(body.path, body.name);
        case '/api/content/read': return b.ReadContent(body.path, body.rel);
        case '/api/content/write': return b.WriteContent(body.path, body.rel, body.content);
        case '/api/content/delete': return b.DeleteContent(body.path, body.rel);
        case '/api/site/deploy': return b.SaveDeploySettings(body.path, JSON.stringify(body.deploy || {}));
        case '/api/deploy': return b.DeploySite(body.path, JSON.stringify(body.options || {}));
        case '/api/env/repair': return b.RepairEnv();
      }
    }
    // HTTP fallback for browser debugging.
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

  function manageLog(text) {
    if (!text) { $('manageLogWrap').hidden = true; return; }
    $('manageLog').textContent = text;
    $('manageLogWrap').hidden = false;
  }

  window.addEventListener('error', function (event) {
    showLog('页面错误：' + event.message);
    $('versionChip').textContent = '加载失败';
  });
  window.addEventListener('unhandledrejection', function (event) {
    var reason = event.reason && event.reason.message ? event.reason.message : String(event.reason);
    showLog('调用失败：' + reason);
    $('versionChip').textContent = '调用失败';
  });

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
    var scan = state.scan || {};
    $('workspaceLabel').textContent = '工作区：' + (state.settings.workspace || '—') +
      (scan.dirs ? ' · 扫描 ' + scan.dirs + ' 个目录' : '') +
      (scan.truncated ? ' · 已限制扫描深度' : '');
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
        ['manage', '站点管理', ''],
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
        ? '<div class="preview-links">' +
          '<button class="preview-link" data-action="preview" data-path="' + esc(site.path) +
          '" data-url="' + esc(dev.url) + '">内嵌预览</button>' +
          '<button class="preview-link" data-action="openurl" data-url="' + esc(dev.url) + '">浏览器打开 ↗</button>' +
          '</div>'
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
    if (state.error && !(state.env && state.env.busy)) toast(state.error, true);
  }

  async function load() {
    state = await api('/api/state');
    render();
    renderEnv();
    if (state.env && state.env.busy) scheduleEnvPoll();
  }

  /* ---------------- runtime environment (node / xfmpress) ---------------- */

  function scheduleEnvPoll() {
    if (envPollTimer) return;
    envPollTimer = setTimeout(async function () {
      envPollTimer = null;
      try {
        state = await api('/api/state');
        render();
        renderEnv();
        if (state.env && state.env.busy) scheduleEnvPoll();
      } catch (e) {
        scheduleEnvPoll();
      }
    }, 900);
  }

  function renderEnv() {
    var env = (state && state.env) || {};
    var banner = $('envBanner');
    var wasBusy = lastEnvBusy;
    if (env.busy) {
      lastEnvBusy = true;
      banner.hidden = false;
      banner.className = 'env-banner busy';
      $('envTitle').textContent = '正在准备运行环境';
      $('envDetail').textContent = env.message || '正在检测 Node.js 与 xfmpress…';
      $('envAction').hidden = true;
      return;
    }
    lastEnvBusy = false;
    if (env.error) {
      banner.hidden = false;
      banner.className = 'env-banner error';
      $('envTitle').textContent = '运行环境未就绪';
      $('envDetail').textContent = env.error;
      $('envAction').hidden = false;
      $('envAction').textContent = '重新检测';
      if (wasBusy) toast(env.error, true);
      return;
    }
    if (env.warning && !envWarnDismissed) {
      banner.hidden = false;
      banner.className = 'env-banner warn';
      $('envTitle').textContent = '环境提示';
      $('envDetail').textContent = env.warning;
      $('envAction').hidden = false;
      $('envAction').textContent = '知道了';
      if (wasBusy) toast(env.warning, false);
      return;
    }
    banner.hidden = true;
    if (wasBusy && env.ready) toast('运行环境已就绪：xfmpress ' + (env.cliVersion || ''));
  }

  async function envAction() {
    var env = (state && state.env) || {};
    if (env.warning && !env.error) {
      envWarnDismissed = true;
      renderEnv();
      return;
    }
    var res = await api('/api/env/repair');
    if (res && res.error) toast(res.error, true);
    await load();
    scheduleEnvPoll();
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

  /* ---------------- site management ---------------- */

  var fieldLabels = {
    title: '站点标题', description: '站点描述', author: '作者',
    lang: '语言', url: '站点 URL', base: '部署子路径', theme: '当前主题'
  };
  var fieldOrder = ['title', 'description', 'author', 'lang', 'url', 'base', 'theme'];

  function switchTab(tab) {
    var buttons = $('manageTabs').querySelectorAll('.tab');
    for (var i = 0; i < buttons.length; i++) buttons[i].classList.toggle('active', buttons[i].dataset.tab === tab);
    var panels = document.querySelectorAll('.tab-panel');
    for (var j = 0; j < panels.length; j++) panels[j].hidden = panels[j].dataset.panel !== tab;
  }

  function shortName(pkg) {
    return pkg.replace(/^@[^/]+\//, '').replace(/^xfmpress-theme-/, '').replace(/^xfm-plugin-/, '');
  }

  function renderPackages() {
    var themes = (detail && detail.themes) || [];
    var plugins = (detail && detail.plugins) || [];
    var current = ((detail && detail.fields && detail.fields.theme) || '').replace(/^themes\//, '');
    $('themeCount').textContent = '(' + themes.length + ')';
    $('pluginCount').textContent = '(' + plugins.length + ')';
    $('themeList').innerHTML = themes.length ? themes.map(function (name) {
      var active = shortName(name) === current;
      return '<div class="pkg-item"><span class="pkg-name">' + esc(name) + '</span><div class="file-actions">' +
        '<button class="mini-btn ' + (active ? 'primary' : '') + '" data-action="theme-use" data-name="' + esc(name) + '">' +
        (active ? '使用中' : '启用') + '</button>' +
        '<button class="mini-btn danger" data-action="pkg-uninstall" data-name="' + esc(name) + '">卸载</button>' +
        '</div></div>';
    }).join('') : '<div class="muted-line">尚未安装主题包</div>';
    $('pluginList').innerHTML = plugins.length ? plugins.map(function (name) {
      return '<div class="pkg-item"><span class="pkg-name">' + esc(name) + '</span>' +
        '<button class="mini-btn danger" data-action="pkg-uninstall" data-name="' + esc(name) + '">卸载</button></div>';
    }).join('') : '<div class="muted-line">尚未安装插件包</div>';
  }

  function renderSettings() {
    var fields = (detail && detail.fields) || {};
    $('settingsGrid').innerHTML = fieldOrder.map(function (key) {
      return '<label class="setting-row">' + fieldLabels[key] +
        '<input id="field-' + key + '" autocomplete="off" value="' + esc(fields[key] || '') + '" placeholder="' +
        esc(key) + '"></label>';
    }).join('');
    var expressions = (detail && detail.expressions) || [];
    var sourceNote = detail && detail.configSource === 'text'
      ? '（当前为文本回退解析，Node 引擎不可用时启用）' : '（由 xfmpress 引擎求值配置）';
    $('exprHint').textContent = (expressions.length
      ? '以下字段含表达式，请用「编辑配置文件」修改：' + expressions.join('、') : '') + sourceNote;
  }

  function renderFiles() {
    var files = (detail && detail.files) || [];
    $('fileList').innerHTML = files.length ? files.map(function (file) {
      var badge = file.draft ? '草稿' : (file.layout === 'page' ? '页面' : (file.layout || '文章'));
      return '<div class="file-item"><div><div class="file-name">' + esc(file.title || file.name) + '</div>' +
        '<div class="file-meta">' + esc(file.rel) + ' · ' + Math.max(1, Math.round(file.size / 1024)) + ' KB · ' +
        esc(String(file.modified || '').slice(0, 16).replace('T', ' ')) + '</div></div>' +
        '<div class="file-actions"><span class="badge">' + esc(badge) + '</span>' +
        '<button class="mini-btn" data-action="file-edit" data-rel="' + esc(file.rel) + '">编辑</button>' +
        '<button class="mini-btn danger" data-action="file-delete" data-rel="' + esc(file.rel) + '" data-title="' +
        esc(file.title || file.name) + '">删除</button></div></div>';
    }).join('') : '<div class="muted-line">暂无 Markdown 内容，点「新建文章 / 页面」开始写。</div>';
  }

  function deploySummary(d) {
    if (!d) return '未配置';
    if (d.type === 'git') return 'git → ' + (d.repo || '') + '#' + (d.branch || 'gh-pages');
    if (d.type === 'local') return 'local → ' + (d.dest || '') + (d.keep ? '（保留多余文件）' : '');
    return '未配置';
  }

  function toggleDeployFields() {
    var type = $('deployType').value;
    $('deployGitFields').hidden = type !== 'git';
    $('deployLocalFields').hidden = type !== 'local';
  }

  function renderDeploy() {
    var d = (detail && detail.deploy) || {};
    $('deployType').value = (d.type === 'git' || d.type === 'local') ? d.type : '';
    $('deployRepo').value = d.repo || '';
    $('deployBranch').value = d.branch || '';
    $('deployMessage').value = d.message || '';
    $('deployDest').value = d.dest || '';
    $('deployKeep').checked = !!d.keep;
    toggleDeployFields();
    var configured = d.type === 'git' || d.type === 'local';
    $('deployHint').textContent = configured
      ? '当前部署目标：' + deploySummary(d) + '。部署前会自动执行一次构建；分支为 main / master / trunk 时需在「一键部署」里勾选强制推送。配置会写回站点配置文件的 deploy 字段。'
      : '尚未配置部署。选择 git（推送到远程分支，如 GitHub Pages）或 local（同步到本地目录）后保存，站点卡片上方的「一键部署」就会读取这里的配置。';
    $('deployNowBtn').disabled = !configured;
  }

  function collectDeploy() {
    var type = $('deployType').value;
    if (type === 'git') {
      return {
        type: 'git',
        repo: $('deployRepo').value.trim(),
        branch: $('deployBranch').value.trim(),
        message: $('deployMessage').value.trim()
      };
    }
    if (type === 'local') {
      return {
        type: 'local',
        dest: $('deployDest').value.trim(),
        keep: $('deployKeep').checked
      };
    }
    return { type: '' };
  }

  function renderDetail() {
    if (!detail) return;
    $('manageTitle').textContent = '站点管理 · ' + (detail.path || '').split('/').pop();
    var source = detail.configSource === 'engine' ? '引擎求值' :
      (detail.configSource === 'text' ? '文本回退' : '');
    $('managePath').textContent = detail.path + (detail.configFile ? ' · ' + detail.configFile : '') +
      (source ? ' · 配置解析：' + source : '');
    renderPackages();
    renderSettings();
    renderFiles();
    renderDeploy();
    if (detail.error) manageLog(detail.error);
  }

  async function refreshDetail() {
    if (!managePath) return;
    detail = await api('/api/site/detail', { path: managePath });
    renderDetail();
  }

  async function openManage(path) {
    managePath = path;
    detail = await api('/api/site/detail', { path: path });
    renderDetail();
    manageLog('');
    switchTab('packages');
    $('manageDialog').showModal();
  }

  async function installPackage() {
    var name = $('pkgName').value.trim();
    if (!name) { toast('请填写包名或短名', true); return; }
    $('installBtn').disabled = true;
    var res = await api('/api/site/install', {
      path: managePath, kind: $('pkgKind').value, name: name, dev: $('pkgDev').checked
    });
    $('installBtn').disabled = false;
    manageLog((res.output || '') + (res.error ? '\n[错误] ' + res.error : ''));
    toast(res.error ? res.error : (res.message || '安装完成'), !!res.error);
    if (res.ok) { $('pkgName').value = ''; await refreshDetail(); await load(); }
  }

  async function manageAction(button) {
    var action = button.dataset.action;
    if (action === 'pkg-uninstall') {
      if (!window.confirm('确定卸载 ' + button.dataset.name + '？')) return;
      var res = await api('/api/site/uninstall', { path: managePath, name: button.dataset.name });
      manageLog((res.output || '') + (res.error ? '\n[错误] ' + res.error : ''));
      toast(res.error ? res.error : (res.message || '已卸载'), !!res.error);
      if (res.ok) { await refreshDetail(); await load(); }
    } else if (action === 'theme-use') {
      var use = await api('/api/site/fields', { path: managePath, fields: { theme: shortName(button.dataset.name) } });
      toast(use.error ? use.error : (use.message || '主题已切换'), !!use.error);
      if (use.ok) { await refreshDetail(); await load(); }
    } else if (action === 'file-edit') {
      await openEditor('content', managePath, button.dataset.rel);
    } else if (action === 'file-delete') {
      var name = button.dataset.title || button.dataset.rel;
      if (!window.confirm('确定删除「' + name + '」？\n文件会从磁盘移除，无法在应用内撤销。')) return;
      var res = await api('/api/content/delete', { path: managePath, rel: button.dataset.rel });
      manageLog((res.output || '') + (res.error ? '\n[错误] ' + res.error : ''));
      toast(res.error ? res.error : (res.message || '已删除'), !!res.error);
      if (res.ok) { await refreshDetail(); await load(); }
    }
  }

  async function saveDeploy(opts) {
    opts = opts || {};
    var deploy = collectDeploy();
    if (deploy.type === 'git' && !deploy.repo) { toast('请填写仓库地址 repo', true); return false; }
    if (deploy.type === 'local' && !deploy.dest) { toast('请填写目标目录 dest', true); return false; }
    var res = await api('/api/site/deploy', { path: managePath, deploy: deploy });
    if (res.error) {
      manageLog((res.output || '') + '\n[错误] ' + res.error);
      toast(res.error, true);
      return false;
    }
    if (!opts.quiet) toast(res.message || '部署设置已保存');
    await refreshDetail();
    await load();
    return true;
  }

  async function deployNow() {
    if (!(await saveDeploy({ quiet: true }))) return;
    toast('正在构建并部署…', false);
    var res = await api('/api/deploy', { path: managePath, options: {} });
    manageLog((res.output || '') + (res.error ? '\n[错误] ' + res.error : ''));
    toast(res.error ? res.error : (res.message || '部署完成'), !!res.error);
    await load();
  }

  /* ---------------- one-click deploy ---------------- */

  async function refreshDeployTarget() {
    var path = $('deploySite').value;
    deployTargetDetail = null;
    $('deployConfirm').disabled = true;
    if (!path) { $('deployTargetNote').textContent = '—'; return; }
    $('deployTargetNote').textContent = '正在读取部署配置…';
    var d = await api('/api/site/detail', { path: path });
    if (path !== $('deploySite').value) return;
    deployTargetDetail = d;
    var dep = (d && d.deploy) || {};
    if (dep.type === 'git' || dep.type === 'local') {
      $('deployTargetNote').textContent = '部署目标：' + deploySummary(dep) +
        '。部署会先自动构建，再发布到该目标；配置来自「站点管理 → 部署设置」。';
      $('deployConfirm').disabled = false;
    } else {
      $('deployTargetNote').textContent = '该站点还没有部署配置：打开「站点管理 → 部署设置」保存 git 或 local 目标后即可一键部署。';
    }
  }

  async function openDeployDialog() {
    var sites = (state && state.sites) || [];
    if (!sites.length) { toast('还没有站点，先新建或放入一个 xfmpress 项目', true); return; }
    $('deploySite').innerHTML = sites.map(function (site) {
      return '<option value="' + esc(site.path) + '">' + esc(site.title || site.name) + ' · ' + esc(site.path) + '</option>';
    }).join('');
    $('deployDryRun').checked = false;
    $('deployForce').checked = false;
    await refreshDeployTarget();
    $('deployDialog').showModal();
  }

  async function runDeploy(path, options) {
    var btn = $('quickDeployBtn');
    if (btn.disabled) return;
    var label = btn.textContent;
    btn.disabled = true;
    btn.textContent = '部署中…';
    toast(options && options.dryRun ? '正在试运行部署…' : '正在构建并部署，完成后会显示结果…', false);
    var result;
    try {
      result = await api('/api/deploy', { path: path, options: options || {} });
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
    if (!result) { toast('部署失败', true); return; }
    report(result, result.message || '部署完成');
    await load();
  }

  async function saveFields() {
    var fields = {};
    var changed = 0;
    fieldOrder.forEach(function (key) {
      var value = $('field-' + key).value.trim();
      if (value && value !== ((detail && detail.fields && detail.fields[key]) || '')) {
        fields[key] = value;
        changed++;
      }
    });
    if (!changed) { toast('没有需要保存的改动'); return; }
    var res = await api('/api/site/fields', { path: managePath, fields: fields });
    toast(res.error ? res.error : (res.message || '设置已保存'), !!res.error);
    if (res.ok) { await refreshDetail(); await load(); }
  }

  /* ---------------- editor ---------------- */

  function setDirty(dirty) {
    if (editorState) editorState.dirty = dirty;
    $('editorStatus').textContent = dirty ? '● 未保存' : '已保存';
    $('editorName').parentNode.classList.toggle('dirty', dirty);
  }

  async function openEditor(mode, path, rel) {
    var text, name;
    if (mode === 'config') {
      if (!detail || !detail.configFile) { toast('找不到站点配置文件', true); return; }
      text = detail.config;
      name = detail.configFile;
      rel = detail.configFile;
    } else {
      var file = await api('/api/content/read', { path: path, rel: rel });
      if (file.error) { toast(file.error, true); return; }
      text = file.content;
      name = rel;
    }
    editorState = { mode: mode, path: path, rel: rel, original: text || '', dirty: false };
    $('editorName').textContent = name;
    $('editorArea').value = text || '';
    setDirty(false);
    $('editorDialog').showModal();
    setTimeout(function () { $('editorArea').focus(); }, 30);
  }

  async function saveEditor() {
    if (!editorState) return;
    var text = $('editorArea').value;
    var res = editorState.mode === 'config'
      ? await api('/api/site/config', { path: editorState.path, content: text })
      : await api('/api/content/write', { path: editorState.path, rel: editorState.rel, content: text });
    if (res.error) { toast(res.error, true); manageLog(res.error); return; }
    editorState.original = text;
    setDirty(false);
    toast(res.message || '已保存');
    await refreshDetail();
  }

  function closeEditor(force) {
    if (!force && editorState && editorState.dirty && !window.confirm('有未保存的修改，确定关闭？')) return;
    $('editorDialog').close();
  }

  /* ---------------- embedded preview ---------------- */

  // The dev server ignores the query string, so a stamp is enough to force a
  // fresh load without touching the site's own URLs.
  function previewFrameUrl(url, stamp) {
    return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'xfm-preview=' + stamp;
  }

  function loadPreview() {
    if (!previewState) return;
    $('previewLoading').hidden = false;
    $('previewStatus').textContent = '加载中…';
    $('previewFrame').src = previewFrameUrl(previewState.url, Date.now());
  }

  function openPreview(url, path) {
    if (!url) return;
    previewState = { url: url, path: path || '' };
    $('previewTitle').textContent = '站点预览 · ' + (path || '').split('/').pop();
    $('previewUrl').textContent = url;
    loadPreview();
    if (!$('previewDialog').open) $('previewDialog').showModal();
  }

  function closePreview() {
    clearTimeout(previewRetryTimer);
    previewRetryTimer = null;
    $('previewFrame').src = 'about:blank';
    $('previewLoading').hidden = false;
    previewState = null;
    if ($('previewDialog').open) $('previewDialog').close();
  }

  async function stopPreviewFromPanel() {
    if (!previewState || !previewState.path) return;
    var res = await api('/api/stop', { path: previewState.path });
    if (res.error) { toast(res.error, true); return; }
    closePreview();
    toast(res.message || '预览已停止');
    await load();
  }

  /* ---------------- content creation ---------------- */

  async function createContent(path) {
    askPrompt('新建内容', '标题', '', true, async function (value, layout) {
      if (!value.trim()) return;
      var res = await api('/api/new', { path: path, layout: layout, title: value.trim() });
      report(res, '内容已创建');
      if (res.ok) {
        await load();
        await refreshDetail();
        if (res.file) await openEditor('content', path, res.file);
        else toast('内容已创建，请在「内容编辑」里打开', false);
      }
    });
  }

  async function perform(action, sitePath, url) {
    var result;
    switch (action) {
      case 'manage':
        await openManage(sitePath);
        return;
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
      case 'openurl':
        result = await api('/api/openurl', { url: url });
        if (result.error) toast(result.error, true);
        break;
      case 'preview':
        openPreview(url, sitePath);
        return;
      case 'dev':
      case 'stop':
        result = await api('/api/' + action, { path: sitePath });
        if (result.error) report(result, '');
        else {
          toast(result.message);
          if (action === 'dev' && result.url) {
            openPreview(result.url, sitePath);
            showLog('预览地址：' + result.url, false);
          }
          if (action === 'stop' && previewState && previewState.path === sitePath) closePreview();
        }
        break;
      case 'new':
        await createContent(sitePath);
        return;
    }
    await load();
  }

  /* ---------------- frameless window controls ---------------- */

  function setupWindowControls() {
    if (document.body.classList.contains('frameless')) return;
    var b = bindings();
    // window.runtime is injected by Wails; the Go bindings are a fallback so the
    // buttons show up even if the runtime script arrives after this file.
    var rt = window.runtime || (b && {
      WindowMinimise: function () { b.WindowMinimise(); },
      WindowToggleMaximise: function () { b.WindowToggleMaximise(); },
      Quit: function () { b.Quit(); }
    });
    if (!rt) return;
    document.body.classList.add('frameless');
    $('windowControls').hidden = false;
    $('winMin').onclick = function () { rt.WindowMinimise(); };
    $('winMax').onclick = function () { rt.WindowToggleMaximise(); };
    $('winClose').onclick = function () { rt.Quit(); };
    $('topbar').ondblclick = function (event) {
      if (!event.target.closest('button, input, select')) rt.WindowToggleMaximise();
    };
  }

  function bind() {
    $('refreshBtn').onclick = function () { load(); toast('已刷新'); };
    $('websiteBtn').onclick = async function () {
      var result = await api('/api/openurl', { url: OFFICIAL_SITE });
      if (result && result.error) toast(result.error, true);
      else if (result && result.message) toast(result.message);
    };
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
      else {
        toast(result.message || '设置已保存');
        if (state && state.env && (state.env.error || !state.env.ready)) {
          await api('/api/env/repair');
        }
      }
      await load();
      if (state && state.env && state.env.busy) scheduleEnvPoll();
    });
    $('envAction').onclick = envAction;
    $('promptDialog').addEventListener('close', async function () {
      if (this.returnValue !== 'ok' || !pendingPrompt) return;
      var callback = pendingPrompt;
      pendingPrompt = null;
      await callback($('promptInput').value, $('promptSelect').value);
    });

    $('createBtn').onclick = function () {
      askPrompt('新建站点', '站点名称', '', false, async function (value) {
        if (!value.trim()) return;
        var result = await api('/api/create', { name: value.trim(), template: 'blog' });
        report(result, '站点已创建');
        await load();
      });
    };
    $('quickDeployBtn').onclick = openDeployDialog;
    $('deploySite').addEventListener('change', refreshDeployTarget);
    $('deployDialog').addEventListener('close', async function () {
      if (this.returnValue !== 'ok') return;
      var opts = { dryRun: $('deployDryRun').checked, force: $('deployForce').checked };
      await runDeploy($('deploySite').value, opts);
    });

    $('closeManage').onclick = function () { $('manageDialog').close(); };
    $('manageDialog').addEventListener('close', function () { managePath = ''; detail = null; });
    $('installBtn').onclick = installPackage;
    $('pkgName').addEventListener('keydown', function (event) {
      if (event.key === 'Enter') installPackage();
    });
    $('saveDeploy').onclick = function () { saveDeploy(); };
    $('deployType').addEventListener('change', toggleDeployFields);
    $('deployNowBtn').onclick = deployNow;
    $('saveFields').onclick = saveFields;
    $('editConfig').onclick = function () { openEditor('config', managePath, ''); };
    $('newFromManage').onclick = function () { createContent(managePath); };
    $('reloadFiles').onclick = async function () { await refreshDetail(); toast('内容列表已刷新'); };
    $('manageTabs').addEventListener('click', function (event) {
      var tab = event.target.closest('[data-tab]');
      if (tab) switchTab(tab.dataset.tab);
    });

    $('editorArea').addEventListener('input', function () {
      if (editorState) setDirty($('editorArea').value !== editorState.original);
    });
    $('editorSave').onclick = saveEditor;
    $('editorClose').onclick = function () { closeEditor(false); };
    $('editorDialog').addEventListener('cancel', function (event) {
      if (editorState && editorState.dirty && !window.confirm('有未保存的修改，确定关闭？')) event.preventDefault();
    });
    $('editorDialog').addEventListener('close', function () { editorState = null; });
    document.addEventListener('keydown', function (event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's' && $('editorDialog').open) {
        event.preventDefault();
        saveEditor();
      }
    });

    document.addEventListener('click', function (event) {
      var button = event.target.closest('[data-action]');
      if (!button) return;
      var action = button.dataset.action;
      if (action === 'pkg-uninstall' || action === 'theme-use' || action === 'file-edit' || action === 'file-delete') {
        manageAction(button);
        return;
      }
      if (action === 'clean' && !window.confirm('确定清理该站点的输出目录？')) return;
      perform(action, button.dataset.path, button.dataset.url);
    });

    $('previewFrame').addEventListener('load', function () {
      $('previewLoading').hidden = true;
      $('previewStatus').textContent = '已加载';
    });
    $('previewReload').onclick = loadPreview;
    $('previewExternal').onclick = async function () {
      if (!previewState) return;
      var res = await api('/api/openurl', { url: previewState.url });
      if (res && res.error) toast(res.error, true);
    };
    $('previewStop').onclick = stopPreviewFromPanel;
    $('previewClose').onclick = closePreview;
    $('previewDialog').addEventListener('close', closePreview);

    setupWindowControls();
  }

  bind();
  waitForBindings().then(function () { setupWindowControls(); return load(); });
})();
