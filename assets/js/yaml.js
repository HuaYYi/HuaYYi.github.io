/* ============================================================
   yaml.js —— YAML 与 JSON 双向转换
   依赖：js-yaml（jsyaml）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var input = $('yaml-input');
  var output = $('yaml-output');
  var errorBox = $('yaml-error');
  var okBox = $('yaml-ok');
  var lastType = 'json';

  var SAMPLE = 'name: HuaYYi 工具箱\nversion: 1\nlocal: true\ntools:\n  - json\n  - yaml\n  - xml\nauthor:\n  name: HuaYYi\n  site: https://example.com\n';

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
    errorBox.innerHTML = '';
    okBox.classList.add('hidden');
    okBox.textContent = '';
  }

  function showError(html) {
    okBox.classList.add('hidden');
    errorBox.innerHTML = html;
    errorBox.classList.remove('hidden');
  }

  function showOk(message) {
    errorBox.classList.add('hidden');
    okBox.textContent = message;
    okBox.classList.remove('hidden');
  }

  function render(text, type) {
    output.value = text;
    lastType = type;
    $('yaml-output-meta').textContent = text.length + ' 字符 · ' + UI.fmtSize(byteSize(text));
    $('yaml-size').textContent = '输入 ' + UI.fmtSize(byteSize(input.value)) + ' → 输出 ' + UI.fmtSize(byteSize(text));
  }

  function yamlErrorMessage(err) {
    var reason = err && err.reason ? err.reason : (err && err.message ? err.message : '未知错误');
    var maps = [
      [/^unexpected end of the stream within a flow collection/i, '流式集合（[] 或 {}）没有正常结束'],
      [/^unexpected end of the stream within a quoted scalar/i, '引号没有闭合'],
      [/^bad indentation of a mapping entry/i, '映射条目的缩进不正确'],
      [/^bad indentation of a sequence entry/i, '序列条目的缩进不正确'],
      [/^duplicated mapping key/i, '存在重复的键名'],
      [/^can not read a block mapping entry/i, '无法读取该映射条目，请检查缩进'],
      [/^unexpected character/i, '存在无法识别的字符']
    ];
    for (var i = 0; i < maps.length; i += 1) {
      if (maps[i][0].test(reason)) {
        reason = reason.replace(maps[i][0], maps[i][1]);
        break;
      }
    }
    var message = 'YAML 语法错误：' + UI.esc(reason);
    if (err && err.mark && typeof err.mark.line === 'number') {
      message += '（第 ' + (err.mark.line + 1) + ' 行，第 ' + (err.mark.column + 1) + ' 列）';
      if (err.mark.snippet) {
        message += '<br><span class="yaml-error-code">' + UI.esc(String(err.mark.snippet).slice(0, 400)) + '</span>';
      }
    }
    return message;
  }

  function jsonErrorMessage(err, text) {
    var raw = err && err.message ? String(err.message) : '未知错误';
    var message = 'JSON 语法错误：' + UI.esc(raw);
    var posMatch = /position (\d+)/i.exec(raw);
    if (posMatch) {
      var pos = Number(posMatch[1]);
      if (pos >= 0 && pos <= text.length) {
        var upto = text.slice(0, pos).split('\n');
        message += '（第 ' + upto.length + ' 行，第 ' + (upto[upto.length - 1].length + 1) + ' 列）';
        var line = text.split('\n')[upto.length - 1];
        if (line != null && line.length <= 200) {
          message += '<br><span class="yaml-error-code">' + UI.esc(line) + '</span>';
        }
      }
    }
    return message;
  }

  function requireLib() {
    if (!window.jsyaml) {
      showError('YAML 组件加载失败，请刷新页面或检查网络');
      return false;
    }
    return true;
  }

  function yamlToJson() {
    clearMessages();
    if (!requireLib()) return;
    var text = input.value;
    if (!text.trim()) {
      showError('请输入 YAML 内容');
      return;
    }

    var data;
    try {
      data = window.jsyaml.load(text);
    } catch (err) {
      showError(yamlErrorMessage(err));
      return;
    }

    var indent = Number($('yaml-indent').value) || 2;
    var json = JSON.stringify(data === undefined ? null : data, null, indent);
    render(json, 'json');
    showOk('转换完成，可复制或下载 JSON 文件。');
    UI.toast('已转换为 JSON');
  }

  function jsonToYaml() {
    clearMessages();
    if (!requireLib()) return;
    var text = input.value;
    if (!text.trim()) {
      showError('请输入 JSON 内容');
      return;
    }

    var data;
    try {
      data = JSON.parse(text);
    } catch (err) {
      showError(jsonErrorMessage(err, text));
      return;
    }

    var yaml;
    try {
      yaml = window.jsyaml.dump(data, { indent: 2, lineWidth: -1, noRefs: true });
    } catch (err) {
      showError('YAML 生成失败：' + UI.esc(err && err.message ? err.message : String(err)));
      return;
    }

    render(yaml, 'yaml');
    showOk('转换完成，可复制或下载 YAML 文件。');
    UI.toast('已转换为 YAML');
  }

  function updateInputMeta() {
    $('yaml-input-meta').textContent = input.value.length + ' 字符';
  }

  $('yaml-to-json').addEventListener('click', yamlToJson);
  $('json-to-yaml').addEventListener('click', jsonToYaml);
  $('yaml-sample').addEventListener('click', function () {
    input.value = SAMPLE;
    updateInputMeta();
    clearMessages();
    yamlToJson();
  });
  $('yaml-clear').addEventListener('click', function () {
    input.value = '';
    output.value = '';
    $('yaml-output-meta').textContent = '—';
    $('yaml-size').textContent = '—';
    updateInputMeta();
    clearMessages();
  });
  $('yaml-copy').addEventListener('click', function () {
    copyText(output.value);
  });
  $('yaml-download').addEventListener('click', function () {
    if (!output.value) {
      UI.toast('请先转换内容');
      return;
    }
    var isJson = lastType === 'json';
    var blob = new Blob([output.value], {
      type: isJson ? 'application/json;charset=utf-8' : 'text/yaml;charset=utf-8'
    });
    UI.downloadBlob(blob, isJson ? 'data.json' : 'data.yaml');
  });
  input.addEventListener('input', updateInputMeta);

  if (!window.jsyaml) {
    showError('YAML 组件加载失败，请刷新页面或检查网络');
  }
  updateInputMeta();
})();
