/* ============================================================
   mermaid.js —— Mermaid 图表编辑与实时预览
   依赖：mermaid 10（ESM，动态 import）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var CDN = 'https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs';

  var TEMPLATES = {
    flow: [
      'graph TD',
      '  A[开始] --> B{是否已登录}',
      '  B -- 是 --> C[进入首页]',
      '  B -- 否 --> D[跳转登录页]',
      '  C --> E[结束]',
      '  D --> E'
    ].join('\n'),
    sequence: [
      'sequenceDiagram',
      '  participant U as 用户',
      '  participant S as 服务器',
      '  U->>S: 提交登录请求',
      '  S-->>U: 返回访问令牌',
      '  U->>S: 携带令牌请求数据',
      '  S-->>U: 返回业务数据'
    ].join('\n'),
    class: [
      'classDiagram',
      '  class Animal {',
      '    +String name',
      '    +eat() void',
      '  }',
      '  class Dog {',
      '    +String breed',
      '    +bark() void',
      '  }',
      '  Animal <|-- Dog'
    ].join('\n'),
    gantt: [
      'gantt',
      '  title 项目计划',
      '  dateFormat YYYY-MM-DD',
      '  section 设计',
      '  需求分析 :a1, 2026-01-01, 7d',
      '  原型设计 :a2, after a1, 5d',
      '  section 开发',
      '  前端开发 :b1, after a2, 14d',
      '  后端开发 :b2, after a2, 18d',
      '  section 测试',
      '  联调测试 :c1, after b1, 7d'
    ].join('\n'),
    pie: [
      'pie title 浏览器份额',
      '  "Chrome" : 65',
      '  "Safari" : 18',
      '  "Edge" : 10',
      '  "其他" : 7'
    ].join('\n')
  };

  var input = $('mm-input');
  var preview = $('mm-preview');
  var statusEl = $('mm-status');
  var errorBox = $('mm-error');
  var renderBtn = $('mm-render');
  var exportBtn = $('mm-export');

  var mermaid = null;
  var lastSvg = '';
  var timer = null;
  var seq = 0;
  var renderToken = 0;

  function setStatus(text) {
    statusEl.textContent = text;
  }

  function showEmpty(text) {
    preview.innerHTML = '<div class="mm-empty">' + UI.esc(text) + '</div>';
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function updateMeta() {
    $('mm-meta').textContent = input.value.length + ' 字符';
  }

  function cleanup(id) {
    var node = document.getElementById(id);
    if (node && node.parentNode && node !== preview) node.parentNode.removeChild(node);
    var dNode = document.getElementById('d' + id);
    if (dNode && dNode.parentNode) dNode.parentNode.removeChild(dNode);
  }

  function doRender() {
    var code = input.value;
    if (!mermaid) {
      showError('Mermaid 组件尚未加载完成，请稍后重试');
      return;
    }
    if (!code.trim()) {
      showEmpty('输入 Mermaid 代码后会在这里实时预览');
      lastSvg = '';
      exportBtn.disabled = true;
      setStatus('等待输入');
      return;
    }

    var token = ++renderToken;
    seq += 1;
    var id = 'mmd-' + seq;
    setStatus('渲染中…');
    clearError();

    window.Promise.resolve()
      .then(function () { return mermaid.parse(code); })
      .then(function () { return mermaid.render(id, code); })
      .then(function (result) {
        if (token !== renderToken) return;
        lastSvg = result.svg || '';
        preview.innerHTML = lastSvg;
        exportBtn.disabled = !lastSvg;
        setStatus('已渲染');
      })
      .catch(function (err) {
        if (token !== renderToken) return;
        cleanup(id);
        lastSvg = '';
        exportBtn.disabled = true;
        var message = err && err.message ? String(err.message) : String(err);
        message = message.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '');
        preview.innerHTML = '<div class="mm-err"></div>';
        preview.firstChild.textContent = message;
        showError('渲染失败：' + message);
        setStatus('渲染失败');
      });
  }

  function scheduleRender() {
    clearTimeout(timer);
    timer = setTimeout(doRender, 400);
  }

  function loadTemplate(key) {
    var text = TEMPLATES[key];
    if (!text) return;
    input.value = text;
    updateMeta();
    clearError();
    doRender();
  }

  function exportSvg() {
    if (!lastSvg) {
      UI.toast('请先渲染图表');
      return;
    }
    var svg = lastSvg.indexOf('<?xml') === 0
      ? lastSvg
      : '<?xml version="1.0" encoding="UTF-8"?>\n' + lastSvg;
    var blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    UI.downloadBlob(blob, 'mermaid-diagram.svg');
  }

  $('mm-templates').addEventListener('click', function (e) {
    var button = e.target && e.target.closest ? e.target.closest('[data-tpl]') : null;
    if (!button) return;
    var chips = $('mm-templates').querySelectorAll('.mm-chip');
    for (var i = 0; i < chips.length; i += 1) {
      chips[i].classList.toggle('active', chips[i] === button);
    }
    loadTemplate(button.getAttribute('data-tpl'));
  });

  renderBtn.addEventListener('click', doRender);
  exportBtn.addEventListener('click', exportSvg);
  $('mm-clear').addEventListener('click', function () {
    input.value = '';
    lastSvg = '';
    exportBtn.disabled = true;
    clearError();
    updateMeta();
    showEmpty('输入 Mermaid 代码后会在这里实时预览');
    setStatus('等待输入');
  });
  input.addEventListener('input', function () {
    updateMeta();
    scheduleRender();
  });

  input.value = TEMPLATES.flow;
  updateMeta();

  if (!window.fetch) {
    showError('当前浏览器版本过低，无法加载 Mermaid 组件');
    setStatus('加载失败');
    return;
  }

  import(CDN).then(function (mod) {
    mermaid = mod.default || mod;
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'default'
    });
    renderBtn.disabled = false;
    exportBtn.disabled = true;
    setStatus('组件已就绪');
    doRender();
  }).catch(function () {
    setStatus('加载失败');
    showError('Mermaid 组件加载失败，请检查网络后刷新页面重试');
    preview.innerHTML = '<div class="mm-err">组件加载失败，请检查网络后刷新页面重试</div>';
  });
})();
