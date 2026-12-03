/* ============================================================
   image-slicer.js —— 图片切分（等分网格 / 固定尺寸）并打包 ZIP
   依赖：tool-utils.js、JSZip
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var MAX_TILES = 1200;

  var state = {
    file: null,
    url: '',
    img: null,
    busy: false
  };

  var drop = $('sl-drop');
  var input = $('sl-file');
  var work = $('sl-work');
  var imgEl = $('sl-img');
  var stage = $('sl-stage');
  var overlay = $('sl-overlay');
  var countEl = $('sl-count');
  var modeEl = $('sl-mode');
  var rowsEl = $('sl-rows');
  var colsEl = $('sl-cols');
  var twEl = $('sl-tw');
  var thEl = $('sl-th');
  var startBtn = $('sl-start');
  var resetBtn = $('sl-reset');
  var progress = $('sl-progress');
  var bar = $('sl-bar');
  var pct = $('sl-pct');
  var result = $('sl-result');
  var errorBox = $('sl-error');

  /* ---------- 提示 ---------- */
  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function isImage(file) {
    if (!file) return false;
    if (/^image\//.test(file.type || '')) return true;
    return /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name || '');
  }

  function clamp(value, min, max) {
    if (!isFinite(value)) return min;
    return Math.min(max, Math.max(min, value));
  }

  function intValue(el, fallback, min, max) {
    var v = parseInt(el.value, 10);
    if (!isFinite(v)) v = fallback;
    return clamp(v, min, max);
  }

  /* ---------- 切分方案 ---------- */
  function plan() {
    if (!state.img) return null;
    var w = state.img.naturalWidth;
    var h = state.img.naturalHeight;
    if (!w || !h) return null;

    var mode = modeEl.value;
    var xs = [];
    var ys = [];
    var tiles = [];

    if (mode === 'grid') {
      var rows = intValue(rowsEl, 2, 1, 50);
      var cols = intValue(colsEl, 2, 1, 50);
      for (var c = 0; c <= cols; c += 1) xs.push(Math.round(c * w / cols));
      for (var r = 0; r <= rows; r += 1) ys.push(Math.round(r * h / rows));
      for (var ri = 0; ri < rows; ri += 1) {
        for (var ci = 0; ci < cols; ci += 1) {
          var x0 = xs[ci];
          var x1 = xs[ci + 1];
          var y0 = ys[ri];
          var y1 = ys[ri + 1];
          if (x1 > x0 && y1 > y0) {
            tiles.push({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, r: ri + 1, c: ci + 1 });
          }
        }
      }
    } else {
      var tw = intValue(twEl, 256, 8, 20000);
      var th = intValue(thEl, 256, 8, 20000);
      var x;
      var y;
      for (x = 0; x < w; x += tw) xs.push(x);
      xs.push(w);
      for (y = 0; y < h; y += th) ys.push(y);
      ys.push(h);
      for (var ri2 = 0; ri2 < ys.length - 1; ri2 += 1) {
        for (var ci2 = 0; ci2 < xs.length - 1; ci2 += 1) {
          tiles.push({
            x: xs[ci2],
            y: ys[ri2],
            w: Math.min(tw, w - xs[ci2]),
            h: Math.min(th, h - ys[ri2]),
            r: ri2 + 1,
            c: ci2 + 1
          });
        }
      }
    }

    return { width: w, height: h, xs: xs, ys: ys, tiles: tiles };
  }

  /* ---------- 预览网格 ---------- */
  function drawLines(ctx, p, dispW, dispH, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    var i;
    for (i = 1; i < p.xs.length - 1; i += 1) {
      var x = Math.round(p.xs[i] / p.width * dispW) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, dispH);
    }
    for (i = 1; i < p.ys.length - 1; i += 1) {
      var y = Math.round(p.ys[i] / p.height * dispH) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(dispW, y);
    }
    ctx.stroke();
  }

  function drawOverlay() {
    if (!state.img) return;
    var dispW = stage.clientWidth;
    var dispH = stage.clientHeight;
    if (!dispW || !dispH) return;

    var dpr = window.devicePixelRatio || 1;
    overlay.width = Math.round(dispW * dpr);
    overlay.height = Math.round(dispH * dpr);
    var ctx = overlay.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, dispW, dispH);

    var p = plan();
    if (!p || p.tiles.length > MAX_TILES) return;

    drawLines(ctx, p, dispW, dispH, 'rgba(255, 255, 255, .8)', 3);
    drawLines(ctx, p, dispW, dispH, 'rgba(29, 111, 242, .95)', 1);
  }

  /* ---------- 状态展示 ---------- */
  function updateCount() {
    if (!state.img) {
      countEl.textContent = '';
      startBtn.disabled = true;
      return;
    }
    var p = plan();
    var w = state.img.naturalWidth;
    var h = state.img.naturalHeight;
    var n = p ? p.tiles.length : 0;
    var html = '原图 ' + w + ' × ' + h + ' px';
    if (n) html += ' · 将切分为 <strong>' + n + '</strong> 块';
    if (n > MAX_TILES) {
      html += ' · 超出上限 ' + MAX_TILES + ' 块，请调大单块尺寸或减少行列';
    }
    countEl.innerHTML = html;
    startBtn.disabled = state.busy || !n || n > MAX_TILES;
  }

  function updateFieldVisibility() {
    var grid = modeEl.value === 'grid';
    var gridFields = document.querySelectorAll('[data-grid]');
    var fixedFields = document.querySelectorAll('[data-fixed]');
    var i;
    for (i = 0; i < gridFields.length; i += 1) {
      gridFields[i].classList.toggle('hidden', !grid);
    }
    for (i = 0; i < fixedFields.length; i += 1) {
      fixedFields[i].classList.toggle('hidden', grid);
    }
  }

  /* ---------- 图片加载 ---------- */
  function handleFiles(files) {
    var file = files && files[0];
    if (!file) return;
    if (files.length > 1) UI.toast('一次只处理一张图片，已选择第一张');
    if (!isImage(file)) {
      UI.toast('请选择图片文件');
      return;
    }

    if (state.url) URL.revokeObjectURL(state.url);
    state.file = file;
    state.img = null;
    state.url = URL.createObjectURL(file);

    drop.classList.add('hidden');
    work.classList.remove('hidden');
    result.classList.add('hidden');
    clearError();
    progress.classList.add('hidden');

    imgEl.onload = function () {
      state.img = imgEl;
      updateCount();
      drawOverlay();
    };
    imgEl.onerror = function () {
      UI.toast('图片无法读取，请换一张试试');
    };
    imgEl.src = state.url;
    updateFieldVisibility();
    updateCount();
  }

  /* ---------- 切图 ---------- */
  function canvasToBlob(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error('图片生成失败'));
      }, 'image/png');
    });
  }

  function updateProgress(value) {
    var v = clamp(value, 0, 100);
    bar.style.width = v + '%';
    pct.textContent = Math.round(v) + '%';
  }

  function start() {
    if (state.busy || !state.img) return;
    if (!window.JSZip) {
      showError('打包组件未加载，请刷新页面或检查网络后重试');
      return;
    }

    var p = plan();
    if (!p || !p.tiles.length) {
      showError('没有可切分的区域，请检查行列数或单块尺寸');
      return;
    }
    if (p.tiles.length > MAX_TILES) {
      showError('切分块数过多（上限 ' + MAX_TILES + ' 块），请调大单块尺寸或减少行列');
      return;
    }

    var total = p.tiles.length;
    var zip = new JSZip();
    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d');
    var done = 0;
    var bytes = 0;

    state.busy = true;
    clearError();
    result.classList.add('hidden');
    progress.classList.remove('hidden');
    updateProgress(0);
    UI.setBusy(startBtn, true, '正在切图…');
    resetBtn.disabled = true;

    function step(index) {
      if (index >= total) return Promise.resolve();
      var tile = p.tiles[index];
      canvas.width = tile.w;
      canvas.height = tile.h;
      ctx.clearRect(0, 0, tile.w, tile.h);
      ctx.drawImage(state.img, tile.x, tile.y, tile.w, tile.h, 0, 0, tile.w, tile.h);

      return canvasToBlob(canvas).then(function (blob) {
        zip.file('tile-r' + tile.r + '-c' + tile.c + '.png', blob);
        bytes += blob.size;
        done += 1;
        updateProgress(done / total * 85);
        return step(index + 1);
      });
    }

    step(0).then(function () {
      return zip.generateAsync({ type: 'blob', compression: 'STORE' }, function (meta) {
        updateProgress(85 + meta.percent * 0.15);
      });
    }).then(function (blob) {
      var name = UI.baseName(state.file ? state.file.name : 'image') + '-tiles.zip';
      UI.downloadBlob(blob, name);
      result.textContent = '已生成 ' + total + ' 块 PNG，图片合计 ' + UI.fmtSize(bytes) +
        '，ZIP 大小 ' + UI.fmtSize(blob.size) + '。';
      result.classList.remove('hidden');
      UI.toast('ZIP 已生成');
    }).catch(function (err) {
      showError('切图失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      state.busy = false;
      UI.setBusy(startBtn, false);
      resetBtn.disabled = false;
      progress.classList.add('hidden');
      updateCount();
    });
  }

  /* ---------- 事件 ---------- */
  UI.bindDropzone(drop, input, handleFiles);

  modeEl.addEventListener('change', function () {
    updateFieldVisibility();
    updateCount();
    drawOverlay();
  });

  [rowsEl, colsEl, twEl, thEl].forEach(function (el) {
    el.addEventListener('input', function () {
      updateCount();
      drawOverlay();
    });
  });

  startBtn.addEventListener('click', start);

  resetBtn.addEventListener('click', function () {
    if (!state.busy) input.click();
  });

  if (window.ResizeObserver) {
    new window.ResizeObserver(function () { drawOverlay(); }).observe(stage);
  } else {
    window.addEventListener('resize', drawOverlay);
  }

  updateFieldVisibility();
})();
