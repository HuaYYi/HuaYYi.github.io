/* ============================================================
   pinyin.js —— 汉字转拼音
   依赖：pinyin-pro（全局 pinyinPro）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var input = $('py-input');
  var output = $('py-output');
  var toneSelect = $('py-tone');
  var firstOnly = $('py-first');
  var spaceSep = $('py-space');
  var inCount = $('py-in-count');
  var outCount = $('py-out-count');
  var convertBtn = $('py-convert');
  var errorBox = $('py-error');
  var timer = null;

  var SAMPLE = '中国人民热爱和平，欢迎使用拼音转换工具。';

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function convert() {
    var text = input.value;
    inCount.textContent = text.length + ' 字';

    if (!text) {
      output.value = '';
      outCount.textContent = '0 字符';
      clearError();
      return;
    }

    if (!window.pinyinPro || typeof window.pinyinPro.pinyin !== 'function') {
      showError('拼音组件加载失败，请刷新页面或检查网络');
      output.value = '';
      outCount.textContent = '0 字符';
      return;
    }

    var options = {
      toneType: toneSelect.value,
      pattern: firstOnly.checked ? 'first' : 'pinyin',
      separator: spaceSep.checked ? ' ' : '',
      nonZh: 'consecutive'
    };

    try {
      var result = window.pinyinPro.pinyin(text, options);
      output.value = result == null ? '' : String(result);
      outCount.textContent = output.value.length + ' 字符';
      clearError();
    } catch (err) {
      showError('转换失败：' + (err && err.message ? err.message : '未知错误'));
    }
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(convert, 200);
  }

  function copyText(text, message) {
    if (!text) {
      UI.toast('结果为空');
      return;
    }

    function fallback() {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (err) {
        ok = false;
      }
      document.body.removeChild(area);
      UI.toast(ok ? message : '复制失败，请手动选择复制');
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        UI.toast(message);
      }, fallback);
    } else {
      fallback();
    }
  }

  input.addEventListener('input', schedule);
  toneSelect.addEventListener('change', convert);
  firstOnly.addEventListener('change', convert);
  spaceSep.addEventListener('change', convert);

  convertBtn.addEventListener('click', function () {
    UI.setBusy(convertBtn, true, '转换中…');
    setTimeout(function () {
      convert();
      UI.setBusy(convertBtn, false);
    }, 0);
  });

  $('py-copy').addEventListener('click', function () {
    copyText(output.value, '已复制拼音结果');
  });

  $('py-example').addEventListener('click', function () {
    input.value = SAMPLE;
    convert();
    input.focus();
    UI.toast('已载入示例');
  });

  $('py-clear').addEventListener('click', function () {
    input.value = '';
    output.value = '';
    inCount.textContent = '0 字';
    outCount.textContent = '0 字符';
    clearError();
    input.focus();
  });

  if (!window.pinyinPro || typeof window.pinyinPro.pinyin !== 'function') {
    showError('拼音组件加载失败，请刷新页面或检查网络');
  }
})();
