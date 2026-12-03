/* ============================================================
   date-calculator.js —— 日期计算器（间隔 / 推算 / 年龄）
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var WEEK_NAMES = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  var DAY_MS = 86400000;

  var startInput = $('dc-start');
  var endInput = $('dc-end');
  var includeCheck = $('dc-include');
  var diffOut = $('dc-diff-out');
  var diffError = $('dc-diff-error');

  var baseInput = $('dc-base');
  var dirSelect = $('dc-dir');
  var amountInput = $('dc-amount');
  var unitSelect = $('dc-unit');
  var addOut = $('dc-add-out');
  var addError = $('dc-add-error');

  var birthInput = $('dc-birth');
  var ageOut = $('dc-age-out');
  var ageError = $('dc-age-error');

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function fmtDate(ymd) {
    return ymd.y + '-' + pad2(ymd.m) + '-' + pad2(ymd.d);
  }

  function parseDate(text) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || ''));
    if (!match) return null;
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    var date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day) {
      return null;
    }
    return { y: year, m: month, d: day };
  }

  function toUTC(ymd) {
    return Date.UTC(ymd.y, ymd.m - 1, ymd.d);
  }

  function dayDiff(a, b) {
    return Math.round((toUTC(b) - toUTC(a)) / DAY_MS);
  }

  function daysInMonth(year, month) {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
  }

  function weekName(ymd) {
    return WEEK_NAMES[new Date(toUTC(ymd)).getUTCDay()];
  }

  function diffMonths(a, b) {
    var months = (b.y - a.y) * 12 + (b.m - a.m);
    if (b.d < a.d) months -= 1;
    return months;
  }

  function addDays(ymd, days) {
    var date = new Date(toUTC(ymd) + days * DAY_MS);
    return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() };
  }

  function addMonths(ymd, count) {
    var total = ymd.y * 12 + (ymd.m - 1) + count;
    var year = Math.floor(total / 12);
    var month = total % 12;
    if (month < 0) {
      month += 12;
      year -= 1;
    }
    var day = Math.min(ymd.d, daysInMonth(year, month + 1));
    return { y: year, m: month + 1, d: day };
  }

  function todayYmd() {
    var now = new Date();
    return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
  }

  function setPlaceholder(box, text) {
    box.className = 'dc-out empty';
    box.textContent = text;
  }

  function setRows(box, rows) {
    var html = '';
    rows.forEach(function (row) {
      html += '<div class="dc-row">' +
        '<span class="dc-key">' + row[0] + '</span>' +
        '<span class="dc-val">' + row[1] + '</span>' +
        '</div>';
    });
    box.innerHTML = html;
    box.className = 'dc-out highlight';
  }

  function setError(box, message) {
    box.textContent = message;
    box.classList.remove('hidden');
  }

  function clearError(box) {
    box.textContent = '';
    box.classList.add('hidden');
  }

  function calcDiff() {
    clearError(diffError);
    var start = parseDate(startInput.value);
    var end = parseDate(endInput.value);

    if (!start || !end) {
      setPlaceholder(diffOut, '请选择开始和结束日期');
      return;
    }

    var total = dayDiff(start, end);
    if (total < 0) {
      setPlaceholder(diffOut, '请检查日期');
      setError(diffError, '结束日期不能早于开始日期');
      return;
    }

    var days = total + (includeCheck.checked ? 1 : 0);
    var months = diffMonths(start, end);
    var weeks = days / 7;

    setRows(diffOut, [
      ['相差天数', days + ' 天' + (includeCheck.checked ? ' <em>（含首日）</em>' : '')],
      ['约合周数', weeks.toFixed(2) + ' 周'],
      ['整月数', months + ' 个月'],
      ['约合年数', (months / 12).toFixed(2) + ' 年']
    ]);
  }

  function calcAdd() {
    clearError(addError);
    var base = parseDate(baseInput.value);
    if (!base) {
      setPlaceholder(addOut, '请选择基准日期');
      return;
    }

    var amount = Number(amountInput.value);
    if (!isFinite(amount) || amount < 0 || Math.floor(amount) !== amount || amount > 100000) {
      setPlaceholder(addOut, '请输入 0 到 100000 之间的整数');
      setError(addError, '推算数量需为 0 到 100000 之间的整数');
      return;
    }

    var direction = Number(dirSelect.value) === -1 ? -1 : 1;
    var count = direction * amount;
    var unit = unitSelect.value;
    var result;

    if (unit === 'week') {
      result = addDays(base, count * 7);
    } else if (unit === 'month') {
      result = addMonths(base, count);
    } else {
      result = addDays(base, count);
    }

    setRows(addOut, [
      ['结果日期', fmtDate(result)],
      ['星期', weekName(result)]
    ]);
  }

  function calcAge() {
    clearError(ageError);
    var birth = parseDate(birthInput.value);
    if (!birth) {
      setPlaceholder(ageOut, '选择出生日期后显示年龄信息');
      return;
    }

    var today = todayYmd();
    var totalDays = dayDiff(birth, today);
    if (totalDays < 0) {
      setPlaceholder(ageOut, '请检查出生日期');
      setError(ageError, '出生日期不能晚于今天');
      return;
    }

    var years = today.y - birth.y;
    if (today.m < birth.m || (today.m === birth.m && today.d < birth.d)) {
      years -= 1;
    }
    var totalMonths = diffMonths(birth, today);

    var next = {
      y: today.y,
      m: birth.m,
      d: Math.min(birth.d, daysInMonth(today.y, birth.m))
    };
    if (dayDiff(today, next) < 0) {
      var nextYear = today.y + 1;
      next = {
        y: nextYear,
        m: birth.m,
        d: Math.min(birth.d, daysInMonth(nextYear, birth.m))
      };
    }
    var countdown = dayDiff(today, next);

    setRows(ageOut, [
      ['周岁', years + ' 岁'],
      ['总月数', totalMonths + ' 个月'],
      ['总天数', totalDays + ' 天'],
      ['下次生日', fmtDate(next) + ' <em>' + weekName(next) + '</em>'],
      ['生日倒计时', countdown === 0 ? '就是今天' : countdown + ' 天']
    ]);
  }

  startInput.addEventListener('input', calcDiff);
  endInput.addEventListener('input', calcDiff);
  includeCheck.addEventListener('change', calcDiff);

  baseInput.addEventListener('input', calcAdd);
  dirSelect.addEventListener('change', calcAdd);
  amountInput.addEventListener('input', calcAdd);
  unitSelect.addEventListener('change', calcAdd);

  birthInput.addEventListener('input', calcAge);

  var today = todayYmd();
  var todayText = fmtDate(today);
  startInput.value = todayText;
  endInput.value = todayText;
  baseInput.value = todayText;

  calcDiff();
  calcAdd();
  calcAge();
})();
