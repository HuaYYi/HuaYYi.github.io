/* ============================================================
   unit-convert.js —— 单位换算
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var CATEGORIES = [
    {
      key: 'length', name: '长度', defFrom: 'm', defTo: 'ft',
      units: [
        { key: 'mm', name: '毫米 (mm)', factor: 0.001 },
        { key: 'cm', name: '厘米 (cm)', factor: 0.01 },
        { key: 'dm', name: '分米 (dm)', factor: 0.1 },
        { key: 'm', name: '米 (m)', factor: 1 },
        { key: 'km', name: '千米 (km)', factor: 1000 },
        { key: 'in', name: '英寸 (in)', factor: 0.0254 },
        { key: 'ft', name: '英尺 (ft)', factor: 0.3048 },
        { key: 'yd', name: '码 (yd)', factor: 0.9144 },
        { key: 'mi', name: '英里 (mi)', factor: 1609.344 },
        { key: 'nmi', name: '海里 (nmi)', factor: 1852 },
        { key: 'li', name: '里', factor: 500 }
      ]
    },
    {
      key: 'weight', name: '重量', defFrom: 'kg', defTo: 'lb',
      units: [
        { key: 'mg', name: '毫克 (mg)', factor: 0.000001 },
        { key: 'g', name: '克 (g)', factor: 0.001 },
        { key: 'kg', name: '千克 (kg)', factor: 1 },
        { key: 't', name: '吨 (t)', factor: 1000 },
        { key: 'liang', name: '两', factor: 0.05 },
        { key: 'jin', name: '斤', factor: 0.5 },
        { key: 'oz', name: '盎司 (oz)', factor: 0.028349523125 },
        { key: 'lb', name: '磅 (lb)', factor: 0.45359237 }
      ]
    },
    {
      key: 'area', name: '面积', defFrom: 'm2', defTo: 'mu',
      units: [
        { key: 'cm2', name: '平方厘米 (cm²)', factor: 0.0001 },
        { key: 'dm2', name: '平方分米 (dm²)', factor: 0.01 },
        { key: 'm2', name: '平方米 (m²)', factor: 1 },
        { key: 'km2', name: '平方千米 (km²)', factor: 1000000 },
        { key: 'ha', name: '公顷 (ha)', factor: 10000 },
        { key: 'mu', name: '亩', factor: 666.6666666667 },
        { key: 'ft2', name: '平方英尺 (ft²)', factor: 0.09290304 },
        { key: 'yd2', name: '平方码 (yd²)', factor: 0.83612736 },
        { key: 'acre', name: '英亩 (acre)', factor: 4046.8564224 }
      ]
    },
    {
      key: 'volume', name: '体积', defFrom: 'l', defTo: 'gal',
      units: [
        { key: 'ml', name: '毫升 (mL)', factor: 0.001 },
        { key: 'cm3', name: '立方厘米 (cm³)', factor: 0.001 },
        { key: 'l', name: '升 (L)', factor: 1 },
        { key: 'm3', name: '立方米 (m³)', factor: 1000 },
        { key: 'floz', name: '液量盎司 (fl oz)', factor: 0.0295735295625 },
        { key: 'pt', name: '品脱 (pt)', factor: 0.473176473 },
        { key: 'qt', name: '夸脱 (qt)', factor: 0.946352946 },
        { key: 'gal', name: '加仑 (gal)', factor: 3.785411784 },
        { key: 'ft3', name: '立方英尺 (ft³)', factor: 28.316846592 }
      ]
    },
    {
      key: 'temperature', name: '温度', defFrom: 'c', defTo: 'f',
      units: [
        { key: 'c', name: '摄氏度 (°C)', factor: null },
        { key: 'f', name: '华氏度 (°F)', factor: null },
        { key: 'k', name: '开尔文 (K)', factor: null }
      ]
    },
    {
      key: 'data', name: '数据', defFrom: 'gb', defTo: 'mb',
      units: [
        { key: 'bit', name: '比特 (bit)', factor: 0.125 },
        { key: 'b', name: '字节 (B)', factor: 1 },
        { key: 'kb', name: '千字节 (KB)', factor: 1024 },
        { key: 'mb', name: '兆字节 (MB)', factor: 1048576 },
        { key: 'gb', name: '吉字节 (GB)', factor: 1073741824 },
        { key: 'tb', name: '太字节 (TB)', factor: 1099511627776 },
        { key: 'pb', name: '拍字节 (PB)', factor: 1125899906842624 }
      ]
    },
    {
      key: 'speed', name: '速度', defFrom: 'kmh', defTo: 'ms',
      units: [
        { key: 'ms', name: '米/秒 (m/s)', factor: 1 },
        { key: 'kmh', name: '千米/小时 (km/h)', factor: 1 / 3.6 },
        { key: 'mph', name: '英里/小时 (mph)', factor: 0.44704 },
        { key: 'knot', name: '节 (kn)', factor: 0.5144444444444 },
        { key: 'fts', name: '英尺/秒 (ft/s)', factor: 0.3048 }
      ]
    },
    {
      key: 'time', name: '时间', defFrom: 'day', defTo: 'h',
      units: [
        { key: 'ms', name: '毫秒 (ms)', factor: 0.001 },
        { key: 's', name: '秒 (s)', factor: 1 },
        { key: 'min', name: '分钟 (min)', factor: 60 },
        { key: 'h', name: '小时 (h)', factor: 3600 },
        { key: 'day', name: '天 (d)', factor: 86400 },
        { key: 'week', name: '周', factor: 604800 },
        { key: 'month', name: '月（30 天）', factor: 2592000 },
        { key: 'year', name: '年（365 天）', factor: 31536000 }
      ]
    }
  ];

  var valueInput = $('uc-value');
  var fromSelect = $('uc-from');
  var toSelect = $('uc-to');
  var resultValue = $('uc-result-value');
  var listBox = $('uc-list');
  var errorBox = $('uc-error');
  var copyBtn = $('uc-copy');
  var swapBtn = $('uc-swap');
  var tabs = $('uc-tabs').querySelectorAll('.uc-tab');

  var category = CATEGORIES[0];
  var lastText = '';

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', 'readonly');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        var ok = document.execCommand('copy');
        document.body.removeChild(area);
        if (ok) resolve();
        else reject(new Error('复制失败'));
      } catch (err) {
        document.body.removeChild(area);
        reject(err);
      }
    });
  }

  function fmtNum(n) {
    if (!isFinite(n)) return '—';
    if (n === 0) return '0';
    var abs = Math.abs(n);
    if (abs >= 1e15 || abs < 1e-9) {
      return String(n.toExponential(6)).replace(/\.?0+e/, 'e');
    }
    var text = n.toPrecision(12);
    if (text.indexOf('e') !== -1) text = String(Number(text));
    var parts = text.split('.');
    var intPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var dec = parts[1] ? parts[1].replace(/0+$/, '') : '';
    return dec ? intPart + '.' + dec : intPart;
  }

  function rawNum(n) {
    var text = n.toPrecision(12);
    if (text.indexOf('e') !== -1) text = String(Number(text));
    if (text.indexOf('.') !== -1) text = text.replace(/0+$/, '').replace(/\.$/, '');
    return text;
  }

  function findUnit(list, key) {
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].key === key) return list[i];
    }
    return list[0];
  }

  function toCelsius(unitKey, value) {
    if (unitKey === 'f') return (value - 32) * 5 / 9;
    if (unitKey === 'k') return value - 273.15;
    return value;
  }

  function fromCelsius(unitKey, value) {
    if (unitKey === 'f') return value * 9 / 5 + 32;
    if (unitKey === 'k') return value + 273.15;
    return value;
  }

  function convert(unitFrom, unitTo, value) {
    if (category.key === 'temperature') {
      return fromCelsius(unitTo.key, toCelsius(unitFrom.key, value));
    }
    return value * unitFrom.factor / unitTo.factor;
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function setEmpty() {
    lastText = '';
    resultValue.className = 'uc-result-value empty';
    resultValue.textContent = '输入数值后显示结果';
  }

  function renderList(value, unitFrom, unitTo) {
    var html = '';
    category.units.forEach(function (unit) {
      var output = value === null ? null : convert(unitFrom, unit, value);
      var cls = 'uc-row';
      if (unit.key === unitFrom.key) cls += ' is-from';
      if (unit.key === unitTo.key) cls += ' is-to';
      html += '<div class="' + cls + '">' +
        '<span class="uc-name">' + unit.name + '</span>' +
        '<span class="uc-val">' + (output === null ? '—' : fmtNum(output)) + '</span>' +
        '</div>';
    });
    listBox.innerHTML = html;
  }

  function update() {
    var fromUnit = findUnit(category.units, fromSelect.value);
    var toUnit = findUnit(category.units, toSelect.value);
    var raw = String(valueInput.value).trim();

    if (!raw) {
      clearError();
      setEmpty();
      renderList(null, fromUnit, toUnit);
      return;
    }

    var value = Number(raw);
    if (!isFinite(value)) {
      showError('请输入有效的数字');
      setEmpty();
      renderList(null, fromUnit, toUnit);
      return;
    }

    if (category.key === 'temperature' && toCelsius(fromUnit.key, value) < -273.15) {
      showError('该温度低于绝对零度（-273.15°C），请检查输入');
      setEmpty();
      renderList(null, fromUnit, toUnit);
      return;
    }

    clearError();
    var output = convert(fromUnit, toUnit, value);
    resultValue.className = 'uc-result-value';
    resultValue.innerHTML = '<span>' + fmtNum(output) + '</span>' +
      '<span class="uc-unit">' + toUnit.name + '</span>';
    lastText = rawNum(output) + ' ' + toUnit.name;
    renderList(value, fromUnit, toUnit);
  }

  function fillSelects() {
    fromSelect.innerHTML = '';
    toSelect.innerHTML = '';
    category.units.forEach(function (unit) {
      var option = document.createElement('option');
      option.value = unit.key;
      option.textContent = unit.name;
      fromSelect.appendChild(option);

      var option2 = document.createElement('option');
      option2.value = unit.key;
      option2.textContent = unit.name;
      toSelect.appendChild(option2);
    });
    fromSelect.value = category.defFrom;
    toSelect.value = category.defTo;
  }

  function selectCategory(key) {
    for (var i = 0; i < CATEGORIES.length; i += 1) {
      if (CATEGORIES[i].key === key) category = CATEGORIES[i];
    }
    for (var j = 0; j < tabs.length; j += 1) {
      var active = tabs[j].getAttribute('data-cat') === key;
      tabs[j].classList.toggle('active', active);
      tabs[j].setAttribute('aria-selected', active ? 'true' : 'false');
    }
    fillSelects();
    update();
  }

  for (var t = 0; t < tabs.length; t += 1) {
    tabs[t].addEventListener('click', function () {
      selectCategory(this.getAttribute('data-cat'));
    });
  }

  valueInput.addEventListener('input', update);
  fromSelect.addEventListener('change', update);
  toSelect.addEventListener('change', update);

  swapBtn.addEventListener('click', function () {
    var tmp = fromSelect.value;
    fromSelect.value = toSelect.value;
    toSelect.value = tmp;
    update();
  });

  copyBtn.addEventListener('click', function () {
    if (!lastText) {
      UI.toast('请先输入有效数值');
      return;
    }
    copyText(lastText).then(function () {
      UI.toast('已复制');
    }).catch(function () {
      UI.toast('复制失败，请手动选择文本');
    });
  });

  fillSelects();
  update();
})();
