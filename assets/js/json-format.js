/* ============================================================
   json-format.js —— JSON 格式化 / 压缩 / 校验
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var input = $('jf-input');
  var output = $('jf-output');
  var errorBox = $('jf-error');
  var okBox = $('jf-ok');

  var SAMPLE = '{\n  "name": "HuaYYi 工具箱",\n  "version": 1,\n  "local": true,\n  "tools": ["json", "yaml", "xml"],\n  "author": { "name": "HuaYYi", "site": "https://example.com" }\n}';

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

  function byteSize(text) {
    try {
      return new Blob([text]).size;
    } catch (err) {
      return text.length;
    }
  }

  function clearMessages() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
    okBox.classList.add('hidden');
    okBox.textContent = '';
  }

  function showError(message) {
    okBox.classList.add('hidden');
    errorBox.innerHTML = message;
    errorBox.classList.remove('hidden');
  }

  function showOk(message) {
    errorBox.classList.add('hidden');
    okBox.textContent = message;
    okBox.classList.remove('hidden');
  }

  function lineColumn(text, position) {
    var upto = text.slice(0, position);
    var lines = upto.split('\n');
    return { line: lines.length, column: lines[lines.length - 1].length + 1 };
  }

  function locateJsonError(text) {
    var i = 0;
    var len = text.length;

    function fail(message) {
      var err = new Error(message);
      err.jsonIndex = i;
      throw err;
    }

    function skipWs() {
      while (i < len) {
        var ch = text.charAt(i);
        if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') i += 1;
        else break;
      }
    }

    function parseString() {
      i += 1;
      while (i < len) {
        var ch = text.charAt(i);
        if (ch === '"') { i += 1; return; }
        if (ch === '\\') {
          i += 1;
          if (i >= len) fail('字符串中的转义不完整');
          var esc = text.charAt(i);
          if (esc === 'u') {
            var hex = text.substr(i + 1, 4);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail('\\u 转义需要 4 位十六进制数');
            i += 5;
          } else if ('"\\/bfnrt'.indexOf(esc) !== -1) {
            i += 1;
          } else {
            fail('无效的转义字符 \\' + esc);
          }
          continue;
        }
        if (ch.charCodeAt(0) < 32) fail('字符串中不能包含换行或控制字符');
        i += 1;
      }
      fail('字符串缺少结束引号');
    }

    function parseNumber() {
      var match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(i));
      if (!match) fail('数字格式不正确');
      i += match[0].length;
    }

    function parseValue() {
      skipWs();
      if (i >= len) fail('JSON 内容意外结束');
      var ch = text.charAt(i);
      if (ch === '{') { parseObject(); return; }
      if (ch === '[') { parseArray(); return; }
      if (ch === '"') { parseString(); return; }
      if (ch === '-' || (ch >= '0' && ch <= '9')) { parseNumber(); return; }
      if (text.substr(i, 4) === 'true') { i += 4; return; }
      if (text.substr(i, 5) === 'false') { i += 5; return; }
      if (text.substr(i, 4) === 'null') { i += 4; return; }
      fail('无法识别的内容「' + ch + '」');
    }

    function parseObject() {
      i += 1;
      skipWs();
      if (text.charAt(i) === '}') { i += 1; return; }
      while (true) {
        skipWs();
        if (text.charAt(i) !== '"') fail('对象属性名必须使用双引号');
        parseString();
        skipWs();
        if (text.charAt(i) !== ':') fail('属性名后缺少冒号');
        i += 1;
        parseValue();
        skipWs();
        var ch = text.charAt(i);
        if (ch === ',') { i += 1; continue; }
        if (ch === '}') { i += 1; return; }
        fail('属性值后缺少逗号或右花括号');
      }
    }

    function parseArray() {
      i += 1;
      skipWs();
      if (text.charAt(i) === ']') { i += 1; return; }
      while (true) {
        parseValue();
        skipWs();
        var ch = text.charAt(i);
        if (ch === ',') { i += 1; continue; }
        if (ch === ']') { i += 1; return; }
        fail('数组元素后缺少逗号或右方括号');
      }
    }

    try {
      parseValue();
      skipWs();
      if (i < len) fail('JSON 结束后存在多余字符');
      return null;
    } catch (err) {
      if (typeof err.jsonIndex === 'number') {
        return { index: err.jsonIndex, message: err.message };
      }
      return null;
    }
  }

  function translateReason(reason) {
    var maps = [
      [/^Expected double-quoted property name/i, '对象属性名必须使用双引号'],
      [/^Expected property name/i, '对象属性名必须使用双引号'],
      [/^Expected .* after property value/i, '属性值后缺少逗号或右花括号'],
      [/^Expected .* after array element/i, '数组元素后缺少逗号或右方括号'],
      [/^Expected ':' after property name/i, '属性名后缺少冒号'],
      [/^Unexpected non-whitespace character after JSON/i, 'JSON 结束后存在多余字符'],
      [/^Unexpected end of JSON input/i, 'JSON 内容意外结束，可能缺少闭合括号或引号'],
      [/^Unexpected token '([^']*)'/i, '存在无效字符「$1」'],
      [/^Unexpected number/i, '此处出现了意外的数字'],
      [/^Unexpected string/i, '此处出现了意外的字符串']
    ];
    for (var i = 0; i < maps.length; i += 1) {
      if (maps[i][0].test(reason)) return reason.replace(maps[i][0], maps[i][1]);
    }
    return reason;
  }

  function describeError(err, text) {
    var raw = err && err.message ? String(err.message) : '未知错误';
    var reason = raw
      .replace(/,\s*"[\s\S]*"\s*is not valid JSON\.?\s*$/i, '')
      .replace(/\s*in JSON at position \d+\s*\(line \d+ column \d+\)/i, '')
      .replace(/\s*in JSON at position \d+/i, '')
      .replace(/\s*at position \d+(?:\s*\(line \d+ column \d+\))?/i, '')
      .replace(/\s*at line \d+ column \d+ of the JSON data/i, '')
      .replace(/^JSON\.parse:\s*/i, '')
      .trim();
    if (!reason) reason = raw;
    reason = translateReason(reason);

    var posMatch = /position (\d+)/i.exec(raw);
    var lc = null;
    if (posMatch) {
      var pos = Number(posMatch[1]);
      if (pos >= 0 && pos <= text.length) lc = lineColumn(text, pos);
    } else {
      var lcMatch = /line (\d+) column (\d+)/i.exec(raw);
      if (lcMatch) lc = { line: Number(lcMatch[1]), column: Number(lcMatch[2]) };
    }

    if (!lc) {
      var located = locateJsonError(text);
      if (located) {
        reason = located.message;
        lc = lineColumn(text, located.index);
      }
    }

    var message = 'JSON 语法错误：' + UI.esc(reason);
    if (lc) message += '（第 ' + lc.line + ' 行，第 ' + lc.column + ' 列）';

    if (lc) {
      var lines = text.split('\n');
      var sourceLine = lines[lc.line - 1];
      if (sourceLine != null && sourceLine.length <= 200) {
        message += '<br><span class="jf-error-code">' + UI.esc(sourceLine) + '</span>';
      }
    }
    return message;
  }

  function parseInput() {
    var text = input.value;
    if (!text.trim()) throw new Error('请输入 JSON 内容');
    try {
      return JSON.parse(text);
    } catch (err) {
      throw new Error(describeError(err, text));
    }
  }

  function sortDeep(value) {
    if (Array.isArray(value)) {
      return value.map(sortDeep);
    }
    if (value && typeof value === 'object') {
      var keys = Object.keys(value).sort();
      var result = {};
      keys.forEach(function (key) {
        result[key] = sortDeep(value[key]);
      });
      return result;
    }
    return value;
  }

  function render(text) {
    output.value = text;
    $('jf-output-meta').textContent = text.length + ' 字符 · ' + UI.fmtSize(byteSize(text));
    $('jf-size').textContent = '输入 ' + UI.fmtSize(byteSize(input.value)) + ' → 输出 ' + UI.fmtSize(byteSize(text));
  }

  function build(indent) {
    clearMessages();
    var data;
    try {
      data = parseInput();
    } catch (err) {
      showError(err.message);
      return;
    }
    if ($('jf-sort').checked) data = sortDeep(data);

    var text = indent == null ? JSON.stringify(data) : JSON.stringify(data, null, indent);
    if (text == null) {
      showError('该 JSON 无法序列化');
      return;
    }
    render(text);
    UI.toast(indent == null ? '已压缩' : '已格式化');
  }

  function validate() {
    clearMessages();
    var data;
    try {
      data = parseInput();
    } catch (err) {
      showError(err.message);
      return;
    }
    var extra = '';
    if (Array.isArray(data)) {
      extra = '顶层数组，共 ' + data.length + ' 个元素';
    } else if (data && typeof data === 'object') {
      extra = '顶层对象，共 ' + Object.keys(data).length + ' 个键';
    } else {
      extra = '顶层类型：' + (data === null ? 'null' : typeof data);
    }
    showOk('JSON 校验通过 · ' + extra + ' · ' + UI.fmtSize(byteSize(input.value)));
  }

  function updateInputMeta() {
    $('jf-input-meta').textContent = input.value.length + ' 字符';
  }

  $('jf-format').addEventListener('click', function () {
    build(Number($('jf-indent').value) || 2);
  });
  $('jf-minify').addEventListener('click', function () {
    build(null);
  });
  $('jf-validate').addEventListener('click', validate);
  $('jf-sample').addEventListener('click', function () {
    input.value = SAMPLE;
    updateInputMeta();
    clearMessages();
    build(Number($('jf-indent').value) || 2);
  });
  $('jf-clear').addEventListener('click', function () {
    input.value = '';
    output.value = '';
    $('jf-output-meta').textContent = '—';
    $('jf-size').textContent = '—';
    updateInputMeta();
    clearMessages();
  });
  $('jf-copy').addEventListener('click', function () {
    copyText(output.value);
  });
  $('jf-download').addEventListener('click', function () {
    if (!output.value) {
      UI.toast('请先格式化或压缩');
      return;
    }
    var blob = new Blob([output.value], { type: 'application/json;charset=utf-8' });
    UI.downloadBlob(blob, 'data.json');
  });
  $('jf-sort').addEventListener('change', function () {
    if (output.value) build(Number($('jf-indent').value) || 2);
  });
  input.addEventListener('input', updateInputMeta);

  updateInputMeta();
})();
