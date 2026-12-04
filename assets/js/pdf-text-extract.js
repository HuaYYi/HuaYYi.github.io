/* ============================================================
   pdf-text-extract.js —— 按页提取 PDF 内嵌文本
   依赖：pdf.js（pdfjsLib）、tool-utils.js；不包含 OCR
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;
  var PDFJS_VERSION = '3.11.174';
  var PDFJS_BASE = 'https://fastly.jsdelivr.net/npm/pdfjs-dist@' + PDFJS_VERSION + '/';

  var state = {
    file: null,
    doc: null,
    pageCount: 0,
    text: '',
    busy: false,
    opening: false
  };

  var drop = $('tx-drop');
  var input = $('tx-file');
  var dzSub = $('tx-dz-sub');
  var work = $('tx-work');
  var startBtn = $('tx-start');
  var resetBtn = $('tx-reset');
  var progress = $('tx-progress');
  var bar = $('tx-bar');
  var pct = $('tx-pct');
  var errorBox = $('tx-error');
  var resultsBox = $('tx-results');
  var preview = $('tx-preview');
  var summary = $('tx-summary');

  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_BASE + 'build/pdf.worker.min.js';
  }

  function showError(message, warning) {
    errorBox.textContent = message;
    errorBox.className = 'alert' + (warning ? ' warn' : '');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
    errorBox.className = 'alert hidden';
  }

  function resetResults() {
    state.text = '';
    preview.value = '';
    summary.textContent = '';
    resultsBox.classList.add('hidden');
  }

  function resetAll() {
    if (state.busy || state.opening) return;
    if (state.doc && state.doc.destroy) state.doc.destroy();
    state.file = null;
    state.doc = null;
    state.pageCount = 0;
    resetResults();
    clearError();
    progress.classList.add('hidden');
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    dzSub.textContent = '单个 PDF 文件，仅提取已有文本，不包含 OCR';
  }

  function loadFile(file) {
    if (state.busy || state.opening || !file) return;
    if (!/pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      showError('请选择 PDF 文件');
      return;
    }
    if (!window.pdfjsLib) {
      showError('PDF 组件加载失败，请检查网络后刷新页面重试');
      return;
    }

    clearError();
    resetResults();
    state.opening = true;
    dzSub.textContent = '正在打开 PDF，请稍候…';

    if (state.doc && state.doc.destroy) state.doc.destroy();
    state.doc = null;

    UI.readBuffer(file).then(function (buffer) {
      return pdfjsLib.getDocument({
        data: new Uint8Array(buffer),
        cMapUrl: PDFJS_BASE + 'cmaps/',
        cMapPacked: true
      }).promise;
    }).then(function (doc) {
      state.doc = doc;
      state.file = file;
      state.pageCount = doc.numPages;
      $('tx-name').textContent = file.name;
      $('tx-meta').textContent = '共 ' + doc.numPages + ' 页 · ' + UI.fmtSize(file.size);
      drop.classList.add('hidden');
      work.classList.remove('hidden');
      progress.classList.add('hidden');
      startBtn.disabled = false;
    }).catch(function (err) {
      state.file = null;
      if (err && err.name === 'PasswordException') {
        showError('该 PDF 已加密或设置了打开密码，请先解密后再试');
      } else {
        showError('PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密或损坏'));
      }
    }).then(function () {
      state.opening = false;
      dzSub.textContent = '单个 PDF 文件，仅提取已有文本，不包含 OCR';
    });
  }

  function parsePages(text, max) {
    var tokens = String(text || '').split(/[,，;；\s]+/).filter(Boolean);
    if (!tokens.length) throw new Error('请输入页码，例如 1-3, 5');
    var pages = [];
    var seen = {};

    tokens.forEach(function (token) {
      var match = /^(\d+)\s*-\s*(\d+)$/.exec(token);
      var start;
      var end;
      if (match) {
        start = Number(match[1]);
        end = Number(match[2]);
      } else if (/^\d+$/.test(token)) {
        start = end = Number(token);
      } else {
        throw new Error('无法识别页码「' + token + '」');
      }
      if (start < 1 || end < 1 || start > max || end > max) {
        throw new Error('页码「' + token + '」超出 1-' + max + ' 页');
      }
      if (start > end) {
        var swap = start;
        start = end;
        end = swap;
      }
      for (var page = start; page <= end; page += 1) {
        if (!seen[page]) {
          seen[page] = true;
          pages.push(page);
        }
      }
    });

    return pages.sort(function (a, b) { return a - b; });
  }

  function angleDifference(a, b) {
    var diff = Math.abs(a - b) % 360;
    return Math.min(diff, 360 - diff);
  }

  /* pdf.js 的返回顺序不一定等于阅读顺序。这里按基线 y 聚成行，
     行内按 x 排序，并用片段间距补回必要的空格。 */
  function itemsToText(items) {
    var positioned = [];

    items.forEach(function (item) {
      if (typeof item.str !== 'string' || !item.str.length || !item.transform) return;
      var transform = item.transform;
      var height = Number(item.height) || Math.sqrt(
        transform[2] * transform[2] + transform[3] * transform[3]
      ) || Math.abs(transform[0]) || 10;
      positioned.push({
        str: item.str,
        x: Number(transform[4]) || 0,
        y: Number(transform[5]) || 0,
        width: Math.abs(Number(item.width) || 0),
        height: Math.abs(height),
        angle: Math.atan2(transform[1], transform[0]) * 180 / Math.PI
      });
    });

    positioned.sort(function (a, b) {
      if (Math.abs(a.y - b.y) > 0.01) return b.y - a.y;
      return a.x - b.x;
    });

    var lines = [];
    positioned.forEach(function (item) {
      var target = null;
      var bestDelta = Infinity;
      var first = Math.max(0, lines.length - 8);
      for (var i = lines.length - 1; i >= first; i -= 1) {
        var line = lines[i];
        var tolerance = Math.max(2, Math.min(item.height, line.height) * 0.45);
        var delta = Math.abs(item.y - line.y);
        if (delta <= tolerance && angleDifference(item.angle, line.angle) < 5 && delta < bestDelta) {
          target = line;
          bestDelta = delta;
        }
      }
      if (!target) {
        target = { y: item.y, height: item.height, angle: item.angle, items: [] };
        lines.push(target);
      }
      target.items.push(item);
      target.height = Math.max(target.height, item.height);
    });

    lines.sort(function (a, b) { return b.y - a.y; });
    var output = [];
    var previous = null;

    lines.forEach(function (line) {
      line.items.sort(function (a, b) { return a.x - b.x; });
      var text = '';
      var endX = null;
      line.items.forEach(function (item) {
        var needsSpace = endX !== null && item.x - endX > Math.max(1, item.height * 0.18) &&
          !/\s$/.test(text) && !/^\s/.test(item.str);
        if (needsSpace) text += ' ';
        text += item.str;
        endX = endX === null ? item.x + item.width : Math.max(endX, item.x + item.width);
      });
      text = text.replace(/[ \t]+$/g, '');
      if (previous && previous.y - line.y > Math.max(previous.height, line.height) * 1.8) {
        output.push('');
      }
      output.push(text);
      previous = line;
    });

    return output.join('\n');
  }

  function updateProgress(done, total) {
    var percent = total ? Math.round(done / total * 100) : 0;
    bar.style.width = percent + '%';
    pct.textContent = '第 ' + done + '/' + total + ' 页 · ' + percent + '%';
  }

  function start() {
    if (state.busy || !state.doc) return;
    var pages;
    try {
      if ($('tx-scope').value === 'all') {
        pages = [];
        for (var i = 1; i <= state.pageCount; i += 1) pages.push(i);
      } else {
        pages = parsePages($('tx-pages').value, state.pageCount);
      }
    } catch (err) {
      showError(err.message);
      return;
    }

    state.busy = true;
    clearError();
    resetResults();
    UI.setBusy(startBtn, true, '正在提取…');
    resetBtn.disabled = true;
    progress.classList.remove('hidden');
    updateProgress(0, pages.length);

    var chunks = [];
    var emptyPages = [];
    var failedPages = [];
    var index = 0;

    function nextPage() {
      if (index >= pages.length) return Promise.resolve();
      var pageNo = pages[index];
      index += 1;

      return state.doc.getPage(pageNo).then(function (page) {
        return page.getTextContent();
      }).then(function (content) {
        var text = itemsToText(content.items || []);
        if (!text.replace(/\s/g, '')) {
          emptyPages.push(pageNo);
          text = '[本页未检测到可提取文本，可能为扫描页；本工具不进行 OCR。]';
        }
        chunks.push('===== 第 ' + pageNo + ' 页 =====\n' + text);
      }).catch(function (err) {
        failedPages.push(pageNo);
        chunks.push('===== 第 ' + pageNo + ' 页 =====\n[本页提取失败：' +
          (err && err.message ? err.message : String(err)) + ']');
      }).then(function () {
        updateProgress(chunks.length, pages.length);
        return nextPage();
      });
    }

    nextPage().then(function () {
      state.text = chunks.join('\n\n');
      preview.value = state.text;
      var message = '已处理 ' + pages.length + ' 页';
      if (emptyPages.length) message += '；未检测到文本 ' + emptyPages.length + ' 页（第 ' + emptyPages.join('、') + ' 页）';
      if (failedPages.length) message += '；提取失败 ' + failedPages.length + ' 页（第 ' + failedPages.join('、') + ' 页）';
      summary.textContent = message + '。';
      resultsBox.classList.remove('hidden');
      if (failedPages.length) {
        showError('部分页面提取失败，失败原因已写入对应分页位置。', true);
      } else if (emptyPages.length) {
        showError('部分页面没有内嵌文本，可能需要在其他工具中进行 OCR。', true);
      }
      UI.toast('文本提取完成');
    }).catch(function (err) {
      showError('文本提取失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      state.busy = false;
      UI.setBusy(startBtn, false);
      resetBtn.disabled = false;
      progress.classList.add('hidden');
    });
  }

  function fallbackCopy() {
    preview.focus();
    preview.select();
    var copied = document.execCommand && document.execCommand('copy');
    preview.setSelectionRange(0, 0);
    if (!copied) return Promise.reject(new Error('浏览器未允许复制，请在文本框中手动复制'));
    return Promise.resolve();
  }

  function copyText() {
    if (!state.text) return;
    var operation;
    if (navigator.clipboard && window.isSecureContext) {
      operation = navigator.clipboard.writeText(state.text);
    } else {
      operation = fallbackCopy();
    }
    operation.then(function () {
      UI.toast('文本已复制');
    }).catch(function (err) {
      showError('复制失败：' + (err && err.message ? err.message : String(err)), true);
    });
  }

  function downloadText() {
    if (!state.text || !state.file) return;
    var blob = new Blob(['\ufeff', state.text], { type: 'text/plain;charset=utf-8' });
    UI.downloadBlob(blob, UI.baseName(state.file.name) + '-text.txt');
  }

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  resetBtn.addEventListener('click', resetAll);
  startBtn.addEventListener('click', start);
  $('tx-copy').addEventListener('click', copyText);
  $('tx-download').addEventListener('click', downloadText);
  $('tx-scope').addEventListener('change', function () {
    $('tx-pages-field').classList.toggle('hidden', $('tx-scope').value !== 'range');
  });

  if (!window.pdfjsLib) {
    showError('PDF 组件加载失败，请检查网络后刷新页面重试');
    startBtn.disabled = true;
  }
})();
