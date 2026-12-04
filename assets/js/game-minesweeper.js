/* ============================================================
   game-minesweeper.js —— 扫雷小游戏
   三种难度、首次点击安全、左键翻开 / 右键或长按插旗、
   计时与各难度最佳用时持久化。
   ============================================================ */
(function () {
  'use strict';

  var BEST_KEY = 'hy-game-minesweeper-best';
  var LONG_PRESS = 500;

  var LEVELS = {
    beginner: { rows: 9, cols: 9, mines: 10 },
    intermediate: { rows: 16, cols: 16, mines: 40 },
    expert: { rows: 16, cols: 22, mines: 80 }
  };

  var levelEl = document.getElementById('ms-level');
  var restartBtn = document.getElementById('ms-restart');
  var minesEl = document.getElementById('ms-mines');
  var timerEl = document.getElementById('ms-timer');
  var bestEl = document.getElementById('ms-best');
  var boardEl = document.getElementById('ms-board');
  var statusEl = document.getElementById('ms-status');

  var state = {
    level: 'beginner',
    rows: 9,
    cols: 9,
    mineCount: 10,
    cells: [],
    started: false,
    minesPlaced: false,
    over: false,
    win: false,
    flags: 0,
    revealed: 0,
    hitIndex: -1,
    startTime: 0,
    finalSec: null,
    timerId: null,
    suppressClick: false,
    lastLongPress: 0
  };

  var cellEls = [];
  var longTimer = null;
  var touchX = 0;
  var touchY = 0;
  var touchActive = false;

  function showToast(message) {
    var box = document.getElementById('toast');
    if (!box) return;
    box.textContent = message;
    box.classList.add('show');
    if (box._timer) clearTimeout(box._timer);
    box._timer = setTimeout(function () {
      box.classList.remove('show');
    }, 2200);
  }

  function loadBestMap() {
    var map = {};
    try {
      var raw = localStorage.getItem(BEST_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') map = parsed;
      }
    } catch (err) {}
    return map;
  }

  function saveBest(level, seconds) {
    var map = loadBestMap();
    var prev = parseInt(map[level], 10);
    if (!isFinite(prev) || prev <= 0 || seconds < prev) {
      map[level] = seconds;
      try {
        localStorage.setItem(BEST_KEY, JSON.stringify(map));
      } catch (err) {}
    }
  }

  function renderBest() {
    var map = loadBestMap();
    var value = parseInt(map[state.level], 10);
    bestEl.textContent = isFinite(value) && value >= 0 ? value + ' 秒' : '--';
  }

  function elapsed() {
    if (!state.started) return 0;
    if (state.finalSec !== null) return state.finalSec;
    return Math.floor((Date.now() - state.startTime) / 1000);
  }

  function tickTimer() {
    timerEl.textContent = elapsed() + ' 秒';
  }

  function startTimer() {
    if (state.started) return;
    state.started = true;
    state.startTime = Date.now();
    state.timerId = window.setInterval(tickTimer, 250);
  }

  function stopTimer() {
    if (state.timerId) {
      window.clearInterval(state.timerId);
      state.timerId = null;
    }
    timerEl.textContent = elapsed() + ' 秒';
  }

  function updateStats() {
    minesEl.textContent = String(state.mineCount - state.flags);
    timerEl.textContent = elapsed() + ' 秒';
  }

  function setStatus(text, kind) {
    statusEl.className = 'ms-status' + (kind ? ' ' + kind : '');
    statusEl.textContent = text;
  }

  function neighbors(index) {
    var row = Math.floor(index / state.cols);
    var col = index % state.cols;
    var list = [];
    var dr;
    var dc;
    for (dr = -1; dr <= 1; dr += 1) {
      for (dc = -1; dc <= 1; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        var nr = row + dr;
        var nc = col + dc;
        if (nr >= 0 && nr < state.rows && nc >= 0 && nc < state.cols) {
          list.push(nr * state.cols + nc);
        }
      }
    }
    return list;
  }

  function buildCells() {
    state.cells = [];
    var total = state.rows * state.cols;
    var html = '';
    var i;
    for (i = 0; i < total; i += 1) {
      state.cells.push({
        mine: false,
        num: 0,
        revealed: false,
        flagged: false,
        wrongFlag: false
      });
      html += '<button type="button" class="ms-cell" data-i="' + i +
        '" aria-label="未翻开"></button>';
    }
    boardEl.style.gridTemplateColumns = 'repeat(' + state.cols + ', var(--ms-cell))';
    boardEl.innerHTML = html;
    cellEls = boardEl.querySelectorAll('.ms-cell');
  }

  function paintCell(index) {
    var el = cellEls[index];
    var cell = state.cells[index];
    if (!el || !cell) return;

    var cls = 'ms-cell';
    if (cell.revealed) {
      cls += ' is-open';
      if (cell.mine) {
        cls += ' is-mine';
        el.textContent = '';
        el.setAttribute('aria-label', '地雷');
      } else {
        if (cell.num > 0) cls += ' ms-n' + cell.num;
        el.textContent = cell.num > 0 ? String(cell.num) : '';
        el.setAttribute('aria-label', '已翻开，周围 ' + cell.num + ' 个雷');
      }
      if (index === state.hitIndex) cls += ' is-hit';
    } else if (cell.flagged) {
      cls += ' is-flag';
      el.textContent = '';
      el.setAttribute('aria-label', '已插旗');
    } else {
      el.textContent = '';
      el.setAttribute('aria-label', '未翻开');
    }
    if (cell.wrongFlag) cls += ' is-wrong';
    el.className = cls;
  }

  function paintAll() {
    var i;
    for (i = 0; i < state.cells.length; i += 1) paintCell(i);
  }

  function placeMines(safeIndex) {
    var total = state.rows * state.cols;
    var excluded = {};
    var i;
    excluded[safeIndex] = true;
    var safeAround = neighbors(safeIndex);
    for (i = 0; i < safeAround.length; i += 1) excluded[safeAround[i]] = true;

    var pool = [];
    for (i = 0; i < total; i += 1) {
      if (!excluded[i]) pool.push(i);
    }
    if (pool.length < state.mineCount) {
      pool = [];
      for (i = 0; i < total; i += 1) {
        if (i !== safeIndex) pool.push(i);
      }
    }

    for (i = pool.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }

    for (i = 0; i < state.mineCount && i < pool.length; i += 1) {
      state.cells[pool[i]].mine = true;
    }

    state.minesPlaced = true;

    for (i = 0; i < total; i += 1) {
      if (state.cells[i].mine) continue;
      var around = neighbors(i);
      var count = 0;
      for (var k = 0; k < around.length; k += 1) {
        if (state.cells[around[k]].mine) count += 1;
      }
      state.cells[i].num = count;
    }
  }

  function floodReveal(startIndex) {
    var stack = [startIndex];
    while (stack.length) {
      var index = stack.pop();
      var cell = state.cells[index];
      if (cell.revealed || cell.flagged) continue;

      cell.revealed = true;
      state.revealed += 1;
      paintCell(index);

      if (!cell.mine && cell.num === 0) {
        var around = neighbors(index);
        for (var i = 0; i < around.length; i += 1) {
          if (!state.cells[around[i]].revealed) stack.push(around[i]);
        }
      }
    }
  }

  function safeTotal() {
    return state.rows * state.cols - state.mineCount;
  }

  function loseGame(hitIndex) {
    state.over = true;
    state.finalSec = elapsed();
    stopTimer();
    state.hitIndex = hitIndex;

    var i;
    for (i = 0; i < state.cells.length; i += 1) {
      var cell = state.cells[i];
      if (cell.mine) {
        cell.revealed = true;
        cell.flagged = false;
      } else if (cell.flagged) {
        cell.flagged = false;
        cell.wrongFlag = true;
      }
    }
    paintAll();
    updateStats();
    setStatus('踩到雷了，游戏结束。点击“重新开始”再来一局', 'lose');
    showToast('踩到雷了');
  }

  function winGame() {
    state.over = true;
    state.win = true;
    state.finalSec = elapsed();
    stopTimer();

    var i;
    for (i = 0; i < state.cells.length; i += 1) {
      if (state.cells[i].mine && !state.cells[i].flagged) {
        state.cells[i].flagged = true;
        state.flags += 1;
      }
    }
    paintAll();
    updateStats();

    var seconds = state.finalSec;
    saveBest(state.level, seconds);
    renderBest();
    setStatus('胜利！用时 ' + seconds + ' 秒，所有安全格都已翻开', 'win');
    showToast('胜利！用时 ' + seconds + ' 秒');
  }

  function revealIndex(index) {
    if (state.over) return;
    var cell = state.cells[index];
    if (!cell || cell.revealed || cell.flagged) return;

    if (!state.minesPlaced) placeMines(index);
    startTimer();

    if (cell.mine) {
      loseGame(index);
      return;
    }

    floodReveal(index);
    if (state.revealed >= safeTotal()) {
      winGame();
    }
  }

  function toggleFlag(index) {
    if (state.over) return;
    var cell = state.cells[index];
    if (!cell || cell.revealed) return;
    cell.flagged = !cell.flagged;
    state.flags += cell.flagged ? 1 : -1;
    if (state.flags < 0) state.flags = 0;
    paintCell(index);
    updateStats();
  }

  function getIndex(target) {
    var el = target;
    while (el && el !== boardEl) {
      if (el.getAttribute) {
        var raw = el.getAttribute('data-i');
        if (raw !== null && raw !== '') return parseInt(raw, 10);
      }
      el = el.parentNode;
    }
    return -1;
  }

  function clearLongPress() {
    if (longTimer) {
      window.clearTimeout(longTimer);
      longTimer = null;
    }
  }

  function newGame() {
    stopTimer();
    clearLongPress();

    state.level = levelEl.value;
    if (!LEVELS[state.level]) state.level = 'beginner';
    var conf = LEVELS[state.level];
    state.rows = conf.rows;
    state.cols = conf.cols;
    state.mineCount = conf.mines;
    state.started = false;
    state.minesPlaced = false;
    state.over = false;
    state.win = false;
    state.flags = 0;
    state.revealed = 0;
    state.hitIndex = -1;
    state.startTime = 0;
    state.finalSec = null;
    state.suppressClick = false;
    state.lastLongPress = 0;

    buildCells();
    updateStats();
    renderBest();
    setStatus('点击任意格子开始，首次点击必定安全');
  }

  boardEl.addEventListener('click', function (e) {
    if (state.suppressClick) {
      state.suppressClick = false;
      return;
    }
    var index = getIndex(e.target);
    if (index >= 0) revealIndex(index);
  });

  boardEl.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    clearLongPress();
    if (Date.now() - state.lastLongPress < 800) return;
    var index = getIndex(e.target);
    if (index < 0) return;
    toggleFlag(index);
    if (touchActive) {
      state.lastLongPress = Date.now();
      state.suppressClick = true;
    }
  });

  boardEl.addEventListener('touchstart', function (e) {
    touchActive = true;
    if (e.touches.length !== 1) {
      clearLongPress();
      return;
    }
    var index = getIndex(e.target);
    if (index < 0) return;
    touchX = e.touches[0].clientX;
    touchY = e.touches[0].clientY;
    clearLongPress();
    // 新手势开始时重置抑制标记：长按插旗后抬手产生的 click 会被吞掉，
    // 之后的正常点击仍可立即翻开。
    state.suppressClick = false;
    longTimer = window.setTimeout(function () {
      longTimer = null;
      if (state.over) return;
      state.lastLongPress = Date.now();
      state.suppressClick = true;
      toggleFlag(index);
    }, LONG_PRESS);
  }, { passive: true });

  boardEl.addEventListener('touchmove', function (e) {
    if (!longTimer) return;
    var touch = e.touches[0];
    if (!touch) return;
    if (Math.abs(touch.clientX - touchX) > 12 ||
        Math.abs(touch.clientY - touchY) > 12) {
      clearLongPress();
    }
  }, { passive: true });

  function endTouch() {
    touchActive = false;
    clearLongPress();
  }

  boardEl.addEventListener('touchend', endTouch);
  boardEl.addEventListener('touchcancel', endTouch);

  levelEl.addEventListener('change', newGame);
  restartBtn.addEventListener('click', newGame);

  newGame();
})();
