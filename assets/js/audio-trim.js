/* ============================================================
   audio-trim.js —— 本地裁剪音频并导出 WAV
   依赖：tool-utils.js（ToolUI）
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var PEAK_BUCKETS = 3000;
  var MAX_OUTPUT_BYTES = 400 * 1024 * 1024;

  var state = {
    file: null,
    buffer: null,
    peaks: null,
    duration: 0,
    start: 0,
    end: 0,
    busy: false,
    loading: false,
    dragHandle: null,
    ctx: null,
    source: null,
    raf: 0,
    playFrom: 0,
    playCtxStart: 0
  };

  var drop = $('at-drop');
  var input = $('at-file');
  var work = $('at-work');
  var waveWrap = $('at-wave-wrap');
  var waveCanvas = $('at-wave');
  var region = $('at-region');
  var handleStart = $('at-handle-start');
  var handleEnd = $('at-handle-end');
  var playhead = $('at-playhead');
  var startInput = $('at-start');
  var endInput = $('at-end');
  var selText = $('at-sel');
  var totalText = $('at-total');
  var playBtn = $('at-play');
  var stopBtn = $('at-stop');
  var exportBtn = $('at-export');
  var resetBtn = $('at-reset');
  var progress = $('at-progress');
  var bar = $('at-bar');
  var pct = $('at-pct');
  var resultBox = $('at-result');
  var errorBox = $('at-error');

  /* ---------- 通用 ---------- */

  function clamp(value, min, max) {
    if (value < min) return min;
    if (value > max) return max;
    return value;
  }

  function fmtTime(seconds) {
    var sec = Math.max(0, Number(seconds) || 0);
    var minutes = Math.floor(sec / 60);
    var rest = sec - minutes * 60;
    return minutes + ':' + (rest < 10 ? '0' : '') + rest.toFixed(2);
  }

  function setProgress(percent, text) {
    bar.style.width = clamp(percent, 0, 100) + '%';
    pct.textContent = text == null ? Math.round(percent) + '%' : text;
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

  function isAudioFile(file) {
    if (!file) return false;
    if (/\.(mp3|wav|m4a|ogg)$/i.test(file.name)) return true;
    return /^audio\//i.test(file.type || '');
  }

  function ensureCtx() {
    if (!state.ctx) {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) throw new Error('当前浏览器不支持 Web Audio API');
      state.ctx = new Ctx();
    }
    if (state.ctx.state === 'suspended' && state.ctx.resume) {
      state.ctx.resume().catch(function () {});
    }
    return state.ctx;
  }

  function decodeAudio(ctx, arrayBuffer) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      function ok(buffer) {
        if (!settled) { settled = true; resolve(buffer); }
      }
      function fail(err) {
        if (!settled) { settled = true; reject(err || new Error('解码失败')); }
      }
      var result;
      try {
        result = ctx.decodeAudioData(arrayBuffer, ok, fail);
      } catch (err) {
        fail(err);
        return;
      }
      if (result && typeof result.then === 'function') {
        result.then(ok, fail);
      }
    });
  }

  /* ---------- 波形 ---------- */

  function computePeaks(buffer) {
    var channels = buffer.numberOfChannels;
    var length = buffer.length;
    var buckets = Math.min(PEAK_BUCKETS, length);
    var peaks = new Float32Array(buckets);
    if (!buckets) return peaks;

    var data = [];
    for (var c = 0; c < channels; c += 1) {
      data.push(buffer.getChannelData(c));
    }

    var step = length / buckets;
    for (var i = 0; i < buckets; i += 1) {
      var from = Math.floor(i * step);
      var to = Math.min(length, Math.floor((i + 1) * step));
      if (to <= from) to = from + 1;
      var max = 0;
      for (var f = from; f < to; f += 1) {
        for (var ch = 0; ch < channels; ch += 1) {
          var v = Math.abs(data[ch][f]);
          if (v > max) max = v;
        }
      }
      peaks[i] = max;
    }
    return peaks;
  }

  function drawWave() {
    if (!state.peaks) return;
    var width = waveWrap.clientWidth;
    var height = waveWrap.clientHeight;
    if (!width || !height) return;

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (waveCanvas._w !== width || waveCanvas._h !== height || waveCanvas._dpr !== dpr) {
      waveCanvas.width = Math.round(width * dpr);
      waveCanvas.height = Math.round(height * dpr);
      waveCanvas._w = width;
      waveCanvas._h = height;
      waveCanvas._dpr = dpr;
    }

    var ctx = waveCanvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    var styles = getComputedStyle(document.documentElement);
    var primary = (styles.getPropertyValue('--primary') || '').trim() || '#1d6ff2';
    var line = (styles.getPropertyValue('--border-strong') || '').trim() || '#dcdfe3';

    var mid = height / 2;
    ctx.strokeStyle = line;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, mid + 0.5);
    ctx.lineTo(width, mid + 0.5);
    ctx.stroke();
    ctx.globalAlpha = 1;

    var peaks = state.peaks;
    var bars = Math.max(1, Math.floor(width / 3));
    var step = width / bars;
    var startRatio = state.duration ? state.start / state.duration : 0;
    var endRatio = state.duration ? state.end / state.duration : 1;

    for (var i = 0; i < bars; i += 1) {
      var peak = peaks[Math.floor((i / bars) * peaks.length)] || 0;
      var half = Math.max(1, Math.min(mid - 2, peak * (mid - 4)));
      var center = (i + 0.5) / bars;
      ctx.globalAlpha = center >= startRatio && center <= endRatio ? 0.9 : 0.28;
      ctx.fillStyle = primary;
      ctx.fillRect(i * step, mid - half, Math.max(1, step - 1), half * 2);
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- 选区 ---------- */

  function minGap() {
    return Math.min(0.02, state.duration || 0);
  }

  function setStart(value) {
    var max = Math.max(0, state.end - minGap());
    state.start = clamp(value, 0, max);
  }

  function setEnd(value) {
    var min = Math.min(state.duration, state.start + minGap());
    state.end = clamp(value, min, state.duration);
  }

  function updateSelectionUI() {
    var ratioStart = state.duration ? state.start / state.duration * 100 : 0;
    var ratioEnd = state.duration ? state.end / state.duration * 100 : 100;

    region.style.left = ratioStart + '%';
    region.style.width = Math.max(0, ratioEnd - ratioStart) + '%';
    handleStart.style.left = ratioStart + '%';
    handleEnd.style.left = ratioEnd + '%';

    if (document.activeElement !== startInput) startInput.value = state.start.toFixed(2);
    if (document.activeElement !== endInput) endInput.value = state.end.toFixed(2);
    selText.textContent = fmtTime(state.end - state.start);
  }

  function seekByRatio(ratio, handle) {
    var time = clamp(ratio, 0, 1) * state.duration;
    if (handle === 'start') setStart(time);
    else setEnd(time);
    drawWave();
    updateSelectionUI();
  }

  function ratioFromEvent(event) {
    var rect = waveWrap.getBoundingClientRect();
    if (!rect.width) return 0;
    return clamp((event.clientX - rect.left) / rect.width, 0, 1);
  }

  waveWrap.addEventListener('pointerdown', function (event) {
    if (!state.buffer || state.busy || (event.button != null && event.button !== 0)) return;
    var handleEl = event.target && event.target.closest ? event.target.closest('.wf-handle') : null;
    var handle = handleEl ? handleEl.getAttribute('data-handle') : null;

    if (!handle) {
      var time = ratioFromEvent(event) * state.duration;
      handle = Math.abs(time - state.start) <= Math.abs(time - state.end) ? 'start' : 'end';
    }

    state.dragHandle = handle;
    stopPlayback();
    try { waveWrap.setPointerCapture(event.pointerId); } catch (_) {}
    seekByRatio(ratioFromEvent(event), handle);
    event.preventDefault();
  });

  waveWrap.addEventListener('pointermove', function (event) {
    if (!state.dragHandle) return;
    seekByRatio(ratioFromEvent(event), state.dragHandle);
    event.preventDefault();
  });

  function endDrag() {
    state.dragHandle = null;
  }
  waveWrap.addEventListener('pointerup', endDrag);
  waveWrap.addEventListener('pointercancel', endDrag);

  startInput.addEventListener('input', function () {
    var value = parseFloat(startInput.value);
    if (isNaN(value)) return;
    stopPlayback();
    setStart(value);
    drawWave();
    updateSelectionUI();
  });
  startInput.addEventListener('change', function () {
    startInput.value = state.start.toFixed(2);
  });

  endInput.addEventListener('input', function () {
    var value = parseFloat(endInput.value);
    if (isNaN(value)) return;
    stopPlayback();
    setEnd(value);
    drawWave();
    updateSelectionUI();
  });
  endInput.addEventListener('change', function () {
    endInput.value = state.end.toFixed(2);
  });

  /* ---------- 播放 ---------- */

  function finishPlayback() {
    if (state.raf) {
      cancelAnimationFrame(state.raf);
      state.raf = 0;
    }
    state.source = null;
    playhead.classList.add('hidden');
    playBtn.disabled = state.busy;
    playBtn.textContent = '播放选区';
    stopBtn.disabled = true;
  }

  function stopPlayback() {
    var source = state.source;
    state.source = null;
    if (source) {
      source.onended = null;
      try { source.stop(); } catch (_) {}
      try { source.disconnect(); } catch (_) {}
    }
    finishPlayback();
  }

  function tickPlayhead() {
    if (!state.source || !state.ctx) return;
    var position = state.playFrom + (state.ctx.currentTime - state.playCtxStart);
    if (position > state.end) position = state.end;
    var ratio = state.duration ? position / state.duration * 100 : 0;
    playhead.style.left = clamp(ratio, 0, 100) + '%';
    if (position < state.end) {
      state.raf = requestAnimationFrame(tickPlayhead);
    }
  }

  function playSelection() {
    if (state.busy || !state.buffer) return;
    var duration = state.end - state.start;
    if (duration <= 0) {
      showError('选区为空，无法播放');
      return;
    }

    stopPlayback();
    clearError();

    var ctx;
    try {
      ctx = ensureCtx();
    } catch (err) {
      showError(err.message);
      return;
    }

    var source = ctx.createBufferSource();
    source.buffer = state.buffer;
    source.connect(ctx.destination);
    try {
      source.start(0, state.start, duration);
    } catch (err) {
      showError('播放失败：' + (err && err.message ? err.message : String(err)));
      return;
    }

    state.source = source;
    state.playFrom = state.start;
    state.playCtxStart = ctx.currentTime;
    playBtn.disabled = true;
    playBtn.textContent = '播放中…';
    stopBtn.disabled = false;
    playhead.classList.remove('hidden');
    playhead.style.left = (state.duration ? state.start / state.duration * 100 : 0) + '%';

    source.onended = function () {
      if (state.source === source) finishPlayback();
    };
    tickPlayhead();
  }

  /* ---------- 载入 ---------- */

  function loadFile(file) {
    if (!file || state.loading || state.busy) return;
    if (!isAudioFile(file)) {
      showError('不支持的文件格式，请选择 MP3 / WAV / M4A / OGG 音频文件。');
      return;
    }

    state.loading = true;
    stopPlayback();
    clearError();
    resultBox.classList.add('hidden');
    resultBox.innerHTML = '';
    progress.classList.remove('hidden');
    setProgress(8, '读取中…');

    UI.readBuffer(file).then(function (arrayBuffer) {
      setProgress(30, '解码中…');
      return decodeAudio(ensureCtx(), arrayBuffer);
    }).then(function (buffer) {
      if (!buffer || !buffer.length) throw new Error('音频内容为空');

      state.file = file;
      state.buffer = buffer;
      state.duration = buffer.duration;
      state.peaks = computePeaks(buffer);
      state.start = 0;
      state.end = state.duration;

      startInput.max = String(Math.ceil(state.duration * 100) / 100);
      endInput.max = String(Math.ceil(state.duration * 100) / 100);

      var channels = buffer.numberOfChannels;
      var channelText = channels === 1 ? '单声道' : (channels === 2 ? '立体声' : channels + ' 声道');
      $('at-name').textContent = file.name;
      $('at-meta').textContent = '时长 ' + fmtTime(buffer.duration) +
        ' · ' + (buffer.sampleRate / 1000).toFixed(1) + ' kHz · ' + channelText +
        ' · ' + UI.fmtSize(file.size);
      totalText.textContent = fmtTime(buffer.duration);

      drop.classList.add('hidden');
      work.classList.remove('hidden');
      progress.classList.add('hidden');
      resultBox.classList.add('hidden');

      updateSelectionUI();
      drawWave();
      UI.toast('音频已载入');
    }).catch(function (err) {
      progress.classList.add('hidden');
      showError('无法解码该音频文件：' +
        (err && err.message ? err.message : '浏览器可能不支持该编码格式') +
        '。请确认文件未损坏，或改用 MP3 / WAV 格式重试。');
    }).then(function () {
      state.loading = false;
    });
  }

  function resetAll() {
    if (state.busy || state.loading) return;
    stopPlayback();
    state.file = null;
    state.buffer = null;
    state.peaks = null;
    state.duration = 0;
    state.start = 0;
    state.end = 0;
    state.dragHandle = null;
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    progress.classList.add('hidden');
    resultBox.classList.add('hidden');
    resultBox.innerHTML = '';
    clearError();
    startInput.value = '0.00';
    endInput.value = '0.00';
    startInput.removeAttribute('max');
    endInput.removeAttribute('max');
    input.value = '';
  }

  /* ---------- 导出 WAV ---------- */

  function writeString(view, offset, text) {
    for (var i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  }

  function encodeWav(buffer, startTime, endTime, onProgress) {
    var sampleRate = buffer.sampleRate;
    var channels = Math.min(2, buffer.numberOfChannels);
    var startFrame = clamp(Math.round(startTime * sampleRate), 0, buffer.length);
    var endFrame = clamp(Math.round(endTime * sampleRate), startFrame, buffer.length);
    var frames = endFrame - startFrame;
    var blockAlign = channels * 2;
    var dataSize = frames * blockAlign;
    var totalSize = 44 + dataSize;

    if (!frames) return Promise.reject(new Error('选区为空'));
    if (totalSize > MAX_OUTPUT_BYTES) {
      return Promise.reject(new Error('选区过大，请缩短范围后再导出'));
    }

    var out = new ArrayBuffer(totalSize);
    var view = new DataView(out);
    writeString(view, 0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(view, 8, 'WAVE');
    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeString(view, 36, 'data');
    view.setUint32(40, dataSize, true);

    var data = [];
    for (var c = 0; c < channels; c += 1) {
      data.push(buffer.getChannelData(c));
    }

    var offset = 44;
    var position = startFrame;
    var chunk = 262144;

    return new Promise(function (resolve, reject) {
      function step() {
        try {
          var stop = Math.min(position + chunk, endFrame);
          for (var f = position; f < stop; f += 1) {
            for (var ch = 0; ch < channels; ch += 1) {
              var sample = data[ch][f];
              sample = sample < -1 ? -1 : (sample > 1 ? 1 : sample);
              view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
              offset += 2;
            }
          }
          position = stop;
          if (onProgress) onProgress(frames ? (position - startFrame) / frames : 1);
          if (position < endFrame) {
            setTimeout(step, 0);
          } else {
            resolve(new Blob([out], { type: 'audio/wav' }));
          }
        } catch (err) {
          reject(err);
        }
      }
      step();
    });
  }

  function exportWav() {
    if (state.busy || !state.buffer) return;
    if (state.end - state.start <= 0) {
      showError('选区为空，无法导出');
      return;
    }

    stopPlayback();
    state.busy = true;
    clearError();
    resultBox.classList.add('hidden');
    resultBox.innerHTML = '';
    UI.setBusy(exportBtn, true, '正在导出…');
    playBtn.disabled = true;
    stopBtn.disabled = true;
    resetBtn.disabled = true;
    startInput.disabled = true;
    endInput.disabled = true;
    progress.classList.remove('hidden');
    setProgress(0, '0%');

    var buffer = state.buffer;
    var startTime = state.start;
    var endTime = state.end;

    setTimeout(function () {
      encodeWav(buffer, startTime, endTime, function (ratio) {
        var percent = Math.round(ratio * 100);
        setProgress(percent, percent + '%');
      }).then(function (blob) {
        var stem = UI.baseName(state.file ? state.file.name : 'audio');
        resultBox.innerHTML = '已导出选区音频（时长 ' + UI.esc(fmtTime(endTime - startTime)) +
          '，' + UI.esc(UI.fmtSize(blob.size)) + '）。' +
          '<button type="button" class="btn btn-primary btn-sm" id="at-download">下载 WAV</button>';
        resultBox.classList.remove('hidden');
        $('at-download').addEventListener('click', function () {
          UI.downloadBlob(blob, stem + '-trimmed.wav');
        });
        setProgress(100, '100%');
        UI.toast('导出完成');
      }).catch(function (err) {
        showError('导出失败：' + (err && err.message ? err.message : String(err)));
      }).then(function () {
        state.busy = false;
        UI.setBusy(exportBtn, false);
        playBtn.disabled = false;
        resetBtn.disabled = false;
        startInput.disabled = false;
        endInput.disabled = false;
        progress.classList.add('hidden');
      });
    }, 30);
  }

  /* ---------- 事件绑定 ---------- */

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  resetBtn.addEventListener('click', resetAll);
  playBtn.addEventListener('click', playSelection);
  stopBtn.addEventListener('click', stopPlayback);
  exportBtn.addEventListener('click', exportWav);

  var resizeRaf = 0;
  window.addEventListener('resize', function () {
    if (!state.buffer || resizeRaf) return;
    resizeRaf = requestAnimationFrame(function () {
      resizeRaf = 0;
      drawWave();
    });
  });
})();
