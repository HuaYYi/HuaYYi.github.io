/* ============================================================
   pdf-attachments.js —— 查看、下载、添加和移除 PDF 嵌入附件
   依赖：pdf.js（pdfjsLib）、pdf-lib（PDFLib）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;
  var PDFJS_BASE = 'https://fastly.jsdelivr.net/npm/pdfjs-dist@3.11.174/';
  var NAMES = 'Names';
  var EMBEDDED_FILES = 'EmbeddedFiles';

  var state = {
    file: null,
    buffer: null,
    doc: null,
    records: [],
    pending: [],
    output: null,
    busy: false,
    opening: false
  };

  var drop = $('pa-drop');
  var input = $('pa-file');
  var dzSub = $('pa-dz-sub');
  var work = $('pa-work');
  var errorBox = $('pa-error');
  var list = $('pa-list');
  var listSummary = $('pa-list-summary');
  var emptyBox = $('pa-empty');
  var saveBtn = $('pa-save');
  var resetBtn = $('pa-reset');
  var removeBtn = $('pa-remove');
  var undoBtn = $('pa-undo');
  var downloadAllBtn = $('pa-download-all');
  var addZone = $('pa-add-zone');
  var addInput = $('pa-add-file');
  var addButton = $('pa-add-button');
  var descriptionInput = $('pa-description');
  var progress = $('pa-progress');
  var bar = $('pa-bar');
  var pct = $('pa-pct');
  var resultBox = $('pa-result');
  var resultText = $('pa-result-text');

  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_BASE + 'build/pdf.worker.min.js';
  }

  function showError(message, warning) {
    errorBox.textContent = message;
    errorBox.className = 'alert' + (warning ? ' warn' : '');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.className = 'alert hidden';
  }

  function hideResult() {
    state.output = null;
    resultText.textContent = '';
    resultBox.classList.add('hidden');
  }

  function isPdfString(value) {
    return value && (value instanceof PDFLib.PDFString || value instanceof PDFLib.PDFHexString);
  }

  function readFileSpecText(fileSpec, key) {
    try {
      var value = fileSpec.lookup(PDFLib.PDFName.of(key));
      return isPdfString(value) ? value.decodeText() : '';
    } catch (_) {
      return '';
    }
  }

  /* 展平可能包含 Kids 的 EmbeddedFiles 名称树，保留原始键和值引用，
     以便删除后能重建叶节点，同时不动其他名称树。 */
  function collectEmbeddedEntries(doc) {
    var catalog = doc.catalog;
    var rawNames = catalog.get(PDFLib.PDFName.of(NAMES));
    var result = { namesDict: null, root: null, entries: [] };
    if (!rawNames) return result;

    var namesDict = doc.context.lookup(rawNames);
    if (!(namesDict instanceof PDFLib.PDFDict)) throw new Error('Names 不是有效的字典');
    var rawRoot = namesDict.get(PDFLib.PDFName.of(EMBEDDED_FILES));
    if (!rawRoot) return result;
    var root = doc.context.lookup(rawRoot);
    if (!(root instanceof PDFLib.PDFDict)) throw new Error('EmbeddedFiles 不是有效的名称树');

    result.namesDict = namesDict;
    result.root = root;
    var visited = Object.create(null);

    function walk(rawNode, depth) {
      if (depth > 64) throw new Error('附件名称树层级过深或存在循环');
      var refKey = rawNode instanceof PDFLib.PDFRef ? rawNode.toString() : '';
      if (refKey) {
        if (visited[refKey]) throw new Error('附件名称树存在循环引用');
        visited[refKey] = true;
      }
      var node = doc.context.lookup(rawNode);
      if (!(node instanceof PDFLib.PDFDict)) throw new Error('附件名称树包含无效节点');

      var names = node.lookup(PDFLib.PDFName.of(NAMES));
      if (names) {
        if (!(names instanceof PDFLib.PDFArray)) throw new Error('附件名称树的 Names 不是数组');
        if (names.size() % 2) throw new Error('附件名称树的键值数量不完整');
        for (var i = 0; i < names.size(); i += 2) {
          var rawKey = names.get(i);
          var keyObject = doc.context.lookup(rawKey);
          if (!isPdfString(keyObject)) throw new Error('附件名称树包含不支持的键');
          var value = names.get(i + 1);
          var fileSpec = doc.context.lookup(value);
          var description = '';
          var filename = '';
          if (fileSpec instanceof PDFLib.PDFDict) {
            description = readFileSpecText(fileSpec, 'Desc');
            filename = readFileSpecText(fileSpec, 'UF') || readFileSpecText(fileSpec, 'F');
          }
          result.entries.push({
            key: keyObject.decodeText(),
            rawKey: rawKey,
            value: value,
            description: description,
            filename: filename
          });
        }
      }

      var kids = node.lookup(PDFLib.PDFName.of('Kids'));
      if (kids) {
        if (!(kids instanceof PDFLib.PDFArray)) throw new Error('附件名称树的 Kids 不是数组');
        for (var j = 0; j < kids.size(); j += 1) walk(kids.get(j), depth + 1);
      }
    }

    walk(rawRoot, 0);
    return result;
  }

  function makeRecords(attachments, entries) {
    var byKey = Object.create(null);
    entries.forEach(function (entry) { byKey['$' + entry.key] = entry; });
    var records = [];
    Object.keys(attachments || {}).forEach(function (key, index) {
      var item = attachments[key] || {};
      var entry = byKey['$' + key];
      var content = item.content ? new Uint8Array(item.content) : null;
      records.push({
        id: 'existing-' + index,
        key: key,
        name: item.filename || (entry && entry.filename) || key || ('附件 ' + (index + 1)),
        filename: item.filename || (entry && entry.filename) || '',
        rawFilename: item.rawFilename || '',
        description: item.description || item.desc || (entry && entry.description) || '',
        content: content,
        size: content ? content.byteLength : null,
        selected: false,
        removed: false
      });
    });
    return records;
  }

  function makeButton(text, className) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = className || 'btn btn-sm';
    button.textContent = text;
    button.disabled = state.busy;
    return button;
  }

  function renderList() {
    list.innerHTML = '';
    var removedCount = 0;
    var unavailableCount = 0;

    state.records.forEach(function (rec) {
      if (rec.removed) removedCount += 1;
      if (!rec.content) unavailableCount += 1;
      var item = document.createElement('div');
      item.className = 'file-item attachment-item' + (rec.removed ? ' is-removed' : '');

      var checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'attachment-check';
      checkbox.checked = rec.selected;
      checkbox.disabled = state.busy || rec.removed;
      checkbox.setAttribute('aria-label', '选择附件 ' + rec.name);
      checkbox.addEventListener('change', function () { rec.selected = checkbox.checked; });

      var icon = document.createElement('span');
      icon.className = 'fi-icon';
      icon.textContent = 'FILE';
      var body = document.createElement('div');
      body.className = 'fi-body';
      var name = document.createElement('div');
      name.className = 'fi-name';
      name.textContent = rec.name;
      name.title = rec.name;
      var meta = document.createElement('div');
      meta.className = 'fi-meta';
      meta.textContent = (rec.size === null ? '附件内容不可用' : UI.fmtSize(rec.size)) +
        (rec.removed ? ' · 保存后移除' : '');
      body.appendChild(name);
      body.appendChild(meta);
      if (rec.description) {
        var desc = document.createElement('div');
        desc.className = 'attachment-desc';
        desc.textContent = '说明：' + rec.description;
        body.appendChild(desc);
      }

      var actions = document.createElement('div');
      actions.className = 'fi-actions';
      var download = makeButton('下载');
      download.disabled = state.busy || rec.removed || !rec.content;
      download.addEventListener('click', function () { downloadRecord(rec); });
      actions.appendChild(download);

      item.appendChild(checkbox);
      item.appendChild(icon);
      item.appendChild(body);
      item.appendChild(actions);
      list.appendChild(item);
    });

    state.pending.forEach(function (rec) {
      var item = document.createElement('div');
      item.className = 'file-item attachment-item';
      var spacer = document.createElement('span');
      spacer.className = 'attachment-check';
      var icon = document.createElement('span');
      icon.className = 'fi-icon';
      icon.textContent = 'NEW';
      var body = document.createElement('div');
      body.className = 'fi-body';
      var name = document.createElement('div');
      name.className = 'fi-name';
      name.textContent = rec.file.name;
      name.title = rec.file.name;
      var meta = document.createElement('div');
      meta.className = 'fi-meta';
      meta.textContent = UI.fmtSize(rec.file.size) + ' · 待保存，新增';
      body.appendChild(name);
      body.appendChild(meta);
      if (rec.description) {
        var desc = document.createElement('div');
        desc.className = 'attachment-desc';
        desc.textContent = '说明：' + rec.description;
        body.appendChild(desc);
      }
      var actions = document.createElement('div');
      actions.className = 'fi-actions';
      var cancel = makeButton('取消添加');
      cancel.addEventListener('click', function () {
        if (state.busy) return;
        var index = state.pending.indexOf(rec);
        if (index >= 0) state.pending.splice(index, 1);
        hideResult();
        renderList();
      });
      actions.appendChild(cancel);
      item.appendChild(spacer);
      item.appendChild(icon);
      item.appendChild(body);
      item.appendChild(actions);
      list.appendChild(item);
    });

    emptyBox.classList.toggle('hidden', state.records.length + state.pending.length > 0);
    listSummary.textContent = '原有附件 ' + state.records.length + ' 个，待移除 ' + removedCount +
      ' 个；待新增 ' + state.pending.length + ' 个' +
      (unavailableCount ? '；' + unavailableCount + ' 个附件内容无法读取' : '') + '。';
    removeBtn.disabled = state.busy || !state.records.length;
    undoBtn.disabled = state.busy || !removedCount;
    downloadAllBtn.disabled = state.busy || !state.records.some(function (rec) {
      return !rec.removed && !!rec.content;
    });
    addButton.disabled = state.busy;
    addInput.disabled = state.busy;
    descriptionInput.disabled = state.busy;
  }

  function resetAll() {
    if (state.busy || state.opening) return;
    if (state.doc && state.doc.destroy) state.doc.destroy();
    state.file = null;
    state.buffer = null;
    state.doc = null;
    state.records = [];
    state.pending = [];
    hideResult();
    clearError();
    renderList();
    progress.classList.add('hidden');
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    dzSub.textContent = '单个 PDF 文件，支持文档级嵌入附件';
  }

  function loadFile(file) {
    if (state.busy || state.opening || !file) return;
    if (!/pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      showError('请选择 PDF 文件');
      return;
    }
    if (!window.pdfjsLib || !window.PDFLib) {
      showError('PDF 组件加载失败，请检查网络后刷新页面重试');
      return;
    }

    clearError();
    hideResult();
    state.opening = true;
    dzSub.textContent = '正在读取 PDF 和附件目录，请稍候…';
    if (state.doc && state.doc.destroy) state.doc.destroy();
    state.doc = null;

    var loadedBuffer = null;
    var openedDoc = null;
    UI.readBuffer(file).then(function (buffer) {
      loadedBuffer = buffer;
      return pdfjsLib.getDocument({
        data: new Uint8Array(buffer.slice(0)),
        cMapUrl: PDFJS_BASE + 'cmaps/',
        cMapPacked: true
      }).promise;
    }).then(function (doc) {
      openedDoc = doc;
      return Promise.all([
        doc.getAttachments(),
        PDFLib.PDFDocument.load(loadedBuffer.slice(0), { updateMetadata: false })
      ]);
    }).then(function (results) {
      var attachments = results[0];
      var pdfLibDoc = results[1];
      var entries = [];
      var treeWarning = '';
      try {
        entries = collectEmbeddedEntries(pdfLibDoc).entries;
      } catch (err) {
        treeWarning = '附件目录结构异常，删除功能可能不可用：' +
          (err && err.message ? err.message : String(err));
      }

      state.file = file;
      state.buffer = loadedBuffer;
      state.doc = openedDoc;
      state.records = makeRecords(attachments, entries);
      state.pending = [];
      $('pa-name').textContent = file.name;
      $('pa-meta').textContent = '共 ' + openedDoc.numPages + ' 页 · ' + UI.fmtSize(file.size);
      drop.classList.add('hidden');
      work.classList.remove('hidden');
      progress.classList.add('hidden');
      renderList();
      if (treeWarning) showError(treeWarning + '。仍可查看和下载，保存删除操作前会再次校验。', true);
    }).catch(function (err) {
      if (openedDoc && openedDoc.destroy) openedDoc.destroy();
      state.file = null;
      state.buffer = null;
      state.doc = null;
      state.records = [];
      state.pending = [];
      if (err && err.name === 'PasswordException') {
        showError('该 PDF 已加密或设置了打开密码，请先解密后再试');
      } else {
        showError('PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密或损坏'));
      }
    }).then(function () {
      state.opening = false;
      dzSub.textContent = '单个 PDF 文件，支持文档级嵌入附件';
    });
  }

  function downloadRecord(rec) {
    if (state.busy || rec.removed || !rec.content) return;
    var blob = new Blob([rec.content], { type: 'application/octet-stream' });
    UI.downloadBlob(blob, rec.name || 'attachment');
  }

  function downloadAll() {
    if (state.busy) return;
    var available = state.records.filter(function (rec) { return !rec.removed && !!rec.content; });
    var unavailable = state.records.filter(function (rec) { return !rec.removed && !rec.content; }).length;
    if (!available.length) {
      showError('没有可下载的附件内容', true);
      return;
    }
    available.forEach(function (rec, index) {
      setTimeout(function () { downloadRecord(rec); }, index * 180);
    });
    var message = '已发起 ' + available.length + ' 个附件下载';
    if (unavailable) message += '；另有 ' + unavailable + ' 个附件内容不可用，已跳过';
    showError(message + '。若浏览器拦截，请允许多个文件下载。', true);
  }

  function queueFiles(files) {
    if (state.busy || !state.buffer || !files.length) return;
    var names = Object.create(null);
    state.records.forEach(function (rec) {
      if (!rec.removed) {
        names['$' + rec.name] = true;
        if (rec.key) names['$' + rec.key] = true;
      }
    });
    state.pending.forEach(function (rec) { names['$' + rec.file.name] = true; });
    var conflicts = [];
    files.forEach(function (file) {
      if (names['$' + file.name]) conflicts.push(file.name);
      names['$' + file.name] = true;
    });
    if (conflicts.length) {
      showError('存在同名附件，未加入本次选择的文件：' + conflicts.join('、') +
        '。请先重命名或移除同名附件。');
      return;
    }

    var description = descriptionInput.value;
    var now = new Date();
    files.forEach(function (file) {
      state.pending.push({ file: file, description: description, addedAt: now });
    });
    descriptionInput.value = '';
    clearError();
    hideResult();
    renderList();
    UI.toast('已加入 ' + files.length + ' 个待保存文件');
  }

  function markSelectedRemoved() {
    if (state.busy) return;
    var selected = state.records.filter(function (rec) { return rec.selected && !rec.removed; });
    if (!selected.length) {
      showError('请先勾选要移除的现有附件', true);
      return;
    }
    selected.forEach(function (rec) {
      rec.removed = true;
      rec.selected = false;
    });
    clearError();
    hideResult();
    renderList();
  }

  function removeAttachments(doc, records) {
    if (!records.length) return 0;
    var tree = collectEmbeddedEntries(doc);
    if (!tree.namesDict || !tree.root) throw new Error('找不到 EmbeddedFiles 名称树，无法移除附件');
    var entries = tree.entries;
    var matched = [];

    /* 名称树键最可靠；rawFilename / filename 仅在能唯一匹配时作为后备。 */
    ['key', 'rawFilename', 'filename'].forEach(function (property) {
      records.forEach(function (rec) {
        if (matched.indexOf(rec) >= 0 || !rec[property]) return;
        var candidates = entries.filter(function (entry) {
          return !entry.remove && entry.key === rec[property];
        });
        if (candidates.length === 1) {
          candidates[0].remove = true;
          matched.push(rec);
        }
      });
    });

    var unmatched = records.filter(function (rec) { return matched.indexOf(rec) < 0; });
    if (unmatched.length) {
      throw new Error('无法在名称树中唯一定位待移除附件：' + unmatched.map(function (rec) {
        return rec.name;
      }).join('、'));
    }

    var kept = entries.filter(function (entry) { return !entry.remove; });
    tree.root.delete(PDFLib.PDFName.of('Kids'));
    tree.root.delete(PDFLib.PDFName.of('Limits'));
    if (!kept.length) {
      tree.namesDict.delete(PDFLib.PDFName.of(EMBEDDED_FILES));
    } else {
      var names = doc.context.obj([]);
      kept.forEach(function (entry) {
        names.push(entry.rawKey);
        names.push(entry.value);
      });
      tree.root.set(PDFLib.PDFName.of(NAMES), names);
    }
    return matched.length;
  }

  function validatePendingNames() {
    var names = Object.create(null);
    var duplicates = [];
    state.records.forEach(function (rec) {
      if (!rec.removed) {
        names['$' + rec.name] = true;
        if (rec.key) names['$' + rec.key] = true;
      }
    });
    state.pending.forEach(function (rec) {
      if (names['$' + rec.file.name]) duplicates.push(rec.file.name);
      names['$' + rec.file.name] = true;
    });
    if (duplicates.length) throw new Error('待新增文件与现有附件同名：' + duplicates.join('、'));
  }

  function setProgress(done, total, label) {
    var percent = total ? Math.round(done / total * 90) : 0;
    bar.style.width = percent + '%';
    pct.textContent = label + ' · ' + done + '/' + total;
  }

  function save() {
    if (state.busy || !state.buffer) return;
    var removed = state.records.filter(function (rec) { return rec.removed; });
    var pending = state.pending.slice();
    if (!removed.length && !pending.length) {
      showError('请先添加附件，或勾选并移除现有附件', true);
      return;
    }

    state.busy = true;
    clearError();
    hideResult();
    UI.setBusy(saveBtn, true, '正在保存…');
    resetBtn.disabled = true;
    renderList();
    progress.classList.remove('hidden');
    var total = removed.length + pending.length;
    var done = 0;
    var actualRemoved = 0;
    setProgress(0, total, '正在处理');

    Promise.resolve().then(function () {
      validatePendingNames();
      return PDFLib.PDFDocument.load(state.buffer.slice(0), { updateMetadata: false });
    }).then(function (doc) {
      actualRemoved = removeAttachments(doc, removed);
      done += actualRemoved;
      setProgress(done, total, '正在处理');
      var chain = Promise.resolve();
      pending.forEach(function (rec) {
        chain = chain.then(function () {
          return UI.readBuffer(rec.file);
        }).then(function (buffer) {
          var modified = rec.file.lastModified ? new Date(rec.file.lastModified) : rec.addedAt;
          if (isNaN(modified.getTime())) modified = rec.addedAt;
          return doc.attach(buffer, rec.file.name, {
            mimeType: rec.file.type || 'application/octet-stream',
            description: rec.description || undefined,
            creationDate: rec.addedAt,
            modificationDate: modified
          });
        }).then(function () {
          done += 1;
          setProgress(done, total, '正在处理');
        });
      });
      return chain.then(function () {
        bar.style.width = '95%';
        pct.textContent = '正在生成 PDF…';
        return doc.save();
      });
    }).then(function (bytes) {
      state.output = new Blob([bytes], { type: 'application/pdf' });
      bar.style.width = '100%';
      pct.textContent = '已完成';
      resultText.textContent = '已生成新 PDF：新增 ' + pending.length + ' 个附件，移除 ' +
        actualRemoved + ' 个附件，文件大小 ' + UI.fmtSize(state.output.size) + '。';
      resultBox.classList.remove('hidden');
      UI.toast('附件更改已保存');
    }).catch(function (err) {
      state.output = null;
      showError('保存失败：' + (err && err.message ? err.message : String(err)) +
        '。未生成可下载文件，请调整操作后重试。');
    }).then(function () {
      state.busy = false;
      UI.setBusy(saveBtn, false);
      resetBtn.disabled = false;
      renderList();
      progress.classList.add('hidden');
    });
  }

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  UI.bindDropzone(addZone, addInput, queueFiles);
  resetBtn.addEventListener('click', resetAll);
  removeBtn.addEventListener('click', markSelectedRemoved);
  undoBtn.addEventListener('click', function () {
    if (state.busy) return;
    state.records.forEach(function (rec) { rec.removed = false; });
    clearError();
    hideResult();
    renderList();
  });
  downloadAllBtn.addEventListener('click', downloadAll);
  saveBtn.addEventListener('click', save);
  $('pa-download').addEventListener('click', function () {
    if (!state.output || !state.file) return;
    UI.downloadBlob(state.output, UI.baseName(state.file.name) + '-attachments.pdf');
  });

  if (!window.pdfjsLib || !window.PDFLib) {
    showError('PDF 组件加载失败，请检查网络后刷新页面重试');
    saveBtn.disabled = true;
  }
})();
