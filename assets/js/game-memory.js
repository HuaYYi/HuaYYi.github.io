/* ============================================================
   game-memory.js —— 记忆翻牌
   4x4 共 16 张牌（8 对），Fisher-Yates 洗牌，
   记录步数、用时与本地最佳成绩（步数最少）。
   ============================================================ */
(function () {
  'use strict';

  var STORAGE_KEY = 'hy-game-memory-best';
  var SYMBOLS = ['★', '●', '▲', '■', '◆', '✚', '✦', '✖'];
  var PAIRS = 8;
  var FLIP_BACK_MS = 700;

  var boardEl = document.getElementById('mm-board');
  var movesEl = document.getElementById('mm-moves');
  var timeEl = document.getElementById('mm-time');
  var bestEl = document.getElementById('mm-best');
  var restartBtn = document.getElementById('mm-restart');
  var resultEl = document.getElementById('mm-result');
  var resultTextEl = document.getElementById('mm-result-text');
  var againBtn = document.getElementById('mm-again');

  var firstCard = null;
  var secondCard = null;
  var lock = false;
  var moves = 0;
  var matchedPairs = 0;
  var startedAt = 0;
  var timerId = null;
  var flipTimer = null;
  var finished = false;
  var best = loadBest();

  /* ---------- 最佳成绩 ---------- */
  function loadBest() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (data && typeof data.moves === 'number' && data.moves > 0) {
        return {
          moves: data.moves,
          time: typeof data.time === 'number' ? data.time : 0
        };
      }
    } catch (e) {}
    return null;
  }

  function saveBest(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {}
  }

  function renderBest() {
    bestEl.textContent = best ? best.moves + ' 步' : '—';
  }

  /* ---------- 工具函数 ---------- */
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function formatSeconds(ms) {
    var sec = Math.floor(ms / 1000);
    if (sec < 0) sec = 0;
    return sec + ' 秒';
  }

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function updateTime() {
    if (!startedAt) return;
    timeEl.textContent = formatSeconds(Date.now() - startedAt);
  }

  /* ---------- 棋盘 ---------- */
  function buildBoard() {
    boardEl.innerHTML = '';
    var deck = [];
    var i;
    for (i = 0; i < PAIRS; i += 1) {
      deck.push(i);
      deck.push(i);
    }
    shuffle(deck);

    for (i = 0; i < deck.length; i += 1) {
      var pair = deck[i];

      var card = document.createElement('button');
      card.type = 'button';
      card.className = 'mm-card';
      card.setAttribute('data-pair', String(pair));
      card.setAttribute('aria-label', '未翻开的卡片');

      var inner = document.createElement('span');
      inner.className = 'mm-inner';

      var back = document.createElement('span');
      back.className = 'mm-face mm-back';

      var front = document.createElement('span');
      front.className = 'mm-face mm-front c' + pair;
      front.textContent = SYMBOLS[pair];

      inner.appendChild(back);
      inner.appendChild(front);
      card.appendChild(inner);
      boardEl.appendChild(card);
    }
  }

  /* ---------- 游戏流程 ---------- */
  function newGame() {
    stopTimer();
    if (flipTimer) {
      clearTimeout(flipTimer);
      flipTimer = null;
    }
    firstCard = null;
    secondCard = null;
    lock = false;
    moves = 0;
    matchedPairs = 0;
    startedAt = 0;
    finished = false;

    movesEl.textContent = '0';
    timeEl.textContent = '0 秒';
    resultEl.hidden = true;
    resultTextEl.textContent = '';

    buildBoard();
    renderBest();
  }

  function handleFlip(card) {
    if (lock || finished) return;
    if (card === firstCard) return;
    if (card.classList.contains('is-flipped')) return;
    if (card.classList.contains('is-matched')) return;

    if (!startedAt) {
      startedAt = Date.now();
      timerId = setInterval(updateTime, 200);
    }

    card.classList.add('is-flipped');
    card.setAttribute('aria-label', '已翻开的卡片');

    if (!firstCard) {
      firstCard = card;
      return;
    }

    secondCard = card;
    moves += 1;
    movesEl.textContent = String(moves);
    lock = true;

    if (firstCard.getAttribute('data-pair') === secondCard.getAttribute('data-pair')) {
      matchPair();
    } else {
      missPair();
    }
  }

  function matchPair() {
    var a = firstCard;
    var b = secondCard;
    firstCard = null;
    secondCard = null;

    a.classList.add('is-matched');
    b.classList.add('is-matched');
    a.disabled = true;
    b.disabled = true;
    matchedPairs += 1;
    lock = false;

    if (matchedPairs === PAIRS) finishGame();
  }

  function missPair() {
    var a = firstCard;
    var b = secondCard;
    firstCard = null;
    secondCard = null;

    a.classList.add('is-wrong');
    b.classList.add('is-wrong');

    flipTimer = setTimeout(function () {
      flipTimer = null;
      a.classList.remove('is-flipped', 'is-wrong');
      b.classList.remove('is-flipped', 'is-wrong');
      lock = false;
    }, FLIP_BACK_MS);
  }

  function finishGame() {
    finished = true;
    stopTimer();

    var seconds = startedAt ? Math.max(1, Math.round((Date.now() - startedAt) / 1000)) : 0;
    timeEl.textContent = seconds + ' 秒';

    var isBest = !best || moves < best.moves ||
      (moves === best.moves && seconds < best.time);

    if (isBest) {
      best = { moves: moves, time: seconds };
      saveBest(best);
    }
    renderBest();

    resultTextEl.textContent = '全部配对完成！共 ' + moves + ' 步，用时 ' + seconds + ' 秒。' +
      (isBest ? '这是目前的最佳成绩。' : '历史最佳：' + best.moves + ' 步。');
    resultEl.hidden = false;
  }

  /* ---------- 事件 ---------- */
  boardEl.addEventListener('click', function (e) {
    var target = e.target;
    while (target && target !== boardEl && !target.classList.contains('mm-card')) {
      target = target.parentNode;
    }
    if (!target || target === boardEl) return;
    handleFlip(target);
  });

  restartBtn.addEventListener('click', newGame);
  againBtn.addEventListener('click', newGame);

  newGame();
})();
