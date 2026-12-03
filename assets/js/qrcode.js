/* ============================================================
   qrcode.js —— 实时生成二维码，可叠加中心 Logo
   依赖：qrcode-generator（window.qrcode）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var DEFAULT_SIZE = 320;

  var state = {
    logoImg: null,
    rendered: false,
    timer: null
  };

  var canvas = $('qr-canvas');
  var textEl = $('qr-text');
  var sizeEl = $('qr-size');
  var marginEl = $('qr-margin');
  var ecEl = $('qr-ec');
  var fgEl = $('qr-fg');
  var bgEl = $('qr-bg');
  var noteEl = $('qr-note');
  var errorBox = $('qr-error');
  var downloadBtn = $('qr-download');
  var copyBtn = $('qr-copy');
  var logoFile = $('qr-logo-file');
  var logoPick = $('qr-logo-pick');
  var logoClear = $('qr-logo-clear');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function setEnabled(enabled) {
    downloadBtn.disabled = !enabled;
    copyBtn.disabled = !enabled;
  }

  function clampNumber(value, min, max, fallback) {
    var number = Number(value);
    if (!isFinite(number)) number = fallback;
    return Math.min(max, Math.max(min, Math.round(number)));
  }

  function clearCanvas() {
    canvas.width = DEFAULT_SIZE;
    canvas.height = DEFAULT_SIZE;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    state.rendered = false;
  }

  function roundRectPath(ctx, x, y, width, height, radius) {
    var r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  function drawLogo() {
    var img = state.logoImg;
    if (!img) return;

    var ctx = canvas.getContext('2d');
    var full = canvas.width;
    var logoSize = Math.round(full * 0.22);
    var padding = Math.round(logoSize * 0.14);
    var plate = logoSize + padding * 2;
    var plateX = (full - plate) / 2;
    var plateY = (full - plate) / 2;

    ctx.save();
    roundRectPath(ctx, plateX, plateY, plate, plate, Math.round(plate * 0.18));
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    var iw = img.naturalWidth || img.width || 0;
    var ih = img.naturalHeight || img.height || 0;
    if (!iw || !ih) return;

    var scale = Math.min(logoSize / iw, logoSize / ih);
    var drawW = iw * scale;
    var drawH = ih * scale;
    var drawX = plateX + padding + (logoSize - drawW) / 2;
    var drawY = plateY + padding + (logoSize - drawH) / 2;

    ctx.drawImage(img, drawX, drawY, drawW, drawH);
  }

  function render() {
    var text = textEl.value;
    if (!text.trim()) {
      clearCanvas();
      setEnabled(false);
      clearError();
      noteEl.textContent = '输入内容后实时生成';
      return;
    }

    if (!window.qrcode) {
      showError('二维码组件加载失败，请刷新页面或检查网络');
      setEnabled(false);
      return;
    }

    var size = clampNumber(sizeEl.value, 96, 2048, DEFAULT_SIZE);
    var margin = clampNumber(marginEl.value, 0, 10, 2);

    clearError();
    try {
      var qr = window.qrcode(0, ecEl.value || 'M');
      qr.addData(text);
      qr.make();

      var count = qr.getModuleCount();
      var cell = Math.max(1, Math.floor(size / (count + margin * 2)));
      var offset = Math.floor((size - cell * count) / 2);
      var ctx = canvas.getContext('2d');

      canvas.width = size;
      canvas.height = size;
      ctx.fillStyle = bgEl.value || '#ffffff';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = fgEl.value || '#111827';
      for (var row = 0; row < count; row += 1) {
        for (var col = 0; col < count; col += 1) {
          if (qr.isDark(row, col)) {
            ctx.fillRect(offset + col * cell, offset + row * cell, cell, cell);
          }
        }
      }

      if (state.logoImg) drawLogo();
      state.rendered = true;
      setEnabled(true);
      noteEl.textContent = state.logoImg
        ? '已叠加中心 Logo；建议使用 H 级纠错以保证可扫描'
        : '尺寸 ' + canvas.width + ' × ' + canvas.height + ' 像素';
    } catch (err) {
      state.rendered = false;
      setEnabled(false);
      showError('生成失败：' + (err && err.message ? err.message : String(err)));
    }
  }

  function scheduleRender() {
    clearTimeout(state.timer);
    state.timer = setTimeout(render, 180);
  }

  /* ---------- Logo ---------- */
  function loadLogo(file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) {
      showError('请选择图片文件作为 Logo');
      return;
    }

    UI.readDataUrl(file).then(function (url) {
      return UI.loadImage(url).then(function (img) {
        return { url: url, img: img };
      });
    }).then(function (res) {
      state.logoImg = res.img;
      logoClear.classList.remove('hidden');
      scheduleRender();
    }).catch(function (err) {
      showError('Logo 读取失败：' + (err && err.message ? err.message : '请换一张图片重试'));
    });
  }

  function clearLogo() {
    state.logoImg = null;
    logoClear.classList.add('hidden');
    logoFile.value = '';
    render();
  }

  /* ---------- 复制 ---------- */
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () {
        return true;
      }, function () {
        legacyCopy(text);
        return true;
      });
    }
    return new Promise(function (resolve, reject) {
      try {
        legacyCopy(text);
        resolve(true);
      } catch (err) {
        reject(err);
      }
    });
  }

  function legacyCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, area.value.length);
    var ok = document.execCommand('copy');
    document.body.removeChild(area);
    if (!ok) throw new Error('复制失败');
  }

  /* ---------- 下载 ---------- */
  function download() {
    if (!state.rendered) return;
    UI.setBusy(downloadBtn, true, '导出中…');

    var done = function () {
      UI.setBusy(downloadBtn, false);
    };

    if (canvas.toBlob) {
      canvas.toBlob(function (blob) {
        if (blob) {
          UI.downloadBlob(blob, 'qrcode.png');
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
      link.download = 'qrcode.png';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      UI.toast('PNG 已开始下载');
    } catch (err) {
      showError('PNG 导出失败：' + (err && err.message ? err.message : String(err)));
    }
    done();
  }

  /* ---------- 事件 ---------- */
  textEl.addEventListener('input', scheduleRender);
  sizeEl.addEventListener('input', scheduleRender);
  marginEl.addEventListener('input', scheduleRender);
  ecEl.addEventListener('change', render);
  fgEl.addEventListener('input', scheduleRender);
  bgEl.addEventListener('input', scheduleRender);

  logoPick.addEventListener('click', function () { logoFile.click(); });
  logoFile.addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    e.target.value = '';
    loadLogo(file);
  });
  logoClear.addEventListener('click', clearLogo);

  downloadBtn.addEventListener('click', download);
  copyBtn.addEventListener('click', function () {
    copyText(textEl.value).then(function () {
      UI.toast('内容已复制');
    }).catch(function () {
      UI.toast('复制失败，请手动选择');
    });
  });

  clearCanvas();
  setEnabled(false);

  if (!window.qrcode) {
    showError('二维码组件加载失败，请刷新页面或检查网络');
  }
})();
