/* ============================================================
   game-gomoku.js —— 五子棋
   15x15 棋盘；人机对战（玩家执黑先手）与双人对战。
   人机 AI 按“进攻分 + 防守分”启发式评分，识别活四、冲四、
   活三、眠三、活二等棋型，同分时靠近中心并带少量随机。
   ============================================================ */
(function () {
  'use strict';

  var SIZE = 15;
  var EMPTY = 0;
  var BLACK = 1;
  var WHITE = 2;
  var CENTER = (SIZE - 1) / 2;

  var DIRS = [
    [1, 0],
    [0, 1],
    [1, 1],
    [1, -1]
  ];

  var boardEl = document.getElementById('gm-board');
  var boardWrapEl = document.getElementById('gm-board-wrap');
  var statusEl = document.getElementById('gm-status');
  var movesEl = document.getElementById('gm-moves');
  var resultEl = document.getElementById('gm-result');
  var aiModeBtn = document.getElementById('gm-mode-ai');
  var pvpModeBtn = document.getElementById('gm-mode-pvp');
  var restartBtn = document.getElementById('gm-restart');
  var toastEl = document.getElementById('toast');

  var board = [];
  var cells = [];
  var moves = 0;
  var current = BLACK;
  var mode = 'ai';
  var over = false;
  var aiThinking = false;
  var gameId = 0;
  var lastStone = null;

  /* ---------- 轻提示 ---------- */
  function toast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastEl._timer);
    toastEl._timer = setTimeout(function () {
      toastEl.classList.remove('show');
    }, 2000);
  }

  /* ---------- 棋盘 DOM ---------- */
  function buildBoard() {
    if (!boardEl) return;
    var frag = document.createDocumentFragment();
    var y;
    var x;
    var cell;
    for (y = 0; y < SIZE; y += 1) {
      var row = [];
      for (x = 0; x < SIZE; x += 1) {
        cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'gm-cell';
        if (x === 0) cell.className += ' gm-edge-l';
        if (x === SIZE - 1) cell.className += ' gm-edge-r';
        if (y === 0) cell.className += ' gm-edge-t';
        if (y === SIZE - 1) cell.className += ' gm-edge-b';
        cell.setAttribute('data-x', String(x));
        cell.setAttribute('data-y', String(y));
        cell.setAttribute('aria-label', '第 ' + (y + 1) + ' 行第 ' + (x + 1) + ' 列');
        frag.appendChild(cell);
        row.push(cell);
      }
      cells.push(row);
    }
    boardEl.appendChild(frag);
  }

  function emptyBoard() {
    var rows = [];
    var y;
    var x;
    for (y = 0; y < SIZE; y += 1) {
      var row = [];
      for (x = 0; x < SIZE; x += 1) row.push(EMPTY);
      rows.push(row);
    }
    return rows;
  }

  /* 窄屏下棋盘在自身容器内横向滚动，默认把中腹滚到可视区 */
  function centerBoard() {
    if (!boardWrapEl) return;
    var max = boardWrapEl.scrollWidth - boardWrapEl.clientWidth;
    boardWrapEl.scrollLeft = max > 0 ? Math.round(max / 2) : 0;
  }

  function resetGame() {
    gameId += 1;
    aiThinking = false;
    over = false;
    moves = 0;
    current = BLACK;
    lastStone = null;
    board = emptyBoard();
    var y;
    var x;
    for (y = 0; y < SIZE; y += 1) {
      for (x = 0; x < SIZE; x += 1) {
        cells[y][x].innerHTML = '';
      }
    }
    if (movesEl) movesEl.textContent = '0';
    if (resultEl) {
      resultEl.textContent = '';
      resultEl.classList.add('hidden');
    }
    updateStatus();
    if (window.requestAnimationFrame) {
      window.requestAnimationFrame(centerBoard);
    } else {
      centerBoard();
    }
  }

  function updateStatus() {
    if (!statusEl || over) return;
    if (mode === 'ai') {
      statusEl.textContent = current === BLACK ? '轮到你落子（黑棋）' : '电脑思考中…';
    } else {
      statusEl.textContent = current === BLACK ? '轮到黑方落子' : '轮到白方落子';
    }
  }

  function syncModeButtons() {
    if (aiModeBtn) {
      aiModeBtn.classList.toggle('active', mode === 'ai');
      aiModeBtn.setAttribute('aria-pressed', mode === 'ai' ? 'true' : 'false');
    }
    if (pvpModeBtn) {
      pvpModeBtn.classList.toggle('active', mode === 'pvp');
      pvpModeBtn.setAttribute('aria-pressed', mode === 'pvp' ? 'true' : 'false');
    }
  }

  /* ---------- 落子与胜负 ---------- */
  function placeStone(x, y, color) {
    board[y][x] = color;
    var stone = document.createElement('span');
    stone.className = 'gm-stone ' + (color === BLACK ? 'black' : 'white');
    if (lastStone) lastStone.classList.remove('last');
    stone.classList.add('last');
    lastStone = stone;
    cells[y][x].appendChild(stone);
    moves += 1;
    if (movesEl) movesEl.textContent = String(moves);
  }

  function inBoard(x, y) {
    return x >= 0 && x < SIZE && y >= 0 && y < SIZE;
  }

  function countDir(x, y, dx, dy, color) {
    var count = 0;
    var cx = x + dx;
    var cy = y + dy;
    while (inBoard(cx, cy) && board[cy][cx] === color) {
      count += 1;
      cx += dx;
      cy += dy;
    }
    return count;
  }

  function isWin(x, y, color) {
    var i;
    for (i = 0; i < DIRS.length; i += 1) {
      var dx = DIRS[i][0];
      var dy = DIRS[i][1];
      var total = 1 + countDir(x, y, dx, dy, color) + countDir(x, y, -dx, -dy, color);
      if (total >= 5) return true;
    }
    return false;
  }

  function finish(winner) {
    over = true;
    aiThinking = false;
    gameId += 1;
    var text;
    if (winner === 0) {
      text = '平局：棋盘已满';
    } else if (mode === 'ai') {
      text = winner === BLACK ? '你获胜了（黑棋五连）' : '电脑获胜（白棋五连）';
    } else {
      text = winner === BLACK ? '黑方获胜（五连）' : '白方获胜（五连）';
    }
    if (statusEl) statusEl.textContent = '本局结束';
    if (resultEl) {
      resultEl.textContent = text;
      resultEl.classList.remove('hidden');
    }
    toast(text);
  }

  function playMove(x, y) {
    var color = current;
    placeStone(x, y, color);
    if (isWin(x, y, color)) {
      finish(color);
      return;
    }
    if (moves >= SIZE * SIZE) {
      finish(0);
      return;
    }
    current = color === BLACK ? WHITE : BLACK;
    updateStatus();
    if (mode === 'ai' && current === WHITE) aiTurn();
  }

  function handleBoardClick(e) {
    if (over || aiThinking) return;
    if (mode === 'ai' && current !== BLACK) return;
    var cell = e.target && e.target.closest ? e.target.closest('.gm-cell') : null;
    if (!cell) return;
    var x = parseInt(cell.getAttribute('data-x'), 10);
    var y = parseInt(cell.getAttribute('data-y'), 10);
    if (!inBoard(x, y) || board[y][x] !== EMPTY) return;
    playMove(x, y);
  }

  /* ---------- 人机 AI ---------- */
  function patternScore(count, opens) {
    if (count >= 5) return 10000000;
    if (count === 4) return opens === 2 ? 1000000 : (opens === 1 ? 100000 : 0);
    if (count === 3) return opens === 2 ? 10000 : (opens === 1 ? 1000 : 0);
    if (count === 2) return opens === 2 ? 200 : (opens === 1 ? 20 : 0);
    if (count === 1) return opens === 2 ? 10 : (opens === 1 ? 2 : 0);
    return 0;
  }

  function evalDir(x, y, color, dx, dy) {
    var count = 1;
    var opens = 0;

    var cx = x + dx;
    var cy = y + dy;
    while (inBoard(cx, cy) && board[cy][cx] === color) {
      count += 1;
      cx += dx;
      cy += dy;
    }
    if (inBoard(cx, cy) && board[cy][cx] === EMPTY) opens += 1;

    cx = x - dx;
    cy = y - dy;
    while (inBoard(cx, cy) && board[cy][cx] === color) {
      count += 1;
      cx -= dx;
      cy -= dy;
    }
    if (inBoard(cx, cy) && board[cy][cx] === EMPTY) opens += 1;

    return patternScore(count, opens);
  }

  function evalPoint(x, y, color) {
    var total = 0;
    var i;
    for (i = 0; i < DIRS.length; i += 1) {
      total += evalDir(x, y, color, DIRS[i][0], DIRS[i][1]);
    }
    return total;
  }

  function findBestMove(color) {
    var bestScore = -1;
    var bestMove = null;
    var x;
    var y;
    for (y = 0; y < SIZE; y += 1) {
      for (x = 0; x < SIZE; x += 1) {
        if (board[y][x] !== EMPTY) continue;
        var attack = evalPoint(x, y, color);
        var defend = evalPoint(x, y, color === BLACK ? WHITE : BLACK);
        var score = attack + defend * 0.9;
        score += (SIZE * 2 - 2 - Math.abs(x - CENTER) - Math.abs(y - CENTER)) * 0.02;
        score += Math.random() * 0.01;
        if (score > bestScore) {
          bestScore = score;
          bestMove = { x: x, y: y };
        }
      }
    }
    return bestMove;
  }

  function aiTurn() {
    if (over) return;
    aiThinking = true;
    updateStatus();
    var id = gameId;
    setTimeout(function () {
      if (id !== gameId || over) return;
      var move = findBestMove(WHITE);
      aiThinking = false;
      if (!move) return;
      playMove(move.x, move.y);
    }, 90);
  }

  /* ---------- 模式与按钮 ---------- */
  function setMode(next) {
    if (mode === next) return;
    mode = next;
    syncModeButtons();
    resetGame();
    toast(next === 'ai' ? '已切换为人机对战' : '已切换为双人对战');
  }

  if (boardEl) boardEl.addEventListener('click', handleBoardClick);

  if (aiModeBtn) {
    aiModeBtn.addEventListener('click', function () {
      setMode('ai');
    });
  }
  if (pvpModeBtn) {
    pvpModeBtn.addEventListener('click', function () {
      setMode('pvp');
    });
  }
  if (restartBtn) {
    restartBtn.addEventListener('click', function () {
      resetGame();
      toast('已重新开始');
    });
  }

  /* ---------- 启动 ---------- */
  buildBoard();
  syncModeButtons();
  resetGame();
})();
