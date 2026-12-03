/* ============================================================
   loan-calculator.js —— 贷款计算器（等额本息 / 等额本金）
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var amountInput = $('lc-amount');
  var rateInput = $('lc-rate');
  var yearsInput = $('lc-years');
  var typeSelect = $('lc-type');
  var summaryBox = $('lc-summary');
  var tableWrap = $('lc-table-wrap');
  var tableNote = $('lc-table-note');
  var tableBody = $('lc-body');
  var errorBox = $('lc-error');

  function fmtMoney(n) {
    if (!isFinite(n)) return '—';
    var fixed = (Math.round(n * 100) / 100).toFixed(2);
    var parts = fixed.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts[0] + '.' + parts[1];
  }

  function card(label, value, accent) {
    return '<div class="lc-card' + (accent ? ' accent' : '') + '">' +
      '<div class="lc-label">' + label + '</div>' +
      '<div class="lc-value">' + fmtMoney(value) + ' <small>元</small></div>' +
      '</div>';
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
    summaryBox.innerHTML = '';
    tableWrap.classList.add('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function readInputs() {
    var amountWan = Number(amountInput.value);
    var rate = Number(rateInput.value);
    var years = Number(yearsInput.value);

    if (!isFinite(amountWan) || amountWan <= 0) {
      throw new Error('请输入大于 0 的贷款金额');
    }
    if (amountWan > 100000) {
      throw new Error('贷款金额不能超过 100000 万元');
    }
    if (!isFinite(rate) || rate < 0 || rate > 100) {
      throw new Error('年利率需在 0 到 100 之间');
    }
    if (!isFinite(years) || years < 1 || years > 50) {
      throw new Error('贷款年限需在 1 到 50 年之间');
    }
    if (Math.floor(years) !== years) {
      throw new Error('贷款年限请输入整数年');
    }

    return {
      principal: amountWan * 10000,
      monthlyRate: rate / 100 / 12,
      months: Math.round(years * 12),
      type: typeSelect.value
    };
  }

  function renderTable(P, r, n, type, monthly) {
    var rows = '';
    var count = Math.min(12, n);
    var balance = P;
    var principalPart = P / n;

    for (var k = 1; k <= count; k += 1) {
      var interest;
      var principal;
      var payment;
      if (type === 'equal-payment') {
        interest = balance * r;
        principal = monthly - interest;
        if (k === n) principal = balance;
        payment = principal + interest;
      } else {
        principal = principalPart;
        interest = balance * r;
        if (k === n) principal = balance;
        payment = principal + interest;
      }
      balance = balance - principal;
      if (balance < 0.005) balance = 0;

      rows += '<tr>' +
        '<td>' + k + '</td>' +
        '<td>' + fmtMoney(payment) + '</td>' +
        '<td>' + fmtMoney(principal) + '</td>' +
        '<td>' + fmtMoney(interest) + '</td>' +
        '<td>' + fmtMoney(balance) + '</td>' +
        '</tr>';
    }

    tableBody.innerHTML = rows;
    tableNote.textContent = n <= 12 ? '共 ' + n + ' 期，已全部列出' : '共 ' + n + ' 期，此处显示前 12 期';
  }

  function calculate() {
    var data;
    try {
      data = readInputs();
    } catch (err) {
      showError(err.message);
      return;
    }
    clearError();

    var P = data.principal;
    var r = data.monthlyRate;
    var n = data.months;
    var html = '';

    if (data.type === 'equal-payment') {
      var monthly = r === 0 ? P / n : P * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1);
      var total = monthly * n;
      var interestTotal = total - P;

      html += card('每月月供', monthly, true);
      html += card('支付总利息', interestTotal);
      html += card('还款总额', total);

      summaryBox.innerHTML = html;
      renderTable(P, r, n, data.type, monthly);
    } else {
      var principalPart = P / n;
      var firstPayment = principalPart + P * r;
      var decrease = principalPart * r;
      var lastPayment = principalPart + principalPart * r;
      var totalInterest = r * P * (n + 1) / 2;
      var totalPayment = P + totalInterest;

      html += card('首月月供', firstPayment, true);
      html += card('每月递减', decrease);
      html += card('末月月供', lastPayment);
      html += card('支付总利息', totalInterest);
      html += card('还款总额', totalPayment);

      summaryBox.innerHTML = html;
      renderTable(P, r, n, data.type, 0);
    }

    tableWrap.classList.remove('hidden');
  }

  amountInput.addEventListener('input', calculate);
  rateInput.addEventListener('input', calculate);
  yearsInput.addEventListener('input', calculate);
  typeSelect.addEventListener('change', calculate);

  calculate();
})();
