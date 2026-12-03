/* ============================================================
   organize-pdf.js —— 拖动排序 / 删除页面后重新生成 PDF
   依赖：pdf.js（缩略图）、pdf-lib（生成）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var state = {
    file: null,
    buffer: null,
    pageCount: 0,
    thumbnails: [],
    order: [],
    busy: false
  };

  var drop = $('og-drop');
  var input = $('og-file');
  var work = $('og-work');
  var grid = $('og-grid');
  var startBtn = $('og-start');
  var progress = $('og-progress');
  var bar = $('og-bar');
  var pct = $('og-pct');
  var resultBox = $('og-result');
  var errorBox = $('og-error');
  var dragPos = -1;

  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  }

  /* 中文等 CJK PDF 常使用内嵌 CID 字体，需要 CMap 才能正确显示字形。 */
  var CMAP_BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/';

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
    state.buffer = null;
    state.pageCount = 0;
    state.thumbnails = [];
    state.order = [];
    grid.innerHTML = '';
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    progress.classList.add('hidden');
    resultBox.classList.add('hidden');
    clearError();
  }

  function renderGrid() {
    grid.innerHTML = state.order.map(function (pageIndex, pos) {
      return '<div class="thumb-card" draggable="true" data-pos="' + pos + '">' +
        '<img src="' + state.thumbnails[pageIndex] + '" alt="第 ' + (pageIndex + 1) + ' 页">' +
        '<span class="tc-index">' + (pageIndex + 1) + '</span>' +
        '<button type="button" class="tc-remove" data-remove title="删除此页">✕</button>' +
      '</div>';
    }).join('');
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
      state.buffer = buffer.slice(0);
      return pdfjsLib.getDocument({
        data: new Uint8Array(buffer),
        cMapUrl: CMAP_BASE,
        cMapPacked: true
      }).promise;
    }).then(function (doc) {
      state.file = file;
      state.pageCount = doc.numPages;
      state.thumbnails = new Array(doc.numPages);
      state.order = Array.from({ length: doc.numPages }, function (_, i) { return i; });

      $('og-name').textContent = file.name;
      $('og-meta').textContent = '共 ' + doc.numPages + ' 页 · ' + UI.fmtSize(file.size);

      drop.classList.add('hidden');
      work.classList.remove('hidden');
      resultBox.classList.add('hidden');
      grid.innerHTML = '<div class="empty">正在生成缩略图…</div>';

      var chain = Promise.resolve();
      for (var i = 1; i <= doc.numPages; i += 1) {
        chain = chain.then(function (no) {
          return function () {
            return doc.getPage(no).then(function (page) {
              var base = page.getViewport({ scale: 1 });
              var scale = 160 / base.width;
              var viewport = page.getViewport({ scale: scale });
              var canvas = document.createElement('canvas');
              canvas.width = Math.ceil(viewport.width);
              canvas.height = Math.ceil(viewport.height);
              var ctx = canvas.getContext('2d');
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              return page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function () {
                state.thumbnails[no - 1] = canvas.toDataURL('image/jpeg', 0.7);
                if (no === doc.numPages) renderGrid();
              });
            });
          };
        }(i));
      }
    }).catch(function (err) {
      showError('PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密或损坏'));
    });
  }

  function movePage(from, to) {
    if (from === to || from < 0 || to < 0 || from >= state.order.length || to >= state.order.length) return;
    var page = state.order.splice(from, 1)[0];
    state.order.splice(to, 0, page);
    renderGrid();
  }

  function start() {
    if (state.busy || !state.order.length) return;
    if (!window.PDFLib) {
      showError('PDF 组件加载失败，请刷新页面或检查网络');
      return;
    }

    state.busy = true;
    UI.setBusy(startBtn, true, '正在生成…');
    clearError();
    resultBox.classList.add('hidden');
    progress.classList.remove('hidden');
    bar.style.width = '40%';
    pct.textContent = '40%';

    PDFLib.PDFDocument.load(state.buffer).then(function (src) {
      var out = PDFLib.PDFDocument.create();
      return out.copyPages(src, state.order).then(function (pages) {
        pages.forEach(function (page) { out.addPage(page); });
        bar.style.width = '80%';
        pct.textContent = '80%';
        return out.save();
      });
    }).then(function (bytes) {
      var blob = new Blob([bytes], { type: 'application/pdf' });
      var stem = UI.baseName(state.file.name);
      resultBox.innerHTML = '新 PDF 已生成（' + state.order.length + ' 页，' + UI.fmtSize(blob.size) +
        '）。 <button type="button" class="btn btn-primary btn-sm" id="og-download">下载 PDF</button>';
      resultBox.classList.remove('hidden');
      $('og-download').addEventListener('click', function () {
        UI.downloadBlob(blob, stem + '-organized.pdf');
      });
      UI.toast('PDF 已生成');
    }).catch(function (err) {
      showError('生成失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      state.busy = false;
      UI.setBusy(startBtn, false);
      progress.classList.add('hidden');
    });
  }

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  $('og-reset').addEventListener('click', resetAll);
  $('og-restore').addEventListener('click', function () {
    state.order = Array.from({ length: state.pageCount }, function (_, i) { return i; });
    renderGrid();
  });

  grid.addEventListener('click', function (e) {
    var card = e.target.closest ? e.target.closest('.thumb-card') : null;
    if (!card) return;
    var pos = Number(card.getAttribute('data-pos'));
    if (e.target.hasAttribute('data-remove')) {
      state.order.splice(pos, 1);
      if (!state.order.length) {
        showError('至少保留一页');
        state.order = Array.from({ length: state.pageCount }, function (_, i) { return i; });
      }
      renderGrid();
    }
  });

  grid.addEventListener('dragstart', function (e) {
    var card = e.target.closest ? e.target.closest('.thumb-card') : null;
    if (!card) return;
    dragPos = Number(card.getAttribute('data-pos'));
    card.classList.add('dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(dragPos));
    }
  });

  grid.addEventListener('dragover', function (e) {
    var card = e.target.closest ? e.target.closest('.thumb-card') : null;
    if (!card) return;
    e.preventDefault();
    var cards = grid.querySelectorAll('.thumb-card');
    for (var i = 0; i < cards.length; i += 1) cards[i].classList.remove('drop-target');
    card.classList.add('drop-target');
  });

  grid.addEventListener('drop', function (e) {
    var card = e.target.closest ? e.target.closest('.thumb-card') : null;
    if (!card) return;
    e.preventDefault();
    var to = Number(card.getAttribute('data-pos'));
    movePage(dragPos, to);
    dragPos = -1;
  });

  grid.addEventListener('dragend', function () {
    var cards = grid.querySelectorAll('.thumb-card');
    for (var i = 0; i < cards.length; i += 1) {
      cards[i].classList.remove('dragging', 'drop-target');
    }
    dragPos = -1;
  });

  startBtn.addEventListener('click', start);

  if (!window.pdfjsLib || !window.PDFLib) {
    showError('PDF 组件加载失败，请刷新页面或检查网络');
  }
})();
