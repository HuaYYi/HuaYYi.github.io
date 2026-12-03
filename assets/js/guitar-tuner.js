/* ============================================================
   guitar-tuner.js —— 吉他调音器
   麦克风 + AnalyserNode + 自相关（autocorrelation）检测音高。
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var STRINGS = [
    { name: 'E2', freq: 82.41, label: '6 弦' },
    { name: 'A2', freq: 110.00, label: '5 弦' },
    { name: 'D3', freq: 146.83, label: '4 弦' },
    { name: 'G3', freq: 196.00, label: '3 弦' },
    { name: 'B3', freq: 246.94, label: '2 弦' },
    { name: 'E4', freq: 329.63, label: '1 弦' }
  ];

  var NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var MIN_FREQ = 55;       /* 略低于 E2，兼顾降弦 */
  var MAX_FREQ = 1200;
  var IN_TUNE_CENTS = 5;
  var SILENCE_MS = 900;    /* 无声多久后清空读数 */

  var state = {
    running: false,
    selected: 0,
    ctx: null,
    stream: null,
    source: null,
    analyser: null,
    rafId: null,
    lastRun: 0,
    lastSignal: 0,
    history: [],
    tonePlaying: false,
    floatBuf: null,
    byteBuf: null
  };

  /* 复用自相关结果数组（采样率 48k、55Hz 对应最大延迟约 873） */
  var corr = new Float32Array(2048);

  var display = $('tn-display');
  var noteEl = $('tn-note');
  var freqEl = $('tn-freq');
  var centsEl = $('tn-cents');
  var needleEl = $('tn-needle');
  var targetEl = $('tn-target');
  var stringsBox = $('tn-strings');
  var micBtn = $('tn-mic');
  var toneBtn = $('tn-tone');
  var stateEl = $('tn-state');
  var errorBox = $('tn-error');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function ensureContext() {
    if (!state.ctx || state.ctx.state === 'closed') {
      var Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      try {
        state.ctx = new Ctor();
      } catch (err) {
        return null;
      }
    }
    if (state.ctx.state === 'suspended' && typeof state.ctx.resume === 'function') {
      var resumed = state.ctx.resume();
      if (resumed && typeof resumed.catch === 'function') resumed.catch(function () {});
    }
    return state.ctx;
  }

  /* ---------- 音高检测：归一化自相关 + 抛物线插值 ---------- */
  function detectFrequency(buffer, sampleRate) {
    var size = buffer.length;
    var rms = 0;
    var i;

    for (i = 0; i < size; i += 1) {
      rms += buffer[i] * buffer[i];
    }
    rms = Math.sqrt(rms / size);
    if (rms < 0.008) return 0;

    var minLag = Math.max(2, Math.floor(sampleRate / MAX_FREQ));
    var maxLag = Math.min(size - 2, Math.floor(sampleRate / MIN_FREQ));
    if (maxLag <= minLag) return 0;

    var bestLag = -1;
    var bestVal = 0;

    for (var lag = minLag; lag <= maxLag; lag += 1) {
      var sum = 0;
      var e1 = 0;
      var e2 = 0;
      var count = size - lag;
      for (i = 0; i < count; i += 1) {
        var a = buffer[i];
        var b = buffer[i + lag];
        sum += a * b;
        e1 += a * a;
        e2 += b * b;
      }
      var denom = Math.sqrt(e1 * e2);
      var value = denom > 0 ? sum / denom : 0;
      corr[lag] = value;
      if (value > bestVal) {
        bestVal = value;
        bestLag = lag;
      }
    }

    if (bestLag < 0 || bestVal < 0.5) return 0;

    /* 取第一个足够强的局部峰值，避免把二次谐波当成基频 */
    var peak = bestLag;
    for (var l = minLag + 1; l < maxLag; l += 1) {
      if (corr[l] >= corr[l - 1] && corr[l] >= corr[l + 1] && corr[l] >= bestVal * 0.9) {
        peak = l;
        break;
      }
    }

    var y1 = corr[peak - 1] || 0;
    var y2 = corr[peak] || 0;
    var y3 = corr[peak + 1] || 0;
    var den = y1 - 2 * y2 + y3;
    var offset = den !== 0 ? 0.5 * (y1 - y3) / den : 0;
    if (offset > 1) offset = 1;
    if (offset < -1) offset = -1;

    var freq = sampleRate / (peak + offset);
    if (!isFinite(freq)) return 0;
    return freq;
  }

  function noteFromFreq(freq) {
    var midi = Math.round(69 + 12 * Math.log(freq / 440) / Math.LN2);
    var name = NOTE_NAMES[((midi % 12) + 12) % 12];
    var octave = Math.floor(midi / 12) - 1;
    var target = 440 * Math.pow(2, (midi - 69) / 12);
    var cents = 1200 * Math.log(freq / target) / Math.LN2;
    return { name: name + octave, cents: cents };
  }

  function nearestString(freq) {
    var best = 0;
    var bestCents = Infinity;
    for (var i = 0; i < STRINGS.length; i += 1) {
      var cents = Math.abs(1200 * Math.log(freq / STRINGS[i].freq) / Math.LN2);
      if (cents < bestCents) {
        bestCents = cents;
        best = i;
      }
    }
    return best;
  }

  function markNearest(index) {
    var items = stringsBox.querySelectorAll('.string-btn');
    for (var i = 0; i < items.length; i += 1) {
      items[i].classList.toggle('nearest', i === index);
    }
  }

  function resetDisplay() {
    noteEl.textContent = '--';
    freqEl.textContent = '-- Hz';
    centsEl.textContent = '— 音分';
    needleEl.style.left = '50%';
    display.classList.remove('in-tune');
    targetEl.textContent = '最近琴弦：—';
    markNearest(-1);
  }

  function renderFrequency(freq) {
    var note = noteFromFreq(freq);
    var stringIndex = nearestString(freq);
    var cents = Math.max(-50, Math.min(50, note.cents));
    var signed = (note.cents >= 0 ? '+' : '') + note.cents.toFixed(1);
    var inTune = Math.abs(note.cents) <= IN_TUNE_CENTS;

    noteEl.textContent = note.name;
    freqEl.textContent = freq.toFixed(2) + ' Hz';
    centsEl.textContent = inTune ? '音准 · ' + signed + ' 音分' : signed + ' 音分';
    needleEl.style.left = ((cents + 50) / 100 * 100).toFixed(1) + '%';
    display.classList.toggle('in-tune', inTune);

    targetEl.textContent = '最近琴弦：' + STRINGS[stringIndex].name +
      '（' + STRINGS[stringIndex].label + '）';
    markNearest(stringIndex);
  }

  function pushFrequency(freq) {
    state.history.push(freq);
    while (state.history.length > 5) state.history.shift();
    var sorted = state.history.slice().sort(function (a, b) { return a - b; });
    return sorted[Math.floor(sorted.length / 2)];
  }

  function loop(now) {
    if (!state.running) return;
    state.rafId = window.requestAnimationFrame(loop);

    if (now - state.lastRun < 45) return;
    state.lastRun = now;

    var analyser = state.analyser;
    var ctx = state.ctx;
    if (!analyser || !ctx) return;

    if (typeof analyser.getFloatTimeDomainData === 'function') {
      analyser.getFloatTimeDomainData(state.floatBuf);
    } else {
      analyser.getByteTimeDomainData(state.byteBuf);
      for (var i = 0; i < state.byteBuf.length; i += 1) {
        state.floatBuf[i] = (state.byteBuf[i] - 128) / 128;
      }
    }

    var freq = detectFrequency(state.floatBuf, ctx.sampleRate);
    if (freq >= MIN_FREQ && freq <= MAX_FREQ) {
      state.lastSignal = now;
      renderFrequency(pushFrequency(freq));
    } else if (now - state.lastSignal > SILENCE_MS) {
      state.history = [];
      resetDisplay();
    }
  }

  function handleMicError(err) {
    var name = err && err.name;
    var msg;

    if (name === 'NotAllowedError' || name === 'SecurityError') {
      msg = '麦克风权限被拒绝。请点击地址栏的权限图标允许使用麦克风，然后重试。';
    } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      msg = '没有检测到可用的麦克风，请先连接麦克风或选择其他输入设备。';
    } else if (name === 'NotReadableError' || name === 'TrackStartError') {
      msg = '麦克风被其他程序占用，请关闭相关程序后重试。';
    } else if (name === 'OverconstrainedError') {
      msg = '当前麦克风不支持所需参数，请更换输入设备后重试。';
    } else if (window.location.protocol === 'http:' &&
               window.location.hostname !== 'localhost' &&
               window.location.hostname !== '127.0.0.1') {
      msg = '浏览器只允许在 https 或 localhost 下使用麦克风，请更换访问方式。';
    } else {
      msg = '无法启动麦克风：' + (err && err.message ? err.message : '未知错误');
    }
    showError(msg);
    stateEl.textContent = '未开始';
    stateEl.classList.remove('running');
  }

  function startMic() {
    if (state.running) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showError('当前浏览器无法使用麦克风。请使用较新的浏览器，并通过 https 或 localhost 打开本页。');
      return;
    }

    var ctx = ensureContext();
    if (!ctx) {
      showError('当前浏览器不支持 Web Audio，无法分析声音。');
      return;
    }

    clearError();
    micBtn.disabled = true;
    micBtn.textContent = '正在请求麦克风…';

    navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: true
      }
    }).then(function (stream) {
      state.stream = stream;

      var source = ctx.createMediaStreamSource(stream);
      var analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);

      state.source = source;
      state.analyser = analyser;
      state.floatBuf = new Float32Array(analyser.fftSize);
      state.byteBuf = new Uint8Array(analyser.fftSize);
      state.history = [];
      state.lastSignal = 0;
      state.lastRun = 0;
      state.running = true;

      micBtn.disabled = false;
      micBtn.textContent = '停止';
      micBtn.classList.remove('btn-primary');
      micBtn.classList.add('btn-danger');
      stateEl.textContent = '正在聆听…';
      stateEl.classList.add('running');

      resetDisplay();
      state.rafId = window.requestAnimationFrame(loop);
    }).catch(function (err) {
      micBtn.disabled = false;
      micBtn.textContent = '开启麦克风';
      handleMicError(err);
    });
  }

  function stopMic() {
    if (!state.running) return;
    state.running = false;

    if (state.rafId) {
      window.cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
    if (state.source) {
      try { state.source.disconnect(); } catch (err) {}
      state.source = null;
    }
    if (state.analyser) {
      try { state.analyser.disconnect(); } catch (err) {}
      state.analyser = null;
    }
    if (state.stream) {
      var tracks = state.stream.getTracks();
      for (var i = 0; i < tracks.length; i += 1) tracks[i].stop();
      state.stream = null;
    }

    state.history = [];
    micBtn.textContent = '开启麦克风';
    micBtn.classList.remove('btn-danger');
    micBtn.classList.add('btn-primary');
    stateEl.textContent = '已停止';
    stateEl.classList.remove('running');
    resetDisplay();
  }

  function toneLabel() {
    return '播放参考音 · ' + STRINGS[state.selected].name;
  }

  function playTone() {
    if (state.tonePlaying) return;

    var ctx = ensureContext();
    if (!ctx) {
      UI.toast('当前浏览器不支持 Web Audio');
      return;
    }

    var target = STRINGS[state.selected];
    var now = ctx.currentTime;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(target.freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.35, now + 0.03);
    gain.gain.setValueAtTime(0.35, now + 1.4);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.85);

    state.tonePlaying = true;
    toneBtn.disabled = true;
    toneBtn.textContent = '播放中…';

    osc.onended = function () {
      try { gain.disconnect(); } catch (err) {}
      state.tonePlaying = false;
      toneBtn.disabled = false;
      toneBtn.textContent = toneLabel();
    };
  }

  stringsBox.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('.string-btn') : null;
    if (!btn) return;

    var index = Number(btn.getAttribute('data-index'));
    if (!isFinite(index) || !STRINGS[index]) return;

    state.selected = index;
    var items = stringsBox.querySelectorAll('.string-btn');
    for (var i = 0; i < items.length; i += 1) {
      items[i].classList.toggle('selected', i === index);
    }
    if (!state.tonePlaying) toneBtn.textContent = toneLabel();
  });

  micBtn.addEventListener('click', function () {
    if (state.running) stopMic();
    else startMic();
  });

  toneBtn.addEventListener('click', playTone);

  toneBtn.textContent = toneLabel();
  resetDisplay();
})();
