/* ============================================================
   admin.js —— 编辑 data/site.json 的导航与工具，提交到源码仓库
   ============================================================ */
(function () {
  'use strict';

  var Auth = window.SSBAuth;
  var GitHub = window.SSBGitHub;

  if (!Auth.requireLogin()) return;

  function $(id) { return document.getElementById(id); }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  var state = {
    config: null,
    head: null,
    data: { site: {}, nav: [], tools: [] },
    busy: false
  };

  var navList = $('navList');
  var toolList = $('toolList');
  var statusEl = $('status');
  var saveBtn = $('saveBtn');

  function setStatus(message, type) {
    statusEl.textContent = message;
    statusEl.className = 'admin-status' + (type ? ' ' + type : '');
  }

  function field(label, name, value, extraClass, placeholder) {
    return '<label class="mini-field' + (extraClass ? ' ' + extraClass : '') + '">' +
      '<span>' + label + '</span>' +
      '<input data-field="' + name + '" value="' + esc(value) + '"' +
        (placeholder ? ' placeholder="' + esc(placeholder) + '"' : '') + '>' +
    '</label>';
  }

  function actionsHtml(index, total) {
    return '<div class="row-actions">' +
      '<button type="button" class="icon-btn" data-action="up" title="上移"' +
        (index === 0 ? ' disabled' : '') + '>↑</button>' +
      '<button type="button" class="icon-btn" data-action="down" title="下移"' +
        (index === total - 1 ? ' disabled' : '') + '>↓</button>' +
      '<button type="button" class="icon-btn danger" data-action="remove" title="删除">✕</button>' +
    '</div>';
  }

  function navRow(item, index, total) {
    return '<div class="admin-row" data-index="' + index + '">' +
      '<div class="row-fields">' +
        field('名称', 'name', item.name, '', '例如：博客') +
        field('网址', 'url', item.url, 'grow', '例如：/blog 或 https://example.com') +
      '</div>' +
      actionsHtml(index, total) +
    '</div>';
  }

  function toolRow(item, index, total) {
    return '<div class="admin-row" data-index="' + index + '">' +
      '<div class="row-fields">' +
        field('名称', 'name', item.name, '', '例如：合并 PDF') +
        field('网址', 'url', item.url, 'grow', '例如：/tools/merge-pdf.html') +
        field('分类', 'category', item.category || '其他', '', 'PDF / 视频 / 其他') +
        field('说明', 'description', item.description || '', 'grow', '一句话说明（可选）') +
      '</div>' +
      actionsHtml(index, total) +
    '</div>';
  }

  function render() {
    var nav = state.data.nav || [];
    var tools = state.data.tools || [];

    navList.innerHTML = nav.length
      ? nav.map(function (item, i) { return navRow(item, i, nav.length); }).join('')
      : '<div class="admin-empty">还没有导航菜单，点击右上角添加。</div>';

    toolList.innerHTML = tools.length
      ? tools.map(function (item, i) { return toolRow(item, i, tools.length); }).join('')
      : '<div class="admin-empty">还没有工具，点击右上角添加。</div>';
  }

  function collect(container) {
    var rows = container.querySelectorAll('.admin-row');
    var result = [];
    for (var i = 0; i < rows.length; i += 1) {
      var inputs = rows[i].querySelectorAll('[data-field]');
      var item = {};
      for (var j = 0; j < inputs.length; j += 1) {
        item[inputs[j].getAttribute('data-field')] = inputs[j].value.trim();
      }
      result.push(item);
    }
    return result;
  }

  function syncFromDom() {
    state.data.nav = collect(navList);
    state.data.tools = collect(toolList);
  }

  function move(list, index, delta) {
    var target = index + delta;
    if (target < 0 || target >= list.length) return;
    var item = list.splice(index, 1)[0];
    list.splice(target, 0, item);
    render();
  }

  function bindList(container, key) {
    container.addEventListener('click', function (e) {
      var button = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!button) return;
      var row = button.closest('.admin-row');
      if (!row) return;
      var index = Number(row.getAttribute('data-index'));
      var action = button.getAttribute('data-action');

      syncFromDom();
      var list = state.data[key];

      if (action === 'up') move(list, index, -1);
      else if (action === 'down') move(list, index, 1);
      else if (action === 'remove') {
        list.splice(index, 1);
        render();
      }
    });
  }

  function validate() {
    var navOk = state.data.nav.every(function (item) { return item.name && item.url; });
    var toolOk = state.data.tools.every(function (item) { return item.name && item.url; });
    if (!navOk || !toolOk) {
      throw new Error('名称和网址都不能为空');
    }
    var all = state.data.nav.concat(state.data.tools);
    for (var i = 0; i < all.length; i += 1) {
      var url = all[i].url;
      if (!/^(\/|https?:\/\/)/.test(url)) {
        throw new Error('网址「' + url + '」需要以 / 或 https:// 开头');
      }
    }
  }

  function save() {
    if (state.busy || !state.config) return;
    syncFromDom();
    try {
      validate();
    } catch (err) {
      setStatus(err.message, 'err');
      return;
    }

    state.busy = true;
    saveBtn.disabled = true;
    setStatus('正在保存并提交…', '');

    var content = JSON.stringify(state.data, null, 2) + '\n';
    GitHub.commitFiles(
      state.config.repo,
      state.config.branch,
      [{ path: 'data/site.json', content: content }],
      [],
      'chore: 更新导航与工具配置',
      undefined,
      state.head
    ).then(function (result) {
      state.head = result.commitSha;
      setStatus('已保存，站点正在自动发布（通常 1 分钟内生效）。', 'ok');
    }).catch(function (err) {
      if (err && err.code === 'CONFLICT') {
        setStatus('仓库已有新的提交，请刷新页面后重新编辑。', 'err');
      } else {
        setStatus('保存失败：' + (err && err.message ? err.message : String(err)), 'err');
      }
    }).then(function () {
      state.busy = false;
      saveBtn.disabled = false;
    });
  }

  function load() {
    GitHub.loadConfig().then(function (config) {
      state.config = config;
      $('repoLabel').textContent = config.repo + ' · ' + config.branch;
      return Promise.all([
        GitHub.getHead(config.repo, config.branch),
        GitHub.readFile(config.repo, config.branch, 'data/site.json')
      ]);
    }).then(function (results) {
      state.head = results[0];
      var file = results[1];
      if (file && file.text) {
        return JSON.parse(file.text);
      }
      return fetch('/data/site.json', { cache: 'no-store' }).then(function (res) {
        return res.json();
      });
    }).then(function (data) {
      state.data = data || {};
      state.data.site = state.data.site || {};
      state.data.nav = Array.isArray(state.data.nav) ? state.data.nav : [];
      state.data.tools = Array.isArray(state.data.tools) ? state.data.tools : [];
      render();
      setStatus('已加载，修改后点击保存。', '');
    }).catch(function (err) {
      setStatus('加载失败：' + (err && err.message ? err.message : String(err)), 'err');
    });
  }

  $('addNav').addEventListener('click', function () {
    syncFromDom();
    state.data.nav.push({ name: '新菜单', url: '/' });
    render();
  });

  $('addTool').addEventListener('click', function () {
    syncFromDom();
    state.data.tools.push({
      name: '新工具',
      url: '/tools/',
      category: '其他',
      description: ''
    });
    render();
  });

  $('logoutBtn').addEventListener('click', function () { Auth.logout(); });
  saveBtn.addEventListener('click', save);

  bindList(navList, 'nav');
  bindList(toolList, 'tools');

  load();
})();
