/* ============================================================
   health-calculator.js —— 健康计算器（BMI / BMR / TDEE）
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var heightInput = $('hc-height');
  var weightInput = $('hc-weight');
  var ageInput = $('hc-age');
  var genderSelect = $('hc-gender');
  var activitySelect = $('hc-activity');
  var summaryBox = $('hc-summary');
  var rangesBox = $('hc-ranges');
  var errorBox = $('hc-error');

  function fmtNum(n) {
    return (Math.round(n * 10) / 10).toFixed(1);
  }

  function bmiCategory(bmi) {
    if (bmi < 18.5) return { name: '偏瘦', cls: 'warn' };
    if (bmi < 24) return { name: '正常', cls: '' };
    if (bmi < 28) return { name: '超重', cls: 'warn' };
    return { name: '肥胖', cls: 'danger' };
  }

  function card(label, value, unit, accent, badge) {
    return '<div class="hc-card' + (accent ? ' accent' : '') + '">' +
      '<div class="hc-label">' + label + '</div>' +
      '<div class="hc-value">' + value +
      (unit ? ' <small>' + unit + '</small>' : '') +
      (badge ? '<span class="hc-badge ' + badge.cls + '">' + badge.name + '</span>' : '') +
      '</div></div>';
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
    summaryBox.innerHTML = '';
    rangesBox.innerHTML = '';
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function readInputs() {
    var height = Number(heightInput.value);
    var weight = Number(weightInput.value);
    var age = Number(ageInput.value);

    if (!isFinite(height) || height < 80 || height > 250) {
      throw new Error('身高需在 80 到 250 cm 之间');
    }
    if (!isFinite(weight) || weight < 20 || weight > 300) {
      throw new Error('体重需在 20 到 300 kg 之间');
    }
    if (!isFinite(age) || age < 10 || age > 120) {
      throw new Error('年龄需在 10 到 120 岁之间');
    }
    return { height: height, weight: weight, age: age };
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

    var meters = data.height / 100;
    var bmi = data.weight / (meters * meters);
    var category = bmiCategory(bmi);

    var bmr = 10 * data.weight + 6.25 * data.height - 5 * data.age +
      (genderSelect.value === 'female' ? -161 : 5);
    var factor = Number(activitySelect.value);
    var tdee = bmr * factor;

    summaryBox.innerHTML =
      card('BMI 指数', fmtNum(bmi), '', true, category) +
      card('基础代谢 BMR', Math.round(bmr), '千卡/日') +
      card('每日总消耗 TDEE', Math.round(tdee), '千卡/日');

    rangesBox.innerHTML =
      '<div class="hc-range">' +
        '<div class="hc-range-name">减脂</div>' +
        '<div class="hc-range-value">' + Math.round(tdee * 0.8) + '–' + Math.round(tdee * 0.9) + ' <small>千卡/日</small></div>' +
        '<div class="hc-range-desc">每日缺口约 10%–20%</div>' +
      '</div>' +
      '<div class="hc-range">' +
        '<div class="hc-range-name">维持</div>' +
        '<div class="hc-range-value">' + Math.round(tdee * 0.95) + '–' + Math.round(tdee * 1.05) + ' <small>千卡/日</small></div>' +
        '<div class="hc-range-desc">保持当前体重</div>' +
      '</div>' +
      '<div class="hc-range">' +
        '<div class="hc-range-name">增肌</div>' +
        '<div class="hc-range-value">' + Math.round(tdee * 1.05) + '–' + Math.round(tdee * 1.15) + ' <small>千卡/日</small></div>' +
        '<div class="hc-range-desc">每日盈余约 5%–15%</div>' +
      '</div>';
  }

  heightInput.addEventListener('input', calculate);
  weightInput.addEventListener('input', calculate);
  ageInput.addEventListener('input', calculate);
  genderSelect.addEventListener('change', calculate);
  activitySelect.addEventListener('change', calculate);

  calculate();
})();
