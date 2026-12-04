/* PDF 页面对比：相同宽度渲染、叠加预览与像素差异 */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;
  var PDF_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  var PDF_CMAPS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/';
  var RENDER_WIDTH = 1100;

  var state = {
    a: { doc: null, file: null, loadId: 0 },
    b: { doc: null, file: null, loadId: 0 },
    page: 1,
    renderId: 0,
    rendered: null,
    comparison: null,
    ready: false,
    diffFrame: 0,
    exporting: false
  };

  function showError(message) {
    var box = $('pc-error');
    box.textContent = message;
    box.classList.remove('hidden');
  }

  function clearError() {
    $('pc-error').classList.add('hidden');
    $('pc-error').textContent = '';
  }

  function pdfError(err) {
    if (err && err.name === 'PasswordException') {
      return 'PDF 已加密或设置了打开密码，请先解密后再试';
    }
    return 'PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密或损坏');
  }

  function maxPages() {
    var a = state.a.doc ? state.a.doc.numPages : 0;
    var b = state.b.doc ? state.b.doc.numPages : 0;
    return Math.max(a, b);
  }

  function updateFileInfo(key) {
    var slot = state[key];
    if (!slot.doc || !slot.file) return;
    $('pc-name-' + key).textContent = slot.file.name;
    $('pc-meta-' + key).textContent = '共 ' + slot.doc.numPages + ' 页 · ' + UI.fmtSize(slot.file.size);
    $('pc-sub-' + key).textContent = slot.file.name + ' · 可再次点击替换';
  }

  function updateMismatch() {
    var box = $('pc-mismatch');
    if (!state.a.doc || !state.b.doc || state.a.doc.numPages === state.b.doc.numPages) {
      box.classList.add('hidden');
      box.textContent = '';
      return;
    }
    box.textContent = '页数不同：文件 A 共 ' + state.a.doc.numPages + ' 页，文件 B 共 ' +
      state.b.doc.numPages + ' 页。可按较多文件的页数继续翻页，不存在的页面会显示为空。';
    box.classList.remove('hidden');
  }

  function loadFile(key, file) {
    if (!file) return;
    if (!window.pdfjsLib) {
      showError('PDF 组件加载失败，请检查网络后刷新页面重试');
      return;
    }
    if (!/pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      showError('请选择 PDF 文件');
      return;
    }

    clearError();
    state.renderId += 1;
    state.ready = false;
    $('pc-export').disabled = true;
    var slot = state[key];
    var loadId = ++slot.loadId;

    UI.readBuffer(file).then(function (buffer) {
      return window.pdfjsLib.getDocument({
        data: new Uint8Array(buffer),
        cMapUrl: PDF_CMAPS,
        cMapPacked: true
      }).promise;
    }).then(function (doc) {
      if (loadId !== slot.loadId) {
        if (doc.destroy) doc.destroy();
        return;
      }
      if (slot.doc && slot.doc.destroy) slot.doc.destroy();
      slot.doc = doc;
      slot.file = file;
      updateFileInfo(key);
      if (state.a.doc && state.b.doc) {
        $('pc-work').classList.remove('hidden');
        updateMismatch();
        openPage(1);
      }
    }).catch(function (err) {
      if (loadId === slot.loadId) showError(pdfError(err));
    });
  }

  function renderPdfPage(doc, pageNo) {
    if (!doc || pageNo > doc.numPages) return Promise.resolve(null);
    return doc.getPage(pageNo).then(function (page) {
      var base = page.getViewport({ scale: 1 });
      var viewport = page.getViewport({ scale: RENDER_WIDTH / base.width });
      var canvas = document.createElement('canvas');
      canvas.width = RENDER_WIDTH;
      canvas.height = Math.max(1, Math.round(viewport.height));
      var ctx = canvas.getContext('2d', { alpha: false });
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function () {
        if (page.cleanup) page.cleanup();
        return canvas;
      });
    });
  }

  function copyCanvas(target, source) {
    target.width = source.width;
    target.height = source.height;
    target.getContext('2d').drawImage(source, 0, 0);
  }

  function showSlot(key, canvas, pageNo) {
    var target = $('pc-canvas-' + key);
    var missing = $('pc-missing-' + key);
    var title = $('pc-title-' + key);
    if (canvas) {
      copyCanvas(target, canvas);
      target.classList.remove('hidden');
      missing.classList.add('hidden');
      title.textContent = '文件 ' + key.toUpperCase() + ' · 第 ' + pageNo + ' 页';
    } else {
      target.classList.add('hidden');
      missing.textContent = '此文件没有第 ' + pageNo + ' 页';
      missing.classList.remove('hidden');
      title.textContent = '文件 ' + key.toUpperCase() + ' · 页面不存在';
    }
  }

  function normalizedCanvas(source, width, height) {
    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    if (source) ctx.drawImage(source, 0, 0);
    return canvas;
  }

  function composeOverlay() {
    var comparison = state.comparison;
    if (!comparison) return;
    var canvas = $('pc-overlay');
    canvas.width = comparison.width;
    canvas.height = comparison.height;
    var ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (comparison.a) ctx.drawImage(comparison.a, 0, 0);
    if (comparison.b) {
      ctx.globalAlpha = (Number($('pc-opacity').value) || 0) / 100;
      ctx.drawImage(comparison.b, 0, 0);
      ctx.globalAlpha = 1;
    }
  }

  function percentText(value) {
    if (value === 0) return '0%';
    if (value < 0.001) return value.toFixed(5) + '%';
    if (value < 0.1) return value.toFixed(3) + '%';
    return value.toFixed(2) + '%';
  }

  function updateDiff() {
    state.diffFrame = 0;
    var comparison = state.comparison;
    if (!comparison) return;
    composeOverlay();

    var canvas = $('pc-diff');
    canvas.width = comparison.width;
    canvas.height = comparison.height;
    var ctx = canvas.getContext('2d', { alpha: false });

    if (!state.rendered || !state.rendered.a || !state.rendered.b) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (comparison.a) ctx.drawImage(comparison.a, 0, 0);
      else if (comparison.b) ctx.drawImage(comparison.b, 0, 0);
      state.ready = false;
      $('pc-export').disabled = true;
      $('pc-stats').textContent = '第 ' + state.page + ' 页仅存在于一个文件，无法计算像素差异';
      return;
    }

    if (!comparison.dataA) {
      comparison.dataA = comparison.a.getContext('2d').getImageData(0, 0, comparison.width, comparison.height).data;
      comparison.dataB = comparison.b.getContext('2d').getImageData(0, 0, comparison.width, comparison.height).data;
    }
    if (!comparison.diffData) {
      comparison.diffData = ctx.createImageData(comparison.width, comparison.height);
    }

    var a = comparison.dataA;
    var b = comparison.dataB;
    var out = comparison.diffData.data;
    var threshold = Number($('pc-threshold').value);
    var changed = 0;
    var total = comparison.width * comparison.height;

    for (var i = 0; i < a.length; i += 4) {
      var dr = Math.abs(a[i] - b[i]);
      var dg = Math.abs(a[i + 1] - b[i + 1]);
      var db = Math.abs(a[i + 2] - b[i + 2]);
      if (Math.max(dr, dg, db) > threshold) {
        out[i] = 220;
        out[i + 1] = 38;
        out[i + 2] = 38;
        changed += 1;
      } else {
        var gray = Math.round((a[i] + a[i + 1] + a[i + 2] + b[i] + b[i + 1] + b[i + 2]) / 6);
        gray = Math.round(gray * 0.35 + 160);
        out[i] = gray;
        out[i + 1] = gray;
        out[i + 2] = gray;
      }
      out[i + 3] = 255;
    }

    ctx.putImageData(comparison.diffData, 0, 0);
    state.ready = true;
    $('pc-export').disabled = false;
    $('pc-stats').textContent = '第 ' + state.page + ' 页：变化像素 ' + changed.toLocaleString() + ' / ' +
      total.toLocaleString() + '，占 ' + percentText(changed / total * 100) + '（阈值 ' + threshold + '）';
  }

  function scheduleDiff() {
    if (state.diffFrame) cancelAnimationFrame(state.diffFrame);
    state.diffFrame = requestAnimationFrame(updateDiff);
  }

  function prepareViews() {
    var rendered = state.rendered;
    if (!rendered) return;
    var height = Math.max(rendered.a ? rendered.a.height : 0, rendered.b ? rendered.b.height : 0);
    state.comparison = {
      width: RENDER_WIDTH,
      height: Math.max(1, height),
      a: rendered.a ? normalizedCanvas(rendered.a, RENDER_WIDTH, height) : null,
      b: rendered.b ? normalizedCanvas(rendered.b, RENDER_WIDTH, height) : null,
      dataA: null,
      dataB: null,
      diffData: null
    };
    updateDiff();
  }

  function syncNavigation() {
    var total = Math.max(1, maxPages());
    $('pc-page').max = total;
    $('pc-page').value = state.page;
    $('pc-total').textContent = '/ ' + total;
    $('pc-prev').disabled = state.page <= 1;
    $('pc-next').disabled = state.page >= total;
  }

  function openPage(pageNo) {
    if (!state.a.doc || !state.b.doc) return;
    var total = maxPages();
    state.page = Math.max(1, Math.min(total, Number(pageNo) || 1));
    state.ready = false;
    state.rendered = null;
    state.comparison = null;
    state.renderId += 1;
    var id = state.renderId;
    syncNavigation();
    clearError();
    $('pc-export').disabled = true;
    $('pc-progress').classList.remove('hidden');
    $('pc-bar').style.width = '45%';
    $('pc-pct').textContent = '正在渲染第 ' + state.page + ' 页…';
    $('pc-stats').textContent = '正在生成页面预览与像素差异…';

    Promise.all([
      renderPdfPage(state.a.doc, state.page),
      renderPdfPage(state.b.doc, state.page)
    ]).then(function (canvases) {
      if (id !== state.renderId) return;
      state.rendered = { a: canvases[0], b: canvases[1] };
      showSlot('a', canvases[0], state.page);
      showSlot('b', canvases[1], state.page);
      $('pc-bar').style.width = '85%';
      prepareViews();
      if (id !== state.renderId) return;
      $('pc-bar').style.width = '100%';
      $('pc-progress').classList.add('hidden');
    }).catch(function (err) {
      if (id !== state.renderId) return;
      $('pc-progress').classList.add('hidden');
      $('pc-stats').textContent = '本页渲染失败';
      showError('第 ' + state.page + ' 页对比失败：' + (err && err.message ? err.message : String(err)));
    });
  }

  function updateMode() {
    var mode = $('pc-mode').value;
    $('pc-side-view').classList.toggle('hidden', mode !== 'side');
    $('pc-overlay-view').classList.toggle('hidden', mode !== 'overlay');
    $('pc-diff-view').classList.toggle('hidden', mode !== 'diff');
    $('pc-opacity-field').classList.toggle('hidden', mode !== 'overlay');
  }

  function exportDiff() {
    if (!state.ready || state.exporting) return;
    var canvas = $('pc-diff');
    state.exporting = true;
    UI.setBusy($('pc-export'), true, '正在导出…');
    canvas.toBlob(function (blob) {
      state.exporting = false;
      UI.setBusy($('pc-export'), false);
      $('pc-export').disabled = !state.ready;
      if (!blob) {
        showError('差异图片生成失败，请重试');
        return;
      }
      if (!state.ready || !state.a.file || !state.b.file) return;
      var name = UI.baseName(state.a.file.name) + '-vs-' + UI.baseName(state.b.file.name) +
        '-p' + state.page + '-diff.png';
      UI.downloadBlob(blob, name);
      UI.toast('差异 PNG 已导出');
    }, 'image/png');
  }

  function resetAll() {
    state.renderId += 1;
    if (state.diffFrame) cancelAnimationFrame(state.diffFrame);
    ['a', 'b'].forEach(function (key) {
      var slot = state[key];
      slot.loadId += 1;
      if (slot.doc && slot.doc.destroy) slot.doc.destroy();
      slot.doc = null;
      slot.file = null;
      $('pc-sub-' + key).textContent = key === 'a' ? '拖放或点击选择第一个 PDF' : '拖放或点击选择第二个 PDF';
    });
    state.page = 1;
    state.rendered = null;
    state.comparison = null;
    state.ready = false;
    $('pc-work').classList.add('hidden');
    $('pc-export').disabled = true;
    $('pc-progress').classList.add('hidden');
    clearError();
  }

  UI.bindDropzone($('pc-drop-a'), $('pc-file-a'), function (files) { loadFile('a', files[0]); });
  UI.bindDropzone($('pc-drop-b'), $('pc-file-b'), function (files) { loadFile('b', files[0]); });
  $('pc-prev').addEventListener('click', function () { openPage(state.page - 1); });
  $('pc-next').addEventListener('click', function () { openPage(state.page + 1); });
  $('pc-page').addEventListener('change', function () { openPage(this.value); });
  $('pc-page').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      openPage(this.value);
    }
  });
  $('pc-mode').addEventListener('change', updateMode);
  $('pc-threshold').addEventListener('input', function () {
    $('pc-threshold-value').textContent = this.value;
    scheduleDiff();
  });
  $('pc-opacity').addEventListener('input', function () {
    $('pc-opacity-value').textContent = this.value + '%';
    composeOverlay();
  });
  $('pc-export').addEventListener('click', exportDiff);
  $('pc-reset').addEventListener('click', resetAll);

  if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER;
  } else {
    showError('PDF 组件加载失败，请检查网络后刷新页面重试');
  }
  updateMode();
})();
