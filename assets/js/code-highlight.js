/* ============================================================
   code-highlight.js —— 代码语法高亮
   依赖：highlight.js 11（CDN）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var THEMES = {
    github: 'https://cdn.jsdelivr.net/npm/@highlightjs/cdn-assets@11.9.0/styles/github.min.css',
    'github-dark': 'https://cdn.jsdelivr.net/npm/@highlightjs/cdn-assets@11.9.0/styles/github-dark.min.css',
    'atom-one-dark': 'https://cdn.jsdelivr.net/npm/@highlightjs/cdn-assets@11.9.0/styles/atom-one-dark.min.css'
  };

  var input = $('ch-input');
  var codeEl = $('ch-code');
  var gutter = $('ch-gutter');
  var loading = $('ch-loading');
  var errorBox = $('ch-error');
  var runBtn = $('ch-run');
  var themeLink = $('ch-theme-css');
  var ready = false;

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function setLoading(text) {
    loading.textContent = text;
    loading.classList.remove('hidden');
  }

  function markReady() {
    ready = true;
    loading.classList.add('hidden');
  }

  function updateInputMeta() {
    var text = input.value;
    $('ch-input-meta').textContent = text.length + ' 字符 · ' + text.split('\n').length + ' 行';
  }

  function renderGutter(text) {
    if (!$('ch-lines').checked) {
      gutter.classList.add('hidden');
      return;
    }
    var lines = text.split('\n').length;
    var html = '';
    for (var i = 1; i <= lines; i += 1) {
      html += '<span>' + i + '</span>';
    }
    gutter.innerHTML = html;
    gutter.classList.remove('hidden');
  }

  function renderHighlight() {
    var text = input.value;
    if (!text.trim()) {
      UI.toast('请先粘贴代码');
      return;
    }
    if (!ready || !window.hljs) {
      showError('高亮组件尚未加载完成，请稍后重试或刷新页面');
      return;
    }
    clearError();

    var lang = $('ch-lang').value;
    var result;
    try {
      if (lang && lang !== 'auto') {
        if (lang === 'plaintext') {
          result = { value: UI.esc(text), language: 'plaintext' };
        } else {
          result = window.hljs.highlight(text, { language: lang, ignoreIllegals: true });
        }
      } else {
        result = window.hljs.highlightAuto(text);
      }
    } catch (err) {
      showError('高亮失败：' + (err && err.message ? err.message : String(err)));
      return;
    }

    var shownLang = result.language || 'plaintext';
    codeEl.innerHTML = result.value;
    codeEl.className = 'hljs language-' + shownLang;
    renderGutter(text);

    $('ch-info').textContent = (lang && lang !== 'auto' && lang !== 'plaintext')
      ? '语言：' + shownLang
      : '自动识别：' + shownLang;
    $('ch-meta').textContent = text.length + ' 字符 · ' + text.split('\n').length + ' 行';
  }

  function copyText(text) {
    if (!text) {
      UI.toast('没有可复制的内容');
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        UI.toast('已复制代码');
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
      UI.toast('已复制代码');
    } catch (err) {
      UI.toast('复制失败，请手动选择复制');
    }
    document.body.removeChild(area);
  }

  function applyTheme() {
    var name = $('ch-theme').value;
    if (themeLink && THEMES[name]) themeLink.href = THEMES[name];
  }

  $('ch-run').addEventListener('click', renderHighlight);
  $('ch-copy').addEventListener('click', function () { copyText(input.value); });
  $('ch-clear').addEventListener('click', function () {
    input.value = '';
    codeEl.innerHTML = '<span class="ch-empty">高亮结果会显示在这里</span>';
    gutter.innerHTML = '';
    gutter.classList.add('hidden');
    $('ch-info').textContent = '等待高亮';
    $('ch-meta').textContent = '—';
    clearError();
    updateInputMeta();
  });
  $('ch-theme').addEventListener('change', applyTheme);
  $('ch-lines').addEventListener('change', function () {
    if (input.value.trim()) renderGutter(input.value);
  });
  input.addEventListener('input', updateInputMeta);

  if (window.hljs) {
    markReady();
  } else {
    setLoading('正在加载高亮组件…');
    window.addEventListener('load', function () {
      if (window.hljs) {
        markReady();
      } else {
        loading.classList.add('hidden');
        runBtn.disabled = true;
        showError('高亮组件加载失败，请检查网络后刷新页面重试');
      }
    });
  }

  updateInputMeta();
})();
