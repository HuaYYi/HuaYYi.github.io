/* ============================================================
   game-2048.js —— 2048 小游戏
   4x4 网格、方向键 / WASD / 滑动操作、分数与最高分持久化。
   ============================================================ */
(function () {
  'use strict';

  var STORAGE_KEY = 'hy-game-2048-best';
  var SIZE = 4;
  var SWIPE_MIN = 24;

  var boardEl = document.getElementById('g2048-board');
  var scoreEl = document.getElementById('g2048-score');
  var bestEl = document.getElementById('g2048-best');
  var restartBtn = document.getElementById('g2048-restart');
  var overlayEl = document.getElementById('g2048-overlay');
  var overlayTextEl = document.getElementById('g2048-overlay-text');
  var overlayBtn = document.getElementById('g2048-overlay-btn');
  var statusEl = document.getElementById('g2048-status');

  var grid = [];
  var score = 0;
  var best = loadBest();
  var over = false;
  var won = false;
  var touchStartX = 0;
  var touchStartY = 0;
  var touching = false;

  function loadBest() {
    var value = 0;
    try {
      value = parseInt(localStorage.getItem(STORAGE_KEY), 10);
    } catch (err) {}
    if (!isFinite(value) || value < 0) value = 0;
    return value;
  }

  function saveBest(value) {
    try {
      localStorage.setItem(STORAGE_KEY, String(value));
    } catch (err) {}
  }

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

  function tileClass(value) {
    var cls = 'g2048-tile';
    if (value <= 2048) cls += ' g2048-tile-' + value;
    else cls += ' g2048-tile-super';
    if (value >= 1024) cls += ' g2048-tile-small';
    return cls;
  }

  function render() {
    var html = '';
    var i;
    var value;
    for (i = 0; i < SIZE * SIZE; i += 1) {
      value = grid[i];
      html += '<div class="g2048-cell">';
      if (value) {
        html += '<div class="' + tileClass(value) + '">' + value + '</div>';
      }
      html += '</div>';
    }
    boardEl.innerHTML = html;
    scoreEl.textContent = String(score);
    bestEl.textContent = String(best);
  }

  function updateStatus() {
    statusEl.classList.remove('win');
    if (over) {
      statusEl.textContent = '无法继续移动，游戏结束，得分 ' + score;
      return;
    }
    if (won) {
      statusEl.classList.add('win');
      statusEl.textContent = '已合成 2048，可以继续挑战更大数字';
      return;
    }
    statusEl.textContent = '用方向键、WASD 或滑动开始游戏';
  }

  function emptyIndexes() {
    var list = [];
    var i;
    for (i = 0; i < SIZE * SIZE; i += 1) {
      if (!grid[i]) list.push(i);
    }
    return list;
  }

  function addRandomTile() {
    var empty = emptyIndexes();
    if (!empty.length) return;
    var index = empty[Math.floor(Math.random() * empty.length)];
    grid[index] = Math.random() < 0.9 ? 2 : 4;
  }

  function slideLine(line) {
    var values = [];
    var i;
    for (i = 0; i < line.length; i += 1) {
      if (line[i]) values.push(line[i]);
    }

    var output = [];
    var gained = 0;
    for (i = 0; i < values.length; i += 1) {
      if (i + 1 < values.length && values[i] === values[i + 1]) {
        output.push(values[i] * 2);
        gained += values[i] * 2;
        i += 1;
      } else {
        output.push(values[i]);
      }
    }
    while (output.length < line.length) output.push(0);

    var moved = gained > 0;
    if (!moved) {
      for (i = 0; i < line.length; i += 1) {
        if (line[i] !== output[i]) {
          moved = true;
          break;
        }
      }
    }
    return { line: output, gained: gained, moved: moved };
  }

  function move(dir) {
    if (over) return;

    var moved = false;
    var gained = 0;
    var newWin = false;
    var i;
    var j;
    var line;
    var result;

    if (dir === 'left' || dir === 'right') {
      for (i = 0; i < SIZE; i += 1) {
        line = [];
        for (j = 0; j < SIZE; j += 1) line.push(grid[i * SIZE + j]);
        if (dir === 'right') line.reverse();
        result = slideLine(line);
        if (dir === 'right') result.line.reverse();
        moved = moved || result.moved;
        gained += result.gained;
        for (j = 0; j < SIZE; j += 1) grid[i * SIZE + j] = result.line[j];
      }
    } else {
      for (j = 0; j < SIZE; j += 1) {
        line = [];
        for (i = 0; i < SIZE; i += 1) line.push(grid[i * SIZE + j]);
        if (dir === 'down') line.reverse();
        result = slideLine(line);
        if (dir === 'down') result.line.reverse();
        moved = moved || result.moved;
        gained += result.gained;
        for (i = 0; i < SIZE; i += 1) grid[i * SIZE + j] = result.line[i];
      }
    }

    if (!moved) return;

    score += gained;
    if (score > best) {
      best = score;
      saveBest(best);
    }

    addRandomTile();
    newWin = checkWin();
    checkGameOver();
    render();
    updateStatus();

    if (newWin && !over) showToast('已合成 2048，可以继续挑战');
  }

  function checkWin() {
    if (won) return false;
    var i;
    for (i = 0; i < SIZE * SIZE; i += 1) {
      if (grid[i] >= 2048) {
        won = true;
        return true;
      }
    }
    return false;
  }

  function canMove() {
    var i;
    var r;
    var c;
    for (i = 0; i < SIZE * SIZE; i += 1) {
      if (!grid[i]) return true;
    }
    for (r = 0; r < SIZE; r += 1) {
      for (c = 0; c < SIZE; c += 1) {
        var value = grid[r * SIZE + c];
        if (c + 1 < SIZE && grid[r * SIZE + c + 1] === value) return true;
        if (r + 1 < SIZE && grid[(r + 1) * SIZE + c] === value) return true;
      }
    }
    return false;
  }

  function checkGameOver() {
    if (canMove()) return;
    over = true;
    overlayTextEl.textContent = '游戏结束';
    overlayEl.classList.remove('hidden');
  }

  function newGame() {
    grid = [];
    var i;
    for (i = 0; i < SIZE * SIZE; i += 1) grid.push(0);
    score = 0;
    over = false;
    won = false;
    overlayEl.classList.add('hidden');
    addRandomTile();
    addRandomTile();
    render();
    updateStatus();
  }

  function directionFromKey(key) {
    if (key === 'ArrowLeft' || key === 'a' || key === 'A') return 'left';
    if (key === 'ArrowRight' || key === 'd' || key === 'D') return 'right';
    if (key === 'ArrowUp' || key === 'w' || key === 'W') return 'up';
    if (key === 'ArrowDown' || key === 's' || key === 'S') return 'down';
    return '';
  }

  document.addEventListener('keydown', function (e) {
    var dir = directionFromKey(e.key);
    if (!dir) return;
    e.preventDefault();
    move(dir);
  });

  boardEl.addEventListener('touchstart', function (e) {
    if (e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    touching = true;
  }, { passive: true });

  boardEl.addEventListener('touchmove', function (e) {
    if (touching) e.preventDefault();
  }, { passive: false });

  boardEl.addEventListener('touchend', function (e) {
    if (!touching) return;
    touching = false;
    var touch = e.changedTouches[0];
    if (!touch) return;
    var dx = touch.clientX - touchStartX;
    var dy = touch.clientY - touchStartY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_MIN) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      move(dx > 0 ? 'right' : 'left');
    } else {
      move(dy > 0 ? 'down' : 'up');
    }
  });

  boardEl.addEventListener('touchcancel', function () {
    touching = false;
  });

  restartBtn.addEventListener('click', newGame);
  overlayBtn.addEventListener('click', newGame);

  newGame();
})();
