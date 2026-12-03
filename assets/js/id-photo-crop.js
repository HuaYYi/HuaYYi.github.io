/* ============================================================
   id-photo-crop.js —— 证件照裁剪（缩放 + 拖动）
   依赖：tool-utils.js
   · 输出按 300 DPI：px = mm / 25.4 * 300
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var DPI = 300;
  var MAX_PREVIEW_W = 280;
  var MAX_PREVIEW_H = 400;

  var PRESETS = {
    in1: { key: 'in1', mmW: 25, mmH: 35 },
    in2: { key: 'in2', mmW: 35, mmH: 49 },
    small2: { key: 'small2', mmW: 33, mmH: 48 },
    us: { key: 'us', mmW: 51, mmH: 51 }
  };

  var state = {
    img: null,
    file: null,
    preset: 'in1',
    outW: 0,
    outH: 0,
    imgW: 0,
    imgH: 0,
    baseScale: 1,
    zoom: 1,
    dx: 0,
    dy: 0,
    busy: false,
    dragging: false,
    startX: 0,
    startY: 0,
    startDx: 0,
    startDy: 0
  };

  var drop = $('ip-drop');
  var input = $('ip-file');
  var work = $('ip-work');
  var canvas = $('ip-canvas');
  var info = $('ip-info');
  var errorBox = $('ip-error');
  var downloadBtn = $('ip-download');

  /* ---------- 提示 ---------- */
  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  /* ---------- 尺寸 ---------- */
  function mmToPx(mm) {
    return Math.round(mm / 25.4 * DPI);
  }

  function applyPreset() {
    var preset = PRESETS[state.preset] || PRESETS.in1;
    state.outW = mmToPx(preset.mmW);
    state.outH = mmToPx(preset.mmH);
    if (state.img) {
      state.baseScale = Math.max(state.outW / state.imgW, state.outH / state.imgH);
    }
    state.zoom = 1;
    state.dx = 0;
    state.dy = 0;
    $('ip-zoom').value = '100';
    $('ip-zoom-label').textContent = '100%';
    clampOffsets();
  }

  function clampOffsets() {
    if (!state.img) return;
    var scale = state.baseScale * state.zoom;
    var maxX = Math.max(0, (state.imgW * scale - state.outW) / 2);
    var maxY = Math.max(0, (state.imgH * scale - state.outH) / 2);
    if (state.dx > maxX) state.dx = maxX;
    if (state.dx < -maxX) state.dx = -maxX;
    if (state.dy > maxY) state.dy = maxY;
    if (state.dy < -maxY) state.dy = -maxY;
  }

  /* ---------- 绘制 ---------- */
  function draw(ctx, factor) {
    var outW = state.outW;
    var outH = state.outH;
    var w = outW * factor;
    var h = outH * factor;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    if (!state.img) return;

    var scale = state.baseScale * state.zoom;
    var x = (outW - state.imgW * scale) / 2 + state.dx;
    var y = (outH - state.imgH * scale) / 2 + state.dy;

    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(state.img, x * factor, y * factor, state.imgW * scale * factor, state.imgH * scale * factor);
  }

  function renderPreview() {
    if (!state.img) return;

    var factor = Math.min(1, MAX_PREVIEW_W / state.outW, MAX_PREVIEW_H / state.outH);
    var previewW = Math.max(1, Math.round(state.outW * factor));
    var previewH = Math.max(1, Math.round(state.outH * factor));

    canvas.width = previewW;
    canvas.height = previewH;
    draw(canvas.getContext('2d'), factor);

    var preset = PRESETS[state.preset];
    var warn = '';
    if (state.imgW * state.imgH < state.outW * state.outH) {
      warn = ' <span class="warn">原图分辨率低于输出尺寸，可能略显模糊</span>';
    }
    info.innerHTML = '输出 ' + state.outW + ' × ' + state.outH + ' px · ' +
      preset.mmW + ' × ' + preset.mmH + ' mm · 300 DPI' + warn;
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
      state.file = file;
      state.img = img;
      state.imgW = img.naturalWidth;
      state.imgH = img.naturalHeight;
      if (!state.imgW || !state.imgH) throw new Error('图片尺寸无效');

      $('ip-name').textContent = file.name;
      $('ip-meta').textContent = state.imgW + ' × ' + state.imgH + ' px · ' + UI.fmtSize(file.size);

      drop.classList.add('hidden');
      work.classList.remove('hidden');

      applyPreset();
      renderPreview();
    }).catch(function (err) {
      UI.toast('图片读取失败：' + (err && err.message ? err.message : '文件可能已损坏'));
    });
  }

  function resetAll() {
    if (state.busy) return;
    state.img = null;
    state.file = null;
    state.imgW = 0;
    state.imgH = 0;
    state.dx = 0;
    state.dy = 0;
    state.zoom = 1;
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    clearError();
  }

  /* ---------- 拖动 ---------- */
  function pointFromEvent(e) {
    var rect = canvas.getBoundingClientRect();
    var ratioX = state.outW / (rect.width || 1);
    var ratioY = state.outH / (rect.height || 1);
    return {
      x: (e.clientX - rect.left) * ratioX,
      y: (e.clientY - rect.top) * ratioY
    };
  }

  canvas.addEventListener('pointerdown', function (e) {
    if (!state.img || state.busy) return;
    e.preventDefault();
    state.dragging = true;
    var point = pointFromEvent(e);
    state.startX = point.x;
    state.startY = point.y;
    state.startDx = state.dx;
    state.startDy = state.dy;
    canvas.classList.add('dragging');
    if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', function (e) {
    if (!state.dragging) return;
    var point = pointFromEvent(e);
    state.dx = state.startDx + (point.x - state.startX);
    state.dy = state.startDy + (point.y - state.startY);
    clampOffsets();
    renderPreview();
  });

  function endDrag(e) {
    if (!state.dragging) return;
    state.dragging = false;
    canvas.classList.remove('dragging');
    if (canvas.releasePointerCapture && e && e.pointerId != null) {
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
    }
  }

  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  /* ---------- 下载 ---------- */
  function download() {
    if (!state.img || state.busy) return;

    state.busy = true;
    UI.setBusy(downloadBtn, true, '正在生成…');

    var out = document.createElement('canvas');
    out.width = state.outW;
    out.height = state.outH;
    draw(out.getContext('2d'), 1);

    out.toBlob(function (blob) {
      state.busy = false;
      UI.setBusy(downloadBtn, false);
      if (!blob) {
        showError('图片生成失败，请重试');
        return;
      }
      var stem = UI.baseName(state.file ? state.file.name : 'id-photo');
      UI.downloadBlob(blob, stem + '-id-' + state.preset + '.png');
      UI.toast('证件照已生成');
    }, 'image/png');
  }

  /* ---------- 事件 ---------- */
  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });

  $('ip-reset').addEventListener('click', resetAll);

  $('ip-preset').addEventListener('change', function () {
    state.preset = this.value;
    applyPreset();
    renderPreview();
  });

  $('ip-zoom').addEventListener('input', function () {
    state.zoom = Math.max(1, Math.min(3, Number(this.value) / 100));
    $('ip-zoom-label').textContent = Math.round(state.zoom * 100) + '%';
    clampOffsets();
    renderPreview();
  });

  $('ip-center').addEventListener('click', function () {
    state.zoom = 1;
    state.dx = 0;
    state.dy = 0;
    $('ip-zoom').value = '100';
    $('ip-zoom-label').textContent = '100%';
    renderPreview();
  });

  downloadBtn.addEventListener('click', download);
})();
