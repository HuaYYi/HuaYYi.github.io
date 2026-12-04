/* PDF 转 Word：按文本坐标重建行、段落与分页，使用 docx 生成真实 DOCX */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;
  var PDF_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  var PDF_CMAPS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/';
  var state = { doc: null, file: null, stem: '', busy: false, loadId: 0 };

  function showError(message) {
    $('p2w-error').textContent = message;
    $('p2w-error').classList.remove('hidden');
  }

  function clearError() {
    $('p2w-error').classList.add('hidden');
    $('p2w-error').textContent = '';
  }

  function pdfError(err) {
    if (err && err.name === 'PasswordException') return '该 PDF 已加密，请先解除打开密码后再试';
    return 'PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密或损坏');
  }

  function setProgress(value, text) {
    var percent = Math.max(0, Math.min(100, Math.round(value)));
    $('p2w-bar').style.width = percent + '%';
    $('p2w-pct').textContent = text || percent + '%';
  }

  function median(values) {
    if (!values.length) return 12;
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  function extractLines(content) {
    var entries = [];
    content.items.forEach(function (item) {
      if (!item.str || !item.transform || !item.str.trim()) return;
      var transform = item.transform;
      var height = Math.abs(Number(item.height)) || Math.sqrt(transform[1] * transform[1] + transform[3] * transform[3]) || 12;
      var width = Number(item.width);
      if (!isFinite(width) || width <= 0) width = Math.max(1, item.str.length * height * 0.5);
      entries.push({
        str: item.str.replace(/\s+/g, ' '),
        x: Number(transform[4]) || 0,
        y: Number(transform[5]) || 0,
        width: width,
        height: Math.max(1, height)
      });
    });

    entries.sort(function (a, b) {
      return Math.abs(b.y - a.y) > 0.01 ? b.y - a.y : a.x - b.x;
    });

    var lines = [];
    entries.forEach(function (item) {
      var line = lines.length ? lines[lines.length - 1] : null;
      var tolerance = line ? Math.max(2, Math.min(line.height, item.height) * 0.6) : 0;
      if (!line || Math.abs(item.y - line.y) > tolerance) {
        line = { items: [], y: item.y, height: item.height, count: 0 };
        lines.push(line);
      }
      line.items.push(item);
      line.y = (line.y * line.count + item.y) / (line.count + 1);
      line.count += 1;
      line.height = Math.max(line.height, item.height);
    });

    var result = [];
    lines.forEach(function (line) {
      line.items.sort(function (a, b) { return a.x - b.x; });
      var text = '';
      var previous = null;
      var minX = Infinity;
      var maxX = -Infinity;
      line.items.forEach(function (item) {
        if (previous) {
          var gap = item.x - (previous.x + previous.width);
          var needsSpace = gap > Math.max(1.5, Math.min(previous.height, item.height) * 0.18);
          if (needsSpace && !/\s$/.test(text) && !/^\s/.test(item.str)) text += ' ';
        }
        text += item.str;
        minX = Math.min(minX, item.x);
        maxX = Math.max(maxX, item.x + item.width);
        previous = item;
      });
      text = text.trim();
      if (text) result.push({ text: text, x: minX, right: maxX, y: line.y, height: line.height });
    });

    result.sort(function (a, b) {
      return Math.abs(b.y - a.y) > 0.01 ? b.y - a.y : a.x - b.x;
    });
    return result;
  }

  function isHeading(line, bodySize, enabled) {
    if (!enabled || line.text.length > 100) return false;
    if (line.height >= bodySize * 1.4) return true;
    return line.height >= bodySize * 1.2 && line.text.length <= 40 && !/[。！？.!?]$/.test(line.text);
  }

  function groupParagraphs(lines, headingsEnabled) {
    var bodySize = median(lines.map(function (line) { return line.height; }));
    var paragraphs = [];
    var current = null;

    lines.forEach(function (line) {
      var heading = isHeading(line, bodySize, headingsEnabled);
      var startNew = !current || heading || current.heading;
      if (current && !startNew) {
        var previous = current.lines[current.lines.length - 1];
        var baselineGap = previous.y - line.y;
        var lineDistance = Math.max(bodySize * 1.9, Math.max(previous.height, line.height) * 1.75);
        if (baselineGap > lineDistance || Math.abs(line.x - previous.x) > bodySize * 2.5) startNew = true;
      }
      if (startNew) {
        current = { lines: [], x: line.x, heading: heading, bodySize: bodySize };
        paragraphs.push(current);
      }
      current.lines.push(line);
    });
    return paragraphs;
  }

  function makeWordParagraph(group, docx) {
    var runs = group.lines.map(function (line, index) {
      return new docx.TextRun({ text: line.text, 'break': index ? 1 : 0 });
    });
    var options = {
      children: runs,
      spacing: { after: group.heading ? 160 : 100, line: 280 }
    };
    if (group.heading) {
      var maxHeight = Math.max.apply(null, group.lines.map(function (line) { return line.height; }));
      options.heading = maxHeight >= group.bodySize * 1.65 ? docx.HeadingLevel.HEADING_1 : docx.HeadingLevel.HEADING_2;
    }
    return new docx.Paragraph(options);
  }

  function loadFile(file) {
    if (state.busy || !file) return;
    if (!window.pdfjsLib) {
      showError('PDF 组件加载失败，请检查网络后刷新页面重试');
      return;
    }
    if (!/pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      showError('请选择 PDF 文件');
      return;
    }

    clearError();
    var loadId = ++state.loadId;
    UI.readBuffer(file).then(function (buffer) {
      return window.pdfjsLib.getDocument({ data: new Uint8Array(buffer), cMapUrl: PDF_CMAPS, cMapPacked: true }).promise;
    }).then(function (doc) {
      if (loadId !== state.loadId) {
        if (doc.destroy) doc.destroy();
        return;
      }
      if (state.doc && state.doc.destroy) state.doc.destroy();
      state.doc = doc;
      state.file = file;
      state.stem = UI.baseName(file.name);
      $('p2w-name').textContent = file.name;
      $('p2w-meta').textContent = '共 ' + doc.numPages + ' 页 · ' + UI.fmtSize(file.size);
      $('p2w-drop').classList.add('hidden');
      $('p2w-work').classList.remove('hidden');
      $('p2w-result').classList.add('hidden');
      $('p2w-progress').classList.add('hidden');
    }).catch(function (err) {
      if (loadId === state.loadId) showError(pdfError(err));
    });
  }

  function finish() {
    state.busy = false;
    UI.setBusy($('p2w-start'), false);
    $('p2w-reset').disabled = false;
    $('p2w-progress').classList.add('hidden');
  }

  function start() {
    if (state.busy || !state.doc) return;
    if (!window.docx || !window.docx.Document || !window.docx.Packer) {
      showError('Word 生成组件加载失败，请检查网络后刷新页面重试');
      return;
    }

    state.busy = true;
    clearError();
    $('p2w-result').classList.add('hidden');
    $('p2w-progress').classList.remove('hidden');
    $('p2w-reset').disabled = true;
    UI.setBusy($('p2w-start'), true, '正在转换…');
    setProgress(0, '准备提取文本…');

    var docx = window.docx;
    var children = [];
    var totalCharacters = 0;
    var totalPages = state.doc.numPages;
    var headingsEnabled = $('p2w-headings').checked;

    function nextPage(pageNo) {
      if (pageNo > totalPages) return Promise.resolve();
      setProgress((pageNo - 1) / totalPages * 88, '提取第 ' + pageNo + ' / ' + totalPages + ' 页');
      return state.doc.getPage(pageNo).then(function (page) {
        return page.getTextContent().then(function (content) {
          var lines = extractLines(content);
          lines.forEach(function (line) { totalCharacters += line.text.replace(/\s/g, '').length; });
          var groups = groupParagraphs(lines, headingsEnabled);
          groups.forEach(function (group) { children.push(makeWordParagraph(group, docx)); });
          if (page.cleanup) page.cleanup();
          if (pageNo < totalPages) children.push(new docx.Paragraph({ children: [new docx.PageBreak()] }));
        });
      }).then(function () {
        setProgress(pageNo / totalPages * 88, '已处理第 ' + pageNo + ' / ' + totalPages + ' 页');
        return nextPage(pageNo + 1);
      });
    }

    nextPage(1).then(function () {
      if (!totalCharacters) throw new Error('未提取到文字；如果这是扫描件或纯图片 PDF，请先进行 OCR 识别');
      setProgress(94, '正在生成 DOCX 文档…');
      var document = new docx.Document({
        creator: 'HuaYYi 工具箱',
        title: state.stem,
        sections: [{ properties: {}, children: children }]
      });
      return docx.Packer.toBlob(document);
    }).then(function (blob) {
      var filename = state.stem + '.docx';
      setProgress(100, '转换完成');
      UI.downloadBlob(blob, filename);
      $('p2w-result').textContent = 'DOCX 已生成并开始下载：' + filename + ' · ' + UI.fmtSize(blob.size) +
        '，共处理 ' + totalPages + ' 页。';
      $('p2w-result').classList.remove('hidden');
      UI.toast('Word 文档已生成');
      finish();
    }).catch(function (err) {
      showError('转换失败：' + (err && err.message ? err.message : String(err)));
      finish();
    });
  }

  function reset() {
    if (state.busy) return;
    state.loadId += 1;
    if (state.doc && state.doc.destroy) state.doc.destroy();
    state.doc = null;
    state.file = null;
    state.stem = '';
    $('p2w-work').classList.add('hidden');
    $('p2w-drop').classList.remove('hidden');
    $('p2w-result').classList.add('hidden');
    $('p2w-progress').classList.add('hidden');
    clearError();
  }

  UI.bindDropzone($('p2w-drop'), $('p2w-file'), function (files) { loadFile(files[0]); });
  $('p2w-start').addEventListener('click', start);
  $('p2w-reset').addEventListener('click', reset);

  if (window.pdfjsLib) window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER;
  else showError('PDF 组件加载失败，请检查网络后刷新页面重试');
})();
