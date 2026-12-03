/* ============================================================
   crontab.js —— 5 字段 crontab 表达式解析与下次执行时间
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var FIELD_DEFS = [
    { name: '分钟', min: 0, max: 59 },
    { name: '小时', min: 0, max: 23 },
    { name: '日', min: 1, max: 31 },
    { name: '月', min: 1, max: 12 },
    { name: '星期', min: 0, max: 7 }
  ];

  var WEEK = ['日', '一', '二', '三', '四', '五', '六'];

  var input = $('cron-input');
  var errorBox = $('cron-error');
  var descBox = $('cron-desc');
  var body = $('cron-body');
  var presets = document.querySelectorAll('#cron-presets [data-expr]');

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  /* 解析单个字段，返回 { raw, values, match }；失败时返回 { error } */
  function parseField(text, def) {
    if (!text) return { error: def.name + '字段不能为空' };
    var items = text.split(',');
    var set = {};
    for (var k = 0; k < items.length; k += 1) {
      var item = items[k];
      var m = item.match(/^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/);
      if (!m) {
        return { error: def.name + '字段格式错误：「' + item + '」' };
      }
      var step = m[3] === undefined ? 1 : Number(m[3]);
      if (step < 1) {
        return { error: def.name + '字段步长必须大于 0：' + item };
      }
      var start;
      var end;
      if (m[1] === '*') {
        start = def.min;
        end = def.max;
      } else {
        start = Number(m[1]);
        if (m[2] !== undefined) {
          end = Number(m[2]);
        } else if (m[3] !== undefined) {
          end = def.max;
        } else {
          end = start;
        }
      }
      if (start < def.min || start > def.max) {
        return { error: def.name + '字段超出范围（' + def.min + '–' + def.max + '）：' + start };
      }
      if (end < def.min || end > def.max) {
        return { error: def.name + '字段超出范围（' + def.min + '–' + def.max + '）：' + end };
      }
      if (start > end) {
        return { error: def.name + '字段范围起点大于终点：' + item };
      }
      for (var v = start; v <= end; v += step) {
        set[v] = true;
      }
    }

    var values = [];
    var match = {};
    var key;
    if (def.name === '星期') {
      for (key in set) {
        if (!set.hasOwnProperty(key)) continue;
        var val = Number(key);
        var normalized = val === 7 ? 0 : val;
        match[normalized] = true;
      }
      for (var w = 0; w <= 6; w += 1) {
        if (match[w]) values.push(w);
      }
    } else {
      for (key in set) {
        if (set.hasOwnProperty(key)) values.push(Number(key));
      }
      values.sort(function (a, b) { return a - b; });
      for (var i = 0; i < values.length; i += 1) {
        match[values[i]] = true;
      }
    }
    return { raw: text, values: values, match: match };
  }

  function fmtDate(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
      ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function weekName(d) {
    return '周' + WEEK[d.getDay()];
  }

  function isSingleValue(raw, min, max) {
    if (!/^\d+$/.test(raw)) return false;
    var n = Number(raw);
    return n >= min && n <= max;
  }

  function describe(rawParts) {
    var mi = rawParts[0];
    var ho = rawParts[1];
    var da = rawParts[2];
    var mo = rawParts[3];
    var dw = rawParts[4];

    if (mi === '*' && ho === '*' && da === '*' && mo === '*' && dw === '*') {
      return '每分钟执行一次';
    }
    if (/^\*\/\d+$/.test(mi) && ho === '*' && da === '*' && mo === '*' && dw === '*') {
      return '每 ' + Number(mi.slice(2)) + ' 分钟执行一次';
    }
    if (mi === '0' && ho === '*' && da === '*' && mo === '*' && dw === '*') {
      return '每小时整点执行一次';
    }

    if (isSingleValue(mi, 0, 59) && isSingleValue(ho, 0, 23)) {
      var time = pad2(Number(ho)) + ':' + pad2(Number(mi));
      if (da === '*' && mo === '*' && dw === '*') {
        return '每天 ' + time + ' 执行';
      }
      if (da === '*' && mo === '*' && isSingleValue(dw, 0, 7)) {
        return '每周' + WEEK[Number(dw) % 7] + ' ' + time + ' 执行';
      }
      if (isSingleValue(da, 1, 31) && mo === '*' && dw === '*') {
        return '每月 ' + Number(da) + ' 日 ' + time + ' 执行';
      }
    }

    var segs = [];
    if (mo !== '*') segs.push('月份 ' + mo);
    if (da !== '*') segs.push('日期 ' + da);
    if (dw !== '*') segs.push('星期 ' + dw);
    if (ho !== '*') segs.push('小时 ' + ho);
    if (mi !== '*') segs.push('分钟 ' + mi);
    return '触发条件：' + segs.join('，');
  }

  function nextRuns(fields, count) {
    var minutes = fields[0].match;
    var hours = fields[1].match;
    var days = fields[2].match;
    var months = fields[3].match;
    var dows = fields[4].match;
    var dayRestricted = fields[2].raw !== '*';
    var dowRestricted = fields[4].raw !== '*';

    var now = new Date();
    var cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate(),
      now.getHours(), now.getMinutes() + 1, 0, 0);
    var limit = new Date(now.getTime());
    limit.setFullYear(limit.getFullYear() + 5);

    var out = [];
    var guard = 0;

    while (out.length < count && cursor.getTime() <= limit.getTime() && guard < 3000000) {
      guard += 1;
      var month = cursor.getMonth() + 1;
      var day = cursor.getDate();
      var dow = cursor.getDay();
      var dateOk;

      if (dayRestricted && dowRestricted) {
        dateOk = !!days[day] || !!dows[dow];
      } else if (dayRestricted) {
        dateOk = !!days[day];
      } else if (dowRestricted) {
        dateOk = !!dows[dow];
      } else {
        dateOk = true;
      }

      if (!months[month] || !dateOk) {
        cursor.setDate(cursor.getDate() + 1);
        cursor.setHours(0, 0, 0, 0);
        continue;
      }

      if (hours[cursor.getHours()] && minutes[cursor.getMinutes()]) {
        out.push(new Date(cursor.getTime()));
      }
      cursor.setMinutes(cursor.getMinutes() + 1, 0, 0);
    }
    return out;
  }

  function update() {
    var raw = String(input.value).trim();
    body.innerHTML = '';

    if (!raw) {
      showError('请输入 crontab 表达式');
      descBox.textContent = '—';
      return;
    }

    var parts = raw.split(/\s+/);
    if (parts.length !== 5) {
      showError('表达式需要 5 个字段（分 时 日 月 周），当前为 ' + parts.length + ' 个');
      descBox.textContent = '—';
      return;
    }

    var fields = [];
    for (var i = 0; i < 5; i += 1) {
      var parsed = parseField(parts[i], FIELD_DEFS[i]);
      if (parsed.error) {
        showError(parsed.error);
        descBox.textContent = '—';
        return;
      }
      fields.push(parsed);
    }

    clearError();
    descBox.innerHTML = '<b>表达式含义：</b>' + UI.esc(describe(parts));

    var runs = nextRuns(fields, 10);
    if (!runs.length) {
      showError('未来 5 年内没有匹配的执行时间，请检查日期、月份与星期的组合');
      return;
    }

    var html = '';
    for (var r = 0; r < runs.length; r += 1) {
      html += '<tr><td>' + (r + 1) + '</td>' +
        '<td class="cron-time">' + fmtDate(runs[r]) + '</td>' +
        '<td>' + weekName(runs[r]) + '</td></tr>';
    }
    body.innerHTML = html;
  }

  var timer = null;
  input.addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(update, 150);
  });

  for (var p = 0; p < presets.length; p += 1) {
    presets[p].addEventListener('click', function () {
      input.value = this.getAttribute('data-expr');
      clearTimeout(timer);
      update();
    });
  }

  update();
})();
