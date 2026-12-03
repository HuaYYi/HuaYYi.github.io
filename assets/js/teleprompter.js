/* ============================================================
   teleprompter.js —— 全屏滚动提词器
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var scriptInput = $('tp-script');
  var sizeInput = $('tp-size');
  var lhInput = $('tp-lh');
  var speedInput = $('tp-speed');
  var mirrorCheck = $('tp-mirror-check');

  var stage = $('tp-stage');
  var viewport = $('tp-viewport');
  var mover = $('tp-mover');
  var textEl = $('tp-text');
  var playBtn = $('tp-play');
  var topBtn = $('tp-top');
  var mirrorBtn = $('tp-mirror');
  var exitBtn = $('tp-exit');
  var indEl = $('tp-ind');
  var errorBox = $('tp-error');

  var state = {
    offset: 0,
    contentH: 0,
    viewH: 0,
    speed: 70,
    playing: false,
    raf: 0,
    last: 0,
    hideTimer: 0,
    mirrored: false
  };

  /* ---------- 提示 ---------- */
  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  /* ---------- 设置 ---------- */
  function readSettings() {
    state.speed = Number(speedInput.value) || 70;
    sizeInput.parentNode.querySelector('em').textContent = sizeInput.value + 'px';
    lhInput.parentNode.querySelector('em').textContent = Number(lhInput.value).toFixed(1);
    speedInput.parentNode.querySelector('em').textContent = speedInput.value;
  }

  function applyFont() {
    textEl.style.fontSize = sizeInput.value + 'px';
    textEl.style.lineHeight = lhInput.value;
  }

  function setMirror(on) {
    state.mirrored = !!on;
    textEl.classList.toggle('mirrored', state.mirrored);
    mirrorCheck.checked = state.mirrored;
    mirrorBtn.textContent = '镜像：' + (state.mirrored ? '开' : '关');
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

  /* ---------- 滚动 ---------- */
  function applyOffset() {
    mover.style.transform = 'translateY(' + state.offset + 'px)';
    var total = state.viewH + state.contentH;
    var percent = total > 0 ? (state.viewH - state.offset) / total * 100 : 0;
    percent = Math.max(0, Math.min(100, percent));
    indEl.textContent = Math.round(percent) + '%';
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

    state.offset -= state.speed * dt;

    var end = -state.contentH;
    if (state.offset <= end) {
      state.offset = end;
      state.playing = false;
      updatePlayButton();
      showControls();
    }
    applyOffset();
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

  function resetScroll() {
    state.offset = state.viewH;
    state.last = 0;
    applyOffset();
  }

  /* ---------- 播放控制 ---------- */
  function updatePlayButton() {
    playBtn.textContent = state.playing ? '暂停' : '继续';
  }

  function togglePlay() {
    if (stage.classList.contains('hidden')) return;

    if (!state.playing && state.offset <= -state.contentH) {
      resetScroll();
    }

    state.playing = !state.playing;
    state.last = 0;
    updatePlayButton();
    showControls();
  }

  function showControls() {
    stage.classList.remove('tp-idle');
    window.clearTimeout(state.hideTimer);

    var hide = function () {
      stage.classList.add('tp-idle');
    };

    if (state.playing) {
      state.hideTimer = window.setTimeout(hide, 2800);
    }
  }

  /* ---------- 开始 / 退出 ---------- */
  function measure() {
    state.viewH = viewport.clientHeight;
    state.contentH = mover.offsetHeight;
  }

  function start() {
    var text = scriptInput.value.replace(/\s+$/, '');
    if (!text) {
      showError('请先输入需要提词的台词内容');
      scriptInput.focus();
      return;
    }
    clearError();

    readSettings();
    applyFont();
    setMirror(mirrorCheck.checked);

    textEl.textContent = text;
    stage.classList.remove('hidden');
    stage.classList.remove('tp-idle');
    document.body.style.overflow = 'hidden';

    enterFullscreen(stage);

    state.playing = true;
    updatePlayButton();

    window.requestAnimationFrame(function () {
      measure();
      resetScroll();
      startLoop();
      showControls();
    });
  }

  function hideStage() {
    state.playing = false;
    stopLoop();
    window.clearTimeout(state.hideTimer);
    stage.classList.add('hidden');
    stage.classList.remove('tp-idle');
    document.body.style.overflow = '';
    mover.style.transform = '';
    textEl.textContent = '';
    indEl.textContent = '0%';
  }

  function exitStage() {
    if (isFullscreen()) exitFullscreen();
    hideStage();
  }

  /* ---------- 事件 ---------- */
  sizeInput.addEventListener('input', function () {
    readSettings();
    if (!stage.classList.contains('hidden')) applyFont();
  });
  lhInput.addEventListener('input', function () {
    readSettings();
    if (!stage.classList.contains('hidden')) {
      applyFont();
      window.requestAnimationFrame(function () {
        measure();
        applyOffset();
      });
    }
  });
  speedInput.addEventListener('input', readSettings);
  mirrorCheck.addEventListener('change', function () {
    setMirror(mirrorCheck.checked);
  });

  playBtn.addEventListener('click', togglePlay);
  topBtn.addEventListener('click', function () {
    measure();
    resetScroll();
    if (!state.playing) {
      state.playing = true;
      updatePlayButton();
    }
    showControls();
  });
  mirrorBtn.addEventListener('click', function () {
    setMirror(!state.mirrored);
    showControls();
  });
  exitBtn.addEventListener('click', exitStage);

  stage.addEventListener('mousemove', showControls);
  stage.addEventListener('touchstart', showControls, { passive: true });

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
      var oldViewH = state.viewH;
      measure();
      if (state.offset >= oldViewH) state.offset = state.viewH;
      applyOffset();
    }
  }
  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);

  window.addEventListener('resize', function () {
    if (stage.classList.contains('hidden')) return;
    measure();
    if (state.offset > state.viewH) state.offset = state.viewH;
    applyOffset();
  });

  readSettings();
})();
