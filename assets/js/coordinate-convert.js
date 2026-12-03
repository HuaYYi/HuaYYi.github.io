/* ============================================================
   coordinate-convert.js —— WGS84 / GCJ-02 / BD-09 坐标转换
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var PI = Math.PI;
  var AXIS = 6378245.0;
  var EE = 0.00669342162296594323;

  function outOfChina(lng, lat) {
    return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
  }

  function transformLat(x, y) {
    var ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    ret += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
    ret += (20.0 * Math.sin(y * PI) + 40.0 * Math.sin(y / 3.0 * PI)) * 2.0 / 3.0;
    ret += (160.0 * Math.sin(y / 12.0 * PI) + 320.0 * Math.sin(y * PI / 30.0)) * 2.0 / 3.0;
    return ret;
  }

  function transformLng(x, y) {
    var ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    ret += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
    ret += (20.0 * Math.sin(x * PI) + 40.0 * Math.sin(x / 3.0 * PI)) * 2.0 / 3.0;
    ret += (150.0 * Math.sin(x / 12.0 * PI) + 300.0 * Math.sin(x / 30.0 * PI)) * 2.0 / 3.0;
    return ret;
  }

  function wgs84ToGcj02(lng, lat) {
    if (outOfChina(lng, lat)) return [lng, lat];
    var dLat = transformLat(lng - 105.0, lat - 35.0);
    var dLng = transformLng(lng - 105.0, lat - 35.0);
    var radLat = lat / 180.0 * PI;
    var magic = Math.sin(radLat);
    magic = 1 - EE * magic * magic;
    var sqrtMagic = Math.sqrt(magic);
    dLat = (dLat * 180.0) / ((AXIS * (1 - EE)) / (magic * sqrtMagic) * PI);
    dLng = (dLng * 180.0) / (AXIS / sqrtMagic * Math.cos(radLat) * PI);
    return [lng + dLng, lat + dLat];
  }

  /* GCJ-02 没有严格解析逆变换，用迭代逼近 WGS84 */
  function gcj02ToWgs84(lng, lat) {
    if (outOfChina(lng, lat)) return [lng, lat];
    var wgsLng = lng;
    var wgsLat = lat;
    for (var i = 0; i < 8; i += 1) {
      var gcj = wgs84ToGcj02(wgsLng, wgsLat);
      var dLng = gcj[0] - lng;
      var dLat = gcj[1] - lat;
      if (Math.abs(dLng) < 1e-10 && Math.abs(dLat) < 1e-10) break;
      wgsLng -= dLng;
      wgsLat -= dLat;
    }
    return [wgsLng, wgsLat];
  }

  function gcj02ToBd09(lng, lat) {
    var z = Math.sqrt(lng * lng + lat * lat) + 0.00002 * Math.sin(lat * PI * 3000.0 / 180.0);
    var theta = Math.atan2(lat, lng) + 0.000003 * Math.cos(lng * PI * 3000.0 / 180.0);
    return [z * Math.cos(theta) + 0.0065, z * Math.sin(theta) + 0.006];
  }

  function bd09ToGcj02(lng, lat) {
    var x = lng - 0.0065;
    var y = lat - 0.006;
    var z = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin(y * PI * 3000.0 / 180.0);
    var theta = Math.atan2(y, x) - 0.000003 * Math.cos(x * PI * 3000.0 / 180.0);
    return [z * Math.cos(theta), z * Math.sin(theta)];
  }

  function convertAll(source, lng, lat) {
    var wgs;
    var gcj;
    var bd;
    if (source === 'gcj02') {
      gcj = [lng, lat];
      wgs = gcj02ToWgs84(lng, lat);
      bd = gcj02ToBd09(lng, lat);
    } else if (source === 'bd09') {
      bd = [lng, lat];
      gcj = bd09ToGcj02(lng, lat);
      wgs = gcj02ToWgs84(gcj[0], gcj[1]);
    } else {
      wgs = [lng, lat];
      gcj = wgs84ToGcj02(lng, lat);
      bd = gcj02ToBd09(gcj[0], gcj[1]);
    }
    return { wgs84: wgs, gcj02: gcj, bd09: bd };
  }

  function fmt(n) {
    return Number(n.toFixed(6)).toFixed(6);
  }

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

  var sourceSelect = $('cc-source');
  var lngInput = $('cc-lng');
  var latInput = $('cc-lat');
  var errorBox = $('cc-error');
  var tabs = document.querySelectorAll('#cc-tabs .cc-tab');
  var singlePanel = $('cc-single');
  var batchPanel = $('cc-batch');

  var batchSource = $('cc-batch-source');
  var batchInput = $('cc-batch-input');
  var batchRun = $('cc-batch-run');
  var batchCopy = $('cc-batch-copy');
  var batchError = $('cc-batch-error');
  var batchWrap = $('cc-batch-wrap');
  var batchBody = $('cc-batch-body');

  var latest = null;
  var batchRows = [];

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function validRange(lng, lat) {
    return lng >= -180 && lng <= 180 && lat >= -90 && lat <= 90;
  }

  function renderSingle() {
    var lngText = String(lngInput.value).trim();
    var latText = String(latInput.value).trim();
    if (!lngText || !latText) {
      clearError();
      latest = null;
      ['wgs84', 'gcj02', 'bd09'].forEach(function (key) {
        $(key === 'wgs84' ? 'cc-wgs84' : key === 'gcj02' ? 'cc-gcj02' : 'cc-bd09').textContent = '—';
      });
      return;
    }
    var lng = Number(lngText);
    var lat = Number(latText);
    if (!isFinite(lng) || !isFinite(lat)) {
      showError('请输入有效的经度和纬度');
      latest = null;
      return;
    }
    if (!validRange(lng, lat)) {
      showError('经度范围 -180 ~ 180，纬度范围 -90 ~ 90，请检查输入');
      latest = null;
      return;
    }
    clearError();
    var result = convertAll(sourceSelect.value, lng, lat);
    latest = result;
    ['wgs84', 'gcj02', 'bd09'].forEach(function (key) {
      var pair = result[key];
      var box = $(key === 'wgs84' ? 'cc-wgs84' : key === 'gcj02' ? 'cc-gcj02' : 'cc-bd09');
      box.innerHTML = '<span><b>经度</b>' + fmt(pair[0]) + '</span>' +
        '<span><b>纬度</b>' + fmt(pair[1]) + '</span>';
    });
  }

  function pairText(pair) {
    return fmt(pair[0]) + ',' + fmt(pair[1]);
  }

  lngInput.addEventListener('input', renderSingle);
  latInput.addEventListener('input', renderSingle);
  sourceSelect.addEventListener('change', renderSingle);

  var cardButtons = document.querySelectorAll('[data-copy]');
  for (var c = 0; c < cardButtons.length; c += 1) {
    cardButtons[c].addEventListener('click', function () {
      var key = this.getAttribute('data-copy');
      if (!latest || !latest[key]) {
        UI.toast('请先输入有效坐标');
        return;
      }
      copyText(pairText(latest[key])).then(function () {
        UI.toast('已复制 ' + key.toUpperCase() + ' 坐标');
      }).catch(function () {
        UI.toast('复制失败，请手动选择文本');
      });
    });
  }

  for (var t = 0; t < tabs.length; t += 1) {
    tabs[t].addEventListener('click', function () {
      var mode = this.getAttribute('data-mode');
      for (var i = 0; i < tabs.length; i += 1) {
        var active = tabs[i].getAttribute('data-mode') === mode;
        tabs[i].classList.toggle('active', active);
        tabs[i].setAttribute('aria-selected', active ? 'true' : 'false');
      }
      singlePanel.classList.toggle('hidden', mode !== 'single');
      batchPanel.classList.toggle('hidden', mode !== 'batch');
    });
  }

  function showBatchError(message) {
    batchError.textContent = message;
    batchError.classList.remove('hidden');
  }

  function clearBatchError() {
    batchError.textContent = '';
    batchError.classList.add('hidden');
  }

  function parseBatch(text) {
    var lines = text.split(/\r?\n/);
    var rows = [];
    var errors = [];
    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i].replace(/[，；]/g, ',').replace(/;/g, ',').trim();
      if (!line) continue;
      var tokens = line.split(/[,\s]+/);
      if (tokens.length !== 2) {
        errors.push('第 ' + (i + 1) + ' 行格式应为「经度, 纬度」');
        continue;
      }
      var lng = Number(tokens[0]);
      var lat = Number(tokens[1]);
      if (!isFinite(lng) || !isFinite(lat)) {
        errors.push('第 ' + (i + 1) + ' 行包含无效数字');
        continue;
      }
      if (!validRange(lng, lat)) {
        errors.push('第 ' + (i + 1) + ' 行超出经度 -180~180 / 纬度 -90~90');
        continue;
      }
      rows.push({ lng: lng, lat: lat });
    }
    return { rows: rows, errors: errors };
  }

  function renderBatch() {
    var parsed = parseBatch(String(batchInput.value));
    if (!parsed.rows.length) {
      batchWrap.classList.add('hidden');
      batchBody.innerHTML = '';
      batchRows = [];
      showBatchError(parsed.errors.length ? parsed.errors[0] : '请先输入坐标列表');
      return;
    }
    if (parsed.errors.length) {
      batchWrap.classList.add('hidden');
      batchBody.innerHTML = '';
      batchRows = [];
      var extra = parsed.errors.length > 3 ? '（共 ' + parsed.errors.length + ' 处错误）' : '';
      showBatchError(parsed.errors.slice(0, 3).join('；') + extra);
      return;
    }
    clearBatchError();
    var html = '';
    batchRows = [];
    for (var i = 0; i < parsed.rows.length; i += 1) {
      var row = parsed.rows[i];
      var out = convertAll(batchSource.value, row.lng, row.lat);
      batchRows.push(out);
      html += '<tr><td>' + (i + 1) + '</td>' +
        '<td>' + pairText(out.wgs84) + '</td>' +
        '<td>' + pairText(out.gcj02) + '</td>' +
        '<td>' + pairText(out.bd09) + '</td></tr>';
    }
    batchBody.innerHTML = html;
    batchWrap.classList.remove('hidden');
  }

  batchRun.addEventListener('click', renderBatch);

  batchCopy.addEventListener('click', function () {
    if (!batchRows.length) {
      UI.toast('请先批量转换');
      return;
    }
    var lines = ['序号\tWGS84\tGCJ-02\tBD-09'];
    for (var i = 0; i < batchRows.length; i += 1) {
      lines.push((i + 1) + '\t' + pairText(batchRows[i].wgs84) + '\t' +
        pairText(batchRows[i].gcj02) + '\t' + pairText(batchRows[i].bd09));
    }
    copyText(lines.join('\n')).then(function () {
      UI.toast('已复制 ' + batchRows.length + ' 行结果');
    }).catch(function () {
      UI.toast('复制失败，请手动选择文本');
    });
  });

  renderSingle();
})();
