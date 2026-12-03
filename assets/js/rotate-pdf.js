/* ============================================================
   rotate-pdf.js —— 旋转 PDF 全部或指定页面
   依赖：pdf-lib（PDFLib）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var state = { file: null, doc: null, pageCount: 0, busy: false };

  var drop = $('rt-drop');
  var input = $('rt-file');
  var work = $('rt-work');
  var startBtn = $('rt-start');
  var progress = $('rt-progress');
  var bar = $('rt-bar');
  var pct = $('rt-pct');
  var resultBox = $('rt-result');
  var errorBox = $('rt-error');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
    resultBox.classList.add('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function resetAll() {
    if (state.busy) return;
    state.file = null;
    state.doc = null;
    state.pageCount = 0;
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    progress.classList.add('hidden');
    resultBox.classList.add('hidden');
    clearError();
  }

  function loadFile(file) {
    if (state.busy || !file) return;
    if (!/pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      showError('请选择 PDF 文件');
      return;
    }
    clearError();
    resultBox.classList.add('hidden');

    UI.readBuffer(file).then(function (buffer) {
      return PDFLib.PDFDocument.load(buffer);
    }).then(function (doc) {
      state.file = file;
      state.doc = doc;
      state.pageCount = doc.getPageCount();

      $('rt-name').textContent = file.name;
      $('rt-meta').textContent = '共 ' + state.pageCount + ' 页 · ' + UI.fmtSize(file.size);

      drop.classList.add('hidden');
      work.classList.remove('hidden');
      progress.classList.add('hidden');
    }).catch(function (err) {
      showError('PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密或损坏'));
    });
  }

  function parsePages(text, max) {
    var tokens = String(text || '').split(/[,，;；\s]+/).filter(Boolean);
    if (!tokens.length) throw new Error('请输入页码，例如 1-3, 5');

    var result = [];
    var seen = {};
    tokens.forEach(function (token) {
      var match = /^(\d+)\s*-\s*(\d+)$/.exec(token);
      var start, end;
      if (match) {
        start = Number(match[1]);
        end = Number(match[2]);
      } else if (/^\d+$/.test(token)) {
        start = end = Number(token);
      } else {
        throw new Error('无法识别页码「' + token + '」');
      }
      if (start < 1 || end < 1 || start > max || end > max) {
        throw new Error('页码「' + token + '」超出 1-' + max + ' 页');
      }
      if (start > end) { var tmp = start; start = end; end = tmp; }
      for (var page = start; page <= end; page += 1) {
        if (!seen[page]) {
          seen[page] = true;
          result.push(page);
        }
      }
    });
    return result;
  }

  function start() {
    if (state.busy || !state.doc) return;
    if (!window.PDFLib) {
      showError('PDF 组件加载失败，请刷新页面或检查网络');
      return;
    }

    var angle = Number($('rt-angle').value) || 90;
    var pages;
    try {
      if ($('rt-scope').value === 'all') {
        pages = Array.from({ length: state.pageCount }, function (_, i) { return i + 1; });
      } else {
        pages = parsePages($('rt-pages').value, state.pageCount);
      }
    } catch (err) {
      showError(err.message);
      return;
    }

    state.busy = true;
    UI.setBusy(startBtn, true, '正在旋转…');
    clearError();
    resultBox.classList.add('hidden');
    progress.classList.remove('hidden');
    bar.style.width = '30%';
    pct.textContent = '30%';

    var doc = state.doc;
    pages.forEach(function (pageNo) {
      var page = doc.getPage(pageNo - 1);
      var current = page.getRotation().angle || 0;
      page.setRotation(PDFLib.degrees((current + angle) % 360));
    });

    bar.style.width = '70%';
    pct.textContent = '70%';

    doc.save().then(function (bytes) {
      var blob = new Blob([bytes], { type: 'application/pdf' });
      var stem = UI.baseName(state.file.name);
      resultBox.innerHTML = '已旋转 ' + pages.length + ' 页（' + UI.fmtSize(blob.size) +
        '）。 <button type="button" class="btn btn-primary btn-sm" id="rt-download">下载 PDF</button>';
      resultBox.classList.remove('hidden');
      $('rt-download').addEventListener('click', function () {
        UI.downloadBlob(blob, stem + '-rotated.pdf');
      });
      UI.toast('旋转完成');
    }).catch(function (err) {
      showError('旋转失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      state.busy = false;
      UI.setBusy(startBtn, false);
      progress.classList.add('hidden');
    });
  }

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  $('rt-reset').addEventListener('click', resetAll);
  $('rt-scope').addEventListener('change', function () {
    $('rt-pages-field').classList.toggle('hidden', $('rt-scope').value !== 'range');
  });
  startBtn.addEventListener('click', start);

  if (!window.PDFLib) {
    showError('PDF 组件加载失败，请刷新页面或检查网络');
  }
})();
