/* ============================================================
   collage.js —— 模板拼图，本地渲染并导出 PNG / JPG
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var MAX_IMAGES = 12;
  var MAX_SCALE = 6;
  var RATIOS = {
    '1:1': 1,
    '4:5': 4 / 5,
    '3:4': 3 / 4,
    '9:16': 9 / 16,
    '16:9': 16 / 9
  };

  /* ---------- 模板定义（矩形均为 0..1 空间） ---------- */
  function rect(x, y, w, h) {
    return { x: x, y: y, w: w, h: h };
  }

  function grid(rows, cols, x, y, width, height) {
    x = x == null ? 0 : x;
    y = y == null ? 0 : y;
    width = width == null ? 1 : width;
    height = height == null ? 1 : height;
    var out = [];
    for (var row = 0; row < rows; row += 1) {
      for (var col = 0; col < cols; col += 1) {
        out.push(rect(x + col * width / cols, y + row * height / rows, width / cols, height / rows));
      }
    }
    return out;
  }

  var TEMPLATES = [
    { id: 'solo', name: '单图', rects: [rect(0, 0, 1, 1)] },
    { id: 'solo-circle', name: '圆形', mask: 'circle', rects: [rect(0, 0, 1, 1)] },
    { id: 'solo-heart', name: '爱心', mask: 'heart', rects: [rect(0, 0, 1, 1)] },

    { id: 'two-lr', name: '左右', rects: [rect(0, 0, 0.5, 1), rect(0.5, 0, 0.5, 1)] },
    { id: 'two-tb', name: '上下', rects: [rect(0, 0, 1, 0.5), rect(0, 0.5, 1, 0.5)] },
    { id: 'two-narrow', name: '左窄右宽', rects: [rect(0, 0, 0.34, 1), rect(0.34, 0, 0.66, 1)] },
    { id: 'two-big-top', name: '上大下小', rects: [rect(0, 0, 1, 0.66), rect(0, 0.66, 1, 0.34)] },

    { id: 'three-col', name: '三列', rects: grid(1, 3) },
    {
      id: 'three-big-left', name: '左大右二',
      rects: [rect(0, 0, 0.52, 1), rect(0.52, 0, 0.48, 0.5), rect(0.52, 0.5, 0.48, 0.5)]
    },
    {
      id: 'three-big-top', name: '上大下二',
      rects: [rect(0, 0, 1, 0.52), rect(0, 0.52, 0.5, 0.48), rect(0.5, 0.52, 0.5, 0.48)]
    },
    {
      id: 'three-big-right', name: '左二右大',
      rects: [rect(0, 0, 0.48, 0.5), rect(0, 0.5, 0.48, 0.5), rect(0.48, 0, 0.52, 1)]
    },

    { id: 'four-grid', name: '四宫格', rects: grid(2, 2) },
    {
      id: 'four-big-left', name: '左大右三',
      rects: [rect(0, 0, 0.56, 1)].concat(grid(3, 1, 0.56, 0, 0.44, 1))
    },
    {
      id: 'four-big-top', name: '上大下三',
      rects: [rect(0, 0, 1, 0.56)].concat(grid(1, 3, 0, 0.56, 1, 0.44))
    },
    {
      id: 'four-big-bottom', name: '下大三列',
      rects: grid(1, 3, 0, 0, 1, 0.44).concat([rect(0, 0.44, 1, 0.56)])
    },

    {
      id: 'five-mix', name: '上二下三',
      rects: [
        rect(0, 0, 0.5, 0.5), rect(0.5, 0, 0.5, 0.5)
      ].concat(grid(1, 3, 0, 0.5, 1, 0.5))
    },
    {
      id: 'five-big-left', name: '左大右四',
      rects: [rect(0, 0, 0.42, 1)].concat(grid(2, 2, 0.42, 0, 0.58, 1))
    },
    { id: 'five-col', name: '五列', rects: grid(1, 5) },
    {
      id: 'five-big-top', name: '上大下四',
      rects: [rect(0, 0, 1, 0.5)].concat(grid(1, 4, 0, 0.5, 1, 0.5))
    },

    { id: 'six-grid', name: '六宫格', rects: grid(2, 3) },
    { id: 'six-col', name: '两列三行', rects: grid(3, 2) },
    {
      id: 'six-mix', name: '交错六格',
      rects: [
        rect(0, 0, 0.4, 1 / 3), rect(0.4, 0, 0.6, 1 / 3),
        rect(0, 1 / 3, 0.6, 1 / 3), rect(0.6, 1 / 3, 0.4, 1 / 3),
        rect(0, 2 / 3, 0.4, 1 / 3), rect(0.4, 2 / 3, 0.6, 1 / 3)
      ]
    },

    {
      id: 'seven-big-left', name: '左大右六',
      rects: [rect(0, 0, 0.45, 1)].concat(grid(3, 2, 0.45, 0, 0.55, 1))
    },
    {
      id: 'seven-big-top', name: '上大下六',
      rects: [rect(0, 0, 1, 0.4)].concat(grid(2, 3, 0, 0.4, 1, 0.6))
    },

    { id: 'eight-grid', name: '八宫格', rects: grid(2, 4) },
    { id: 'eight-col', name: '四行两列', rects: grid(4, 2) },
    {
      id: 'eight-mix', name: '上二下六',
      rects: [rect(0, 0, 0.5, 0.4), rect(0.5, 0, 0.5, 0.4)].concat(grid(2, 3, 0, 0.4, 1, 0.6))
    },
    {
      id: 'eight-side', name: '左二右六',
      rects: [rect(0, 0, 0.4, 0.5), rect(0, 0.5, 0.4, 0.5)].concat(grid(2, 3, 0.4, 0, 0.6, 1))
    },

    { id: 'nine-grid', name: '九宫格', rects: grid(3, 3) },
    {
      id: 'nine-big-left', name: '左大右八',
      rects: [rect(0, 0, 0.34, 1)].concat(grid(2, 4, 0.34, 0, 0.66, 1))
    },
    {
      id: 'nine-big-top', name: '上大下八',
      rects: [rect(0, 0, 1, 0.34)].concat(grid(2, 4, 0, 0.34, 1, 0.66))
    },

    { id: 'twelve-grid', name: '十二宫格', rects: grid(3, 4) },
    { id: 'twelve-col', name: '四行三列', rects: grid(4, 3) },
    { id: 'twelve-wide', name: '六列两行', rects: grid(2, 6) }
  ];

  var state = {
    images: [],
    transforms: [],
    templateId: 'solo',
    templateByCount: {},
    selected: -1,
    hoverSlot: -1,
    dragSource: -1,
    drag: null,
    pendingSlot: -1,
    busy: false,
    view: { w: 0, h: 0, dpr: 1 },
    hitSlots: []
  };

  var i;
  for (i = 0; i < MAX_IMAGES; i += 1) {
    state.images.push(null);
    state.transforms.push({ offsetX: 0, offsetY: 0, scale: 1 });
  }

  /* ---------- DOM ---------- */
  var drop = $('co-drop');
  var input = $('co-file');
  var work = $('co-work');
  var progress = $('co-progress');
  var bar = $('co-bar');
  var pct = $('co-pct');
  var errorBox = $('co-error');
  var ratioEl = $('co-ratio');
  var marginEl = $('co-margin');
  var gapEl = $('co-gap');
  var radiusEl = $('co-radius');
  var bgEl = $('co-bg');
  var widthEl = $('co-width');
  var formatEl = $('co-format');
  var tplList = $('co-tpl-list');
  var tplCount = $('co-tpl-count');
  var tplNote = $('co-tpl-note');
  var previewEl = $('co-preview');
  var canvas = $('co-canvas');
  var fullBtn = $('co-full');
  var addBtn = $('co-add');
  var shuffleBtn = $('co-shuffle');
  var clearBtn = $('co-clear');
  var downloadBtn = $('co-download');
  var strip = $('co-strip');
  var countEl = $('co-count');
  var cellFile = $('co-cell-file');

  /* ---------- 基础工具 ---------- */
  function clamp(value, min, max) {
    return value < min ? min : (value > max ? max : value);
  }

  function clampNumber(value, min, max, fallback) {
    var number = Number(value);
    if (!isFinite(number)) number = fallback;
    return clamp(number, min, max);
  }

  function themeColor(name, fallback) {
    try {
      var value = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return value || fallback;
    } catch (err) {
      return fallback;
    }
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function setProgress(percent) {
    bar.style.width = percent + '%';
    pct.textContent = percent + '%';
  }

  function imageCount() {
    var count = 0;
    for (var index = 0; index < MAX_IMAGES; index += 1) {
      if (state.images[index]) count += 1;
    }
    return count;
  }

  function getTemplateById(id) {
    for (var index = 0; index < TEMPLATES.length; index += 1) {
      if (TEMPLATES[index].id === id) return TEMPLATES[index];
    }
    return null;
  }

  function getTemplate() {
    return getTemplateById(state.templateId) || TEMPLATES[0];
  }

  function slotCount(tpl) {
    return tpl && tpl.rects ? tpl.rects.length : 0;
  }

  function templatesForCount(count) {
    var exact = [];
    var bigger = [];
    var index;
    var slots;
    for (index = 0; index < TEMPLATES.length; index += 1) {
      slots = slotCount(TEMPLATES[index]);
      if (slots === count) exact.push(TEMPLATES[index]);
      else if (slots > count) bigger.push(TEMPLATES[index]);
    }
    if (exact.length) return exact;
    if (!bigger.length) return TEMPLATES.slice(0, 3);
    var minimum = slotCount(bigger[0]);
    for (index = 1; index < bigger.length; index += 1) {
      minimum = Math.min(minimum, slotCount(bigger[index]));
    }
    return bigger.filter(function (tpl) { return slotCount(tpl) === minimum; });
  }

  function currentRatio() {
    return RATIOS[ratioEl.value] || 1;
  }

  function getTransform(index) {
    if (!state.transforms[index]) {
      state.transforms[index] = { offsetX: 0, offsetY: 0, scale: 1 };
    }
    return state.transforms[index];
  }

  function getItem(index) {
    var item = state.images[index];
    return item && item.img ? item : null;
  }

  /* ---------- 路径 ---------- */
  function roundRectPath(ctx, x, y, width, height, radius) {
    var r = Math.min(radius, width / 2, height / 2);
    if (r < 0) r = 0;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  function heartPath(ctx, x, y, width, height) {
    var cx = x + width / 2;
    ctx.beginPath();
    ctx.moveTo(cx, y + height * 0.95);
    ctx.bezierCurveTo(
      x + width * 0.02, y + height * 0.62,
      x + width * 0.02, y + height * 0.08,
      cx, y + height * 0.26
    );
    ctx.bezierCurveTo(
      x + width * 0.98, y + height * 0.08,
      x + width * 0.98, y + height * 0.62,
      cx, y + height * 0.95
    );
    ctx.closePath();
  }

  function ellipsePath(ctx, x, y, width, height) {
    var cx = x + width / 2;
    var cy = y + height / 2;
    if (ctx.ellipse) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(0.01, width / 2), Math.max(0.01, height / 2), 0, 0, Math.PI * 2);
      return;
    }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(Math.max(0.01, width / 2), Math.max(0.01, height / 2));
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.restore();
  }

  function slotPath(ctx, slot, radius, mask) {
    if (mask === 'circle') {
      ellipsePath(ctx, slot.x, slot.y, slot.w, slot.h);
    } else if (mask === 'heart') {
      heartPath(ctx, slot.x, slot.y, slot.w, slot.h);
    } else {
      roundRectPath(ctx, slot.x, slot.y, slot.w, slot.h, radius);
    }
  }

  /* ---------- 布局计算 ---------- */
  function computeSlots(tpl, width, height, margin, gap) {
    var contentW = width - margin * 2;
    var contentH = height - margin * 2;
    var boxW = contentW + gap;
    var boxH = contentH + gap;
    var x0 = margin - gap / 2;
    var y0 = margin - gap / 2;
    var slots = [];

    tpl.rects.forEach(function (r, index) {
      slots.push({
        index: index,
        x: x0 + r.x * boxW + gap / 2,
        y: y0 + r.y * boxH + gap / 2,
        w: Math.max(0, r.w * boxW - gap),
        h: Math.max(0, r.h * boxH - gap)
      });
    });

    return slots;
  }

  function renderMetrics(width) {
    var exportWidth = clampNumber(widthEl.value, 400, 4000, 1440);
    var scale = width / exportWidth;
    return {
      margin: clampNumber(marginEl.value, 0, 120, 24) * scale,
      gap: clampNumber(gapEl.value, 0, 80, 12) * scale,
      radius: clampNumber(radiusEl.value, 0, 200, 14) * scale
    };
  }

  /* ---------- 图片绘制 ---------- */
  function clampTransform(transform, slot, img) {
    transform.scale = clamp(Number(transform.scale) || 1, 1, MAX_SCALE);
    var iw = img.naturalWidth || img.width || 0;
    var ih = img.naturalHeight || img.height || 0;
    if (!iw || !ih) return;

    var base = Math.max(slot.w / iw, slot.h / ih);
    var drawW = iw * base * transform.scale;
    var drawH = ih * base * transform.scale;
    var maxX = Math.max(0, (drawW - slot.w) / 2) / Math.max(1, slot.w);
    var maxY = Math.max(0, (drawH - slot.h) / 2) / Math.max(1, slot.h);

    transform.offsetX = clamp(Number(transform.offsetX) || 0, -maxX, maxX);
    transform.offsetY = clamp(Number(transform.offsetY) || 0, -maxY, maxY);
  }

  function drawSlotImage(ctx, img, slot, transform) {
    var iw = img.naturalWidth || img.width || 0;
    var ih = img.naturalHeight || img.height || 0;
    if (!iw || !ih) return;

    var base = Math.max(slot.w / iw, slot.h / ih);
    var scale = base * (transform.scale || 1);
    var drawW = iw * scale;
    var drawH = ih * scale;
    var maxX = Math.max(0, (drawW - slot.w) / 2);
    var maxY = Math.max(0, (drawH - slot.h) / 2);
    var offsetX = clamp((transform.offsetX || 0) * slot.w, -maxX, maxX);
    var offsetY = clamp((transform.offsetY || 0) * slot.h, -maxY, maxY);

    ctx.drawImage(
      img,
      slot.x + (slot.w - drawW) / 2 + offsetX,
      slot.y + (slot.h - drawH) / 2 + offsetY,
      drawW,
      drawH
    );
  }

  function drawEmptySlot(ctx, slot, mask) {
    if (slot.w <= 0 || slot.h <= 0) return;
    ctx.fillStyle = 'rgba(127, 140, 160, .10)';
    ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
    slotPath(ctx, slot, 6, mask);
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(127, 140, 160, .55)';
    ctx.stroke();
    ctx.setLineDash([]);

    if (slot.w > 92 && slot.h > 52) {
      ctx.fillStyle = 'rgba(100, 116, 139, .78)';
      ctx.font = '500 13px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('点击或拖入图片', slot.x + slot.w / 2, slot.y + slot.h / 2);
    }
  }

  function outlineSlot(ctx, slot, radius, mask, color, dash) {
    ctx.save();
    if (dash) ctx.setLineDash([6, 4]);
    slotPath(ctx, slot, radius, mask);
    ctx.strokeStyle = 'rgba(255, 255, 255, .85)';
    ctx.lineWidth = dash ? 3 : 5;
    ctx.stroke();
    slotPath(ctx, slot, radius, mask);
    ctx.strokeStyle = color;
    ctx.lineWidth = dash ? 1.8 : 2.6;
    ctx.stroke();
    ctx.restore();
  }

  function renderScene(ctx, width, height, isExport) {
    var tpl = getTemplate();
    var metrics = renderMetrics(width);
    var slots = computeSlots(tpl, width, height, metrics.margin, metrics.gap);
    var radius = metrics.radius;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = bgEl.value || '#ffffff';
    ctx.fillRect(0, 0, width, height);

    ctx.imageSmoothingEnabled = true;
    try { ctx.imageSmoothingQuality = isExport ? 'high' : 'medium'; } catch (err) {}

    slots.forEach(function (slot) {
      if (slot.w <= 0 || slot.h <= 0) return;
      var item = getItem(slot.index);
      ctx.save();
      slotPath(ctx, slot, radius, tpl.mask);
      ctx.clip();
      if (item) {
        drawSlotImage(ctx, item.img, slot, getTransform(slot.index));
      } else if (!isExport) {
        drawEmptySlot(ctx, slot, tpl.mask);
      }
      ctx.restore();
    });

    if (!isExport) {
      if (state.hoverSlot >= 0 && slots[state.hoverSlot] && state.hoverSlot !== state.selected) {
        outlineSlot(ctx, slots[state.hoverSlot], radius, tpl.mask, 'rgba(29, 111, 242, .85)', true);
      }
      if (state.selected >= 0 && slots[state.selected]) {
        outlineSlot(ctx, slots[state.selected], radius, tpl.mask, '#1d6ff2', false);
      }
      state.hitSlots = slots;
    }
  }

  /* ---------- 预览尺寸与重绘 ---------- */
  var drawRaf = 0;
  var resizeRaf = 0;

  function drawPreview() {
    var view = state.view;
    if (!view.w || !view.h) return;
    var ctx = canvas.getContext('2d');
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    renderScene(ctx, view.w, view.h, false);
  }

  function scheduleDraw() {
    if (drawRaf) return;
    drawRaf = window.requestAnimationFrame(function () {
      drawRaf = 0;
      drawPreview();
    });
  }

  function resizePreview() {
    if (work.classList.contains('hidden')) return;

    var rect = previewEl.getBoundingClientRect();
    if (!rect.width) return;

    var styles = window.getComputedStyle(previewEl);
    var padX = (parseFloat(styles.paddingLeft) || 0) + (parseFloat(styles.paddingRight) || 0);
    var padY = (parseFloat(styles.paddingTop) || 0) + (parseFloat(styles.paddingBottom) || 0);
    var ratio = currentRatio();
    var full = !!fullscreenTarget();
    var availW = Math.max(80, rect.width - padX);
    var availH;

    if (full) {
      availH = Math.max(80, rect.height - padY);
    } else {
      availH = Math.max(160, Math.min(window.innerHeight * 0.66, availW / ratio));
    }

    var cssW = Math.min(availW, availH * ratio);
    var cssH = cssW / ratio;
    cssW = Math.max(80, Math.floor(cssW));
    cssH = Math.max(80, Math.floor(cssH));

    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var pixelW = Math.round(cssW * dpr);
    var pixelH = Math.round(cssH * dpr);

    if (canvas.width !== pixelW || canvas.height !== pixelH) {
      canvas.width = pixelW;
      canvas.height = pixelH;
    }
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';

    state.view = { w: cssW, h: cssH, dpr: dpr };
    drawPreview();
  }

  function scheduleResize() {
    if (resizeRaf) return;
    resizeRaf = window.requestAnimationFrame(function () {
      resizeRaf = 0;
      resizePreview();
    });
  }

  /* ---------- 模板面板 ---------- */
  function buildTemplateThumb(tpl) {
    var size = 84;
    var dpr = Math.min(3, window.devicePixelRatio || 1);
    var thumb = document.createElement('canvas');
    thumb.width = Math.round(size * dpr);
    thumb.height = Math.round(size * dpr);

    var ctx = thumb.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var ratio = currentRatio();
    var pad = 5;
    var boxW = size - pad * 2;
    var boxH = size - pad * 2;
    var width = Math.min(boxW, boxH * ratio);
    var height = width / ratio;
    var x = (size - width) / 2;
    var y = (size - height) / 2;

    roundRectPath(ctx, x, y, width, height, 4);
    ctx.fillStyle = themeColor('--surface', '#ffffff');
    ctx.fill();
    ctx.strokeStyle = themeColor('--border', '#eaecef');
    ctx.lineWidth = 1;
    ctx.stroke();

    var slots = computeSlots(tpl, width, height, 4, 2);
    ctx.save();
    ctx.translate(x, y);
    slots.forEach(function (slot) {
      slotPath(ctx, slot, 2, tpl.mask);
      ctx.fillStyle = 'rgba(29, 111, 242, .20)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(29, 111, 242, .55)';
      ctx.lineWidth = 1;
      ctx.stroke();
    });
    ctx.restore();

    return thumb;
  }

  function renderTemplateList() {
    var count = imageCount();
    var list = templatesForCount(count);
    var index;
    var activeId = state.templateId;

    tplCount.textContent = count ? (count + ' 张 · ' + list.length + ' 个模板') : '';

    if (count && list.length && slotCount(list[0]) !== count) {
      tplNote.textContent = '暂无 ' + count + ' 格模板，已使用 ' + slotCount(list[0]) + ' 格模板，空余格子可留白。';
    } else {
      tplNote.textContent = '';
    }

    tplList.innerHTML = '';
    for (index = 0; index < list.length; index += 1) {
      var tpl = list[index];
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'co-tpl' + (tpl.id === activeId ? ' active' : '');
      button.setAttribute('data-template', tpl.id);
      button.setAttribute('aria-pressed', tpl.id === activeId ? 'true' : 'false');
      button.title = tpl.name + ' · ' + slotCount(tpl) + ' 格';
      button.appendChild(buildTemplateThumb(tpl));

      var label = document.createElement('span');
      label.textContent = tpl.name;
      button.appendChild(label);

      tplList.appendChild(button);
    }
  }

  function syncTemplateToCount() {
    var count = imageCount();
    var tpl = getTemplate();
    var list = templatesForCount(count);
    var exact = list.length ? slotCount(list[0]) === count : false;

    if (!tpl || (slotCount(tpl) !== count && (slotCount(tpl) < count || exact))) {
      var id = state.templateByCount[count];
      var found = false;
      for (var index = 0; index < list.length; index += 1) {
        if (list[index].id === id) {
          found = true;
          break;
        }
      }
      if (!found) id = list.length ? list[0].id : tpl.id;
      state.templateId = id;
    }

    state.templateByCount[count] = state.templateId;
  }

  function applyTemplate(id) {
    if (state.busy) return;
    var tpl = getTemplateById(id);
    if (!tpl) return;

    var count = imageCount();
    var slots = slotCount(tpl);
    var removed = 0;

    if (slots < count) {
      for (var index = slots; index < MAX_IMAGES; index += 1) {
        if (state.images[index]) {
          state.images[index] = null;
          removed += 1;
        }
      }
      if (removed) {
        count = imageCount();
        UI.toast('该模板只有 ' + slots + ' 格，已移除 ' + removed + ' 张图片');
      }
    }

    state.templateId = id;
    state.templateByCount[count] = id;
    if (state.selected >= slots) state.selected = -1;
    if (state.hoverSlot >= slots) state.hoverSlot = -1;

    clearError();
    renderTemplateList();
    renderStrip();
    scheduleDraw();
  }

  /* ---------- 缩略图条 ---------- */
  function renderStrip() {
    strip.innerHTML = '';
    var count = 0;

    state.images.forEach(function (item, index) {
      if (!item) return;
      count += 1;

      var thumb = document.createElement('div');
      thumb.className = 'co-thumb';
      thumb.draggable = true;
      thumb.setAttribute('data-index', String(index));
      thumb.title = item.name || ('第 ' + (index + 1) + ' 张');

      var img = document.createElement('img');
      img.src = item.url;
      img.alt = '第 ' + (index + 1) + ' 张图片';
      thumb.appendChild(img);

      var badge = document.createElement('span');
      badge.className = 'co-thumb-index';
      badge.textContent = String(index + 1);
      thumb.appendChild(badge);

      thumb.addEventListener('click', function () {
        state.selected = index;
        scheduleDraw();
      });

      thumb.addEventListener('dragstart', function (event) {
        state.dragSource = index;
        thumb.classList.add('dragging');
        try {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', String(index));
        } catch (err) {}
      });

      thumb.addEventListener('dragend', function () {
        state.dragSource = -1;
        state.hoverSlot = -1;
        thumb.classList.remove('dragging');
        scheduleDraw();
      });

      strip.appendChild(thumb);
    });

    countEl.textContent = String(count);

    if (!count) {
      var empty = document.createElement('span');
      empty.className = 'co-thumb co-thumb-empty';
      empty.textContent = '还没有导入图片';
      strip.appendChild(empty);
    }
  }

  function swapImages(from, to) {
    if (from === to || from < 0 || to < 0 || from >= MAX_IMAGES || to >= MAX_IMAGES) return;
    var tmp = state.images[from];
    state.images[from] = state.images[to];
    state.images[to] = tmp;
    state.selected = to;
    renderStrip();
    scheduleDraw();
    UI.toast('已交换图片');
  }

  function shuffleImages() {
    var indexes = [];
    var values = [];
    state.images.forEach(function (item, index) {
      if (item) {
        indexes.push(index);
        values.push(item);
      }
    });

    if (values.length < 2) {
      UI.toast('至少需要两张图片');
      return;
    }

    for (var index = values.length - 1; index > 0; index -= 1) {
      var target = Math.floor(Math.random() * (index + 1));
      var tmp = values[index];
      values[index] = values[target];
      values[target] = tmp;
    }

    indexes.forEach(function (slotIndex, offset) {
      state.images[slotIndex] = values[offset];
    });

    state.selected = -1;
    renderStrip();
    scheduleDraw();
    UI.toast('已随机排序');
  }

  /* ---------- 导入 ---------- */
  function loadFile(file) {
    return UI.readDataUrl(file).then(function (url) {
      return UI.loadImage(url).then(function (img) {
        return { url: url, img: img, name: file.name };
      });
    });
  }

  function addFiles(files) {
    if (state.busy) return;

    var queue = Array.prototype.slice.call(files || []).filter(function (file) {
      return file && /^image\//.test(file.type);
    });

    if (!queue.length) {
      showError('请选择图片文件');
      UI.toast('请选择图片文件');
      return;
    }

    var freeSlots = [];
    for (var index = 0; index < MAX_IMAGES; index += 1) {
      if (!state.images[index]) freeSlots.push(index);
    }

    if (!freeSlots.length) {
      showError('最多添加 12 张图片，请先清空或替换其中一张');
      UI.toast('最多添加 12 张图片');
      return;
    }

    var take = Math.min(freeSlots.length, queue.length);
    var failed = 0;

    clearError();
    state.busy = true;
    drop.classList.add('hidden');
    work.classList.remove('hidden');
    progress.classList.remove('hidden');
    setProgress(0);
    UI.setBusy(addBtn, true, '读取中…');

    var chain = Promise.resolve();

    for (var k = 0; k < take; k += 1) {
      (function (file, slot, offset) {
        chain = chain.then(function () {
          return loadFile(file).then(function (item) {
            state.images[slot] = item;
            state.transforms[slot] = { offsetX: 0, offsetY: 0, scale: 1 };
          }).catch(function () {
            failed += 1;
          }).then(function () {
            setProgress(Math.round((offset + 1) / take * 100));
          });
        });
      })(queue[k], freeSlots[k], k);
    }

    chain.then(function () {
      state.busy = false;
      progress.classList.add('hidden');
      setProgress(0);
      UI.setBusy(addBtn, false);

      if (imageCount() === 0) {
        work.classList.add('hidden');
        drop.classList.remove('hidden');
      } else {
        syncTemplateToCount();
        renderTemplateList();
        renderStrip();
        scheduleResize();
      }

      if (failed) {
        showError(failed + ' 张图片无法读取');
        UI.toast(failed + ' 张图片无法读取');
      }
      if (queue.length > take) {
        UI.toast('最多 12 张，' + (queue.length - take) + ' 张图片未添加');
      }
    });
  }

  function clearAll() {
    if (state.busy) return;
    for (var index = 0; index < MAX_IMAGES; index += 1) {
      state.images[index] = null;
      state.transforms[index] = { offsetX: 0, offsetY: 0, scale: 1 };
    }
    state.selected = -1;
    state.hoverSlot = -1;
    state.dragSource = -1;
    state.templateId = 'solo';
    state.templateByCount = {};

    work.classList.add('hidden');
    drop.classList.remove('hidden');
    progress.classList.add('hidden');
    setProgress(0);
    clearError();
    renderStrip();
    scheduleDraw();
    UI.toast('已清空');
  }

  /* ---------- 指针交互 ---------- */
  function canvasPoint(event) {
    var rect = canvas.getBoundingClientRect();
    var view = state.view;
    if (!rect.width || !rect.height || !view.w || !view.h) {
      return { x: 0, y: 0 };
    }
    return {
      x: (event.clientX - rect.left) * (view.w / rect.width),
      y: (event.clientY - rect.top) * (view.h / rect.height)
    };
  }

  function hitSlot(point) {
    for (var index = state.hitSlots.length - 1; index >= 0; index -= 1) {
      var slot = state.hitSlots[index];
      if (point.x >= slot.x && point.x <= slot.x + slot.w &&
          point.y >= slot.y && point.y <= slot.y + slot.h) {
        return slot;
      }
    }
    return null;
  }

  function zoomSlot(slot, factor, px, py) {
    var item = getItem(slot.index);
    if (!item) return;
    var img = item.img;
    var iw = img.naturalWidth || img.width || 0;
    var ih = img.naturalHeight || img.height || 0;
    if (!iw || !ih) return;

    var transform = getTransform(slot.index);
    var base = Math.max(slot.w / iw, slot.h / ih);
    var oldScale = transform.scale || 1;
    var newScale = clamp(oldScale * factor, 1, MAX_SCALE);
    if (Math.abs(newScale - oldScale) < 0.0001) return;

    var drawW = iw * base * oldScale;
    var drawH = ih * base * oldScale;
    var maxX = Math.max(0, (drawW - slot.w) / 2);
    var maxY = Math.max(0, (drawH - slot.h) / 2);
    var drawX = slot.x + (slot.w - drawW) / 2 + clamp((transform.offsetX || 0) * slot.w, -maxX, maxX);
    var drawY = slot.y + (slot.h - drawH) / 2 + clamp((transform.offsetY || 0) * slot.h, -maxY, maxY);

    var u = (px - drawX) / drawW;
    var v = (py - drawY) / drawH;

    var nextW = iw * base * newScale;
    var nextH = ih * base * newScale;
    var nextDrawX = px - u * nextW;
    var nextDrawY = py - v * nextH;

    transform.scale = newScale;
    transform.offsetX = (nextDrawX - (slot.x + (slot.w - nextW) / 2)) / Math.max(1, slot.w);
    transform.offsetY = (nextDrawY - (slot.y + (slot.h - nextH) / 2)) / Math.max(1, slot.h);
    clampTransform(transform, slot, img);
  }

  canvas.addEventListener('pointerdown', function (event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    var point = canvasPoint(event);
    var slot = hitSlot(point);
    if (!slot) {
      state.selected = -1;
      scheduleDraw();
      return;
    }

    state.selected = slot.index;
    var item = getItem(slot.index);
    if (item) {
      var transform = getTransform(slot.index);
      state.drag = {
        pointerId: event.pointerId,
        slot: slot,
        startX: point.x,
        startY: point.y,
        offsetX: transform.offsetX || 0,
        offsetY: transform.offsetY || 0
      };
      canvas.classList.add('is-panning');
      try { canvas.setPointerCapture(event.pointerId); } catch (err) {}
    }

    scheduleDraw();
  });

  canvas.addEventListener('pointermove', function (event) {
    var drag = state.drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    var point = canvasPoint(event);
    var transform = getTransform(drag.slot.index);
    transform.offsetX = drag.offsetX + (point.x - drag.startX) / Math.max(1, drag.slot.w);
    transform.offsetY = drag.offsetY + (point.y - drag.startY) / Math.max(1, drag.slot.h);
    var item = getItem(drag.slot.index);
    if (item) clampTransform(transform, drag.slot, item.img);
    scheduleDraw();
  });

  function endDrag(event) {
    var drag = state.drag;
    if (!drag) return;
    if (event && event.pointerId !== drag.pointerId) return;
    state.drag = null;
    canvas.classList.remove('is-panning');
    try {
      if (event) canvas.releasePointerCapture(event.pointerId);
    } catch (err) {}
    scheduleDraw();
  }

  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener('wheel', function (event) {
    if (!state.hitSlots.length) return;
    var point = canvasPoint(event);
    var slot = hitSlot(point);
    if (!slot || !getItem(slot.index)) return;

    event.preventDefault();
    var factor = Math.pow(1.0015, -event.deltaY);
    factor = clamp(factor, 0.2, 5);
    zoomSlot(slot, factor, point.x, point.y);
    scheduleDraw();
  }, { passive: false });

  canvas.addEventListener('dblclick', function (event) {
    if (state.busy) return;
    var slot = hitSlot(canvasPoint(event));
    if (!slot) return;
    state.pendingSlot = slot.index;
    cellFile.value = '';
    cellFile.click();
  });

  /* ---------- 缩略图拖拽交换 ---------- */
  canvas.addEventListener('dragover', function (event) {
    if (state.dragSource < 0) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    var slot = hitSlot(canvasPoint(event));
    var next = slot ? slot.index : -1;
    if (next !== state.hoverSlot) {
      state.hoverSlot = next;
      scheduleDraw();
    }
  });

  canvas.addEventListener('dragleave', function () {
    state.hoverSlot = -1;
    scheduleDraw();
  });

  canvas.addEventListener('drop', function (event) {
    event.preventDefault();
    var from = state.dragSource;
    var slot = hitSlot(canvasPoint(event));
    state.dragSource = -1;
    state.hoverSlot = -1;
    if (from >= 0 && slot && slot.index !== from) swapImages(from, slot.index);
    else scheduleDraw();
  });

  /* ---------- 单格替换 ---------- */
  cellFile.addEventListener('change', function (event) {
    var file = event.target.files && event.target.files[0];
    event.target.value = '';
    var slot = state.pendingSlot;
    state.pendingSlot = -1;

    if (!file || slot < 0 || slot >= MAX_IMAGES) return;
    if (!/^image\//.test(file.type)) {
      showError('请选择图片文件');
      return;
    }
    if (state.busy) return;

    state.busy = true;
    clearError();
    progress.classList.remove('hidden');
    setProgress(20);

    loadFile(file).then(function (item) {
      state.images[slot] = item;
      state.transforms[slot] = { offsetX: 0, offsetY: 0, scale: 1 };
      state.selected = slot;
      syncTemplateToCount();
      renderTemplateList();
      renderStrip();
      scheduleDraw();
    }).catch(function () {
      showError('图片无法读取：' + file.name);
    }).then(function () {
      state.busy = false;
      progress.classList.add('hidden');
      setProgress(0);
    });
  });

  /* ---------- 导出 ---------- */
  function stamp() {
    function pad(value) { return value < 10 ? '0' + value : String(value); }
    var date = new Date();
    return date.getFullYear() + pad(date.getMonth() + 1) + pad(date.getDate()) +
      '-' + pad(date.getHours()) + pad(date.getMinutes()) + pad(date.getSeconds());
  }

  function dataUrlToBlob(dataUrl) {
    var parts = dataUrl.split(',');
    var mimeMatch = /data:([^;]+)/.exec(parts[0] || '');
    var binary = window.atob(parts[1] || '');
    var bytes = new Uint8Array(binary.length);
    for (var index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return new Blob([bytes], { type: mimeMatch ? mimeMatch[1] : 'image/png' });
  }

  function exportCollage() {
    if (state.busy) return;
    if (!imageCount()) {
      showError('请先添加图片');
      return;
    }

    var format = formatEl.value === 'jpg' ? 'jpg' : 'png';
    var width = clampNumber(widthEl.value, 400, 4000, 1440);
    var ratio = currentRatio();
    var height = Math.max(1, Math.round(width / ratio));
    var mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
    var filename = 'collage-' + stamp() + '.' + (format === 'jpg' ? 'jpg' : 'png');

    clearError();
    state.busy = true;
    UI.setBusy(downloadBtn, true, '导出中…');

    setTimeout(function () {
      var finished = false;
      function finish() {
        if (finished) return;
        finished = true;
        state.busy = false;
        UI.setBusy(downloadBtn, false);
        updateDownloadLabel();
      }

      try {
        var output = document.createElement('canvas');
        output.width = width;
        output.height = height;
        var ctx = output.getContext('2d');

        if (format === 'jpg') {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
        }

        renderScene(ctx, width, height, true);

        if (output.toBlob) {
          output.toBlob(function (blob) {
            if (blob) {
              UI.downloadBlob(blob, filename);
              UI.toast('拼图已开始下载');
            } else {
              showError('导出失败，请重试');
              UI.toast('导出失败');
            }
            finish();
          }, mime, format === 'jpg' ? 0.92 : undefined);
        } else {
          var dataUrl = output.toDataURL(mime, 0.92);
          UI.downloadBlob(dataUrlToBlob(dataUrl), filename);
          UI.toast('拼图已开始下载');
          finish();
        }
      } catch (err) {
        showError('导出失败：' + (err && err.message ? err.message : String(err)));
        UI.toast('导出失败');
        finish();
      }
    }, 40);
  }

  function updateDownloadLabel() {
    downloadBtn.textContent = formatEl.value === 'jpg' ? '导出 JPG' : '导出 PNG';
  }

  /* ---------- 全屏 ---------- */
  function fullscreenTarget() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function updateFullLabel() {
    fullBtn.textContent = fullscreenTarget() ? '退出全屏' : '全屏';
  }

  function toggleFullscreen() {
    if (fullscreenTarget()) {
      if (document.exitFullscreen) document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      return;
    }

    var request = previewEl.requestFullscreen || previewEl.webkitRequestFullscreen;
    if (!request) {
      UI.toast('当前浏览器不支持全屏');
      return;
    }

    try {
      var result = request.call(previewEl);
      if (result && result.catch) {
        result.catch(function () { UI.toast('无法进入全屏'); });
      }
    } catch (err) {
      UI.toast('无法进入全屏');
    }
  }

  function onFullscreenChange() {
    updateFullLabel();
    setTimeout(function () {
      resizePreview();
    }, 80);
  }

  /* ---------- 事件绑定 ---------- */
  UI.bindDropzone(drop, input, addFiles);

  addBtn.addEventListener('click', function () {
    if (state.busy) return;
    input.click();
  });
  shuffleBtn.addEventListener('click', shuffleImages);
  clearBtn.addEventListener('click', clearAll);
  downloadBtn.addEventListener('click', exportCollage);
  fullBtn.addEventListener('click', toggleFullscreen);

  document.addEventListener('fullscreenchange', onFullscreenChange);
  document.addEventListener('webkitfullscreenchange', onFullscreenChange);
  window.addEventListener('resize', scheduleResize);

  tplList.addEventListener('click', function (event) {
    var button = event.target.closest ? event.target.closest('[data-template]') : null;
    if (!button) return;
    applyTemplate(button.getAttribute('data-template'));
  });

  ratioEl.addEventListener('change', function () {
    renderTemplateList();
    scheduleResize();
  });

  [marginEl, gapEl, radiusEl, widthEl].forEach(function (el) {
    el.addEventListener('input', scheduleDraw);
    el.addEventListener('change', scheduleDraw);
  });

  bgEl.addEventListener('input', scheduleDraw);
  bgEl.addEventListener('change', scheduleDraw);

  formatEl.addEventListener('change', updateDownloadLabel);

  /* ---------- 初始化 ---------- */
  renderStrip();
  updateFullLabel();
  updateDownloadLabel();
  renderTemplateList();
})();
