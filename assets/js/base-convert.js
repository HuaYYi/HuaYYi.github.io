/* ============================================================
   base-convert.js —— 进制转换 + 中文大写金额
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
  var COMMON_BASES = [2, 8, 10, 16, 36];

  var valueInput = $('bc-value');
  var baseSelect = $('bc-base');
  var customInput = $('bc-custom');
  var customField = $('bc-custom-field');
  var listBox = $('bc-list');
  var emptyBox = $('bc-empty');
  var errorBox = $('bc-error');

  var amountInput = $('bc-amount');
  var amountOut = $('bc-amount-out');
  var amountError = $('bc-amount-error');
  var amountCopy = $('bc-amount-copy');

  var lastAmount = '';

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

  function copyValue(text) {
    copyText(text).then(function () {
      UI.toast('已复制');
    }).catch(function () {
      UI.toast('复制失败，请手动选择文本');
    });
  }

  /* ---------- 进制解析与输出 ---------- */

  function parseBig(raw, base) {
    var text = String(raw).replace(/\s+/g, '').toLowerCase();
    var negative = false;

    if (text.charAt(0) === '-') {
      negative = true;
      text = text.slice(1);
    } else if (text.charAt(0) === '+') {
      text = text.slice(1);
    }
    if (!text) throw new Error('请输入数值');
    if (base < 2 || base > 36) throw new Error('进制需要在 2 到 36 之间');

    var bigBase = BigInt(base);
    var result = BigInt(0);
    for (var i = 0; i < text.length; i += 1) {
      var digit = ALPHABET.indexOf(text.charAt(i));
      if (digit < 0 || digit >= base) {
        throw new Error('「' + text.charAt(i) + '」不是 ' + base + ' 进制的有效字符');
      }
      result = result * bigBase + BigInt(digit);
    }
    return negative ? -result : result;
  }

  function toBase(value, base) {
    var negative = value < BigInt(0);
    var n = negative ? -value : value;
    if (n === BigInt(0)) return '0';

    var bigBase = BigInt(base);
    var out = '';
    while (n > BigInt(0)) {
      var digit = Number(n % bigBase);
      out = ALPHABET.charAt(digit) + out;
      n = n / bigBase;
    }
    return (negative ? '-' : '') + out;
  }

  function currentBase() {
    if (baseSelect.value === 'custom') {
      var b = Math.floor(Number(customInput.value));
      if (!isFinite(b) || b < 2 || b > 36) {
        throw new Error('自定义进制需要是 2 到 36 之间的整数');
      }
      return b;
    }
    return Number(baseSelect.value);
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function renderOutputs(pairs) {
    listBox.innerHTML = '';
    pairs.forEach(function (pair) {
      var row = document.createElement('div');
      row.className = 'base-row';

      var label = document.createElement('span');
      label.className = 'base-label';
      label.textContent = pair.base + ' 进制';

      var code = document.createElement('code');
      code.textContent = pair.value;

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-sm';
      btn.textContent = '复制';
      btn.addEventListener('click', function () { copyValue(pair.value); });

      row.appendChild(label);
      row.appendChild(code);
      row.appendChild(btn);
      listBox.appendChild(row);
    });
  }

  function convert() {
    clearError();
    var raw = valueInput.value;

    if (!raw.trim()) {
      listBox.innerHTML = '';
      emptyBox.classList.remove('hidden');
      return;
    }

    var base;
    try {
      base = currentBase();
    } catch (err) {
      showError(err.message);
      return;
    }

    var value;
    try {
      value = parseBig(raw, base);
    } catch (err) {
      showError(err.message);
      return;
    }

    var pairs = COMMON_BASES.map(function (b) {
      return { base: b, value: toBase(value, b) };
    });
    if (COMMON_BASES.indexOf(base) === -1) {
      pairs.push({ base: base, value: toBase(value, base) });
    }

    emptyBox.classList.add('hidden');
    renderOutputs(pairs);
  }

  /* ---------- 中文大写金额 ---------- */

  var CN_DIGITS = ['零', '壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖'];
  var CN_SMALL_UNITS = ['', '拾', '佰', '仟'];
  var CN_GROUP_UNITS = ['', '万', '亿', '万亿', '亿亿'];

  function groupToCn(group) {
    var digits = [];
    var rest = group;
    for (var i = 0; i < 4; i += 1) {
      digits[i] = rest % 10;
      rest = Math.floor(rest / 10);
    }

    var out = '';
    var pendingZero = false;
    for (var p = 3; p >= 0; p -= 1) {
      var digit = digits[p];
      if (digit === 0) {
        if (out) pendingZero = true;
      } else {
        if (pendingZero) {
          out += CN_DIGITS[0];
          pendingZero = false;
        }
        out += CN_DIGITS[digit] + CN_SMALL_UNITS[p];
      }
    }
    return out;
  }

  function intToCn(intText) {
    var text = String(intText).replace(/^0+/, '');
    if (!text) return '零';

    var groups = [];
    while (text.length > 0) {
      groups.unshift(text.slice(-4));
      text = text.slice(0, -4);
    }

    var out = '';
    var needZero = false;
    for (var i = 0; i < groups.length; i += 1) {
      var groupValue = parseInt(groups[i], 10);
      var groupIndex = groups.length - 1 - i;

      if (groupValue === 0) {
        if (out) needZero = true;
        continue;
      }
      if (out && (needZero || groupValue < 1000)) {
        out += CN_DIGITS[0];
      }
      out += groupToCn(groupValue) + CN_GROUP_UNITS[groupIndex];
      needZero = false;
    }
    return out;
  }

  function amountToCn(raw) {
    var text = String(raw).trim().replace(/[,，\s]/g, '');
    if (!text) throw new Error('请输入金额');

    var negative = false;
    if (text.charAt(0) === '-') {
      negative = true;
      text = text.slice(1);
    } else if (text.charAt(0) === '+') {
      text = text.slice(1);
    }

    if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(text)) {
      throw new Error('请输入有效金额，最多保留两位小数');
    }

    var parts = text.split('.');
    var intPart = parts[0] || '0';
    var decPart = (parts[1] || '') + '00';
    if (intPart.length > 18) {
      throw new Error('金额过大，暂支持 18 位整数');
    }

    var jiao = Number(decPart.charAt(0));
    var fen = Number(decPart.charAt(1));
    var out = intToCn(intPart) + '元';

    if (jiao === 0 && fen === 0) {
      out += '整';
    } else {
      if (jiao > 0) out += CN_DIGITS[jiao] + '角';
      if (fen > 0) {
        if (jiao === 0) out += CN_DIGITS[0];
        out += CN_DIGITS[fen] + '分';
      } else {
        out += '整';
      }
    }

    if (negative && !(intPart === '0' && jiao === 0 && fen === 0)) {
      out = '负' + out;
    }
    return out;
  }

  function updateAmount() {
    amountError.classList.add('hidden');
    amountError.textContent = '';

    var raw = amountInput.value;
    if (!raw.trim()) {
      lastAmount = '';
      amountOut.textContent = '输入金额后显示中文大写，例如：壹仟贰佰叁拾肆元伍角陆分';
      amountOut.classList.add('empty');
      return;
    }

    try {
      lastAmount = amountToCn(raw);
      amountOut.textContent = lastAmount;
      amountOut.classList.remove('empty');
    } catch (err) {
      lastAmount = '';
      amountOut.textContent = '—';
      amountOut.classList.add('empty');
      amountError.textContent = err.message;
      amountError.classList.remove('hidden');
    }
  }

  /* ---------- 事件绑定 ---------- */

  baseSelect.addEventListener('change', function () {
    customField.classList.toggle('hidden', baseSelect.value !== 'custom');
    convert();
  });

  valueInput.addEventListener('input', convert);
  customInput.addEventListener('input', convert);
  amountInput.addEventListener('input', updateAmount);

  amountCopy.addEventListener('click', function () {
    if (!lastAmount) {
      UI.toast('请先输入有效金额');
      return;
    }
    copyValue(lastAmount);
  });

  convert();
  updateAmount();
})();
