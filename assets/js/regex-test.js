/* ============================================================
   regex-test.js —— 正则表达式测试与匹配高亮
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var patternInput = $('rg-pattern');
  var textArea = $('rg-text');
  var flagBoxes = document.querySelectorAll('.rg-flag input');
  var hintBox = $('rg-hint');
  var errorBox = $('rg-error');
  var countBox = $('rg-count');
  var highlightBox = $('rg-highlight');
  var matchesBox = $('rg-matches');
  var metaBox = $('rg-meta');

  var MAX_MATCHES = 2000;
  var MAX_ROWS = 200;

  var PRESETS = {
    email: {
      pattern: '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}',
      flags: ['g', 'i']
    },
    url: {
      pattern: 'https?:\\/\\/[^\\s/$.?#].[^\\s]*',
      flags: ['g', 'i']
    },
    chinese: {
      pattern: '[\\u4e00-\\u9fa5]+',
      flags: ['g']
    },
    digits: {
      pattern: '-?\\d+(?:\\.\\d+)?',
      flags: ['g']
    }
  };

  function getFlags() {
    var flags = '';
    for (var i = 0; i < flagBoxes.length; i += 1) {
      if (flagBoxes[i].checked) flags += flagBoxes[i].value;
    }
    return flags;
  }

  function setFlags(flags) {
    for (var i = 0; i < flagBoxes.length; i += 1) {
      flagBoxes[i].checked = flags.indexOf(flagBoxes[i].value) !== -1;
    }
  }

  function showHint(message) {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
    hintBox.textContent = message;
    hintBox.classList.remove('hidden');
  }

  function showError(message) {
    hintBox.classList.add('hidden');
    hintBox.textContent = '';
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearMessages() {
    hintBox.classList.add('hidden');
    hintBox.textContent = '';
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function resetOutput() {
    countBox.textContent = '0 处匹配';
    highlightBox.innerHTML = '';
    matchesBox.innerHTML = '';
    metaBox.textContent = '—';
  }

  function buildHighlight(text, matches) {
    var html = '';
    var pos = 0;

    for (var i = 0; i < matches.length; i += 1) {
      var match = matches[i];
      var start = match.index;
      if (start < pos) continue;

      html += UI.esc(text.slice(pos, start));

      if (match[0] === '') {
        html += '<mark class="rg-zero" title="空匹配">∅</mark>';
        pos = start;
      } else {
        html += '<mark>' + UI.esc(match[0]) + '</mark>';
        pos = start + match[0].length;
      }
    }

    html += UI.esc(text.slice(pos));
    return html;
  }

  function matchRow(match, index) {
    var groups = [];
    for (var i = 1; i < match.length; i += 1) {
      var value = match[i];
      groups.push('<div><span class="rg-group-name">组 ' + i + '：</span>' +
        '<span class="rg-group-val">' +
        (value === undefined ? '<em>未参与匹配</em>' : UI.esc(value === '' ? '（空字符串）' : value)) +
        '</span></div>');
    }

    if (match.groups) {
      var names = Object.keys(match.groups);
      for (var j = 0; j < names.length; j += 1) {
        var name = names[j];
        var groupValue = match.groups[name];
        groups.push('<div><span class="rg-group-name">命名组 ' + UI.esc(name) + '：</span>' +
          '<span class="rg-group-val">' +
          (groupValue === undefined ? '<em>未参与匹配</em>' : UI.esc(groupValue === '' ? '（空字符串）' : groupValue)) +
          '</span></div>');
      }
    }

    return '<div class="rg-match">' +
      '<div class="rg-match-head">' +
        '<span class="rg-match-index">#' + (index + 1) + '</span>' +
        '<span>位置 ' + match.index + '</span>' +
        '<span>长度 ' + match[0].length + '</span>' +
      '</div>' +
      '<div class="rg-match-value">' +
        (match[0] === '' ? '（空匹配）' : UI.esc(match[0])) +
      '</div>' +
      (groups.length ? '<div class="rg-groups">' + groups.join('') + '</div>' : '') +
      '</div>';
  }

  function run() {
    clearMessages();

    var pattern = patternInput.value;
    if (!pattern) {
      resetOutput();
      highlightBox.innerHTML = textArea.value ? UI.esc(textArea.value) : '';
      showHint('请输入正则表达式');
      return;
    }

    var flags = getFlags();
    var re;
    try {
      re = new RegExp(pattern, flags);
    } catch (err) {
      resetOutput();
      showError('正则表达式无效：' + (err && err.message ? err.message : '语法错误'));
      return;
    }

    var text = textArea.value;
    metaBox.textContent = '/' + pattern + '/' + flags;

    if (!text) {
      resetOutput();
      showHint('请输入测试文本');
      return;
    }

    var matches = [];
    var truncated = false;
    var match;

    if (flags.indexOf('g') === -1 && flags.indexOf('y') === -1) {
      match = re.exec(text);
      if (match) matches.push(match);
    } else {
      while ((match = re.exec(text)) !== null) {
        matches.push(match);
        if (match[0] === '') re.lastIndex += 1;
        if (matches.length >= MAX_MATCHES) {
          truncated = true;
          break;
        }
      }
    }

    countBox.textContent = matches.length + ' 处匹配';
    highlightBox.innerHTML = buildHighlight(text, matches);

    if (!matches.length) {
      matchesBox.innerHTML = '<div class="empty" style="padding:28px 16px;">没有匹配到内容</div>';
      return;
    }

    var rows = [];
    var limit = Math.min(matches.length, MAX_ROWS);
    for (var i = 0; i < limit; i += 1) {
      rows.push(matchRow(matches[i], i));
    }
    if (matches.length > limit || truncated) {
      rows.push('<div class="empty" style="padding:16px;">' +
        (truncated ? '匹配数量过多，已停止统计（上限 ' + MAX_MATCHES + ' 处）。' : '仅展示前 ' + MAX_ROWS + ' 条匹配。') +
        '</div>');
    }
    matchesBox.innerHTML = rows.join('');

    if (flags.indexOf('g') === -1 && flags.indexOf('y') === -1) {
      UI.toast('未启用 g，仅显示首个匹配');
    }
  }

  for (var i = 0; i < flagBoxes.length; i += 1) {
    flagBoxes[i].addEventListener('change', run);
  }

  patternInput.addEventListener('input', run);
  textArea.addEventListener('input', run);

  $('rg-preset').addEventListener('change', function () {
    var preset = PRESETS[$('rg-preset').value];
    if (!preset) return;
    patternInput.value = preset.pattern;
    setFlags(preset.flags);
    run();
  });

  run();
})();
