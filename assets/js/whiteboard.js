/* ============================================================
   whiteboard.js —— 在线白板
   固定 1600 × 1000 逻辑画布，按 devicePixelRatio 渲染，
   支持画笔、橡皮擦、撤销/重做、网格、深色背景与导出 PNG。
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var W = 1600;
  var H = 1000;
  var GRID = 50;
  var COLORS = {
    light: '#ffffff',
    dark: '#171b22',
    gridLight: 'rgba(15, 23, 42, .07)',
    gridDark: 'rgba(255, 255, 255, .08)'
  };

  var canvas = $('wb-canvas');
  var stage = $('wb-stage');
  var hint = $('wb-hint');
  var statusEl = $('wb-status');
  var widthInput = $('wb-width');
  var widthValue = $('wb-width-value');
  var colorInput = $('wb-color');
  var swatchBox = $('wb-swatches');
  var penBtn = $('wb-pen');
  var eraserBtn = $('wb-eraser');
  var undoBtn = $('wb-undo');
  var redoBtn = $('wb-redo');
  var clearBtn = $('wb-clear');
  var gridBtn = $('wb-grid');
  var themeBtn = $('wb-theme');
  var fullscreenBtn = $('wb-fullscreen');
  var panel = $('wb-panel');
  var exportBtn = $('wb-export');

  var ctx = canvas.getContext('2d');
  var inkCanvas = document.createElement('canvas');
  var inkCtx = inkCanvas.getContext('2d');

  var state = {
    tool: 'pen',
    color: '#1f2937',
    width: 4,
    showGrid: true,
    dark: false,
    strokes: [],
    redoStack: [],
    current: null,
    drawing: false,
    pointerId: null,
    rafId: 0,
    dpr: 1
  };

  function setupCanvas() {
    var dpr = window.devicePixelRatio || 1;
    state.dpr = dpr;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    inkCanvas.width = canvas.width;
    inkCanvas.height = canvas.height;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    render();
  }

  function strokeWidth(stroke) {
    return stroke.tool === 'eraser' ? stroke.width * 2 : stroke.width;
  }

  /* 统计「清空」标记之后仍然可见的笔画数 */
  function countStrokes() {
    var count = 0;
    for (var i = 0; i < state.strokes.length; i += 1) {
      if (state.strokes[i].tool === 'clear') count = 0;
      else count += 1;
    }
    return count;
  }

  function paintGrid(target) {
    target.strokeStyle = state.dark ? COLORS.gridDark : COLORS.gridLight;
    target.lineWidth = 1;
    target.beginPath();
    var x, y;
    for (x = GRID; x < W; x += GRID) {
      target.moveTo(x + 0.5, 0);
      target.lineTo(x + 0.5, H);
    }
    for (y = GRID; y < H; y += GRID) {
      target.moveTo(0, y + 0.5);
      target.lineTo(W, y + 0.5);
    }
    target.stroke();
  }

  function paintStroke(target, stroke) {
    var points = stroke.points;
    if (!points || !points.length) return;

    target.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
    target.strokeStyle = stroke.color;
    target.fillStyle = stroke.color;
    target.lineWidth = strokeWidth(stroke);
    target.lineCap = 'round';
    target.lineJoin = 'round';

    if (points.length === 1) {
      target.beginPath();
      target.arc(points[0].x, points[0].y, strokeWidth(stroke) / 2, 0, Math.PI * 2);
      target.fill();
    } else {
      target.beginPath();
      target.moveTo(points[0].x, points[0].y);
      for (var i = 1; i < points.length; i += 1) {
        var prev = points[i - 1];
        var cur = points[i];
        var mx = (prev.x + cur.x) / 2;
        var my = (prev.y + cur.y) / 2;
        target.quadraticCurveTo(prev.x, prev.y, mx, my);
      }
      target.lineTo(points[points.length - 1].x, points[points.length - 1].y);
      target.stroke();
    }
    target.globalCompositeOperation = 'source-over';
  }

  /* 背景与网格 */
  function paintBackground(target) {
    target.save();
    target.globalCompositeOperation = 'source-over';
    target.fillStyle = state.dark ? COLORS.dark : COLORS.light;
    target.fillRect(0, 0, W, H);
    if (state.showGrid) paintGrid(target);
    target.restore();
  }

  /* 笔迹画在透明图层上，橡皮擦用 destination-out 才能真正擦除，
     深色背景下也不会留下白块 */
  function paintInk(target, targetCanvas, scale, includeCurrent) {
    var pixelW = Math.round(W * scale);
    var pixelH = Math.round(H * scale);
    if (targetCanvas.width !== pixelW) targetCanvas.width = pixelW;
    if (targetCanvas.height !== pixelH) targetCanvas.height = pixelH;

    target.save();
    target.setTransform(scale, 0, 0, scale, 0, 0);
    target.clearRect(0, 0, W, H);
    for (var i = 0; i < state.strokes.length; i += 1) {
      if (state.strokes[i].tool === 'clear') {
        target.globalCompositeOperation = 'source-over';
        target.clearRect(0, 0, W, H);
      } else {
        paintStroke(target, state.strokes[i]);
      }
    }
    if (includeCurrent && state.current) paintStroke(target, state.current);
    target.restore();
  }

  function render() {
    state.rafId = 0;
    paintBackground(ctx);
    paintInk(inkCtx, inkCanvas, state.dpr, true);
    ctx.drawImage(inkCanvas, 0, 0, W, H);
    updateHint();
    updateButtons();
  }

  function scheduleRender() {
    if (state.rafId) return;
    state.rafId = window.requestAnimationFrame(render);
  }

  function updateHint() {
    var count = countStrokes();
    var empty = count === 0 && !state.current;
    hint.classList.toggle('hidden', !empty);
    statusEl.textContent = count + ' 笔';
  }

  function updateButtons() {
    undoBtn.disabled = state.strokes.length === 0;
    redoBtn.disabled = state.redoStack.length === 0;
  }

  /* ---------- 指针绘制 ---------- */
  function pointFromEvent(e) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (W / rect.width),
      y: (e.clientY - rect.top) * (H / rect.height)
    };
  }

  function addPoint(e) {
    if (!state.current) return;
    var p = pointFromEvent(e);
    p.x = Math.max(0, Math.min(W, p.x));
    p.y = Math.max(0, Math.min(H, p.y));
    var points = state.current.points;
    var last = points[points.length - 1];
    if (last) {
      var dx = p.x - last.x;
      var dy = p.y - last.y;
      if (dx * dx + dy * dy < 1) return;
    }
    points.push(p);
    scheduleRender();
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    state.drawing = true;
    state.pointerId = e.pointerId;
    state.current = {
      tool: state.tool,
      color: state.color,
      width: state.width,
      points: [pointFromEvent(e)]
    };
    state.current.points[0].x = Math.max(0, Math.min(W, state.current.points[0].x));
    state.current.points[0].y = Math.max(0, Math.min(H, state.current.points[0].y));
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    scheduleRender();
  }

  function onPointerMove(e) {
    if (!state.drawing || e.pointerId !== state.pointerId) return;
    e.preventDefault();
    if (typeof e.getCoalescedEvents === 'function') {
      var list = e.getCoalescedEvents();
      if (list && list.length) {
        for (var i = 0; i < list.length; i += 1) addPoint(list[i]);
        return;
      }
    }
    addPoint(e);
  }

  function finishStroke(e) {
    if (!state.drawing) return;
    state.drawing = false;
    state.pointerId = null;
    if (state.current) {
      state.strokes.push(state.current);
      state.current = null;
      state.redoStack = [];
    }
    if (e && typeof e.pointerId === 'number') {
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
    }
    render();
  }

  function onPointerCancel(e) {
    state.drawing = false;
    state.pointerId = null;
    state.current = null;
    if (e && typeof e.pointerId === 'number') {
      try { canvas.releasePointerCapture(e.pointerId); } catch (err) {}
    }
    render();
  }

  /* ---------- 工具栏 ---------- */
  function setTool(tool) {
    state.tool = tool;
    penBtn.classList.toggle('active', tool === 'pen');
    eraserBtn.classList.toggle('active', tool === 'eraser');
  }

  function setColor(color) {
    state.color = color;
    colorInput.value = color;
    var swatches = swatchBox.querySelectorAll('.wb-swatch');
    for (var i = 0; i < swatches.length; i += 1) {
      swatches[i].classList.toggle('active', swatches[i].getAttribute('data-color') === color);
    }
  }

  function undo() {
    if (!state.strokes.length) return;
    state.redoStack.push(state.strokes.pop());
    render();
  }

  function redo() {
    if (!state.redoStack.length) return;
    state.strokes.push(state.redoStack.pop());
    render();
  }

  function clearAll() {
    if (countStrokes() === 0) {
      UI.toast('画布已经是空的');
      return;
    }
    if (!window.confirm('确定清空画布吗？清空后仍可用「撤销」恢复。')) return;
    state.strokes.push({ tool: 'clear', points: [] });
    state.redoStack = [];
    render();
    UI.toast('已清空画布');
  }

  function toggleGrid() {
    state.showGrid = !state.showGrid;
    gridBtn.classList.toggle('active', state.showGrid);
    gridBtn.setAttribute('aria-pressed', state.showGrid ? 'true' : 'false');
    render();
  }

  function toggleTheme() {
    state.dark = !state.dark;
    stage.classList.toggle('is-dark', state.dark);
    themeBtn.classList.toggle('active', state.dark);
    themeBtn.setAttribute('aria-pressed', state.dark ? 'true' : 'false');
    themeBtn.lastChild.textContent = state.dark ? '浅色背景' : '深色背景';
    render();
  }

  function exportBackgroundMode() {
    var checked = panel.querySelector('input[name="wb-export-bg"]:checked');
    return checked ? checked.value : 'canvas';
  }

  function exportPng() {
    if (countStrokes() === 0) {
      UI.toast('画布还是空的，先画几笔吧');
      return;
    }
    var scale = 2;
    var bgMode = exportBackgroundMode();
    var out = document.createElement('canvas');
    out.width = W * scale;
    out.height = H * scale;
    var octx = out.getContext('2d');
    octx.setTransform(scale, 0, 0, scale, 0, 0);

    if (bgMode === 'canvas') {
      paintBackground(octx);
    } else if (bgMode === 'white') {
      octx.fillStyle = '#ffffff';
      octx.fillRect(0, 0, W, H);
    }
    /* transparent: 不铺背景、不画网格，只保留笔迹 */

    var exportInk = document.createElement('canvas');
    var exportInkCtx = exportInk.getContext('2d');
    paintInk(exportInkCtx, exportInk, scale, false);
    octx.drawImage(exportInk, 0, 0, W, H);

    UI.setBusy(exportBtn, true, '导出中…');
    out.toBlob(function (blob) {
      UI.setBusy(exportBtn, false);
      if (!blob) {
        UI.toast('导出失败，请重试');
        return;
      }
      UI.downloadBlob(blob, 'whiteboard-' + Date.now() + '.png');
      UI.toast('PNG 已导出');
    }, 'image/png');
  }

  /* ---------- 事件绑定 ---------- */
  swatchBox.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.wb-swatch') : null;
    if (!btn) return;
    setColor(btn.getAttribute('data-color'));
    setTool('pen');
  });

  colorInput.addEventListener('input', function () {
    setColor(colorInput.value);
    setTool('pen');
  });

  widthInput.addEventListener('input', function () {
    state.width = Number(widthInput.value) || 1;
    widthValue.textContent = state.width;
  });

  penBtn.addEventListener('click', function () { setTool('pen'); });
  eraserBtn.addEventListener('click', function () { setTool('eraser'); });
  undoBtn.addEventListener('click', undo);
  redoBtn.addEventListener('click', redo);
  clearBtn.addEventListener('click', clearAll);
  gridBtn.addEventListener('click', toggleGrid);
  themeBtn.addEventListener('click', toggleTheme);
  exportBtn.addEventListener('click', exportPng);
  UI.bindFullscreen(fullscreenBtn, panel);

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', finishStroke);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointerleave', function (e) {
    if (state.drawing) finishStroke(e);
  });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  document.addEventListener('keydown', function (e) {
    if (!(e.ctrlKey || e.metaKey)) return;
    var key = String(e.key || '').toLowerCase();
    if (key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (key === 'y' || (key === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
  });

  window.addEventListener('resize', function () {
    if ((window.devicePixelRatio || 1) !== state.dpr) setupCanvas();
  });

  setupCanvas();
  setTool('pen');
  setColor(state.color);
  widthValue.textContent = state.width;
})();
