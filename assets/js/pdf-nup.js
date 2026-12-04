/* ============================================================
   pdf-nup.js —— 2 / 4 / 6 / 9 合一 PDF 拼版
   依赖：pdf.js（预览）、pdf-lib（矢量嵌入导出）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;
  var MM = 72 / 25.4;
  var CMAP_BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/';
  var PAPERS = {
    a4: { name: 'A4', width: 595.2756, height: 841.8898 },
    a3: { name: 'A3', width: 841.8898, height: 1190.5512 },
    letter: { name: 'Letter', width: 612, height: 792 }
  };

  var state = {
    file: null,
    buffer: null,
    pdfDoc: null,
    pageCount: 0,
    busy: false,
    loadToken: 0,
    previewToken: 0,
    previewTimer: null
  };

  var drop = $('nu-drop');
  var input = $('nu-file');
  var work = $('nu-work');
  var preview = $('nu-preview');
  var stage = $('nu-stage');
  var canvas = $('nu-canvas');
  var startBtn = $('nu-start');
  var progress = $('nu-progress');
  var bar = $('nu-bar');
  var pct = $('nu-pct');
  var resultBox = $('nu-result');
  var errorBox = $('nu-error');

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

  function setProgress(value) {
    bar.style.width = value + '%';
    pct.textContent = value + '%';
  }

  function normalizedRotation(page) {
    var angle = page.getRotation().angle;
    return ((Math.round(angle / 90) * 90) % 360 + 360) % 360;
  }

  function resetAll() {
    if (state.busy) return;
    state.loadToken += 1;
    state.previewToken += 1;
    clearTimeout(state.previewTimer);
    if (state.pdfDoc) state.pdfDoc.destroy();
    state.file = null;
    state.buffer = null;
    state.pdfDoc = null;
    state.pageCount = 0;
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    progress.classList.add('hidden');
    clearResult();
    clearError();
  }

  function parsePages(text, max) {
    var source = String(text || '').replace(/^\s+|\s+$/g, '');
    if (!source) {
      var all = [];
      for (var n = 1; n <= max; n += 1) all.push(n);
      return all;
    }
    var tokens = source.split(/[,，;；\s]+/).filter(Boolean);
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
    if (!result.length) throw new Error('没有可处理的页面');
    return result;
  }

  function gridFor(count, orientation) {
    var landscape = orientation === 'landscape';
    if (count === 2) return landscape ? { cols: 2, rows: 1 } : { cols: 1, rows: 2 };
    if (count === 6) return landscape ? { cols: 3, rows: 2 } : { cols: 2, rows: 3 };
    if (count === 9) return { cols: 3, rows: 3 };
    return { cols: 2, rows: 2 };
  }

  function readNumber(id, label) {
    var raw = $(id).value.replace(/^\s+|\s+$/g, '');
    var value = Number(raw);
    if (!raw || !isFinite(value) || value < 0) throw new Error(label + '必须是大于或等于 0 的数字');
    return value;
  }

  function getPlan() {
    var settings = {
      count: Number($('nu-count').value),
      paper: $('nu-paper').value,
      orientation: $('nu-orientation').value,
      order: $('nu-order').value,
      margin: readNumber('nu-margin', '四周边距'),
      gap: readNumber('nu-gap', '页面间距'),
      border: $('nu-border').checked
    };
    var paper = PAPERS[settings.paper];
    var landscape = settings.orientation === 'landscape';
    var grid = gridFor(settings.count, settings.orientation);
    var paperW = landscape ? paper.height : paper.width;
    var paperH = landscape ? paper.width : paper.height;
    var margin = settings.margin * MM;
    var gap = settings.gap * MM;
    var cellW = (paperW - margin * 2 - gap * (grid.cols - 1)) / grid.cols;
    var cellH = (paperH - margin * 2 - gap * (grid.rows - 1)) / grid.rows;
    if (cellW < 10 || cellH < 10) throw new Error('边距或间距过大，纸张上已没有足够的排版空间');
    var layout = {
      paperW: paperW,
      paperH: paperH,
      paperName: paper.name,
      margin: margin,
      gap: gap,
      cols: grid.cols,
      rows: grid.rows,
      cellW: cellW,
      cellH: cellH,
      order: settings.order
    };
    var pages = parsePages($('nu-pages').value, state.pageCount);
    return { settings: settings, layout: layout, pages: pages, sheets: Math.ceil(pages.length / settings.count) };
  }

  function cellFor(layout, position) {
    var col;
    var row;
    if (layout.order === 'down') {
      col = Math.floor(position / layout.rows);
      row = position % layout.rows;
    } else {
      col = position % layout.cols;
      row = Math.floor(position / layout.cols);
    }
    return {
      x: layout.margin + col * (layout.cellW + layout.gap),
      y: layout.paperH - layout.margin - (row + 1) * layout.cellH - row * layout.gap,
      width: layout.cellW,
      height: layout.cellH
    };
  }

  function fitPage(layout, position, displayW, displayH) {
    var cell = cellFor(layout, position);
    if (displayW <= 0 || displayH <= 0) throw new Error('源页面尺寸无效');
    var scale = Math.min(cell.width / displayW, cell.height / displayH);
    var width = displayW * scale;
    var height = displayH * scale;
    return {
      dx: cell.x + (cell.width - width) / 2,
      dy: cell.y + (cell.height - height) / 2,
      drawW: width,
      drawH: height,
      scale: scale
    };
  }

  function updatePlanText(plan) {
    $('nu-plan').textContent = '源页面 ' + plan.pages.length + ' 页，每张纸面 ' + plan.settings.count +
      ' 页，共输出 ' + plan.sheets + ' 张纸面';
    $('nu-preview-meta').textContent = plan.layout.paperName + ' · ' +
      (plan.settings.orientation === 'landscape' ? '横向' : '纵向') + ' · ' +
      plan.layout.cols + ' 列 × ' + plan.layout.rows + ' 行';
  }

  function renderPreview(plan) {
    var doc = state.pdfDoc;
    if (!doc) return;
    var token = ++state.previewToken;
    var settings = plan.settings;
    var layout = plan.layout;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var available = Math.max(140, preview.clientWidth - 36);
    var fit = Math.min(available / layout.paperW, 560 / layout.paperH, 2);
    if (!isFinite(fit) || fit <= 0) fit = 1;
    var cssW = layout.paperW * fit;
    var cssH = layout.paperH * fit;
    var sheetCanvas = document.createElement('canvas');
    sheetCanvas.width = Math.max(1, Math.floor(cssW * dpr));
    sheetCanvas.height = Math.max(1, Math.floor(cssH * dpr));
    var sheetCtx = sheetCanvas.getContext('2d');
    sheetCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sheetCtx.fillStyle = '#ffffff';
    sheetCtx.fillRect(0, 0, cssW, cssH);

    stage.classList.remove('hidden');
    stage.style.width = cssW + 'px';
    stage.style.height = cssH + 'px';
    $('nu-preview-note').textContent = '正在生成第一张纸面预览…';

    var firstPages = plan.pages.slice(0, settings.count);
    var chain = Promise.resolve();
    firstPages.forEach(function (pageNo, position) {
      chain = chain.then(function () {
        return doc.getPage(pageNo).then(function (sourcePage) {
          var base = sourcePage.getViewport({ scale: 1 });
          var item = fitPage(layout, position, base.width, base.height);
          var sourceScale = item.drawW * fit * dpr / base.width;
          var viewport = sourcePage.getViewport({ scale: sourceScale });
          var sourceCanvas = document.createElement('canvas');
          sourceCanvas.width = Math.max(1, Math.floor(viewport.width));
          sourceCanvas.height = Math.max(1, Math.floor(viewport.height));
          return sourcePage.render({ canvasContext: sourceCanvas.getContext('2d'), viewport: viewport }).promise.then(function () {
            if (token !== state.previewToken) return;
            var x = item.dx * fit;
            var y = (layout.paperH - item.dy - item.drawH) * fit;
            var width = item.drawW * fit;
            var height = item.drawH * fit;
            sheetCtx.drawImage(sourceCanvas, x, y, width, height);
            if (settings.border) {
              sheetCtx.strokeStyle = '#999999';
              sheetCtx.lineWidth = 0.7;
              sheetCtx.strokeRect(x, y, width, height);
            }
          });
        });
      });
    });

    chain.then(function () {
      if (token !== state.previewToken) return;
      canvas.width = sheetCanvas.width;
      canvas.height = sheetCanvas.height;
      canvas.style.width = cssW + 'px';
      canvas.style.height = cssH + 'px';
      canvas.getContext('2d').drawImage(sheetCanvas, 0, 0);
      $('nu-preview-note').textContent = '第 1 / ' + plan.sheets + ' 张纸面；预览与导出使用相同布局';
    }).catch(function (err) {
      if (token === state.previewToken) {
        showError('拼版预览失败：' + (err && err.message ? err.message : String(err)));
        $('nu-preview-note').textContent = '拼版预览失败';
      }
    });
  }

  function schedulePreview(delay) {
    clearTimeout(state.previewTimer);
    if (!state.pdfDoc || state.busy) return;
    state.previewTimer = setTimeout(function () {
      if (!state.pdfDoc || state.busy) return;
      var plan;
      try {
        plan = getPlan();
        clearError();
        updatePlanText(plan);
      } catch (err) {
        state.previewToken += 1;
        stage.classList.add('hidden');
        $('nu-plan').textContent = '当前设置无法生成拼版';
        $('nu-preview-meta').textContent = '';
        $('nu-preview-note').textContent = '请修正设置后重新生成预览';
        showError(err.message);
        return;
      }
      renderPreview(plan);
    }, typeof delay === 'number' ? delay : 180);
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
      $('nu-name').textContent = file.name;
      $('nu-meta').textContent = '共 ' + doc.numPages + ' 页 · ' + UI.fmtSize(file.size);
      drop.classList.add('hidden');
      work.classList.remove('hidden');
      progress.classList.add('hidden');
      schedulePreview(0);
    }).catch(function (err) {
      if (token !== state.loadToken) return;
      showError('PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密或损坏'));
    });
  }

  function drawEmbeddedPage(outputPage, embedded, sourcePage, item, border) {
    var box = sourcePage.getCropBox();
    var rotation = normalizedRotation(sourcePage);
    var scale = item.scale;
    var x;
    var y;

    if (rotation === 90) {
      x = item.dx - scale * box.y;
      y = item.dy + scale * (box.width + box.x);
    } else if (rotation === 180) {
      x = item.dx + scale * (box.width + box.x);
      y = item.dy + scale * (box.height + box.y);
    } else if (rotation === 270) {
      x = item.dx + scale * (box.height + box.y);
      y = item.dy - scale * box.x;
    } else {
      x = item.dx - scale * box.x;
      y = item.dy - scale * box.y;
    }

    outputPage.pushOperators(
      PDFLib.pushGraphicsState(),
      PDFLib.rectangle(item.dx, item.dy, item.drawW, item.drawH),
      PDFLib.clip(),
      PDFLib.endPath()
    );
    outputPage.drawPage(embedded, {
      x: x,
      y: y,
      width: embedded.width * scale,
      height: embedded.height * scale,
      rotate: PDFLib.degrees(-rotation)
    });
    outputPage.pushOperators(PDFLib.popGraphicsState());

    if (border) {
      outputPage.drawRectangle({
        x: item.dx,
        y: item.dy,
        width: item.drawW,
        height: item.drawH,
        borderColor: PDFLib.rgb(0.55, 0.55, 0.55),
        borderWidth: 0.5
      });
    }

  }

  function start() {
    if (state.busy || !state.buffer) return;
    if (!window.PDFLib) {
      showError('PDF 生成组件加载失败，请刷新页面或检查网络');
      return;
    }

    var plan;
    try {
      plan = getPlan();
    } catch (err) {
      showError(err.message);
      return;
    }

    state.busy = true;
    state.previewToken += 1;
    clearTimeout(state.previewTimer);
    UI.setBusy(startBtn, true, '正在拼版…');
    clearError();
    clearResult();
    progress.classList.remove('hidden');
    setProgress(0);

    var src;
    var out;
    var embeddedPages;
    PDFLib.PDFDocument.load(state.buffer.slice(0)).then(function (loaded) {
      src = loaded;
      return PDFLib.PDFDocument.create();
    }).then(function (created) {
      out = created;
      var indices = plan.pages.map(function (pageNo) { return pageNo - 1; });
      setProgress(8);
      return out.embedPdf(src, indices);
    }).then(function (embedded) {
      embeddedPages = embedded;
      for (var sheet = 0; sheet < plan.sheets; sheet += 1) {
        var outputPage = out.addPage([plan.layout.paperW, plan.layout.paperH]);
        var offset = sheet * plan.settings.count;
        var count = Math.min(plan.settings.count, plan.pages.length - offset);
        for (var position = 0; position < count; position += 1) {
          var pageNo = plan.pages[offset + position];
          var sourcePage = src.getPage(pageNo - 1);
          var box = sourcePage.getCropBox();
          var rotation = normalizedRotation(sourcePage);
          var swapped = rotation === 90 || rotation === 270;
          var displayW = swapped ? box.height : box.width;
          var displayH = swapped ? box.width : box.height;
          var item = fitPage(plan.layout, position, displayW, displayH);
          drawEmbeddedPage(outputPage, embeddedPages[offset + position], sourcePage, item, plan.settings.border);
        }
        setProgress(Math.round(8 + (sheet + 1) / plan.sheets * 82));
      }
      setProgress(94);
      return out.save();
    }).then(function (bytes) {
      setProgress(100);
      var blob = new Blob([bytes], { type: 'application/pdf' });
      var stem = UI.baseName(state.file.name);
      resultBox.innerHTML = '已将 ' + plan.pages.length + ' 个源页面拼为 ' + plan.sheets + ' 张纸面（' +
        UI.fmtSize(blob.size) + '）。 <button type="button" class="btn btn-primary btn-sm" id="nu-download">下载 PDF</button>';
      resultBox.classList.remove('hidden');
      $('nu-download').addEventListener('click', function () {
        UI.downloadBlob(blob, stem + '-nup.pdf');
      });
      UI.toast('拼版 PDF 已生成');
    }).catch(function (err) {
      showError('拼版失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      state.busy = false;
      UI.setBusy(startBtn, false);
      progress.classList.add('hidden');
      schedulePreview(0);
    });
  }

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  $('nu-reset').addEventListener('click', resetAll);
  ['nu-count', 'nu-paper', 'nu-orientation', 'nu-order', 'nu-border'].forEach(function (id) {
    $(id).addEventListener('change', function () {
      if (state.busy) return;
      clearResult();
      schedulePreview(120);
    });
  });
  ['nu-margin', 'nu-gap', 'nu-pages'].forEach(function (id) {
    $(id).addEventListener('input', function () {
      if (state.busy) return;
      clearResult();
      schedulePreview(300);
    });
  });
  startBtn.addEventListener('click', start);
  window.addEventListener('resize', function () { schedulePreview(180); });

  if (!window.pdfjsLib || !window.PDFLib) {
    showError('PDF 组件加载失败，请刷新页面或检查网络');
  }
})();
