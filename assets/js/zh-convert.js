/* ============================================================
   zh-convert.js —— 简体 / 繁体中文转换
   依赖：opencc-js（全局 OpenCC）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var input = $('zc-input');
  var output = $('zc-output');
  var direction = $('zc-dir');
  var inCount = $('zc-in-count');
  var outCount = $('zc-out-count');
  var convertBtn = $('zc-convert');
  var errorBox = $('zc-error');
  var timer = null;

  var DIRS = {
    s2t: { from: 'cn', to: 't' },
    s2tw: { from: 'cn', to: 'twp' },
    s2hk: { from: 'cn', to: 'hk' },
    t2s: { from: 't', to: 'cn' }
  };

  var converters = {};

  var SAMPLE_SIMPLIFIED = '汉字处理，软件与网络，发展中的自动化。';
  var SAMPLE_TRADITIONAL = '漢字處理，軟體與網路，發展中的自動化。';

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function getConverter(key) {
    if (!window.OpenCC || typeof window.OpenCC.Converter !== 'function') {
      throw new Error('转换组件加载失败，请刷新页面或检查网络');
    }
    if (!converters[key]) {
      var pair = DIRS[key] || DIRS.s2t;
      converters[key] = window.OpenCC.Converter({ from: pair.from, to: pair.to });
    }
    return converters[key];
  }

  function convert() {
    var text = input.value;
    inCount.textContent = text.length + ' 字';

    if (!text) {
      output.value = '';
      outCount.textContent = '0 字';
      clearError();
      return;
    }

    try {
      var converter = getConverter(direction.value);
      var result = converter(text);
      output.value = result == null ? '' : String(result);
      outCount.textContent = output.value.length + ' 字';
      clearError();
    } catch (err) {
      showError(err && err.message ? err.message : '转换失败，请刷新页面重试');
    }
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(convert, 250);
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

  direction.addEventListener('change', convert);

  convertBtn.addEventListener('click', function () {
    UI.setBusy(convertBtn, true, '转换中…');
    setTimeout(function () {
      convert();
      UI.setBusy(convertBtn, false);
    }, 0);
  });

  $('zc-copy').addEventListener('click', function () {
    copyText(output.value, '已复制转换结果');
  });

  $('zc-example').addEventListener('click', function () {
    input.value = direction.value === 't2s' ? SAMPLE_TRADITIONAL : SAMPLE_SIMPLIFIED;
    convert();
    input.focus();
    UI.toast('已载入示例');
  });

  $('zc-clear').addEventListener('click', function () {
    input.value = '';
    output.value = '';
    inCount.textContent = '0 字';
    outCount.textContent = '0 字';
    clearError();
    input.focus();
  });

  if (!window.OpenCC) {
    showError('简繁转换组件加载失败，请刷新页面或检查网络');
  }
})();
