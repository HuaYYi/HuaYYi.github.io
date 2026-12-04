/* ============================================================
   pdf-sign.js —— PDF 签名 / 印章定位与嵌入
   依赖：pdf.js（预览）、pdf-lib（导出）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;
  var CMAP_BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/';

  var state = {
    file: null,
    buffer: null,
    pdfDoc: null,
    pageCount: 0,
    current: 1,
    signature: null,
    placement: { x: 0.5, y: 0.62, width: 0.28, rotation: 0, opacity: 0.9 },
    busy: false,
    loadToken: 0,
    renderToken: 0
  };

  var drop = $('ps-drop');
  var input = $('ps-file');
  var work = $('ps-work');
  var imageDrop = $('ps-image-drop');
  var imageInput = $('ps-image-file');
  var object = $('ps-object');
  var overlay = $('ps-overlay');
  var handle = $('ps-handle');
  var stage = $('ps-stage');
  var canvas = $('ps-canvas');
  var preview = $('ps-preview');
  var pageInput = $('ps-page');
  var startBtn = $('ps-start');
  var progress = $('ps-progress');
  var bar = $('ps-bar');
  var pct = $('ps-pct');
  var resultBox = $('ps-result');
  var errorBox = $('ps-error');
  var dragMove = null;
  var dragResize = null;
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
    state.signature = null;
    state.placement = { x: 0.5, y: 0.62, width: 0.28, rotation: 0, opacity: 0.9 };
    $('ps-image-thumb').classList.add('hidden');
    $('ps-image-thumb').removeAttribute('src');
    $('ps-image-name').textContent = '选择一张 PNG 或 JPG 图片';
    object.classList.add('hidden');
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    progress.classList.add('hidden');
    clearResult();
    clearError();
    $('ps-size').value = '28';
    $('ps-rotate').value = '0';
    $('ps-opacity').value = '0.9';
    updateLabels();
  }

  function updateLabels() {
    $('ps-size-label').textContent = '占页宽 ' + $('ps-size').value + '%';
    $('ps-rotate-label').textContent = $('ps-rotate').value + '°';
    $('ps-opacity-label').textContent = Math.round(Number($('ps-opacity').value) * 100) + '%';
  }

  function updateOverlay() {
    if (!state.signature || !stage.clientWidth || !stage.clientHeight) {
      object.classList.add('hidden');
      return;
    }
    object.classList.remove('hidden');
    object.style.left = (state.placement.x * 100) + '%';
    object.style.top = (state.placement.y * 100) + '%';
    object.style.width = (state.placement.width * stage.clientWidth) + 'px';
    object.style.transform = 'translate(-50%, -50%) rotate(' + state.placement.rotation + 'deg)';
    overlay.style.opacity = String(state.placement.opacity);
  }

  function updatePageControls() {
    pageInput.value = String(state.current);
    pageInput.max = String(state.pageCount);
    $('ps-page-count').textContent = String(state.pageCount);
    $('ps-prev').disabled = state.current <= 1;
    $('ps-next').disabled = state.current >= state.pageCount;
  }

  function renderPage() {
    if (!state.pdfDoc) return Promise.resolve();
    var doc = state.pdfDoc;
    var pageNo = state.current;
    var token = ++state.renderToken;
    var renderCanvas = document.createElement('canvas');
    var viewport;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    object.classList.add('hidden');
    $('ps-preview-note').textContent = '正在渲染第 ' + pageNo + ' 页…';

    return doc.getPage(pageNo).then(function (page) {
      if (token !== state.renderToken) return null;
      var base = page.getViewport({ scale: 1 });
      var available = Math.max(140, preview.clientWidth - 36);
      var fit = Math.min(available / base.width, 560 / base.height, 2);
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
      updatePageControls();
      updateOverlay();
      $('ps-preview-note').textContent = '拖动图片调整位置，拖动右下角圆点调整大小';
    }).catch(function (err) {
      if (token === state.renderToken) {
        showError('页面预览失败：' + (err && err.message ? err.message : String(err)));
        $('ps-preview-note').textContent = '页面预览失败';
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
      $('ps-name').textContent = file.name;
      $('ps-meta').textContent = '共 ' + doc.numPages + ' 页 · ' + UI.fmtSize(file.size);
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

  function loadSignature(file) {
    if (state.busy || !file) return;
    var isPng = file.type === 'image/png' || /\.png$/i.test(file.name);
    var isJpg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name);
    if (!isPng && !isJpg) {
      showError('请选择 PNG 或 JPG 签名图片');
      return;
    }
    clearError();
    clearResult();
    var dataUrl;
    UI.readDataUrl(file).then(function (url) {
      dataUrl = url;
      return UI.loadImage(url);
    }).then(function (img) {
      if (!img.naturalWidth || !img.naturalHeight) throw new Error('图片尺寸无效');
      state.signature = {
        name: file.name,
        dataUrl: dataUrl,
        type: isPng ? 'png' : 'jpg',
        width: img.naturalWidth,
        height: img.naturalHeight
      };
      $('ps-image-thumb').src = dataUrl;
      $('ps-image-thumb').classList.remove('hidden');
      $('ps-image-name').textContent = file.name + '（' + img.naturalWidth + ' × ' + img.naturalHeight + '）';
      overlay.src = dataUrl;
      updateOverlay();
      UI.toast('签名图片已添加');
    }).catch(function (err) {
      showError('图片打开失败：' + (err && err.message ? err.message : String(err)));
    });
  }

  function goToPage(pageNo) {
    if (state.busy || !state.pdfDoc) return;
    var next = clamp(Math.round(Number(pageNo) || 1), 1, state.pageCount);
    state.current = next;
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

  function normalizedRotation(page) {
    var angle = page.getRotation().angle;
    return ((Math.round(angle / 90) * 90) % 360 + 360) % 360;
  }

  function drawSignature(page, image, signature, placement) {
    var box = page.getCropBox();
    var rotation = normalizedRotation(page);
    var swapped = rotation === 90 || rotation === 270;
    var displayW = swapped ? box.height : box.width;
    var displayH = swapped ? box.width : box.height;
    var centerX = placement.x * displayW;
    var centerY = placement.y * displayH;
    var cx;
    var cy;

    if (rotation === 90) {
      cx = box.x + centerY;
      cy = box.y + centerX;
    } else if (rotation === 180) {
      cx = box.x + box.width - centerX;
      cy = box.y + centerY;
    } else if (rotation === 270) {
      cx = box.x + box.width - centerY;
      cy = box.y + box.height - centerX;
    } else {
      cx = box.x + centerX;
      cy = box.y + box.height - centerY;
    }

    var width = placement.width * displayW;
    var height = width * signature.height / signature.width;
    var angle = rotation - placement.rotation;
    var rad = angle * Math.PI / 180;
    var cos = Math.cos(rad);
    var sin = Math.sin(rad);
    var x = cx - (width / 2 * cos - height / 2 * sin);
    var y = cy - (width / 2 * sin + height / 2 * cos);

    page.drawImage(image, {
      x: x,
      y: y,
      width: width,
      height: height,
      rotate: PDFLib.degrees(angle),
      opacity: placement.opacity
    });
  }

  function start() {
    if (state.busy || !state.buffer) return;
    if (!window.PDFLib) {
      showError('PDF 生成组件加载失败，请刷新页面或检查网络');
      return;
    }
    if (!state.signature) {
      showError('请先选择签名或印章图片');
      return;
    }

    var pages;
    try {
      if ($('ps-scope').value === 'current') {
        pages = [state.current];
      } else if ($('ps-scope').value === 'all') {
        pages = [];
        for (var i = 1; i <= state.pageCount; i += 1) pages.push(i);
      } else {
        pages = parsePages($('ps-pages').value, state.pageCount);
      }
    } catch (err) {
      showError(err.message);
      return;
    }

    var signature = state.signature;
    var placement = {
      x: state.placement.x,
      y: state.placement.y,
      width: state.placement.width,
      rotation: state.placement.rotation,
      opacity: state.placement.opacity
    };
    state.busy = true;
    UI.setBusy(startBtn, true, '正在生成…');
    clearError();
    clearResult();
    progress.classList.remove('hidden');
    setProgress(0);

    var doc;
    PDFLib.PDFDocument.load(state.buffer.slice(0)).then(function (loaded) {
      doc = loaded;
      return signature.type === 'png' ? doc.embedPng(signature.dataUrl) : doc.embedJpg(signature.dataUrl);
    }).then(function (image) {
      var chain = Promise.resolve();
      pages.forEach(function (pageNo, index) {
        chain = chain.then(function () {
          drawSignature(doc.getPage(pageNo - 1), image, signature, placement);
          setProgress(Math.round((index + 1) / pages.length * 85));
        });
      });
      return chain;
    }).then(function () {
      setProgress(92);
      return doc.save();
    }).then(function (bytes) {
      setProgress(100);
      var blob = new Blob([bytes], { type: 'application/pdf' });
      var stem = UI.baseName(state.file.name);
      resultBox.innerHTML = '已为 ' + pages.length + ' 页添加签名（' + UI.fmtSize(blob.size) +
        '）。 <button type="button" class="btn btn-primary btn-sm" id="ps-download">下载 PDF</button>';
      resultBox.classList.remove('hidden');
      $('ps-download').addEventListener('click', function () {
        UI.downloadBlob(blob, stem + '-signed.pdf');
      });
      UI.toast('签名 PDF 已生成');
    }).catch(function (err) {
      showError('签名添加失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      state.busy = false;
      UI.setBusy(startBtn, false);
      progress.classList.add('hidden');
    });
  }

  object.addEventListener('pointerdown', function (e) {
    if (state.busy || !state.signature || e.target === handle) return;
    e.preventDefault();
    dragMove = { id: e.pointerId };
    object.setPointerCapture(e.pointerId);
    clearResult();
  });
  object.addEventListener('pointermove', function (e) {
    if (!dragMove || dragMove.id !== e.pointerId) return;
    var rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    state.placement.x = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    state.placement.y = clamp((e.clientY - rect.top) / rect.height, 0, 1);
    updateOverlay();
  });
  function endMove(e) {
    if (dragMove && dragMove.id === e.pointerId) dragMove = null;
  }
  object.addEventListener('pointerup', endMove);
  object.addEventListener('pointercancel', endMove);

  handle.addEventListener('pointerdown', function (e) {
    if (state.busy || !state.signature) return;
    e.preventDefault();
    e.stopPropagation();
    dragResize = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      width: state.placement.width,
      angle: state.placement.rotation * Math.PI / 180
    };
    handle.setPointerCapture(e.pointerId);
    clearResult();
  });
  handle.addEventListener('pointermove', function (e) {
    if (!dragResize || dragResize.id !== e.pointerId) return;
    var rect = stage.getBoundingClientRect();
    if (!rect.width) return;
    var dx = e.clientX - dragResize.x;
    var dy = e.clientY - dragResize.y;
    var projected = dx * Math.cos(dragResize.angle) + dy * Math.sin(dragResize.angle);
    state.placement.width = clamp(dragResize.width + 2 * projected / rect.width, 0.03, 0.95);
    $('ps-size').value = String(Math.round(state.placement.width * 100));
    updateLabels();
    updateOverlay();
  });
  function endResize(e) {
    if (dragResize && dragResize.id === e.pointerId) dragResize = null;
  }
  handle.addEventListener('pointerup', endResize);
  handle.addEventListener('pointercancel', endResize);

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  UI.bindDropzone(imageDrop, imageInput, function (files) { loadSignature(files[0]); });
  $('ps-reset').addEventListener('click', resetAll);
  $('ps-prev').addEventListener('click', function () { goToPage(state.current - 1); });
  $('ps-next').addEventListener('click', function () { goToPage(state.current + 1); });
  pageInput.addEventListener('change', function () { goToPage(pageInput.value); });
  $('ps-size').addEventListener('input', function () {
    if (state.busy) return;
    state.placement.width = Number($('ps-size').value) / 100;
    updateLabels();
    updateOverlay();
    clearResult();
  });
  $('ps-rotate').addEventListener('input', function () {
    if (state.busy) return;
    state.placement.rotation = Number($('ps-rotate').value) || 0;
    updateLabels();
    updateOverlay();
    clearResult();
  });
  $('ps-opacity').addEventListener('input', function () {
    if (state.busy) return;
    state.placement.opacity = Number($('ps-opacity').value) || 0.9;
    updateLabels();
    updateOverlay();
    clearResult();
  });
  $('ps-scope').addEventListener('change', function () {
    $('ps-pages-field').classList.toggle('hidden', $('ps-scope').value !== 'range');
    clearResult();
  });
  startBtn.addEventListener('click', start);
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (state.pdfDoc && !state.busy) renderPage();
    }, 180);
  });

  updateLabels();
  if (!window.pdfjsLib || !window.PDFLib) {
    showError('PDF 组件加载失败，请刷新页面或检查网络');
  }
})();
