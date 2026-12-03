/* ============================================================
   timestamp.js —— 时间戳与日期互转
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var tzBody = $('ts-tz-body');
  var dateError = $('ts-date-error');
  var dateOutput = $('ts-date-output');
  var tsError = $('ts-ts-error');
  var tsOutput = $('ts-ts-output');

  var ZONES = [
    { name: '本地', zone: null },
    { name: 'UTC', zone: 'UTC' },
    { name: 'Asia/Tokyo（东京）', zone: 'Asia/Tokyo' },
    { name: 'America/New_York（纽约）', zone: 'America/New_York' }
  ];

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function pad3(n) {
    if (n < 10) return '00' + n;
    if (n < 100) return '0' + n;
    return String(n);
  }

  function formatLocal(date) {
    return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate()) +
      ' ' + pad2(date.getHours()) + ':' + pad2(date.getMinutes()) + ':' + pad2(date.getSeconds()) +
      '.' + pad3(date.getMilliseconds());
  }

  function formatUtc(date) {
    return date.getUTCFullYear() + '-' + pad2(date.getUTCMonth() + 1) + '-' + pad2(date.getUTCDate()) +
      ' ' + pad2(date.getUTCHours()) + ':' + pad2(date.getUTCMinutes()) + ':' + pad2(date.getUTCSeconds()) +
      '.' + pad3(date.getUTCMilliseconds()) + ' UTC';
  }

  function tzText(date, zone) {
    if (!zone) return formatLocal(date);
    try {
      return new Intl.DateTimeFormat('zh-CN', {
        timeZone: zone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      }).format(date).replace(/\//g, '-');
    } catch (err) {
      return '该时区不可用';
    }
  }

  function copyText(text) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        UI.toast('已复制');
      }).catch(function () {
        legacyCopy(text);
      });
      return;
    }
    legacyCopy(text);
  }

  function legacyCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand('copy');
      UI.toast('已复制');
    } catch (err) {
      UI.toast('复制失败，请手动选择复制');
    }
    document.body.removeChild(area);
  }

  function showError(box, message) {
    box.textContent = message;
    box.classList.remove('hidden');
  }

  function clearError(box) {
    box.textContent = '';
    box.classList.add('hidden');
  }

  function tick() {
    var now = new Date();
    $('ts-now-s').textContent = String(Math.floor(now.getTime() / 1000));
    $('ts-now-ms').textContent = String(now.getTime());
    $('ts-now-local').textContent = formatLocal(now);

    var rows = [];
    ZONES.forEach(function (item) {
      rows.push('<tr><td class="ts-tz-name">' + UI.esc(item.name) + '</td>' +
        '<td class="ts-tz-time">' + UI.esc(tzText(now, item.zone)) + '</td></tr>');
    });
    tzBody.innerHTML = rows.join('');
  }

  function parseTimestamp(text) {
    var raw = String(text || '').trim();
    if (!raw) throw new Error('请输入时间戳');

    var negative = raw.charAt(0) === '-';
    var digits = negative ? raw.slice(1) : raw;
    if (!/^\d+$/.test(digits)) throw new Error('时间戳只能是整数数字，例如 1700000000');

    var value = Number(raw);
    if (!isFinite(value)) throw new Error('时间戳超出可处理范围');

    var ms = digits.length > 10 ? value : value * 1000;
    var date = new Date(ms);
    if (isNaN(date.getTime())) throw new Error('无法识别该时间戳');

    return { date: date, unit: digits.length > 10 ? '毫秒' : '秒' };
  }

  function lineHtml(key, value, copyValue) {
    return '<div class="ts-line">' +
      '<span class="ts-key">' + UI.esc(key) + '</span>' +
      '<span class="ts-val">' + UI.esc(value) + '</span>' +
      (copyValue ? '<button type="button" class="ts-copy" data-copy="' + UI.esc(copyValue) + '">复制</button>' : '') +
      '</div>';
  }

  function convertDate() {
    clearError(dateError);
    dateOutput.classList.add('hidden');
    var result;
    try {
      result = parseTimestamp($('ts-input-value').value);
    } catch (err) {
      showError(dateError, err.message);
      return;
    }

    var date = result.date;
    dateOutput.innerHTML =
      lineHtml('识别为', result.unit + '时间戳', '') +
      lineHtml('本地时间', formatLocal(date), formatLocal(date)) +
      lineHtml('UTC 时间', formatUtc(date), formatUtc(date)) +
      lineHtml('ISO 8601', date.toISOString(), date.toISOString()) +
      lineHtml('秒', String(Math.floor(date.getTime() / 1000)), String(Math.floor(date.getTime() / 1000))) +
      lineHtml('毫秒', String(date.getTime()), String(date.getTime()));
    dateOutput.classList.remove('hidden');
  }

  function convertTimestamp() {
    clearError(tsError);
    tsOutput.classList.add('hidden');

    var value = $('ts-date-input').value;
    if (!value) {
      showError(tsError, '请选择日期和时间');
      return;
    }

    var date = new Date(value);
    if (isNaN(date.getTime())) {
      showError(tsError, '日期格式无效，请重新选择');
      return;
    }

    var ms = String(date.getTime());
    var sec = String(Math.floor(date.getTime() / 1000));

    tsOutput.innerHTML =
      lineHtml('秒', sec, sec) +
      lineHtml('毫秒', ms, ms) +
      lineHtml('本地时间', formatLocal(date), formatLocal(date)) +
      lineHtml('UTC 时间', formatUtc(date), formatUtc(date));
    tsOutput.classList.remove('hidden');
  }

  function initDefaultDate() {
    var now = new Date();
    $('ts-date-input').value = now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate()) +
      'T' + pad2(now.getHours()) + ':' + pad2(now.getMinutes()) + ':' + pad2(now.getSeconds());
  }

  document.addEventListener('click', function (e) {
    var target = e.target;
    if (!target || !target.getAttribute) return;
    var value = target.getAttribute('data-copy');
    if (value) copyText(value);
  });

  $('ts-copy-s').addEventListener('click', function () {
    copyText($('ts-now-s').textContent);
  });
  $('ts-copy-ms').addEventListener('click', function () {
    copyText($('ts-now-ms').textContent);
  });
  $('ts-convert-date').addEventListener('click', convertDate);
  $('ts-convert-ts').addEventListener('click', convertTimestamp);
  $('ts-input-value').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') convertDate();
  });

  initDefaultDate();
  tick();
  setInterval(tick, 1000);
})();
