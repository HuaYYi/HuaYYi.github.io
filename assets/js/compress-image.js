/* ============================================================
   compress-image.js —— 批量图片压缩
   依赖：browser-image-compression（imageCompression）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var MAX_FILES = 40;

  var state = {
    items: [],
    seq: 0,
    busy: false
  };

  var drop = $('ci-drop');
  var input = $('ci-file');
  var work = $('ci-work');
  var list = $('ci-list');
  var startBtn = $('ci-start');
  var addBtn = $('ci-add');
  var clearBtn = $('ci-clear');
  var progress = $('ci-progress');
  var bar = $('ci-bar');
  var pct = $('ci-pct');
  var errorBox = $('ci-error');
  var batch = $('ci-batch');
  var zipBtn = $('ci-zip');

  var webpOK = (function () {
    try {
      var canvas = document.createElement('canvas');
      return canvas.toDataURL('image/webp').indexOf('data:image/webp') === 0;
    } catch (err) {
      return false;
    }
  })();

  /* ---------- 提示 ---------- */
  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  /* ---------- 文件 ---------- */
  function isImage(file) {
    if (!file) return false;
    if (/^image\//.test(file.type || '')) return true;
    return /\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name || '');
  }

  function addFiles(files) {
    if (state.busy) return;
    var all = Array.prototype.slice.call(files || []);
    if (!all.length) return;

    var images = all.filter(isImage);
    if (!images.length) {
      UI.toast('请选择图片文件（JPG / PNG / WebP）');
      return;
    }
    if (all.length !== images.length) {
      UI.toast('已忽略 ' + (all.length - images.length) + ' 个非图片文件');
    }

    var room = MAX_FILES - state.items.length;
    if (images.length > room) {
      UI.toast('最多 ' + MAX_FILES + ' 张，已截取前 ' + room + ' 张');
      images = images.slice(0, room);
    }

    images.forEach(function (file) {
      state.seq += 1;
      state.items.push({
        id: 'ci-' + state.seq + '-' + Date.now(),
        file: file,
        name: file.name || ('image-' + state.seq),
        size: file.size,
        status: 'pending',
        blob: null,
        outSize: 0,
        error: '',
        thumb: URL.createObjectURL(file)
      });
    });

    clearError();
    render();
  }

  function clearAll() {
    if (state.busy) return;
    state.items.forEach(function (item) {
      URL.revokeObjectURL(item.thumb);
    });
    state.items = [];
    progress.classList.add('hidden');
    clearError();
    render();
  }

  function removeItem(id) {
    if (state.busy) return;
    for (var i = 0; i < state.items.length; i += 1) {
      if (state.items[i].id === id) {
        URL.revokeObjectURL(state.items[i].thumb);
        state.items.splice(i, 1);
        break;
      }
    }
    render();
  }

  /* ---------- 渲染 ---------- */
  function statsHtml(item) {
    var base = '<span>原始 ' + UI.fmtSize(item.size) + '</span>';
    if (item.status === 'done') {
      var percent = item.size ? (1 - item.outSize / item.size) * 100 : 0;
      var cls = percent >= 0 ? 'ci-save' : 'ci-save bad';
      var text = percent >= 0
        ? '节省 ' + percent.toFixed(1) + '%'
        : '增大 ' + Math.abs(percent).toFixed(1) + '%';
      return base +
        '<span>输出 ' + UI.fmtSize(item.outSize) + '</span>' +
        '<span class="' + cls + '">' + text + '</span>';
    }
    if (item.status === 'busy') {
      return base + '<span>压缩中…</span>';
    }
    if (item.status === 'error') {
      return base + '<span class="ci-err">' + UI.esc(item.error || '压缩失败') + '</span>';
    }
    return base + '<span>待压缩</span>';
  }

  function render() {
    if (!state.items.length) {
      work.classList.add('hidden');
      drop.classList.remove('hidden');
      return;
    }
    drop.classList.add('hidden');
    work.classList.remove('hidden');
    $('ci-count').textContent = '共 ' + state.items.length + ' 张图片';

    var html = '';
    state.items.forEach(function (item) {
      html += '<div class="ci-item" data-id="' + item.id + '">' +
        '<img class="ci-thumb" alt="缩略图" src="' + item.thumb + '">' +
        '<div class="ci-body">' +
          '<div class="ci-name" title="' + UI.esc(item.name) + '">' + UI.esc(item.name) + '</div>' +
          '<div class="ci-stats">' + statsHtml(item) + '</div>' +
        '</div>' +
        '<div class="ci-actions">' +
          (item.status === 'done'
            ? '<button type="button" class="btn btn-sm" data-download>下载</button>'
            : '') +
          '<button type="button" class="icon-btn danger" data-remove title="移除该图片" aria-label="移除该图片">×</button>' +
        '</div>' +
      '</div>';
    });
    list.innerHTML = html;
    updateBatch();
  }

  function updateBatch() {
    var done = state.items.filter(function (item) { return item.status === 'done'; });
    if (!done.length) {
      batch.classList.add('hidden');
      return;
    }

    var original = 0;
    var output = 0;
    done.forEach(function (item) {
      original += item.size;
      output += item.outSize;
    });

    var percent = original ? (1 - output / original) * 100 : 0;
    var tail = percent >= 0
      ? '共节省 ' + percent.toFixed(1) + '%'
      : '共增大 ' + Math.abs(percent).toFixed(1) + '%';

    $('ci-batch-count').textContent = '已完成 ' + done.length + ' 张';
    $('ci-batch-size').textContent = UI.fmtSize(original) + ' → ' + UI.fmtSize(output) + '，' + tail;
    zipBtn.disabled = !window.JSZip;
    batch.classList.remove('hidden');
  }

  /* ---------- 参数 ---------- */
  function readOptions() {
    var format = $('ci-format').value;
    if (format === 'webp' && !webpOK) {
      showError('当前浏览器不支持 WebP 输出，请改用 JPEG 或 PNG');
      return null;
    }

    var maxW = Math.floor(Number($('ci-maxw').value));
    var maxH = Math.floor(Number($('ci-maxh').value));
    if ((maxW && maxW < 1) || (maxH && maxH < 1)) {
      showError('最大宽度和高度需为正整数');
      return null;
    }
    if (!isFinite(maxW)) maxW = 0;
    if (!isFinite(maxH)) maxH = 0;

    return {
      format: format,
      quality: Number($('ci-quality').value) || 0.7,
      maxW: maxW > 0 ? maxW : 0,
      maxH: maxH > 0 ? maxH : 0
    };
  }

  function mimeFor(item, opts) {
    if (opts.format === 'jpeg') return 'image/jpeg';
    if (opts.format === 'png') return 'image/png';
    if (opts.format === 'webp') return 'image/webp';

    var type = (item.file.type || '').toLowerCase();
    if (type === 'image/jpeg' || type === 'image/png' || type === 'image/webp') return type;
    var ext = /\.([a-z0-9]+)$/i.exec(item.name);
    ext = ext ? ext[1].toLowerCase() : '';
    if (ext === 'png') return 'image/png';
    if (ext === 'webp') return 'image/webp';
    return 'image/jpeg';
  }

  function extFromMime(mime) {
    if (mime === 'image/png') return 'png';
    if (mime === 'image/webp') return 'webp';
    return 'jpg';
  }

  function outputName(item, mime, used) {
    var name = UI.baseName(item.name) + '-compressed.' + extFromMime(mime);
    if (used[name]) {
      used[name] += 1;
      name = UI.baseName(item.name) + '-compressed-' + used[name] + '.' + extFromMime(mime);
    } else {
      used[name] = 1;
    }
    return name;
  }

  /* ---------- 压缩 ---------- */
  function canvasToBlob(canvas, mime, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error('图片生成失败'));
      }, mime, quality);
    });
  }

  function resizeIfNeeded(blob, opts) {
    if (!opts.maxW && !opts.maxH) return Promise.resolve(blob);

    var url = URL.createObjectURL(blob);
    return UI.loadImage(url).then(function (img) {
      var width = img.naturalWidth;
      var height = img.naturalHeight;
      var scale = 1;
      if (opts.maxW) scale = Math.min(scale, opts.maxW / width);
      if (opts.maxH) scale = Math.min(scale, opts.maxH / height);
      if (scale >= 1) {
        URL.revokeObjectURL(url);
        return blob;
      }

      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      var ctx = canvas.getContext('2d');
      if (opts.mime === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      return canvasToBlob(canvas, opts.mime, opts.quality);
    }, function (err) {
      URL.revokeObjectURL(url);
      throw err;
    });
  }

  function compressOne(item, opts) {
    if (!window.imageCompression) {
      return Promise.reject(new Error('压缩组件未加载'));
    }
    var mime = mimeFor(item, opts);
    var local = {
      mime: mime,
      quality: opts.quality,
      maxW: opts.maxW,
      maxH: opts.maxH
    };

    return window.imageCompression(item.file, {
      initialQuality: opts.quality,
      fileType: mime,
      useWebWorker: true
    }).then(function (result) {
      var blob = result instanceof Blob ? result : new Blob([result], { type: mime });
      return resizeIfNeeded(blob, local);
    });
  }

  function updateProgress(done, total) {
    var percent = total ? Math.round(done / total * 100) : 0;
    bar.style.width = percent + '%';
    pct.textContent = done + '/' + total + ' · ' + percent + '%';
  }

  function start() {
    if (state.busy || !state.items.length) return;
    if (!window.imageCompression) {
      showError('压缩组件加载失败，请刷新页面或检查网络');
      return;
    }

    clearError();
    var opts = readOptions();
    if (!opts) return;

    state.busy = true;
    UI.setBusy(startBtn, true, '正在压缩…');
    addBtn.disabled = true;
    clearBtn.disabled = true;
    progress.classList.remove('hidden');

    state.items.forEach(function (item) {
      item.status = 'pending';
      item.blob = null;
      item.outSize = 0;
      item.error = '';
    });
    render();

    var total = state.items.length;
    var done = 0;

    function step(index) {
      if (index >= state.items.length) return Promise.resolve();
      var item = state.items[index];
      item.status = 'busy';
      render();

      return compressOne(item, opts).then(function (blob) {
        item.blob = blob;
        item.outSize = blob.size;
        item.status = 'done';
      }).catch(function (err) {
        item.status = 'error';
        item.error = err && err.message ? err.message : '压缩失败';
      }).then(function () {
        done += 1;
        updateProgress(done, total);
        render();
        return step(index + 1);
      });
    }

    step(0).then(function () {
      state.busy = false;
      UI.setBusy(startBtn, false);
      addBtn.disabled = false;
      clearBtn.disabled = false;
      progress.classList.add('hidden');

      var ok = state.items.filter(function (item) { return item.status === 'done'; });
      var failed = state.items.length - ok.length;
      if (!ok.length) {
        showError('压缩失败，请换一张图片重试');
      } else if (failed) {
        showError('完成 ' + ok.length + ' 张，失败 ' + failed + ' 张');
      } else {
        UI.toast('压缩完成');
      }
    }).catch(function (err) {
      state.busy = false;
      UI.setBusy(startBtn, false);
      addBtn.disabled = false;
      clearBtn.disabled = false;
      progress.classList.add('hidden');
      showError('压缩失败：' + (err && err.message ? err.message : String(err)));
    });
  }

  /* ---------- 下载 ---------- */
  function downloadItem(item) {
    if (!item.blob) return;
    var mime = item.blob.type || 'image/jpeg';
    var used = {};
    UI.downloadBlob(item.blob, outputName(item, mime, used));
  }

  function downloadZip() {
    if (!window.JSZip) {
      showError('打包组件未加载，请刷新页面重试');
      return;
    }
    var ok = state.items.filter(function (item) { return item.status === 'done' && item.blob; });
    if (!ok.length) return;

    var used = {};
    var entries = ok.map(function (item) {
      var mime = item.blob.type || 'image/jpeg';
      return { name: outputName(item, mime, used), blob: item.blob };
    });

    UI.setBusy(zipBtn, true, '正在打包…');
    UI.zipAndDownload(entries, 'compressed-images.zip').then(function () {
      UI.toast('ZIP 已生成');
    }).catch(function (err) {
      showError('打包失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      UI.setBusy(zipBtn, false);
    });
  }

  /* ---------- 事件 ---------- */
  UI.bindDropzone(drop, input, addFiles);

  addBtn.addEventListener('click', function () {
    if (!state.busy) input.click();
  });

  clearBtn.addEventListener('click', function () {
    if (!state.busy) clearAll();
  });

  $('ci-quality').addEventListener('input', function () {
    $('ci-q-label').textContent = Math.round(Number(this.value) * 100) + '%';
  });

  list.addEventListener('click', function (e) {
    if (state.busy) return;
    var target = e.target;
    var row = target && target.closest ? target.closest('.ci-item') : null;
    if (!row) return;
    var id = row.getAttribute('data-id');
    var item = null;
    for (var i = 0; i < state.items.length; i += 1) {
      if (state.items[i].id === id) { item = state.items[i]; break; }
    }
    if (!item) return;

    if (target.closest('[data-remove]')) {
      removeItem(id);
    } else if (target.closest('[data-download]')) {
      downloadItem(item);
    }
  });

  startBtn.addEventListener('click', start);
  zipBtn.addEventListener('click', downloadZip);
})();
