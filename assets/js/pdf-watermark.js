/* ============================================================
   pdf-watermark.js —— 给 PDF 添加文字水印
   依赖：pdf-lib（PDFLib）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var FONT_FAMILY = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Helvetica Neue",Arial,sans-serif';

  var state = { file: null, doc: null, pageCount: 0, busy: false };

  var drop = $('pw-drop');
  var input = $('pw-file');
  var work = $('pw-work');
  var startBtn = $('pw-start-btn');
  var progress = $('pw-progress');
  var bar = $('pw-bar');
  var pct = $('pw-pct');
  var resultBox = $('pw-result');
  var errorBox = $('pw-error');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
    resultBox.classList.add('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function resetAll() {
    if (state.busy) return;
    state.file = null;
    state.doc = null;
    state.pageCount = 0;
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    progress.classList.add('hidden');
    resultBox.classList.add('hidden');
    clearError();
  }

  function loadFile(file) {
    if (state.busy || !file) return;
    if (!/pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      showError('请选择 PDF 文件');
      return;
    }
    clearError();
    resultBox.classList.add('hidden');

    UI.readBuffer(file).then(function (buffer) {
      return PDFLib.PDFDocument.load(buffer);
    }).then(function (doc) {
      state.file = file;
      state.doc = doc;
      state.pageCount = doc.getPageCount();

      $('pw-name').textContent = file.name;
      $('pw-meta').textContent = '共 ' + state.pageCount + ' 页 · ' + UI.fmtSize(file.size);

      drop.classList.add('hidden');
      work.classList.remove('hidden');
      progress.classList.add('hidden');
    }).catch(function (err) {
      showError('PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密或损坏'));
    });
  }

  function parsePages(text, max) {
    var tokens = String(text || '').split(/[,，;；\s]+/).filter(Boolean);
    if (!tokens.length) throw new Error('请输入页码，例如 1-3, 5');

    var result = [];
    var seen = {};
    tokens.forEach(function (token) {
      var match = /^(\d+)\s*-\s*(\d+)$/.exec(token);
      var start, end;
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
    return result;
  }

  /* 用 Canvas 渲染透明文字图片，兼容中文 */
  function textImage(text, fontSize, color) {
    var scale = 3;
    var font = '600 ' + (fontSize * scale) + 'px ' + FONT_FAMILY;
    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d');
    ctx.font = font;

    var textW = Math.ceil(ctx.measureText(text).width);
    var pad = Math.ceil(fontSize * scale * 0.2);
    var w = Math.max(1, textW + pad * 2);
    var h = Math.max(1, Math.ceil(fontSize * scale * 1.6));

    canvas.width = w;
    canvas.height = h;
    ctx = canvas.getContext('2d');
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(text, pad, Math.round(h / 2));

    return {
      dataUrl: canvas.toDataURL('image/png'),
      width: w / scale,
      height: h / scale
    };
  }

  function drawCenter(page, png, imgW, imgH, rotation, opacity) {
    var size = page.getSize();
    var rad = rotation * Math.PI / 180;
    var cos = Math.cos(rad);
    var sin = Math.sin(rad);
    var x = size.width / 2 - (imgW / 2 * cos - imgH / 2 * sin);
    var y = size.height / 2 - (imgW / 2 * sin + imgH / 2 * cos);

    page.drawImage(png, {
      x: x,
      y: y,
      width: imgW,
      height: imgH,
      rotate: PDFLib.degrees(rotation),
      opacity: opacity
    });
  }

  function drawTiled(page, png, imgW, imgH, rotation, opacity) {
    var size = page.getSize();
    var rad = rotation * Math.PI / 180;
    var cos = Math.abs(Math.cos(rad));
    var sin = Math.abs(Math.sin(rad));

    var stepX = Math.max(40, imgW * cos + imgH * sin + 70);
    var stepY = Math.max(40, imgW * sin + imgH * cos + 80);

    for (var y = -stepY; y < size.height + stepY; y += stepY) {
      for (var x = -stepX; x < size.width + stepX; x += stepX) {
        page.drawImage(png, {
          x: x,
          y: y,
          width: imgW,
          height: imgH,
          rotate: PDFLib.degrees(rotation),
          opacity: opacity
        });
      }
    }
  }

  function updateLabels() {
    $('pw-opacity-label').textContent = Math.round(Number($('pw-opacity').value) * 100) + '%';
    $('pw-rotate-label').textContent = $('pw-rotate').value + '°';
  }

  function start() {
    if (state.busy || !state.doc) return;
    if (!window.PDFLib) {
      showError('PDF 组件加载失败，请刷新页面或检查网络');
      return;
    }

    var text = $('pw-text').value.replace(/^\s+|\s+$/g, '');
    if (!text) {
      showError('请输入水印文字');
      return;
    }

    var fontSize = Math.min(96, Math.max(8, Number($('pw-size').value) || 42));
    var color = $('pw-color').value || '#ff3b30';
    var opacity = Math.min(1, Math.max(0.05, Number($('pw-opacity').value) || 0.3));
    var rotation = Number($('pw-rotate').value) || 0;
    var mode = $('pw-mode').value;
    var scope = $('pw-scope').value;

    var pages;
    try {
      if (scope === 'all') {
        pages = [];
        for (var i = 1; i <= state.pageCount; i += 1) pages.push(i);
      } else {
        pages = parsePages($('pw-pages').value, state.pageCount);
      }
    } catch (err) {
      showError(err.message);
      return;
    }

    state.busy = true;
    UI.setBusy(startBtn, true, '正在添加…');
    clearError();
    resultBox.classList.add('hidden');
    progress.classList.remove('hidden');
    bar.style.width = '0%';
    pct.textContent = '0%';

    var doc = state.doc;
    var img = textImage(text, fontSize, color);

    doc.embedPng(img.dataUrl).then(function (png) {
      var chain = Promise.resolve();
      pages.forEach(function (pageNo, index) {
        chain = chain.then(function () {
          var page = doc.getPage(pageNo - 1);
          if (mode === 'tiled') {
            drawTiled(page, png, img.width, img.height, rotation, opacity);
          } else {
            drawCenter(page, png, img.width, img.height, rotation, opacity);
          }
          var percent = Math.round((index + 1) / pages.length * 100);
          bar.style.width = percent + '%';
          pct.textContent = percent + '%';
        });
      });
      return chain;
    }).then(function () {
      return doc.save();
    }).then(function (bytes) {
      var blob = new Blob([bytes], { type: 'application/pdf' });
      var stem = UI.baseName(state.file.name);
      resultBox.innerHTML = '已为 ' + pages.length + ' 页添加水印（' + UI.fmtSize(blob.size) +
        '）。 <button type="button" class="btn btn-primary btn-sm" id="pw-download">下载 PDF</button>';
      resultBox.classList.remove('hidden');
      $('pw-download').addEventListener('click', function () {
        UI.downloadBlob(blob, stem + '-watermark.pdf');
      });
      UI.toast('水印添加完成');
    }).catch(function (err) {
      showError('添加水印失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      state.busy = false;
      UI.setBusy(startBtn, false);
      progress.classList.add('hidden');
    });
  }

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  $('pw-reset').addEventListener('click', resetAll);
  $('pw-scope').addEventListener('change', function () {
    $('pw-pages-field').classList.toggle('hidden', $('pw-scope').value !== 'range');
  });
  $('pw-opacity').addEventListener('input', updateLabels);
  $('pw-rotate').addEventListener('input', updateLabels);
  startBtn.addEventListener('click', start);

  updateLabels();

  if (!window.PDFLib) {
    showError('PDF 组件加载失败，请刷新页面或检查网络');
  }
})();
