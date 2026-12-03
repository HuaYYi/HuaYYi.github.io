/* ============================================================
   favicon.js —— 生成多尺寸 PNG 与真正的 favicon.ico
   依赖：JSZip、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var SIZES = [16, 32, 48, 180, 192, 512];
  var ICO_SIZES = [16, 32, 48];

  var state = {
    img: null,
    baseCanvas: null,
    entries: [],
    previewUrls: [],
    snippet: '',
    busy: false
  };

  var drop = $('fv-drop');
  var input = $('fv-file');
  var work = $('fv-work');
  var thumb = $('fv-thumb');
  var nameEl = $('fv-name');
  var metaEl = $('fv-meta');
  var startBtn = $('fv-start');
  var progress = $('fv-progress');
  var bar = $('fv-bar');
  var pct = $('fv-pct');
  var resultBox = $('fv-result');
  var previewGrid = $('fv-preview');
  var snippetBox = $('fv-snippet');
  var errorBox = $('fv-error');
  var copyBtn = $('fv-copy');
  var downloadBtn = $('fv-download');

  /* ---------- 提示 ---------- */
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
    state.previewUrls.forEach(function (url) {
      URL.revokeObjectURL(url);
    });
    state.previewUrls = [];
  }

  function resetResult() {
    state.entries = [];
    state.snippet = '';
    releasePreviewUrls();
    previewGrid.innerHTML = '';
    snippetBox.value = '';
    resultBox.classList.add('hidden');
  }

  /* ---------- 载入图片 ---------- */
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
    state.baseCanvas = null;
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    progress.classList.add('hidden');
    clearError();
  }

  /* ---------- Canvas 处理 ---------- */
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

  function blobToBytes(blob) {
    return new Promise(function (resolve, reject) {
      if (blob.arrayBuffer) {
        blob.arrayBuffer().then(function (buffer) {
          resolve(new Uint8Array(buffer));
        }).catch(reject);
        return;
      }
      var reader = new FileReader();
      reader.onload = function () { resolve(new Uint8Array(reader.result)); };
      reader.onerror = function () { reject(new Error('读取图标数据失败')); };
      reader.readAsArrayBuffer(blob);
    });
  }

  /* ---------- ICO 封装 ---------- */
  function buildIco(list) {
    return Promise.all(list.map(function (item) {
      return blobToBytes(item.blob).then(function (bytes) {
        return { size: item.size, bytes: bytes };
      });
    })).then(function (items) {
      var count = items.length;
      var headerSize = 6 + count * 16;
      var total = headerSize;
      items.forEach(function (item) { total += item.bytes.length; });

      var buffer = new ArrayBuffer(total);
      var view = new DataView(buffer);
      var out = new Uint8Array(buffer);

      view.setUint16(0, 0, true);  // reserved
      view.setUint16(2, 1, true);  // type: icon
      view.setUint16(4, count, true);

      var offset = headerSize;
      items.forEach(function (item, index) {
        var base = 6 + index * 16;
        view.setUint8(base, item.size >= 256 ? 0 : item.size);
        view.setUint8(base + 1, item.size >= 256 ? 0 : item.size);
        view.setUint8(base + 2, 0);   // color count
        view.setUint8(base + 3, 0);   // reserved
        view.setUint16(base + 4, 1, true);   // color planes
        view.setUint16(base + 6, 32, true);  // bits per pixel
        view.setUint32(base + 8, item.bytes.length, true);
        view.setUint32(base + 12, offset, true);
        out.set(item.bytes, offset);
        offset += item.bytes.length;
      });

      return new Blob([buffer], { type: 'image/x-icon' });
    });
  }

  /* ---------- 预览与代码 ---------- */
  function buildSnippet() {
    return [
      '<link rel="icon" href="/favicon.ico" sizes="any">',
      '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">',
      '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">',
      '<link rel="apple-touch-icon" sizes="180x180" href="/favicon-180x180.png">'
    ].join('\n');
  }

  function renderPreview(blobs) {
    releasePreviewUrls();
    previewGrid.innerHTML = '';

    SIZES.forEach(function (size) {
      var url = URL.createObjectURL(blobs[size]);
      state.previewUrls.push(url);

      var card = document.createElement('div');
      card.className = 'fav-card';

      var img = document.createElement('img');
      img.src = url;
      img.alt = size + ' 像素图标';

      var label = document.createElement('div');
      label.className = 'fav-label';
      label.textContent = size + ' × ' + size + ' PNG';

      card.appendChild(img);
      card.appendChild(label);
      previewGrid.appendChild(card);
    });
  }

  /* ---------- 生成 ---------- */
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
    setProgress(5);

    var blobs = {};
    state.baseCanvas = makeBaseCanvas(state.img);

    var chain = Promise.resolve();
    SIZES.forEach(function (size, index) {
      chain = chain.then(function () {
        var canvas = resizeCanvas(state.baseCanvas, size);
        return canvasToBlob(canvas).then(function (blob) {
          blobs[size] = blob;
          setProgress(Math.round((index + 1) / (SIZES.length + 1) * 100));
        });
      });
    });

    chain.then(function () {
      return buildIco(ICO_SIZES.map(function (size) {
        return { size: size, blob: blobs[size] };
      }));
    }).then(function (icoBlob) {
      var entries = [{ name: 'favicon.ico', blob: icoBlob }];
      SIZES.forEach(function (size) {
        entries.push({
          name: 'favicon-' + size + 'x' + size + '.png',
          blob: blobs[size]
        });
      });

      state.entries = entries;
      state.snippet = buildSnippet();
      renderPreview(blobs);
      snippetBox.value = state.snippet;

      setProgress(100);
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

  /* ---------- 复制与下载 ---------- */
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

  function download() {
    if (!state.entries.length) return;
    var entries = state.entries.slice();
    entries.push({
      name: 'favicon-snippet.txt',
      blob: new Blob([state.snippet], { type: 'text/plain;charset=utf-8' })
    });

    UI.setBusy(downloadBtn, true, '正在打包…');
    UI.zipAndDownload(entries, 'favicon.zip').then(function () {
      UI.toast('ZIP 已开始下载');
    }).catch(function (err) {
      showError('打包失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      UI.setBusy(downloadBtn, false);
    });
  }

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  $('fv-reset').addEventListener('click', resetAll);
  startBtn.addEventListener('click', start);
  copyBtn.addEventListener('click', function () {
    copyText(state.snippet).then(function () {
      UI.toast('引用代码已复制');
    }).catch(function () {
      UI.toast('复制失败，请手动选择');
    });
  });
  downloadBtn.addEventListener('click', download);
})();
