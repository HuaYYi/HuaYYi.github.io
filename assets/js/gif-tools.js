/* ============================================================
   gif-tools.js —— GIF 裁剪 / 缩放 / 分割
   依赖：gifuct-js（解析）、gif.js（编码）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var WORKER_URL = 'https://cdn.jsdelivr.net/npm/gif.js@0.2.0/dist/gif.worker.js';
  var MAX_FRAMES = 300;
  var MAX_FRAME_PIXELS = 8000000;
  var MAX_TOTAL_PIXELS = 24000000;
  var MAX_DIM = 2000;

  var state = {
    file: null,
    width: 0,
    height: 0,
    frames: [],
    busy: false,
    loading: false,
    tab: 'crop',
    timer: null
  };

  var drop = $('gt-drop');
  var input = $('gt-file');
  var work = $('gt-work');
  var nameEl = $('gt-name');
  var metaEl = $('gt-meta');
  var canvas = $('gt-canvas');
  var resetBtn = $('gt-reset');
  var startBtn = $('gt-start');
  var progress = $('gt-progress');
  var bar = $('gt-bar');
  var pctEl = $('gt-pct');
  var stageEl = $('gt-stage');
  var resultBox = $('gt-result');
  var errorBox = $('gt-error');

  var cxEl = $('gt-cx');
  var cyEl = $('gt-cy');
  var cwEl = $('gt-cw');
  var chEl = $('gt-ch');
  var cropAllBtn = $('gt-crop-all');
  var cropInfo = $('gt-crop-info');

  var scaleModeEl = $('gt-scale-mode');
  var percentEl = $('gt-percent');
  var widthEl = $('gt-width');
  var percentField = $('gt-percent-field');
  var widthField = $('gt-width-field');
  var scaleInfo = $('gt-scale-info');

  var splitEl = $('gt-split');
  var splitInfo = $('gt-split-info');

  var tabBtns = Array.prototype.slice.call(document.querySelectorAll('.gt-tabs .nav-tab'));
  var panels = Array.prototype.slice.call(document.querySelectorAll('[data-panel]'));

  var workerUrlPromise = null;

  /* ---------- 通用 ---------- */
  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function hideOutput() {
    if (state.busy) return;
    resultBox.classList.add('hidden');
    progress.classList.add('hidden');
    stageEl.classList.add('hidden');
    clearError();
  }

  function setProgress(value, stage) {
    var p = Math.max(0, Math.min(100, Number(value) || 0));
    bar.style.width = p + '%';
    pctEl.textContent = Math.round(p) + '%';
    if (stage) stageEl.textContent = stage;
  }

  /* ---------- 播放预览 ---------- */
  function stopPlay() {
    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }
  }

  function startPlay() {
    stopPlay();
    var ctx = canvas.getContext('2d');
    canvas.width = state.width;
    canvas.height = state.height;
    var index = 0;

    function draw() {
      var frame = state.frames[index];
      if (!frame) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(frame.canvas, 0, 0);
      state.timer = setTimeout(function () {
        index = (index + 1) % state.frames.length;
        draw();
      }, frame.delay);
    }
    draw();
  }

  /* ---------- 解析与合成 ---------- */
  function compositeFrames(gif, frames) {
    var width = gif.lsd.width;
    var height = gif.lsd.height;
    var base = document.createElement('canvas');
    base.width = width;
    base.height = height;
    var ctx = base.getContext('2d');

    var temp = document.createElement('canvas');
    var out = [];
    var prevDisposal = 0;
    var prevDims = null;
    var prevSnapshot = null;

    for (var i = 0; i < frames.length; i += 1) {
      var frame = frames[i];

      if (prevDims) {
        if (prevDisposal === 2) {
          ctx.clearRect(prevDims.left, prevDims.top, prevDims.width, prevDims.height);
        } else if (prevDisposal === 3 && prevSnapshot) {
          ctx.putImageData(prevSnapshot, 0, 0);
        }
      }

      var snapshot = frame.disposalType === 3 ? ctx.getImageData(0, 0, width, height) : null;
      var dims = frame.dims;

      if (dims && frame.patch && frame.patch.length === dims.width * dims.height * 4) {
        temp.width = dims.width;
        temp.height = dims.height;
        var tctx = temp.getContext('2d');
        var imgData = tctx.createImageData(dims.width, dims.height);
        imgData.data.set(frame.patch);
        tctx.putImageData(imgData, 0, 0);
        ctx.drawImage(temp, dims.left, dims.top);
      }

      var copy = document.createElement('canvas');
      copy.width = width;
      copy.height = height;
      copy.getContext('2d').drawImage(base, 0, 0);

      var delay = frame.delay ? frame.delay * 10 : 100;
      if (delay < 20) delay = 20;
      out.push({ canvas: copy, delay: delay });

      prevDisposal = frame.disposalType;
      prevDims = dims;
      prevSnapshot = snapshot;
    }

    return out;
  }

  function resetAll() {
    if (state.busy) return;
    stopPlay();
    state.file = null;
    state.width = 0;
    state.height = 0;
    state.frames = [];
    canvas.width = 0;
    canvas.height = 0;
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    progress.classList.add('hidden');
    stageEl.classList.add('hidden');
    resultBox.classList.add('hidden');
    resultBox.innerHTML = '';
    clearError();
  }

  function loadFile(file) {
    if (state.busy || state.loading) return;
    if (!/^image\/gif$/i.test(file.type || '') && !/\.gif$/i.test(file.name || '')) {
      UI.toast('请选择 GIF 文件');
      return;
    }
    if (!window.gifuct) {
      showError('GIF 解析组件加载失败，请检查网络后刷新页面');
      return;
    }

    state.loading = true;
    clearError();

    UI.readBuffer(file).then(function (buffer) {
      var gif = window.gifuct.parseGIF(new Uint8Array(buffer));
      var frames = window.gifuct.decompressFrames(gif, true);
      var width = gif.lsd.width;
      var height = gif.lsd.height;

      if (!frames.length) throw new Error('没有解析到帧');
      if (frames.length > MAX_FRAMES) {
        throw new Error('帧数过多（' + frames.length + ' 帧），最多支持 ' + MAX_FRAMES + ' 帧');
      }
      if (width * height > MAX_FRAME_PIXELS) {
        throw new Error('GIF 尺寸过大（' + width + ' × ' + height + '），请先压缩后再处理');
      }
      if (width * height * frames.length > MAX_TOTAL_PIXELS) {
        throw new Error('GIF 帧数或尺寸过大，超出浏览器可处理范围');
      }

      state.file = file;
      state.width = width;
      state.height = height;
      state.frames = compositeFrames(gif, frames);

      drop.classList.add('hidden');
      work.classList.remove('hidden');
      nameEl.textContent = file.name;

      var duration = state.frames.reduce(function (sum, item) {
        return sum + item.delay;
      }, 0);
      metaEl.textContent = width + ' × ' + height + ' px · ' +
        state.frames.length + ' 帧 · ' +
        (duration / 1000).toFixed(1) + ' 秒 · ' + UI.fmtSize(file.size);

      setupInputs();
      startPlay();
    }).catch(function (err) {
      var message = 'GIF 解析失败：' + (err && err.message ? err.message : String(err));
      showError(message);
      if (work.classList.contains('hidden')) UI.toast(message);
    }).then(function () {
      state.loading = false;
    });
  }

  function setupInputs() {
    cxEl.value = '0';
    cyEl.value = '0';
    cwEl.value = String(state.width);
    chEl.value = String(state.height);
    cropInfo.textContent = '原图 ' + state.width + ' × ' + state.height + ' px，原点在左上角。';

    percentEl.value = '50';
    widthEl.value = String(Math.min(state.width, MAX_DIM));
    switchScaleMode();

    var maxSplit = Math.max(0, state.frames.length - 1);
    splitEl.max = String(maxSplit);
    splitEl.value = String(Math.max(1, Math.floor(state.frames.length / 2)));
    splitEl.disabled = maxSplit < 1;
    splitInfo.textContent = maxSplit > 0
      ? '共 ' + state.frames.length + ' 帧，请在 1 到 ' + maxSplit + ' 之间选择切分位置。'
      : '当前 GIF 只有 1 帧，无法分割。';
  }

  /* ---------- 参数 ---------- */
  function readCrop() {
    var x = parseInt(cxEl.value, 10);
    var y = parseInt(cyEl.value, 10);
    var w = parseInt(cwEl.value, 10);
    var h = parseInt(chEl.value, 10);

    if (!isFinite(x) || !isFinite(y) || !isFinite(w) || !isFinite(h)) {
      return { error: '请填写完整的裁剪参数' };
    }
    if (x < 0 || y < 0 || w < 1 || h < 1) {
      return { error: '裁剪的宽高需为正整数，起点不能为负数' };
    }
    if (x + w > state.width || y + h > state.height) {
      return { error: '裁剪区域超出了原图范围' };
    }
    return { x: x, y: y, width: w, height: h };
  }

  function computeScale() {
    if (scaleModeEl.value === 'width') {
      var targetW = parseInt(widthEl.value, 10);
      if (!isFinite(targetW) || targetW < 1) return { error: '目标宽度需为正整数' };
      var targetH = Math.max(1, Math.round(state.height * targetW / state.width));
      if (targetW > MAX_DIM || targetH > MAX_DIM) {
        return { error: '输出最长边不能超过 ' + MAX_DIM + ' px' };
      }
      return { width: targetW, height: targetH };
    }

    var percent = parseInt(percentEl.value, 10);
    if (!isFinite(percent) || percent < 1) return { error: '百分比需为正整数' };
    var w = Math.max(1, Math.round(state.width * percent / 100));
    var h = Math.max(1, Math.round(state.height * percent / 100));
    if (w > MAX_DIM || h > MAX_DIM) {
      return { error: '输出最长边不能超过 ' + MAX_DIM + ' px，请减小百分比' };
    }
    return { width: w, height: h };
  }

  function updateScaleInfo() {
    var scale = computeScale();
    scaleInfo.textContent = scale.error
      ? scale.error
      : '输出尺寸：' + scale.width + ' × ' + scale.height + ' px。';
  }

  function switchScaleMode() {
    var widthMode = scaleModeEl.value === 'width';
    percentField.classList.toggle('hidden', widthMode);
    widthField.classList.toggle('hidden', !widthMode);
    updateScaleInfo();
  }

  function switchTab(tab) {
    state.tab = tab;
    tabBtns.forEach(function (btn) {
      var active = btn.getAttribute('data-tab') === tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    panels.forEach(function (panel) {
      panel.classList.toggle('hidden', panel.getAttribute('data-panel') !== tab);
    });
    startBtn.textContent = tab === 'split' ? '分割并生成两个 GIF' : '生成 GIF';
    hideOutput();
  }

  /* ---------- 编码 ---------- */
  function getWorkerUrl() {
    if (!workerUrlPromise) {
      workerUrlPromise = fetch(WORKER_URL).then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.blob();
      }).then(function (blob) {
        return URL.createObjectURL(blob);
      }).catch(function () {
        return WORKER_URL;
      });
    }
    return workerUrlPromise;
  }

  function encode(frames, width, height, onProgress) {
    return getWorkerUrl().then(function (workerScript) {
      return new Promise(function (resolve, reject) {
        var gif;
        try {
          gif = new window.GIF({
            workers: 2,
            quality: 10,
            width: width,
            height: height,
            repeat: 0,
            workerScript: workerScript
          });
        } catch (err) {
          reject(err);
          return;
        }

        frames.forEach(function (frame) {
          gif.addFrame(frame.canvas, { delay: frame.delay, copy: true });
        });
        gif.on('progress', function (p) { onProgress(p); });
        gif.on('finished', function (blob) { resolve(blob); });
        try {
          gif.render();
        } catch (err) {
          reject(err);
        }
      });
    });
  }

  function makeFrame(width, height, draw) {
    var c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    var ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    draw(ctx);
    return c;
  }

  function outName(suffix) {
    return UI.baseName(state.file ? state.file.name : 'animation') + suffix + '.gif';
  }

  function showResults(items) {
    resultBox.innerHTML = '';
    var text = document.createElement('p');
    text.textContent = '已生成 ' + items.length + ' 个 GIF，可分别下载。';
    resultBox.appendChild(text);

    var wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;margin-top:10px';
    items.forEach(function (item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary btn-sm';
      btn.textContent = item.label;
      btn.addEventListener('click', function () {
        UI.downloadBlob(item.blob, item.name);
      });
      wrap.appendChild(btn);
    });
    resultBox.appendChild(wrap);
    resultBox.classList.remove('hidden');
  }

  function finish() {
    state.busy = false;
    UI.setBusy(startBtn, false);
    tabBtns.forEach(function (btn) {
      btn.disabled = false;
    });
    progress.classList.add('hidden');
    stageEl.classList.add('hidden');
  }

  function start() {
    if (state.busy || !state.frames.length) return;
    if (!window.GIF) {
      showError('GIF 编码组件（gif.js）加载失败，请检查网络后刷新页面');
      return;
    }

    clearError();
    resultBox.classList.add('hidden');
    progress.classList.add('hidden');
    stageEl.classList.add('hidden');

    var tab = state.tab;
    var frames;
    var width;
    var height;
    var parts = null;

    if (tab === 'crop') {
      var crop = readCrop();
      if (crop.error) {
        showError(crop.error);
        return;
      }
      width = crop.width;
      height = crop.height;
      frames = state.frames.map(function (frame) {
        return {
          canvas: makeFrame(width, height, function (ctx) {
            ctx.drawImage(frame.canvas, -crop.x, -crop.y);
          }),
          delay: frame.delay
        };
      });
    } else if (tab === 'scale') {
      var scale = computeScale();
      if (scale.error) {
        showError(scale.error);
        return;
      }
      width = scale.width;
      height = scale.height;
      if (width * height * state.frames.length > MAX_TOTAL_PIXELS) {
        showError('输出尺寸过大，请减小缩放比例');
        return;
      }
      frames = state.frames.map(function (frame) {
        return {
          canvas: makeFrame(width, height, function (ctx) {
            ctx.drawImage(frame.canvas, 0, 0, width, height);
          }),
          delay: frame.delay
        };
      });
    } else {
      var splitAt = parseInt(splitEl.value, 10);
      var maxSplit = state.frames.length - 1;
      if (!isFinite(splitAt) || splitAt < 1 || splitAt > maxSplit) {
        showError('切分位置需在 1 到 ' + maxSplit + ' 之间');
        return;
      }
      width = state.width;
      height = state.height;
      parts = [state.frames.slice(0, splitAt), state.frames.slice(splitAt)];
    }

    state.busy = true;
    UI.setBusy(startBtn, true, '正在编码…');
    tabBtns.forEach(function (btn) {
      btn.disabled = true;
    });
    progress.classList.remove('hidden');
    stageEl.classList.remove('hidden');
    setProgress(0, '正在准备帧…');

    function onEncodeProgress(p) {
      setProgress(p * 100, '正在编码 GIF…');
    }

    var job;
    if (tab === 'split') {
      var blobs = [];
      job = encode(parts[0], width, height, function (p) {
        setProgress(p * 50, '正在编码第 1 个 GIF…');
      }).then(function (blob) {
        blobs.push(blob);
        return encode(parts[1], width, height, function (p) {
          setProgress(50 + p * 50, '正在编码第 2 个 GIF…');
        });
      }).then(function (blob) {
        blobs.push(blob);
        return blobs;
      });
    } else {
      job = encode(frames, width, height, onEncodeProgress);
    }

    job.then(function (blob) {
      setProgress(100, '编码完成');
      if (tab === 'split') {
        showResults([
          { label: '下载第 1 部分', name: outName('-part1'), blob: blob[0] },
          { label: '下载第 2 部分', name: outName('-part2'), blob: blob[1] }
        ]);
      } else {
        showResults([{
          label: '下载 GIF',
          name: outName(tab === 'crop' ? '-cropped' : '-scaled'),
          blob: blob
        }]);
      }
      UI.toast('GIF 已生成');
    }).catch(function (err) {
      showError('GIF 编码失败：' + (err && err.message ? err.message : String(err)));
    }).then(finish);
  }

  /* ---------- 事件 ---------- */
  UI.bindDropzone(drop, input, function (files) {
    if (files && files.length) loadFile(files[0]);
  });

  resetBtn.addEventListener('click', function () {
    resetAll();
  });

  cropAllBtn.addEventListener('click', function () {
    cxEl.value = '0';
    cyEl.value = '0';
    cwEl.value = String(state.width);
    chEl.value = String(state.height);
    hideOutput();
  });

  tabBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (state.busy) return;
      switchTab(btn.getAttribute('data-tab'));
    });
  });

  scaleModeEl.addEventListener('change', function () {
    switchScaleMode();
    hideOutput();
  });
  [percentEl, widthEl, cxEl, cyEl, cwEl, chEl, splitEl].forEach(function (el) {
    el.addEventListener('input', function () {
      updateScaleInfo();
      hideOutput();
    });
  });

  startBtn.addEventListener('click', start);

  switchTab('crop');
  updateScaleInfo();
})();
