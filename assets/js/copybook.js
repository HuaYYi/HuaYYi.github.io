/* ============================================================
   copybook.js —— 生成田字格 / 米字格 / 回宫格字帖
   依赖：tool-utils.js
   · A4 纵向 210 × 297 mm，按 150 DPI 绘制，支持分页、打印与 PNG
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var PAGE_W_MM = 210;
  var PAGE_H_MM = 297;
  var DPI = 150;
  var PX_PER_MM = DPI / 25.4;
  var PAGE_W_PX = Math.round(PAGE_W_MM * PX_PER_MM);
  var PAGE_H_PX = Math.round(PAGE_H_MM * PX_PER_MM);

  var DEFAULT_TEXT = '永和九年，岁在癸丑';

  var PRESETS = {
    common: '的一是了我不人在他有这个上们来到时大地为子中你说生国年着就那和要她出得里后自以会家可下而过天去能对小多然于心学么之都好看起发当没成',
    digits: '0123456789',
    letters: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  };

  /* 楷体优先，逐级回退到系统衬线字体 */
  var FONTS = {
    kai: 'KaiTi, STKaiti, "Kaiti SC", "KaiTi_GB2312", serif',
    song: 'SimSun, "Songti SC", "STSong", serif',
    hei: 'SimHei, "Heiti SC", "Microsoft YaHei", sans-serif'
  };

  var textInput = $('cb-text');
  var gridSelect = $('cb-grid');
  var sizeInput = $('cb-size');
  var marginInput = $('cb-margin');
  var fontSelect = $('cb-font');
  var guidesInput = $('cb-guides');
  var repeatInput = $('cb-repeat');
  var canvas = $('cb-canvas');
  var info = $('cb-info');
  var pager = $('cb-pager');
  var pageLabel = $('cb-page-label');
  var prevBtn = $('cb-prev');
  var nextBtn = $('cb-next');
  var errorBox = $('cb-error');
  var printBtn = $('cb-print');
  var pngBtn = $('cb-png');
  var resetBtn = $('cb-reset');
  var printBox = $('cb-print-sheet');

  var state = { page: 0, pages: 1, config: null };
  var renderTimer = null;

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  /* ---------- 参数与校验 ---------- */
  function readConfig() {
    var chars = Array.from(String(textInput.value || '')).filter(function (ch) {
      /* 只保留文字与数字，空格、换行和标点不占字格 */
      return /[\p{L}\p{N}]/u.test(ch);
    });
    if (!chars.length) {
      throw new Error('请输入要练习的汉字、数字或字母');
    }

    var sizeMm = Number(sizeInput.value);
    if (!isFinite(sizeMm) || sizeMm < 8 || sizeMm > 40) {
      throw new Error('格子边长需在 8 到 40 毫米之间');
    }

    var marginMm = Number(marginInput.value);
    if (!isFinite(marginMm) || marginMm < 0 || marginMm > 40) {
      throw new Error('页边距需在 0 到 40 毫米之间');
    }

    var innerW = PAGE_W_MM - marginMm * 2;
    var innerH = PAGE_H_MM - marginMm * 2;
    var cols = Math.floor(innerW / sizeMm + 1e-9);
    var rows = Math.floor(innerH / sizeMm + 1e-9);
    if (cols < 1 || rows < 1) {
      throw new Error('页边距过大或格子过大，一页放不下一格');
    }

    var perPage = cols * rows;
    var repeat = repeatInput.checked;
    var pages = repeat ? 1 : Math.max(1, Math.ceil(chars.length / perPage));

    return {
      chars: chars,
      sizeMm: sizeMm,
      cols: cols,
      rows: rows,
      perPage: perPage,
      pages: pages,
      gridType: gridSelect.value,
      guides: guidesInput.checked,
      repeat: repeat,
      fontStack: FONTS[fontSelect.value] || FONTS.kai
    };
  }

  /* ---------- 绘制 ---------- */
  function drawGridCell(ctx, x, y, size, type, guides) {
    ctx.save();

    ctx.setLineDash([]);
    ctx.lineWidth = Math.max(1, size * 0.015);
    ctx.strokeStyle = '#a9b9cc';
    ctx.strokeRect(x, y, size, size);

    if (!guides || type === 'blank') {
      ctx.restore();
      return;
    }

    var cx = x + size / 2;
    var cy = y + size / 2;
    ctx.strokeStyle = '#bfcddd';
    ctx.lineWidth = Math.max(1, size * 0.009);
    ctx.setLineDash([Math.max(3, size * 0.05), Math.max(3, size * 0.045)]);

    if (type === 'tian' || type === 'mi') {
      ctx.beginPath();
      ctx.moveTo(cx, y);
      ctx.lineTo(cx, y + size);
      ctx.moveTo(x, cy);
      ctx.lineTo(x + size, cy);
      ctx.stroke();
    }

    if (type === 'mi') {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + size, y + size);
      ctx.moveTo(x + size, y);
      ctx.lineTo(x, y + size);
      ctx.stroke();
    }

    if (type === 'hui') {
      var inset = size * 0.25;
      ctx.strokeRect(x + inset, y + inset, size - inset * 2, size - inset * 2);
    }

    ctx.restore();
  }

  function drawChar(ctx, ch, x, y, size, fontStack) {
    ctx.save();
    ctx.fillStyle = '#32373e';
    ctx.font = Math.round(size * 0.7) + 'px ' + fontStack;
    ctx.textAlign = 'center';

    var cx = x + size / 2;
    var cy = y + size / 2;

    var metrics = null;
    try { metrics = ctx.measureText(ch); } catch (err) { metrics = null; }

    if (metrics && typeof metrics.actualBoundingBoxAscent === 'number' &&
        typeof metrics.actualBoundingBoxDescent === 'number') {
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(ch, cx, cy + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2);
    } else {
      ctx.textBaseline = 'middle';
      ctx.fillText(ch, cx, cy);
    }

    ctx.restore();
  }

  function drawPage(ctx, config, pageIndex) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, PAGE_W_PX, PAGE_H_PX);

    var cellPx = config.sizeMm * PX_PER_MM;
    var offsetX = (PAGE_W_PX - config.cols * cellPx) / 2;
    var offsetY = (PAGE_H_PX - config.rows * cellPx) / 2;
    var start = pageIndex * config.perPage;

    for (var r = 0; r < config.rows; r += 1) {
      for (var c = 0; c < config.cols; c += 1) {
        var x = offsetX + c * cellPx;
        var y = offsetY + r * cellPx;

        drawGridCell(ctx, x, y, cellPx, config.gridType, config.guides);

        var index = start + r * config.cols + c;
        var ch = '';
        if (config.repeat) {
          if (config.chars.length) ch = config.chars[index % config.chars.length];
        } else if (index < config.chars.length) {
          ch = config.chars[index];
        }

        if (ch) drawChar(ctx, ch, x, y, cellPx, config.fontStack);
      }
    }
  }

  function buildPageCanvas(config, pageIndex) {
    var pageCanvas = document.createElement('canvas');
    pageCanvas.width = PAGE_W_PX;
    pageCanvas.height = PAGE_H_PX;
    drawPage(pageCanvas.getContext('2d'), config, pageIndex);
    return pageCanvas;
  }

  /* ---------- 预览 ---------- */
  function render() {
    clearError();

    var config;
    try {
      config = readConfig();
    } catch (err) {
      showError(err.message);
      return;
    }

    state.config = config;
    state.pages = config.pages;
    if (state.page >= config.pages) state.page = config.pages - 1;
    if (state.page < 0) state.page = 0;

    if (canvas.width !== PAGE_W_PX) canvas.width = PAGE_W_PX;
    if (canvas.height !== PAGE_H_PX) canvas.height = PAGE_H_PX;
    drawPage(canvas.getContext('2d'), config, state.page);

    var text = '共 ' + config.chars.length + ' 个字符 · 每页 ' + config.rows + ' 行 × ' +
      config.cols + ' 列（' + config.perPage + ' 格） · 共 ' + config.pages + ' 页';
    if (config.repeat && config.chars.length < config.perPage) {
      text += ' · 循环填充';
    }
    info.textContent = text;

    pager.classList.toggle('hidden', config.pages <= 1);
    pageLabel.textContent = '第 ' + (state.page + 1) + ' / ' + config.pages + ' 页';
    prevBtn.disabled = state.page <= 0;
    nextBtn.disabled = state.page >= config.pages - 1;
  }

  function scheduleRender() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, 180);
  }

  /* ---------- 打印 / 下载 ---------- */
  function printAll() {
    var config;
    try {
      config = readConfig();
    } catch (err) {
      showError(err.message);
      return;
    }

    clearError();
    UI.setBusy(printBtn, true, '准备中…');
    printBox.innerHTML = '';

    var tasks = [];
    for (var p = 0; p < config.pages; p += 1) {
      var img = document.createElement('img');
      img.className = 'cb-print-page';
      img.alt = '字帖第 ' + (p + 1) + ' 页';
      tasks.push(new Promise(function (resolve) {
        img.onload = resolve;
        img.onerror = resolve;
      }));
      img.src = buildPageCanvas(config, p).toDataURL('image/png');
      printBox.appendChild(img);
    }

    Promise.all(tasks).then(function () {
      UI.setBusy(printBtn, false);
      setTimeout(function () { window.print(); }, 60);
    });
  }

  function downloadPng() {
    var config;
    try {
      config = readConfig();
    } catch (err) {
      showError(err.message);
      return;
    }

    clearError();
    UI.setBusy(pngBtn, true, '生成中…');

    var pageIndex = Math.min(state.page, config.pages - 1);
    var target = buildPageCanvas(config, pageIndex);
    var name = '字帖' + (config.pages > 1 ? '-第' + (pageIndex + 1) + '页' : '') + '.png';

    target.toBlob(function (blob) {
      if (blob) {
        UI.downloadBlob(blob, name);
        UI.toast('PNG 已生成');
      } else {
        showError('图片生成失败，请重试');
      }
      UI.setBusy(pngBtn, false);
    }, 'image/png');
  }

  function resetAll() {
    textInput.value = DEFAULT_TEXT;
    gridSelect.value = 'tian';
    sizeInput.value = '20';
    marginInput.value = '10';
    fontSelect.value = 'kai';
    guidesInput.checked = true;
    repeatInput.checked = true;
    state.page = 0;
    render();
    UI.toast('已重置');
  }

  /* ---------- 事件 ---------- */
  textInput.addEventListener('input', function () {
    state.page = 0;
    scheduleRender();
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-preset]'), function (btn) {
    btn.addEventListener('click', function () {
      var key = btn.getAttribute('data-preset');
      if (!PRESETS[key]) return;
      textInput.value = PRESETS[key];
      state.page = 0;
      render();
    });
  });

  gridSelect.addEventListener('change', render);
  fontSelect.addEventListener('change', render);
  guidesInput.addEventListener('change', render);
  repeatInput.addEventListener('change', render);
  sizeInput.addEventListener('input', scheduleRender);
  marginInput.addEventListener('input', scheduleRender);

  prevBtn.addEventListener('click', function () {
    if (state.page > 0) {
      state.page -= 1;
      render();
    }
  });
  nextBtn.addEventListener('click', function () {
    if (state.page < state.pages - 1) {
      state.page += 1;
      render();
    }
  });

  printBtn.addEventListener('click', printAll);
  pngBtn.addEventListener('click', downloadPng);
  resetBtn.addEventListener('click', resetAll);

  window.addEventListener('afterprint', function () {
    printBox.innerHTML = '';
  });

  render();
})();
