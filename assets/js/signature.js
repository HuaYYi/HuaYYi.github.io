/* ============================================================
   signature.js —— 电子签名
   固定 1000 × 400 逻辑画布，按 devicePixelRatio 渲染，
   支持黑色/蓝色墨迹、笔迹粗细、撤销、清空，
   导出透明或白底 PNG，可自动裁剪空白边距。
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var W = 1000;
  var H = 400;
  var PAD = 18;

  var canvas = $('sg-canvas');
  var hint = $('sg-hint');
  var statusEl = $('sg-status');
  var widthInput = $('sg-width');
  var widthValue = $('sg-width-value');
  var swatchBox = $('sg-swatches');
  var undoBtn = $('sg-undo');
  var clearBtn = $('sg-clear');
  var exportBtn = $('sg-export');
  var bgCheck = $('sg-bg');
  var trimCheck = $('sg-trim');

  var ctx = canvas.getContext('2d');

  var state = {
    color: '#111827',
    width: 6,
    strokes: [],
    current: null,
    drawing: false,
    pointerId: null,
    dpr: 1
  };

  function setupCanvas() {
    var dpr = window.devicePixelRatio || 1;
    state.dpr = dpr;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    render();
  }

  function paintStroke(target, stroke) {
    var points = stroke.points;
    if (!points || !points.length) return;

    target.globalCompositeOperation = 'source-over';
    target.strokeStyle = stroke.color;
    target.fillStyle = stroke.color;
    target.lineWidth = stroke.width;
    target.lineCap = 'round';
    target.lineJoin = 'round';

    if (points.length === 1) {
      target.beginPath();
      target.arc(points[0].x, points[0].y, stroke.width / 2, 0, Math.PI * 2);
      target.fill();
      return;
    }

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

  function render() {
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < state.strokes.length; i += 1) {
      paintStroke(ctx, state.strokes[i]);
    }
    if (state.current) paintStroke(ctx, state.current);
    updateStatus();
  }

  function updateStatus() {
    var count = state.strokes.length;
    hint.classList.toggle('hidden', count > 0 || !!state.current);
    statusEl.textContent = count + ' 笔';
    undoBtn.disabled = count === 0;
  }

  /* ---------- 指针绘制 ---------- */
  function pointFromEvent(e) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (W / rect.width),
      y: (e.clientY - rect.top) * (H / rect.height)
    };
  }

  function clampPoint(p) {
    p.x = Math.max(0, Math.min(W, p.x));
    p.y = Math.max(0, Math.min(H, p.y));
    return p;
  }

  function addPoint(e) {
    if (!state.current) return;
    var p = clampPoint(pointFromEvent(e));
    var points = state.current.points;
    var last = points[points.length - 1];
    if (last) {
      var dx = p.x - last.x;
      var dy = p.y - last.y;
      if (dx * dx + dy * dy < 1) return;
    }
    points.push(p);
    render();
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    state.drawing = true;
    state.pointerId = e.pointerId;
    state.current = {
      color: state.color,
      width: state.width,
      points: [clampPoint(pointFromEvent(e))]
    };
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    render();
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
  function setColor(color) {
    state.color = color;
    var swatches = swatchBox.querySelectorAll('.sg-swatch');
    for (var i = 0; i < swatches.length; i += 1) {
      swatches[i].classList.toggle('active', swatches[i].getAttribute('data-color') === color);
    }
  }

  function undo() {
    if (!state.strokes.length) return;
    state.strokes.pop();
    render();
  }

  function clearAll() {
    if (!state.strokes.length) {
      UI.toast('还没有签名');
      return;
    }
    if (!window.confirm('确定清空签名吗？')) return;
    state.strokes = [];
    state.current = null;
    render();
    UI.toast('已清空签名');
  }

  /* 导出用的离屏画布：按逻辑尺寸重绘，不依赖屏幕 dpr */
  function drawStrokes(sourceCtx) {
    for (var i = 0; i < state.strokes.length; i += 1) {
      paintStroke(sourceCtx, state.strokes[i]);
    }
  }

  function inkBounds(sourceCtx) {
    var data = sourceCtx.getImageData(0, 0, W, H).data;
    var minX = W;
    var minY = H;
    var maxX = -1;
    var maxY = -1;
    for (var y = 0; y < H; y += 1) {
      var row = y * W * 4;
      for (var x = 0; x < W; x += 1) {
        if (data[row + x * 4 + 3] > 8) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return null;
    return {
      x: Math.max(0, minX - PAD),
      y: Math.max(0, minY - PAD),
      w: Math.min(W, maxX + PAD + 1) - Math.max(0, minX - PAD),
      h: Math.min(H, maxY + PAD + 1) - Math.max(0, minY - PAD)
    };
  }

  function exportPng() {
    if (!state.strokes.length) {
      UI.toast('请先手写签名');
      return;
    }

    var source = document.createElement('canvas');
    source.width = W;
    source.height = H;
    var sourceCtx = source.getContext('2d');
    drawStrokes(sourceCtx);

    var box = { x: 0, y: 0, w: W, h: H };
    if (trimCheck.checked) {
      var bounds = inkBounds(sourceCtx);
      if (!bounds) {
        UI.toast('请先手写签名');
        return;
      }
      box = bounds;
    }

    var out = document.createElement('canvas');
    out.width = box.w;
    out.height = box.h;
    var outCtx = out.getContext('2d');

    if (bgCheck.checked) {
      outCtx.fillStyle = '#ffffff';
      outCtx.fillRect(0, 0, out.width, out.height);
    }
    outCtx.drawImage(source, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);

    UI.setBusy(exportBtn, true, '导出中…');
    out.toBlob(function (blob) {
      UI.setBusy(exportBtn, false);
      if (!blob) {
        UI.toast('导出失败，请重试');
        return;
      }
      UI.downloadBlob(blob, 'signature-' + Date.now() + '.png');
      UI.toast('签名 PNG 已导出');
    }, 'image/png');
  }

  /* ---------- 事件绑定 ---------- */
  swatchBox.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.sg-swatch') : null;
    if (!btn) return;
    setColor(btn.getAttribute('data-color'));
  });

  widthInput.addEventListener('input', function () {
    state.width = Number(widthInput.value) || 6;
    widthValue.textContent = state.width;
  });

  undoBtn.addEventListener('click', undo);
  clearBtn.addEventListener('click', clearAll);
  exportBtn.addEventListener('click', exportPng);

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', finishStroke);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('pointerleave', function (e) {
    if (state.drawing) finishStroke(e);
  });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  window.addEventListener('resize', function () {
    if ((window.devicePixelRatio || 1) !== state.dpr) setupCanvas();
  });

  setupCanvas();
  setColor(state.color);
  widthValue.textContent = state.width;
})();
