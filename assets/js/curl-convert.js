/* ============================================================
   curl-convert.js —— curl 命令转换为常见语言请求代码
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var input = $('cc-input');
  var errorBox = $('cc-error');
  var outputs = {};
  var current = 'fetch';

  var SAMPLE = "curl 'https://api.example.com/users?page=1' \\\n" +
    "  -X POST \\\n" +
    "  -H 'Content-Type: application/json' \\\n" +
    "  -H 'Authorization: Bearer token' \\\n" +
    "  -d '{\"name\":\"HuaYYi\",\"role\":\"admin\"}'";

  var VALUE_FLAGS = {
    '-X': 1, '--request': 1,
    '-H': 1, '--header': 1,
    '-d': 1, '--data': 1, '--data-raw': 1, '--data-binary': 1, '--data-ascii': 1, '--data-urlencode': 1,
    '-F': 1, '--form': 1, '--form-string': 1,
    '-u': 1, '--user': 1,
    '-A': 1, '--user-agent': 1,
    '-b': 1, '--cookie': 1,
    '-e': 1, '--referer': 1,
    '--url': 1,
    '-o': 1, '--output': 1,
    '-m': 1, '--max-time': 1, '--connect-timeout': 1,
    '-x': 1, '--proxy': 1, '--cacert': 1, '--cert': 1, '--key': 1
  };

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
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

  function tokenize(command) {
    var text = command
      .replace(/\\\r?\n/g, ' ')
      .replace(/\^\r?\n/g, ' ')
      .replace(/\r?\n/g, ' ');
    var tokens = [];
    var currentToken = '';
    var quote = null;
    var started = false;

    for (var i = 0; i < text.length; i += 1) {
      var ch = text.charAt(i);

      if (quote === "'") {
        if (ch === "'") quote = null;
        else if (ch === '\\' && text.charAt(i + 1) === "'") { currentToken += "'"; i += 1; }
        else currentToken += ch;
        started = true;
        continue;
      }

      if (quote === '"') {
        if (ch === '"') {
          quote = null;
        } else if (ch === '\\') {
          var next = text.charAt(i + 1);
          if (next === '"' || next === '\\' || next === '$' || next === '`') {
            currentToken += next;
            i += 1;
          } else if (next === 'n') {
            currentToken += '\n';
            i += 1;
          } else if (next === 't') {
            currentToken += '\t';
            i += 1;
          } else if (next === '\n') {
            i += 1;
          } else {
            currentToken += ch;
          }
        } else {
          currentToken += ch;
        }
        started = true;
        continue;
      }

      if (ch === "'" || ch === '"') {
        quote = ch;
        started = true;
        continue;
      }

      if (/\s/.test(ch)) {
        if (started) {
          tokens.push(currentToken);
          currentToken = '';
          started = false;
        }
        continue;
      }

      if (ch === '\\' && i + 1 < text.length) {
        currentToken += text.charAt(i + 1);
        i += 1;
        started = true;
        continue;
      }

      currentToken += ch;
      started = true;
    }

    if (quote) throw new Error('引号未闭合，请检查命令');
    if (started) tokens.push(currentToken);
    return tokens;
  }

  function base64(str) {
    var binary = '';
    if (window.TextEncoder) {
      var bytes = new TextEncoder().encode(str);
      for (var i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    } else {
      binary = unescape(encodeURIComponent(str));
    }
    return btoa(binary);
  }

  function addHeader(headers, name, value) {
    for (var i = 0; i < headers.length; i += 1) {
      if (headers[i].name.toLowerCase() === name.toLowerCase()) return;
    }
    headers.push({ name: name, value: value });
  }

  function parseForm(value) {
    var eq = value.indexOf('=');
    if (eq <= 0) throw new Error('表单字段格式应为 key=value：' + value);
    var name = value.slice(0, eq);
    var fieldValue = value.slice(eq + 1);
    var typeMatch = /;type=[^;]*/i.exec(fieldValue);
    if (typeMatch) fieldValue = fieldValue.replace(typeMatch[0], '');
    return {
      name: name,
      value: fieldValue,
      file: fieldValue.charAt(0) === '@'
    };
  }

  function parseCurl(command) {
    var tokens = tokenize(command);
    if (!tokens.length) throw new Error('请输入 curl 命令');
    if (!/^curl(\.exe)?$/i.test(tokens[0])) throw new Error('命令需要以 curl 开头');

    var state = {
      url: '',
      method: '',
      headers: [],
      data: [],
      form: [],
      compressed: false
    };

    for (var i = 1; i < tokens.length; i += 1) {
      var arg = tokens[i];
      if (!arg) continue;

      if (arg === '--compressed') {
        state.compressed = true;
        continue;
      }
      if (arg === '-k' || arg === '--insecure' || arg === '-L' || arg === '--location' ||
          arg === '-s' || arg === '--silent' || arg === '-S' || arg === '--show-error' ||
          arg === '-v' || arg === '--verbose' || arg === '-i' || arg === '--include' ||
          arg === '-G' || arg === '--get') {
        continue;
      }

      if (arg.charAt(0) === '-') {
        var eq = arg.indexOf('=');
        var flag = eq > 0 ? arg.slice(0, eq) : arg;
        var inlineValue = eq > 0 ? arg.slice(eq + 1) : null;

        if (/^-X[A-Za-z]+$/.test(arg)) {
          state.method = arg.slice(2).toUpperCase();
          continue;
        }
        if (!VALUE_FLAGS[flag]) continue;

        var value;
        if (inlineValue !== null) {
          value = inlineValue;
        } else {
          i += 1;
          if (i >= tokens.length) throw new Error('参数 ' + flag + ' 缺少值');
          value = tokens[i];
        }

        if (flag === '-X' || flag === '--request') {
          state.method = value.toUpperCase();
        } else if (flag === '-H' || flag === '--header') {
          var colon = value.indexOf(':');
          if (colon <= 0) throw new Error('请求头格式应为 Name: Value：' + value);
          state.headers.push({
            name: value.slice(0, colon).trim(),
            value: value.slice(colon + 1).trim()
          });
        } else if (flag === '-d' || flag === '--data' || flag === '--data-raw' ||
                   flag === '--data-binary' || flag === '--data-ascii' || flag === '--data-urlencode') {
          state.data.push(value);
        } else if (flag === '-F' || flag === '--form' || flag === '--form-string') {
          state.form.push(parseForm(value));
        } else if (flag === '-u' || flag === '--user') {
          var sep = value.indexOf(':');
          var user = sep === -1 ? value : value.slice(0, sep);
          var pass = sep === -1 ? '' : value.slice(sep + 1);
          addHeader(state.headers, 'Authorization', 'Basic ' + base64(user + ':' + pass));
        } else if (flag === '-A' || flag === '--user-agent') {
          addHeader(state.headers, 'User-Agent', value);
        } else if (flag === '-b' || flag === '--cookie') {
          addHeader(state.headers, 'Cookie', value);
        } else if (flag === '-e' || flag === '--referer') {
          addHeader(state.headers, 'Referer', value);
        } else if (flag === '--url') {
          state.url = value;
        }
        continue;
      }

      if (!state.url) state.url = arg;
    }

    if (!state.url) throw new Error('没有找到请求 URL');
    try {
      new URL(state.url);
    } catch (err) {
      throw new Error('URL 格式不正确：' + state.url);
    }

    if (!state.method) {
      state.method = (state.data.length || state.form.length) ? 'POST' : 'GET';
    }
    if (state.compressed) {
      addHeader(state.headers, 'Accept-Encoding', 'gzip, deflate, br');
    }

    state.body = state.data.join('&');
    return state;
  }

  function q(value) {
    return JSON.stringify(String(value));
  }

  function jsHeaderBlock(headers, indent) {
    var lines = [];
    var pad = indent || '  ';
    lines.push(pad + 'headers: {');
    headers.forEach(function (header, index) {
      lines.push(pad + '  ' + q(header.name) + ': ' + q(header.value) +
        (index < headers.length - 1 ? ',' : ''));
    });
    lines.push(pad + '},');
    return lines;
  }

  function jsFormBlock(form) {
    var lines = ['const formData = new FormData();'];
    form.forEach(function (field) {
      if (field.file) {
        lines.push('formData.append(' + q(field.name) + ', document.querySelector(\'input[type=file]\').files[0]); // 本地文件：' + field.value.slice(1));
      } else {
        lines.push('formData.append(' + q(field.name) + ', ' + q(field.value) + ');');
      }
    });
    lines.push('');
    return lines;
  }

  function buildFetch(c) {
    var lines = [];
    if (c.form.length) lines = lines.concat(jsFormBlock(c.form));
    lines.push('const response = await fetch(' + q(c.url) + ', {');
    lines.push('  method: ' + q(c.method) + ',');
    if (c.headers.length) lines = lines.concat(jsHeaderBlock(c.headers, '  '));
    if (c.form.length) {
      lines.push('  body: formData,');
    } else if (c.data.length) {
      lines.push('  body: ' + q(c.body) + ',');
    }
    lines.push('});');
    lines.push('');
    lines.push('const text = await response.text();');
    lines.push('console.log(text);');
    return lines.join('\n');
  }

  function buildAxios(c) {
    var lines = [];
    if (c.form.length) lines = lines.concat(jsFormBlock(c.form));
    lines.push('// npm i axios');
    lines.push('const axios = require("axios");');
    lines.push('');
    lines.push('const response = await axios.request({');
    lines.push('  method: ' + q(c.method) + ',');
    lines.push('  url: ' + q(c.url) + ',');
    if (c.headers.length) lines = lines.concat(jsHeaderBlock(c.headers, '  '));
    if (c.form.length) {
      lines.push('  data: formData,');
    } else if (c.data.length) {
      lines.push('  data: ' + q(c.body) + ',');
    }
    lines.push('});');
    lines.push('');
    lines.push('console.log(response.data);');
    return lines.join('\n');
  }

  function buildPython(c) {
    var lines = ['import requests', ''];
    lines.push('url = ' + q(c.url));
    if (c.headers.length) {
      lines.push('headers = {');
      c.headers.forEach(function (header) {
        lines.push('    ' + q(header.name) + ': ' + q(header.value) + ',');
      });
      lines.push('}');
    }

    var args = ['url'];
    if (c.headers.length) args.push('headers=headers');

    if (c.form.length) {
      lines.push('files = {');
      c.form.forEach(function (field) {
        if (field.file) {
          lines.push('    ' + q(field.name) + ': open(' + q(field.value.slice(1)) + ', "rb"),');
        } else {
          lines.push('    ' + q(field.name) + ': (None, ' + q(field.value) + '),');
        }
      });
      lines.push('}');
      args.push('files=files');
    } else if (c.data.length) {
      lines.push('data = ' + q(c.body));
      args.push('data=data');
    }

    lines.push('');
    lines.push('response = requests.request(' + q(c.method) + ', ' + args.join(', ') + ')');
    lines.push('print(response.status_code)');
    lines.push('print(response.text)');
    return lines.join('\n');
  }

  function goString(value) {
    if (String(value).indexOf('`') === -1) return '`' + value + '`';
    return '"' + String(value)
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\n/g, '\\n')
      .replace(/\r/g, '\\r')
      .replace(/\t/g, '\\t') + '"';
  }

  function buildGo(c) {
    var lines = ['package main', '', 'import ('];

    if (c.form.length) {
      lines.push('\t"bytes"');
      lines.push('\t"fmt"');
      lines.push('\t"io"');
      lines.push('\t"mime/multipart"');
      lines.push('\t"net/http"');
      if (c.form.some(function (f) { return f.file; })) lines.push('\t"os"');
    } else {
      lines.push('\t"fmt"');
      lines.push('\t"io"');
      lines.push('\t"net/http"');
      if (c.data.length) lines.push('\t"strings"');
    }
    lines.push(')');
    lines.push('');
    lines.push('func main() {');

    if (c.form.length) {
      lines.push('\tvar body bytes.Buffer');
      lines.push('\twriter := multipart.NewWriter(&body)');
      c.form.forEach(function (field, index) {
        if (field.file) {
          var fileVar = 'file' + index;
          var partVar = 'part' + index;
          lines.push('\t' + fileVar + ', err := os.Open(' + goString(field.value.slice(1)) + ')');
          lines.push('\tif err != nil {');
          lines.push('\t\tpanic(err)');
          lines.push('\t}');
          lines.push('\tdefer ' + fileVar + '.Close()');
          lines.push('\t' + partVar + ', err := writer.CreateFormFile(' + goString(field.name) + ', ' + goString(field.value.slice(1).split(/[\\/]/).pop()) + ')');
          lines.push('\tif err != nil {');
          lines.push('\t\tpanic(err)');
          lines.push('\t}');
          lines.push('\tif _, err := io.Copy(' + partVar + ', ' + fileVar + '); err != nil {');
          lines.push('\t\tpanic(err)');
          lines.push('\t}');
        } else {
          lines.push('\twriter.WriteField(' + goString(field.name) + ', ' + goString(field.value) + ')');
        }
      });
      lines.push('\twriter.Close()');
      lines.push('');
    }

    lines.push('\turl := ' + goString(c.url));
    if (c.form.length) {
      lines.push('\treq, err := http.NewRequest(' + goString(c.method) + ', url, &body)');
    } else if (c.data.length) {
      lines.push('\tpayload := strings.NewReader(' + goString(c.body) + ')');
      lines.push('\treq, err := http.NewRequest(' + goString(c.method) + ', url, payload)');
    } else {
      lines.push('\treq, err := http.NewRequest(' + goString(c.method) + ', url, nil)');
    }
    lines.push('\tif err != nil {');
    lines.push('\t\tpanic(err)');
    lines.push('\t}');
    c.headers.forEach(function (header) {
      lines.push('\treq.Header.Add(' + goString(header.name) + ', ' + goString(header.value) + ')');
    });
    if (c.form.length) {
      lines.push('\treq.Header.Set("Content-Type", writer.FormDataContentType())');
    }

    lines.push('');
    lines.push('\tres, err := http.DefaultClient.Do(req)');
    lines.push('\tif err != nil {');
    lines.push('\t\tpanic(err)');
    lines.push('\t}');
    lines.push('\tdefer res.Body.Close()');
    lines.push('');
    lines.push('\tbodyBytes, err := io.ReadAll(res.Body)');
    lines.push('\tif err != nil {');
    lines.push('\t\tpanic(err)');
    lines.push('\t}');
    lines.push('\tfmt.Println(string(bodyBytes))');
    lines.push('}');
    return lines.join('\n');
  }

  function writeOutput(key, text) {
    outputs[key] = text;
    var el = document.getElementById('cc-out-' + key);
    if (el) el.textContent = text;
  }

  function convert() {
    var command = input.value.trim();
    if (!command) {
      UI.toast('请先粘贴 curl 命令');
      return;
    }
    clearError();
    var parsed;
    try {
      parsed = parseCurl(command);
    } catch (err) {
      showError(err.message);
      return;
    }

    writeOutput('fetch', buildFetch(parsed));
    writeOutput('axios', buildAxios(parsed));
    writeOutput('python', buildPython(parsed));
    writeOutput('go', buildGo(parsed));
    UI.toast('转换完成');
  }

  function switchTab(target) {
    current = target;
    var tabs = document.querySelectorAll('.cc-tab');
    for (var i = 0; i < tabs.length; i += 1) {
      var active = tabs[i].getAttribute('data-target') === target;
      tabs[i].classList.toggle('active', active);
      tabs[i].setAttribute('aria-selected', active ? 'true' : 'false');
    }
    var panes = document.querySelectorAll('.cc-pane');
    for (var j = 0; j < panes.length; j += 1) {
      panes[j].classList.toggle('active', panes[j].getAttribute('data-pane') === target);
    }
  }

  $('cc-tabs').addEventListener('click', function (e) {
    var tab = e.target && e.target.closest ? e.target.closest('.cc-tab') : null;
    if (!tab) return;
    switchTab(tab.getAttribute('data-target'));
  });

  document.querySelector('.cc-panes').addEventListener('click', function (e) {
    var button = e.target && e.target.closest ? e.target.closest('[data-copy]') : null;
    if (!button) return;
    copyText(outputs[button.getAttribute('data-copy')] || '');
  });

  $('cc-run').addEventListener('click', convert);
  $('cc-sample').addEventListener('click', function () {
    input.value = SAMPLE;
    updateMeta();
    convert();
  });
  $('cc-clear').addEventListener('click', function () {
    input.value = '';
    clearError();
    updateMeta();
    ['fetch', 'axios', 'python', 'go'].forEach(function (key) {
      outputs[key] = '';
      var el = document.getElementById('cc-out-' + key);
      if (el) el.innerHTML = '<span class="cc-empty">转换结果会显示在这里</span>';
    });
  });
  input.addEventListener('input', updateMeta);
  input.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') convert();
  });

  function updateMeta() {
    var text = input.value;
    $('cc-meta').textContent = text ? text.length + ' 字符' : '—';
  }

  updateMeta();
  switchTab(current);
  input.value = SAMPLE;
  updateMeta();
  convert();
})();
