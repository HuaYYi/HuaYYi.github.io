/* ============================================================
   punycode.js —— RFC 3492 Punycode 编码 / 解码
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var BASE = 36;
  var TMIN = 1;
  var TMAX = 26;
  var SKEW = 38;
  var DAMP = 700;
  var INITIAL_BIAS = 72;
  var INITIAL_N = 128;
  var DELIMITER = '-';
  var MAX_INT = 2147483647;

  var input = $('pn-input');
  var resultBox = $('pn-result');
  var errorBox = $('pn-error');
  var lastAscii = '';
  var lastUnicode = '';

  function ucs2decode(str) {
    var output = [];
    var i = 0;
    while (i < str.length) {
      var value = str.charCodeAt(i);
      i += 1;
      if (value >= 0xD800 && value <= 0xDBFF && i < str.length) {
        var extra = str.charCodeAt(i);
        if ((extra & 0xFC00) === 0xDC00) {
          i += 1;
          value = ((value & 0x3FF) << 10) + (extra & 0x3FF) + 0x10000;
        }
      }
      output.push(value);
    }
    return output;
  }

  function ucs2encode(codePoints) {
    var output = '';
    for (var i = 0; i < codePoints.length; i += 1) {
      var value = codePoints[i];
      if (value > 0xFFFF) {
        value -= 0x10000;
        output += String.fromCharCode((value >>> 10) + 0xD800, (value & 0x3FF) + 0xDC00);
      } else {
        output += String.fromCharCode(value);
      }
    }
    return output;
  }

  function adapt(delta, numPoints, firstTime) {
    var k = 0;
    delta = firstTime ? Math.floor(delta / DAMP) : delta >> 1;
    delta += Math.floor(delta / numPoints);
    while (delta > ((BASE - TMIN) * TMAX) >> 1) {
      delta = Math.floor(delta / (BASE - TMIN));
      k += BASE;
    }
    return Math.floor(k + (BASE - TMIN + 1) * delta / (delta + SKEW));
  }

  function digitToBasic(digit) {
    return digit + 22 + 75 * (digit < 26 ? 1 : 0);
  }

  function basicToDigit(codePoint) {
    if (codePoint - 48 < 10) return codePoint - 22;
    if (codePoint - 65 < 26) return codePoint - 65;
    if (codePoint - 97 < 26) return codePoint - 97;
    return BASE;
  }

  function encode(codePoints) {
    var n = INITIAL_N;
    var delta = 0;
    var bias = INITIAL_BIAS;
    var output = [];
    var inputLength = codePoints.length;
    var i;

    for (i = 0; i < inputLength; i += 1) {
      if (codePoints[i] < 0x80) output.push(codePoints[i]);
    }

    var basicLength = output.length;
    var handledCPCount = basicLength;

    if (basicLength) output.push(45);

    while (handledCPCount < inputLength) {
      var m = Infinity;
      for (i = 0; i < inputLength; i += 1) {
        if (codePoints[i] >= n && codePoints[i] < m) m = codePoints[i];
      }

      delta += (m - n) * (handledCPCount + 1);
      n = m;

      for (i = 0; i < inputLength; i += 1) {
        var cp = codePoints[i];
        if (cp < n) delta += 1;
        if (cp === n) {
          var q = delta;
          for (var k = BASE; ; k += BASE) {
            var t = k <= bias ? TMIN : (k >= bias + TMAX ? TMAX : k - bias);
            if (q < t) break;
            var qMinusT = q - t;
            var baseMinusT = BASE - t;
            output.push(digitToBasic(t + qMinusT % baseMinusT));
            q = Math.floor(qMinusT / baseMinusT);
          }
          output.push(digitToBasic(q));
          bias = adapt(delta, handledCPCount + 1, handledCPCount === basicLength);
          delta = 0;
          handledCPCount += 1;
        }
      }

      delta += 1;
      n += 1;
    }

    var result = '';
    for (i = 0; i < output.length; i += 1) {
      result += String.fromCharCode(output[i]);
    }
    return result;
  }

  function decode(inputText) {
    var output = [];
    var inputLength = inputText.length;
    var i = 0;
    var n = INITIAL_N;
    var bias = INITIAL_BIAS;
    var basic = inputText.lastIndexOf(DELIMITER);
    if (basic < 0) basic = 0;

    for (var j = 0; j < basic; j += 1) {
      var code = inputText.charCodeAt(j);
      if (code >= 0x80) throw new Error('Punycode 中包含非 ASCII 字符');
      output.push(code);
    }

    for (var index = basic > 0 ? basic + 1 : 0; index < inputLength;) {
      var oldi = i;
      var w = 1;
      for (var k = BASE; ; k += BASE) {
        if (index >= inputLength) throw new Error('Punycode 数据不完整');
        var digit = basicToDigit(inputText.charCodeAt(index));
        index += 1;
        if (digit >= BASE) throw new Error('Punycode 中包含非法字符');
        i += digit * w;
        var t = k <= bias ? TMIN : (k >= bias + TMAX ? TMAX : k - bias);
        if (digit < t) break;
        var baseMinusT = BASE - t;
        w *= baseMinusT;
        if (w > MAX_INT) throw new Error('Punycode 数值溢出');
      }

      var out = output.length + 1;
      bias = adapt(i - oldi, out, oldi === 0);
      n += Math.floor(i / out);
      if (n > 0x10FFFF) throw new Error('Punycode 指向无效的 Unicode 码位');
      i %= out;
      output.splice(i, 0, n);
      i += 1;
    }

    return ucs2encode(output);
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
    resultBox.classList.add('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function normalize(raw) {
    var text = String(raw || '').trim();
    text = text.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
    text = text.replace(/^[^/@]*@/, '');
    text = text.replace(/\/.*$/, '');
    text = text.replace(/:\d+$/, '');
    text = text.replace(/\.$/, '');
    return text.toLowerCase();
  }

  function processLabel(label) {
    var item = { raw: label, ascii: '', unicode: '', status: '正常', ok: true };

    if (!label) {
      item.status = '空标签';
      item.ok = false;
      return item;
    }
    if (/^xn--$/i.test(label)) {
      item.status = '无效的 Punycode 标签';
      item.ok = false;
      item.ascii = label;
      item.unicode = '—';
      return item;
    }

    try {
      if (/^xn--/i.test(label)) {
        item.unicode = decode(label.slice(4));
        item.ascii = label;
      } else {
        item.unicode = label;
        var hasNonAscii = /[^\x00-\x7F]/.test(label);
        item.ascii = hasNonAscii ? 'xn--' + encode(ucs2decode(label)) : label.toLowerCase();
      }
    } catch (err) {
      item.status = '编码失败';
      item.ok = false;
      item.ascii = '—';
      item.unicode = label;
      return item;
    }

    if (item.ascii.length > 63) {
      item.status = '超过 63 字符';
      item.ok = false;
    } else if (/[^a-z0-9-]/.test(item.ascii)) {
      item.status = '包含非法字符';
      item.ok = false;
    } else if (/^-|-$/.test(item.ascii)) {
      item.status = '连字符位置无效';
      item.ok = false;
    }
    return item;
  }

  function copyText(text) {
    if (!text) {
      UI.toast('没有可复制的内容');
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        UI.toast('已复制');
      }).catch(function () { legacyCopy(text); });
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

  function renderRow(item) {
    var tr = document.createElement('tr');

    var labelCell = document.createElement('td');
    labelCell.textContent = item.raw || '（空）';
    labelCell.className = 'pn-mono';

    var asciiCell = document.createElement('td');
    asciiCell.textContent = item.ascii || '—';
    asciiCell.className = 'pn-mono';

    var unicodeCell = document.createElement('td');
    unicodeCell.textContent = item.unicode || '—';
    unicodeCell.className = 'pn-mono';

    var statusCell = document.createElement('td');
    statusCell.textContent = item.status;
    statusCell.className = item.ok ? 'pn-good' : 'pn-bad';

    tr.appendChild(labelCell);
    tr.appendChild(asciiCell);
    tr.appendChild(unicodeCell);
    tr.appendChild(statusCell);
    return tr;
  }

  function convert() {
    var domain = normalize(input.value);
    if (!domain) {
      showError('请输入要转换的域名');
      return;
    }
    clearError();

    var labels = domain.split('.');
    var items = labels.map(processLabel);

    lastAscii = items.map(function (item) { return item.ascii; }).join('.');
    lastUnicode = items.map(function (item) { return item.unicode; }).join('.');

    $('pn-ascii').textContent = lastAscii;
    $('pn-unicode').textContent = lastUnicode;

    var rows = $('pn-rows');
    rows.innerHTML = '';
    items.forEach(function (item) {
      rows.appendChild(renderRow(item));
    });

    resultBox.classList.remove('hidden');

    var hasError = items.some(function (item) { return !item.ok; });
    if (lastAscii.length > 253) {
      showError('完整域名的 ASCII 形式超过 253 个字符，可能无法使用');
      resultBox.classList.remove('hidden');
    } else if (hasError) {
      showError('部分标签存在问题，请查看下方逐段结果');
      resultBox.classList.remove('hidden');
    }
  }

  document.querySelector('.pn-result').addEventListener('click', function (e) {
    var button = e.target && e.target.closest ? e.target.closest('[data-copy]') : null;
    if (!button) return;
    copyText(button.getAttribute('data-copy') === 'ascii' ? lastAscii : lastUnicode);
  });

  $('pn-run').addEventListener('click', convert);
  $('pn-input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') convert();
  });
  $('pn-sample').addEventListener('click', function () {
    input.value = '中文.example.com';
    convert();
  });
  $('pn-clear').addEventListener('click', function () {
    input.value = '';
    lastAscii = '';
    lastUnicode = '';
    clearError();
    resultBox.classList.add('hidden');
  });
})();
