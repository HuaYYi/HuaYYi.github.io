/* ============================================================
   watermark-image.js —— 图片添加文字水印（单张或批量）
   依赖：jszip（可选，打包下载）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var MAX_FILES = 30;

  var state = {
    items: [],
    seq: 0,
    busy: false,
    pos: 'br',
    previewId: null,
    previewImg: null,
    previewToken: 0
  };

  var drop = $('wm-drop');
  var input = $('wm-file');
  var work = $('wm-work');
  var list = $('wm-list');
  var startBtn = $('wm-start');
  var addBtn = $('wm-add');
  var clearBtn = $('wm-clear');
  var progress = $('wm-progress');
  var bar = $('wm-bar');
  var pct = $('wm-pct');
  var errorBox = $('wm-error');
  var batch = $('wm-batch');
  var zipBtn = $('wm-zip');
  var preview = $('wm-preview');

  /* ---------- 提示 ---------- */
  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  /* ---------- 参数 ---------- */
  function readSettings() {
    var text = $('wm-text').value.replace(/^\s+|\s+$/g, '');
    var fontSize = Math.round(Number($('wm-size').value));
    if (!isFinite(fontSize) || fontSize < 4) fontSize = 4;
    if (fontSize > 400) fontSize = 400;

    return {
      text: text,
      fontSize: fontSize,
      color: $('wm-color').value || '#ffffff',
      opacity: Number($('wm-opacity').value) || 0.6,
      rotation: Number($('wm-rotate').value) || 0,
      pos: state.pos,
      tiled: $('wm-tiled').checked
    };
  }

  /* ---------- 绘制 ---------- */
  function drawWatermark(ctx, width, height, scale, opts, img, background) {
    ctx.clearRect(0, 0, width, height);
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, width, height);
    }
    if (img) {
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, width, height);
    }

    if (!opts.text) return;

    var fontSize = opts.fontSize * scale;
    if (fontSize < 1) fontSize = 1;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, opts.opacity));
    ctx.fillStyle = opts.color;
    ctx.font = '600 ' + fontSize.toFixed(2) + 'px "PingFang SC", "Microsoft YaHei", Arial, sans-serif';
    ctx.textBaseline = 'middle';

    var rad = opts.rotation * Math.PI / 180;

    if (opts.tiled) {
      var textWidth = ctx.measureText(opts.text).width;
      var stepX = Math.max(textWidth, fontSize * 2) + fontSize * 1.6;
      var stepY = fontSize * 2.4;
      ctx.textAlign = 'center';

      for (var y = -stepY; y <= height + stepY; y += stepY) {
        for (var x = -stepX; x <= width + stepX; x += stepX) {
          ctx.save();
          ctx.translate(x + stepX / 2, y);
          ctx.rotate(rad);
          ctx.fillText(opts.text, 0, 0);
          ctx.restore();
        }
      }
      ctx.restore();
      return;
    }

    var margin = Math.max(8 * scale, fontSize * 0.45);
    var pos = opts.pos || 'br';
    var measured = ctx.measureText(opts.text).width;

    var cos = Math.abs(Math.cos(rad));
    var sin = Math.abs(Math.sin(rad));
    var boxW = measured * cos + fontSize * sin;
    var boxH = measured * sin + fontSize * cos;

    var boxX = pos.charAt(1) === 'l' ? margin
      : (pos.charAt(1) === 'r' ? width - margin - boxW : (width - boxW) / 2);
    var boxY = pos.charAt(0) === 't' ? margin
      : (pos.charAt(0) === 'b' ? height - margin - boxH : (height - boxH) / 2);

    ctx.textAlign = 'center';
    ctx.translate(boxX + boxW / 2, boxY + boxH / 2);
    ctx.rotate(rad);
    ctx.fillText(opts.text, 0, 0);
    ctx.restore();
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
        id: 'wm-' + state.seq + '-' + Date.now(),
        file: file,
        name: file.name || ('image-' + state.seq),
        size: file.size,
        status: 'pending',
        blob: null,
        error: '',
        thumb: URL.createObjectURL(file)
      });
    });

    state.previewId = null;
    state.previewImg = null;
    clearError();
    render();
    refreshPreview();
  }

  function clearAll() {
    if (state.busy) return;
    state.items.forEach(function (item) { URL.revokeObjectURL(item.thumb); });
    state.items = [];
    state.previewId = null;
    state.previewImg = null;
    preview.innerHTML = '<span class="wm-placeholder">选择图片后可在此预览水印效果</span>';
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
    if (state.previewId === id) {
      state.previewId = null;
      state.previewImg = null;
    }
    render();
    refreshPreview();
  }

  function markStale() {
    state.items.forEach(function (item) {
      if (item.status === 'done') {
        item.status = 'pending';
        item.blob = null;
      }
    });
    render();
  }

  /* ---------- 渲染 ---------- */
  function statsHtml(item) {
    if (item.status === 'done') {
      return '已生成 ' + (item.blob.type === 'image/png' ? 'PNG' : 'JPEG') +
        ' · ' + UI.fmtSize(item.blob.size);
    }
    if (item.status === 'busy') return '正在生成…';
    if (item.status === 'error') return '<span class="wm-bad">' + UI.esc(item.error || '生成失败') + '</span>';
    return '原始 ' + UI.fmtSize(item.size) + ' · 待生成';
  }

  function render() {
    if (!state.items.length) {
      work.classList.add('hidden');
      drop.classList.remove('hidden');
      return;
    }
    drop.classList.add('hidden');
    work.classList.remove('hidden');
    $('wm-count').textContent = '共 ' + state.items.length + ' 张图片';

    var html = '';
    state.items.forEach(function (item) {
      var ok = item.status === 'done';
      html += '<div class="file-item" data-id="' + item.id + '">' +
        '<img class="fi-thumb" alt="缩略图" src="' + item.thumb + '">' +
        '<div class="fi-body">' +
          '<div class="fi-name" title="' + UI.esc(item.name) + '">' + UI.esc(item.name) + '</div>' +
          '<div class="fi-meta">' + statsHtml(item) + '</div>' +
        '</div>' +
        '<div class="fi-actions">' +
          (ok ? '<button type="button" class="btn btn-sm" data-download>下载</button>' : '') +
          '<button type="button" class="icon-btn danger" data-remove title="移除该图片" aria-label="移除该图片">×</button>' +
        '</div>' +
      '</div>';
    });
    list.innerHTML = html;
    updateBatch();
  }

  function updateBatch() {
    var done = state.items.filter(function (item) { return item.status === 'done' && item.blob; });
    if (!done.length) {
      batch.classList.add('hidden');
      return;
    }
    var total = 0;
    done.forEach(function (item) { total += item.blob.size; });
    $('wm-batch-count').textContent = '已生成 ' + done.length + ' 张';
    $('wm-batch-size').textContent = '合计约 ' + UI.fmtSize(total);
    zipBtn.disabled = !window.JSZip;
    batch.classList.remove('hidden');
  }

  function outputName(item, used) {
    var ext = item.blob.type === 'image/png' ? 'png' : 'jpg';
    var stem = UI.baseName(item.name);
    var name = stem + '-watermark.' + ext;
    if (used[name]) {
      used[name] += 1;
      name = stem + '-watermark-' + used[name] + '.' + ext;
    } else {
      used[name] = 1;
    }
    return name;
  }

  /* ---------- 预览 ---------- */
  function ensurePreviewImage(item) {
    if (state.previewId === item.id && state.previewImg) {
      return Promise.resolve(state.previewImg);
    }
    return UI.readDataUrl(item.file).then(function (dataUrl) {
      return UI.loadImage(dataUrl);
    }).then(function (img) {
      state.previewId = item.id;
      state.previewImg = img;
      return img;
    });
  }

  function refreshPreview() {
    if (!state.items.length) return;
    var item = state.items[0];
    var token = ++state.previewToken;
    var opts = readSettings();

    ensurePreviewImage(item).then(function (img) {
      if (token !== state.previewToken) return;
      var naturalW = img.naturalWidth;
      var naturalH = img.naturalHeight;
      var scale = Math.min(1, 760 / naturalW, 520 / naturalH);
      if (!isFinite(scale) || scale <= 0) scale = 1;

      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(naturalW * scale));
      canvas.height = Math.max(1, Math.round(naturalH * scale));
      drawWatermark(canvas.getContext('2d'), canvas.width, canvas.height, scale, opts, img, '#ffffff');

      preview.innerHTML = '';
      preview.appendChild(canvas);
    }).catch(function () {
      if (token === state.previewToken) {
        preview.innerHTML = '<span class="wm-placeholder">图片预览失败</span>';
      }
    });
  }

  /* ---------- 生成 ---------- */
  function canvasToBlob(canvas, mime, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error('图片生成失败'));
      }, mime, quality);
    });
  }

  function mimeFor(item) {
    var type = (item.file.type || '').toLowerCase();
    if (type === 'image/png' || type === 'image/webp') return 'image/png';
    if (/\.png$/i.test(item.name) || /\.webp$/i.test(item.name)) return 'image/png';
    return 'image/jpeg';
  }

  function processOne(item, opts) {
    return UI.readDataUrl(item.file).then(function (dataUrl) {
      return UI.loadImage(dataUrl);
    }).then(function (img) {
      var width = img.naturalWidth;
      var height = img.naturalHeight;
      if (!width || !height) throw new Error('图片尺寸无效');

      var canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      var mime = mimeFor(item);
      var ctx = canvas.getContext('2d');
      drawWatermark(ctx, width, height, 1, opts, img, mime === 'image/jpeg' ? '#ffffff' : null);

      return canvasToBlob(canvas, mime, 0.92);
    });
  }

  function updateProgress(done, total) {
    var percent = total ? Math.round(done / total * 100) : 0;
    bar.style.width = percent + '%';
    pct.textContent = done + '/' + total + ' · ' + percent + '%';
  }

  function start() {
    if (state.busy || !state.items.length) return;

    var opts = readSettings();
    if (!opts.text) {
      showError('请输入水印文字');
      return;
    }

    clearError();
    state.busy = true;
    UI.setBusy(startBtn, true, '正在生成…');
    addBtn.disabled = true;
    clearBtn.disabled = true;
    progress.classList.remove('hidden');

    state.items.forEach(function (item) {
      item.status = 'pending';
      item.blob = null;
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

      return processOne(item, opts).then(function (blob) {
        item.blob = blob;
        item.status = 'done';
      }).catch(function (err) {
        item.status = 'error';
        item.error = err && err.message ? err.message : '生成失败';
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
        showError('生成失败，请换一张图片重试');
      } else if (failed) {
        showError('完成 ' + ok.length + ' 张，失败 ' + failed + ' 张');
      } else {
        UI.toast('水印已生成');
      }
    }).catch(function (err) {
      state.busy = false;
      UI.setBusy(startBtn, false);
      addBtn.disabled = false;
      clearBtn.disabled = false;
      progress.classList.add('hidden');
      showError('生成失败：' + (err && err.message ? err.message : String(err)));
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
    UI.zipAndDownload(entries, 'watermarked-images.zip').then(function () {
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

  list.addEventListener('click', function (e) {
    if (state.busy) return;
    var target = e.target;
    var row = target && target.closest ? target.closest('.file-item') : null;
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

  $('wm-opacity').addEventListener('input', function () {
    $('wm-opacity-label').textContent = Math.round(Number(this.value) * 100) + '%';
    refreshPreview();
  });

  $('wm-rotate').addEventListener('input', function () {
    $('wm-rotate-label').textContent = Math.round(Number(this.value)) + '°';
    refreshPreview();
  });

  $('wm-text').addEventListener('input', refreshPreview);
  $('wm-size').addEventListener('input', refreshPreview);
  $('wm-color').addEventListener('input', refreshPreview);
  $('wm-tiled').addEventListener('change', refreshPreview);

  Array.prototype.forEach.call(document.querySelectorAll('.wm-pos'), function (btn) {
    btn.addEventListener('click', function () {
      Array.prototype.forEach.call(document.querySelectorAll('.wm-pos'), function (other) {
        other.classList.remove('active');
      });
      btn.classList.add('active');
      state.pos = btn.getAttribute('data-pos');
      refreshPreview();
    });
  });

  startBtn.addEventListener('click', start);
  zipBtn.addEventListener('click', downloadZip);

  /* 修改参数后标记旧结果为待生成 */
  ['wm-text', 'wm-size', 'wm-color', 'wm-opacity', 'wm-rotate', 'wm-tiled'].forEach(function (id) {
    $(id).addEventListener('change', function () {
      if (!state.busy) markStale();
    });
  });
  Array.prototype.forEach.call(document.querySelectorAll('.wm-pos'), function (btn) {
    btn.addEventListener('click', function () {
      if (!state.busy) markStale();
    });
  });
})();
