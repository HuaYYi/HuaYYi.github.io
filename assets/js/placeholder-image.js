/* ============================================================
   placeholder-image.js —— 生成占位图片并导出
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var MIME = {
    png: 'image/png',
    jpeg: 'image/jpeg',
    webp: 'image/webp'
  };

  var EXT = { png: 'png', jpeg: 'jpg', webp: 'webp' };

  var FONT_FAMILY = '-apple-system, "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif';

  var state = { timer: null, width: 0, height: 0 };

  var presetEl = $('ph-preset');
  var widthEl = $('ph-w');
  var heightEl = $('ph-h');
  var bgEl = $('ph-bg');
  var fgEl = $('ph-fg');
  var sizeEl = $('ph-size');
  var formatEl = $('ph-format');
  var textEl = $('ph-text');
  var canvas = $('ph-canvas');
  var noteEl = $('ph-note');
  var errorBox = $('ph-error');
  var downloadBtn = $('ph-download');

  function clampNumber(value, min, max, fallback) {
    var number = Number(value);
    if (!isFinite(number)) number = fallback;
    return Math.min(max, Math.max(min, Math.round(number)));
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function draw() {
    var width = clampNumber(widthEl.value, 16, 5000, 800);
    var height = clampNumber(heightEl.value, 16, 5000, 600);
    var fontSize = clampNumber(sizeEl.value, 8, 600, 64);
    var text = textEl.value.trim() || (width + ' × ' + height);
    var bg = bgEl.value || '#e5e7eb';
    var fg = fgEl.value || '#6b7280';

    canvas.width = width;
    canvas.height = height;

    var ctx = canvas.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    ctx.font = '600 ' + fontSize + 'px ' + FONT_FAMILY;
    var maxWidth = width * 0.9;
    var measured = ctx.measureText(text).width;
    if (measured > maxWidth && measured > 0) {
      fontSize = Math.max(8, Math.floor(fontSize * maxWidth / measured));
      ctx.font = '600 ' + fontSize + 'px ' + FONT_FAMILY;
    }

    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2, height / 2);

    state.width = width;
    state.height = height;
    noteEl.textContent = width + ' × ' + height + ' 像素 · ' + formatEl.value.toUpperCase();
    clearError();
  }

  function scheduleDraw() {
    clearTimeout(state.timer);
    state.timer = setTimeout(draw, 120);
  }

  function applyPreset() {
    var value = presetEl.value;
    if (value === 'custom') return;
    var parts = value.split('x');
    widthEl.value = parts[0];
    heightEl.value = parts[1];
    draw();
  }

  function markCustom() {
    presetEl.value = 'custom';
  }

  function download() {
    if (!state.width || !state.height) return;

    var format = formatEl.value;
    var mime = MIME[format] || MIME.png;
    var name = 'placeholder-' + state.width + 'x' + state.height + '.' + (EXT[format] || 'png');

    UI.setBusy(downloadBtn, true, '导出中…');
    clearError();

    var done = function () { UI.setBusy(downloadBtn, false); };

    if (!canvas.toBlob) {
      try {
        var link = document.createElement('a');
        link.href = canvas.toDataURL(mime, 0.92);
        link.download = name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        UI.toast('图片已开始下载');
      } catch (err) {
        showError('导出失败：' + (err && err.message ? err.message : String(err)));
      }
      done();
      return;
    }

    canvas.toBlob(function (blob) {
      if (!blob) {
        showError('导出失败，请重试或更换导出格式');
        done();
        return;
      }
      if (format === 'webp' && blob.type !== 'image/webp') {
        UI.downloadBlob(blob, 'placeholder-' + state.width + 'x' + state.height + '.png');
        UI.toast('当前浏览器不支持 WebP，已改为导出 PNG');
      } else {
        UI.downloadBlob(blob, name);
        UI.toast('图片已开始下载');
      }
      done();
    }, mime, 0.92);
  }

  presetEl.addEventListener('change', applyPreset);
  widthEl.addEventListener('input', function () {
    markCustom();
    scheduleDraw();
  });
  heightEl.addEventListener('input', function () {
    markCustom();
    scheduleDraw();
  });
  bgEl.addEventListener('input', scheduleDraw);
  fgEl.addEventListener('input', scheduleDraw);
  sizeEl.addEventListener('input', scheduleDraw);
  textEl.addEventListener('input', scheduleDraw);
  formatEl.addEventListener('change', draw);
  downloadBtn.addEventListener('click', download);

  draw();
})();
