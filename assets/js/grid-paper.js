/* ============================================================
   grid-paper.js —— 生成方格纸 / 横线纸 / 点阵纸
   依赖：tool-utils.js、pdf-lib（PDFLib）
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var PT_PER_MM = 72 / 25.4;
  var SVG_NS = 'http://www.w3.org/2000/svg';

  var PAPERS = {
    a4: { width: 595.28, height: 841.89, label: 'A4' },
    letter: { width: 612, height: 792, label: 'Letter' }
  };

  var TYPE_LABELS = { square: '方格纸', ruled: '横线纸', dot: '点阵纸' };

  var paperSelect = $('gp-paper');
  var orientationSelect = $('gp-orientation');
  var typeSelect = $('gp-type');
  var spacingInput = $('gp-spacing');
  var marginInput = $('gp-margin');
  var colorInput = $('gp-color');
  var previewBox = $('gp-preview');
  var infoBox = $('gp-info');
  var errorBox = $('gp-error');
  var pdfBtn = $('gp-pdf');
  var pngBtn = $('gp-png');

  var previewTimer = null;

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function buildPositions(start, end, step) {
    var positions = [];
    if (step <= 0) return positions;
    var count = Math.floor((end - start) / step + 1e-9);
    for (var i = 0; i <= count; i += 1) {
      positions.push(start + i * step);
    }
    return positions;
  }

  function getConfig() {
    var paper = PAPERS[paperSelect.value] || PAPERS.a4;
    var landscape = orientationSelect.value === 'landscape';
    var width = landscape ? paper.height : paper.width;
    var height = landscape ? paper.width : paper.height;

    var spacingMm = Number(spacingInput.value);
    if (!isFinite(spacingMm) || spacingMm < 3 || spacingMm > 40) {
      throw new Error('间距需要是 3 到 40 毫米之间的数值');
    }

    var marginMm = Number(marginInput.value);
    if (!isFinite(marginMm) || marginMm < 0 || marginMm > 40) {
      throw new Error('页边距需要是 0 到 40 毫米之间的数值');
    }

    var spacing = spacingMm * PT_PER_MM;
    var margin = marginMm * PT_PER_MM;
    var innerWidth = width - margin * 2;
    var innerHeight = height - margin * 2;
    if (innerWidth < spacing || innerHeight < spacing) {
      throw new Error('页边距过大，纸张内已无法绘制格子');
    }

    var type = typeSelect.value;
    var xs = type === 'ruled' ? [] : buildPositions(margin, width - margin, spacing);
    var ys = buildPositions(margin, height - margin, spacing);

    if (xs.length + ys.length > 4000) {
      throw new Error('间距过小，线条数量过多，请增大间距');
    }

    var hex = String(colorInput.value || '#9db6d8').replace('#', '');
    var color = {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16)
    };

    return {
      width: width,
      height: height,
      paper: paper,
      landscape: landscape,
      type: type,
      spacing: spacing,
      margin: margin,
      xs: xs,
      ys: ys,
      color: color,
      hex: '#' + hex
    };
  }

  function createSvgElement(name, attrs) {
    var el = document.createElementNS(SVG_NS, name);
    Object.keys(attrs).forEach(function (key) {
      el.setAttribute(key, attrs[key]);
    });
    return el;
  }

  function buildSvg(config) {
    var svg = createSvgElement('svg', {
      width: config.width.toFixed(2),
      height: config.height.toFixed(2),
      viewBox: '0 0 ' + config.width + ' ' + config.height,
      role: 'img',
      'aria-label': '格子纸预览'
    });

    svg.appendChild(createSvgElement('rect', {
      x: 0, y: 0,
      width: config.width,
      height: config.height,
      fill: '#ffffff'
    }));

    var group = createSvgElement('g', {
      stroke: config.hex,
      'stroke-width': '0.7',
      'stroke-linecap': 'round',
      fill: 'none'
    });

    var x0 = config.margin;
    var x1 = config.width - config.margin;
    var y0 = config.margin;
    var y1 = config.height - config.margin;

    if (config.type === 'dot') {
      for (var yi = 0; yi < config.ys.length; yi += 1) {
        for (var xi = 0; xi < config.xs.length; xi += 1) {
          group.appendChild(createSvgElement('circle', {
            cx: config.xs[xi].toFixed(3),
            cy: config.ys[yi].toFixed(3),
            r: '0.9',
            fill: config.hex,
            stroke: 'none'
          }));
        }
      }
    } else {
      if (config.type === 'square') {
        config.xs.forEach(function (x) {
          group.appendChild(createSvgElement('line', {
            x1: x.toFixed(3), y1: y0.toFixed(3),
            x2: x.toFixed(3), y2: y1.toFixed(3)
          }));
        });
      }
      config.ys.forEach(function (y) {
        group.appendChild(createSvgElement('line', {
          x1: x0.toFixed(3), y1: y.toFixed(3),
          x2: x1.toFixed(3), y2: y.toFixed(3)
        }));
      });
    }

    svg.appendChild(group);
    return svg;
  }

  function renderPreview() {
    clearError();
    var config;
    try {
      config = getConfig();
    } catch (err) {
      showError(err.message);
      return;
    }

    var svg = buildSvg(config);

    previewBox.innerHTML = '';
    previewBox.appendChild(svg);

    infoBox.textContent = config.paper.label + ' · ' +
      (config.landscape ? '横向' : '纵向') + ' · ' +
      config.width.toFixed(1) + ' × ' + config.height.toFixed(1) + ' pt · ' +
      TYPE_LABELS[config.type];
  }

  function scheduleRender() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(renderPreview, 120);
  }

  function downloadPdf() {
    if (!window.PDFLib) {
      showError('PDF 组件加载失败，请刷新页面或检查网络');
      return;
    }

    var config;
    try {
      config = getConfig();
    } catch (err) {
      showError(err.message);
      return;
    }

    clearError();
    UI.setBusy(pdfBtn, true, '生成中…');

    var PDFLib = window.PDFLib;
    var doc = PDFLib.PDFDocument.create();
    var page = doc.addPage([config.width, config.height]);
    var color = PDFLib.rgb(config.color.r / 255, config.color.g / 255, config.color.b / 255);

    var x0 = config.margin;
    var x1 = config.width - config.margin;
    var y0 = config.margin;
    var y1 = config.height - config.margin;

    try {
      if (config.type === 'dot') {
        config.ys.forEach(function (y) {
          config.xs.forEach(function (x) {
            page.drawCircle({ x: x, y: y, size: 1.8, color: color });
          });
        });
      } else {
        if (config.type === 'square') {
          config.xs.forEach(function (x) {
            page.drawLine({
              start: { x: x, y: y0 },
              end: { x: x, y: y1 },
              thickness: 0.7,
              color: color
            });
          });
        }
        config.ys.forEach(function (y) {
          page.drawLine({
            start: { x: x0, y: y },
            end: { x: x1, y: y },
            thickness: 0.7,
            color: color
          });
        });
      }
    } catch (err) {
      UI.setBusy(pdfBtn, false);
      showError('绘制失败：' + (err && err.message ? err.message : String(err)));
      return;
    }

    doc.save().then(function (bytes) {
      var blob = new Blob([bytes], { type: 'application/pdf' });
      UI.downloadBlob(blob, 'grid-' + paperSelect.value + '-' + config.type + '.pdf');
      UI.toast('PDF 已生成');
    }).catch(function (err) {
      showError('PDF 生成失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      UI.setBusy(pdfBtn, false);
    });
  }

  function downloadPng() {
    var config;
    try {
      config = getConfig();
    } catch (err) {
      showError(err.message);
      return;
    }

    clearError();
    UI.setBusy(pngBtn, true, '生成中…');

    var scale = 2;
    var svgText = new XMLSerializer().serializeToString(buildSvg(config));
    var svgUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);

    UI.loadImage(svgUrl).then(function (img) {
      var canvas = document.createElement('canvas');
      canvas.width = Math.round(config.width * scale);
      canvas.height = Math.round(config.height * scale);
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      return new Promise(function (resolve, reject) {
        canvas.toBlob(function (blob) {
          if (blob) resolve(blob);
          else reject(new Error('无法导出图片'));
        }, 'image/png');
      });
    }).then(function (blob) {
      UI.downloadBlob(blob, 'grid-' + paperSelect.value + '-' + config.type + '.png');
      UI.toast('PNG 已生成');
    }).catch(function (err) {
      showError('PNG 生成失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      UI.setBusy(pngBtn, false);
    });
  }

  paperSelect.addEventListener('change', renderPreview);
  orientationSelect.addEventListener('change', renderPreview);
  typeSelect.addEventListener('change', renderPreview);
  colorInput.addEventListener('input', renderPreview);
  spacingInput.addEventListener('input', scheduleRender);
  marginInput.addEventListener('input', scheduleRender);

  pdfBtn.addEventListener('click', downloadPdf);
  pngBtn.addEventListener('click', downloadPng);

  UI.bindFullscreen($('gp-fullscreen'), previewBox);

  renderPreview();
})();
