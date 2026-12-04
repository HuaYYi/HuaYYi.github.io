/* PDF 转 Excel：按 y 坐标聚行、按 x 间距拆列，使用 SheetJS 生成真实 XLSX */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;
  var PDF_WORKER = 'https://fastly.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  var PDF_CMAPS = 'https://fastly.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/';
  var XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  var state = { doc: null, file: null, stem: '', busy: false, loadId: 0 };

  function showError(message) {
    $('p2x-error').textContent = message;
    $('p2x-error').classList.remove('hidden');
  }

  function clearError() {
    $('p2x-error').classList.add('hidden');
    $('p2x-error').textContent = '';
  }

  function pdfError(err) {
    if (err && err.name === 'PasswordException') return '该 PDF 已加密，请先解除打开密码后再试';
    return 'PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密或损坏');
  }

  function setProgress(value, text) {
    var percent = Math.max(0, Math.min(100, Math.round(value)));
    $('p2x-bar').style.width = percent + '%';
    $('p2x-pct').textContent = text || percent + '%';
  }

  function parsePageRange(value, pageCount) {
    var text = String(value || '').trim();
    if (!text) {
      var all = [];
      for (var n = 1; n <= pageCount; n += 1) all.push(n);
      return all;
    }

    var pages = [];
    var seen = {};
    var parts = text.replace(/，/g, ',').split(',');
    parts.forEach(function (part) {
      var match = part.trim().match(/^(\d+)(?:\s*[-–—]\s*(\d+))?$/);
      if (!match) throw new Error('页面范围格式不正确，请使用如 1-3,5,8-10 的格式');
      var start = Number(match[1]);
      var end = match[2] ? Number(match[2]) : start;
      if (start < 1 || end < 1 || start > pageCount || end > pageCount) {
        throw new Error('页面范围超出本文档的 1–' + pageCount + ' 页');
      }
      if (start > end) throw new Error('页面范围的起始页不能大于结束页');
      for (var page = start; page <= end; page += 1) {
        if (!seen[page]) {
          seen[page] = true;
          pages.push(page);
        }
      }
    });
    if (!pages.length) throw new Error('请至少指定一个页面');
    return pages;
  }

  function median(values) {
    if (!values.length) return 12;
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  function collectEntries(content) {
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
    return entries;
  }

  function applyMatrix(m, x, y) {
    return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  }

  function multiplyMatrix(m1, m2) {
    return [
      m1[0] * m2[0] + m1[2] * m2[1],
      m1[1] * m2[0] + m1[3] * m2[1],
      m1[0] * m2[2] + m1[2] * m2[3],
      m1[1] * m2[2] + m1[3] * m2[3],
      m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
      m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
    ];
  }

  /* 从绘制指令中收集水平/垂直线段，用于按线条网格重建表格 */
  function collectGraphics(operatorList) {
    var ops = window.pdfjsLib.OPS;
    var hs = [];
    var vs = [];
    var ctm = [1, 0, 0, 1, 0, 0];
    var stack = [];

    function addSegment(p1, p2) {
      var dx = p2[0] - p1[0];
      var dy = p2[1] - p1[1];
      if (Math.abs(dy) <= 1 && Math.abs(dx) >= 15) {
        hs.push({ y: (p1[1] + p2[1]) / 2, x1: Math.min(p1[0], p2[0]), x2: Math.max(p1[0], p2[0]) });
      } else if (Math.abs(dx) <= 1 && Math.abs(dy) >= 6) {
        vs.push({ x: (p1[0] + p2[0]) / 2, y1: Math.min(p1[1], p2[1]), y2: Math.max(p1[1], p2[1]) });
      }
    }

    function addRect(p1, p2) {
      var x1 = Math.min(p1[0], p2[0]);
      var x2 = Math.max(p1[0], p2[0]);
      var y1 = Math.min(p1[1], p2[1]);
      var y2 = Math.max(p1[1], p2[1]);
      if (x2 - x1 < 6 || y2 - y1 < 6) return;
      addSegment([x1, y1], [x2, y1]);
      addSegment([x1, y2], [x2, y2]);
      addSegment([x1, y1], [x1, y2]);
      addSegment([x2, y1], [x2, y2]);
    }

    for (var i = 0; i < operatorList.fnArray.length; i += 1) {
      var fn = operatorList.fnArray[i];
      var args = operatorList.argsArray[i];
      if (fn === ops.save) { stack.push(ctm.slice()); continue; }
      if (fn === ops.restore) { ctm = stack.pop() || [1, 0, 0, 1, 0, 0]; continue; }
      if (fn === ops.transform) { ctm = multiplyMatrix(ctm, args); continue; }
      if (fn === ops.rectangle) {
        addRect(applyMatrix(ctm, args[0], args[1]),
          applyMatrix(ctm, args[0] + args[2], args[1] + args[3]));
        continue;
      }
      if (fn !== ops.constructPath) continue;

      var pathOps = args[0];
      var coords = args[1];
      var offset = 0;
      var current = null;
      for (var k = 0; k < pathOps.length; k += 1) {
        var sub = pathOps[k];
        if (sub === ops.moveTo) {
          current = applyMatrix(ctm, coords[offset], coords[offset + 1]);
          offset += 2;
        } else if (sub === ops.lineTo) {
          var next = applyMatrix(ctm, coords[offset], coords[offset + 1]);
          offset += 2;
          if (current) addSegment(current, next);
          current = next;
        } else if (sub === ops.curveTo) {
          offset += 6;
          current = null;
        } else if (sub === ops.rectangle) {
          addRect(applyMatrix(ctm, coords[offset], coords[offset + 1]),
            applyMatrix(ctm, coords[offset] + coords[offset + 2], coords[offset + 1] + coords[offset + 3]));
          offset += 4;
          current = null;
        }
      }
    }
    return { hs: hs, vs: vs };
  }

  function clusterValues(values, tolerance) {
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var clusters = [];
    sorted.forEach(function (value) {
      var last = clusters[clusters.length - 1];
      if (last && value - last.value <= tolerance) {
        last.sum += value;
        last.count += 1;
        last.value = last.sum / last.count;
      } else {
        clusters.push({ value: value, sum: value, count: 1 });
      }
    });
    return clusters.map(function (c) { return c.value; });
  }

  function tableFromText(content, knownEntries) {
    var entries = knownEntries || collectEntries(content);
    if (!entries.length) return { rows: [], characters: 0 };

    var bodySize = median(entries.map(function (item) { return item.height; }));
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

    var segmentsByRow = [];
    var allSegments = [];
    var characters = 0;
    lines.forEach(function (line) {
      line.items.sort(function (a, b) { return a.x - b.x; });
      var segments = [];
      var segment = null;
      var previous = null;

      function appendText(item, smallGap) {
        if (smallGap && segment.text && !/\s$/.test(segment.text) && !/^\s/.test(item.str)) segment.text += ' ';
        segment.text += item.str;
        segment.end = item.x + item.width;
      }

      line.items.forEach(function (item) {
        if (!previous) {
          segment = { text: '', start: item.x, end: item.x + item.width };
          segments.push(segment);
          appendText(item, false);
        } else {
          var gap = item.x - (previous.x + previous.width);
          var columnGap = Math.max(10, Math.max(previous.height, item.height) * 1.25);
          if (gap > columnGap) {
            segment = { text: '', start: item.x, end: item.x + item.width };
            segments.push(segment);
            appendText(item, false);
          } else {
            appendText(item, gap > Math.max(1.5, Math.min(previous.height, item.height) * 0.18));
          }
        }
        previous = item;
      });

      segments = segments.map(function (cell) {
        cell.text = cell.text.trim();
        return cell;
      }).filter(function (cell) { return !!cell.text; });
      if (segments.length) {
        segmentsByRow.push({ y: line.y, segments: segments });
        segments.forEach(function (cell) {
          allSegments.push(cell);
          characters += cell.text.replace(/\s/g, '').length;
        });
      }
    });

    segmentsByRow.sort(function (a, b) { return b.y - a.y; });
    var starts = allSegments.map(function (cell) { return cell.start; }).sort(function (a, b) { return a - b; });
    var clusters = [];
    var tolerance = Math.max(8, bodySize * 1.25);
    starts.forEach(function (x) {
      var cluster = clusters.length ? clusters[clusters.length - 1] : null;
      if (!cluster || Math.abs(x - cluster.mean) > tolerance) {
        cluster = { mean: x, count: 0 };
        clusters.push(cluster);
      }
      cluster.mean = (cluster.mean * cluster.count + x) / (cluster.count + 1);
      cluster.count += 1;
    });
    var columns = clusters.map(function (cluster) { return cluster.mean; });

    var rows = segmentsByRow.map(function (line) {
      var row = new Array(columns.length);
      for (var i = 0; i < columns.length; i += 1) row[i] = '';
      line.segments.forEach(function (cell) {
        var best = 0;
        var bestDistance = Infinity;
        columns.forEach(function (x, index) {
          var distance = Math.abs(cell.start - x);
          if (distance < bestDistance) {
            bestDistance = distance;
            best = index;
          }
        });
        row[best] = row[best] ? row[best] + ' ' + cell.text : cell.text;
      });
      return row;
    });

    return { rows: rows, characters: characters };
  }

  /* 用横竖线条的交叉网格重建表格：跨列表头生成合并单元格，缺横线处纵向合并 */
  function gridFromGraphics(graphics, entries) {
    var xs = clusterValues(graphics.vs.map(function (s) { return s.x; }), 4);
    var ys = clusterValues(graphics.hs.map(function (s) { return s.y; }), 4);
    if (xs.length < 3 || ys.length < 3) return null;
    var colCount = xs.length - 1;
    if (colCount > 80 || ys.length - 1 > 200) return null;

    function coversVertical(x, y1, y2) {
      var height = y2 - y1;
      if (height <= 0) return false;
      for (var i = 0; i < graphics.vs.length; i += 1) {
        var s = graphics.vs[i];
        if (Math.abs(s.x - x) > 4) continue;
        if (Math.min(s.y2, y2) - Math.max(s.y1, y1) >= height * 0.6) return true;
      }
      return false;
    }

    function coversHorizontal(y, x1, x2) {
      var width = x2 - x1;
      if (width <= 0) return false;
      for (var i = 0; i < graphics.hs.length; i += 1) {
        var s = graphics.hs[i];
        if (Math.abs(s.y - y) > 4) continue;
        if (Math.min(s.x2, x2) - Math.max(s.x1, x1) >= width * 0.6) return true;
      }
      return false;
    }

    var rows = [];
    for (var r = ys.length - 2; r >= 0; r -= 1) {
      var yBottom = ys[r];
      var yTop = ys[r + 1];
      var bounds = [0];
      for (var j = 1; j < colCount; j += 1) {
        if (coversVertical(xs[j], yBottom, yTop)) bounds.push(j);
      }
      bounds.push(colCount);
      var cells = [];
      for (var b = 0; b < bounds.length - 1; b += 1) {
        cells.push({
          colStart: bounds[b],
          colSpan: bounds[b + 1] - bounds[b],
          x1: xs[bounds[b]],
          x2: xs[bounds[b + 1]],
          items: [],
          text: ''
        });
      }
      rows.push({ yTop: yTop, yBottom: yBottom, cells: cells });
    }

    var characters = 0;
    entries.forEach(function (entry) {
      var cx = entry.x + entry.width / 2;
      var cy = entry.y + entry.height / 3;
      for (var i = 0; i < rows.length; i += 1) {
        var row = rows[i];
        if (cy < row.yBottom - 2 || cy > row.yTop + 2) continue;
        for (var c = 0; c < row.cells.length; c += 1) {
          var cell = row.cells[c];
          if (cx >= cell.x1 - 2 && cx <= cell.x2 + 2) {
            cell.items.push(entry);
            characters += entry.str.replace(/\s/g, '').length;
            return;
          }
        }
      }
    });

    rows.forEach(function (row) {
      row.cells.forEach(function (cell) {
        var items = cell.items.sort(function (a, b) {
          return Math.abs(b.y - a.y) > 0.5 ? b.y - a.y : a.x - b.x;
        });
        var text = '';
        var previous = null;
        items.forEach(function (item) {
          if (previous) {
            var gap = item.x - (previous.x + previous.width);
            if (gap > Math.max(1.5, Math.min(previous.height, item.height) * 0.18) && !/\s$/.test(text)) text += ' ';
          }
          text += item.str;
          previous = item;
        });
        cell.text = text.trim();
      });
    });

    var keepRows = rows.filter(function (row) {
      return row.cells.some(function (cell) { return cell.text; });
    });
    if (keepRows.length < 2) return null;

    /* 去掉左右两侧没有文字的列 */
    var hasText = [];
    for (var c = 0; c < colCount; c += 1) hasText[c] = false;
    keepRows.forEach(function (row) {
      row.cells.forEach(function (cell) {
        if (!cell.text) return;
        for (var k = cell.colStart; k < cell.colStart + cell.colSpan; k += 1) hasText[k] = true;
      });
    });
    var first = 0;
    var last = colCount - 1;
    while (first <= last && !hasText[first]) first += 1;
    while (last >= first && !hasText[last]) last -= 1;
    if (last - first + 1 < 2) return null;

    var outRows = keepRows.map(function (row) {
      return {
        yTop: row.yTop,
        yBottom: row.yBottom,
        cells: row.cells.filter(function (cell) {
          return cell.colStart + cell.colSpan - 1 >= first && cell.colStart <= last;
        }).map(function (cell) {
          var start = Math.max(cell.colStart, first);
          var end = Math.min(cell.colStart + cell.colSpan - 1, last);
          return {
            colStart: start,
            colSpan: end - start + 1,
            x1: xs[start],
            x2: xs[end + 1],
            text: cell.text,
            rowSpan: 1,
            merged: false
          };
        })
      };
    });

    /* 相邻两行同宽单元格之间没有横线时纵向合并 */
    var open = {};
    outRows.forEach(function (row, rowIndex) {
      var nextOpen = {};
      row.cells.forEach(function (cell) {
        var key = cell.colStart + ':' + cell.colSpan;
        var upper = open[key];
        var boundary = rowIndex > 0 ? outRows[rowIndex - 1].yBottom : null;
        if (upper && boundary !== null && !coversHorizontal(boundary, cell.x1, cell.x2)) {
          upper.rowSpan += 1;
          cell.merged = true;
          if (cell.text) upper.text = upper.text ? upper.text + '\n' + cell.text : cell.text;
          nextOpen[key] = upper;
        } else {
          nextOpen[key] = cell;
        }
      });
      open = nextOpen;
    });

    var columnCount = last - first + 1;
    var aoa = outRows.map(function (row) {
      var values = [];
      for (var c = 0; c < columnCount; c += 1) values.push('');
      row.cells.forEach(function (cell) {
        if (cell.merged) return;
        values[cell.colStart - first] = cell.text;
      });
      return values;
    });

    var merges = [];
    outRows.forEach(function (row, rowIndex) {
      row.cells.forEach(function (cell) {
        if (cell.merged) return;
        if (cell.colSpan > 1 || cell.rowSpan > 1) {
          merges.push({
            s: { r: rowIndex, c: cell.colStart - first },
            e: { r: rowIndex + cell.rowSpan - 1, c: cell.colStart - first + cell.colSpan - 1 }
          });
        }
      });
    });

    return { rows: aoa, merges: merges, characters: characters };
  }

  function fitColumns(sheet, rows) {
    var widths = [];
    rows.forEach(function (row) {
      row.forEach(function (value, index) {
        var text = String(value == null ? '' : value);
        var length = 0;
        for (var i = 0; i < text.length; i += 1) length += text.charCodeAt(i) > 255 ? 2 : 1;
        widths[index] = Math.min(50, Math.max(widths[index] || 8, length + 2));
      });
    });
    sheet['!cols'] = widths.map(function (width) { return { wch: width }; });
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
      $('p2x-name').textContent = file.name;
      $('p2x-meta').textContent = '共 ' + doc.numPages + ' 页 · ' + UI.fmtSize(file.size);
      $('p2x-drop').classList.add('hidden');
      $('p2x-work').classList.remove('hidden');
      $('p2x-result').classList.add('hidden');
      $('p2x-progress').classList.add('hidden');
    }).catch(function (err) {
      if (loadId === state.loadId) showError(pdfError(err));
    });
  }

  function finish() {
    state.busy = false;
    UI.setBusy($('p2x-start'), false);
    $('p2x-reset').disabled = false;
    $('p2x-progress').classList.add('hidden');
  }

  function start() {
    if (state.busy || !state.doc) return;
    if (!window.XLSX || !window.XLSX.utils) {
      showError('Excel 生成组件加载失败，请检查网络后刷新页面重试');
      return;
    }

    var pages;
    try {
      pages = parsePageRange($('p2x-range').value, state.doc.numPages);
    } catch (err) {
      showError(err.message);
      return;
    }

    state.busy = true;
    clearError();
    $('p2x-result').classList.add('hidden');
    $('p2x-progress').classList.remove('hidden');
    $('p2x-reset').disabled = true;
    UI.setBusy($('p2x-start'), true, '正在转换…');
    setProgress(0, '准备提取表格文本…');

    var mode = $('p2x-sheets').value;
    var workbook = window.XLSX.utils.book_new();
    var combined = [];
    var combinedMerges = [];
    var totalCharacters = 0;
    var pagesWithoutText = [];
    var index = 0;

    function nextPage() {
      if (index >= pages.length) return Promise.resolve();
      var pageNo = pages[index];
      setProgress(index / pages.length * 88, '提取第 ' + pageNo + ' 页（' + (index + 1) + ' / ' + pages.length + '）');
      return state.doc.getPage(pageNo).then(function (page) {
        return Promise.all([
          page.getTextContent(),
          page.getOperatorList().catch(function () { return null; })
        ]).then(function (results) {
          var content = results[0];
          var opList = results[1];
          var entries = collectEntries(content);
          var table = null;
          if (opList) table = gridFromGraphics(collectGraphics(opList), entries);
          if (!table) table = tableFromText(content, entries);
          totalCharacters += table.characters;
          if (!table.characters) pagesWithoutText.push(pageNo);
          if (mode === 'separate') {
            var sheet = window.XLSX.utils.aoa_to_sheet(table.rows);
            if (table.merges && table.merges.length) sheet['!merges'] = table.merges;
            fitColumns(sheet, table.rows);
            window.XLSX.utils.book_append_sheet(workbook, sheet, '第' + pageNo + '页');
          } else {
            if (combined.length) combined.push([]);
            combined.push(['第 ' + pageNo + ' 页']);
            if (table.rows.length) {
              var offset = combined.length;
              table.rows.forEach(function (row) { combined.push(row); });
              if (table.merges) {
                table.merges.forEach(function (merge) {
                  combinedMerges.push({
                    s: { r: merge.s.r + offset, c: merge.s.c },
                    e: { r: merge.e.r + offset, c: merge.e.c }
                  });
                });
              }
            } else {
              combined.push(['本页未检测到可提取文本']);
            }
          }
          if (page.cleanup) page.cleanup();
        });
      }).then(function () {
        index += 1;
        setProgress(index / pages.length * 88, '已处理 ' + index + ' / ' + pages.length + ' 页');
        return nextPage();
      });
    }

    nextPage().then(function () {
      if (totalCharacters < 5) {
        throw new Error('这份 PDF 没有可提取的表格文字（共处理 ' + pages.length + ' 页，仅提取到 ' + totalCharacters +
          ' 个字符），很可能是扫描件或纯图片 PDF。Excel 只能转换文字型表格；如需保留扫描件原样，请使用「PDF 转 Word」的图片模式或「PDF 转 PPT」。');
      }
      if (mode === 'single') {
        var maxColumns = 1;
        combined.forEach(function (row) { maxColumns = Math.max(maxColumns, row.length); });
        combined.forEach(function (row) {
          while (row.length < maxColumns) row.push('');
        });
        var combinedSheet = window.XLSX.utils.aoa_to_sheet(combined);
        if (combinedMerges.length) combinedSheet['!merges'] = combinedMerges;
        fitColumns(combinedSheet, combined);
        window.XLSX.utils.book_append_sheet(workbook, combinedSheet, 'PDF 提取结果');
      }
      setProgress(94, '正在生成 XLSX 工作簿…');
      var output = window.XLSX.write(workbook, { bookType: 'xlsx', type: 'array', compression: true });
      return new Blob([output], { type: XLSX_MIME });
    }).then(function (blob) {
      var filename = state.stem + '.xlsx';
      setProgress(100, '转换完成');
      UI.downloadBlob(blob, filename);
      var message = 'XLSX 已生成并开始下载：' + filename + ' · ' + UI.fmtSize(blob.size) +
        ' · 共处理 ' + pages.length + ' 页 · 提取 ' + totalCharacters + ' 字 · 生成 ' +
        workbook.SheetNames.length + ' 个工作表。';
      if (pagesWithoutText.length) {
        message += '第 ' + pagesWithoutText.join('、') + ' 页未提取到文字（可能为扫描或图片页），对应内容为空。';
      }
      $('p2x-result').textContent = message;
      $('p2x-result').classList.remove('hidden');
      UI.toast('Excel 工作簿已生成');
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
    $('p2x-work').classList.add('hidden');
    $('p2x-drop').classList.remove('hidden');
    $('p2x-result').classList.add('hidden');
    $('p2x-progress').classList.add('hidden');
    clearError();
  }

  UI.bindDropzone($('p2x-drop'), $('p2x-file'), function (files) { loadFile(files[0]); });
  $('p2x-start').addEventListener('click', start);
  $('p2x-reset').addEventListener('click', reset);

  if (window.pdfjsLib) window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER;
  else showError('PDF 组件加载失败，请检查网络后刷新页面重试');
})();
