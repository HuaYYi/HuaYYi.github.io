/* ============================================================
   pdf-header-footer.js —— 为 PDF 叠加中文可用的页眉页脚
   依赖：pdf-lib（PDFLib）、pdf.js（pdfjsLib）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;
  var FONT_FAMILY = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Helvetica Neue",Arial,sans-serif';

  var state = {
    file: null,
    buffer: null,
    doc: null,
    pageCount: 0,
    previewPage: 1,
    previewTask: null,
    previewVersion: 0,
    previewTimer: null,
    imageCache: Object.create(null),
    resultBlob: null,
    resultName: '',
    busy: false,
    loading: false
  };

  var drop = $('phf-drop');
  var input = $('phf-file');
  var work = $('phf-work');
  var errorBox = $('phf-error');
  var resultBox = $('phf-result');
  var startBtn = $('phf-start');
  var progress = $('phf-progress');
  var bar = $('phf-bar');
  var pct = $('phf-pct');
  var previewWrap = $('phf-preview-wrap');

  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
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

  function setProgress(percent, text) {
    bar.style.width = percent + '%';
    pct.textContent = text || percent + '%';
  }

  function clamp(value, min, max, fallback) {
    value = Number(value);
    if (!isFinite(value)) value = fallback;
    return Math.min(max, Math.max(min, value));
  }

  function today() {
    var date = new Date();
    var month = String(date.getMonth() + 1);
    var day = String(date.getDate());
    return date.getFullYear() + '-' + (month.length < 2 ? '0' + month : month) + '-' + (day.length < 2 ? '0' + day : day);
  }

  function getSettings() {
    return {
      header: $('phf-header').value.replace(/\r\n?/g, '\n'),
      footer: $('phf-footer').value.replace(/\r\n?/g, '\n'),
      position: $('phf-position').value,
      fontSize: clamp($('phf-size').value, 6, 72, 11),
      color: $('phf-color').value || '#333333',
      marginX: clamp($('phf-margin-x').value, 0, 200, 36),
      marginY: clamp($('phf-margin-y').value, 0, 200, 24),
      date: today()
    };
  }

  function replaceTokens(template, pageNo, settings) {
    return template.replace(/\{page\}/g, String(pageNo))
      .replace(/\{pages\}/g, String(state.pageCount))
      .replace(/\{date\}/g, settings.date);
  }

  function textImage(text, fontSize, color) {
    var scale = 3;
    var font = '500 ' + (fontSize * scale) + 'px ' + FONT_FAMILY;
    var canvas = document.createElement('canvas');
    var ctx = canvas.getContext('2d');
    ctx.font = font;
    var textWidth = Math.ceil(ctx.measureText(text).width);
    var pad = Math.ceil(fontSize * scale * 0.2);
    canvas.width = Math.max(1, textWidth + pad * 2);
    canvas.height = Math.max(1, Math.ceil(fontSize * scale * 1.6));
    ctx = canvas.getContext('2d');
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(text, pad, Math.round(canvas.height / 2));
    return {
      canvas: canvas,
      dataUrl: canvas.toDataURL('image/png'),
      width: canvas.width / scale,
      height: canvas.height / scale
    };
  }

  function getTextImage(text, settings) {
    var key = JSON.stringify([text, settings.fontSize, settings.color]);
    if (!state.imageCache[key]) {
      state.imageCache[key] = textImage(text, settings.fontSize, settings.color);
      state.imageCache[key].key = key;
    }
    return state.imageCache[key];
  }

  function makeBlocks(pageNo, settings) {
    var blocks = [];
    [
      { kind: 'header', template: settings.header },
      { kind: 'footer', template: settings.footer }
    ].forEach(function (item) {
      if (!item.template.replace(/^\s+|\s+$/g, '')) return;
      var text = replaceTokens(item.template, pageNo, settings);
      var images = text.split('\n').map(function (line) {
        return getTextImage(line, settings);
      });
      blocks.push({ kind: item.kind, images: images });
    });
    return blocks;
  }

  function layoutBlock(block, pageWidth, pageHeight, settings) {
    var marginX = Math.min(settings.marginX, Math.max(0, (pageWidth - 1) / 2));
    var marginY = Math.min(settings.marginY, Math.max(0, pageHeight - 1));
    var availableWidth = Math.max(1, pageWidth - marginX * 2);
    var lineGap = settings.fontSize * 0.3;
    var totalHeight = lineGap * Math.max(0, block.images.length - 1);
    var items = block.images.map(function (image) {
      var fit = Math.min(1, availableWidth / image.width);
      var width = image.width * fit;
      var height = image.height * fit;
      totalHeight += height;
      return { image: image, width: width, height: height, x: 0, yTop: 0 };
    });
    var top = block.kind === 'header' ? marginY : pageHeight - marginY - totalHeight;
    var offset = 0;

    items.forEach(function (item) {
      if (settings.position === 'left') item.x = marginX;
      else if (settings.position === 'right') item.x = pageWidth - marginX - item.width;
      else item.x = (pageWidth - item.width) / 2;
      item.yTop = top + offset;
      offset += item.height + lineGap;
    });
    return items;
  }

  function drawPreviewText(canvas, pageNo, scale, pageWidth, pageHeight, settings) {
    var ctx = canvas.getContext('2d');
    makeBlocks(pageNo, settings).forEach(function (block) {
      layoutBlock(block, pageWidth, pageHeight, settings).forEach(function (item) {
        ctx.drawImage(item.image.canvas, item.x * scale, item.yTop * scale, item.width * scale, item.height * scale);
      });
    });
  }

  function syncPreviewNav() {
    $('phf-preview-page').value = state.previewPage;
    $('phf-preview-page').max = state.pageCount || 1;
    $('phf-page-total').textContent = '/ ' + (state.pageCount || 1);
    $('phf-prev').disabled = state.previewPage <= 1;
    $('phf-next').disabled = state.previewPage >= state.pageCount;
  }

  function renderPreview() {
    if (!state.doc || state.busy) return;
    var version = ++state.previewVersion;
    if (state.previewTask) {
      try { state.previewTask.cancel(); } catch (_) {}
      state.previewTask = null;
    }
    var settings = getSettings();
    var pageNumber = state.previewPage;

    state.doc.getPage(pageNumber).then(function (page) {
      if (version !== state.previewVersion) return null;
      var base = page.getViewport({ scale: 1 });
      var scale = Math.max(0.1, Math.min(2, 900 / base.width));
      var viewport = page.getViewport({ scale: scale });
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      var task = page.render({ canvasContext: ctx, viewport: viewport });
      state.previewTask = task;
      return task.promise.then(function () {
        state.previewTask = null;
        if (version !== state.previewVersion) return;
        drawPreviewText(canvas, pageNumber, scale, base.width, base.height, settings);
        previewWrap.innerHTML = '';
        previewWrap.appendChild(canvas);
        page.cleanup();
      });
    }).catch(function (err) {
      if (err && err.name === 'RenderingCancelledException') return;
      if (version === state.previewVersion) {
        showError('预览失败：' + (err && err.message ? err.message : String(err)));
      }
    });
  }

  function schedulePreview(delay) {
    clearTimeout(state.previewTimer);
    state.previewTimer = setTimeout(function () { renderPreview(); }, delay == null ? 160 : delay);
  }

  function setPreviewPage(pageNo) {
    state.previewPage = Math.round(clamp(pageNo, 1, state.pageCount || 1, 1));
    syncPreviewNav();
    schedulePreview(0);
  }

  function parsePages(text, max) {
    var tokens = String(text || '').split(/[,，;；\s]+/).filter(Boolean);
    if (!tokens.length) throw new Error('请输入页码，例如 1-3, 5');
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
      if (start > end) { var temp = start; start = end; end = temp; }
      for (var page = start; page <= end; page += 1) {
        if (!seen[page]) {
          seen[page] = true;
          result.push(page);
        }
      }
    });
    return result;
  }

  function selectedPages() {
    if ($('phf-scope').value === 'range') return parsePages($('phf-pages').value, state.pageCount);
    var pages = [];
    for (var i = 1; i <= state.pageCount; i += 1) pages.push(i);
    return pages;
  }

  function resetResult() {
    state.resultBlob = null;
    state.resultName = '';
    resultBox.classList.add('hidden');
    resultBox.textContent = '';
  }

  function resetAll() {
    if (state.busy || state.loading) return;
    clearTimeout(state.previewTimer);
    state.previewVersion += 1;
    if (state.previewTask) {
      try { state.previewTask.cancel(); } catch (_) {}
      state.previewTask = null;
    }
    if (state.doc && state.doc.destroy) state.doc.destroy();
    state.file = null;
    state.buffer = null;
    state.doc = null;
    state.pageCount = 0;
    state.previewPage = 1;
    state.imageCache = Object.create(null);
    resetResult();
    previewWrap.innerHTML = '<div class="phf-preview-loading">正在准备预览…</div>';
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    progress.classList.add('hidden');
    clearError();
  }

  function loadFile(file) {
    if (state.busy || state.loading || !file) return;
    if (!window.PDFLib || !window.pdfjsLib) {
      showError('PDF 组件加载失败，请刷新页面或检查网络');
      return;
    }
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      showError('请选择 PDF 文件');
      return;
    }

    state.loading = true;
    clearError();
    resetResult();
    UI.readBuffer(file).then(function (buffer) {
      state.buffer = buffer;
      return Promise.all([
        pdfjsLib.getDocument({
          data: new Uint8Array(buffer.slice(0)),
          cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/',
          cMapPacked: true
        }).promise,
        PDFLib.PDFDocument.load(new Uint8Array(buffer.slice(0)))
      ]);
    }).then(function (docs) {
      state.file = file;
      state.doc = docs[0];
      state.pageCount = docs[0].numPages;
      state.previewPage = 1;
      state.imageCache = Object.create(null);
      $('phf-name').textContent = file.name;
      $('phf-meta').textContent = '共 ' + state.pageCount + ' 页 · ' + UI.fmtSize(file.size);
      drop.classList.add('hidden');
      work.classList.remove('hidden');
      progress.classList.add('hidden');
      syncPreviewNav();
      schedulePreview(0);
    }).catch(function (err) {
      state.buffer = null;
      if (err && err.name === 'PasswordException') {
        showError('该 PDF 已加密或设置了打开密码，请解密后再试');
      } else {
        showError('PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密或损坏'));
      }
    }).then(function () {
      state.loading = false;
    });
  }

  function finishBusy() {
    state.busy = false;
    UI.setBusy(startBtn, false);
    $('phf-reset').disabled = false;
    progress.classList.add('hidden');
  }

  function start() {
    if (state.busy || !state.doc || !state.file || !state.buffer) return;
    var settings = getSettings();
    if (!settings.header.replace(/^\s+|\s+$/g, '') && !settings.footer.replace(/^\s+|\s+$/g, '')) {
      showError('请至少填写页眉或页脚文字');
      return;
    }
    var pages;
    try {
      pages = selectedPages();
    } catch (err) {
      showError(err.message);
      return;
    }

    state.busy = true;
    state.previewVersion += 1;
    if (state.previewTask) {
      try { state.previewTask.cancel(); } catch (_) {}
      state.previewTask = null;
    }
    UI.setBusy(startBtn, true, '正在生成…');
    $('phf-reset').disabled = true;
    clearError();
    resetResult();
    progress.classList.remove('hidden');
    setProgress(5, '正在载入原始 PDF');

    var outputDoc;
    var pagePlans = [];
    var uniqueImages = Object.create(null);
    var imageList = [];
    var embedded = Object.create(null);

    pages.forEach(function (pageNo) {
      var blocks = makeBlocks(pageNo, settings);
      pagePlans.push({ pageNo: pageNo, blocks: blocks });
      blocks.forEach(function (block) {
        block.images.forEach(function (image) {
          if (!uniqueImages[image.key]) {
            uniqueImages[image.key] = image;
            imageList.push(image);
          }
        });
      });
    });

    PDFLib.PDFDocument.load(new Uint8Array(state.buffer.slice(0))).then(function (doc) {
      outputDoc = doc;
      var embedChain = Promise.resolve();
      imageList.forEach(function (image, index) {
        embedChain = embedChain.then(function () {
          return doc.embedPng(image.dataUrl).then(function (png) {
            embedded[image.key] = png;
            var percent = 5 + Math.round((index + 1) / imageList.length * 30);
            setProgress(percent, '嵌入文字图片 ' + (index + 1) + '/' + imageList.length);
          });
        });
      });
      return embedChain;
    }).then(function () {
      pagePlans.forEach(function (plan, index) {
        var page = outputDoc.getPage(plan.pageNo - 1);
        var size = page.getSize();
        plan.blocks.forEach(function (block) {
          layoutBlock(block, size.width, size.height, settings).forEach(function (item) {
            page.drawImage(embedded[item.image.key], {
              x: item.x,
              y: size.height - item.yTop - item.height,
              width: item.width,
              height: item.height
            });
          });
        });
        setProgress(35 + Math.round((index + 1) / pagePlans.length * 50), '已处理 ' + (index + 1) + '/' + pagePlans.length + ' 页');
      });
      setProgress(88, '正在保存 PDF');
      return outputDoc.save();
    }).then(function (bytes) {
      setProgress(100, '100%');
      state.resultBlob = new Blob([bytes], { type: 'application/pdf' });
      state.resultName = UI.baseName(state.file.name) + '-header-footer.pdf';
      resultBox.innerHTML = '已为 ' + pages.length + ' 页添加页眉页脚（' + UI.fmtSize(state.resultBlob.size) +
        '）。 <button type="button" class="btn btn-primary btn-sm" id="phf-download">下载 PDF</button>';
      resultBox.classList.remove('hidden');
      $('phf-download').addEventListener('click', function () {
        if (state.resultBlob) UI.downloadBlob(state.resultBlob, state.resultName);
      });
      UI.toast('页眉页脚已添加');
    }).catch(function (err) {
      showError('生成失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      finishBusy();
      schedulePreview(0);
    });
  }

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  $('phf-reset').addEventListener('click', resetAll);
  $('phf-start').addEventListener('click', start);
  $('phf-prev').addEventListener('click', function () { setPreviewPage(state.previewPage - 1); });
  $('phf-next').addEventListener('click', function () { setPreviewPage(state.previewPage + 1); });
  $('phf-preview-page').addEventListener('change', function (e) { setPreviewPage(e.target.value); });
  $('phf-scope').addEventListener('change', function () {
    $('phf-pages-field').classList.toggle('hidden', $('phf-scope').value !== 'range');
  });

  ['phf-header', 'phf-footer', 'phf-size', 'phf-color', 'phf-margin-x', 'phf-margin-y'].forEach(function (id) {
    $(id).addEventListener('input', function () { schedulePreview(); });
  });
  $('phf-position').addEventListener('change', function () { schedulePreview(0); });

  if (!window.PDFLib || !window.pdfjsLib) showError('PDF 组件加载失败，请刷新页面或检查网络');
})();
