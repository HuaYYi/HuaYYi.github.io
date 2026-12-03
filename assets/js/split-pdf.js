/* ============================================================
   split-pdf.js —— PDF 按每页或页码范围拆分
   依赖：pdf-lib（PDFLib）、JSZip、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var state = { file: null, doc: null, pageCount: 0, busy: false };

  var drop = $('sp-drop');
  var input = $('sp-file');
  var work = $('sp-work');
  var startBtn = $('sp-start');
  var progress = $('sp-progress');
  var bar = $('sp-bar');
  var pct = $('sp-pct');
  var resultBox = $('sp-result');
  var errorBox = $('sp-error');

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

      $('sp-name').textContent = file.name;
      $('sp-meta').textContent = '共 ' + state.pageCount + ' 页 · ' + UI.fmtSize(file.size);

      drop.classList.add('hidden');
      work.classList.remove('hidden');
      progress.classList.add('hidden');
    }).catch(function (err) {
      showError('PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密或损坏'));
    });
  }

  function parseRanges(text, max) {
    var tokens = String(text || '').split(/[,，;；\s]+/).filter(Boolean);
    if (!tokens.length) throw new Error('请输入页码范围，例如 1-3, 5');

    return tokens.map(function (token) {
      var match = /^(\d+)\s*-\s*(\d+)$/.exec(token);
      var start, end;
      if (match) {
        start = Number(match[1]);
        end = Number(match[2]);
      } else if (/^\d+$/.test(token)) {
        start = end = Number(token);
      } else {
        throw new Error('无法识别范围「' + token + '」');
      }
      if (start < 1 || end < 1 || start > max || end > max) {
        throw new Error('范围「' + token + '」超出 1-' + max + ' 页');
      }
      if (start > end) {
        var tmp = start; start = end; end = tmp;
      }
      return { start: start, end: end };
    });
  }

  function buildChunks() {
    var mode = $('sp-mode').value;
    if (mode === 'every') {
      return Array.from({ length: state.pageCount }, function (_, i) {
        return { start: i + 1, end: i + 1 };
      });
    }
    return parseRanges($('sp-ranges').value, state.pageCount);
  }

  function chunkName(stem, chunk) {
    return chunk.start === chunk.end
      ? stem + '-p' + chunk.start + '.pdf'
      : stem + '-p' + chunk.start + '-' + chunk.end + '.pdf';
  }

  function start() {
    if (state.busy || !state.doc) return;
    if (!window.PDFLib) {
      showError('PDF 组件加载失败，请刷新页面或检查网络');
      return;
    }

    var chunks;
    try {
      chunks = buildChunks();
    } catch (err) {
      showError(err.message);
      return;
    }

    var stem = UI.baseName(state.file.name);
    state.busy = true;
    UI.setBusy(startBtn, true, '正在拆分…');
    clearError();
    resultBox.classList.add('hidden');
    progress.classList.remove('hidden');
    bar.style.width = '0%';
    pct.textContent = '0%';

    var entries = [];
    var total = chunks.length;
    var chain = Promise.resolve();

    chunks.forEach(function (chunk, index) {
      chain = chain.then(function () {
        var out = PDFLib.PDFDocument.create();
        var indices = [];
        for (var page = chunk.start; page <= chunk.end; page += 1) {
          indices.push(page - 1);
        }
        return out.copyPages(state.doc, indices).then(function (pages) {
          pages.forEach(function (page) { out.addPage(page); });
          return out.save();
        }).then(function (bytes) {
          entries.push({
            name: chunkName(stem, chunk),
            blob: new Blob([bytes], { type: 'application/pdf' })
          });
          var percent = Math.round((index + 1) / total * 100);
          bar.style.width = percent + '%';
          pct.textContent = percent + '%';
        });
      });
    });

    chain.then(function () {
      var btnId = 'sp-download';
      resultBox.innerHTML = '已生成 ' + entries.length + ' 个 PDF。' +
        ' <button type="button" class="btn btn-primary btn-sm" id="' + btnId + '">下载</button>';
      resultBox.classList.remove('hidden');

      $(btnId).addEventListener('click', function () {
        if (entries.length === 1) {
          UI.downloadBlob(entries[0].blob, entries[0].name);
        } else {
          UI.zipAndDownload(entries, stem + '-split.zip').catch(function (err) {
            showError(err.message || String(err));
          });
        }
      });
      UI.toast('拆分完成');
    }).catch(function (err) {
      showError('拆分失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      state.busy = false;
      UI.setBusy(startBtn, false);
      progress.classList.add('hidden');
    });
  }

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  $('sp-reset').addEventListener('click', resetAll);

  $('sp-mode').addEventListener('change', function () {
    var ranges = $('sp-mode').value === 'ranges';
    $('sp-ranges-field').classList.toggle('hidden', !ranges);
    $('sp-hint').textContent = ranges
      ? '多个范围用逗号分隔，例如：1-3, 5, 8-10。'
      : '每页生成一个 PDF，页数较多时会打包成 ZIP 下载。';
  });

  startBtn.addEventListener('click', start);

  if (!window.PDFLib) {
    showError('PDF 组件加载失败，请刷新页面或检查网络');
  }
})();
