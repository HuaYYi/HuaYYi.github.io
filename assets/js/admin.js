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
    pendingIcons: {},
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
      '<td class="col-newtab"><input type="checkbox" data-field="newTab"' +
        (item.newTab ? ' checked' : '') + '></td>' +
      '<td class="col-ops">' + actionsHtml(index, total) + '</td>' +
    '</tr>';
  }

  function toolRow(item, index, total) {
    return '<tr data-index="' + index + '">' +
      '<td class="col-name">' + cell('name', item.name, '例如：合并 PDF') + '</td>' +
      '<td>' + cell('url', item.url, '/tools/xxx') + '</td>' +
      '<td class="col-cat">' + cell('category', item.category || '其他', 'PDF / 视频') + '</td>' +
      '<td class="col-desc">' + cell('description', item.description || '', '一句话说明（可选）') + '</td>' +
      '<td class="col-ops">' + actionsHtml(index, total, true) + '</td>' +
    '</tr>';
  }

  function iconCell(item) {
    var host = iconHost(item.url);
    var src = '';
    if (host) {
      src = state.pendingIcons[host] || ('/assets/icons/sites/' + host + '.webp');
    }
    return '<td class="col-icon">' +
      '<button type="button" class="site-icon-btn" data-action="icon" title="上传图标（自动压成 32×32 WebP）">' +
        (src ? '<img class="site-icon-preview" data-icon-src="' + esc(src) + '" alt="">' : '') +
        '<span class="site-icon-letter">' + esc(String(item.name || '?').slice(0, 1)) + '</span>' +
      '</button>' +
    '</td>';
  }

  function linkRow(item, index, total) {
    return '<tr data-index="' + index + '">' +
      iconCell(item) +
      '<td class="col-name">' + cell('name', item.name, '例如：Dribbble') + '</td>' +
      '<td>' + cell('url', item.url, 'https://example.com/') + '</td>' +
      '<td class="col-cat">' + cell('category', item.category || '其他', '分类，如：设计工具') + '</td>' +
      '<td class="col-ops">' + actionsHtml(index, total) + '</td>' +
    '</tr>';
  }

  function engineRow(item, index, total) {
    return '<tr data-index="' + index + '">' +
      iconCell(item) +
      '<td class="col-name">' + cell('name', item.name, '例如：百度') + '</td>' +
      '<td>' + cell('url', item.url, 'https://www.baidu.com/s?wd=') + '</td>' +
      '<td class="col-ops">' + actionsHtml(index, total) + '</td>' +
    '</tr>';
  }

  function decorateIcons() {
    var imgs = document.querySelectorAll('img[data-icon-src]');
    for (var i = 0; i < imgs.length; i += 1) {
      (function (img) {
        var btn = img.closest('.site-icon-btn');
        img.addEventListener('load', function () {
          if (btn) btn.classList.add('has-icon');
        });
        img.addEventListener('error', function () {
          if (btn) btn.classList.remove('has-icon');
          if (img.parentNode) img.parentNode.removeChild(img);
        });
        img.src = img.getAttribute('data-icon-src');
      })(imgs[i]);
    }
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
      : '<tr><td colspan="5" class="table-empty">还没有常用网址，点击左上角「添加网址」。</td></tr>';

    engineTbody.innerHTML = engines.length
      ? engines.map(function (item, i) { return engineRow(item, i, engines.length); }).join('')
      : '<tr><td colspan="4" class="table-empty">还没有搜索引擎，点击左上角「添加搜索引擎」。</td></tr>';

    decorateIcons();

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
        var field = inputs[j].getAttribute('data-field');
        item[field] = inputs[j].type === 'checkbox'
          ? inputs[j].checked
          : inputs[j].value.trim();
      }
      result.push(item);
    }
    return result;
  }

  function syncFromDom() {
    state.data.nav = collect(navTbody);
    state.data.tools = collect(toolTbody).map(function (tool) {
      if (tool.url) tool.url = String(tool.url).replace(/\.html$/i, '');
      return tool;
    });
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
      else if (action === 'icon') triggerIconUpload(key, index);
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
          (old.description || '') !== (item.description || '') ||
          (old.newTab ? 1 : 0) !== (item.newTab ? 1 : 0)) {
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
    total += Object.keys(state.pendingIcons || {}).length;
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

    var iconPaths = Object.keys(state.pendingIcons || {}).map(function (host) {
      return 'assets/icons/sites/' + host + '.webp';
    });
    if (iconPaths.length) {
      changedAny = true;
      html += '<section class="card commit-group">' +
        '<div class="commit-head"><strong>手动上传的图标</strong>' +
          '<span class="commit-count">' + iconPaths.length + ' 个</span></div>' +
        '<ul class="commit-list">' + iconPaths.map(function (path) {
          return '<li class="add">+ ' + esc(path) + '</li>';
        }).join('') + '</ul>' +
      '</section>';
    }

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

  /* ---------- 站点图标自动匹配（同博客后台做法） ----------
     提交前检查网址导航 / 搜索引擎的新域名，缺图标时从 icon.horse、
     yandex 抓取，统一压成 32×32 WebP，和 site.json 一起提交到
     assets/icons/sites/<hostname>.webp；失败则由前台回退首字徽章。 */
  var ICON_SOURCES = [
    { name: 'horse', build: function (host) { return 'https://icon.horse/icon/' + host; } },
    { name: 'yandex', build: function (host) { return 'https://favicon.yandex.net/favicon/' + host; } }
  ];
  var YANDEX_PLACEHOLDER_SHA = '9681c0a0a13d8581f202bfaf62e53563ea6d0d6bd8e542b35b6d7c09b0e7b41b';
  var iconExistsCache = {};

  function iconHost(url) {
    try {
      var u = new URL(String(url || '').trim());
      return /^https?:$/.test(u.protocol) ? u.hostname : '';
    } catch (e) {
      return '';
    }
  }

  function sha256Hex(buf) {
    return crypto.subtle.digest('SHA-256', buf).then(function (digest) {
      return Array.prototype.map.call(new Uint8Array(digest), function (b) {
        return ('00' + b.toString(16)).slice(-2);
      }).join('');
    });
  }

  function fetchBytes(url) {
    return new Promise(function (resolve, reject) {
      var ctrl = new AbortController();
      var timer = setTimeout(function () { ctrl.abort(); reject(new Error('timeout')); }, 8000);
      fetch(url, { signal: ctrl.signal, cache: 'no-store' })
        .then(function (res) {
          if (!res.ok) { reject(new Error('HTTP ' + res.status)); return; }
          res.arrayBuffer().then(function (buf) { clearTimeout(timer); resolve(buf); });
        })
        .catch(function (err) { clearTimeout(timer); reject(err); });
    });
  }

  /* icon.horse 对无图标域名会生成「灰底首字母」占位图，需按像素特征剔除 */
  function isHorsePlaceholder(buf) {
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(new Blob([buf]));
      var img = new Image();
      img.onload = function () {
        var canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        var data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        var cr = data[0], cg = data[1], cb = data[2];
        if (!(cr >= 214 && cr <= 238 && Math.abs(cr - cg) <= 4 && Math.abs(cg - cb) <= 4)) {
          resolve(false);
          return;
        }
        var graySum = 0, bgCount = 0, n = data.length / 4;
        for (var i = 0; i < data.length; i += 4) {
          var r = data[i], g = data[i + 1], b = data[i + 2];
          graySum += (Math.abs(r - g) + Math.abs(g - b)) / 2;
          if (Math.abs(r - cr) < 14 && Math.abs(g - cg) < 14 && Math.abs(b - cb) < 14) bgCount += 1;
        }
        resolve(graySum / n < 8 && bgCount / n >= 0.88);
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(false); };
      img.src = url;
    });
  }

  function bytesToIconDataURL(buf) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(new Blob([buf]));
      var img = new Image();
      img.onload = function () {
        var canvas = document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 32;
        var ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, 32, 32);
        URL.revokeObjectURL(url);
        try { resolve(canvas.toDataURL('image/webp', 0.9)); } catch (e) { reject(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('decode fail')); };
      img.src = url;
    });
  }

  function matchSiteIcon(host) {
    var chain = Promise.resolve(null);
    ICON_SOURCES.forEach(function (source) {
      chain = chain.then(function (got) {
        if (got) return got;
        return fetchBytes(source.build(host)).then(function (buf) {
          if (source.name === 'horse') {
            return isHorsePlaceholder(buf).then(function (placeholder) {
              return placeholder ? null : bytesToIconDataURL(buf);
            });
          }
          return sha256Hex(buf).then(function (hex) {
            return hex === YANDEX_PLACEHOLDER_SHA ? null : bytesToIconDataURL(buf);
          });
        }).catch(function () { return null; });
      });
    });
    return chain;
  }

  function iconExistsInRepo(host) {
    if (host in iconExistsCache) return Promise.resolve(iconExistsCache[host]);
    return GitHub.fileExists(
      state.config.repo, state.config.branch, 'assets/icons/sites/' + host + '.webp'
    ).then(function (exists) {
      iconExistsCache[host] = exists;
      return exists;
    }).catch(function () { return null; });
  }

  function iconHostsOf(data, selected) {
    var items = [];
    if (selected.navLinks) items = items.concat(data.navLinks || []);
    if (selected.searchEngines) items = items.concat(data.searchEngines || []);
    var seen = {};
    var hosts = [];
    items.forEach(function (item) {
      var host = iconHost(item.url);
      if (host && !seen[host]) {
        seen[host] = true;
        hosts.push(host);
      }
    });
    return hosts;
  }

  function manualIconFiles(data, selected) {
    var files = [];
    iconHostsOf(data, selected).forEach(function (host) {
      var dataURL = state.pendingIcons[host];
      if (typeof dataURL === 'string' && dataURL.indexOf('data:image/') === 0) {
        files.push({
          path: 'assets/icons/sites/' + host + '.webp',
          content: dataURL.slice(dataURL.indexOf(',') + 1),
          encoding: 'base64'
        });
      }
    });
    return files;
  }

  function autoMatchIcons(data, selected) {
    var hosts = iconHostsOf(data, selected);
    if (!hosts.length) return Promise.resolve([]);

    var manual = manualIconFiles(data, selected);
    var manualHosts = {};
    hosts.forEach(function (host) {
      if (state.pendingIcons[host]) manualHosts[host] = true;
    });

    var missing = [];
    return Promise.all(hosts.filter(function (host) {
      return !manualHosts[host];
    }).map(function (host) {
      return iconExistsInRepo(host).then(function (exists) {
        if (exists !== true) missing.push(host);
      });
    })).then(function () {
      if (!missing.length) return manual;
      var files = [];
      var done = 0;

      function runBatch(rest) {
        return Promise.all(rest.slice(0, 3).map(function (host) {
          return matchSiteIcon(host).then(function (dataURL) {
            if (dataURL) {
              files.push({
                path: 'assets/icons/sites/' + host + '.webp',
                content: dataURL.slice(dataURL.indexOf(',') + 1),
                encoding: 'base64'
              });
              iconExistsCache[host] = true;
            }
            done += 1;
            if (cmMsg) {
              cmMsg.textContent = '正在匹配图标 ' + done + '/' + missing.length + '…';
              cmMsg.className = 'form-msg';
            }
          });
        })).then(function () {
          if (rest.length > 3) return runBatch(rest.slice(3));
        });
      }

      if (cmMsg) {
        cmMsg.textContent = '正在匹配图标 0/' + missing.length + '…';
        cmMsg.className = 'form-msg';
      }
      return runBatch(missing).then(function () { return manual.concat(files); });
    });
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

    setSaving(true);
    if (cmMsg) {
      cmMsg.textContent = '正在检查站点图标…';
      cmMsg.className = 'form-msg';
    }

    autoMatchIcons(committed, selected).catch(function () { return []; }).then(function (iconFiles) {
      if (cmMsg) {
        cmMsg.textContent = '正在提交…';
        cmMsg.className = 'form-msg';
      }

      var message = (cmMessage && cmMessage.value.trim()) || autoMessage(chosen, withFiles && files.length > 0);
      var payload = JSON.stringify(committed, null, 2) + '\n';
      var entries = [{ path: 'data/site.json', content: payload }];
      if (withFiles) {
        files.forEach(function (file) {
          entries.push({ path: file.path, content: file.content });
        });
      }
      iconFiles.forEach(function (file) { entries.push(file); });

      return GitHub.commitFiles(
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
        iconHostsOf(committed, selected).forEach(function (host) {
          delete state.pendingIcons[host];
        });
        if (cmMessage) cmMessage.value = '';
        renderCommit();
        if (cmMsg) {
          cmMsg.textContent = iconFiles.length
            ? '已提交（含 ' + iconFiles.length + ' 个新图标），站点正在自动发布（通常 1 分钟内生效）。'
            : '已提交，站点正在自动发布（通常 1 分钟内生效）。';
          cmMsg.className = 'form-msg ok';
        }
        showToast('已提交到 GitHub');
      });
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
        var url = '/tools/' + base;
        var exists = state.data.tools.some(function (item) {
          return String(item.url || '').replace(/\.html$/i, '') === url;
        });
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
        var cleanUrl = String(item.url || '').replace(/\.html$/i, '');
        if (!/^\/tools\/[^/]+$/i.test(cleanUrl)) {
          throw new Error('该工具的网址不在 /tools/ 目录下，无法替换页面');
        }
        item.url = cleanUrl;
        path = cleanUrl.replace(/^\//, '') + '.html';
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

  /* ---------- 手动上传图标 ---------- */
  var iconTarget = null;

  function triggerIconUpload(key, index) {
    if (state.busy) return;
    iconTarget = { key: key, index: index };
    var input = $('iconFile');
    if (!input) return;
    input.value = '';
    input.click();
  }

  function iconFromFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          var canvas = document.createElement('canvas');
          canvas.width = 32;
          canvas.height = 32;
          var ctx = canvas.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          var scale = Math.min(32 / img.naturalWidth, 32 / img.naturalHeight);
          var w = Math.max(1, Math.round(img.naturalWidth * scale));
          var h = Math.max(1, Math.round(img.naturalHeight * scale));
          ctx.drawImage(img, Math.round((32 - w) / 2), Math.round((32 - h) / 2), w, h);
          try {
            resolve(canvas.toDataURL('image/webp', 0.9));
          } catch (e) {
            reject(e);
          }
        };
        img.onerror = function () { reject(new Error('图片无法解析')); };
        img.src = String(reader.result || '');
      };
      reader.onerror = function () { reject(new Error('读取文件失败')); };
      reader.readAsDataURL(file);
    });
  }

  function handleIconFile(file) {
    if (!file || !iconTarget) return;
    var target = iconTarget;
    iconTarget = null;
    var item = (state.data[target.key] || [])[target.index];
    if (!item) return;
    var host = iconHost(item.url);
    if (!host) {
      setStatus('请先填写以 https:// 开头的网址，再上传图标。', 'err');
      return;
    }
    iconFromFile(file).then(function (dataURL) {
      state.pendingIcons[host] = dataURL;
      render();
      markDirty();
      setStatus('已替换 ' + host + ' 的图标，提交后生效。', 'ok');
    }).catch(function (err) {
      setStatus('图标处理失败：' + (err && err.message ? err.message : String(err)), 'err');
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
    state.data.nav.push({ name: '', url: '/', newTab: true });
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
  $('iconFile').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    if (file) handleIconFile(file);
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
    contentEl.addEventListener('change', function (e) {
      syncFromDom();
      updateCommitBadge();
      if (e.target && e.target.getAttribute &&
          e.target.getAttribute('data-field') === 'newTab') {
        setStatus('已修改新标签页设置，请到「提交管理」勾选「顶部导航」后提交。', '');
      }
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
