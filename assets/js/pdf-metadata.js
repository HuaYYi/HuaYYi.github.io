/* ============================================================
   pdf-metadata.js —— 查看、编辑和清空 PDF 元数据
   依赖：pdf-lib（PDFLib）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;
  var state = {
    file: null,
    buffer: null,
    original: null,
    output: null,
    busy: false,
    opening: false
  };

  var drop = $('md-drop');
  var input = $('md-file');
  var dzSub = $('md-dz-sub');
  var work = $('md-work');
  var errorBox = $('md-error');
  var saveBtn = $('md-save');
  var resetBtn = $('md-reset');
  var restoreBtn = $('md-restore');
  var clearBtn = $('md-clear');
  var progress = $('md-progress');
  var bar = $('md-bar');
  var pct = $('md-pct');
  var resultBox = $('md-result');
  var resultText = $('md-result-text');

  var textFields = [
    { id: 'md-title', name: 'Title', setter: 'setTitle' },
    { id: 'md-author', name: 'Author', setter: 'setAuthor' },
    { id: 'md-subject', name: 'Subject', setter: 'setSubject' },
    { id: 'md-keywords', name: 'Keywords', setter: 'setKeywords' },
    { id: 'md-creator', name: 'Creator', setter: 'setCreator' },
    { id: 'md-producer', name: 'Producer', setter: 'setProducer' }
  ];
  var formIds = textFields.map(function (field) { return field.id; }).concat(['md-created', 'md-modified']);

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

  function pad(number, width) {
    var text = String(number);
    while (text.length < width) text = '0' + text;
    return text;
  }

  function dateToInput(date) {
    if (!(date instanceof Date) || isNaN(date.getTime())) throw new Error('日期无效');
    return pad(date.getFullYear(), 4) + '-' + pad(date.getMonth() + 1, 2) + '-' +
      pad(date.getDate(), 2) + 'T' + pad(date.getHours(), 2) + ':' +
      pad(date.getMinutes(), 2) + ':' + pad(date.getSeconds(), 2);
  }

  function inputToDate(value) {
    var match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
    if (!match) throw new Error('无法识别日期「' + value + '」');
    var parts = match.slice(1).map(Number);
    var date = new Date(0);
    date.setFullYear(parts[0], parts[1] - 1, parts[2]);
    date.setHours(parts[3], parts[4], parts[5] || 0, 0);
    if (date.getFullYear() !== parts[0] || date.getMonth() !== parts[1] - 1 ||
        date.getDate() !== parts[2] || date.getHours() !== parts[3] ||
        date.getMinutes() !== parts[4] || date.getSeconds() !== (parts[5] || 0)) {
      throw new Error('日期「' + value + '」不存在');
    }
    return date;
  }

  function readOriginal(doc) {
    var values = {};
    var failed = [];
    var getters = [
      { key: 'md-title', label: '标题', read: function () { return doc.getTitle(); } },
      { key: 'md-author', label: '作者', read: function () { return doc.getAuthor(); } },
      { key: 'md-subject', label: '主题', read: function () { return doc.getSubject(); } },
      { key: 'md-keywords', label: '关键词', read: function () { return doc.getKeywords(); } },
      { key: 'md-creator', label: '创建工具', read: function () { return doc.getCreator(); } },
      { key: 'md-producer', label: '生成工具', read: function () { return doc.getProducer(); } }
    ];

    getters.forEach(function (field) {
      try {
        values[field.key] = field.read() || '';
      } catch (_) {
        values[field.key] = '';
        failed.push(field.label);
      }
    });
    ['md-created', 'md-modified'].forEach(function (id, index) {
      try {
        var date = index === 0 ? doc.getCreationDate() : doc.getModificationDate();
        values[id] = date ? dateToInput(date) : '';
      } catch (_) {
        values[id] = '';
        failed.push(index === 0 ? '创建时间' : '修改时间');
      }
    });
    return { values: values, failed: failed };
  }

  function fillForm(values) {
    formIds.forEach(function (id) { $(id).value = values[id] || ''; });
  }

  function setControlsDisabled(disabled) {
    resetBtn.disabled = disabled;
    restoreBtn.disabled = disabled;
    clearBtn.disabled = disabled;
    formIds.forEach(function (id) { $(id).disabled = disabled; });
  }

  function resetAll() {
    if (state.busy || state.opening) return;
    state.file = null;
    state.buffer = null;
    state.original = null;
    hideResult();
    clearError();
    progress.classList.add('hidden');
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    dzSub.textContent = '单个 PDF 文件，打开密码加密的文件无法编辑';
  }

  function loadFile(file) {
    if (state.busy || state.opening || !file) return;
    if (!/pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      showError('请选择 PDF 文件');
      return;
    }
    if (!window.PDFLib) {
      showError('PDF 组件加载失败，请检查网络后刷新页面重试');
      return;
    }

    clearError();
    hideResult();
    state.opening = true;
    dzSub.textContent = '正在读取 PDF 元数据，请稍候…';
    var loadedBuffer = null;

    UI.readBuffer(file).then(function (buffer) {
      loadedBuffer = buffer;
      return PDFLib.PDFDocument.load(buffer.slice(0), { updateMetadata: false });
    }).then(function (doc) {
      var original = readOriginal(doc);
      state.file = file;
      state.buffer = loadedBuffer;
      state.original = original.values;
      fillForm(state.original);

      $('md-name').textContent = file.name;
      $('md-meta').textContent = '共 ' + doc.getPageCount() + ' 页 · ' + UI.fmtSize(file.size);
      $('md-pages').value = doc.getPageCount() + ' 页';
      $('md-size').value = UI.fmtSize(file.size);
      drop.classList.add('hidden');
      work.classList.remove('hidden');
      progress.classList.add('hidden');
      if (original.failed.length) {
        showError('以下元数据无法读取，已留空：' + original.failed.join('、') +
          '。保存时留空字段会被移除。', true);
      }
    }).catch(function (err) {
      state.file = null;
      state.buffer = null;
      state.original = null;
      showError('PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密或损坏'));
    }).then(function () {
      state.opening = false;
      dzSub.textContent = '单个 PDF 文件，打开密码加密的文件无法编辑';
    });
  }

  function applyMetadata(doc) {
    var info = doc.getInfoDict();
    textFields.forEach(function (field) {
      var value = $(field.id).value;
      if (!value) {
        info.delete(PDFLib.PDFName.of(field.name));
      } else if (field.setter === 'setKeywords') {
        /* setKeywords 接收数组并用空格连接；单元素数组可保留原始关键词文本。 */
        doc.setKeywords([value]);
      } else {
        doc[field.setter](value);
      }
    });

    [
      { id: 'md-created', name: 'CreationDate', setter: 'setCreationDate' },
      { id: 'md-modified', name: 'ModDate', setter: 'setModificationDate' }
    ].forEach(function (field) {
      var value = $(field.id).value;
      if (!value) info.delete(PDFLib.PDFName.of(field.name));
      else doc[field.setter](inputToDate(value));
    });
  }

  function setProgress(percent, text) {
    bar.style.width = percent + '%';
    pct.textContent = text;
  }

  function save() {
    if (state.busy || !state.buffer) return;
    if (!window.PDFLib) {
      showError('PDF 组件加载失败，请刷新页面或检查网络');
      return;
    }

    state.busy = true;
    clearError();
    hideResult();
    UI.setBusy(saveBtn, true, '正在保存…');
    setControlsDisabled(true);
    progress.classList.remove('hidden');
    setProgress(15, '正在准备…');

    PDFLib.PDFDocument.load(state.buffer.slice(0), { updateMetadata: false }).then(function (doc) {
      setProgress(45, '正在写入元数据…');
      applyMetadata(doc);
      setProgress(70, '正在生成 PDF…');
      return doc.save();
    }).then(function (bytes) {
      state.output = new Blob([bytes], { type: 'application/pdf' });
      setProgress(100, '已完成');
      resultText.textContent = '已生成新 PDF（' + UI.fmtSize(state.output.size) + '），页面内容未做编辑。';
      resultBox.classList.remove('hidden');
      UI.toast('元数据保存完成');
    }).catch(function (err) {
      state.output = null;
      showError('保存失败：' + (err && err.message ? err.message : String(err)) +
        '。请检查日期和元数据字符；未生成可下载文件。');
    }).then(function () {
      state.busy = false;
      UI.setBusy(saveBtn, false);
      setControlsDisabled(false);
      progress.classList.add('hidden');
    });
  }

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  resetBtn.addEventListener('click', resetAll);
  saveBtn.addEventListener('click', save);
  restoreBtn.addEventListener('click', function () {
    if (state.busy || !state.original) return;
    fillForm(state.original);
    hideResult();
    clearError();
    UI.toast('已恢复原文件元数据');
  });
  clearBtn.addEventListener('click', function () {
    if (state.busy || !state.original) return;
    var empty = {};
    formIds.forEach(function (id) { empty[id] = ''; });
    fillForm(empty);
    hideResult();
    clearError();
    UI.toast('已清空，保存后生效');
  });
  formIds.forEach(function (id) {
    $(id).addEventListener('input', hideResult);
    $(id).addEventListener('change', hideResult);
  });
  $('md-download').addEventListener('click', function () {
    if (!state.output || !state.file) return;
    UI.downloadBlob(state.output, UI.baseName(state.file.name) + '-metadata.pdf');
  });

  if (!window.PDFLib) {
    showError('PDF 组件加载失败，请检查网络后刷新页面重试');
    saveBtn.disabled = true;
  }
})();
