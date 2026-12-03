/* ============================================================
   diff-text.js —— 逐行对比两段文本
   依赖：diff（全局 Diff）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var oldEl = $('df-old');
  var newEl = $('df-new');
  var statsEl = $('df-stats');
  var viewEl = $('df-view');
  var errorBox = $('df-error');
  var runBtn = $('df-run');
  var timer = null;

  var MAX_LINES = 4000;

  var EXAMPLE_OLD = [
    '清晨，城市还没有完全醒来。',
    '街角的早餐店冒着热气。',
    '我们沿着河边慢慢走，',
    '讨论着今天要做的事情。',
    '这是一段用于演示文本对比的示例。'
  ].join('\n');

  var EXAMPLE_NEW = [
    '清晨，城市还没有完全醒来。',
    '街角的早餐店冒着热气。',
    '我们沿着河边慢慢走，',
    '讨论着这个周末要去哪里。',
    '这是一段用于演示文本对比的示例。',
    '新增了一行内容，方便看到差异。'
  ].join('\n');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function clearResult() {
    statsEl.classList.add('hidden');
    viewEl.classList.add('hidden');
    statsEl.innerHTML = '';
    viewEl.innerHTML = '';
  }

  function splitPart(value) {
    var text = String(value || '').replace(/\n$/, '');
    return text === '' ? [] : text.split('\n');
  }

  function buildDiff() {
    var oldText = oldEl.value;
    var newText = newEl.value;

    if (!oldText && !newText) {
      clearResult();
      clearError();
      return;
    }

    if (!window.Diff || typeof window.Diff.diffLines !== 'function') {
      showError('对比组件加载失败，请刷新页面或检查网络');
      return;
    }

    var lineCount = (oldText ? oldText.split('\n').length : 0) +
      (newText ? newText.split('\n').length : 0);
    if (lineCount > MAX_LINES) {
      showError('文本过长（超过 ' + MAX_LINES + ' 行），请分段对比');
      clearResult();
      return;
    }

    var oldSource = oldText && oldText.charAt(oldText.length - 1) !== '\n' ? oldText + '\n' : oldText;
    var newSource = newText && newText.charAt(newText.length - 1) !== '\n' ? newText + '\n' : newText;

    var parts;
    try {
      parts = window.Diff.diffLines(oldSource, newSource);
    } catch (err) {
      showError('对比失败：' + (err && err.message ? err.message : '未知错误'));
      return;
    }

    var rows = [];
    var pending = [];
    var leftNo = 0;
    var rightNo = 0;
    var added = 0;
    var removed = 0;
    var unchanged = 0;

    function pushRow(left, right, leftClass, rightClass) {
      rows.push({
        left: left,
        right: right,
        leftNo: left === null ? null : (leftNo += 1),
        rightNo: right === null ? null : (rightNo += 1),
        leftClass: leftClass,
        rightClass: rightClass
      });
    }

    function flushRemoved() {
      while (pending.length) {
        pushRow(pending.shift(), null, 'df-rm', 'df-empty');
        removed += 1;
      }
    }

    parts.forEach(function (part) {
      var lines = splitPart(part.value);
      if (!lines.length) return;

      if (part.removed) {
        lines.forEach(function (line) {
          pending.push(line);
        });
      } else if (part.added) {
        lines.forEach(function (line) {
          if (pending.length) {
            pushRow(pending.shift(), line, 'df-rm', 'df-add-cell');
            removed += 1;
            added += 1;
          } else {
            pushRow(null, line, 'df-empty', 'df-add-cell');
            added += 1;
          }
        });
      } else {
        flushRemoved();
        lines.forEach(function (line) {
          pushRow(line, line, '', '');
          unchanged += 1;
        });
      }
    });
    flushRemoved();

    if (!rows.length) {
      clearResult();
      clearError();
      return;
    }

    var html = '<table class="df-table">' +
      '<colgroup><col class="df-col-no"><col><col class="df-col-no"><col></colgroup>' +
      '<thead><tr><th>#</th><th>原文</th><th>#</th><th>修改后</th></tr></thead><tbody>';

    rows.forEach(function (row) {
      html += '<tr>' +
        '<td class="df-no">' + (row.leftNo === null ? '' : row.leftNo) + '</td>' +
        '<td class="df-text ' + row.leftClass + '">' + (row.left === null ? '' : UI.esc(row.left)) + '</td>' +
        '<td class="df-no">' + (row.rightNo === null ? '' : row.rightNo) + '</td>' +
        '<td class="df-text ' + row.rightClass + '">' + (row.right === null ? '' : UI.esc(row.right)) + '</td>' +
        '</tr>';
    });

    html += '</tbody></table>';

    viewEl.innerHTML = html;
    viewEl.classList.remove('hidden');

    statsEl.innerHTML = '<span class="df-chip add">新增 ' + added + ' 行</span>' +
      '<span class="df-chip del">删除 ' + removed + ' 行</span>' +
      '<span class="df-chip">未变 ' + unchanged + ' 行</span>';
    statsEl.classList.remove('hidden');

    clearError();
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(buildDiff, 300);
  }

  oldEl.addEventListener('input', schedule);
  newEl.addEventListener('input', schedule);

  runBtn.addEventListener('click', function () {
    UI.setBusy(runBtn, true, '对比中…');
    setTimeout(function () {
      buildDiff();
      UI.setBusy(runBtn, false);
    }, 0);
  });

  $('df-swap').addEventListener('click', function () {
    var temp = oldEl.value;
    oldEl.value = newEl.value;
    newEl.value = temp;
    buildDiff();
    UI.toast('已交换两侧文本');
  });

  $('df-example').addEventListener('click', function () {
    oldEl.value = EXAMPLE_OLD;
    newEl.value = EXAMPLE_NEW;
    buildDiff();
    clearError();
  });

  $('df-clear').addEventListener('click', function () {
    oldEl.value = '';
    newEl.value = '';
    clearResult();
    clearError();
    oldEl.focus();
  });
})();
