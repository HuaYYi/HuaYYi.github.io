/* ============================================================
   festival-avatar.js —— 节日头像（SVG 圆环与角标）
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var SIZE = 512;
  var CENTER = SIZE / 2;
  var OUTER = 250;
  var FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Helvetica Neue",Arial,sans-serif';

  var THEMES = {
    newyear: { ring: '#d32f2f', accent: '#ffcf5c', badge: '#d32f2f', text: '#ffffff', name: '新年红' },
    christmas: { ring: '#1b6b45', accent: '#f2c14e', badge: '#1b6b45', text: '#ffffff', name: '圣诞绿' },
    birthday: { ring: '#e0a93c', accent: '#fff3c4', badge: '#e0a93c', text: '#4a3200', name: '生日金' },
    national: { ring: '#c81f2e', accent: '#f7cb45', badge: '#c81f2e', text: '#ffffff', name: '国庆红' }
  };

  var state = { img: null, busy: false, ready: false, token: 0 };

  var drop = $('fa-drop');
  var input = $('fa-file');
  var work = $('fa-work');
  var nameEl = $('fa-name');
  var metaEl = $('fa-meta');
  var canvas = $('fa-canvas');
  var themeSelect = $('fa-theme');
  var shapeSelect = $('fa-shape');
  var ringInput = $('fa-ring');
  var ringLabel = $('fa-ring-label');
  var badgeInput = $('fa-badge');
  var downloadBtn = $('fa-download');
  var resetBtn = $('fa-reset');
  var errorBox = $('fa-error');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function escapeXml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function drawCover(ctx, img, dx, dy, dw, dh) {
    var iw = img.naturalWidth || img.width;
    var ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;
    var scale = Math.max(dw / iw, dh / ih);
    var sw = dw / scale;
    var sh = dh / scale;
    var sx = (iw - sw) / 2;
    var sy = (ih - sh) / 2;
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  }

  /* 量取文字宽度，用于角标字号自适应 */
  function measureBadge(text, fontSize) {
    var measureCanvas = document.createElement('canvas');
    var ctx = measureCanvas.getContext('2d');
    ctx.font = '700 ' + fontSize + 'px ' + FONT;
    return ctx.measureText(text).width;
  }

  function cornerPath(angleDeg, radius) {
    var angle = angleDeg * Math.PI / 180;
    var x = CENTER + Math.cos(angle) * radius;
    var y = CENTER + Math.sin(angle) * radius;
    var rotate = angleDeg + 45;
    return '<path d="M0,-21 L21,0 L0,21 L-21,0 Z" transform="translate(' +
      x.toFixed(2) + ' ' + y.toFixed(2) + ') rotate(' + rotate.toFixed(2) + ')"/>';
  }

  /* 用 SVG 绘制外框、圆环/方框与角标，再叠加到头像上 */
  function buildOverlay(theme, ring, badgeText, shape) {
    var ringR = OUTER - ring / 2;
    var isSquare = shape === 'square';
    var badgeR = isSquare ? 52 : 56;
    var bx;
    var by;

    if (isSquare) {
      bx = SIZE - 80;
      by = SIZE - 80;
    } else {
      var badgeAngle = 45 * Math.PI / 180;
      bx = CENTER + Math.cos(badgeAngle) * ringR;
      by = CENTER + Math.sin(badgeAngle) * ringR;
    }

    var fontSize = isSquare ? 30 : 34;
    var maxWidth = badgeR * 2 - 22;
    var textW = measureBadge(badgeText, fontSize);
    if (textW > maxWidth) {
      fontSize = Math.max(14, Math.floor(fontSize * maxWidth / textW));
    }

    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + SIZE + '" height="' + SIZE +
      '" viewBox="0 0 ' + SIZE + ' ' + SIZE + '">';

    if (isSquare) {
      var outerX = CENTER - OUTER + 1.5;
      var outerSize = (OUTER - 1.5) * 2;
      var ringX = CENTER - ringR;
      var ringSize = ringR * 2;
      svg += '<rect x="' + outerX.toFixed(2) + '" y="' + outerX.toFixed(2) +
        '" width="' + outerSize.toFixed(2) + '" height="' + outerSize.toFixed(2) +
        '" rx="14" fill="none" stroke="' + theme.accent + '" stroke-width="3"/>';
      svg += '<rect x="' + ringX.toFixed(2) + '" y="' + ringX.toFixed(2) +
        '" width="' + ringSize.toFixed(2) + '" height="' + ringSize.toFixed(2) +
        '" rx="8" fill="none" stroke="' + theme.ring + '" stroke-width="' + ring + '"/>';
    } else {
      svg += '<circle cx="' + CENTER + '" cy="' + CENTER + '" r="' + (OUTER - 1.5) +
        '" fill="none" stroke="' + theme.accent + '" stroke-width="3"/>';
      svg += '<circle cx="' + CENTER + '" cy="' + CENTER + '" r="' + ringR +
        '" fill="none" stroke="' + theme.ring + '" stroke-width="' + ring + '"/>';
      svg += '<g fill="' + theme.accent + '" stroke="' + theme.ring + '" stroke-width="3">' +
        cornerPath(135, ringR) +
        cornerPath(225, ringR) +
        cornerPath(315, ringR) +
        '</g>';
    }

    svg += '<circle cx="' + bx.toFixed(2) + '" cy="' + by.toFixed(2) + '" r="' + badgeR +
      '" fill="' + theme.badge + '" stroke="#ffffff" stroke-width="6"/>' +
      '<circle cx="' + bx.toFixed(2) + '" cy="' + by.toFixed(2) + '" r="' + (badgeR - 3) +
      '" fill="none" stroke="' + theme.accent + '" stroke-width="2"/>' +
      '<text x="' + bx.toFixed(2) + '" y="' + by.toFixed(2) +
      '" text-anchor="middle" dominant-baseline="central" font-family="PingFang SC, Microsoft YaHei, Helvetica Neue, Arial, sans-serif"' +
      ' font-size="' + fontSize + '" font-weight="700" fill="' + theme.text + '">' +
      escapeXml(badgeText) + '</text>' +
      '</svg>';

    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function render() {
    ringLabel.textContent = ringInput.value + 'px';
    if (!state.img) return;

    var theme = THEMES[themeSelect.value] || THEMES.newyear;
    var ring = Number(ringInput.value) || 24;
    var badgeText = badgeInput.value.replace(/^\s+|\s+$/g, '') || '2027';
    var shape = shapeSelect && shapeSelect.value === 'square' ? 'square' : 'circle';

    state.token += 1;
    var token = state.token;
    state.ready = false;

    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, SIZE, SIZE);

    var avatarR = Math.max(24, OUTER - ring);
    var avatarX = CENTER - avatarR;
    var avatarY = CENTER - avatarR;
    var avatarSize = avatarR * 2;

    /* 按所选形状裁切头像 */
    ctx.save();
    ctx.beginPath();
    if (shape === 'square') {
      ctx.rect(avatarX, avatarY, avatarSize, avatarSize);
    } else {
      ctx.arc(CENTER, CENTER, avatarR, 0, Math.PI * 2);
    }
    ctx.closePath();
    ctx.clip();
    drawCover(ctx, state.img, avatarX, avatarY, avatarSize, avatarSize);
    ctx.restore();

    /* 头像内描边 */
    ctx.beginPath();
    if (shape === 'square') {
      ctx.rect(avatarX, avatarY, avatarSize, avatarSize);
    } else {
      ctx.arc(CENTER, CENTER, avatarR, 0, Math.PI * 2);
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.stroke();

    UI.loadImage(buildOverlay(theme, ring, badgeText, shape)).then(function (overlay) {
      if (token !== state.token) return;
      ctx.drawImage(overlay, 0, 0, SIZE, SIZE);
      state.ready = true;
    }).catch(function () {
      if (token !== state.token) return;
      showError('装饰绘制失败，请重试');
    });
  }

  function loadFile(file) {
    if (state.busy || !file) return;
    if (!/^image\//.test(file.type)) {
      showError('请选择 JPG、PNG 或 WebP 图片');
      return;
    }
    clearError();
    state.busy = true;

    UI.readDataUrl(file).then(function (dataUrl) {
      return UI.loadImage(dataUrl);
    }).then(function (img) {
      state.img = img;
      nameEl.textContent = file.name;
      metaEl.textContent = (img.naturalWidth || img.width) + ' × ' + (img.naturalHeight || img.height) + ' · ' + UI.fmtSize(file.size);
      drop.classList.add('hidden');
      work.classList.remove('hidden');
      render();
    }).catch(function (err) {
      showError('图片读取失败：' + (err && err.message ? err.message : '请换一张图片试试'));
    }).then(function () {
      state.busy = false;
    });
  }

  function resetAll() {
    state.img = null;
    state.ready = false;
    state.token += 1;
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    clearError();
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, SIZE, SIZE);
  }

  function download() {
    if (!state.img) return;
    var theme = THEMES[themeSelect.value] || THEMES.newyear;

    if (!state.ready) {
      UI.toast('预览还在生成，请稍候');
      return;
    }
    if (!canvas.toBlob) {
      showError('当前浏览器不支持导出，请更换浏览器重试');
      return;
    }

    UI.setBusy(downloadBtn, true, '正在生成…');
    canvas.toBlob(function (blob) {
      UI.setBusy(downloadBtn, false);
      if (!blob) {
        showError('生成图片失败，请重试');
        return;
      }
      UI.downloadBlob(blob, 'avatar-' + theme.name + '.png');
      UI.toast('头像已生成');
    }, 'image/png');
  }

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });

  themeSelect.addEventListener('change', render);
  if (shapeSelect) shapeSelect.addEventListener('change', render);
  ringInput.addEventListener('input', render);
  badgeInput.addEventListener('input', render);
  downloadBtn.addEventListener('click', download);
  resetBtn.addEventListener('click', resetAll);

  render();
})();
