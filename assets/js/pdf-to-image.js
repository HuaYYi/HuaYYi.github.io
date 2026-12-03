/* ============================================================
   pdf-to-image.js —— PDF 每页导出为 JPG / PNG
   依赖：pdf.js（pdfjsLib）、JSZip、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var state = {
    doc: null,
    file: null,
    pageCount: 0,
    busy: false,
    results: []
  };

  var drop = $('p2i-drop');
  var input = $('p2i-file');
  var work = $('p2i-work');
  var startBtn = $('p2i-start');
  var progress = $('p2i-progress');
  var bar = $('p2i-bar');
  var pct = $('p2i-pct');
  var resultBox = $('p2i-result');
  var errorBox = $('p2i-error');

  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  }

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
    state.doc = null;
    state.file = null;
    state.pageCount = 0;
    state.results = [];
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    progress.classList.add('hidden');
    resultBox.classList.add('hidden');
    clearError();
  }

  function loadFile(file) {
    if (state.busy) return;
    if (!file) return;
    if (!/pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      showError('请选择 PDF 文件');
      return;
    }
    clearError();
    resultBox.classList.add('hidden');

    UI.readBuffer(file).then(function (buffer) {
      return pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
    }).then(function (doc) {
      state.doc = doc;
      state.file = file;
      state.pageCount = doc.numPages;

      $('p2i-name').textContent = file.name;
      $('p2i-meta').textContent = '共 ' + doc.numPages + ' 页 · ' + UI.fmtSize(file.size);

      drop.classList.add('hidden');
      work.classList.remove('hidden');
      progress.classList.add('hidden');
    }).catch(function (err) {
      showError('PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密或损坏'));
    });
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error('图片生成失败'));
      }, type, quality);
    });
  }

  function updateFormatFields() {
    var isJpeg = $('p2i-format').value === 'jpeg';
    $('p2i-quality-field').classList.toggle('hidden', !isJpeg);
  }

  function start() {
    if (state.busy || !state.doc) return;

    var format = $('p2i-format').value;
    var mime = format === 'png' ? 'image/png' : 'image/jpeg';
    var ext = format === 'png' ? 'png' : 'jpg';
    var quality = Number($('p2i-quality').value) || 0.92;
    var scale = (Number($('p2i-dpi').value) || 150) / 72;
    var stem = UI.baseName(state.file.name);

    state.busy = true;
    state.results = [];
    UI.setBusy(startBtn, true, '正在转换…');
    clearError();
    resultBox.classList.add('hidden');
    progress.classList.remove('hidden');
    bar.style.width = '0%';
    pct.textContent = '0%';

    var chain = Promise.resolve();
    for (var pageNo = 1; pageNo <= state.pageCount; pageNo += 1) {
      chain = chain.then(function (no) {
        return function () {
          return state.doc.getPage(no).then(function (page) {
            var viewport = page.getViewport({ scale: scale });
            var canvas = document.createElement('canvas');
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            var ctx = canvas.getContext('2d');
            if (format === 'jpeg') {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
            }
            return page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function () {
              return canvasToBlob(canvas, mime, quality);
            }).then(function (blob) {
              state.results.push({
                name: stem + '-p' + no + '.' + ext,
                blob: blob
              });
              var percent = Math.round(no / state.pageCount * 100);
              bar.style.width = percent + '%';
              pct.textContent = percent + '%';
            });
          });
        };
      }(pageNo));
    }

    chain.then(function () {
      var total = state.results.length;
      resultBox.innerHTML = '已生成 ' + total + ' 张 ' + ext.toUpperCase() +
        ' 图片。 <button type="button" class="btn btn-primary btn-sm" id="p2i-download">下载</button>';
      resultBox.classList.remove('hidden');

      var btn = $('p2i-download');
      btn.addEventListener('click', function () {
        if (state.results.length === 1) {
          UI.downloadBlob(state.results[0].blob, state.results[0].name);
        } else {
          UI.zipAndDownload(state.results, stem + '-images.zip').catch(function (err) {
            showError(err.message || String(err));
          });
        }
      });
    }).catch(function (err) {
      showError('转换失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      state.busy = false;
      UI.setBusy(startBtn, false);
      progress.classList.add('hidden');
    });
  }

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  $('p2i-reset').addEventListener('click', resetAll);
  $('p2i-format').addEventListener('change', updateFormatFields);
  startBtn.addEventListener('click', start);

  if (!window.pdfjsLib) {
    showError('PDF 组件加载失败，请刷新页面或检查网络');
  }
})();
