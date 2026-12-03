/* ============================================================
   xml-format.js —— XML 格式化 / 压缩 / 校验
   依赖：浏览器内置 DOMParser、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var input = $('xf-input');
  var output = $('xf-output');
  var errorBox = $('xf-error');
  var okBox = $('xf-ok');
  var parser = new DOMParser();

  var SAMPLE = '<?xml version="1.0" encoding="UTF-8"?>\n<toolbox name="HuaYYi">\n  <tool category="text">JSON 格式化</tool>\n  <tool category="text">YAML 转换</tool>\n  <meta>\n    <local>true</local>\n    <upload>false</upload>\n  </meta>\n</toolbox>';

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

  function parseXml(text) {
    if (!text.trim()) throw new Error('请输入 XML 内容');

    var doc = parser.parseFromString(text, 'application/xml');
    var errors = doc.getElementsByTagName('parsererror');
    if (errors.length) {
      var raw = errors[0].textContent || 'XML 解析失败';
      var match = /error on line (\d+) at column (\d+):\s*([^\n]+)/i.exec(raw);
      var message;
      if (match) {
        var reason = match[3]
          .replace(/Below is a rendering[\s\S]*$/i, '')
          .replace(/^Unexpected closing tag/i, '结束标签不匹配')
          .replace(/^Start tag expected/i, '缺少根元素或开始标签')
          .replace(/^Couldn't find end of Start Tag/i, '开始标签未正确结束')
          .replace(/^Premature end of data/i, '内容意外结束')
          .replace(/^Opening and ending tag mismatch/i, '开始与结束标签不匹配')
          .trim();
        message = 'XML 语法错误：' + UI.esc(reason) +
          '（第 ' + match[1] + ' 行，第 ' + match[2] + ' 列）';
      } else {
        var firstLine = raw.replace(/Below is a rendering[\s\S]*$/i, '').replace(/\s+/g, ' ').trim().slice(0, 240);
        message = 'XML 语法错误：' + UI.esc(firstLine || '无法解析');
      }
      throw new Error(message);
    }
    return doc;
  }

  function escapeText(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escapeAttr(value) {
    return escapeText(value).replace(/"/g, '&quot;');
  }

  function attrText(node) {
    var out = '';
    if (!node.attributes) return out;
    for (var i = 0; i < node.attributes.length; i += 1) {
      var attr = node.attributes[i];
      out += ' ' + attr.name + '="' + escapeAttr(attr.value) + '"';
    }
    return out;
  }

  function isBlankText(node) {
    return node.nodeType === 3 && /^\s*$/.test(node.nodeValue || '');
  }

  function childList(node) {
    var list = [];
    var hasElement = false;
    var i;
    for (i = 0; i < node.childNodes.length; i += 1) {
      if (node.childNodes[i].nodeType === 1) { hasElement = true; break; }
    }
    for (i = 0; i < node.childNodes.length; i += 1) {
      var child = node.childNodes[i];
      if (hasElement && isBlankText(child)) continue;
      list.push(child);
    }
    return list;
  }

  function serializeNode(node, level, unit) {
    var indent = unit ? new Array(level + 1).join(unit) : '';
    var innerIndent = unit ? new Array(level + 2).join(unit) : '';
    var type = node.nodeType;

    if (type === 3) {
      return escapeText(node.nodeValue);
    }

    if (type === 4) {
      return '<![CDATA[' + String(node.nodeValue == null ? '' : node.nodeValue) + ']]>';
    }

    if (type === 8) {
      return '<!--' + String(node.nodeValue == null ? '' : node.nodeValue) + '-->';
    }

    if (type === 7) {
      var data = node.data ? ' ' + node.data : '';
      return '<?' + node.target + data + '?>';
    }

    if (type === 10) {
      try {
        return new XMLSerializer().serializeToString(node);
      } catch (err) {
        return '<!DOCTYPE ' + (node.name || '') + '>';
      }
    }

    if (type === 1) {
      var open = '<' + node.nodeName + attrText(node);
      var children = childList(node);

      if (!children.length) return open + '/>';

      var onlyText = true;
      for (var i = 0; i < children.length; i += 1) {
        var t = children[i].nodeType;
        if (t !== 3 && t !== 4) { onlyText = false; break; }
      }

      if (onlyText) {
        var inline = '';
        for (var j = 0; j < children.length; j += 1) {
          inline += serializeNode(children[j], level + 1, unit);
        }
        return open + '>' + inline + '</' + node.nodeName + '>';
      }

      var parts = [];
      for (var k = 0; k < children.length; k += 1) {
        parts.push(serializeNode(children[k], level + 1, unit));
      }

      if (!unit) {
        return open + '>' + parts.join('') + '</' + node.nodeName + '>';
      }

      return open + '>\n' + innerIndent + parts.join('\n' + innerIndent) +
        '\n' + indent + '</' + node.nodeName + '>';
    }

    return '';
  }

  function serializeDocument(doc, indentWidth) {
    var unit = indentWidth ? new Array(indentWidth + 1).join(' ') : '';
    var parts = [];
    for (var i = 0; i < doc.childNodes.length; i += 1) {
      var node = doc.childNodes[i];
      if (isBlankText(node)) continue;
      parts.push(serializeNode(node, 0, unit));
    }
    return parts.join(unit ? '\n' : '');
  }

  function render(text) {
    output.value = text;
    $('xf-output-meta').textContent = text.length + ' 字符 · ' + UI.fmtSize(byteSize(text));
    $('xf-size').textContent = '输入 ' + UI.fmtSize(byteSize(input.value)) + ' → 输出 ' + UI.fmtSize(byteSize(text));
  }

  function run(pretty) {
    clearMessages();
    var doc;
    try {
      doc = parseXml(input.value);
    } catch (err) {
      showError(err.message);
      return;
    }

    var text;
    try {
      text = serializeDocument(doc, pretty ? (Number($('xf-indent').value) || 2) : 0);
    } catch (err) {
      showError('序列化失败：' + UI.esc(err && err.message ? err.message : String(err)));
      return;
    }

    if (!text) {
      showError('未找到可输出的 XML 内容');
      return;
    }

    render(text);
    showOk(pretty ? '格式化完成。' : '已压缩为单行。');
    UI.toast(pretty ? '已格式化' : '已压缩');
  }

  function validate() {
    clearMessages();
    var doc;
    try {
      doc = parseXml(input.value);
    } catch (err) {
      showError(err.message);
      return;
    }
    var root = doc.documentElement;
    var count = doc.getElementsByTagName('*').length;
    showOk('XML 校验通过 · 根节点 <' + UI.esc(root ? root.nodeName : '') + '> · 共 ' +
      count + ' 个元素 · ' + UI.fmtSize(byteSize(input.value)));
  }

  function updateInputMeta() {
    $('xf-input-meta').textContent = input.value.length + ' 字符';
  }

  $('xf-format').addEventListener('click', function () { run(true); });
  $('xf-minify').addEventListener('click', function () { run(false); });
  $('xf-validate').addEventListener('click', validate);
  $('xf-sample').addEventListener('click', function () {
    input.value = SAMPLE;
    updateInputMeta();
    clearMessages();
    run(true);
  });
  $('xf-clear').addEventListener('click', function () {
    input.value = '';
    output.value = '';
    $('xf-output-meta').textContent = '—';
    $('xf-size').textContent = '—';
    updateInputMeta();
    clearMessages();
  });
  $('xf-copy').addEventListener('click', function () {
    copyText(output.value);
  });
  $('xf-download').addEventListener('click', function () {
    if (!output.value) {
      UI.toast('请先格式化或压缩');
      return;
    }
    var name = 'data.xml';
    try {
      var doc = parseXml(input.value);
      if (doc.documentElement && /^[\w.-]+$/.test(doc.documentElement.nodeName)) {
        name = doc.documentElement.nodeName + '.xml';
      }
    } catch (err) {}
    var blob = new Blob([output.value], { type: 'application/xml;charset=utf-8' });
    UI.downloadBlob(blob, name);
  });
  input.addEventListener('input', updateInputMeta);

  updateInputMeta();
})();
