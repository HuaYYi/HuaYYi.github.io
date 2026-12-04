/* ============================================================
   game-reaction.js —— 反应力测试
   5 轮制：深色等待随机 1.2–4 秒后变绿，变绿后立即点击。
   记录每轮用时、平均值与最好一轮，最佳平均存入 localStorage。
   ============================================================ */
(function () {
  'use strict';

  var STORAGE_KEY = 'hy-game-reaction-best';
  var ROUNDS = 5;
  var MIN_DELAY = 1200;
  var MAX_DELAY = 4000;

  var zoneEl = document.getElementById('rt-zone');
  var statusEl = document.getElementById('rt-status');
  var subEl = document.getElementById('rt-sub');
  var roundEl = document.getElementById('rt-round');
  var bestEl = document.getElementById('rt-best');
  var lastEl = document.getElementById('rt-last');
  var avgEl = document.getElementById('rt-avg');
  var minEl = document.getElementById('rt-min');
  var startBtn = document.getElementById('rt-start');
  var restartBtn = document.getElementById('rt-restart');
  var resultEl = document.getElementById('rt-result');
  var resultTextEl = document.getElementById('rt-result-text');
  var againBtn = document.getElementById('rt-again');

  var state = 'idle';
  var roundIndex = 0;
  var results = [];
  var waitTimer = null;
  var nextTimer = null;
  var greenAt = 0;
  var bestAvg = loadBest();

  /* ---------- 工具函数 ---------- */
  function now() {
    if (window.performance && typeof window.performance.now === 'function') {
      return window.performance.now();
    }
    return Date.now();
  }

  function loadBest() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) return 0;
      var n = parseFloat(raw);
      if (isFinite(n) && n > 0) return Math.round(n);
    } catch (e) {}
    return 0;
  }

  function renderBest() {
    bestEl.textContent = bestAvg > 0 ? bestAvg + ' ms' : '—';
  }

  function clearTimers() {
    if (waitTimer) {
      clearTimeout(waitTimer);
      waitTimer = null;
    }
    if (nextTimer) {
      clearTimeout(nextTimer);
      nextTimer = null;
    }
  }

  function setZoneState(name) {
    state = name;
    zoneEl.className = 'rt-zone is-' + name;
  }

  /* ---------- 轮次流程 ---------- */
  function beginRound() {
    if (roundIndex >= ROUNDS) {
      finishTest();
      return;
    }
    roundEl.textContent = '第 ' + (roundIndex + 1) + ' / ' + ROUNDS + ' 轮';
    setZoneState('waiting');
    statusEl.textContent = '等待变绿…';
    subEl.textContent = '区域变绿后立即点击，提前点击本轮作废';
    greenAt = 0;

    var delay = MIN_DELAY + Math.floor(Math.random() * (MAX_DELAY - MIN_DELAY + 1));
    waitTimer = setTimeout(makeGreen, delay);
  }

  function makeGreen() {
    waitTimer = null;
    if (state !== 'waiting') return;
    greenAt = now();
    setZoneState('ready');
    statusEl.textContent = '立即点击！';
    subEl.textContent = '用鼠标点击区域，或按空格键';
  }

  function trigger() {
    if (state === 'waiting') {
      clearTimers();
      setZoneState('early');
      statusEl.textContent = '太早了';
      subEl.textContent = '本轮不计分，正在重新等待…';
      nextTimer = setTimeout(function () {
        nextTimer = null;
        beginRound();
      }, 1000);
      return;
    }

    if (state !== 'ready') return;

    var ms = Math.round(now() - greenAt);
    if (ms < 0) ms = 0;
    results.push(ms);
    lastEl.textContent = ms + ' ms';
    setZoneState('round');
    statusEl.textContent = '本轮 ' + ms + ' ms';
    subEl.textContent = '第 ' + (roundIndex + 1) + ' 轮完成';
    roundIndex += 1;
    updateAverage();

    if (roundIndex >= ROUNDS) {
      nextTimer = setTimeout(function () {
        nextTimer = null;
        finishTest();
      }, 1000);
    } else {
      nextTimer = setTimeout(function () {
        nextTimer = null;
        beginRound();
      }, 1100);
    }
  }

  function updateAverage() {
    if (!results.length) return;
    var sum = 0;
    var min = results[0];
    for (var i = 0; i < results.length; i += 1) {
      sum += results[i];
      if (results[i] < min) min = results[i];
    }
    avgEl.textContent = Math.round(sum / results.length) + ' ms';
    minEl.textContent = min + ' ms';
  }

  function finishTest() {
    clearTimers();
    if (!results.length) {
      resetTest();
      return;
    }

    var sum = 0;
    var min = results[0];
    for (var i = 0; i < results.length; i += 1) {
      sum += results[i];
      if (results[i] < min) min = results[i];
    }
    var avg = Math.round(sum / results.length);

    setZoneState('done');
    statusEl.textContent = '测试完成';
    subEl.textContent = '平均 ' + avg + ' ms，点击“再来一次”继续挑战';
    roundEl.textContent = '已完成 ' + ROUNDS + ' / ' + ROUNDS + ' 轮';
    avgEl.textContent = avg + ' ms';
    minEl.textContent = min + ' ms';

    var isBest = !(bestAvg > 0) || avg < bestAvg;
    if (isBest) {
      bestAvg = avg;
      try { localStorage.setItem(STORAGE_KEY, String(bestAvg)); } catch (e) {}
    }
    renderBest();

    resultTextEl.textContent = '平均反应时间 ' + avg + ' ms，最快一轮 ' + min + ' ms。' +
      (isBest ? '刷新了最佳平均成绩。' : '历史最佳平均 ' + bestAvg + ' ms。');
    resultEl.hidden = false;
    startBtn.disabled = false;
    startBtn.textContent = '重新测试';
  }

  /* ---------- 开始 / 重置 ---------- */
  function startTest() {
    clearTimers();
    results = [];
    roundIndex = 0;
    greenAt = 0;
    resultEl.hidden = true;
    resultTextEl.textContent = '';
    lastEl.textContent = '—';
    avgEl.textContent = '—';
    minEl.textContent = '—';
    startBtn.disabled = true;
    startBtn.textContent = '测试中…';
    beginRound();
    try { zoneEl.focus(); } catch (e) {}
  }

  function resetTest() {
    clearTimers();
    results = [];
    roundIndex = 0;
    greenAt = 0;
    setZoneState('idle');
    statusEl.textContent = '准备开始';
    subEl.textContent = '点击“开始测试”，等待区域变绿后立即点击';
    roundEl.textContent = '第 — / ' + ROUNDS + ' 轮';
    lastEl.textContent = '—';
    avgEl.textContent = '—';
    minEl.textContent = '—';
    resultEl.hidden = true;
    resultTextEl.textContent = '';
    startBtn.disabled = false;
    startBtn.textContent = '开始测试';
  }

  /* ---------- 事件 ---------- */
  zoneEl.addEventListener('click', function (e) {
    e.preventDefault();
    trigger();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== ' ' && e.key !== 'Spacebar' && e.code !== 'Space') return;
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    var tag = e.target && e.target.tagName ? e.target.tagName : '';
    if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    e.preventDefault();
    if (e.repeat) return;
    trigger();
  });

  startBtn.addEventListener('click', startTest);
  restartBtn.addEventListener('click', resetTest);
  againBtn.addEventListener('click', startTest);

  /* ---------- 初始化 ---------- */
  renderBest();
  resetTest();
})();
