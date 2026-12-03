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
    data: { site: {}, nav: [], tools: [], navLinks: [], searchEngines: [] },
    base: { site: {}, nav: [], tools: [], navLinks: [], searchEngines: [] },
    pendingFiles: {},
    busy: false
  };

  var navTbody = $('navTbody');
  var toolTbody = $('toolTbody');
  var linkTbody = $('linkTbody');
  var engineTbody = $('engineTbody');
  var toolTree = $('toolTree');
  var linkTree = $('linkTree');
  var cmBadge = $('cmBadge');
  var cmGroups = $('cmGroups');
  var cmMsg = $('cmMsg');
  var cmMessage = $('cmMessage');
  var cmSubmit = $('cmSubmit');
  var cmRefresh = $('cmRefresh');
  var tableFilter = { tools: '全部', links: '全部' };
  var statusEl = $('status');

  function markDirty() { updateCommitBadge(); }
  function markClean() { updateCommitBadge(); }

  function setStatus(message, type) {
    statusEl.textContent = message || '';
    statusEl.className = 'form-msg' + (type ? ' ' + type : '');
  }

  function cell(name, value, placeholder, extraClass) {
    return '<input class="cell-input' + (extraClass ? ' ' + extraClass : '') + '"' +
      ' data-field="' + name + '" value="' + esc(value) + '"' +
      (placeholder ? ' placeholder="' + esc(placeholder) + '"' : '') +
      ' spellcheck="false" autocomplete="off">';
  }

  function actionsHtml(index, total, withUpload) {
    return '<div class="row-actions">' +
      '<button type="button" class="icon-btn" data-action="up" title="上移"' +
        (index === 0 ? ' disabled' : '') + '>↑</button>' +
      '<button type="button" class="icon-btn" data-action="down" title="下移"' +
        (index === total - 1 ? ' disabled' : '') + '>↓</button>' +
      (withUpload
        ? '<button type="button" class="icon-btn" data-action="upload" title="上传 HTML 替换页面">📄</button>'
        : '') +
      '<button type="button" class="icon-btn danger" data-action="remove" title="删除">✕</button>' +
    '</div>';
  }

  function navRow(item, index, total) {
    return '<tr data-index="' + index + '">' +
      '<td class="col-name">' + cell('name', item.name, '例如：博客') + '</td>' +
      '<td>' + cell('url', item.url, '例如：/blog 或 https://example.com') + '</td>' +
      '<td class="col-ops">' + actionsHtml(index, total) + '</td>' +
    '</tr>';
  }

  function toolRow(item, index, total) {
    return '<tr data-index="' + index + '">' +
      '<td class="col-name">' + cell('name', item.name, '例如：合并 PDF') + '</td>' +
      '<td>' + cell('url', item.url, '/tools/xxx.html') + '</td>' +
      '<td class="col-cat">' + cell('category', item.category || '其他', 'PDF / 视频') + '</td>' +
      '<td class="col-desc">' + cell('description', item.description || '', '一句话说明（可选）') + '</td>' +
      '<td class="col-ops">' + actionsHtml(index, total, true) + '</td>' +
    '</tr>';
  }

  function linkRow(item, index, total) {
    return '<tr data-index="' + index + '">' +
      '<td class="col-name">' + cell('name', item.name, '例如：Dribbble') + '</td>' +
      '<td>' + cell('url', item.url, 'https://example.com/') + '</td>' +
      '<td class="col-cat">' + cell('category', item.category || '其他', '分类，如：设计工具') + '</td>' +
      '<td class="col-ops">' + actionsHtml(index, total) + '</td>' +
    '</tr>';
  }

  function engineRow(item, index, total) {
    return '<tr data-index="' + index + '">' +
      '<td class="col-name">' + cell('name', item.name, '例如：百度') + '</td>' +
      '<td>' + cell('url', item.url, 'https://www.baidu.com/s?wd=') + '</td>' +
      '<td class="col-ops">' + actionsHtml(index, total) + '</td>' +
    '</tr>';
  }

  function render() {
    var nav = state.data.nav || [];
    var tools = state.data.tools || [];
    var links = state.data.navLinks || [];
    var engines = state.data.searchEngines || [];

    navTbody.innerHTML = nav.length
      ? nav.map(function (item, i) { return navRow(item, i, nav.length); }).join('')
      : '<tr><td colspan="3" class="table-empty">还没有导航菜单，点击左上角「添加菜单」。</td></tr>';

    toolTbody.innerHTML = tools.length
      ? tools.map(function (item, i) { return toolRow(item, i, tools.length); }).join('')
      : '<tr><td colspan="5" class="table-empty">还没有工具，点击左上角「添加工具」。</td></tr>';

    linkTbody.innerHTML = links.length
      ? links.map(function (item, i) { return linkRow(item, i, links.length); }).join('')
      : '<tr><td colspan="4" class="table-empty">还没有常用网址，点击左上角「添加网址」。</td></tr>';

    engineTbody.innerHTML = engines.length
      ? engines.map(function (item, i) { return engineRow(item, i, engines.length); }).join('')
      : '<tr><td colspan="3" class="table-empty">还没有搜索引擎，点击左上角「添加搜索引擎」。</td></tr>';

    renderTree('tools');
    applyFilter('tools');
    renderTree('links');
    applyFilter('links');
  }

  /* ---------- 分类树筛选 ---------- */
  function tableOf(key) {
    return key === 'tools' ? toolTbody : linkTbody;
  }

  function treeOf(key) {
    return key === 'tools' ? toolTree : linkTree;
  }

  function listOf(key) {
    return key === 'tools' ? (state.data.tools || []) : (state.data.navLinks || []);
  }

  function categoryStats(key) {
    var stats = [];
    var map = {};
    listOf(key).forEach(function (item) {
      var cat = String(item.category || '').trim() || '其他';
      if (!map[cat]) {
        map[cat] = { cat: cat, count: 0 };
        stats.push(map[cat]);
      }
      map[cat].count += 1;
    });
    return stats;
  }

  function renderTree(key) {
    var tree = treeOf(key);
    if (!tree) return;
    var stats = categoryStats(key);
    var total = listOf(key).length;
    var current = tableFilter[key];
    var exists = stats.some(function (item) { return item.cat === current; });
    if (current !== '全部' && !exists) {
      current = '全部';
      tableFilter[key] = '全部';
    }

    var html = '<button type="button" class="cat-item' + (current === '全部' ? ' active' : '') +
      '" data-cat="全部">全部<span class="count">' + total + '</span></button>';
    html += stats.map(function (item) {
      return '<button type="button" class="cat-item' + (item.cat === current ? ' active' : '') +
        '" data-cat="' + esc(item.cat) + '">' + esc(item.cat) +
        '<span class="count">' + item.count + '</span></button>';
    }).join('');
    tree.innerHTML = html;
  }

  function applyFilter(key) {
    var tbody = tableOf(key);
    if (!tbody) return;
    var current = tableFilter[key];
    var rows = tbody.querySelectorAll('tr[data-index]');
    var shown = 0;

    for (var i = 0; i < rows.length; i += 1) {
      var input = rows[i].querySelector('[data-field="category"]');
      var cat = input ? (input.value.trim() || '其他') : '其他';
      var match = current === '全部' || cat === current;
      rows[i].hidden = !match;
      if (match) shown += 1;
    }

    var empty = tbody.querySelector('tr.filter-empty');
    if (rows.length && shown === 0) {
      if (!empty) {
        empty = document.createElement('tr');
        empty.className = 'filter-empty';
        empty.innerHTML = '<td colspan="' + (rows[0].children.length || 5) + '">该分类下没有条目</td>';
        tbody.appendChild(empty);
      }
    } else if (empty) {
      empty.remove();
    }
  }

  function bindTree(key) {
    var tree = treeOf(key);
    if (!tree) return;
    tree.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.cat-item') : null;
      if (!btn) return;
      syncFromDom();
      tableFilter[key] = btn.getAttribute('data-cat') || '全部';
      renderTree(key);
      applyFilter(key);
    });
  }

  function collect(tbody) {
    var rows = tbody.querySelectorAll('tr[data-index]');
    var result = [];
    for (var i = 0; i < rows.length; i += 1) {
      var inputs = rows[i].querySelectorAll('[data-field]');
      if (!inputs.length) continue;
      var item = {};
      for (var j = 0; j < inputs.length; j += 1) {
        item[inputs[j].getAttribute('data-field')] = inputs[j].value.trim();
      }
      result.push(item);
    }
    return result;
  }

  function syncFromDom() {
    state.data.nav = collect(navTbody);
    state.data.tools = collect(toolTbody);
    state.data.navLinks = collect(linkTbody);
    state.data.searchEngines = collect(engineTbody);
  }

  function move(list, index, delta) {
    var target = index + delta;
    if (target < 0 || target >= list.length) return;
    var item = list.splice(index, 1)[0];
    list.splice(target, 0, item);
    render();
  }

  function bindList(tbody, key) {
    tbody.addEventListener('click', function (e) {
      var button = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!button) return;
      var row = button.closest('tr[data-index]');
      if (!row) return;
      var index = Number(row.getAttribute('data-index'));
      var action = button.getAttribute('data-action');

      syncFromDom();
      var list = state.data[key];

      if (action === 'up') { move(list, index, -1); markDirty(); }
      else if (action === 'down') { move(list, index, 1); markDirty(); }
      else if (action === 'upload') triggerUpload(index);
      else if (action === 'remove') {
        list.splice(index, 1);
        render();
        markDirty();
        setStatus('已删除一行，请到「提交管理」确认后发布。', '');
      }
    });
  }

  function validateFor(keys) {
    keys.forEach(function (key) {
      var list = state.data[key] || [];
      list.forEach(function (item) {
        if (!item.name || !item.url) {
          throw new Error('名称和网址都不能为空');
        }
        if (key === 'searchEngines') {
          if (!/^https?:\/\//.test(item.url)) {
            throw new Error('搜索地址「' + item.url + '」需要以 https:// 开头');
          }
        } else if (!/^(\/|https?:\/\/)/.test(item.url)) {
          throw new Error('网址「' + item.url + '」需要以 / 或 https:// 开头');
        }
      });
    });
  }

  function setSaving(disabled) {
    state.busy = disabled;
    ['addNav', 'addTool', 'uploadTool', 'addLink', 'addEngine', 'cmSubmit', 'cmRefresh'].forEach(function (id) {
      var el = $(id);
      if (el) el.disabled = disabled;
    });
  }

  /* ---------- 提交管理 ---------- */
  var SECTIONS = [
    { key: 'nav', label: '顶部导航' },
    { key: 'tools', label: '工具' },
    { key: 'navLinks', label: '网址导航' },
    { key: 'searchEngines', label: '搜索引擎' }
  ];

  function clone(value) { return JSON.parse(JSON.stringify(value)); }

  function sectionDiff(key) {
    var base = (state.base && state.base[key]) || [];
    var cur = (state.data && state.data[key]) || [];
    var baseByName = {};
    var baseByUrl = {};
    var curByName = {};
    var curByUrl = {};
    base.forEach(function (item) {
      baseByName[item.name] = item;
      baseByUrl[item.url] = item;
    });
    cur.forEach(function (item) {
      curByName[item.name] = item;
      curByUrl[item.url] = item;
    });

    var added = [];
    var modified = [];
    var removed = [];
    cur.forEach(function (item) {
      /* 名称改了但网址没变，仍算「修改」而不是删除+新增 */
      var old = baseByName[item.name] || baseByUrl[item.url];
      if (!old) { added.push(item); return; }
      if (old.name !== item.name ||
          old.url !== item.url ||
          (old.category || '') !== (item.category || '') ||
          (old.description || '') !== (item.description || '')) {
        modified.push(item);
      }
    });
    base.forEach(function (item) {
      if (!curByName[item.name] && !curByUrl[item.url]) removed.push(item);
    });
    return { added: added, modified: modified, removed: removed };
  }

  function pendingFileList() {
    return Object.keys(state.pendingFiles || {}).map(function (path) {
      return { path: path, content: state.pendingFiles[path] };
    });
  }

  function updateCommitBadge() {
    if (!cmBadge) return;
    var total = pendingFileList().length;
    SECTIONS.forEach(function (sec) {
      var diff = sectionDiff(sec.key);
      total += diff.added.length + diff.modified.length + diff.removed.length;
    });
    cmBadge.textContent = total ? String(total) : '';
    cmBadge.classList.toggle('show', total > 0);
  }

  function commitDetail(diff) {
    var items = [];
    diff.added.forEach(function (item) {
      items.push('<li class="add">+ ' + esc(item.name || item.url) + '</li>');
    });
    diff.modified.forEach(function (item) {
      items.push('<li class="mod">~ ' + esc(item.name) + '</li>');
    });
    diff.removed.forEach(function (item) {
      items.push('<li class="del">− ' + esc(item.name) + '</li>');
    });
    if (!items.length) return '<ul class="commit-list"><li class="none">无改动</li></ul>';
    return '<ul class="commit-list">' + items.join('') + '</ul>';
  }

  function renderCommit() {
    if (!cmGroups) return;
    var html = '';
    var changedAny = false;

    SECTIONS.forEach(function (sec) {
      var diff = sectionDiff(sec.key);
      var count = diff.added.length + diff.modified.length + diff.removed.length;
      if (count) changedAny = true;
      html += '<section class="card commit-group' + (count ? '' : ' disabled') + '">' +
        '<label class="commit-head">' +
          '<input type="checkbox" data-kind="section" data-key="' + sec.key + '"' +
            (count ? ' checked' : ' disabled') + '>' +
          '<strong>' + sec.label + '</strong>' +
          '<span class="commit-count">新增 ' + diff.added.length +
            ' · 修改 ' + diff.modified.length + ' · 删除 ' + diff.removed.length + '</span>' +
        '</label>' +
        commitDetail(diff) +
      '</section>';
    });

    var files = pendingFileList();
    if (files.length) changedAny = true;
    html += '<section class="card commit-group' + (files.length ? '' : ' disabled') + '">' +
      '<label class="commit-head">' +
        '<input type="checkbox" data-kind="files"' + (files.length ? ' checked' : ' disabled') + '>' +
        '<strong>待上传文件</strong>' +
        '<span class="commit-count">' + files.length + ' 个</span>' +
      '</label>' +
      (files.length
        ? '<ul class="commit-list">' + files.map(function (file) {
            return '<li class="add">+ ' + esc(file.path) + '</li>';
          }).join('') + '</ul>'
        : '<ul class="commit-list"><li class="none">没有待上传文件</li></ul>') +
    '</section>';

    if (!changedAny) {
      html += '<p class="view-hint">当前没有未提交的改动。</p>';
    }
    cmGroups.innerHTML = html;
    updateCommitBadge();
  }

  function selectedSections() {
    var selected = {};
    if (!cmGroups) return selected;
    var inputs = cmGroups.querySelectorAll('input[data-kind="section"]');
    for (var i = 0; i < inputs.length; i += 1) {
      if (inputs[i].checked) selected[inputs[i].getAttribute('data-key')] = true;
    }
    return selected;
  }

  function includeFiles() {
    if (!cmGroups) return false;
    var input = cmGroups.querySelector('input[data-kind="files"]');
    return !!(input && input.checked);
  }

  function autoMessage(sections, withFiles) {
    var parts = [];
    sections.forEach(function (sec) {
      var diff = sectionDiff(sec.key);
      var bits = [];
      if (diff.added.length) bits.push('+' + diff.added.length);
      if (diff.modified.length) bits.push('~' + diff.modified.length);
      if (diff.removed.length) bits.push('-' + diff.removed.length);
      if (bits.length) parts.push(sec.label + ' ' + bits.join(' '));
    });
    if (withFiles) parts.push('文件 ' + pendingFileList().length + ' 个');
    return 'chore: 更新站点配置' + (parts.length ? '（' + parts.join('，') + '）' : '');
  }

  function commitSelected() {
    if (state.busy || !state.config) return;
    syncFromDom();
    var selected = selectedSections();
    var withFiles = includeFiles();
    var files = pendingFileList();
    var chosen = SECTIONS.filter(function (sec) {
      var diff = sectionDiff(sec.key);
      return selected[sec.key] && (diff.added.length + diff.modified.length + diff.removed.length) > 0;
    });

    if (!chosen.length && !(withFiles && files.length)) {
      if (cmMsg) {
        cmMsg.textContent = '没有勾选要提交的内容。';
        cmMsg.className = 'form-msg err';
      }
      return;
    }

    try {
      validateFor(chosen.map(function (sec) { return sec.key; }));
    } catch (err) {
      if (cmMsg) {
        cmMsg.textContent = err.message;
        cmMsg.className = 'form-msg err';
      }
      return;
    }

    var committed = clone(state.data);
    SECTIONS.forEach(function (sec) {
      if (!selected[sec.key]) {
        committed[sec.key] = clone((state.base && state.base[sec.key]) || []);
      }
    });

    if (!withFiles && files.length && selected.tools) {
      var pending = {};
      files.forEach(function (file) { pending[file.path] = true; });
      var broken = (committed.tools || []).some(function (item) {
        return pending[String(item.url || '').replace(/^\//, '')];
      });
      if (broken) {
        if (cmMsg) {
          cmMsg.textContent = '「待上传文件」没有勾选，但工具列表引用了这些新页面，请一并勾选后再提交。';
          cmMsg.className = 'form-msg err';
        }
        return;
      }
    }

    var message = (cmMessage && cmMessage.value.trim()) || autoMessage(chosen, withFiles && files.length > 0);
    var payload = JSON.stringify(committed, null, 2) + '\n';
    var entries = [{ path: 'data/site.json', content: payload }];
    if (withFiles) {
      files.forEach(function (file) {
        entries.push({ path: file.path, content: file.content });
      });
    }

    setSaving(true);
    if (cmMsg) {
      cmMsg.textContent = '正在提交…';
      cmMsg.className = 'form-msg';
    }

    GitHub.commitFiles(
      state.config.repo,
      state.config.branch,
      entries,
      [],
      message,
      undefined,
      state.head
    ).then(function (result) {
      state.head = result.commitSha;
      state.base = clone(committed);
      if (withFiles) {
        files.forEach(function (file) { delete state.pendingFiles[file.path]; });
      }
      if (cmMessage) cmMessage.value = '';
      renderCommit();
      if (cmMsg) {
        cmMsg.textContent = '已提交，站点正在自动发布（通常 1 分钟内生效）。';
        cmMsg.className = 'form-msg ok';
      }
      showToast('已提交到 GitHub');
    }).catch(function (err) {
      if (cmMsg) {
        cmMsg.className = 'form-msg err';
        if (err && err.code === 'CONFLICT') {
          cmMsg.textContent = '仓库已有新的提交，请刷新页面后重新检测。';
        } else {
          cmMsg.textContent = '提交失败：' + (err && err.message ? err.message : String(err));
        }
      }
    }).then(function () {
      setSaving(false);
    });
  }

  var toastTimer = null;
  function showToast(message, isError) {
    var toast = $('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.className = 'toast show' + (isError ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.className = 'toast' + (isError ? ' err' : '');
    }, 2200);
  }

  /* ---------- 上传 HTML 文件 ---------- */
  var uploadTarget = null;

  function triggerUpload(index) {
    if (state.busy) return;
    uploadTarget = index;
    var input = $('toolFile');
    if (!input) return;
    input.value = '';
    input.click();
  }

  function readFileText(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || '')); };
      reader.onerror = function () { reject(new Error('读取文件失败')); };
      reader.readAsText(file, 'utf-8');
    });
  }

  function slugifyFilename(filename) {
    var base = String(filename || '').replace(/\.[^.]+$/, '');
    base = base.toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^[-.]+|[-.]+$/g, '');
    return base || ('tool-' + Date.now());
  }

  function htmlTitle(text) {
    var match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(text || '');
    return match ? match[1].replace(/\s+/g, ' ').trim() : '';
  }

  function handleToolFile(file) {
    if (!file || state.busy) return;
    if (!state.config) {
      setStatus('配置还没加载完成，请稍后再试。', 'err');
      return;
    }
    var isNew = uploadTarget === null;
    syncFromDom();
    setSaving(true);
    setStatus('正在读取文件…', '');

    readFileText(file).then(function (text) {
      if (file.size > 2 * 1024 * 1024) throw new Error('文件超过 2MB，请精简后再上传');
      if (!text.trim()) throw new Error('文件内容为空');

      var content = text.replace(/\r\n/g, '\n');
      var path;

      if (isNew) {
        var base = slugifyFilename(file.name);
        var url = '/tools/' + base + '.html';
        var exists = state.data.tools.some(function (item) { return item.url === url; });
        if (exists) throw new Error('工具页已存在：' + url);

        state.data.tools.push({
          name: htmlTitle(content) || base,
          url: url,
          category: '其他',
          description: ''
        });
        path = 'tools/' + base + '.html';
      } else {
        var item = state.data.tools[uploadTarget];
        if (!item) throw new Error('工具不存在，请刷新后重试');
        if (!/^\/tools\/[^/]+\.html$/i.test(item.url)) {
          throw new Error('该工具的网址不在 /tools/ 目录下，无法替换页面');
        }
        path = item.url.replace(/^\//, '');
      }

      state.pendingFiles[path] = content;
      tableFilter.tools = '全部';
      render();
      markDirty();
      setStatus('已加入待提交：' + path + '，请到「提交管理」勾选后发布。', 'ok');
      showToast('已加入待提交');
    }).catch(function (err) {
      render();
      setStatus('上传失败：' + (err && err.message ? err.message : String(err)), 'err');
    }).then(function () {
      uploadTarget = null;
      setSaving(false);
      var input = $('toolFile');
      if (input) input.value = '';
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
      var remote = null;
      if (file && file.text) {
        try { remote = JSON.parse(file.text); } catch (e) { remote = null; }
      }
      /* 仓库里的旧配置可能还没有新字段（如 navLinks / searchEngines）；
         此时用站点本地的 data/site.json 补齐，保存后会一并提交到仓库。
         只补「字段不存在」的情况，不会覆盖用户主动清空的空数组。 */
      return fetch('/data/site.json', { cache: 'no-store' })
        .then(function (res) { return res.ok ? res.json() : null; })
        .catch(function () { return null; })
        .then(function (local) {
          var data = remote || local || {};
          /* 基准 = 仓库当前内容（合并本地补齐字段之前），用于提交管理里做差异对比 */
          state.base = clone(remote || { site: {}, nav: [], tools: [], navLinks: [], searchEngines: [] });
          ['nav', 'tools', 'navLinks', 'searchEngines'].forEach(function (key) {
            if (!Array.isArray(data[key]) && local && Array.isArray(local[key])) {
              data[key] = local[key];
            }
          });
          return data;
        });
    }).then(function (data) {
      state.data = data || {};
      state.data.site = state.data.site || {};
      state.data.nav = Array.isArray(state.data.nav) ? state.data.nav : [];
      state.data.tools = Array.isArray(state.data.tools) ? state.data.tools : [];
      state.data.navLinks = Array.isArray(state.data.navLinks) ? state.data.navLinks : [];
      state.data.searchEngines = Array.isArray(state.data.searchEngines) ? state.data.searchEngines : [];
      render();
      markClean();
      renderCommit();
      setStatus('已加载。修改后请到「提交管理」查看改动并勾选发布。', '');
    }).catch(function (err) {
      setStatus('加载失败：' + (err && err.message ? err.message : String(err)), 'err');
    });
  }

  /* ---------- 视图切换 ---------- */
  var views = {
    nav: { el: $('view-nav'), title: '导航菜单' },
    tools: { el: $('view-tools'), title: '工具管理' },
    links: { el: $('view-links'), title: '网址导航' },
    engines: { el: $('view-engines'), title: '搜索引擎' },
    commit: { el: $('view-commit'), title: '提交管理' }
  };

  function switchView(name) {
    Object.keys(views).forEach(function (key) {
      var view = views[key];
      if (!view.el) return;
      view.el.classList.toggle('hidden', key !== name);
    });
    Array.prototype.forEach.call(document.querySelectorAll('.nav-item'), function (item) {
      item.classList.toggle('active', item.getAttribute('data-view') === name);
    });
    $('topbarTitle').textContent = views[name].title;
    if (name === 'commit') {
      syncFromDom();
      renderCommit();
    }
  }

  Array.prototype.forEach.call(document.querySelectorAll('.nav-item'), function (item) {
    item.addEventListener('click', function () {
      switchView(item.getAttribute('data-view'));
      setStatus('', '');
    });
  });

  $('addNav').addEventListener('click', function () {
    syncFromDom();
    state.data.nav.push({ name: '', url: '/' });
    render();
    var inputs = navTbody.querySelectorAll('tr[data-index]');
    var last = inputs[inputs.length - 1];
    if (last) last.querySelector('[data-field="name"]').focus();
    markDirty();
  });

  $('addTool').addEventListener('click', function () {
    syncFromDom();
    tableFilter.tools = '全部';
    state.data.tools.push({ name: '', url: '/tools/', category: '其他', description: '' });
    render();
    var inputs = toolTbody.querySelectorAll('tr[data-index]');
    var last = inputs[inputs.length - 1];
    if (last) last.querySelector('[data-field="name"]').focus();
    markDirty();
  });

  $('uploadTool').addEventListener('click', function () { triggerUpload(null); });
  $('toolFile').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    if (file) handleToolFile(file);
  });

  $('addLink').addEventListener('click', function () {
    syncFromDom();
    tableFilter.links = '全部';
    state.data.navLinks.push({ name: '', url: 'https://', category: '其他' });
    render();
    var rows = linkTbody.querySelectorAll('tr[data-index]');
    var last = rows[rows.length - 1];
    if (last) last.querySelector('[data-field="name"]').focus();
    markDirty();
  });

  $('addEngine').addEventListener('click', function () {
    syncFromDom();
    state.data.searchEngines.push({ name: '', url: 'https://' });
    render();
    var rows = engineTbody.querySelectorAll('tr[data-index]');
    var last = rows[rows.length - 1];
    if (last) last.querySelector('[data-field="name"]').focus();
    markDirty();
  });

  $('cmSubmit').addEventListener('click', commitSelected);
  $('cmRefresh').addEventListener('click', function () {
    syncFromDom();
    renderCommit();
    if (cmMsg) {
      cmMsg.textContent = '已按当前编辑内容重新检测。';
      cmMsg.className = 'form-msg';
    }
  });
  $('logoutBtn').addEventListener('click', function () { Auth.logout(); });

  var contentEl = document.querySelector('.admin-content');
  if (contentEl) {
    contentEl.addEventListener('input', markDirty);
    contentEl.addEventListener('change', function () {
      syncFromDom();
      updateCommitBadge();
    });
  }

  bindList(navTbody, 'nav');
  bindList(toolTbody, 'tools');
  bindList(linkTbody, 'navLinks');
  bindList(engineTbody, 'searchEngines');
  bindTree('tools');
  bindTree('links');

  [['tools', toolTbody], ['links', linkTbody]].forEach(function (pair) {
    pair[1].addEventListener('change', function (e) {
      if (!e.target || e.target.getAttribute('data-field') !== 'category') return;
      syncFromDom();
      renderTree(pair[0]);
      applyFilter(pair[0]);
    });
  });

  var user = Auth.getUser();
  if (user && (user.name || user.login)) {
    $('adminAccount').textContent = user.name || user.login;
  }

  load();
})();
