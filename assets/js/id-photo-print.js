/* ============================================================
   id-photo-print.js —— 证件照排版打印（生成 PDF）
   依赖：pdf-lib（PDFLib）、tool-utils.js
   · 照片按 300 DPI 裁切嵌入，页面尺寸 mm → pt（mm / 25.4 * 72）
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var DPI = 300;
  var MARGIN_MM = 5;

  var PAPERS = {
    p6: { key: 'p6', label: '6寸', mmW: 152, mmH: 102, file: '6inch' },
    a4: { key: 'a4', label: 'A4', mmW: 210, mmH: 297, file: 'a4' }
  };

  var PRESETS = {
    in1: { key: 'in1', label: '1寸', mmW: 25, mmH: 35, file: '1inch' },
    in2: { key: 'in2', label: '2寸', mmW: 35, mmH: 49, file: '2inch' }
  };

  var state = {
    img: null,
    file: null,
    thumbUrl: '',
    busy: false
  };

  var drop = $('ipp-drop');
  var input = $('ipp-file');
  var work = $('ipp-work');
  var canvas = $('ipp-canvas');
  var info = $('ipp-info');
  var errorBox = $('ipp-error');
  var generateBtn = $('ipp-generate');

  /* ---------- 提示 ---------- */
  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function mmToPx(mm) {
    return Math.round(mm / 25.4 * DPI);
  }

  function mmToPt(mm) {
    return mm / 25.4 * 72;
  }

  /* ---------- 排版 ---------- */
  function readSettings() {
    var paper = PAPERS[$('ipp-paper').value] || PAPERS.p6;
    var preset = PRESETS[$('ipp-preset').value] || PRESETS.in1;

    var gap = Math.floor(Number($('ipp-gap').value));
    if (!isFinite(gap) || gap < 0) gap = 0;
    if (gap > 30) gap = 30;

    var count = Math.floor(Number($('ipp-count').value));
    if (!isFinite(count) || count < 1) count = 1;
    if (count > 200) count = 200;

    return { paper: paper, preset: preset, gap: gap, count: count };
  }

  function computeLayout(settings) {
    var paper = settings.paper;
    var preset = settings.preset;
    var gap = settings.gap;

    var usableW = paper.mmW - MARGIN_MM * 2;
    var usableH = paper.mmH - MARGIN_MM * 2;

    var cols = Math.floor((usableW + gap) / (preset.mmW + gap));
    var rows = Math.floor((usableH + gap) / (preset.mmH + gap));
    if (cols < 1) cols = 1;
    if (rows < 1) rows = 1;

    var perPage = cols * rows;
    var pages = Math.ceil(settings.count / perPage);

    return {
      cols: cols,
      rows: rows,
      perPage: perPage,
      pages: pages,
      count: settings.count,
      paper: paper,
      preset: preset,
      gap: gap
    };
  }

  /* ---------- 绘制 ---------- */
  function drawCover(ctx, img, x, y, w, h) {
    var naturalW = img.naturalWidth;
    var naturalH = img.naturalHeight;
    var scale = Math.max(w / naturalW, h / naturalH);
    var sourceW = w / scale;
    var sourceH = h / scale;
    var sourceX = (naturalW - sourceW) / 2;
    var sourceY = (naturalH - sourceH) / 2;
    ctx.drawImage(img, sourceX, sourceY, sourceW, sourceH, x, y, w, h);
  }

  function drawPage(ctx, layout, pageIndex, pxPerMm) {
    var paper = layout.paper;
    var preset = layout.preset;
    var gap = layout.gap;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, paper.mmW * pxPerMm, paper.mmH * pxPerMm);

    var start = pageIndex * layout.perPage;
    var remaining = Math.min(layout.count - start, layout.perPage);
    if (remaining <= 0) return;

    var rowsOnPage = Math.ceil(remaining / layout.cols);
    var gridW = layout.cols * preset.mmW + (layout.cols - 1) * gap;
    var gridH = rowsOnPage * preset.mmH + (rowsOnPage - 1) * gap;
    var offsetX = (paper.mmW - gridW) / 2;
    var offsetY = (paper.mmH - gridH) / 2;

    for (var i = 0; i < remaining; i += 1) {
      var row = Math.floor(i / layout.cols);
      var col = i % layout.cols;
      var x = (offsetX + col * (preset.mmW + gap)) * pxPerMm;
      var y = (offsetY + row * (preset.mmH + gap)) * pxPerMm;
      var w = preset.mmW * pxPerMm;
      var h = preset.mmH * pxPerMm;

      drawCover(ctx, state.img, x, y, w, h);
      ctx.strokeStyle = 'rgba(120, 130, 145, .55)';
      ctx.lineWidth = 0.5;
      ctx.strokeRect(x + 0.25, y + 0.25, w - 0.5, h - 0.5);
    }
  }

  function render() {
    if (!state.img) return;

    var settings = readSettings();
    var layout = computeLayout(settings);
    var paper = layout.paper;

    var pxPerMm = Math.min(300 / paper.mmW, 420 / paper.mmH);
    canvas.width = Math.max(1, Math.round(paper.mmW * pxPerMm));
    canvas.height = Math.max(1, Math.round(paper.mmH * pxPerMm));

    var ctx = canvas.getContext('2d');
    drawPage(ctx, layout, 0, pxPerMm);

    var text = '每页 ' + layout.cols + ' 列 × ' + layout.rows + ' 行，可排 ' + layout.perPage + ' 张' +
      ' · 当前 ' + layout.count + ' 张，共 ' + layout.pages + ' 页';
    if (layout.pages > 1) text += '（预览为第 1 页）';
    info.textContent = text;
  }

  /* ---------- 文件 ---------- */
  function loadFile(file) {
    if (state.busy || !file) return;
    if (!/^image\//.test(file.type || '') && !/\.(jpe?g|png|webp|bmp)$/i.test(file.name || '')) {
      UI.toast('请选择图片文件（JPG / PNG / WebP）');
      return;
    }

    clearError();
    UI.readDataUrl(file).then(function (dataUrl) {
      return UI.loadImage(dataUrl);
    }).then(function (img) {
      if (state.thumbUrl) URL.revokeObjectURL(state.thumbUrl);
      state.file = file;
      state.img = img;

      state.thumbUrl = URL.createObjectURL(file);
      $('ipp-thumb').src = state.thumbUrl;
      $('ipp-name').textContent = file.name;
      $('ipp-meta').textContent = img.naturalWidth + ' × ' + img.naturalHeight + ' px · ' + UI.fmtSize(file.size);

      drop.classList.add('hidden');
      work.classList.remove('hidden');
      render();
    }).catch(function (err) {
      UI.toast('图片读取失败：' + (err && err.message ? err.message : '文件可能已损坏'));
    });
  }

  function resetAll() {
    if (state.busy) return;
    if (state.thumbUrl) URL.revokeObjectURL(state.thumbUrl);
    state.img = null;
    state.file = null;
    state.thumbUrl = '';
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    clearError();
  }

  /* ---------- 生成 PDF ---------- */
  function preparePhotoBlob(preset) {
    var width = mmToPx(preset.mmW);
    var height = mmToPx(preset.mmH);
    var photo = document.createElement('canvas');
    photo.width = width;
    photo.height = height;
    var ctx = photo.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    drawCover(ctx, state.img, 0, 0, width, height);

    return new Promise(function (resolve, reject) {
      photo.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error('照片处理失败'));
      }, 'image/jpeg', 0.95);
    });
  }

  function generate() {
    if (!state.img || state.busy) return;
    if (!window.PDFLib) {
      showError('PDF 组件加载失败，请刷新页面或检查网络');
      return;
    }

    var settings = readSettings();
    var layout = computeLayout(settings);
    var paper = layout.paper;
    var preset = layout.preset;

    clearError();
    state.busy = true;
    UI.setBusy(generateBtn, true, '正在生成…');

    var pageWpt = mmToPt(paper.mmW);
    var pageHpt = mmToPt(paper.mmH);

    preparePhotoBlob(preset).then(function (blob) {
      return UI.readBuffer(blob);
    }).then(function (buffer) {
      return PDFLib.PDFDocument.create().then(function (doc) {
        var embedded = doc.embedJpg(new Uint8Array(buffer));

        for (var p = 0; p < layout.pages; p += 1) {
          var page = doc.addPage([pageWpt, pageHpt]);
          var start = p * layout.perPage;
          var remaining = Math.min(layout.count - start, layout.perPage);
          if (remaining <= 0) continue;

          var rowsOnPage = Math.ceil(remaining / layout.cols);
          var gridW = layout.cols * preset.mmW + (layout.cols - 1) * layout.gap;
          var gridH = rowsOnPage * preset.mmH + (rowsOnPage - 1) * layout.gap;
          var offsetX = (paper.mmW - gridW) / 2;
          var offsetY = (paper.mmH - gridH) / 2;

          for (var i = 0; i < remaining; i += 1) {
            var row = Math.floor(i / layout.cols);
            var col = i % layout.cols;
            var xMm = offsetX + col * (preset.mmW + layout.gap);
            var yMm = offsetY + row * (preset.mmH + layout.gap);

            page.drawImage(embedded, {
              x: mmToPt(xMm),
              y: pageHpt - mmToPt(yMm + preset.mmH),
              width: mmToPt(preset.mmW),
              height: mmToPt(preset.mmH)
            });
          }
        }

        return doc.save();
      });
    }).then(function (bytes) {
      var pdfBlob = new Blob([bytes], { type: 'application/pdf' });
      UI.downloadBlob(pdfBlob, 'id-photo-' + paper.file + '-' + preset.file + '.pdf');
      UI.toast('PDF 已生成');
    }).catch(function (err) {
      showError('生成失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      state.busy = false;
      UI.setBusy(generateBtn, false);
    });
  }

  /* ---------- 事件 ---------- */
  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });

  $('ipp-reset').addEventListener('click', resetAll);
  $('ipp-paper').addEventListener('change', render);
  $('ipp-preset').addEventListener('change', render);
  $('ipp-gap').addEventListener('input', render);
  $('ipp-count').addEventListener('input', render);
  generateBtn.addEventListener('click', generate);

  if (!window.PDFLib) {
    showError('PDF 组件加载失败，请刷新页面或检查网络');
  }
})();
