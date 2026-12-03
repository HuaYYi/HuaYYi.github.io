/* ============================================================
   fraction-calculator.js —— 分数四则运算
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var aInt = $('fc-a-int');
  var aNum = $('fc-a-num');
  var aDen = $('fc-a-den');
  var bInt = $('fc-b-int');
  var bNum = $('fc-b-num');
  var bDen = $('fc-b-den');
  var opSelect = $('fc-op');
  var errorBox = $('fc-error');
  var fracBox = $('fc-frac');
  var mixedBox = $('fc-mixed');
  var decimalBox = $('fc-decimal');
  var stepsBox = $('fc-steps');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function clearResults() {
    fracBox.textContent = '—';
    mixedBox.textContent = '—';
    decimalBox.textContent = '—';
    stepsBox.textContent = '';
    stepsBox.classList.add('hidden');
  }

  function readInt(text, fallback) {
    var s = String(text).trim();
    if (!s) return fallback;
    if (!/^[+-]?\d+$/.test(s)) return NaN;
    return parseInt(s, 10);
  }

  function gcd(a, b) {
    var x = Math.abs(a);
    var y = Math.abs(b);
    while (y) {
      var t = x % y;
      x = y;
      y = t;
    }
    return x || 1;
  }

  function simplify(n, d) {
    if (n === 0) return { n: 0, d: 1 };
    var g = gcd(n, d);
    var sn = n / g;
    var sd = d / g;
    if (sd < 0) {
      sn = -sn;
      sd = -sd;
    }
    return { n: sn, d: sd };
  }

  function toImproper(intInput, numInput, denInput, label) {
    var whole = readInt(intInput.value, 0);
    var num = readInt(numInput.value, 0);
    var den = readInt(denInput.value, NaN);

    if (isNaN(whole) || isNaN(num)) {
      return { error: '分数 ' + label + ' 的整数和分子必须是整数' };
    }
    if (isNaN(den)) {
      return { error: '分数 ' + label + ' 的分母不能为空' };
    }
    if (den === 0) {
      return { error: '分数 ' + label + ' 的分母不能为 0' };
    }

    var negative = whole < 0 || (whole === 0 && num < 0) || den < 0;
    var absWhole = Math.abs(whole);
    var absNum = Math.abs(num);
    var absDen = Math.abs(den);
    var n = absWhole * absDen + absNum;
    if (negative) n = -n;
    return { n: n, d: absDen };
  }

  function plain(n, d) {
    return d === 1 ? String(n) : n + '/' + d;
  }

  function mixedText(n, d) {
    if (d === 1) return String(n);
    var sign = n < 0 ? '-' : '';
    var absN = Math.abs(n);
    if (absN < d) return sign + absN + '/' + d;
    var whole = Math.floor(absN / d);
    var rem = absN % d;
    if (rem === 0) return sign + whole;
    return sign + whole + ' ' + rem + '/' + d;
  }

  function isTerminating(den) {
    var d = den;
    while (d % 2 === 0) d /= 2;
    while (d % 5 === 0) d /= 5;
    return d === 1;
  }

  function decimalText(n, d) {
    var value = n / d;
    if (isTerminating(d)) {
      return String(Number(value.toFixed(10)));
    }
    return value.toFixed(10) + '…';
  }

  function update() {
    var a = toImproper(aInt, aNum, aDen, 'A');
    if (a.error) {
      showError(a.error);
      clearResults();
      return;
    }
    var b = toImproper(bInt, bNum, bDen, 'B');
    if (b.error) {
      showError(b.error);
      clearResults();
      return;
    }

    var op = opSelect.value;
    var n;
    var d;

    if (op === '+') {
      n = a.n * b.d + b.n * a.d;
      d = a.d * b.d;
    } else if (op === '-') {
      n = a.n * b.d - b.n * a.d;
      d = a.d * b.d;
    } else if (op === '*') {
      n = a.n * b.n;
      d = a.d * b.d;
    } else {
      if (b.n === 0) {
        showError('除数不能为 0');
        clearResults();
        return;
      }
      n = a.n * b.d;
      d = a.d * b.n;
    }

    if (d < 0) {
      n = -n;
      d = -d;
    }

    clearError();
    var result = simplify(n, d);

    fracBox.textContent = plain(result.n, result.d);
    mixedBox.textContent = mixedText(result.n, result.d);
    decimalBox.textContent = decimalText(result.n, result.d);

    var A = plain(a.n, a.d);
    var B = plain(b.n, b.d);
    var steps = '';

    if (op === '+' || op === '-') {
      var common = a.d * b.d;
      var leftNum = a.n * b.d;
      var rightNum = b.n * a.d;
      steps = A + ' ' + op + ' ' + B + ' = ' +
        leftNum + '/' + common + ' ' + op + ' ' + rightNum + '/' + common +
        ' = ' + plain(result.n, result.d);
    } else if (op === '*') {
      steps = A + ' × ' + B + ' = ' + (a.n * b.n) + '/' + (a.d * b.d) +
        ' = ' + plain(result.n, result.d);
    } else {
      var recip = b.d;
      var recipDen = b.n;
      if (recipDen < 0) {
        recip = -recip;
        recipDen = -recipDen;
      }
      steps = A + ' ÷ ' + B + ' = ' + A + ' × ' + plain(recip, recipDen) +
        ' = ' + plain(result.n, result.d);
    }

    stepsBox.textContent = steps;
    stepsBox.classList.remove('hidden');
  }

  var inputs = [aInt, aNum, aDen, bInt, bNum, bDen];
  for (var i = 0; i < inputs.length; i += 1) {
    inputs[i].addEventListener('input', update);
  }
  opSelect.addEventListener('change', update);

  update();
})();
