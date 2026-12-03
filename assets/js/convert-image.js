/* ============================================================
   convert-image.js —— 批量图片格式转换
   依赖：jszip（可选，打包下载）、tool-utils.js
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

  var drop = $('cv-drop');
  var input = $('cv-file');
  var work = $('cv-work');
  var list = $('cv-list');
  var startBtn = $('cv-start');
  var addBtn = $('cv-add');
  var clearBtn = $('cv-clear');
  var progress = $('cv-progress');
  var bar = $('cv-bar');
  var pct = $('cv-pct');
  var errorBox = $('cv-error');
  var batch = $('cv-batch');
  var zipBtn = $('cv-zip');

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
        id: 'cv-' + state.seq + '-' + Date.now(),
        file: file,
        name: file.name || ('image-' + state.seq),
        size: file.size,
        status: 'pending',
        blob: null,
        width: 0,
        height: 0,
        error: '',
        thumb: URL.createObjectURL(file),
        outThumb: ''
      });
    });

    clearError();
    render();
  }

  function revokeItem(item) {
    if (item.thumb) URL.revokeObjectURL(item.thumb);
    if (item.outThumb) URL.revokeObjectURL(item.outThumb);
  }

  function clearAll() {
    if (state.busy) return;
    state.items.forEach(revokeItem);
    state.items = [];
    progress.classList.add('hidden');
    clearError();
    render();
  }

  function removeItem(id) {
    if (state.busy) return;
    for (var i = 0; i < state.items.length; i += 1) {
      if (state.items[i].id === id) {
        revokeItem(state.items[i]);
        state.items.splice(i, 1);
        break;
      }
    }
    render();
  }

  /* ---------- 渲染 ---------- */
  function formatLabel(mime) {
    if (mime === 'image/png') return 'PNG';
    if (mime === 'image/webp') return 'WebP';
    return 'JPEG';
  }

  function statsHtml(item) {
    var base = '<span>原始 ' + UI.fmtSize(item.size) + '</span>';
    if (item.status === 'done') {
      return base +
        '<span class="cv-out">' + formatLabel(item.blob.type) + ' · ' + UI.fmtSize(item.blob.size) + '</span>' +
        '<span>' + item.width + ' × ' + item.height + ' px</span>';
    }
    if (item.status === 'busy') {
      return base + '<span>转换中…</span>';
    }
    if (item.status === 'error') {
      return base + '<span class="cv-err">' + UI.esc(item.error || '转换失败') + '</span>';
    }
    return base + '<span>待转换</span>';
  }

  function render() {
    if (!state.items.length) {
      work.classList.add('hidden');
      drop.classList.remove('hidden');
      return;
    }
    drop.classList.add('hidden');
    work.classList.remove('hidden');
    $('cv-count').textContent = '共 ' + state.items.length + ' 张图片';

    var html = '';
    state.items.forEach(function (item) {
      html += '<div class="cv-item" data-id="' + item.id + '">' +
        '<img class="cv-thumb" alt="缩略图" src="' + (item.outThumb || item.thumb) + '">' +
        '<div class="cv-body">' +
          '<div class="cv-name" title="' + UI.esc(item.name) + '">' + UI.esc(item.name) + '</div>' +
          '<div class="cv-stats">' + statsHtml(item) + '</div>' +
        '</div>' +
        '<div class="cv-actions">' +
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
      output += item.blob.size;
    });

    $('cv-batch-count').textContent = '已完成 ' + done.length + ' 张';
    $('cv-batch-size').textContent = '原始 ' + UI.fmtSize(original) + ' → 输出 ' + UI.fmtSize(output);
    zipBtn.disabled = !window.JSZip;
    batch.classList.remove('hidden');
  }

  /* ---------- 参数 ---------- */
  function readOptions() {
    var format = $('cv-format').value;
    if (format === 'webp' && !webpOK) {
      showError('当前浏览器不支持 WebP 输出，请改用 JPEG 或 PNG');
      return null;
    }

    var maxEdge = Math.floor(Number($('cv-maxedge').value));
    if (maxEdge && maxEdge < 1) {
      showError('最大边长需为正整数');
      return null;
    }
    if (!isFinite(maxEdge) || maxEdge <= 0) maxEdge = 0;

    var bg = $('cv-bg').value || '#ffffff';
    if (!/^#[0-9a-f]{6}$/i.test(bg)) bg = '#ffffff';

    return {
      mime: 'image/' + format,
      quality: Number($('cv-quality').value) || 0.9,
      maxEdge: maxEdge,
      bg: bg
    };
  }

  function extFromMime(mime) {
    if (mime === 'image/png') return 'png';
    if (mime === 'image/webp') return 'webp';
    return 'jpg';
  }

  function outputName(item, used) {
    var ext = extFromMime(item.blob.type);
    var stem = UI.baseName(item.name);
    var name = stem + '-converted.' + ext;
    if (used[name]) {
      used[name] += 1;
      name = stem + '-converted-' + used[name] + '.' + ext;
    } else {
      used[name] = 1;
    }
    return name;
  }

  /* ---------- 转换 ---------- */
  function canvasToBlob(canvas, mime, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error('图片生成失败'));
      }, mime, quality);
    });
  }

  function convertOne(item, opts) {
    return UI.readDataUrl(item.file).then(function (dataUrl) {
      return UI.loadImage(dataUrl);
    }).then(function (img) {
      var width = img.naturalWidth;
      var height = img.naturalHeight;
      if (!width || !height) throw new Error('图片尺寸无效');

      var scale = 1;
      if (opts.maxEdge) scale = Math.min(1, opts.maxEdge / Math.max(width, height));

      var outW = Math.max(1, Math.round(width * scale));
      var outH = Math.max(1, Math.round(height * scale));

      var canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      var ctx = canvas.getContext('2d');
      if (opts.mime === 'image/jpeg') {
        ctx.fillStyle = opts.bg;
        ctx.fillRect(0, 0, outW, outH);
      }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, outW, outH);

      return canvasToBlob(canvas, opts.mime, opts.quality).then(function (blob) {
        return { blob: blob, width: outW, height: outH };
      });
    });
  }

  function updateProgress(done, total) {
    var percent = total ? Math.round(done / total * 100) : 0;
    bar.style.width = percent + '%';
    pct.textContent = done + '/' + total + ' · ' + percent + '%';
  }

  function start() {
    if (state.busy || !state.items.length) return;

    clearError();
    var opts = readOptions();
    if (!opts) return;

    state.busy = true;
    UI.setBusy(startBtn, true, '正在转换…');
    addBtn.disabled = true;
    clearBtn.disabled = true;
    progress.classList.remove('hidden');

    state.items.forEach(function (item) {
      if (item.outThumb) {
        URL.revokeObjectURL(item.outThumb);
        item.outThumb = '';
      }
      item.status = 'pending';
      item.blob = null;
      item.width = 0;
      item.height = 0;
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

      return convertOne(item, opts).then(function (result) {
        item.blob = result.blob;
        item.width = result.width;
        item.height = result.height;
        item.outThumb = URL.createObjectURL(result.blob);
        item.status = 'done';
      }).catch(function (err) {
        item.status = 'error';
        item.error = err && err.message ? err.message : '转换失败';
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
        showError('转换失败，请换一张图片重试');
      } else if (failed) {
        showError('完成 ' + ok.length + ' 张，失败 ' + failed + ' 张');
      } else {
        UI.toast('转换完成');
      }
    }).catch(function (err) {
      state.busy = false;
      UI.setBusy(startBtn, false);
      addBtn.disabled = false;
      clearBtn.disabled = false;
      progress.classList.add('hidden');
      showError('转换失败：' + (err && err.message ? err.message : String(err)));
    });
  }

  /* ---------- 下载 ---------- */
  function downloadItem(item) {
    if (!item.blob) return;
    var used = {};
    UI.downloadBlob(item.blob, outputName(item, used));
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
      return { name: outputName(item, used), blob: item.blob };
    });

    UI.setBusy(zipBtn, true, '正在打包…');
    UI.zipAndDownload(entries, 'converted-images.zip').then(function () {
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

  $('cv-quality').addEventListener('input', function () {
    $('cv-q-label').textContent = Math.round(Number(this.value) * 100) + '%';
  });

  list.addEventListener('click', function (e) {
    if (state.busy) return;
    var target = e.target;
    var row = target && target.closest ? target.closest('.cv-item') : null;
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
