/* ============================================================
   metronome.js —— 节拍器
   Web Audio 提前调度点击声，rAF 同步高亮当前拍。
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var MIN_BPM = 20;
  var MAX_BPM = 300;
  var LOOKAHEAD = 0.1;      /* 提前调度的秒数 */
  var SCHEDULE_MS = 25;     /* 调度器轮询间隔 */

  var state = {
    bpm: 120,
    beats: 4,
    accent: true,
    volume: 0.7,
    playing: false,
    beat: 0
  };

  var ctx = null;
  var master = null;
  var timerId = null;
  var rafId = null;
  var queue = [];
  var nextTime = 0;
  var taps = [];

  var bpmRange = $('mt-bpm-range');
  var bpmNum = $('mt-bpm-num');
  var bpmShow = $('mt-bpm-show');
  var beatsBox = $('mt-beats');
  var volRange = $('mt-vol');
  var volShow = $('mt-vol-show');
  var accentBtn = $('mt-accent');
  var sigBox = $('mt-sig');
  var toggleBtn = $('mt-toggle');
  var tapBtn = $('mt-tap');
  var statusEl = $('mt-status');

  function clampBpm(value) {
    var n = Math.round(Number(value));
    if (!isFinite(n)) n = state.bpm;
    if (n < MIN_BPM) n = MIN_BPM;
    if (n > MAX_BPM) n = MAX_BPM;
    return n;
  }

  function updateStatus() {
    statusEl.textContent = state.playing ? '播放中 · ' + state.bpm + ' BPM' : '已停止';
  }

  function setBpm(value) {
    var n = clampBpm(value);
    state.bpm = n;
    bpmRange.value = n;
    bpmNum.value = n;
    bpmShow.textContent = n;
    updateStatus();
  }

  function buildBeats() {
    beatsBox.innerHTML = '';
    for (var i = 0; i < state.beats; i += 1) {
      var dot = document.createElement('span');
      dot.className = 'beat-dot' + (i === 0 && state.accent ? ' first' : '');
      beatsBox.appendChild(dot);
    }
    highlight(-1);
  }

  function highlight(index) {
    var dots = beatsBox.children;
    for (var i = 0; i < dots.length; i += 1) {
      dots[i].classList.toggle('on', i === index);
    }
  }

  function ensureContext() {
    if (!ctx || ctx.state === 'closed') {
      var Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      try {
        ctx = new Ctor();
      } catch (err) {
        return null;
      }
      master = ctx.createGain();
      master.gain.value = state.volume;
      master.connect(ctx.destination);
    }
    /* 首次点击时浏览器可能把上下文置为 suspended，需要显式恢复 */
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      var resumed = ctx.resume();
      if (resumed && typeof resumed.catch === 'function') resumed.catch(function () {});
    }
    return ctx;
  }

  function scheduleClick(beat, time) {
    var isAccent = state.accent && beat === 0;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();

    osc.type = isAccent ? 'square' : 'sine';
    osc.frequency.setValueAtTime(isAccent ? 1500 : 1000, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(isAccent ? 0.7 : 0.4, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.055);

    osc.connect(gain);
    gain.connect(master);
    osc.start(time);
    osc.stop(time + 0.07);
  }

  function scheduler() {
    if (!ctx || !state.playing) return;
    while (nextTime < ctx.currentTime + LOOKAHEAD) {
      scheduleClick(state.beat, nextTime);
      queue.push({ beat: state.beat, time: nextTime });
      nextTime += 60 / state.bpm;
      state.beat = (state.beat + 1) % state.beats;
    }
  }

  function draw() {
    if (!state.playing || !ctx) return;
    var now = ctx.currentTime;
    while (queue.length && queue[0].time <= now) {
      highlight(queue.shift().beat);
    }
    rafId = window.requestAnimationFrame(draw);
  }

  function start() {
    if (state.playing) return;
    if (!ensureContext()) {
      UI.toast('当前浏览器不支持 Web Audio');
      return;
    }

    state.playing = true;
    state.beat = 0;
    queue = [];
    highlight(-1);
    nextTime = ctx.currentTime + 0.08;

    timerId = window.setInterval(scheduler, SCHEDULE_MS);
    rafId = window.requestAnimationFrame(draw);

    toggleBtn.textContent = '停止';
    toggleBtn.classList.remove('btn-primary');
    toggleBtn.classList.add('btn-danger');
    statusEl.classList.add('running');
    updateStatus();
  }

  function stop() {
    if (!state.playing) return;
    state.playing = false;

    if (timerId) {
      window.clearInterval(timerId);
      timerId = null;
    }
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    queue = [];
    highlight(-1);

    /* 关闭音频上下文，释放音频资源；下次开始时重新创建 */
    var old = ctx;
    ctx = null;
    master = null;
    if (old && old.state !== 'closed') {
      try {
        var closing = old.close();
        if (closing && typeof closing.catch === 'function') closing.catch(function () {});
      } catch (err) {}
    }

    toggleBtn.textContent = '开始';
    toggleBtn.classList.remove('btn-danger');
    toggleBtn.classList.add('btn-primary');
    statusEl.classList.remove('running');
    updateStatus();
  }

  function restartBar() {
    if (!state.playing || !ctx) return;
    state.beat = 0;
    queue = [];
    highlight(-1);
    nextTime = ctx.currentTime + 0.05;
  }

  bpmRange.addEventListener('input', function () {
    setBpm(bpmRange.value);
  });

  bpmNum.addEventListener('input', function () {
    var n = Number(bpmNum.value);
    if (n >= MIN_BPM && n <= MAX_BPM) {
      state.bpm = Math.round(n);
      bpmRange.value = state.bpm;
      bpmShow.textContent = state.bpm;
      updateStatus();
    }
  });
  bpmNum.addEventListener('change', function () { setBpm(bpmNum.value); });
  bpmNum.addEventListener('blur', function () { setBpm(bpmNum.value); });

  sigBox.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('button[data-sig]') : null;
    if (!btn) return;

    var beats = Number(String(btn.getAttribute('data-sig')).split('/')[0]);
    if (!beats) return;

    state.beats = beats;
    var all = sigBox.querySelectorAll('button');
    for (var i = 0; i < all.length; i += 1) {
      all[i].classList.toggle('active', all[i] === btn);
    }
    buildBeats();
    restartBar();
  });

  accentBtn.addEventListener('click', function () {
    state.accent = !state.accent;
    accentBtn.setAttribute('aria-pressed', state.accent ? 'true' : 'false');
    var first = beatsBox.firstChild;
    if (first) first.classList.toggle('first', state.accent);
  });

  volRange.addEventListener('input', function () {
    state.volume = Number(volRange.value) / 100;
    volShow.textContent = volRange.value + '%';
    if (master) master.gain.value = state.volume;
  });

  toggleBtn.addEventListener('click', function () {
    if (state.playing) stop();
    else start();
  });

  tapBtn.addEventListener('click', function () {
    var now = (window.performance && window.performance.now)
      ? window.performance.now()
      : Date.now();

    if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
    taps.push(now);
    if (taps.length > 8) taps.shift();

    if (taps.length >= 2) {
      var total = 0;
      for (var i = 1; i < taps.length; i += 1) {
        total += taps[i] - taps[i - 1];
      }
      var avg = total / (taps.length - 1);
      if (avg > 0) setBpm(60000 / avg);
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.repeat) return;
    if (e.code !== 'Space' && e.key !== ' ') return;

    var target = e.target;
    var tag = target && target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' ||
        tag === 'BUTTON' || (target && target.isContentEditable)) {
      return;
    }

    e.preventDefault();
    if (state.playing) stop();
    else start();
  });

  setBpm(state.bpm);
  buildBeats();
  updateStatus();
})();
