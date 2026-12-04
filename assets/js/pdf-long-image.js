/* ============================================================
   pdf-long-image.js —— 将 PDF 页面纵向拼接为 PNG / JPG 长图
   依赖：pdf.js（pdfjsLib）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;
  var MAX_WIDTH = 8192;
  var MAX_HEIGHT = 16000;
  var MAX_PIXELS = 67108864;

  var state = {
    file: null,
    doc: null,
    pageCount: 0,
    busy: false,
    loading: false,
    resultBlob: null,
    resultUrl: '',
    resultName: ''
  };

  var drop = $('pli-drop');
  var input = $('pli-file');
  var work = $('pli-work');
  var errorBox = $('pli-error');
  var startBtn = $('pli-start');
  var progress = $('pli-progress');
  var bar = $('pli-bar');
  var pct = $('pli-pct');
  var output = $('pli-output');

  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function setProgress(percent, text) {
    bar.style.width = percent + '%';
    pct.textContent = text || percent + '%';
  }

  function resetResult() {
    if (state.resultUrl) URL.revokeObjectURL(state.resultUrl);
    state.resultBlob = null;
    state.resultUrl = '';
    state.resultName = '';
    $('pli-preview').removeAttribute('src');
    output.classList.add('hidden');
    $('pli-result').textContent = '';
    $('pli-dimensions').textContent = '';
  }

  function resetAll() {
    if (state.busy || state.loading) return;
    if (state.doc && state.doc.destroy) state.doc.destroy();
    state.file = null;
    state.doc = null;
    state.pageCount = 0;
    resetResult();
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    progress.classList.add('hidden');
    clearError();
  }

  function loadFile(file) {
    if (state.busy || state.loading || !file) return;
    if (!window.pdfjsLib) {
      showError('PDF 渲染组件加载失败，请刷新页面或检查网络');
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
      return pdfjsLib.getDocument({
        data: new Uint8Array(buffer),
        cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/',
        cMapPacked: true
      }).promise;
    }).then(function (doc) {
      state.file = file;
      state.doc = doc;
      state.pageCount = doc.numPages;
      $('pli-name').textContent = file.name;
      $('pli-meta').textContent = '共 ' + doc.numPages + ' 页 · ' + UI.fmtSize(file.size);
      drop.classList.add('hidden');
      work.classList.remove('hidden');
      progress.classList.add('hidden');
    }).catch(function (err) {
      if (err && err.name === 'PasswordException') {
        showError('该 PDF 已加密或设置了打开密码，请解密后再试');
      } else {
        showError('PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密或损坏'));
      }
    }).then(function () {
      state.loading = false;
    });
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
    if ($('pli-scope').value === 'range') return parsePages($('pli-pages').value, state.pageCount);
    var pages = [];
    for (var i = 1; i <= state.pageCount; i += 1) pages.push(i);
    return pages;
  }

  function measurePages(pageNumbers, widthChoice, gap) {
    var records = [];
    var outputWidth = widthChoice === 'original' ? 0 : Number(widthChoice);
    var chain = Promise.resolve();

    pageNumbers.forEach(function (pageNo, index) {
      chain = chain.then(function () {
        setProgress(0, '读取尺寸 ' + (index + 1) + '/' + pageNumbers.length);
        return state.doc.getPage(pageNo).then(function (page) {
          var base = page.getViewport({ scale: 1 });
          var scale = widthChoice === 'original' ? 1 : Number(widthChoice) / base.width;
          var viewport = page.getViewport({ scale: scale });
          var width = widthChoice === 'original'
            ? Math.max(1, Math.ceil(viewport.width))
            : Number(widthChoice);
          var height = Math.max(1, Math.ceil(viewport.height));
          records.push({ page: page, pageNo: pageNo, viewport: viewport, width: width, height: height, x: 0, y: 0 });
          outputWidth = Math.max(outputWidth, width);
        });
      });
    });

    return chain.then(function () {
      var totalHeight = 0;
      records.forEach(function (record, index) {
        record.x = Math.round((outputWidth - record.width) / 2);
        record.y = totalHeight;
        totalHeight += record.height;
        if (index < records.length - 1) totalHeight += gap;
      });
      outputWidth = Math.max(1, Math.round(outputWidth));
      totalHeight = Math.max(1, Math.round(totalHeight));

      if (outputWidth > MAX_WIDTH || totalHeight > MAX_HEIGHT || outputWidth * totalHeight > MAX_PIXELS) {
        throw new Error('预计长图尺寸为 ' + outputWidth + ' × ' + totalHeight + ' px，超出安全画布上限（宽不超过 ' + MAX_WIDTH + ' px、高不超过 ' + MAX_HEIGHT + ' px、总像素不超过约 6700 万）。请减少页数或选择较小宽度；未生成图片，也不会截断内容。');
      }
      return { records: records, width: outputWidth, height: totalHeight };
    });
  }

  function canvasToBlob(canvas, mime, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error('浏览器无法编码该尺寸的图片，请减少页数或降低宽度后重试'));
      }, mime, quality);
    });
  }

  function renderLongImage(plan, background) {
    var canvas = document.createElement('canvas');
    canvas.width = plan.width;
    canvas.height = plan.height;
    var ctx = canvas.getContext('2d');
    if (!ctx || canvas.width !== plan.width || canvas.height !== plan.height) {
      throw new Error('浏览器无法创建 ' + plan.width + ' × ' + plan.height + ' px 画布，请减少页数或降低宽度');
    }
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    var chain = Promise.resolve();
    plan.records.forEach(function (record, index) {
      chain = chain.then(function () {
        var pageCanvas = document.createElement('canvas');
        pageCanvas.width = record.width;
        pageCanvas.height = record.height;
        var pageCtx = pageCanvas.getContext('2d');
        if (!pageCtx) throw new Error('第 ' + record.pageNo + ' 页画布创建失败');

        var task = record.page.render({ canvasContext: pageCtx, viewport: record.viewport });
        return task.promise.then(function () {
          ctx.drawImage(pageCanvas, 0, 0, record.width, record.height, record.x, record.y, record.width, record.height);
          pageCanvas.width = 1;
          pageCanvas.height = 1;
          record.page.cleanup();
          setProgress(Math.round((index + 1) / plan.records.length * 90), '已渲染 ' + (index + 1) + '/' + plan.records.length + ' 页');
        }, function (err) {
          pageCanvas.width = 1;
          pageCanvas.height = 1;
          throw err;
        });
      });
    });

    return chain.then(function () { return canvas; });
  }

  function finishBusy() {
    state.busy = false;
    UI.setBusy(startBtn, false);
    $('pli-reset').disabled = false;
    progress.classList.add('hidden');
  }

  function start() {
    if (state.busy || !state.doc || !state.file) return;
    if (!window.pdfjsLib) {
      showError('PDF 渲染组件加载失败，请刷新页面或检查网络');
      return;
    }

    var pages;
    try {
      pages = selectedPages();
    } catch (err) {
      showError(err.message);
      return;
    }
    var format = $('pli-format').value;
    var widthChoice = $('pli-width').value;
    var gap = Math.min(200, Math.max(0, Math.round(Number($('pli-gap').value) || 0)));
    var background = $('pli-background').value || '#ffffff';
    var quality = Number($('pli-quality').value) || 0.92;
    var plan;

    state.busy = true;
    UI.setBusy(startBtn, true, '正在生成…');
    $('pli-reset').disabled = true;
    clearError();
    resetResult();
    progress.classList.remove('hidden');
    setProgress(0, '准备读取页面');

    measurePages(pages, widthChoice, gap).then(function (measured) {
      plan = measured;
      setProgress(2, '画布 ' + plan.width + ' × ' + plan.height + ' px');
      return renderLongImage(plan, background);
    }).then(function (canvas) {
      setProgress(94, '正在编码图片');
      return canvasToBlob(canvas, format === 'png' ? 'image/png' : 'image/jpeg', quality);
    }).then(function (blob) {
      setProgress(100, '100%');
      state.resultBlob = blob;
      state.resultUrl = URL.createObjectURL(blob);
      state.resultName = UI.baseName(state.file.name) + '-long.' + (format === 'png' ? 'png' : 'jpg');
      $('pli-preview').src = state.resultUrl;
      $('pli-result').textContent = '长图已生成，共拼接 ' + pages.length + ' 页，文件约 ' + UI.fmtSize(blob.size) + '。';
      $('pli-dimensions').textContent = plan.width + ' × ' + plan.height + ' px · ' + (format === 'png' ? 'PNG' : 'JPG');
      output.classList.remove('hidden');
      UI.toast('长图已生成');
    }).catch(function (err) {
      showError('生成失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      if (plan && plan.records) {
        plan.records.forEach(function (record) {
          try { record.page.cleanup(); } catch (_) {}
        });
      }
      finishBusy();
    });
  }

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  $('pli-reset').addEventListener('click', resetAll);
  $('pli-start').addEventListener('click', start);
  $('pli-download').addEventListener('click', function () {
    if (state.resultBlob) UI.downloadBlob(state.resultBlob, state.resultName);
  });
  $('pli-scope').addEventListener('change', function () {
    $('pli-pages-field').classList.toggle('hidden', $('pli-scope').value !== 'range');
  });
  $('pli-format').addEventListener('change', function () {
    $('pli-quality-field').classList.toggle('hidden', $('pli-format').value !== 'jpeg');
  });

  if (!window.pdfjsLib) showError('PDF 渲染组件加载失败，请刷新页面或检查网络');
})();
