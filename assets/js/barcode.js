/* ============================================================
   barcode.js —— 实时生成一维条形码，可下载 PNG
   依赖：JsBarcode（window.JsBarcode）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var RULES = {
    CODE128: {
      test: /^[\x20-\x7E]+$/,
      hint: '仅支持标准 ASCII 字符（字母、数字与常见符号）'
    },
    EAN13: {
      test: /^\d{12,13}$/,
      hint: '需要 12 或 13 位数字'
    },
    EAN8: {
      test: /^\d{7,8}$/,
      hint: '需要 7 或 8 位数字'
    },
    UPC: {
      test: /^\d{11,12}$/,
      hint: '需要 11 或 12 位数字'
    },
    CODE39: {
      test: /^[0-9A-Z\-. $/+%]+$/,
      hint: '仅支持数字、大写字母和 - . 空格 $ / + %'
    },
    ITF14: {
      test: /^\d{13,14}$/,
      hint: '需要 13 或 14 位数字'
    }
  };

  var HINTS = {
    CODE128: '支持标准 ASCII 字符，长度不限，通用性最好。',
    EAN13: '需要 12 或 13 位数字，常用于商品条码。',
    EAN8: '需要 7 或 8 位数字，用于小包装商品。',
    UPC: '需要 11 或 12 位数字，北美商品条码。',
    CODE39: '仅支持数字、大写字母和 - . 空格 $ / + %。',
    ITF14: '需要 13 或 14 位数字，常用于物流箱码。'
  };

  var state = { timer: null, rendered: false, value: '', options: null };

  var contentEl = $('bc-content');
  var formatEl = $('bc-format');
  var widthEl = $('bc-width');
  var heightEl = $('bc-height');
  var displayEl = $('bc-display');
  var bgEl = $('bc-bg');
  var fgEl = $('bc-fg');
  var svgEl = $('bc-svg');
  var noteEl = $('bc-note');
  var hintEl = $('bc-format-hint');
  var errorBox = $('bc-error');
  var downloadBtn = $('bc-download');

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

  function clearPreview(message) {
    svgEl.innerHTML = '';
    svgEl.removeAttribute('width');
    svgEl.removeAttribute('height');
    state.rendered = false;
    state.value = '';
    state.options = null;
    downloadBtn.disabled = true;
    noteEl.textContent = message || '输入内容后实时生成';
  }

  function currentOptions() {
    return {
      format: formatEl.value,
      width: clampNumber(widthEl.value, 1, 6, 2),
      height: clampNumber(heightEl.value, 30, 200, 90),
      displayValue: displayEl.checked,
      background: bgEl.value || '#ffffff',
      lineColor: fgEl.value || '#111827',
      margin: 10,
      fontSize: 18,
      textMargin: 4
    };
  }

  function render() {
    var raw = contentEl.value.trim();
    var format = formatEl.value;
    clearError();

    if (!raw) {
      clearPreview('输入内容后实时生成');
      return;
    }

    if (!window.JsBarcode) {
      clearPreview('');
      downloadBtn.disabled = true;
      showError('条形码组件加载失败，请刷新页面或检查网络');
      return;
    }

    var rule = RULES[format] || RULES.CODE128;
    if (!rule.test.test(raw)) {
      clearPreview('');
      showError(format + ' 内容无效：' + rule.hint);
      return;
    }

    var options = currentOptions();

    svgEl.innerHTML = '';
    try {
      window.JsBarcode(svgEl, raw, options);
    } catch (err) {
      clearPreview('');
      showError('无法生成 ' + format + ' 条形码，请检查位数或校验位');
      return;
    }

    state.rendered = true;
    state.value = raw;
    state.options = options;
    downloadBtn.disabled = false;
    noteEl.textContent = format + ' · ' + raw.length + ' 个字符';
  }

  function scheduleRender() {
    clearTimeout(state.timer);
    state.timer = setTimeout(render, 160);
  }

  function download() {
    if (!state.rendered || !window.JsBarcode) return;
    UI.setBusy(downloadBtn, true, '导出中…');

    var canvas = document.createElement('canvas');
    try {
      window.JsBarcode(canvas, state.value, state.options);
    } catch (err) {
      showError('PNG 导出失败：' + (err && err.message ? err.message : String(err)));
      UI.setBusy(downloadBtn, false);
      return;
    }

    var done = function () { UI.setBusy(downloadBtn, false); };

    if (canvas.toBlob) {
      canvas.toBlob(function (blob) {
        if (blob) {
          UI.downloadBlob(blob, 'barcode.png');
          UI.toast('PNG 已开始下载');
        } else {
          showError('PNG 导出失败，请重试');
        }
        done();
      }, 'image/png');
      return;
    }

    try {
      var link = document.createElement('a');
      link.href = canvas.toDataURL('image/png');
      link.download = 'barcode.png';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      UI.toast('PNG 已开始下载');
    } catch (err) {
      showError('PNG 导出失败：' + (err && err.message ? err.message : String(err)));
    }
    done();
  }

  formatEl.addEventListener('change', function () {
    hintEl.textContent = HINTS[formatEl.value] || '';
    render();
  });
  contentEl.addEventListener('input', scheduleRender);
  widthEl.addEventListener('input', scheduleRender);
  heightEl.addEventListener('input', scheduleRender);
  displayEl.addEventListener('change', render);
  bgEl.addEventListener('input', scheduleRender);
  fgEl.addEventListener('input', scheduleRender);
  downloadBtn.addEventListener('click', download);

  hintEl.textContent = HINTS[formatEl.value] || '';
  render();
})();
