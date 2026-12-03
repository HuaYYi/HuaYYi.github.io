/* ============================================================
   app-icon.js —— 批量生成 iOS / Android / 商店图标
   依赖：JSZip、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var IOS_SIZES = [20, 29, 40, 58, 60, 76, 80, 87, 120, 152, 167, 180, 1024];
  var ANDROID = [
    { folder: 'mipmap-mdpi', size: 48 },
    { folder: 'mipmap-hdpi', size: 72 },
    { folder: 'mipmap-xhdpi', size: 96 },
    { folder: 'mipmap-xxhdpi', size: 144 },
    { folder: 'mipmap-xxxhdpi', size: 192 }
  ];
  var STORE_SIZE = 512;

  var state = {
    img: null,
    entries: [],
    previewUrls: [],
    busy: false
  };

  var drop = $('ai-drop');
  var input = $('ai-file');
  var work = $('ai-work');
  var thumb = $('ai-thumb');
  var nameEl = $('ai-name');
  var metaEl = $('ai-meta');
  var startBtn = $('ai-start');
  var progress = $('ai-progress');
  var bar = $('ai-bar');
  var pct = $('ai-pct');
  var resultBox = $('ai-result');
  var previewGrid = $('ai-preview');
  var summaryEl = $('ai-summary');
  var errorBox = $('ai-error');
  var downloadBtn = $('ai-download');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function setProgress(percent) {
    bar.style.width = percent + '%';
    pct.textContent = percent + '%';
  }

  function releasePreviewUrls() {
    state.previewUrls.forEach(function (url) { URL.revokeObjectURL(url); });
    state.previewUrls = [];
  }

  function resetResult() {
    state.entries = [];
    releasePreviewUrls();
    previewGrid.innerHTML = '';
    summaryEl.textContent = '';
    resultBox.classList.add('hidden');
  }

  function loadFile(file) {
    if (state.busy || !file) return;
    if (!/^image\//.test(file.type)) {
      showError('请选择 PNG、JPG 或 SVG 图片');
      return;
    }
    clearError();
    resetResult();

    UI.readDataUrl(file).then(function (url) {
      return UI.loadImage(url).then(function (img) {
        return { url: url, img: img };
      });
    }).then(function (res) {
      state.img = res.img;

      thumb.src = res.url;
      nameEl.textContent = file.name;
      var w = res.img.naturalWidth || res.img.width || '?';
      var h = res.img.naturalHeight || res.img.height || '?';
      metaEl.textContent = w + ' × ' + h + ' · ' + UI.fmtSize(file.size);

      drop.classList.add('hidden');
      work.classList.remove('hidden');
      progress.classList.add('hidden');
    }).catch(function (err) {
      showError('图片读取失败：' + (err && err.message ? err.message : '请换一张图片重试'));
    });
  }

  function resetAll() {
    if (state.busy) return;
    resetResult();
    state.img = null;
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    progress.classList.add('hidden');
    clearError();
  }

  function makeBaseCanvas(img) {
    var size = 1024;
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');

    var w = img.naturalWidth || img.width || 0;
    var h = img.naturalHeight || img.height || 0;
    if (!w || !h) {
      w = size;
      h = size;
    }

    var scale = Math.min(size / w, size / h);
    var drawW = Math.max(1, Math.round(w * scale));
    var drawH = Math.max(1, Math.round(h * scale));

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);
    return canvas;
  }

  function resizeCanvas(base, size) {
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(base, 0, 0, size, size);
    return canvas;
  }

  function dataUrlToBlob(dataUrl) {
    var parts = dataUrl.split(',');
    var mimeMatch = /data:([^;]+)/.exec(parts[0] || '');
    var binary = atob(parts[1] || '');
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeMatch ? mimeMatch[1] : 'image/png' });
  }

  function canvasToBlob(canvas) {
    return new Promise(function (resolve, reject) {
      if (canvas.toBlob) {
        canvas.toBlob(function (blob) {
          if (blob) resolve(blob);
          else reject(new Error('图标导出失败'));
        }, 'image/png');
        return;
      }
      try {
        resolve(dataUrlToBlob(canvas.toDataURL('image/png')));
      } catch (err) {
        reject(err);
      }
    });
  }

  /* ---------- 生成 ---------- */
  function buildTasks() {
    var tasks = [];
    IOS_SIZES.forEach(function (size) {
      tasks.push({ name: 'ios/icon-' + size + '.png', size: size });
    });
    ANDROID.forEach(function (item) {
      tasks.push({
        name: 'android/' + item.folder + '/ic_launcher.png',
        size: item.size
      });
    });
    tasks.push({ name: 'store/icon-512.png', size: STORE_SIZE });
    return tasks;
  }

  var PREVIEW_NAMES = [
    { name: 'ios/icon-1024.png', label: 'iOS 1024' },
    { name: 'store/icon-512.png', label: '商店 512' },
    { name: 'ios/icon-180.png', label: 'iOS 180' },
    { name: 'ios/icon-120.png', label: 'iOS 120' },
    { name: 'android/mipmap-xxxhdpi/ic_launcher.png', label: 'Android 192' }
  ];

  function renderPreview(entries) {
    releasePreviewUrls();
    previewGrid.innerHTML = '';

    var byName = {};
    entries.forEach(function (entry) { byName[entry.name] = entry; });

    PREVIEW_NAMES.forEach(function (item) {
      var entry = byName[item.name];
      if (!entry) return;

      var url = URL.createObjectURL(entry.blob);
      state.previewUrls.push(url);

      var card = document.createElement('div');
      card.className = 'ai-card';

      var img = document.createElement('img');
      img.src = url;
      img.alt = item.label;

      var label = document.createElement('div');
      label.className = 'ai-label';
      label.textContent = item.label;

      var path = document.createElement('div');
      path.className = 'ai-path';
      path.textContent = item.name;

      card.appendChild(img);
      card.appendChild(label);
      card.appendChild(path);
      previewGrid.appendChild(card);
    });
  }

  function start() {
    if (state.busy || !state.img) return;
    if (!window.JSZip) {
      showError('打包组件加载失败，请刷新页面或检查网络');
      return;
    }

    state.busy = true;
    UI.setBusy(startBtn, true, '正在生成…');
    clearError();
    resetResult();
    progress.classList.remove('hidden');
    setProgress(0);

    var base = makeBaseCanvas(state.img);
    var tasks = buildTasks();
    var entries = [];
    var chain = Promise.resolve();

    tasks.forEach(function (task, index) {
      chain = chain.then(function () {
        var canvas = resizeCanvas(base, task.size);
        return canvasToBlob(canvas).then(function (blob) {
          entries.push({ name: task.name, blob: blob, size: task.size });
          setProgress(Math.round((index + 1) / tasks.length * 100));
        });
      });
    });

    chain.then(function () {
      state.entries = entries;
      renderPreview(entries);
      summaryEl.textContent = '共生成 ' + entries.length + ' 个 PNG 文件，按 ios/、android/、store/ 目录打包。';
      resultBox.classList.remove('hidden');
      UI.toast('图标已生成');
    }).catch(function (err) {
      showError('生成失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      state.busy = false;
      UI.setBusy(startBtn, false);
      progress.classList.add('hidden');
      setProgress(0);
    });
  }

  function download() {
    if (!state.entries.length) return;
    UI.setBusy(downloadBtn, true, '正在打包…');
    UI.zipAndDownload(state.entries, 'app-icons.zip').then(function () {
      UI.toast('ZIP 已开始下载');
    }).catch(function (err) {
      showError('打包失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      UI.setBusy(downloadBtn, false);
    });
  }

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  $('ai-reset').addEventListener('click', resetAll);
  startBtn.addEventListener('click', start);
  downloadBtn.addEventListener('click', download);
})();
