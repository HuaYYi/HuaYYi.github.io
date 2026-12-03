/* ============================================================
   paper-box.js —— 纸张尺寸查询与纸箱尺寸估算
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var PAPER_GROUPS = [
    {
      name: 'A 系列（ISO 216）',
      items: [
        ['A0', 841, 1189], ['A1', 594, 841], ['A2', 420, 594],
        ['A3', 297, 420], ['A4', 210, 297], ['A5', 148, 210],
        ['A6', 105, 148], ['A7', 74, 105], ['A8', 52, 74],
        ['A9', 37, 52], ['A10', 26, 37]
      ]
    },
    {
      name: 'B 系列（ISO 216）',
      items: [
        ['B0', 1000, 1414], ['B1', 707, 1000], ['B2', 500, 707],
        ['B3', 353, 500], ['B4', 250, 353], ['B5', 176, 250],
        ['B6', 125, 176], ['B7', 88, 125], ['B8', 62, 88],
        ['B9', 44, 62], ['B10', 31, 44]
      ]
    },
    {
      name: 'C 系列（ISO 216，信封用）',
      items: [
        ['C0', 917, 1297], ['C1', 648, 917], ['C2', 458, 648],
        ['C3', 324, 458], ['C4', 229, 324], ['C5', 162, 229],
        ['C6', 114, 162], ['C7', 81, 114], ['C8', 57, 81],
        ['C9', 40, 57], ['C10', 28, 40]
      ]
    },
    {
      name: '开本与美制尺寸',
      items: [
        ['16 开', 185, 260],
        ['32 开', 130, 185],
        ['US Letter', 215.9, 279.4],
        ['US Legal', 215.9, 355.6]
      ]
    }
  ];

  var paperBody = $('pb-paper-body');
  var tabs = document.querySelectorAll('#pb-tabs .pb-tab');
  var paperPanel = $('pb-paper');
  var boxPanel = $('pb-box');

  var lInput = $('pb-l');
  var wInput = $('pb-w');
  var hInput = $('pb-h');
  var fluteSelect = $('pb-flute');
  var glueInput = $('pb-glue');
  var errorBox = $('pb-error');
  var formulaBox = $('pb-formula');

  var out = {
    blankL: $('pb-blank-l'),
    blankW: $('pb-blank-w'),
    blank: $('pb-blank'),
    area: $('pb-area'),
    volume: $('pb-volume'),
    outer: $('pb-outer'),
    flap: $('pb-flap')
  };

  function fmt(value, digits) {
    if (!isFinite(value)) return '—';
    return String(Number(value.toFixed(digits)));
  }

  function px(mm, dpi) {
    return Math.round(mm / 25.4 * dpi);
  }

  function renderPaper() {
    var html = '';
    for (var g = 0; g < PAPER_GROUPS.length; g += 1) {
      var group = PAPER_GROUPS[g];
      html += '<tr class="group-row"><td colspan="5">' + group.name + '</td></tr>';
      for (var i = 0; i < group.items.length; i += 1) {
        var item = group.items[i];
        html += '<tr><td>' + item[0] + '</td>' +
          '<td class="num">' + item[1] + ' × ' + item[2] + '</td>' +
          '<td class="num">' + px(item[1], 72) + ' × ' + px(item[2], 72) + '</td>' +
          '<td class="num">' + px(item[1], 150) + ' × ' + px(item[2], 150) + '</td>' +
          '<td class="num">' + px(item[1], 300) + ' × ' + px(item[2], 300) + '</td></tr>';
      }
    }
    paperBody.innerHTML = html;
  }

  function readNumber(el) {
    var raw = String(el.value).trim();
    if (!raw) return NaN;
    var n = Number(raw);
    return isFinite(n) ? n : NaN;
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function clearBox() {
    out.blankL.textContent = '—';
    out.blankW.textContent = '—';
    out.blank.textContent = '—';
    out.area.textContent = '—';
    out.volume.textContent = '—';
    out.outer.textContent = '—';
    out.flap.textContent = '—';
    formulaBox.innerHTML = '';
  }

  function updateBox() {
    var L = readNumber(lInput);
    var W = readNumber(wInput);
    var H = readNumber(hInput);
    var glueRaw = String(glueInput.value).trim();
    var glue = glueRaw ? Number(glueRaw) : 0;

    if (!(L > 0) || !(W > 0) || !(H > 0)) {
      showError('请填写大于 0 的长、宽、高（单位 mm）');
      clearBox();
      return;
    }
    if (!isFinite(glue) || glue < 0) {
      showError('接口宽度需为不小于 0 的数字');
      clearBox();
      return;
    }

    var t = Number(fluteSelect.value) || 0;
    var blankL = (L + W) * 2 + glue + 4 * t;
    var blankW = W + H + 2 * t;
    var areaMm2 = blankL * blankW;
    var volumeMm3 = L * W * H;

    if (!isFinite(blankL) || !isFinite(blankW) || !isFinite(areaMm2) || !isFinite(volumeMm3)) {
      showError('数值过大，请缩小输入后重试');
      clearBox();
      return;
    }

    clearError();

    var areaM2 = areaMm2 / 1000000;
    var areaCm2 = areaMm2 / 100;
    var volumeL = volumeMm3 / 1000000;
    var volumeM3 = volumeMm3 / 1000000000;

    out.blankL.textContent = fmt(blankL, 2) + ' mm';
    out.blankW.textContent = fmt(blankW, 2) + ' mm';
    out.blank.textContent = fmt(blankL, 2) + ' × ' + fmt(blankW, 2) + ' mm';
    out.area.textContent = fmt(areaM2, 4) + ' m²（' + fmt(areaCm2, 1) + ' cm²）';
    out.volume.textContent = fmt(volumeL, 2) + ' L（' + fmt(volumeM3, 6) + ' m³）';
    out.outer.textContent = fmt(L + 2 * t, 2) + ' × ' + fmt(W + 2 * t, 2) +
      ' × ' + fmt(H + 2 * t, 2) + ' mm';
    out.flap.textContent = fmt(W / 2, 2) + ' mm';

    var lines = [
      '展开长 =（' + fmt(L, 2) + ' + ' + fmt(W, 2) + '）× 2 + ' + fmt(glue, 2) +
        ' + 4 × ' + t + ' = ' + fmt(blankL, 2) + ' mm',
      '展开宽 = ' + fmt(W, 2) + ' + ' + fmt(H, 2) + ' + 2 × ' + t +
        ' = ' + fmt(blankW, 2) + ' mm',
      '展开面积 = ' + fmt(blankL, 2) + ' × ' + fmt(blankW, 2) +
        ' ÷ 1,000,000 = ' + fmt(areaM2, 4) + ' m²',
      '体积 = ' + fmt(L, 2) + ' × ' + fmt(W, 2) + ' × ' + fmt(H, 2) +
        ' ÷ 1,000,000 = ' + fmt(volumeL, 2) + ' L',
      '外尺寸 =（' + fmt(L, 2) + ' + ' + (2 * t) + '）×（' + fmt(W, 2) + ' + ' + (2 * t) +
        '）×（' + fmt(H, 2) + ' + ' + (2 * t) + '）= ' +
        fmt(L + 2 * t, 2) + ' × ' + fmt(W + 2 * t, 2) + ' × ' + fmt(H + 2 * t, 2) + ' mm'
    ];

    var html = '';
    for (var i = 0; i < lines.length; i += 1) {
      html += '<div>' + lines[i] + '</div>';
    }
    formulaBox.innerHTML = html;
  }

  for (var t = 0; t < tabs.length; t += 1) {
    tabs[t].addEventListener('click', function () {
      var tab = this.getAttribute('data-tab');
      for (var i = 0; i < tabs.length; i += 1) {
        var active = tabs[i].getAttribute('data-tab') === tab;
        tabs[i].classList.toggle('active', active);
        tabs[i].setAttribute('aria-selected', active ? 'true' : 'false');
      }
      paperPanel.classList.toggle('hidden', tab !== 'paper');
      boxPanel.classList.toggle('hidden', tab !== 'box');
    });
  }

  var boxInputs = [lInput, wInput, hInput, glueInput];
  for (var b = 0; b < boxInputs.length; b += 1) {
    boxInputs[b].addEventListener('input', updateBox);
  }
  fluteSelect.addEventListener('change', updateBox);

  renderPaper();
  updateBox();
})();
