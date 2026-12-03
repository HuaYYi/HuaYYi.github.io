/* ============================================================
   tax-calculator.js —— 个税计算器（累计预扣预缴法）
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  /* 综合所得年度税率表（元） */
  var BRACKETS = [
    { limit: 36000, rate: 0.03, deduct: 0 },
    { limit: 144000, rate: 0.10, deduct: 2520 },
    { limit: 300000, rate: 0.20, deduct: 16920 },
    { limit: 420000, rate: 0.25, deduct: 31920 },
    { limit: 660000, rate: 0.30, deduct: 52920 },
    { limit: 960000, rate: 0.35, deduct: 85920 },
    { limit: Infinity, rate: 0.45, deduct: 181920 }
  ];

  var incomeInput = $('tc-income');
  var socialInput = $('tc-social');
  var extraInput = $('tc-extra');
  var thresholdInput = $('tc-threshold');
  var summaryBox = $('tc-summary');
  var tableWrap = $('tc-table-wrap');
  var tableBody = $('tc-body');
  var errorBox = $('tc-error');

  function fmtMoney(n) {
    if (!isFinite(n)) return '—';
    var fixed = (Math.round(n * 100) / 100).toFixed(2);
    var parts = fixed.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts[0] + '.' + parts[1];
  }

  function card(label, value, accent) {
    return '<div class="tc-card' + (accent ? ' accent' : '') + '">' +
      '<div class="tc-label">' + label + '</div>' +
      '<div class="tc-value">' + fmtMoney(value) + ' <small>元</small></div>' +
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

  function bracketOf(taxable) {
    for (var i = 0; i < BRACKETS.length; i += 1) {
      if (taxable <= BRACKETS[i].limit) return BRACKETS[i];
    }
    return BRACKETS[BRACKETS.length - 1];
  }

  function readInputs() {
    var income = Number(incomeInput.value);
    var social = Number(socialInput.value);
    var extra = Number(extraInput.value);
    var threshold = Number(thresholdInput.value);

    if (!isFinite(income) || income <= 0) {
      throw new Error('请输入大于 0 的月收入');
    }
    if (!isFinite(social) || social < 0) {
      throw new Error('个人五险一金不能为负数');
    }
    if (!isFinite(extra) || extra < 0) {
      throw new Error('专项附加扣除不能为负数');
    }
    if (!isFinite(threshold) || threshold < 0) {
      throw new Error('起征点不能为负数');
    }
    return { income: income, social: social, extra: extra, threshold: threshold };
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

    var monthlyDeduction = data.social + data.extra + data.threshold;
    var monthlyTaxable = data.income - monthlyDeduction;
    var prevCumulativeTax = 0;
    var rows = '';
    var annualTax = 0;

    for (var month = 1; month <= 12; month += 1) {
      var cumulativeTaxable = monthlyTaxable * month;
      if (cumulativeTaxable < 0) cumulativeTaxable = 0;

      var bracket = cumulativeTaxable > 0 ? bracketOf(cumulativeTaxable) : { rate: 0, deduct: 0 };
      var cumulativeTax = cumulativeTaxable > 0
        ? cumulativeTaxable * bracket.rate - bracket.deduct
        : 0;
      if (cumulativeTax < 0) cumulativeTax = 0;

      var monthTax = cumulativeTax - prevCumulativeTax;
      if (monthTax < 0) monthTax = 0;
      prevCumulativeTax = cumulativeTax;

      var net = data.income - data.social - data.extra - monthTax;

      rows += '<tr>' +
        '<td>' + month + ' 月</td>' +
        '<td>' + fmtMoney(cumulativeTaxable) + '</td>' +
        '<td>' + (bracket.rate * 100).toFixed(0) + '%</td>' +
        '<td>' + fmtMoney(bracket.deduct) + '</td>' +
        '<td>' + fmtMoney(monthTax) + '</td>' +
        '<td>' + fmtMoney(net) + '</td>' +
        '</tr>';

      if (month === 12) annualTax = cumulativeTax;
    }

    var annualNet = 12 * (data.income - data.social - data.extra) - annualTax;

    summaryBox.innerHTML =
      card('全年个税合计', annualTax, true) +
      card('全年实发合计', annualNet) +
      card('月均实发', annualNet / 12);

    tableBody.innerHTML = rows;
    tableWrap.classList.remove('hidden');
  }

  incomeInput.addEventListener('input', calculate);
  socialInput.addEventListener('input', calculate);
  extraInput.addEventListener('input', calculate);
  thresholdInput.addEventListener('input', calculate);

  calculate();
})();
