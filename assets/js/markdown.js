/* ============================================================
   markdown.js —— Markdown 编辑器：实时预览、下载与复制
   依赖：marked（全局 marked）、DOMPurify、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var editor = $('md-editor');
  var preview = $('md-preview');
  var countEl = $('md-count');
  var linesEl = $('md-lines');
  var errorBox = $('md-error');
  var timer = null;

  var EXPORT_STYLE = [
    'body{margin:0;padding:40px 20px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:#3c4047;line-height:1.8;background:#fff;}',
    '.markdown-body{max-width:760px;margin:0 auto;}',
    '.markdown-body h1,.markdown-body h2,.markdown-body h3,.markdown-body h4{line-height:1.35;margin:1.2em 0 .55em;}',
    '.markdown-body h1{font-size:1.7em;border-bottom:1px solid #eaecef;padding-bottom:.25em;}',
    '.markdown-body h2{font-size:1.4em;border-bottom:1px solid #eaecef;padding-bottom:.2em;}',
    '.markdown-body p{margin:.75em 0;}',
    '.markdown-body ul,.markdown-body ol{margin:.75em 0;padding-left:1.5em;}',
    '.markdown-body ul{list-style:disc;}.markdown-body ol{list-style:decimal;}',
    '.markdown-body blockquote{margin:.9em 0;padding:.35em .9em;border-left:3px solid #1d6ff2;background:#eaf2ff;color:#6b7280;}',
    '.markdown-body code{font-family:ui-monospace,Consolas,Menlo,monospace;font-size:.9em;background:#f6f7f9;padding:2px 5px;border-radius:4px;}',
    '.markdown-body pre{background:#f6f7f9;padding:12px 14px;border-radius:9px;overflow:auto;}',
    '.markdown-body pre code{background:none;padding:0;}',
    '.markdown-body img{max-width:100%;}',
    '.markdown-body table{border-collapse:collapse;width:100%;}',
    '.markdown-body th,.markdown-body td{border:1px solid #eaecef;padding:6px 9px;text-align:left;}',
    '.markdown-body th{background:#f6f7f9;}',
    '.markdown-body a{color:#1d6ff2;}'
  ].join('');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function libsReady() {
    return !!(window.marked && typeof window.marked.parse === 'function' &&
      window.DOMPurify && typeof window.DOMPurify.sanitize === 'function');
  }

  function parseMarkdown(source) {
    var html = window.marked.parse(source, { gfm: true, breaks: true });
    return window.DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
  }

  function render() {
    if (!libsReady()) {
      preview.innerHTML = '<p class="md-empty">预览组件加载失败，请刷新页面或检查网络。</p>';
      return;
    }
    var source = editor.value;
    if (!source.trim()) {
      preview.innerHTML = '<p class="md-empty">在左侧输入 Markdown，这里会实时显示预览。</p>';
      return;
    }
    try {
      preview.innerHTML = parseMarkdown(source);
    } catch (err) {
      preview.innerHTML = '<p class="md-empty">Markdown 解析失败，请检查语法。</p>';
    }
  }

  function updateStatus() {
    var value = editor.value;
    countEl.textContent = value.replace(/\s/g, '').length + ' 字符';
    linesEl.textContent = (value ? value.split('\n').length : 0) + ' 行';
  }

  function schedule() {
    updateStatus();
    clearTimeout(timer);
    timer = setTimeout(render, 120);
  }

  function getSelection() {
    return editor.value.slice(editor.selectionStart, editor.selectionEnd);
  }

  function insert(text, selectFrom, selectTo) {
    var start = editor.selectionStart;
    var end = editor.selectionEnd;
    var value = editor.value;
    editor.value = value.slice(0, start) + text + value.slice(end);
    editor.focus();
    var from = start + (selectFrom || 0);
    var to = start + (selectTo == null ? text.length : selectTo);
    editor.setSelectionRange(from, Math.max(from, to));
    schedule();
  }

  function transformLines(transform) {
    var value = editor.value;
    var start = editor.selectionStart;
    var end = editor.selectionEnd;
    var blockStart = value.lastIndexOf('\n', start - 1) + 1;
    var blockEnd = value.indexOf('\n', end);
    if (blockEnd === -1) blockEnd = value.length;
    var block = value.slice(blockStart, blockEnd);
    var updated = block.split('\n').map(transform).join('\n');
    editor.value = value.slice(0, blockStart) + updated + value.slice(blockEnd);
    editor.focus();
    editor.setSelectionRange(blockStart, blockStart + updated.length);
    schedule();
  }

  function applyAction(action) {
    if (action === 'bold') {
      var boldText = getSelection() || '粗体文字';
      insert('**' + boldText + '**', 2, 2 + boldText.length);
    } else if (action === 'code') {
      var codeText = getSelection() || '代码';
      insert('`' + codeText + '`', 1, 1 + codeText.length);
    } else if (action === 'link') {
      var linkText = getSelection() || '链接文字';
      insert('[' + linkText + '](https://)', linkText.length + 3, linkText.length + 11);
    } else if (action === 'heading') {
      transformLines(function (line) {
        return /^#{1,6}\s/.test(line) ? line : '## ' + line;
      });
    } else if (action === 'list') {
      transformLines(function (line) {
        return /^\s*(?:[-*+]|\d+\.)\s/.test(line) ? line : '- ' + line;
      });
    } else if (action === 'quote') {
      transformLines(function (line) {
        return /^\s*>\s?/.test(line) ? line : '> ' + line;
      });
    }
  }

  function copyText(text, message) {
    if (!text) {
      UI.toast('内容为空');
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

  function downloadMarkdown() {
    if (!editor.value.trim()) {
      UI.toast('内容为空');
      return;
    }
    UI.downloadBlob(new Blob([editor.value], { type: 'text/markdown;charset=utf-8' }), 'markdown.md');
  }

  function buildExportHtml() {
    var body = parseMarkdown(editor.value);
    return '<!DOCTYPE html>\n<html lang="zh-CN">\n<head>\n<meta charset="UTF-8">\n' +
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">\n' +
      '<title>Markdown 导出</title>\n<style>' + EXPORT_STYLE + '</style>\n</head>\n<body>\n' +
      '<article class="markdown-body">\n' + body + '\n</article>\n</body>\n</html>\n';
  }

  function downloadHtml() {
    if (!editor.value.trim()) {
      UI.toast('内容为空');
      return;
    }
    if (!libsReady()) {
      showError('预览组件加载失败，无法导出 HTML，请刷新页面或检查网络');
      return;
    }
    try {
      var html = buildExportHtml();
      UI.downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), 'markdown.html');
      UI.toast('已生成 HTML 文件');
    } catch (err) {
      showError('导出失败：' + (err && err.message ? err.message : '未知错误'));
    }
  }

  function copyHtml() {
    if (!libsReady()) {
      showError('预览组件加载失败，无法复制 HTML，请刷新页面或检查网络');
      return;
    }
    if (!editor.value.trim()) {
      UI.toast('内容为空');
      return;
    }
    try {
      copyText(parseMarkdown(editor.value), '已复制 HTML');
    } catch (err) {
      showError('复制失败：' + (err && err.message ? err.message : '未知错误'));
    }
  }

  document.querySelector('.md-toolbar').addEventListener('click', function (e) {
    var button = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!button) return;
    applyAction(button.getAttribute('data-action'));
    clearError();
  });

  editor.addEventListener('input', schedule);

  UI.bindFullscreen($('md-fullscreen'), $('md-grid'));

  $('md-download-md').addEventListener('click', downloadMarkdown);
  $('md-download-html').addEventListener('click', downloadHtml);
  $('md-copy-html').addEventListener('click', copyHtml);
  $('md-clear').addEventListener('click', function () {
    if (!editor.value) return;
    editor.value = '';
    updateStatus();
    render();
    clearError();
    editor.focus();
    UI.toast('已清空');
  });

  if (!libsReady()) {
    showError('Markdown 预览组件加载失败，请刷新页面或检查网络');
  }

  updateStatus();
  render();
})();
