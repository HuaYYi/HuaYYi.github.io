/* ============================================================
   game-snake.js —— 贪吃蛇
   20x20 网格；方向键 / WASD / 画布滑动控制；空格暂停。
   最高分保存在 localStorage。
   ============================================================ */
(function () {
  'use strict';

  var GRID = 20;
  var PX = 600;
  var CELL = PX / GRID;
  var BEST_KEY = 'hy-game-snake-best';
  var BASE_DELAY = 140;
  var MIN_DELAY = 60;
  var SPEED_STEP = 4;
  var FOOD_SCORE = 10;

  var canvas = document.getElementById('sn-canvas');
  var ctx = canvas ? canvas.getContext('2d') : null;
  var scoreEl = document.getElementById('sn-score');
  var bestEl = document.getElementById('sn-best');
  var statusEl = document.getElementById('sn-status');
  var pauseBtn = document.getElementById('sn-pause');
  var restartBtn = document.getElementById('sn-restart');
  var overlay = document.getElementById('sn-overlay');
  var overlayTitle = document.getElementById('sn-overlay-title');
  var overlayDesc = document.getElementById('sn-overlay-desc');
  var overlayRestart = document.getElementById('sn-overlay-restart');
  var toastEl = document.getElementById('toast');

  var snake = [];
  var dir = { x: 1, y: 0 };
  var nextDir = { x: 1, y: 0 };
  var food = null;
  var score = 0;
  var best = 0;
  var delay = BASE_DELAY;
  var running = false;
  var paused = false;
  var over = false;
  var timer = null;
  var touchStart = null;
  var swipeOrigin = null;

  /* ---------- 存取最高分 ---------- */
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
  function setupCanvas() {
    if (!canvas || !ctx) return;
    var dpr = window.devicePixelRatio || 1;
    canvas.width = PX * dpr;
    canvas.height = PX * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function roundRect(x, y, w, h, r) {
    var radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function drawGrid() {
    var i;
    var p;
    ctx.strokeStyle = '#e4eaf5';
    ctx.lineWidth = 1;
    for (i = 1; i < GRID; i += 1) {
      p = i * CELL + 0.5;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, PX);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(PX, p);
      ctx.stroke();
    }
  }

  function drawFood() {
    if (!food) return;
    var cx = food.x * CELL + CELL / 2;
    var cy = food.y * CELL + CELL / 2;
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(cx, cy, CELL * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, .6)';
    ctx.beginPath();
    ctx.arc(cx - CELL * 0.09, cy - CELL * 0.09, CELL * 0.075, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawSnake() {
    var i;
    var seg;
    var pad = 2;
    for (i = snake.length - 1; i >= 0; i -= 1) {
      seg = snake[i];
      roundRect(seg.x * CELL + pad, seg.y * CELL + pad, CELL - pad * 2, CELL - pad * 2, 7);
      ctx.fillStyle = i === 0 ? '#0f5cd0' : '#1d6ff2';
      ctx.fill();
    }
    if (!snake.length) return;

    var head = snake[0];
    var hx = head.x * CELL + CELL / 2;
    var hy = head.y * CELL + CELL / 2;
    var off = CELL * 0.18;
    var r = CELL * 0.085;
    var e1x;
    var e1y;
    var e2x;
    var e2y;
    if (dir.x !== 0) {
      e1x = hx + dir.x * CELL * 0.15;
      e2x = e1x;
      e1y = hy - off;
      e2y = hy + off;
    } else {
      e1y = hy + dir.y * CELL * 0.15;
      e2y = e1y;
      e1x = hx - off;
      e2x = hx + off;
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(e1x, e1y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(e2x, e2y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, PX, PX);
    ctx.fillStyle = '#f4f7fd';
    ctx.fillRect(0, 0, PX, PX);
    drawGrid();
    drawFood();
    drawSnake();
  }

  /* ---------- 游戏状态 ---------- */
  function syncStats() {
    if (scoreEl) scoreEl.textContent = String(score);
    if (bestEl) bestEl.textContent = String(best);
  }

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text;
  }

  function placeFood() {
    var free = [];
    var x;
    var y;
    var i;
    var occupied;
    for (y = 0; y < GRID; y += 1) {
      for (x = 0; x < GRID; x += 1) {
        occupied = false;
        for (i = 0; i < snake.length; i += 1) {
          if (snake[i].x === x && snake[i].y === y) {
            occupied = true;
            break;
          }
        }
        if (!occupied) free.push({ x: x, y: y });
      }
    }
    food = free.length ? free[Math.floor(Math.random() * free.length)] : null;
  }

  function schedule() {
    clearTimeout(timer);
    timer = null;
    if (!running || paused || over) return;
    timer = setTimeout(loop, delay);
  }

  function loop() {
    timer = null;
    if (!running || paused || over) return;
    step();
    if (running && !paused && !over) schedule();
  }

  function step() {
    dir = nextDir;
    var head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

    if (head.x < 0 || head.x >= GRID || head.y < 0 || head.y >= GRID) {
      gameOver();
      return;
    }

    var eating = !!(food && head.x === food.x && head.y === food.y);
    var limit = eating ? snake.length : snake.length - 1;
    var i;
    for (i = 0; i < limit; i += 1) {
      if (snake[i].x === head.x && snake[i].y === head.y) {
        gameOver();
        return;
      }
    }

    snake.unshift(head);
    if (eating) {
      score += FOOD_SCORE;
      if (score > best) {
        best = score;
        saveBest();
      }
      if (delay > MIN_DELAY) {
        delay = Math.max(MIN_DELAY, delay - SPEED_STEP);
      }
      placeFood();
      syncStats();
    } else {
      snake.pop();
    }
    draw();
  }

  function gameOver() {
    running = false;
    over = true;
    paused = false;
    clearTimeout(timer);
    timer = null;
    if (score > best) {
      best = score;
      saveBest();
    }
    syncStats();
    setStatus('游戏结束');
    if (pauseBtn) {
      pauseBtn.disabled = true;
      pauseBtn.textContent = '暂停';
    }
    if (overlayTitle) overlayTitle.textContent = '游戏结束';
    if (overlayDesc) {
      overlayDesc.textContent = '本局得分 ' + score + ' 分 · 最高分 ' + best + ' 分';
    }
    if (overlay) overlay.classList.add('show');
  }

  function reset() {
    clearTimeout(timer);
    timer = null;
    snake = [
      { x: 9, y: 10 },
      { x: 8, y: 10 },
      { x: 7, y: 10 }
    ];
    dir = { x: 1, y: 0 };
    nextDir = { x: 1, y: 0 };
    food = null;
    score = 0;
    delay = BASE_DELAY;
    running = true;
    paused = false;
    over = false;
    touchStart = null;
    swipeOrigin = null;
    placeFood();
    if (pauseBtn) {
      pauseBtn.disabled = false;
      pauseBtn.textContent = '暂停';
    }
    if (overlay) overlay.classList.remove('show');
    syncStats();
    setStatus('游戏进行中');
    draw();
    schedule();
  }

  function togglePause() {
    if (!running || over) return;
    if (paused) {
      paused = false;
      if (pauseBtn) pauseBtn.textContent = '暂停';
      setStatus('游戏进行中');
      schedule();
    } else {
      paused = true;
      clearTimeout(timer);
      timer = null;
      if (pauseBtn) pauseBtn.textContent = '继续';
      setStatus('已暂停');
    }
  }

  /* ---------- 输入 ---------- */
  function setDirection(x, y) {
    if (over || paused) return;
    if (x === -dir.x && y === -dir.y) return;
    if (x === dir.x && y === dir.y) return;
    nextDir = { x: x, y: y };
  }

  function keyToDir(key) {
    if (key === 'ArrowUp' || key === 'w' || key === 'W') return { x: 0, y: -1 };
    if (key === 'ArrowDown' || key === 's' || key === 'S') return { x: 0, y: 1 };
    if (key === 'ArrowLeft' || key === 'a' || key === 'A') return { x: -1, y: 0 };
    if (key === 'ArrowRight' || key === 'd' || key === 'D') return { x: 1, y: 0 };
    return null;
  }

  document.addEventListener('keydown', function (e) {
    var key = e.key;
    if (key === ' ' || key === 'Spacebar') {
      e.preventDefault();
      togglePause();
      return;
    }
    var d = keyToDir(key);
    if (!d) return;
    e.preventDefault();
    setDirection(d.x, d.y);
  });

  if (canvas && window.PointerEvent) {
    var SWIPE_LIMIT = 16;

    canvas.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      swipeOrigin = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (err) {}
    });

    canvas.addEventListener('pointermove', function (e) {
      if (!swipeOrigin || swipeOrigin.id !== e.pointerId) return;
      var dx = e.clientX - swipeOrigin.x;
      var dy = e.clientY - swipeOrigin.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_LIMIT) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        setDirection(dx > 0 ? 1 : -1, 0);
      } else {
        setDirection(0, dy > 0 ? 1 : -1);
      }
      swipeOrigin.x = e.clientX;
      swipeOrigin.y = e.clientY;
      if (e.cancelable) e.preventDefault();
    }, { passive: false });

    var endSwipe = function (e) {
      if (swipeOrigin && swipeOrigin.id === e.pointerId) swipeOrigin = null;
    };

    canvas.addEventListener('pointerup', endSwipe);
    canvas.addEventListener('pointercancel', endSwipe);
    document.addEventListener('pointerup', endSwipe);
  } else if (canvas) {
    canvas.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      var t = e.touches[0];
      touchStart = { x: t.clientX, y: t.clientY };
    }, { passive: true });

    canvas.addEventListener('touchmove', function (e) {
      if (!touchStart || e.touches.length !== 1) return;
      var t = e.touches[0];
      var dx = t.clientX - touchStart.x;
      var dy = t.clientY - touchStart.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 16) {
        if (e.cancelable) e.preventDefault();
        return;
      }
      if (Math.abs(dx) > Math.abs(dy)) {
        setDirection(dx > 0 ? 1 : -1, 0);
      } else {
        setDirection(0, dy > 0 ? 1 : -1);
      }
      touchStart = { x: t.clientX, y: t.clientY };
      if (e.cancelable) e.preventDefault();
    }, { passive: false });

    canvas.addEventListener('touchend', function () {
      touchStart = null;
    }, { passive: true });

    canvas.addEventListener('touchcancel', function () {
      touchStart = null;
    }, { passive: true });
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && running && !paused && !over) togglePause();
  });

  var resizeTimer = null;
  function handleResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      resizeTimer = null;
      setupCanvas();
      draw();
    }, 120);
  }
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', handleResize);

  if (pauseBtn) {
    pauseBtn.addEventListener('click', function () {
      togglePause();
    });
  }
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
  setupCanvas();
  best = loadBest();
  syncStats();
  reset();
})();
