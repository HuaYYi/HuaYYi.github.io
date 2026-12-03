/* ============================================================
   ocr.js —— 图片文字识别
   依赖：tesseract.js 5、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var MAX_SIDE = 3000;
  var LANG_PATH = 'https://tessdata.projectnaptha.com/4.0.0';

  var STAGE_LABELS = {
    'loading tesseract core': '加载识别引擎',
    'initializing tesseract': '初始化识别引擎',
    'loading language traineddata': '下载语言数据',
    'initializing api': '初始化识别接口',
    'recognizing text': '识别文字中'
  };

  var STAGE_RANGE = {
    'loading tesseract core': [0, 18],
    'initializing tesseract': [18, 26],
    'loading language traineddata': [26, 52],
    'initializing api': [52, 62],
    'recognizing text': [62, 100]
  };

  var state = {
    file: null,
    img: null,
    url: '',
    worker: null,
    workerLang: '',
    busy: false,
    runId: 0
  };

  var drop = $('oc-drop');
  var input = $('oc-file');
  var work = $('oc-work');
  var nameEl = $('oc-name');
  var metaEl = $('oc-meta');
  var canvas = $('oc-canvas');
  var resetBtn = $('oc-reset');

  var langEl = $('oc-lang');
  var xEl = $('oc-x');
  var yEl = $('oc-y');
  var wEl = $('oc-w');
  var hEl = $('oc-h');
  var resetCropBtn = $('oc-reset-crop');
  var grayEl = $('oc-gray');
  var threshOnEl = $('oc-thresh-on');
  var threshEl = $('oc-thresh');
  var threshValEl = $('oc-thresh-val');

  var startBtn = $('oc-start');
  var progress = $('oc-progress');
  var bar = $('oc-bar');
  var pctEl = $('oc-pct');
  var stageEl = $('oc-stage');
  var resultBox = $('oc-result');
  var output = $('oc-output');
  var copyBtn = $('oc-copy');
  var downloadBtn = $('oc-download');
  var charsEl = $('oc-chars');
  var errorBox = $('oc-error');

  var previewTimer = null;

  /* ---------- 提示 ---------- */
  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function setProgress(value, stage) {
    var p = Math.max(0, Math.min(100, Number(value) || 0));
    bar.style.width = p + '%';
    pctEl.textContent = Math.round(p) + '%';
    if (stage) stageEl.textContent = stage;
  }

  function hideOutput() {
    if (state.busy) return;
    resultBox.classList.add('hidden');
    progress.classList.add('hidden');
    stageEl.classList.add('hidden');
    clearError();
  }

  /* ---------- 图片加载 ---------- */
  function resetView() {
    if (state.busy) return;
    if (state.url) URL.revokeObjectURL(state.url);
    state.url = '';
    state.file = null;
    state.img = null;
    canvas.width = 0;
    canvas.height = 0;
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    resultBox.classList.add('hidden');
    progress.classList.add('hidden');
    stageEl.classList.add('hidden');
    errorBox.classList.add('hidden');
    output.value = '';
    charsEl.textContent = '';
  }

  function addFiles(files) {
    if (state.busy) return;
    var file = Array.prototype.slice.call(files || [])[0];
    if (!file) return;

    if (!/^image\/(png|jpeg|webp)$/i.test(file.type || '') &&
        !/\.(png|jpe?g|webp)$/i.test(file.name || '')) {
      UI.toast('请选择 PNG / JPG / WebP 图片');
      return;
    }

    if (state.url) URL.revokeObjectURL(state.url);
    state.file = file;
    state.img = null;
    state.url = URL.createObjectURL(file);
    clearError();

    UI.loadImage(state.url).then(function (img) {
      state.img = img;
      nameEl.textContent = file.name;

      var meta = img.naturalWidth + ' × ' + img.naturalHeight + ' px · ' + UI.fmtSize(file.size);
      if (Math.max(img.naturalWidth, img.naturalHeight) > MAX_SIDE) {
        meta += ' · 识别时会按比例缩放';
      }
      metaEl.textContent = meta;

      xEl.placeholder = '0';
      yEl.placeholder = '0';
      wEl.placeholder = String(img.naturalWidth);
      hEl.placeholder = String(img.naturalHeight);

      drop.classList.add('hidden');
      work.classList.remove('hidden');
      resultBox.classList.add('hidden');
      progress.classList.add('hidden');
      stageEl.classList.add('hidden');
      output.value = '';
      charsEl.textContent = '';

      renderPreview();
    }).catch(function () {
      showError('图片无法读取，请换一张图片重试');
      if (work.classList.contains('hidden')) UI.toast('图片无法读取，请换一张图片重试');
    });
  }

  /* ---------- 预览与预处理 ---------- */
  function readCrop() {
    var W = state.img.naturalWidth;
    var H = state.img.naturalHeight;

    var x = parseInt(xEl.value, 10);
    var y = parseInt(yEl.value, 10);
    var w = parseInt(wEl.value, 10);
    var h = parseInt(hEl.value, 10);

    if (!isFinite(x)) x = 0;
    if (!isFinite(y)) y = 0;
    if (!isFinite(w)) w = W;
    if (!isFinite(h)) h = H;

    if (x < 0 || y < 0) return { error: '裁剪起点不能为负数' };
    if (w < 1 || h < 1) return { error: '裁剪宽高需为正整数' };
    if (x + w > W || y + h > H) return { error: '裁剪区域超出了图片范围' };
    return { x: x, y: y, width: w, height: h };
  }

  function applyFilters(ctx, width, height) {
    var gray = grayEl.checked;
    var binary = threshOnEl.checked;
    if (!gray && !binary) return;

    var threshold = parseInt(threshEl.value, 10);
    if (!isFinite(threshold)) threshold = 160;

    var imageData = ctx.getImageData(0, 0, width, height);
    var data = imageData.data;
    for (var i = 0; i < data.length; i += 4) {
      var luma = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      var value = binary ? (luma >= threshold ? 255 : 0) : luma;
      data[i] = value;
      data[i + 1] = value;
      data[i + 2] = value;
    }
    ctx.putImageData(imageData, 0, 0);
  }

  function renderPreview() {
    if (!state.img) return;

    var crop = readCrop();
    var x = 0;
    var y = 0;
    var w = state.img.naturalWidth;
    var h = state.img.naturalHeight;
    if (!crop.error) {
      x = crop.x;
      y = crop.y;
      w = crop.width;
      h = crop.height;
    }

    var scale = Math.min(1, MAX_SIDE / w, MAX_SIDE / h);
    var cw = Math.max(1, Math.round(w * scale));
    var ch = Math.max(1, Math.round(h * scale));

    canvas.width = cw;
    canvas.height = ch;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(state.img, x, y, w, h, 0, 0, cw, ch);
    applyFilters(ctx, cw, ch);
  }

  function schedulePreview() {
    if (previewTimer) return;
    previewTimer = setTimeout(function () {
      previewTimer = null;
      renderPreview();
    }, 80);
  }

  function updateThresholdUI() {
    threshEl.disabled = !threshOnEl.checked;
    threshValEl.textContent = String(threshEl.value);
  }

  /* ---------- 识别 ---------- */
  function handleLog(message) {
    if (!message || !message.status) return;
    var label = STAGE_LABELS[message.status] || message.status;
    var p = typeof message.progress === 'number' ? message.progress : 0;
    var range = STAGE_RANGE[message.status];
    var percent = range ? range[0] + (range[1] - range[0]) * p : p * 100;
    setProgress(percent, label);
  }

  function ensureWorker(lang) {
    if (!window.Tesseract) {
      return Promise.reject(new Error('识别组件未加载，请刷新页面或检查网络'));
    }
    if (state.worker && state.workerLang === lang) {
      return Promise.resolve(state.worker);
    }

    var old = state.worker;
    state.worker = null;
    state.workerLang = '';

    var stopped = old && typeof old.terminate === 'function'
      ? Promise.resolve(old.terminate()).catch(function () {})
      : Promise.resolve();

    return stopped.then(function () {
      return window.Tesseract.createWorker(lang, 1, {
        langPath: LANG_PATH,
        logger: handleLog,
        errorHandler: function (err) {
          if (err && err.message) showError('识别出错：' + err.message);
        }
      });
    }).then(function (worker) {
      state.worker = worker;
      state.workerLang = lang;
      return worker;
    });
  }

  function setControlsDisabled(disabled) {
    [langEl, xEl, yEl, wEl, hEl, grayEl, threshOnEl, threshEl, resetCropBtn].forEach(function (el) {
      el.disabled = disabled;
    });
    if (!disabled) updateThresholdUI();
  }

  function start() {
    if (state.busy || !state.img) return;
    if (!window.Tesseract) {
      showError('识别组件加载失败，请检查网络后刷新页面');
      return;
    }

    var crop = readCrop();
    if (crop.error) {
      showError(crop.error);
      return;
    }

    clearError();
    renderPreview();

    var lang = langEl.value;
    var runId = state.runId + 1;
    state.runId = runId;
    state.busy = true;

    UI.setBusy(startBtn, true, '正在识别…');
    setControlsDisabled(true);
    resultBox.classList.add('hidden');
    progress.classList.remove('hidden');
    stageEl.classList.remove('hidden');
    setProgress(0, '准备识别');
    output.value = '';
    charsEl.textContent = '';

    ensureWorker(lang).then(function (worker) {
      return worker.recognize(canvas);
    }).then(function (result) {
      if (runId !== state.runId) return;
      var text = result && result.data && typeof result.data.text === 'string'
        ? result.data.text
        : '';
      output.value = text;
      charsEl.textContent = '共 ' + text.length + ' 个字符';
      resultBox.classList.remove('hidden');
      setProgress(100, '识别完成');
      UI.toast(text ? '识别完成' : '没有识别到文字');
    }).catch(function (err) {
      if (runId !== state.runId) return;
      if (state.worker) {
        try { state.worker.terminate(); } catch (e) {}
      }
      state.worker = null;
      state.workerLang = '';
      showError('识别失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      if (runId !== state.runId) return;
      state.busy = false;
      UI.setBusy(startBtn, false);
      setControlsDisabled(false);
      setTimeout(function () {
        if (runId !== state.runId || state.busy) return;
        progress.classList.add('hidden');
        stageEl.classList.add('hidden');
      }, 900);
    });
  }

  /* ---------- 复制与下载 ---------- */
  function fallbackCopy() {
    output.focus();
    output.select();
    try {
      document.execCommand('copy');
      UI.toast('已复制');
    } catch (err) {
      UI.toast('复制失败，请手动选择文本');
    }
  }

  function copyText() {
    var text = output.value;
    if (!text) {
      UI.toast('暂无文本可复制');
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        UI.toast('已复制');
      }, fallbackCopy);
    } else {
      fallbackCopy();
    }
  }

  function downloadText() {
    var text = output.value;
    if (!text) {
      UI.toast('暂无文本可下载');
      return;
    }
    var name = UI.baseName(state.file ? state.file.name : 'ocr') + '-ocr.txt';
    var blob = new Blob(['\ufeff' + text], { type: 'text/plain;charset=utf-8' });
    UI.downloadBlob(blob, name);
  }

  /* ---------- 事件 ---------- */
  UI.bindDropzone(drop, input, addFiles);

  resetBtn.addEventListener('click', resetView);

  resetCropBtn.addEventListener('click', function () {
    xEl.value = '';
    yEl.value = '';
    wEl.value = '';
    hEl.value = '';
    hideOutput();
    schedulePreview();
  });

  [xEl, yEl, wEl, hEl].forEach(function (el) {
    el.addEventListener('input', function () {
      hideOutput();
      schedulePreview();
    });
  });

  grayEl.addEventListener('change', function () {
    hideOutput();
    schedulePreview();
  });

  threshOnEl.addEventListener('change', function () {
    updateThresholdUI();
    hideOutput();
    schedulePreview();
  });

  threshEl.addEventListener('input', function () {
    threshValEl.textContent = String(threshEl.value);
    hideOutput();
    schedulePreview();
  });

  langEl.addEventListener('change', hideOutput);

  output.addEventListener('input', function () {
    charsEl.textContent = '共 ' + output.value.length + ' 个字符';
  });

  startBtn.addEventListener('click', start);
  copyBtn.addEventListener('click', copyText);
  downloadBtn.addEventListener('click', downloadText);

  window.addEventListener('beforeunload', function () {
    if (state.worker) {
      try { state.worker.terminate(); } catch (e) {}
    }
  });

  updateThresholdUI();
})();
