/* ============================================================
   game-sudoku.js —— 数独小游戏
   随机回溯生成完整解，按难度挖空并保证唯一解；
   支持检查、提示、计时、键盘与触摸操作。
   ============================================================ */
(function () {
  'use strict';

  var BEST_KEY = 'hy-game-sudoku-best';
  var CLUES = { easy: 45, medium: 34, hard: 28 };

  var levelEl = document.getElementById('sd-level');
  var bestEl = document.getElementById('sd-best');
  var timerEl = document.getElementById('sd-timer');
  var boardEl = document.getElementById('sd-board');
  var padEl = document.getElementById('sd-pad');
  var checkBtn = document.getElementById('sd-check');
  var hintBtn = document.getElementById('sd-hint');
  var newBtn = document.getElementById('sd-new');
  var statusEl = document.getElementById('sd-status');

  var state = {
    level: 'easy',
    solution: [],
    puzzle: [],
    grid: [],
    selected: -1,
    conflicts: [],
    wrong: [],
    started: false,
    startTime: 0,
    elapsed: 0,
    done: false,
    generating: false,
    timerId: null,
    genTimer: null
  };

  var cellEls = [];
  var UNITS = [];
  var BIT_VALUE = {};

  (function initHelpers() {
    var value;
    var bit;
    for (value = 1; value <= 9; value += 1) {
      bit = 1 << (value - 1);
      BIT_VALUE[bit] = value;
    }

    var r;
    var c;
    var b;
    var list;
    for (r = 0; r < 9; r += 1) {
      list = [];
      for (c = 0; c < 9; c += 1) list.push(r * 9 + c);
      UNITS.push(list);
    }
    for (c = 0; c < 9; c += 1) {
      list = [];
      for (r = 0; r < 9; r += 1) list.push(r * 9 + c);
      UNITS.push(list);
    }
    for (b = 0; b < 9; b += 1) {
      list = [];
      var startRow = Math.floor(b / 3) * 3;
      var startCol = (b % 3) * 3;
      for (r = startRow; r < startRow + 3; r += 1) {
        for (c = startCol; c < startCol + 3; c += 1) list.push(r * 9 + c);
      }
      UNITS.push(list);
    }
  })();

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

  function setStatus(text, kind) {
    statusEl.className = 'sd-status' + (kind ? ' ' + kind : '');
    statusEl.textContent = text;
  }

  function formatTime(total) {
    var seconds = Math.max(0, total | 0);
    var minutes = Math.floor(seconds / 60);
    var rest = seconds % 60;
    return (minutes < 10 ? '0' : '') + minutes + ':' +
      (rest < 10 ? '0' : '') + rest;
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
    var seconds = parseInt(map[state.level], 10);
    bestEl.textContent = isFinite(seconds) && seconds >= 0 ? formatTime(seconds) : '--:--';
  }

  function buildBoard() {
    var html = '';
    var i;
    for (i = 0; i < 81; i += 1) {
      var row = Math.floor(i / 9);
      var col = i % 9;
      var cls = 'sd-cell';
      if (col === 2 || col === 5) cls += ' sd-br';
      if (row === 2 || row === 5) cls += ' sd-bb';
      html += '<div class="' + cls + '" role="gridcell" data-index="' + i + '"></div>';
    }
    boardEl.innerHTML = html;
    cellEls = boardEl.querySelectorAll('.sd-cell');
  }

  function getIndex(target) {
    var el = target;
    while (el && el !== boardEl) {
      if (el.getAttribute) {
        var raw = el.getAttribute('data-index');
        if (raw !== null && raw !== '') return parseInt(raw, 10);
      }
      el = el.parentNode;
    }
    return -1;
  }

  /* ---------- 生成与求解 ---------- */
  function canPlace(grid, index, value) {
    var row = Math.floor(index / 9);
    var col = index % 9;
    var i;
    for (i = 0; i < 9; i += 1) {
      if (grid[row * 9 + i] === value) return false;
      if (grid[i * 9 + col] === value) return false;
    }
    var startRow = Math.floor(row / 3) * 3;
    var startCol = Math.floor(col / 3) * 3;
    var r;
    var c;
    for (r = startRow; r < startRow + 3; r += 1) {
      for (c = startCol; c < startCol + 3; c += 1) {
        if (grid[r * 9 + c] === value) return false;
      }
    }
    return true;
  }

  function fillSolution(grid, pos) {
    while (pos < 81 && grid[pos] !== 0) pos += 1;
    if (pos >= 81) return true;

    var nums = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    var i;
    for (i = nums.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = nums[i];
      nums[i] = nums[j];
      nums[j] = tmp;
    }

    for (i = 0; i < nums.length; i += 1) {
      if (canPlace(grid, pos, nums[i])) {
        grid[pos] = nums[i];
        if (fillSolution(grid, pos + 1)) return true;
        grid[pos] = 0;
      }
    }
    return false;
  }

  function popcount(mask) {
    var count = 0;
    while (mask) {
      mask &= mask - 1;
      count += 1;
    }
    return count;
  }

  function countRec(grid, rows, cols, boxes, limit) {
    var best = -1;
    var bestMask = 0;
    var bestCount = 10;
    var bestRow = 0;
    var bestCol = 0;
    var bestBox = 0;
    var i;

    for (i = 0; i < 81; i += 1) {
      if (grid[i] !== 0) continue;
      var row = Math.floor(i / 9);
      var col = i % 9;
      var box = Math.floor(row / 3) * 3 + Math.floor(col / 3);
      var mask = (~(rows[row] | cols[col] | boxes[box])) & 0x1ff;
      var count = popcount(mask);
      if (count === 0) return 0;
      if (count < bestCount) {
        best = i;
        bestMask = mask;
        bestCount = count;
        bestRow = row;
        bestCol = col;
        bestBox = box;
        if (count === 1) break;
      }
    }

    if (best === -1) return 1;

    var total = 0;
    var remain = bestMask;
    while (remain !== 0) {
      var bit = remain & (-remain);
      remain ^= bit;
      var value = BIT_VALUE[bit];

      grid[best] = value;
      rows[bestRow] |= bit;
      cols[bestCol] |= bit;
      boxes[bestBox] |= bit;

      total += countRec(grid, rows, cols, boxes, limit - total);

      grid[best] = 0;
      rows[bestRow] ^= bit;
      cols[bestCol] ^= bit;
      boxes[bestBox] ^= bit;

      if (total >= limit) return total;
    }
    return total;
  }

  function countSolutions(source, limit) {
    var grid = source.slice(0);
    var rows = [];
    var cols = [];
    var boxes = [];
    var i;
    for (i = 0; i < 9; i += 1) {
      rows[i] = 0;
      cols[i] = 0;
      boxes[i] = 0;
    }
    for (i = 0; i < 81; i += 1) {
      var value = grid[i];
      if (!value) continue;
      var row = Math.floor(i / 9);
      var col = i % 9;
      var box = Math.floor(row / 3) * 3 + Math.floor(col / 3);
      var bit = 1 << (value - 1);
      rows[row] |= bit;
      cols[col] |= bit;
      boxes[box] |= bit;
    }
    return countRec(grid, rows, cols, boxes, limit);
  }

  function digPuzzle(solution, targetClues) {
    var grid = solution.slice(0);
    var order = [];
    var i;
    for (i = 0; i < 81; i += 1) order.push(i);
    for (i = order.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = order[i];
      order[i] = order[j];
      order[j] = tmp;
    }

    var givens = 81;
    for (i = 0; i < order.length && givens > targetClues; i += 1) {
      var index = order[i];
      var backup = grid[index];
      if (!backup) continue;
      grid[index] = 0;
      if (countSolutions(grid, 2) !== 1) {
        grid[index] = backup;
      } else {
        givens -= 1;
      }
    }
    return { grid: grid, givens: givens };
  }

  function generatePuzzle(targetClues) {
    var lastSolution = null;
    var lastDug = null;
    var attempt;
    var i;

    for (attempt = 0; attempt < 5; attempt += 1) {
      var solution = [];
      for (i = 0; i < 81; i += 1) solution.push(0);
      fillSolution(solution, 0);

      var dug = digPuzzle(solution, targetClues);
      lastSolution = solution;
      lastDug = dug;
      if (dug.givens <= targetClues) {
        return { solution: solution, puzzle: dug.grid };
      }
    }

    return { solution: lastSolution, puzzle: lastDug.grid };
  }

  /* ---------- 渲染与冲突 ---------- */
  function computeConflicts() {
    var flags = [];
    var i;
    for (i = 0; i < 81; i += 1) flags.push(false);

    var u;
    for (u = 0; u < UNITS.length; u += 1) {
      var unit = UNITS[u];
      var positions = {};
      var k;
      for (k = 0; k < unit.length; k += 1) {
        var value = state.grid[unit[k]];
        if (!value) continue;
        if (!positions[value]) positions[value] = [];
        positions[value].push(unit[k]);
      }
      for (var key in positions) {
        if (!positions.hasOwnProperty(key)) continue;
        var list = positions[key];
        if (list.length < 2) continue;
        for (k = 0; k < list.length; k += 1) flags[list[k]] = true;
      }
    }
    return flags;
  }

  function renderBoard() {
    state.conflicts = computeConflicts();

    var selectedRow = -1;
    var selectedCol = -1;
    if (state.selected >= 0) {
      selectedRow = Math.floor(state.selected / 9);
      selectedCol = state.selected % 9;
    }

    var i;
    for (i = 0; i < 81; i += 1) {
      var el = cellEls[i];
      if (!el) continue;
      var value = state.grid[i];
      var row = Math.floor(i / 9);
      var col = i % 9;
      var cls = 'sd-cell';

      if (col === 2 || col === 5) cls += ' sd-br';
      if (row === 2 || row === 5) cls += ' sd-bb';
      if (state.puzzle[i] !== 0) cls += ' sd-given';
      else if (value !== 0) cls += ' sd-user';

      if (state.selected >= 0) {
        if (i === state.selected) {
          cls += ' sd-selected';
        } else if (row === selectedRow || col === selectedCol ||
            (Math.floor(row / 3) === Math.floor(selectedRow / 3) &&
             Math.floor(col / 3) === Math.floor(selectedCol / 3))) {
          cls += ' sd-peer';
        }
      }

      if (state.conflicts[i]) cls += ' sd-conflict';
      if (state.wrong[i]) cls += ' sd-wrong';

      el.className = cls;
      el.textContent = value ? String(value) : '';
    }
  }

  /* ---------- 计时 ---------- */
  function tickTimer() {
    state.elapsed = Math.floor((Date.now() - state.startTime) / 1000);
    timerEl.textContent = formatTime(state.elapsed);
  }

  function startTimer() {
    if (state.started) return;
    state.started = true;
    state.startTime = Date.now();
    state.elapsed = 0;
    state.timerId = window.setInterval(tickTimer, 250);
  }

  function stopTimer() {
    if (state.timerId) {
      window.clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  /* ---------- 游戏流程 ---------- */
  function checkComplete() {
    var i;
    for (i = 0; i < 81; i += 1) {
      if (state.grid[i] !== state.solution[i]) return;
    }

    state.done = true;
    if (state.started) {
      state.elapsed = Math.floor((Date.now() - state.startTime) / 1000);
    }
    stopTimer();
    timerEl.textContent = formatTime(state.elapsed);
    setStatus('完成！用时 ' + formatTime(state.elapsed) + '，恭喜过关', 'good');
    saveBest(state.level, state.elapsed);
    renderBest();
    showToast('恭喜完成数独');
  }

  function setValue(value) {
    if (state.done || state.generating) return;
    if (state.selected < 0) {
      setStatus('请先点击一个格子');
      return;
    }
    var index = state.selected;
    if (state.puzzle[index] !== 0) {
      setStatus('固定数字不能修改');
      return;
    }
    if (value === 0 && state.grid[index] === 0) return;

    state.grid[index] = value;
    state.wrong[index] = false;
    if (!state.started) startTimer();
    renderBoard();
    checkComplete();
  }

  function checkAnswers() {
    if (state.done || state.generating) return;
    var wrongCount = 0;
    var i;
    for (i = 0; i < 81; i += 1) {
      if (state.puzzle[i] !== 0 || state.grid[i] === 0) continue;
      if (state.grid[i] !== state.solution[i]) {
        state.wrong[i] = true;
        wrongCount += 1;
      } else {
        state.wrong[i] = false;
      }
    }
    renderBoard();
    if (wrongCount > 0) {
      setStatus('有 ' + wrongCount + ' 个数字填错了', 'bad');
    } else {
      setStatus('目前填写的数字都正确', 'good');
    }
  }

  function giveHint() {
    if (state.done || state.generating) return;

    var index = -1;
    var i;
    if (state.selected >= 0 && state.puzzle[state.selected] === 0 &&
        state.grid[state.selected] !== state.solution[state.selected]) {
      index = state.selected;
    }
    if (index < 0) {
      for (i = 0; i < 81; i += 1) {
        if (state.puzzle[i] === 0 && state.grid[i] === 0) {
          index = i;
          break;
        }
      }
    }
    if (index < 0) {
      for (i = 0; i < 81; i += 1) {
        if (state.puzzle[i] === 0 && state.grid[i] !== state.solution[i]) {
          index = i;
          break;
        }
      }
    }
    if (index < 0) {
      setStatus('没有可以提示的空格了');
      return;
    }

    state.grid[index] = state.solution[index];
    state.wrong[index] = false;
    state.selected = index;
    if (!state.started) startTimer();
    renderBoard();
    setStatus('已为你填入一个正确数字', 'good');
    checkComplete();
  }

  function newGame() {
    if (state.genTimer) {
      window.clearTimeout(state.genTimer);
      state.genTimer = null;
    }
    stopTimer();

    state.generating = true;
    state.done = false;
    state.started = false;
    state.elapsed = 0;
    state.selected = -1;
    state.wrong = [];
    var i;
    for (i = 0; i < 81; i += 1) state.wrong.push(false);

    timerEl.textContent = '00:00';
    setStatus('正在生成题目…');

    state.genTimer = window.setTimeout(function () {
      state.genTimer = null;
      var level = levelEl.value;
      if (!CLUES[level]) level = 'easy';
      state.level = level;

      var built = generatePuzzle(CLUES[level]);
      state.solution = built.solution;
      state.puzzle = built.puzzle;
      state.grid = built.puzzle.slice(0);
      state.generating = false;

      renderBoard();
      renderBest();
      setStatus('点击格子后输入数字，或使用下方数字键');
    }, 30);
  }

  function moveSelection(deltaRow, deltaCol) {
    var row = 4;
    var col = 4;
    if (state.selected >= 0) {
      row = Math.floor(state.selected / 9);
      col = state.selected % 9;
    }
    row = Math.max(0, Math.min(8, row + deltaRow));
    col = Math.max(0, Math.min(8, col + deltaCol));
    state.selected = row * 9 + col;
    renderBoard();
  }

  /* ---------- 事件 ---------- */
  boardEl.addEventListener('click', function (e) {
    if (state.generating) return;
    var index = getIndex(e.target);
    if (index < 0) return;
    state.selected = index;
    renderBoard();
    boardEl.focus();
  });

  padEl.addEventListener('click', function (e) {
    var el = e.target;
    while (el && el !== padEl) {
      if (el.getAttribute) {
        var raw = el.getAttribute('data-num');
        if (raw !== null && raw !== '') {
          setValue(parseInt(raw, 10));
          return;
        }
      }
      el = el.parentNode;
    }
  });

  document.addEventListener('keydown', function (e) {
    var tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (state.generating || state.done) return;

    var key = e.key;
    if (key >= '1' && key <= '9') {
      e.preventDefault();
      setValue(parseInt(key, 10));
      return;
    }
    if (key === 'Backspace' || key === 'Delete' || key === '0') {
      e.preventDefault();
      setValue(0);
      return;
    }
    if (key === 'ArrowLeft') {
      e.preventDefault();
      moveSelection(0, -1);
    } else if (key === 'ArrowRight') {
      e.preventDefault();
      moveSelection(0, 1);
    } else if (key === 'ArrowUp') {
      e.preventDefault();
      moveSelection(-1, 0);
    } else if (key === 'ArrowDown') {
      e.preventDefault();
      moveSelection(1, 0);
    }
  });

  checkBtn.addEventListener('click', checkAnswers);
  hintBtn.addEventListener('click', giveHint);
  newBtn.addEventListener('click', newGame);
  levelEl.addEventListener('change', newGame);

  buildBoard();
  renderBest();
  newGame();
})();
