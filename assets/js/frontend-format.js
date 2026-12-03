/* ============================================================
   frontend-format.js —— HTML / CSS / JavaScript 格式化与压缩
   依赖：js-beautify 1.15（CDN）、terser 5（CDN）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var input = $('ff-input');
  var output = $('ff-output');
  var errorBox = $('ff-error');
  var currentLang = 'html';
  var drafts = { html: '', css: '', js: '' };
  var busy = false;

  var SAMPLES = {
    html: '<div class="card">\n  <h2>HuaYYi 工具箱</h2>\n  <p>所有处理都在本地浏览器完成，不上传文件。</p>\n  <a href="/tools/" class="btn">返回工具箱</a>\n</div>',
    css: '/* 工具卡片 */\n.card{display:flex;flex-direction:column;gap:10px;padding:20px;border:1px solid #eaecef;border-radius:12px;background:#fff}\n.card:hover{border-color:#1d6ff2;box-shadow:0 8px 28px rgba(31,45,68,.12)}\n.card h3{font-size:16px;font-weight:600}\n@media (max-width: 720px){.card{padding:14px}}',
    js: 'function greet(name) {\n  if (!name) {\n    return "Hello";\n  }\n  return "Hello, " + name + "!";\n}\n\nconst tools = ["json", "yaml", "xml"];\ntools.forEach((tool) => {\n  console.log(greet(tool));\n});'
  };

  var PLACEHOLDERS = {
    html: '粘贴 HTML 代码…',
    css: '粘贴 CSS 代码…',
    js: '粘贴 JavaScript 代码…'
  };

  function byteSize(text) {
    try {
      return new Blob([text]).size;
    } catch (err) {
      return text.length;
    }
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function showError(message) {
    errorBox.innerHTML = message;
    errorBox.classList.remove('hidden');
  }

  function copyText(text) {
    if (!text) {
      UI.toast('没有可复制的内容');
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        UI.toast('已复制');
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
      UI.toast('已复制');
    } catch (err) {
      UI.toast('复制失败，请手动选择复制');
    }
    document.body.removeChild(area);
  }

  function updateInputMeta() {
    var text = input.value;
    $('ff-input-meta').textContent = text.length + ' 字符';
    $('ff-size').textContent = text ? UI.fmtSize(byteSize(text)) : '—';
  }

  function renderResult(text, minified) {
    output.value = text;
    var before = byteSize(input.value);
    var after = byteSize(text);
    $('ff-output-meta').textContent = text.length + ' 字符 · ' + UI.fmtSize(after);
    var diff = '原文 ' + UI.fmtSize(before) + ' → 结果 ' + UI.fmtSize(after);
    if (minified && before > 0) {
      var percent = Math.max(0, Math.round((1 - after / before) * 100));
      diff += '（减少 <strong>' + percent + '%</strong>）';
    }
    $('ff-diff').innerHTML = diff;
  }

  function minifyCss(css) {
    var out = '';
    var i = 0;
    var n = css.length;
    var quote = null;
    while (i < n) {
      var ch = css.charAt(i);
      if (quote) {
        out += ch;
        if (ch === '\\' && i + 1 < n) {
          out += css.charAt(i + 1);
          i += 2;
          continue;
        }
        if (ch === quote) quote = null;
        i += 1;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        out += ch;
        i += 1;
        continue;
      }
      if (ch === '/' && css.charAt(i + 1) === '*') {
        var end = css.indexOf('*/', i + 2);
        i = end === -1 ? n : end + 2;
        continue;
      }
      if (/\s/.test(ch)) {
        while (i < n && /\s/.test(css.charAt(i))) i += 1;
        var prev = out.charAt(out.length - 1);
        var next = css.charAt(i);
        if (prev && next && /[%\w\)\]\+\-]/.test(prev) && /[\w(.#%+\-*\["']/.test(next)) {
          out += ' ';
        }
        continue;
      }
      out += ch;
      i += 1;
    }
    return out.replace(/;}/g, '}').trim();
  }

  function minifyHtml(html) {
    var blocks = [];
    var text = html.replace(/<(pre|textarea|script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, function (match) {
      blocks.push(match);
      return '\u0000' + (blocks.length - 1) + '\u0000';
    });
    text = text.replace(/<!--(?!\[if)[\s\S]*?-->/g, '');
    text = text.replace(/>\s+</g, '><');
    text = text.replace(/\s{2,}/g, ' ');
    text = text.trim();
    text = text.replace(/\u0000(\d+)\u0000/g, function (match, index) {
      return blocks[Number(index)];
    });
    return text;
  }

  function formatCode(lang, code, indent) {
    if (lang === 'html') {
      if (!window.html_beautify) throw new Error('HTML 格式化组件未加载，请刷新页面重试');
      return window.html_beautify(code, {
        indent_size: indent,
        wrap_line_length: 0,
        preserve_newlines: true,
        end_with_newline: false
      });
    }
    if (lang === 'css') {
      if (!window.css_beautify) throw new Error('CSS 格式化组件未加载，请刷新页面重试');
      return window.css_beautify(code, { indent_size: indent, end_with_newline: false });
    }
    if (!window.js_beautify) throw new Error('JavaScript 格式化组件未加载，请刷新页面重试');
    return window.js_beautify(code, { indent_size: indent, end_with_newline: false });
  }

  function finish(text, minified) {
    busy = false;
    UI.setBusy($('ff-format'), false);
    UI.setBusy($('ff-minify'), false);
    renderResult(text, minified);
    UI.toast(minified ? '已压缩' : '已格式化');
  }

  function runFormat() {
    if (busy) return;
    var code = input.value;
    if (!code.trim()) {
      UI.toast('请先粘贴代码');
      return;
    }
    clearError();
    var indent = Number($('ff-indent').value) || 2;
    try {
      var result = formatCode(currentLang, code, indent);
      finish(result, false);
    } catch (err) {
      showError(err && err.message ? UI.esc(err.message) : '格式化失败');
    }
  }

  function runMinify() {
    if (busy) return;
    var code = input.value;
    if (!code.trim()) {
      UI.toast('请先粘贴代码');
      return;
    }
    clearError();

    if (currentLang !== 'js') {
      var result = currentLang === 'css' ? minifyCss(code) : minifyHtml(code);
      if (!result) {
        showError('压缩后内容为空，请检查输入的代码');
        return;
      }
      finish(result, true);
      return;
    }

    if (!window.Terser || typeof window.Terser.minify !== 'function') {
      showError('JavaScript 压缩组件未加载，请刷新页面或检查网络');
      return;
    }
    busy = true;
    UI.setBusy($('ff-minify'), true, '压缩中…');
    window.Terser.minify(code, { compress: true, mangle: true }).then(function (res) {
      if (!res || typeof res.code !== 'string') {
        throw new Error('压缩失败');
      }
      finish(res.code, true);
    }).catch(function (err) {
      busy = false;
      UI.setBusy($('ff-minify'), false);
      var message = err && err.message ? err.message : String(err);
      showError('JavaScript 压缩失败：' + UI.esc(message));
    });
  }

  function switchLang(lang) {
    if (busy || lang === currentLang) return;
    drafts[currentLang] = input.value;
    currentLang = lang;
    input.value = drafts[lang] || '';
    input.placeholder = PLACEHOLDERS[lang];
    output.value = '';
    $('ff-output-meta').textContent = '—';
    $('ff-diff').textContent = '';
    clearError();
    updateInputMeta();

    var tabs = document.querySelectorAll('.ff-tab');
    for (var i = 0; i < tabs.length; i += 1) {
      var active = tabs[i].getAttribute('data-lang') === lang;
      tabs[i].classList.toggle('active', active);
      tabs[i].setAttribute('aria-selected', active ? 'true' : 'false');
    }
  }

  document.querySelector('.ff-tabs').addEventListener('click', function (e) {
    var tab = e.target && e.target.closest ? e.target.closest('.ff-tab') : null;
    if (!tab) return;
    switchLang(tab.getAttribute('data-lang'));
  });

  $('ff-format').addEventListener('click', runFormat);
  $('ff-minify').addEventListener('click', runMinify);
  $('ff-sample').addEventListener('click', function () {
    if (busy) return;
    input.value = SAMPLES[currentLang];
    output.value = '';
    $('ff-output-meta').textContent = '—';
    $('ff-diff').textContent = '';
    clearError();
    updateInputMeta();
  });
  $('ff-clear').addEventListener('click', function () {
    if (busy) return;
    input.value = '';
    output.value = '';
    $('ff-output-meta').textContent = '—';
    $('ff-diff').textContent = '';
    clearError();
    updateInputMeta();
  });
  $('ff-copy').addEventListener('click', function () { copyText(output.value); });
  input.addEventListener('input', updateInputMeta);

  input.placeholder = PLACEHOLDERS.html;
  updateInputMeta();
})();
