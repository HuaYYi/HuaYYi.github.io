/* PDF 转 Word：按文本坐标重建行、段落与分页，使用 docx 生成真实 DOCX */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;
  var PDF_WORKER = 'https://fastly.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  var PDF_CMAPS = 'https://fastly.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/';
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

  /* 常见 PDF 内嵌字体名 → Word 可识别字体 */
  var FONT_ALIASES = [
    [/simsun|宋体/i, 'SimSun'],
    [/simhei|黑体/i, 'SimHei'],
    [/microsoft\s*yahei|微软雅黑|msyh/i, 'Microsoft YaHei'],
    [/kaiti|楷体/i, 'KaiTi'],
    [/fangsong|仿宋/i, 'FangSong'],
    [/stsong|华文宋体/i, 'STSong'],
    [/stheiti|华文黑体/i, 'STHeiti'],
    [/arial/i, 'Arial'],
    [/times/i, 'Times New Roman'],
    [/calibri/i, 'Calibri'],
    [/cambria/i, 'Cambria'],
    [/georgia/i, 'Georgia'],
    [/verdana/i, 'Verdana'],
    [/tahoma/i, 'Tahoma'],
    [/helvetica/i, 'Helvetica'],
    [/courier/i, 'Courier New'],
    [/consolas/i, 'Consolas'],
    [/segoe/i, 'Segoe UI']
  ];

  function resolveFont(page, fontName, cache) {
    if (!fontName) return { name: '', bold: false, italic: false };
    if (cache[fontName]) return cache[fontName];

    var raw = '';
    var bold = false;
    try {
      var font = page.commonObjs.get(fontName);
      if (font) {
        if (font.name) raw = String(font.name);
        if (typeof font.black === 'boolean') bold = font.black;
        if (typeof font.bold === 'boolean') bold = bold || font.bold;
      }
    } catch (_) {
      /* 字体对象尚未加载时退回字体名推断 */
    }

    raw = raw.replace(/^[A-Z]{6}\+/, '');
    var probe = raw + ' ' + fontName;
    if (!bold) bold = /bold|heavy|semibold|demi|black/i.test(probe);
    var italic = /italic|oblique/i.test(probe);

    var family = '';
    for (var i = 0; i < FONT_ALIASES.length; i += 1) {
      if (FONT_ALIASES[i][0].test(probe)) { family = FONT_ALIASES[i][1]; break; }
    }
    if (!family && raw) {
      family = raw.replace(/[-,_].*$/, '').replace(/(MT|PS)$/i, '').trim();
    }
    if (family.length > 40) family = '';

    var info = { name: family, bold: !!bold, italic: !!italic };
    cache[fontName] = info;
    return info;
  }

  function extractLines(content, page, fontCache) {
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
        height: Math.max(1, height),
        style: resolveFont(page, item.fontName, fontCache)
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
      var runs = [];
      var sizes = [];
      line.items.forEach(function (item) {
        if (previous) {
          var gap = item.x - (previous.x + previous.width);
          var needsSpace = gap > Math.max(1.5, Math.min(previous.height, item.height) * 0.18);
          if (needsSpace && !/\s$/.test(text) && !/^\s/.test(item.str)) {
            text += ' ';
            runs.push({
              text: ' ',
              font: previous.style.name,
              size: previous.height,
              bold: previous.style.bold,
              italic: previous.style.italic
            });
          }
        }
        text += item.str;
        sizes.push(item.height);
        runs.push({
          text: item.str,
          font: item.style.name,
          size: item.height,
          bold: item.style.bold,
          italic: item.style.italic
        });
        minX = Math.min(minX, item.x);
        maxX = Math.max(maxX, item.x + item.width);
        previous = item;
      });
      text = text.trim();
      if (text) {
        result.push({
          text: text,
          x: minX,
          right: maxX,
          y: line.y,
          height: line.height,
          size: median(sizes),
          runs: runs
        });
      }
    });

    result.sort(function (a, b) {
      return Math.abs(b.y - a.y) > 0.01 ? b.y - a.y : a.x - b.x;
    });
    return { lines: result, items: entries };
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

  /* 从绘制指令中收集水平/垂直线段，用于还原表格网格 */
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

  function itemRuns(items) {
    var sorted = items.slice().sort(function (a, b) {
      return Math.abs(b.y - a.y) > 0.5 ? b.y - a.y : a.x - b.x;
    });
    var runs = [];
    var text = '';
    var previous = null;
    sorted.forEach(function (item) {
      if (previous) {
        var gap = item.x - (previous.x + previous.width);
        if (gap > Math.max(1.5, Math.min(previous.height, item.height) * 0.18) && !/\s$/.test(text)) {
          text += ' ';
          runs.push({ text: ' ', font: previous.style.name, size: previous.height,
            bold: previous.style.bold, italic: previous.style.italic });
        }
      }
      text += item.str;
      runs.push({ text: item.str, font: item.style.name, size: item.height,
        bold: item.style.bold, italic: item.style.italic });
      previous = item;
    });
    return { text: text.trim(), runs: runs };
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

  /* 收集页面内嵌图片，并按当前 CTM 计算其在页面上的矩形位置 */
  function collectImageCandidates(opList, page, viewport, pageWidth, pageHeight) {
    var ops = window.pdfjsLib.OPS;
    var ctm = [1, 0, 0, 1, 0, 0];
    var stack = [];
    var found = [];
    var pageArea = pageWidth * pageHeight;

    function rectOf(matrix) {
      var p0 = applyMatrix(matrix, 0, 0);
      var p1 = applyMatrix(matrix, 1, 1);
      var q0 = viewport.convertToViewportPoint(p0[0], p0[1]);
      var q1 = viewport.convertToViewportPoint(p1[0], p1[1]);
      return {
        left: Math.min(q0[0], q1[0]),
        top: Math.min(q0[1], q1[1]),
        width: Math.abs(q1[0] - q0[0]),
        height: Math.abs(q1[1] - q0[1])
      };
    }

    function push(image, matrix) {
      if (!image || !image.data || !image.width || !image.height) return;
      var rect = rectOf(matrix);
      if (rect.width < 6 || rect.height < 6) return;
      /* 接近整页的图片多为扫描底图或背景，文本模式下不重复嵌入 */
      if (rect.width * rect.height > pageArea * 0.6) return;
      if (!isFinite(rect.left) || !isFinite(rect.top)) return;
      if (found.length >= 30) return;
      found.push({
        data: image,
        left: Math.max(0, rect.left),
        top: Math.max(0, rect.top),
        width: rect.width,
        height: rect.height
      });
    }

    for (var i = 0; i < opList.fnArray.length; i += 1) {
      var fn = opList.fnArray[i];
      var args = opList.argsArray[i];
      if (fn === ops.save) { stack.push(ctm.slice()); continue; }
      if (fn === ops.restore) { ctm = stack.pop() || [1, 0, 0, 1, 0, 0]; continue; }
      if (fn === ops.transform) { ctm = multiplyMatrix(ctm, args); continue; }
      if (fn === ops.paintImageXObject) {
        var image = null;
        try { image = page.objs.get(args[0]); } catch (_) { image = null; }
        push(image, ctm);
      } else if (fn === ops.paintInlineImageXObject) {
        push(args[0], ctm);
      }
    }
    return found;
  }

  function canvasToPngBytes(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (!blob) {
          reject(new Error('浏览器无法生成图片'));
          return;
        }
        blob.arrayBuffer().then(function (buffer) {
          resolve(new Uint8Array(buffer));
        }).catch(reject);
      }, 'image/png');
    });
  }

  /* pdf.js 解出的图片为 RGB / RGBA 原始数据，转成 PNG 供 docx 嵌入 */
  function imageToPng(image) {
    var width = image.width | 0;
    var height = image.height | 0;
    if (!width || !height || width > 4000 || height > 4000) return Promise.resolve(null);
    var source = image.data;
    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var context = canvas.getContext('2d');
    if (!context) return Promise.resolve(null);
    var target = context.createImageData(width, height);
    var out = target.data;
    var i;
    if (image.kind === 3) {
      if (source.length < width * height * 4) return Promise.resolve(null);
      out.set(source.subarray(0, width * height * 4));
    } else if (image.kind === 2) {
      if (source.length < width * height * 3) return Promise.resolve(null);
      for (i = 0; i < width * height; i += 1) {
        out[i * 4] = source[i * 3];
        out[i * 4 + 1] = source[i * 3 + 1];
        out[i * 4 + 2] = source[i * 3 + 2];
        out[i * 4 + 3] = 255;
      }
    } else {
      return Promise.resolve(null);
    }
    context.putImageData(target, 0, 0);
    return canvasToPngBytes(canvas).then(function (bytes) {
      canvas.width = 1;
      canvas.height = 1;
      return bytes;
    });
  }

  function loadPageImages(opList, page, viewport, pageWidth, pageHeight) {
    if (!opList) return Promise.resolve([]);
    var candidates = collectImageCandidates(opList, page, viewport, pageWidth, pageHeight);
    if (!candidates.length) return Promise.resolve([]);
    return Promise.all(candidates.map(function (candidate) {
      return imageToPng(candidate.data).then(function (png) {
        if (!png) return null;
        return {
          png: png,
          left: candidate.left,
          top: candidate.top,
          width: candidate.width,
          height: candidate.height
        };
      }, function () { return null; });
    })).then(function (list) {
      return list.filter(function (item) { return !!item; });
    });
  }

  /* 用横竖线条交叉出的网格还原表格，按每行实际存在的竖线判断跨列 */
  function buildTables(graphics, items, pageWidth, pageHeight) {
    var xs = clusterValues(graphics.vs.map(function (s) { return s.x; }), 4);
    var ys = clusterValues(graphics.hs.map(function (s) { return s.y; }), 4);
    if (xs.length < 3 || ys.length < 3) return [];
    var colCount = xs.length - 1;
    if (colCount * (ys.length - 1) > 900) return [];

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

    var rows = [];
    for (var r = ys.length - 2; r >= 0; r -= 1) {
      var yTop = ys[r + 1];
      var yBottom = ys[r];
      var bounds = [0];
      for (var j = 1; j < colCount; j += 1) {
        if (coversVertical(xs[j], yBottom, yTop)) bounds.push(j);
      }
      if (bounds.length < 3) continue;
      bounds.push(colCount);

      var cells = [];
      for (var b = 0; b < bounds.length - 1; b += 1) {
        var c1 = bounds[b];
        var c2 = bounds[b + 1];
        cells.push({
          rect: { x1: xs[c1], x2: xs[c2], y1: yBottom, y2: yTop },
          colStart: c1,
          colSpan: c2 - c1,
          items: []
        });
      }
      rows.push({ cells: cells, yTop: yTop, yBottom: yBottom });
    }

    items.forEach(function (item) {
      var cx = item.x + item.width / 2;
      var cy = item.y + item.height / 3;
      for (var r = 0; r < rows.length; r += 1) {
        var row = rows[r];
        if (cy < row.yBottom - 2 || cy > row.yTop + 2) continue;
        for (var c = 0; c < row.cells.length; c += 1) {
          var box = row.cells[c].rect;
          if (cx >= box.x1 - 2 && cx <= box.x2 + 2) { row.cells[c].items.push(item); return; }
        }
      }
    });

    rows.forEach(function (row) {
      row.cells.forEach(function (cell) {
        var value = itemRuns(cell.items);
        cell.text = value.text;
        cell.runs = value.runs;
      });
    });

    var keepRows = rows.filter(function (row) {
      return row.cells.some(function (cell) { return cell.text; });
    });
    if (keepRows.length < 2) return [];

    /* 去掉最外侧没有文字的列 */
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
    if (last - first + 1 < 2) return [];

    var outRows = keepRows.map(function (row) {
      return row.cells.filter(function (cell) {
        return cell.colStart + cell.colSpan - 1 >= first && cell.colStart <= last;
      }).map(function (cell) {
        var start = Math.max(cell.colStart, first);
        var end = Math.min(cell.colStart + cell.colSpan - 1, last);
        return {
          rect: { x1: xs[start], x2: xs[end + 1], y1: cell.rect.y1, y2: cell.rect.y2 },
          colSpan: end - start + 1,
          text: cell.text,
          runs: cell.runs
        };
      });
    });

    /* 单元格下方没有横线时，与下一行同宽单元格纵向合并 */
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

    for (var ri = 0; ri < outRows.length - 1; ri += 1) {
      var rowA = outRows[ri];
      var rowB = outRows[ri + 1];
      for (var ci = 0; ci < rowA.length; ci += 1) {
        var upper = rowA[ci];
        if (coversHorizontal(upper.rect.y1, upper.rect.x1, upper.rect.x2)) continue;
        for (var cj = 0; cj < rowB.length; cj += 1) {
          var lower = rowB[cj];
          if (Math.abs(lower.rect.x1 - upper.rect.x1) < 3 && Math.abs(lower.rect.x2 - upper.rect.x2) < 3) {
            upper.vMerge = upper.vMerge === 'continue' ? 'continue' : 'restart';
            lower.vMerge = 'continue';
            break;
          }
        }
      }
    }

    return [{
      box: { top: ys[ys.length - 1], bottom: ys[0], left: xs[first], right: xs[last + 1] },
      rows: outRows
    }];
  }

  function makeWordTable(table, docx) {
    var border = { style: docx.BorderStyle.SINGLE, size: 4, color: '808080' };
    var rows = table.rows.map(function (row) {
      var cells = row.map(function (cell) {
        var runs = cell.runs.map(function (run) {
          var options = { text: run.text };
          if (run.font) options.font = { ascii: run.font, eastAsia: run.font, hAnsi: run.font };
          if (run.size) options.size = Math.max(2, Math.round(run.size * 2));
          if (run.bold) options.bold = true;
          if (run.italic) options.italics = true;
          return new docx.TextRun(options);
        });
        return new docx.TableCell({
          columnSpan: cell.colSpan > 1 ? cell.colSpan : undefined,
          verticalMerge: cell.vMerge || undefined,
          width: { size: Math.max(240, Math.round((cell.rect.x2 - cell.rect.x1) * 20)), type: docx.WidthType.DXA },
          margins: { top: 40, bottom: 40, left: 80, right: 80 },
          children: [new docx.Paragraph({ children: runs, spacing: { before: 0, after: 0, line: 240 } })]
        });
      });
      return new docx.TableRow({ children: cells });
    });
    return new docx.Table({
      rows: rows,
      width: { size: Math.round((table.box.right - table.box.left) * 20), type: docx.WidthType.DXA },
      borders: { top: border, bottom: border, left: border, right: border, insideHorizontal: border, insideVertical: border }
    });
  }

  function insideTable(line, tables) {
    var cx = (line.x + line.right) / 2;
    for (var i = 0; i < tables.length; i += 1) {
      var box = tables[i].box;
      if (cx >= box.left - 2 && cx <= box.right + 2 && line.y >= box.bottom - 2 && line.y <= box.top + 2) return true;
    }
    return false;
  }

  function isHeading(line, bodySize, enabled) {
    if (!enabled || line.text.length > 100) return false;
    var size = line.size || line.height;
    if (size >= bodySize * 1.4) return true;
    return size >= bodySize * 1.2 && line.text.length <= 40 && !/[。！？.!?]$/.test(line.text);
  }

  function groupParagraphs(lines, headingsEnabled) {
    var bodySize = median(lines.map(function (line) { return line.size || line.height; }));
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

  function makeWordParagraph(group, docx, ctx) {
    var runs = [];
    group.lines.forEach(function (line, index) {
      if (index) runs.push(new docx.TextRun({ text: '', break: 1 }));
      line.runs.forEach(function (run) {
        var options = { text: run.text };
        if (run.font) options.font = { ascii: run.font, eastAsia: run.font, hAnsi: run.font };
        if (run.size) options.size = Math.max(2, Math.round(run.size * 2));
        if (run.bold) options.bold = true;
        if (run.italic) options.italics = true;
        runs.push(new docx.TextRun(options));
      });
    });

    var bodySize = group.bodySize;
    var lineGap = bodySize * 1.2;
    if (group.lines.length > 1) {
      var gaps = [];
      for (var i = 1; i < group.lines.length; i += 1) gaps.push(group.lines[i - 1].y - group.lines[i].y);
      var measured = median(gaps);
      if (measured > 0) lineGap = measured;
    }
    var lineValue = Math.round(Math.max(200, Math.min(480, lineGap / (bodySize * 1.2) * 240)));

    var options = {
      children: runs,
      spacing: { after: group.heading ? 160 : 80, line: lineValue }
    };

    var firstLine = group.lines[0];
    var lineWidth = firstLine.right - firstLine.x;
    var centered = group.lines.every(function (line) {
      return Math.abs((line.x + line.right) / 2 - ctx.pageWidth / 2) < ctx.pageWidth * 0.04;
    }) && lineWidth < ctx.contentWidth * 0.92;
    if (centered) {
      options.alignment = docx.AlignmentType.CENTER;
    } else if (!group.heading) {
      var indent = firstLine.x - ctx.bodyLeft;
      if (indent > bodySize * 1.2) options.indent = { firstLine: Math.round(indent * 20) };
    }

    if (group.heading) {
      var maxHeight = Math.max.apply(null, group.lines.map(function (line) { return line.height; }));
      options.heading = maxHeight >= group.bodySize * 1.65 ? docx.HeadingLevel.HEADING_1 : docx.HeadingLevel.HEADING_2;
    }
    (group.images || []).forEach(function (image) {
      runs.push(makeWordImage(image, docx, ctx.pageWidth));
    });
    return new docx.Paragraph(options);
  }

  /* 图片按 PDF 页面坐标绝对定位，挂在最近的段落上以避免额外占行 */
  function makeWordImage(image, docx, pageWidth) {
    var scale = 96 / 72;
    var maxWidth = Math.max(8, pageWidth - image.left - 4);
    var widthPt = Math.min(image.width, maxWidth);
    var heightPt = widthPt * (image.height / image.width);
    return new docx.ImageRun({
      type: 'png',
      data: image.png,
      transformation: {
        width: Math.max(8, Math.round(widthPt * scale)),
        height: Math.max(8, Math.round(heightPt * scale))
      },
      floating: {
        horizontalPosition: { relative: 'page', offset: Math.round(image.left * 12700) },
        verticalPosition: { relative: 'page', offset: Math.round(image.top * 12700) },
        wrap: { type: docx.TextWrappingType ? docx.TextWrappingType.NONE : 0 },
        allowOverlap: true
      }
    });
  }

  function attachPageImages(groups, images) {
    if (!images.length) return;
    images.forEach(function (image) {
      var center = image.top + image.height / 2;
      var best = null;
      var bestDistance = Infinity;
      groups.forEach(function (group) {
        if (!group.lines.length) return;
        var top = group.lines[0].y;
        var bottom = group.lines[group.lines.length - 1].y;
        var distance = center > top ? center - top : (center < bottom ? bottom - center : 0);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = group;
        }
      });
      if (!best) return;
      best.images = best.images || [];
      best.images.push(image);
    });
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

  function getMode() {
    var checked = document.querySelector('input[name="p2w-mode"]:checked');
    return checked ? checked.value : 'text';
  }

  function canvasToJpegBlob(canvas, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error('浏览器无法生成 JPEG 图片'));
      }, 'image/jpeg', quality);
    });
  }

  function convertTextMode(docx, headingsEnabled) {
    var children = [];
    var totalCharacters = 0;
    var totalPages = state.doc.numPages;
    var pagesWithoutText = [];
    var pageSize = null;
    var totalImages = 0;

    function nextPage(pageNo) {
      if (pageNo > totalPages) return Promise.resolve();
      setProgress((pageNo - 1) / totalPages * 88, '提取第 ' + pageNo + ' / ' + totalPages + ' 页');
      return state.doc.getPage(pageNo).then(function (page) {
        var viewport = page.getViewport({ scale: 1 });
        if (!pageSize) pageSize = { width: viewport.width, height: viewport.height };
        return Promise.all([
          page.getTextContent(),
          page.getOperatorList().catch(function () { return null; })
        ]).then(function (results) {
          var content = results[0];
          var opList = results[1];
          return loadPageImages(opList, page, viewport, viewport.width, viewport.height).then(function (images) {
            totalImages += images.length;
            var extracted = extractLines(content, page, {});
            var lines = extracted.lines;
            var pageChars = 0;
            lines.forEach(function (line) { pageChars += line.text.replace(/\s/g, '').length; });
            totalCharacters += pageChars;
            if (!pageChars) pagesWithoutText.push(pageNo);

            if (pageChars) {
              var tables = opList
                ? buildTables(collectGraphics(opList), extracted.items, viewport.width, viewport.height)
                : [];
              var proseLines = lines.filter(function (line) { return !insideTable(line, tables); });

              var bodyLeft = Infinity;
              proseLines.forEach(function (line) { bodyLeft = Math.min(bodyLeft, line.x); });
              if (!isFinite(bodyLeft)) bodyLeft = 0;
              var ctx = {
                pageWidth: viewport.width,
                contentWidth: Math.max(120, viewport.width - 144),
                bodyLeft: bodyLeft
              };

              var groups = groupParagraphs(proseLines, headingsEnabled);
              attachPageImages(groups, images);
              var blocks = [];
              groups.forEach(function (group) {
                blocks.push({ y: group.lines[0].y, node: makeWordParagraph(group, docx, ctx) });
              });
              if (!groups.length && images.length) {
                /* 整页文字都在表格里时，图片仍需单独插入 */
                blocks.push({
                  y: images[0].top,
                  node: new docx.Paragraph({
                    spacing: { before: 0, after: 0 },
                    children: images.map(function (image) { return makeWordImage(image, docx, viewport.width); })
                  })
                });
              }
              tables.forEach(function (table) {
                blocks.push({ y: table.box.top, node: makeWordTable(table, docx) });
              });
              blocks.sort(function (a, b) { return b.y - a.y; });
              blocks.forEach(function (block) { children.push(block.node); });
            } else if (images.length) {
              /* 该页没有可提取文字但有图片，单独插入，避免图片丢失 */
              children.push(new docx.Paragraph({
                spacing: { before: 0, after: 0 },
                children: images.map(function (image) { return makeWordImage(image, docx, viewport.width); })
              }));
            }

            if (page.cleanup) page.cleanup();
            if (pageNo < totalPages) children.push(new docx.Paragraph({ children: [new docx.PageBreak()] }));
          });
        });
      }).then(function () {
        setProgress(pageNo / totalPages * 88, '已处理第 ' + pageNo + ' / ' + totalPages + ' 页');
        return nextPage(pageNo + 1);
      });
    }

    return nextPage(1).then(function () {
      if (totalCharacters < 5) {
        throw new Error('这份 PDF 没有可提取的文字（' + totalPages + ' 页，仅提取到 ' + totalCharacters +
          ' 个字符），很可能是扫描件或纯图片 PDF。请切换到「图片模式」导出与原稿外观一致的 Word，或先对文件进行 OCR 识别。');
      }
      setProgress(94, '正在生成 DOCX 文档…');
      var sectionProperties = {};
      if (pageSize) {
        sectionProperties.page = {
          size: { width: Math.round(pageSize.width * 20), height: Math.round(pageSize.height * 20) },
          margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 }
        };
      }
      var document = new docx.Document({
        creator: 'HuaYYi 工具箱',
        title: state.stem,
        sections: [{ properties: sectionProperties, children: children }]
      });
      return docx.Packer.toBlob(document).then(function (blob) {
        var message = 'DOCX 已生成并开始下载：' + state.stem + '.docx · ' + UI.fmtSize(blob.size) +
          ' · 共 ' + totalPages + ' 页 · 提取 ' + totalCharacters + ' 字' +
          (totalImages ? ' · 嵌入 ' + totalImages + ' 张图片' : '') + '。';
        if (pagesWithoutText.length) {
          message += '第 ' + pagesWithoutText.join('、') + ' 页未提取到文字（可能为扫描或图片页），对应 Word 页面为空白。';
        }
        return { blob: blob, message: message };
      });
    });
  }

  function convertImageMode(docx) {
    var totalPages = state.doc.numPages;

    return state.doc.getPage(1).then(function (firstPage) {
      var base = firstPage.getViewport({ scale: 1 });
      var pageWpt = base.width;
      var pageHpt = base.height;
      if (firstPage.cleanup) firstPage.cleanup();

      var contentWpx = Math.max(160, (pageWpt - 72) * (96 / 72));
      /* 预留约一行的排版余量，避免图片段落顶满内容区后被 Word 挤到下一页 */
      var contentHpx = Math.max(160, (pageHpt - 72) * (96 / 72) - 32);
      var children = [];

      function renderPage(pageNo) {
        if (pageNo > totalPages) return Promise.resolve();
        setProgress((pageNo - 1) / totalPages * 88, '渲染第 ' + pageNo + ' / ' + totalPages + ' 页…');
        return state.doc.getPage(pageNo).then(function (page) {
          var base = page.getViewport({ scale: 1 });
          var fit = Math.min(contentWpx / base.width, contentHpx / base.height);
          var dispW = Math.max(1, Math.round(base.width * fit));
          var dispH = Math.max(1, Math.round(base.height * fit));
          var viewport = page.getViewport({ scale: 1.6 });
          var canvas = document.createElement('canvas');
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          var ctx = canvas.getContext('2d');
          return page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function () {
            return canvasToJpegBlob(canvas, 0.82);
          }).then(function (blob) {
            return blob.arrayBuffer();
          }).then(function (buffer) {
            children.push(new docx.Paragraph({
              alignment: docx.AlignmentType.CENTER,
              pageBreakBefore: pageNo > 1,
              spacing: { before: 0, after: 0 },
              children: [new docx.ImageRun({
                type: 'jpg',
                data: new Uint8Array(buffer),
                transformation: { width: dispW, height: dispH },
                floating: {
                  horizontalPosition: { relative: 'page', align: 'center' },
                  verticalPosition: { relative: 'page', align: 'center' }
                }
              })]
            }));
            if (page.cleanup) page.cleanup();
            canvas.width = 1;
            canvas.height = 1;
            setProgress(pageNo / totalPages * 88, '已渲染第 ' + pageNo + ' / ' + totalPages + ' 页');
          });
        }).then(function () {
          return renderPage(pageNo + 1);
        });
      }

      return renderPage(1).then(function () {
        setProgress(94, '正在生成 DOCX 文档…');
        var document = new docx.Document({
          creator: 'HuaYYi 工具箱',
          title: state.stem,
          sections: [{
            properties: {
              page: {
                size: { width: Math.round(pageWpt * 20), height: Math.round(pageHpt * 20) },
                margin: { top: 720, right: 720, bottom: 720, left: 720 }
              }
            },
            children: children
          }]
        });
        return docx.Packer.toBlob(document).then(function (blob) {
          return {
            blob: blob,
            message: 'DOCX 已生成并开始下载：' + state.stem + '.docx · ' + UI.fmtSize(blob.size) +
              ' · 图片模式，' + totalPages + ' 页按原样嵌入，外观与 PDF 一致，文字不可编辑。'
          };
        });
      });
    });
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
    setProgress(0, '准备转换…');

    var docx = window.docx;
    var run = getMode() === 'image'
      ? convertImageMode(docx)
      : convertTextMode(docx, $('p2w-headings').checked);

    run.then(function (result) {
      setProgress(100, '转换完成');
      UI.downloadBlob(result.blob, state.stem + '.docx');
      $('p2w-result').textContent = result.message;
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

  var modeRadios = document.querySelectorAll('input[name="p2w-mode"]');
  function syncModeControls() {
    var imageMode = getMode() === 'image';
    var headingsInput = $('p2w-headings');
    headingsInput.disabled = imageMode;
    $('p2w-headings-row').classList.toggle('disabled', imageMode);
  }
  for (var i = 0; i < modeRadios.length; i += 1) {
    modeRadios[i].addEventListener('change', syncModeControls);
  }
  syncModeControls();

  if (window.pdfjsLib) window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER;
  else showError('PDF 组件加载失败，请检查网络后刷新页面重试');
})();
