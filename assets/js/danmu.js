/* ============================================================
   danmu.js —— 全屏滚动手持弹幕
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var textInput = $('dm-text-input');
  var colorInput = $('dm-color');
  var bgInput = $('dm-bg');
  var sizeInput = $('dm-size');
  var dirInput = $('dm-dir');
  var speedInput = $('dm-speed');
  var loopInput = $('dm-loop');

  var stage = $('dm-stage');
  var textEl = $('dm-text');
  var bar = $('dm-bar');
  var pauseBtn = $('dm-pause');
  var exitBtn = $('dm-exit');
  var startBtn = $('dm-start');
  var errorBox = $('dm-error');

  var state = {
    x: 0,
    textW: 0,
    stageW: 0,
    speed: 160,
    dir: 'rtl',
    loop: true,
    playing: false,
    finished: false,
    raf: 0,
    last: 0
  };

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function updateLabels() {
    sizeInput.parentNode.querySelector('em').textContent = sizeInput.value + 'px';
    speedInput.parentNode.querySelector('em').textContent = speedInput.value;
  }

  function updateButton() {
    if (state.finished) {
      pauseBtn.textContent = '重播';
    } else {
      pauseBtn.textContent = state.playing ? '暂停' : '继续';
    }
    stage.classList.toggle('dm-paused', !state.playing);
  }

  function applyTransform() {
    textEl.style.transform = 'translate(' + state.x + 'px, -50%)';
  }

  function resetPosition() {
    state.finished = false;
    if (state.dir === 'ltr') {
      state.x = -state.textW;
    } else {
      state.x = state.stageW;
    }
    applyTransform();
  }

  function measure() {
    state.stageW = stage.clientWidth;
    state.textW = textEl.offsetWidth;
  }

  function tick(ts) {
    state.raf = window.requestAnimationFrame(tick);

    if (!state.playing) {
      state.last = ts;
      return;
    }
    if (!state.last) {
      state.last = ts;
      return;
    }

    var dt = Math.min(64, ts - state.last) / 1000;
    state.last = ts;

    var step = state.speed * dt;

    if (state.dir === 'ltr') {
      state.x += step;
      if (state.x >= state.stageW) {
        if (state.loop) {
          state.x = -state.textW;
        } else {
          state.x = state.stageW;
          state.playing = false;
          state.finished = true;
          updateButton();
        }
      }
    } else {
      state.x -= step;
      if (state.x <= -state.textW) {
        if (state.loop) {
          state.x = state.stageW;
        } else {
          state.x = -state.textW;
          state.playing = false;
          state.finished = true;
          updateButton();
        }
      }
    }

    applyTransform();
  }

  function startLoop() {
    if (state.raf) return;
    state.last = 0;
    state.raf = window.requestAnimationFrame(tick);
  }

  function stopLoop() {
    if (state.raf) {
      window.cancelAnimationFrame(state.raf);
      state.raf = 0;
    }
    state.last = 0;
  }

  function togglePlay() {
    if (stage.classList.contains('hidden')) return;

    if (state.finished) {
      state.playing = true;
      resetPosition();
      updateButton();
      return;
    }

    state.playing = !state.playing;
    state.last = 0;
    updateButton();
  }

  /* ---------- 全屏 ---------- */
  function enterFullscreen(el) {
    var fn = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!fn) return;
    try {
      var promise = fn.call(el);
      if (promise && promise.catch) promise.catch(function () {});
    } catch (err) {}
  }

  function exitFullscreen() {
    var fn = document.exitFullscreen || document.webkitExitFullscreen;
    if (!fn) return;
    try {
      var promise = fn.call(document);
      if (promise && promise.catch) promise.catch(function () {});
    } catch (err) {}
  }

  function isFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  /* ---------- 开始 / 退出 ---------- */
  function start() {
    var text = textInput.value.replace(/^\s+|\s+$/g, '');
    if (!text) {
      showError('请先输入要显示的弹幕文字');
      textInput.focus();
      return;
    }
    clearError();

    state.speed = Number(speedInput.value) || 160;
    state.dir = dirInput.value === 'ltr' ? 'ltr' : 'rtl';
    state.loop = !!loopInput.checked;

    textEl.textContent = text;
    textEl.style.color = colorInput.value;
    stage.style.background = bgInput.value;
    stage.classList.remove('hidden');
    document.body.style.overflow = 'hidden';

    enterFullscreen(stage);

    var size = Number(sizeInput.value) || 64;
    var maxSize = Math.round(stage.clientHeight * 0.55);
    if (maxSize > 24 && size > maxSize) size = maxSize;
    textEl.style.fontSize = size + 'px';

    state.playing = true;
    state.finished = false;
    updateButton();

    window.requestAnimationFrame(function () {
      measure();
      resetPosition();
      startLoop();
    });
  }

  function hideStage() {
    state.playing = false;
    stopLoop();
    stage.classList.add('hidden');
    stage.classList.remove('dm-paused');
    document.body.style.overflow = '';
    textEl.style.transform = '';
  }

  function exitStage() {
    if (isFullscreen()) exitFullscreen();
    hideStage();
  }

  /* ---------- 事件 ---------- */
  sizeInput.addEventListener('input', updateLabels);
  speedInput.addEventListener('input', updateLabels);

  startBtn.addEventListener('click', start);

  pauseBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    togglePlay();
  });
  exitBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    exitStage();
  });

  stage.addEventListener('click', function (e) {
    if (bar.contains(e.target)) return;
    togglePlay();
  });

  document.addEventListener('keydown', function (e) {
    if (stage.classList.contains('hidden')) return;
    if (e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'Escape' || e.key === 'Esc') {
      exitStage();
    }
  });

  function onFullscreenChange() {
    if (!isFullscreen()) {
      if (!stage.classList.contains('hidden')) hideStage();
      return;
    }
    if (!stage.classList.contains('hidden')) {
      measure();
      if (state.finished) {
        resetPosition();
      }
      applyTransform();
    }
  }
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);

  window.addEventListener('resize', function () {
    if (stage.classList.contains('hidden')) return;
    measure();
    applyTransform();
  });

  updateLabels();
})();
