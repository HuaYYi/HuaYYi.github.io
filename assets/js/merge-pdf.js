/* ============================================================
   merge-pdf.js —— 多个 PDF 按顺序合并
   依赖：pdf-lib（PDFLib）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var state = { files: [], busy: false };

  var drop = $('mg-drop');
  var input = $('mg-file');
  var work = $('mg-work');
  var list = $('mg-list');
  var startBtn = $('mg-start');
  var progress = $('mg-progress');
  var bar = $('mg-bar');
  var pct = $('mg-pct');
  var resultBox = $('mg-result');
  var errorBox = $('mg-error');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
    resultBox.classList.add('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function renderList() {
    list.innerHTML = state.files.map(function (file, index) {
      return '<div class="file-item" data-index="' + index + '">' +
        '<span class="fi-icon">PDF</span>' +
        '<div class="fi-body">' +
          '<div class="fi-name">' + UI.esc(file.name) + '</div>' +
          '<div class="fi-meta">' + UI.fmtSize(file.size) + '</div>' +
        '</div>' +
        '<div class="fi-actions">' +
          '<button type="button" class="icon-btn" data-move="up" title="上移"' + (index === 0 ? ' disabled' : '') + '>↑</button>' +
          '<button type="button" class="icon-btn" data-move="down" title="下移"' + (index === state.files.length - 1 ? ' disabled' : '') + '>↓</button>' +
          '<button type="button" class="icon-btn danger" data-remove title="移除">✕</button>' +
        '</div>' +
      '</div>';
    }).join('');

    work.classList.toggle('hidden', state.files.length === 0);
    drop.classList.toggle('hidden', state.files.length > 0);
    resultBox.classList.add('hidden');
  }

  function addFiles(files) {
    clearError();
    files.forEach(function (file) {
      if (/pdf$/i.test(file.name) || file.type === 'application/pdf') {
        state.files.push(file);
      }
    });
    renderList();
  }

  function start() {
    if (state.busy || state.files.length < 1) return;
    if (!window.PDFLib) {
      showError('PDF 组件加载失败，请刷新页面或检查网络');
      return;
    }

    state.busy = true;
    UI.setBusy(startBtn, true, '正在合并…');
    clearError();
    resultBox.classList.add('hidden');
    progress.classList.remove('hidden');
    bar.style.width = '0%';
    pct.textContent = '0%';

    var out = PDFLib.PDFDocument.create();
    var total = state.files.length;
    var chain = Promise.resolve();

    state.files.forEach(function (file, index) {
      chain = chain.then(function () {
        return UI.readBuffer(file).then(function (buffer) {
          return PDFLib.PDFDocument.load(buffer);
        }).then(function (doc) {
          return out.copyPages(doc, doc.getPageIndices());
        }).then(function (pages) {
          pages.forEach(function (page) { out.addPage(page); });
          var percent = Math.round((index + 1) / total * 100);
          bar.style.width = percent + '%';
          pct.textContent = percent + '%';
        }).catch(function (err) {
          throw new Error('「' + file.name + '」打开失败：' +
            (err && err.message ? err.message : '文件可能已加密或损坏'));
        });
      });
    });

    chain.then(function () {
      return out.save();
    }).then(function (bytes) {
      var blob = new Blob([bytes], { type: 'application/pdf' });
      var name = 'merged-' + Date.now() + '.pdf';
      resultBox.innerHTML = '已合并 ' + total + ' 个文件（' + UI.fmtSize(blob.size) +
        '）。 <button type="button" class="btn btn-primary btn-sm" id="mg-download">下载 PDF</button>';
      resultBox.classList.remove('hidden');
      $('mg-download').addEventListener('click', function () {
        UI.downloadBlob(blob, name);
      });
      UI.toast('合并完成');
    }).catch(function (err) {
      showError(err && err.message ? err.message : String(err));
    }).then(function () {
      state.busy = false;
      UI.setBusy(startBtn, false);
      progress.classList.add('hidden');
    });
  }

  function resetAll() {
    state.files = [];
    renderList();
    clearError();
  }

  UI.bindDropzone(drop, input, addFiles);
  $('mg-add').addEventListener('click', function () { input.click(); });

  list.addEventListener('click', function (e) {
    var itemEl = e.target.closest ? e.target.closest('.file-item') : null;
    if (!itemEl) return;
    var index = Number(itemEl.getAttribute('data-index'));
    if (e.target.hasAttribute('data-remove')) {
      state.files.splice(index, 1);
      if (!state.files.length) resetAll();
      else renderList();
      return;
    }
    var move = e.target.getAttribute('data-move');
    if (move === 'up' && index > 0) {
      var up = state.files.splice(index, 1)[0];
      state.files.splice(index - 1, 0, up);
      renderList();
    } else if (move === 'down' && index < state.files.length - 1) {
      var down = state.files.splice(index, 1)[0];
      state.files.splice(index + 1, 0, down);
      renderList();
    }
  });

  startBtn.addEventListener('click', start);

  if (!window.PDFLib) {
    showError('PDF 组件加载失败，请刷新页面或检查网络');
  }
})();
