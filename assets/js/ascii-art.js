/* ============================================================
   ascii-art.js —— 图片转 ASCII 字符画
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var CHARSETS = {
    classic: '@%#*+=-:. ',
    simple: '@#*+=-:. ',
    block: '█▓▒░ '
  };

  var MAX_ROWS = 300;

  var state = {
    file: null,
    url: '',
    img: null,
    plain: ''
  };

  var drop = $('aa-drop');
  var input = $('aa-file');
  var work = $('aa-work');
  var thumb = $('aa-thumb');
  var out = $('aa-out');
  var meta = $('aa-meta');
  var errorBox = $('aa-error');
  var widthEl = $('aa-width');
  var widthLabel = $('aa-width-label');
  var charsetEl = $('aa-charset');
  var colorEl = $('aa-color');
  var invertEl = $('aa-invert');
  var fontEl = $('aa-font');
  var fontLabel = $('aa-font-label');
  var copyBtn = $('aa-copy');
  var downloadBtn = $('aa-download');
  var resetBtn = $('aa-reset');
  var timer = null;

  function isImage(file) {
    if (!file) return false;
    if (/^image\//.test(file.type || '')) return true;
    return /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name || '');
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function clamp(value, min, max) {
    if (!isFinite(value)) return min;
    return Math.min(max, Math.max(min, value));
  }

  function applyFont() {
    var size = parseInt(fontEl.value, 10) || 12;
    out.style.fontSize = size + 'px';
    fontLabel.textContent = size;
  }

  /* ---------- 渲染 ---------- */
  function render() {
    if (!state.img) return;
    var img = state.img;
    var w = img.naturalWidth;
    var h = img.naturalHeight;
    if (!w || !h) return;

    var cols = clamp(parseInt(widthEl.value, 10) || 100, 40, 200);
    var rows = Math.round(cols * (h / w) * 0.5);
    rows = clamp(rows, 1, MAX_ROWS);

    var canvas = document.createElement('canvas');
    canvas.width = cols;
    canvas.height = rows;
    var ctx = canvas.getContext('2d');
    /* 透明区域按白色（纸面）处理，避免默认为黑色 */
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cols, rows);
    ctx.drawImage(img, 0, 0, cols, rows);

    var data;
    try {
      data = ctx.getImageData(0, 0, cols, rows).data;
    } catch (err) {
      showError('无法读取图片像素，请换一张图片试试');
      return;
    }
    clearError();

    var charset = CHARSETS[charsetEl.value] || CHARSETS.classic;
    var levels = charset.length;
    var invert = invertEl.checked;
    var colorMode = colorEl.value === 'color';

    var textLines = [];
    var htmlLines = [];

    for (var y = 0; y < rows; y += 1) {
      var line = '';
      var html = '';
      for (var x = 0; x < cols; x += 1) {
        var i = (y * cols + x) * 4;
        var r = data[i];
        var g = data[i + 1];
        var b = data[i + 2];
        var luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        var t = invert ? (1 - luma / 255) : (luma / 255);
        var idx = Math.min(levels - 1, Math.floor(t * levels));
        var ch = charset.charAt(idx);
        line += ch;
        if (colorMode) {
          if (ch === ' ') {
            html += ' ';
          } else {
            html += '<span style="color:rgb(' + r + ',' + g + ',' + b + ')">' + ch + '</span>';
          }
        }
      }
      textLines.push(line);
      if (colorMode) htmlLines.push(html);
    }

    state.plain = textLines.join('\n');
    if (colorMode) out.innerHTML = htmlLines.join('\n');
    else out.textContent = state.plain;

    applyFont();
    meta.textContent = cols + ' × ' + rows + ' 字符';
  }

  function scheduleRender() {
    clearTimeout(timer);
    timer = setTimeout(render, 120);
  }

  /* ---------- 文件 ---------- */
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
    state.plain = '';
    state.url = URL.createObjectURL(file);

    drop.classList.add('hidden');
    work.classList.remove('hidden');
    out.textContent = '';
    meta.textContent = '';
    clearError();

    thumb.onload = function () {
      state.img = thumb;
      render();
    };
    thumb.onerror = function () {
      showError('图片无法读取，请换一张试试');
    };
    thumb.src = state.url;
  }

  /* ---------- 复制 ---------- */
  function legacyCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.top = '0';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (err) {
      ok = false;
    }
    document.body.removeChild(area);
    return ok;
  }

  function copyText(text) {
    return new Promise(function (resolve, reject) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(resolve, function () {
          if (legacyCopy(text)) resolve();
          else reject(new Error('copy failed'));
        });
        return;
      }
      if (legacyCopy(text)) resolve();
      else reject(new Error('copy failed'));
    });
  }

  /* ---------- 事件 ---------- */
  UI.bindDropzone(drop, input, handleFiles);

  widthEl.addEventListener('input', function () {
    widthLabel.textContent = widthEl.value;
    scheduleRender();
  });

  charsetEl.addEventListener('change', scheduleRender);
  colorEl.addEventListener('change', scheduleRender);
  invertEl.addEventListener('change', scheduleRender);

  fontEl.addEventListener('input', function () {
    applyFont();
  });

  copyBtn.addEventListener('click', function () {
    if (!state.plain) {
      UI.toast('还没有生成内容');
      return;
    }
    copyText(state.plain).then(function () {
      UI.toast('文本已复制');
    }).catch(function () {
      UI.toast('复制失败，请手动选择文本');
    });
  });

  downloadBtn.addEventListener('click', function () {
    if (!state.plain) {
      UI.toast('还没有生成内容');
      return;
    }
    var name = UI.baseName(state.file ? state.file.name : 'image') + '-ascii.txt';
    var blob = new Blob([state.plain], { type: 'text/plain;charset=utf-8' });
    UI.downloadBlob(blob, name);
    UI.toast('TXT 已下载');
  });

  resetBtn.addEventListener('click', function () {
    input.click();
  });

  applyFont();
})();
