/* ============================================================
   game-tetris.js —— 俄罗斯方块
   10x20 棋盘 + 下一个方块预览；7-bag 随机。
   键盘：← → 移动，↑ / X 旋转，↓ 软降，空格落底，P 暂停。
   ============================================================ */
(function () {
  'use strict';

  var COLS = 10;
  var ROWS = 20;
  var CELL = 30;
  var BOARD_W = COLS * CELL;
  var BOARD_H = ROWS * CELL;
  var NEXT_PX = 120;
  var NEXT_CELL = 24;
  var BEST_KEY = 'hy-game-tetris-best';
  var LINE_SCORES = [0, 100, 300, 500, 800];

  var SHAPES = {
    I: [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
      [0, 0, 0, 0],
      [0, 0, 0, 0]
    ],
    O: [
      [1, 1],
      [1, 1]
    ],
    T: [
      [0, 1, 0],
      [1, 1, 1],
      [0, 0, 0]
    ],
    S: [
      [0, 1, 1],
      [1, 1, 0],
      [0, 0, 0]
    ],
    Z: [
      [1, 1, 0],
      [0, 1, 1],
      [0, 0, 0]
    ],
    J: [
      [1, 0, 0],
      [1, 1, 1],
      [0, 0, 0]
    ],
    L: [
      [0, 0, 1],
      [1, 1, 1],
      [0, 0, 0]
    ]
  };

  var COLORS = {
    I: '#1d6ff2',
    O: '#eab308',
    T: '#8b5cf6',
    S: '#16a34a',
    Z: '#dc2626',
    J: '#0ea5a4',
    L: '#f97316'
  };

  var boardCanvas = document.getElementById('tt-board');
  var boardCtx = boardCanvas ? boardCanvas.getContext('2d') : null;
  var nextCanvas = document.getElementById('tt-next');
  var nextCtx = nextCanvas ? nextCanvas.getContext('2d') : null;

  var scoreEl = document.getElementById('tt-score');
  var levelEl = document.getElementById('tt-level');
  var linesEl = document.getElementById('tt-lines');
  var bestEl = document.getElementById('tt-best');
  var statusEl = document.getElementById('tt-status');
  var pauseBtn = document.getElementById('tt-pause');
  var restartBtn = document.getElementById('tt-restart');
  var overlay = document.getElementById('tt-overlay');
  var overlayTitle = document.getElementById('tt-overlay-title');
  var overlayDesc = document.getElementById('tt-overlay-desc');
  var overlayRestart = document.getElementById('tt-overlay-restart');
  var toastEl = document.getElementById('toast');
  var leftBtn = document.getElementById('tt-left');
  var rightBtn = document.getElementById('tt-right');
  var rotateBtn = document.getElementById('tt-rotate');
  var downBtn = document.getElementById('tt-down');
  var dropBtn = document.getElementById('tt-drop');
  var padPauseBtn = document.getElementById('tt-pad-pause');

  var board = [];
  var piece = null;
  var nextType = 'I';
  var bag = [];
  var score = 0;
  var level = 1;
  var lines = 0;
  var best = 0;
  var state = 'playing';
  var dropTimer = null;

  /* ---------- 最高分 ---------- */
  function loadBest() {
    try {
      var value = parseInt(localStorage.getItem(BEST_KEY), 10);
      return isFinite(value) && value > 0 ? value : 0;
    } catch (e) {
      return 0;
    }
  }

  function saveBest() {
    try {
      localStorage.setItem(BEST_KEY, String(best));
    } catch (e) {}
  }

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

  /* ---------- 画布 ---------- */
  function setupCanvases() {
    var dpr = window.devicePixelRatio || 1;
    if (boardCanvas && boardCtx) {
      boardCanvas.width = BOARD_W * dpr;
      boardCanvas.height = BOARD_H * dpr;
      boardCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    if (nextCanvas && nextCtx) {
      nextCanvas.width = NEXT_PX * dpr;
      nextCanvas.height = NEXT_PX * dpr;
      nextCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function drawBlock(c, px, py, size, color) {
    var pad = Math.max(1, size * 0.05);
    c.fillStyle = color;
    c.fillRect(px * size + pad, py * size + pad, size - pad * 2, size - pad * 2);
    c.fillStyle = 'rgba(255, 255, 255, .22)';
    c.fillRect(px * size + pad, py * size + pad, size - pad * 2, Math.max(2, size * 0.16));
  }

  function draw() {
    if (!boardCtx) return;
    boardCtx.clearRect(0, 0, BOARD_W, BOARD_H);
    boardCtx.fillStyle = '#f6f8fc';
    boardCtx.fillRect(0, 0, BOARD_W, BOARD_H);

    boardCtx.strokeStyle = '#e4eaf3';
    boardCtx.lineWidth = 1;
    var i;
    var p;
    for (i = 1; i < COLS; i += 1) {
      p = i * CELL + 0.5;
      boardCtx.beginPath();
      boardCtx.moveTo(p, 0);
      boardCtx.lineTo(p, BOARD_H);
      boardCtx.stroke();
    }
    for (i = 1; i < ROWS; i += 1) {
      p = i * CELL + 0.5;
      boardCtx.beginPath();
      boardCtx.moveTo(0, p);
      boardCtx.lineTo(BOARD_W, p);
      boardCtx.stroke();
    }

    var x;
    var y;
    for (y = 0; y < ROWS; y += 1) {
      for (x = 0; x < COLS; x += 1) {
        if (board[y][x]) drawBlock(boardCtx, x, y, CELL, COLORS[board[y][x]]);
      }
    }

    if (piece && state !== 'over') {
      var m = piece.matrix;
      var r;
      var c;
      for (r = 0; r < m.length; r += 1) {
        for (c = 0; c < m[r].length; c += 1) {
          if (m[r][c]) drawBlock(boardCtx, piece.x + c, piece.y + r, CELL, COLORS[piece.type]);
        }
      }
    }
  }

  function drawNext() {
    if (!nextCtx) return;
    nextCtx.clearRect(0, 0, NEXT_PX, NEXT_PX);
    var m = SHAPES[nextType];
    if (!m) return;
    var minR = 4;
    var maxR = -1;
    var minC = 4;
    var maxC = -1;
    var r;
    var c;
    for (r = 0; r < m.length; r += 1) {
      for (c = 0; c < m[r].length; c += 1) {
        if (!m[r][c]) continue;
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
      }
    }
    if (maxR < 0) return;
    var width = (maxC - minC + 1) * NEXT_CELL;
    var height = (maxR - minR + 1) * NEXT_CELL;
    var ox = (NEXT_PX - width) / 2;
    var oy = (NEXT_PX - height) / 2;
    for (r = minR; r <= maxR; r += 1) {
      for (c = minC; c <= maxC; c += 1) {
        if (!m[r][c]) continue;
        var bx = (ox + (c - minC) * NEXT_CELL) / NEXT_CELL;
        var by = (oy + (r - minR) * NEXT_CELL) / NEXT_CELL;
        drawBlock(nextCtx, bx, by, NEXT_CELL, COLORS[nextType]);
      }
    }
  }

  /* ---------- 棋盘逻辑 ---------- */
  function emptyBoard() {
    var rows = [];
    var y;
    var x;
    for (y = 0; y < ROWS; y += 1) {
      var row = [];
      for (x = 0; x < COLS; x += 1) row.push(0);
      rows.push(row);
    }
    return rows;
  }

  function cloneMatrix(matrix) {
    var out = [];
    var r;
    for (r = 0; r < matrix.length; r += 1) out.push(matrix[r].slice());
    return out;
  }

  function rotateMatrix(matrix) {
    var n = matrix.length;
    var out = [];
    var r;
    var c;
    for (r = 0; r < n; r += 1) {
      var row = [];
      for (c = 0; c < n; c += 1) row.push(matrix[n - 1 - c][r]);
      out.push(row);
    }
    return out;
  }

  function shuffle(list) {
    var i;
    for (i = list.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    return list;
  }

  function nextTypeFromBag() {
    if (!bag.length) bag = shuffle(['I', 'O', 'T', 'S', 'Z', 'J', 'L']);
    return bag.pop();
  }

  function collides(matrix, px, py) {
    var r;
    var c;
    for (r = 0; r < matrix.length; r += 1) {
      for (c = 0; c < matrix[r].length; c += 1) {
        if (!matrix[r][c]) continue;
        var bx = px + c;
        var by = py + r;
        if (bx < 0 || bx >= COLS || by >= ROWS) return true;
        if (by >= 0 && board[by][bx]) return true;
      }
    }
    return false;
  }

  function spawn(type) {
    var matrix = cloneMatrix(SHAPES[type]);
    var p = {
      type: type,
      matrix: matrix,
      x: Math.floor((COLS - matrix.length) / 2),
      y: 0
    };
    piece = p;
    if (collides(matrix, p.x, p.y)) {
      gameOver();
      return false;
    }
    return true;
  }

  function spawnNext() {
    var type = nextType;
    nextType = nextTypeFromBag();
    drawNext();
    return spawn(type);
  }

  function dropInterval() {
    return Math.max(80, 800 - (level - 1) * 70);
  }

  function schedule() {
    clearTimeout(dropTimer);
    dropTimer = null;
    if (state !== 'playing') return;
    dropTimer = setTimeout(tick, dropInterval());
  }

  function tick() {
    dropTimer = null;
    if (state !== 'playing' || !piece) return;
    if (!collides(piece.matrix, piece.x, piece.y + 1)) {
      piece.y += 1;
      draw();
      schedule();
    } else {
      lockPiece();
    }
  }

  function clearLines() {
    var cleared = 0;
    var y;
    var x;
    for (y = ROWS - 1; y >= 0; y -= 1) {
      var full = true;
      for (x = 0; x < COLS; x += 1) {
        if (!board[y][x]) {
          full = false;
          break;
        }
      }
      if (!full) continue;
      board.splice(y, 1);
      var row = [];
      for (x = 0; x < COLS; x += 1) row.push(0);
      board.unshift(row);
      cleared += 1;
      y += 1;
    }
    return cleared;
  }

  function lockPiece() {
    if (!piece) return;
    var m = piece.matrix;
    var r;
    var c;
    for (r = 0; r < m.length; r += 1) {
      for (c = 0; c < m[r].length; c += 1) {
        if (!m[r][c]) continue;
        var by = piece.y + r;
        var bx = piece.x + c;
        if (by >= 0 && by < ROWS && bx >= 0 && bx < COLS) board[by][bx] = piece.type;
      }
    }

    var cleared = clearLines();
    if (cleared > 0) {
      score += LINE_SCORES[cleared] * level;
      lines += cleared;
      level = Math.floor(lines / 10) + 1;
    }
    if (score > best) {
      best = score;
      saveBest();
    }
    syncStats();
    draw();

    if (state !== 'playing') return;
    if (spawnNext()) {
      draw();
      schedule();
    }
  }

  function syncStats() {
    if (scoreEl) scoreEl.textContent = String(score);
    if (levelEl) levelEl.textContent = String(level);
    if (linesEl) linesEl.textContent = String(lines);
    if (bestEl) bestEl.textContent = String(best);
  }

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text;
  }

  function setPauseLabel(text) {
    if (pauseBtn) pauseBtn.textContent = text;
    if (padPauseBtn) padPauseBtn.textContent = text;
  }

  function setPauseDisabled(flag) {
    if (pauseBtn) pauseBtn.disabled = flag;
    if (padPauseBtn) padPauseBtn.disabled = flag;
  }

  function gameOver() {
    state = 'over';
    clearTimeout(dropTimer);
    dropTimer = null;
    piece = null;
    if (score > best) {
      best = score;
      saveBest();
    }
    syncStats();
    setStatus('游戏结束');
    setPauseDisabled(true);
    setPauseLabel('暂停');
    if (overlayTitle) overlayTitle.textContent = '游戏结束';
    if (overlayDesc) {
      overlayDesc.textContent = '本局得分 ' + score + ' 分 · 消除 ' + lines +
        ' 行 · 最高分 ' + best + ' 分';
    }
    if (overlay) overlay.classList.add('show');
    draw();
  }

  function togglePause() {
    if (state === 'over') return;
    if (state === 'playing') {
      state = 'paused';
      clearTimeout(dropTimer);
      dropTimer = null;
      setPauseLabel('继续');
      setStatus('已暂停');
    } else if (state === 'paused') {
      state = 'playing';
      setPauseLabel('暂停');
      setStatus('进行中');
      schedule();
    }
  }

  function reset() {
    clearTimeout(dropTimer);
    dropTimer = null;
    board = emptyBoard();
    piece = null;
    bag = [];
    nextType = nextTypeFromBag();
    score = 0;
    level = 1;
    lines = 0;
    state = 'playing';
    setPauseDisabled(false);
    setPauseLabel('暂停');
    if (overlay) overlay.classList.remove('show');
    setStatus('进行中');
    syncStats();
    spawnNext();
    draw();
    schedule();
  }

  /* ---------- 操作 ---------- */
  function moveH(step) {
    if (state !== 'playing' || !piece) return;
    if (!collides(piece.matrix, piece.x + step, piece.y)) {
      piece.x += step;
      draw();
    }
  }

  function rotatePiece() {
    if (state !== 'playing' || !piece) return;
    var rotated = rotateMatrix(piece.matrix);
    var kicks = [0, -1, 1, -2, 2];
    var i;
    for (i = 0; i < kicks.length; i += 1) {
      if (!collides(rotated, piece.x + kicks[i], piece.y)) {
        piece.matrix = rotated;
        piece.x += kicks[i];
        draw();
        return;
      }
    }
  }

  function softDrop() {
    if (state !== 'playing' || !piece) return;
    if (!collides(piece.matrix, piece.x, piece.y + 1)) {
      piece.y += 1;
      draw();
    } else {
      lockPiece();
    }
  }

  function hardDrop() {
    if (state !== 'playing' || !piece) return;
    while (!collides(piece.matrix, piece.x, piece.y + 1)) {
      piece.y += 1;
    }
    lockPiece();
  }

  function bindPress(button, action) {
    if (!button) return;
    if (window.PointerEvent) {
      button.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        action();
      });
      button.addEventListener('click', function (e) {
        if (e.detail === 0) action();
      });
    } else {
      button.addEventListener('click', function () {
        action();
      });
    }
  }

  /* ---------- 棋盘手势：滑动左右、点击旋转、下滑软降、长按落底 ---------- */
  var gesture = null;
  var GESTURE_TAP_LIMIT = 10;
  var GESTURE_STEP_X = 20;
  var GESTURE_STEP_Y = 18;
  var GESTURE_LONG_MS = 400;

  function clearGesture() {
    if (gesture && gesture.timer) {
      clearTimeout(gesture.timer);
    }
    gesture = null;
  }

  function startGesture(e) {
    if (state !== 'playing' || !piece) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (gesture) return;
    gesture = {
      id: e.pointerId,
      lastX: e.clientX,
      lastY: e.clientY,
      totalX: 0,
      totalY: 0,
      axis: '',
      moved: false,
      longFired: false,
      timer: null
    };
    gesture.timer = setTimeout(function () {
      if (!gesture || gesture.moved || gesture.longFired) return;
      gesture.longFired = true;
      hardDrop();
    }, GESTURE_LONG_MS);
    try {
      boardCanvas.setPointerCapture(e.pointerId);
    } catch (err) {}
  }

  function moveGesture(e) {
    if (!gesture || gesture.id !== e.pointerId || gesture.longFired) return;
    var dx = e.clientX - gesture.lastX;
    var dy = e.clientY - gesture.lastY;
    gesture.lastX = e.clientX;
    gesture.lastY = e.clientY;
    gesture.totalX += dx;
    gesture.totalY += dy;

    if (!gesture.moved &&
      (Math.abs(gesture.totalX) > GESTURE_TAP_LIMIT || Math.abs(gesture.totalY) > GESTURE_TAP_LIMIT)) {
      gesture.moved = true;
      if (gesture.timer) {
        clearTimeout(gesture.timer);
        gesture.timer = null;
      }
    }
    if (!gesture.moved) return;

    if (!gesture.axis) {
      gesture.axis = Math.abs(gesture.totalX) >= Math.abs(gesture.totalY) ? 'x' : 'y';
    }

    var activePiece = piece;
    if (gesture.axis === 'x') {
      while (Math.abs(gesture.totalX) >= GESTURE_STEP_X && piece === activePiece) {
        var dir = gesture.totalX > 0 ? 1 : -1;
        moveH(dir);
        gesture.totalX -= dir * GESTURE_STEP_X;
      }
    } else {
      while (gesture.totalY >= GESTURE_STEP_Y && piece === activePiece) {
        softDrop();
        gesture.totalY -= GESTURE_STEP_Y;
      }
      if (gesture.totalY < 0) gesture.totalY = 0;
    }

    if (e.cancelable) e.preventDefault();
  }

  function endGesture(e) {
    if (!gesture || gesture.id !== e.pointerId) return;
    var finished = gesture;
    gesture = null;
    if (finished.timer) clearTimeout(finished.timer);
    if (finished.longFired) return;
    if (!finished.moved) rotatePiece();
  }

  if (window.PointerEvent && boardCanvas) {
    boardCanvas.addEventListener('pointerdown', startGesture);
    boardCanvas.addEventListener('pointermove', moveGesture, { passive: false });
    boardCanvas.addEventListener('pointerup', endGesture);
    boardCanvas.addEventListener('pointercancel', clearGesture);
    document.addEventListener('pointerup', function (e) {
      if (gesture && gesture.id === e.pointerId) endGesture(e);
    });
    document.addEventListener('pointercancel', function (e) {
      if (gesture && gesture.id === e.pointerId) clearGesture();
    });
  }

  document.addEventListener('keydown', function (e) {
    var key = e.key;
    if (key === 'ArrowLeft') {
      e.preventDefault();
      moveH(-1);
    } else if (key === 'ArrowRight') {
      e.preventDefault();
      moveH(1);
    } else if (key === 'ArrowUp' || key === 'x' || key === 'X') {
      e.preventDefault();
      rotatePiece();
    } else if (key === 'ArrowDown') {
      e.preventDefault();
      softDrop();
    } else if (key === ' ' || key === 'Spacebar') {
      e.preventDefault();
      hardDrop();
    } else if (key === 'p' || key === 'P') {
      e.preventDefault();
      togglePause();
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state === 'playing') togglePause();
  });

  var resizeTimer = null;
  function handleResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      resizeTimer = null;
      setupCanvases();
      draw();
      drawNext();
    }, 120);
  }
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', handleResize);

  bindPress(leftBtn, function () { moveH(-1); });
  bindPress(rightBtn, function () { moveH(1); });
  bindPress(rotateBtn, rotatePiece);
  bindPress(downBtn, softDrop);
  bindPress(dropBtn, hardDrop);

  function bindPause(button) {
    if (!button) return;
    button.addEventListener('click', function () {
      togglePause();
    });
  }

  bindPause(pauseBtn);
  bindPause(padPauseBtn);
  if (restartBtn) {
    restartBtn.addEventListener('click', function () {
      reset();
      toast('已重新开始');
    });
  }
  if (overlayRestart) {
    overlayRestart.addEventListener('click', function () {
      reset();
      toast('已重新开始');
    });
  }

  /* ---------- 启动 ---------- */
  setupCanvases();
  best = loadBest();
  syncStats();
  reset();
})();
