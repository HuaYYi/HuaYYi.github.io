/* ============================================================
   pdf-crop.js —— 交互选框与真实 PDF 页面裁剪
   依赖：pdf.js（预览）、pdf-lib（嵌入与裁切）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;
  var MM = 72 / 25.4;
  var MIN_SIZE = 10;
  var CMAP_BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/';

  var state = {
    file: null,
    buffer: null,
    pdfDoc: null,
    pageCount: 0,
    current: 1,
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    view: null,
    busy: false,
    loadToken: 0,
    renderToken: 0
  };

  var drop = $('cr-drop');
  var input = $('cr-file');
  var work = $('cr-work');
  var stage = $('cr-stage');
  var canvas = $('cr-canvas');
  var preview = $('cr-preview');
  var layer = $('cr-layer');
  var rect = $('cr-rect');
  var pageInput = $('cr-page');
  var startBtn = $('cr-start');
  var progress = $('cr-progress');
  var bar = $('cr-bar');
  var pct = $('cr-pct');
  var resultBox = $('cr-result');
  var errorBox = $('cr-error');
  var drag = null;
  var resizeTimer = null;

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

  function clearResult() {
    resultBox.classList.add('hidden');
    resultBox.textContent = '';
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function setProgress(value) {
    bar.style.width = value + '%';
    pct.textContent = value + '%';
  }

  function formatNumber(value) {
    return String(Math.round(value * 10) / 10);
  }

  function syncInputs() {
    $('cr-top').value = formatNumber(state.margins.top);
    $('cr-right').value = formatNumber(state.margins.right);
    $('cr-bottom').value = formatNumber(state.margins.bottom);
    $('cr-left').value = formatNumber(state.margins.left);
  }

  function readMargins() {
    var result = {};
    ['top', 'right', 'bottom', 'left'].forEach(function (name) {
      var raw = $('cr-' + name).value.replace(/^\s+|\s+$/g, '');
      var value = Number(raw);
      if (!raw || !isFinite(value) || value < 0) {
        throw new Error('四边边距必须是大于或等于 0 的数字');
      }
      result[name] = value;
    });
    return result;
  }

  function validateMargins(margins, displayW, displayH, pageNo) {
    var width = displayW - (margins.left + margins.right) * MM;
    var height = displayH - (margins.top + margins.bottom) * MM;
    if (width < MIN_SIZE || height < MIN_SIZE) {
      throw new Error('第 ' + pageNo + ' 页裁剪后的宽和高均需至少 3.5 毫米，请减小边距');
    }
    return { width: width, height: height };
  }

  function normalizedRotation(page) {
    var angle = page.getRotation().angle;
    return ((Math.round(angle / 90) * 90) % 360 + 360) % 360;
  }

  function updateCropRect() {
    if (!state.view) {
      layer.classList.add('hidden');
      return;
    }
    var view = state.view;
    var left = state.margins.left * MM * view.scale;
    var right = state.margins.right * MM * view.scale;
    var top = state.margins.top * MM * view.scale;
    var bottom = state.margins.bottom * MM * view.scale;
    var width = view.cssWidth - left - right;
    var height = view.cssHeight - top - bottom;
    if (width <= 0 || height <= 0) {
      layer.classList.add('hidden');
      return;
    }

    layer.classList.remove('hidden');
    rect.style.left = left + 'px';
    rect.style.top = top + 'px';
    rect.style.width = width + 'px';
    rect.style.height = height + 'px';

    var shadeTop = $('cr-shade-top');
    shadeTop.style.left = '0';
    shadeTop.style.right = '0';
    shadeTop.style.top = '0';
    shadeTop.style.height = top + 'px';
    var shadeBottom = $('cr-shade-bottom');
    shadeBottom.style.left = '0';
    shadeBottom.style.right = '0';
    shadeBottom.style.bottom = '0';
    shadeBottom.style.height = bottom + 'px';
    var shadeLeft = $('cr-shade-left');
    shadeLeft.style.left = '0';
    shadeLeft.style.top = top + 'px';
    shadeLeft.style.width = left + 'px';
    shadeLeft.style.height = height + 'px';
    var shadeRight = $('cr-shade-right');
    shadeRight.style.right = '0';
    shadeRight.style.top = top + 'px';
    shadeRight.style.width = right + 'px';
    shadeRight.style.height = height + 'px';

    var cropW = view.widthPt - (state.margins.left + state.margins.right) * MM;
    var cropH = view.heightPt - (state.margins.top + state.margins.bottom) * MM;
    $('cr-preview-info').textContent = '当前页面 ' + formatNumber(view.widthPt / MM) + ' × ' +
      formatNumber(view.heightPt / MM) + ' 毫米，保留区域约 ' + formatNumber(cropW / MM) + ' × ' +
      formatNumber(cropH / MM) + ' 毫米';
  }

  function resetAll() {
    if (state.busy) return;
    state.loadToken += 1;
    state.renderToken += 1;
    if (state.pdfDoc) state.pdfDoc.destroy();
    state.file = null;
    state.buffer = null;
    state.pdfDoc = null;
    state.pageCount = 0;
    state.current = 1;
    state.view = null;
    state.margins = { top: 10, right: 10, bottom: 10, left: 10 };
    layer.classList.add('hidden');
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    progress.classList.add('hidden');
    clearResult();
    clearError();
    syncInputs();
  }

  function updatePageControls() {
    pageInput.value = String(state.current);
    pageInput.max = String(state.pageCount);
    $('cr-page-count').textContent = String(state.pageCount);
    $('cr-prev').disabled = state.current <= 1;
    $('cr-next').disabled = state.current >= state.pageCount;
  }

  function renderPage() {
    if (!state.pdfDoc) return Promise.resolve();
    var doc = state.pdfDoc;
    var pageNo = state.current;
    var token = ++state.renderToken;
    var renderCanvas = document.createElement('canvas');
    var viewport;
    var base;
    var fit;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    layer.classList.add('hidden');
    $('cr-preview-info').textContent = '正在渲染第 ' + pageNo + ' 页…';

    return doc.getPage(pageNo).then(function (page) {
      if (token !== state.renderToken) return null;
      base = page.getViewport({ scale: 1 });
      var available = Math.max(140, preview.clientWidth - 36);
      fit = Math.min(available / base.width, 560 / base.height, 2);
      if (!isFinite(fit) || fit <= 0) fit = 1;
      viewport = page.getViewport({ scale: fit });
      renderCanvas.width = Math.max(1, Math.floor(viewport.width * dpr));
      renderCanvas.height = Math.max(1, Math.floor(viewport.height * dpr));
      var ctx = renderCanvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, renderCanvas.width, renderCanvas.height);
      stage.style.width = viewport.width + 'px';
      stage.style.height = viewport.height + 'px';
      return page.render({
        canvasContext: ctx,
        viewport: viewport,
        transform: dpr === 1 ? null : [dpr, 0, 0, dpr, 0, 0]
      }).promise;
    }).then(function () {
      if (token !== state.renderToken || !viewport) return;
      canvas.width = renderCanvas.width;
      canvas.height = renderCanvas.height;
      canvas.style.width = viewport.width + 'px';
      canvas.style.height = viewport.height + 'px';
      canvas.getContext('2d').drawImage(renderCanvas, 0, 0);
      state.view = {
        widthPt: base.width,
        heightPt: base.height,
        cssWidth: viewport.width,
        cssHeight: viewport.height,
        scale: fit
      };
      updatePageControls();
      try {
        validateMargins(state.margins, base.width, base.height, pageNo);
        clearError();
        updateCropRect();
      } catch (err) {
        layer.classList.add('hidden');
        showError(err.message);
        $('cr-preview-info').textContent = '当前边距超出此页可裁剪范围';
      }
    }).catch(function (err) {
      if (token === state.renderToken) {
        showError('页面预览失败：' + (err && err.message ? err.message : String(err)));
        $('cr-preview-info').textContent = '页面预览失败';
      }
    });
  }

  function loadFile(file) {
    if (state.busy || !file) return;
    if (!/pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      showError('请选择 PDF 文件');
      return;
    }
    if (!window.pdfjsLib) {
      showError('PDF 预览组件加载失败，请刷新页面或检查网络');
      return;
    }
    var token = ++state.loadToken;
    clearError();
    clearResult();

    UI.readBuffer(file).then(function (buffer) {
      if (token !== state.loadToken) throw new Error('文件选择已更改');
      state.buffer = buffer;
      return pdfjsLib.getDocument({
        data: new Uint8Array(buffer.slice(0)),
        cMapUrl: CMAP_BASE,
        cMapPacked: true
      }).promise;
    }).then(function (doc) {
      if (token !== state.loadToken) {
        doc.destroy();
        return;
      }
      if (state.pdfDoc) state.pdfDoc.destroy();
      state.pdfDoc = doc;
      state.file = file;
      state.pageCount = doc.numPages;
      state.current = 1;
      state.view = null;
      $('cr-name').textContent = file.name;
      $('cr-meta').textContent = '共 ' + doc.numPages + ' 页 · ' + UI.fmtSize(file.size);
      drop.classList.add('hidden');
      work.classList.remove('hidden');
      progress.classList.add('hidden');
      updatePageControls();
      renderPage();
    }).catch(function (err) {
      if (token !== state.loadToken) return;
      showError('PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密或损坏'));
    });
  }

  function goToPage(pageNo) {
    if (state.busy || !state.pdfDoc) return;
    state.current = clamp(Math.round(Number(pageNo) || 1), 1, state.pageCount);
    updatePageControls();
    renderPage();
  }

  function parsePages(text, max) {
    var tokens = String(text || '').split(/[,，;；\s]+/).filter(Boolean);
    if (!tokens.length) throw new Error('请输入页码，例如 1-3, 5');
    var result = [];
    var seen = {};
    tokens.forEach(function (token) {
      var match = /^(\d+)\s*-\s*(\d+)$/.exec(token);
      var start;
      var end;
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

  function drawCroppedPage(out, srcPage, margins, pageNo) {
    var box = srcPage.getCropBox();
    var rotation = normalizedRotation(srcPage);
    var swapped = rotation === 90 || rotation === 270;
    var displayW = swapped ? box.height : box.width;
    var displayH = swapped ? box.width : box.height;
    var crop = validateMargins(margins, displayW, displayH, pageNo);
    var left = margins.left * MM;
    var bottom = margins.bottom * MM;
    var boundingBox = [box.x, box.y, box.x + box.width, box.y + box.height];

    return out.embedPage(srcPage, boundingBox).then(function (embedded) {
      var page = out.addPage([crop.width, crop.height]);
      var x;
      var y;
      if (rotation === 90) {
        x = -left;
        y = box.width - bottom;
      } else if (rotation === 180) {
        x = box.width - left;
        y = box.height - bottom;
      } else if (rotation === 270) {
        x = box.height - left;
        y = -bottom;
      } else {
        x = -left;
        y = -bottom;
      }

      page.pushOperators(
        PDFLib.pushGraphicsState(),
        PDFLib.rectangle(0, 0, crop.width, crop.height),
        PDFLib.clip(),
        PDFLib.endPath()
      );
      page.drawPage(embedded, {
        x: x,
        y: y,
        width: box.width,
        height: box.height,
        rotate: PDFLib.degrees(-rotation)
      });
      page.pushOperators(PDFLib.popGraphicsState());
    });
  }

  function start() {
    if (state.busy || !state.buffer) return;
    if (!window.PDFLib) {
      showError('PDF 生成组件加载失败，请刷新页面或检查网络');
      return;
    }

    var margins;
    var pages;
    try {
      margins = readMargins();
      if ($('cr-scope').value === 'current') {
        pages = [state.current];
      } else if ($('cr-scope').value === 'all') {
        pages = [];
        for (var i = 1; i <= state.pageCount; i += 1) pages.push(i);
      } else {
        pages = parsePages($('cr-pages').value, state.pageCount);
      }
      if (state.view && pages.indexOf(state.current) !== -1) {
        validateMargins(margins, state.view.widthPt, state.view.heightPt, state.current);
      }
    } catch (err) {
      showError(err.message);
      return;
    }

    var selected = {};
    pages.forEach(function (pageNo) { selected[pageNo] = true; });
    state.busy = true;
    UI.setBusy(startBtn, true, '正在裁剪…');
    clearError();
    clearResult();
    progress.classList.remove('hidden');
    setProgress(0);

    var src;
    var out;
    PDFLib.PDFDocument.load(state.buffer.slice(0)).then(function (loaded) {
      src = loaded;
      return PDFLib.PDFDocument.create();
    }).then(function (created) {
      out = created;
      var chain = Promise.resolve();
      var _loop = function (pageNo) {
        chain = chain.then(function () {
          if (selected[pageNo]) {
            return drawCroppedPage(out, src.getPage(pageNo - 1), margins, pageNo);
          }
          return out.copyPages(src, [pageNo - 1]).then(function (copied) {
            out.addPage(copied[0]);
          });
        }).then(function () {
          setProgress(Math.round(pageNo / state.pageCount * 88));
        });
      };
      for (var pageNo = 1; pageNo <= state.pageCount; pageNo += 1) _loop(pageNo);
      return chain;
    }).then(function () {
      setProgress(94);
      return out.save();
    }).then(function (bytes) {
      setProgress(100);
      var blob = new Blob([bytes], { type: 'application/pdf' });
      var stem = UI.baseName(state.file.name);
      resultBox.innerHTML = '已生成 ' + state.pageCount + ' 页 PDF，其中裁剪 ' + pages.length + ' 页（' +
        UI.fmtSize(blob.size) + '）。 <button type="button" class="btn btn-primary btn-sm" id="cr-download">下载 PDF</button>';
      resultBox.classList.remove('hidden');
      $('cr-download').addEventListener('click', function () {
        UI.downloadBlob(blob, stem + '-cropped.pdf');
      });
      UI.toast('页面裁剪完成');
    }).catch(function (err) {
      showError('裁剪失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      state.busy = false;
      UI.setBusy(startBtn, false);
      progress.classList.add('hidden');
    });
  }

  function applyNumericMargins() {
    if (state.busy) return;
    try {
      var margins = readMargins();
      if (state.view) validateMargins(margins, state.view.widthPt, state.view.heightPt, state.current);
      state.margins = margins;
      clearError();
      clearResult();
      updateCropRect();
    } catch (err) {
      showError(err.message);
    }
  }

  rect.addEventListener('pointerdown', function (e) {
    if (state.busy || !state.view) return;
    e.preventDefault();
    var view = state.view;
    var left = state.margins.left * MM * view.scale;
    var right = state.margins.right * MM * view.scale;
    var top = state.margins.top * MM * view.scale;
    var bottom = state.margins.bottom * MM * view.scale;
    drag = {
      id: e.pointerId,
      mode: e.target.getAttribute('data-handle') || 'move',
      x: e.clientX,
      y: e.clientY,
      left: left,
      right: right,
      top: top,
      bottom: bottom,
      width: view.cssWidth - left - right,
      height: view.cssHeight - top - bottom
    };
    rect.setPointerCapture(e.pointerId);
    clearResult();
  });

  rect.addEventListener('pointermove', function (e) {
    if (!drag || drag.id !== e.pointerId || !state.view) return;
    var view = state.view;
    var dx = e.clientX - drag.x;
    var dy = e.clientY - drag.y;
    var min = MIN_SIZE * view.scale;
    var left = drag.left;
    var right = drag.right;
    var top = drag.top;
    var bottom = drag.bottom;
    var mode = drag.mode;

    if (mode === 'move') {
      left = clamp(drag.left + dx, 0, view.cssWidth - drag.width);
      top = clamp(drag.top + dy, 0, view.cssHeight - drag.height);
      right = view.cssWidth - left - drag.width;
      bottom = view.cssHeight - top - drag.height;
    } else {
      if (mode.indexOf('w') !== -1) left = clamp(drag.left + dx, 0, view.cssWidth - drag.right - min);
      if (mode.indexOf('e') !== -1) right = clamp(drag.right - dx, 0, view.cssWidth - drag.left - min);
      if (mode.indexOf('n') !== -1) top = clamp(drag.top + dy, 0, view.cssHeight - drag.bottom - min);
      if (mode.indexOf('s') !== -1) bottom = clamp(drag.bottom - dy, 0, view.cssHeight - drag.top - min);
    }

    state.margins = {
      left: left / (MM * view.scale),
      right: right / (MM * view.scale),
      top: top / (MM * view.scale),
      bottom: bottom / (MM * view.scale)
    };
    syncInputs();
    clearError();
    updateCropRect();
  });

  function endDrag(e) {
    if (drag && drag.id === e.pointerId) drag = null;
  }
  rect.addEventListener('pointerup', endDrag);
  rect.addEventListener('pointercancel', endDrag);

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  $('cr-reset').addEventListener('click', resetAll);
  $('cr-prev').addEventListener('click', function () { goToPage(state.current - 1); });
  $('cr-next').addEventListener('click', function () { goToPage(state.current + 1); });
  pageInput.addEventListener('change', function () { goToPage(pageInput.value); });
  ['top', 'right', 'bottom', 'left'].forEach(function (name) {
    $('cr-' + name).addEventListener('input', applyNumericMargins);
  });
  $('cr-clear').addEventListener('click', function () {
    if (state.busy) return;
    state.margins = { top: 0, right: 0, bottom: 0, left: 0 };
    syncInputs();
    clearError();
    clearResult();
    updateCropRect();
  });
  $('cr-scope').addEventListener('change', function () {
    $('cr-pages-field').classList.toggle('hidden', $('cr-scope').value !== 'range');
    clearResult();
  });
  startBtn.addEventListener('click', start);
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (state.pdfDoc && !state.busy) renderPage();
    }, 180);
  });

  syncInputs();
  if (!window.pdfjsLib || !window.PDFLib) {
    showError('PDF 组件加载失败，请刷新页面或检查网络');
  }
})();
