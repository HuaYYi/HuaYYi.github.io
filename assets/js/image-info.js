/* ============================================================
   image-info.js —— 查看图片基本信息与 JPEG EXIF
   依赖：tool-utils.js，可选 exifr
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var state = {
    file: null,
    url: '',
    img: null,
    color: '',
    exif: null,
    exifRows: [],
    exifColor: 0,
    exifState: 'idle' /* idle | loading | ready | empty | unsupported | missing | error */
  };

  var drop = $('ii-drop');
  var input = $('ii-file');
  var work = $('ii-work');
  var thumb = $('ii-thumb');
  var basic = $('ii-basic');
  var exifBody = $('ii-exif');
  var exifEmpty = $('ii-exif-empty');
  var exifTag = $('ii-exif-tag');
  var copyBtn = $('ii-copy');
  var resetBtn = $('ii-reset');

  /* ---------- 小工具 ---------- */
  function isImage(file) {
    if (!file) return false;
    if (/^image\//.test(file.type || '')) return true;
    return /\.(jpe?g|png|webp|gif|bmp|avif|svg|ico|tiff?)$/i.test(file.name || '');
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function fullDate(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) +
      ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }

  function gcd(a, b) {
    while (b) {
      var t = a % b;
      a = b;
      b = t;
    }
    return a || 1;
  }

  function round(n, digits) {
    var p = Math.pow(10, digits);
    return Math.round(n * p) / p;
  }

  /* ---------- 基本信息 ---------- */
  function fileFormat(file) {
    var type = String(file.type || '').toLowerCase();
    var labels = {
      'image/jpeg': 'JPEG',
      'image/png': 'PNG',
      'image/webp': 'WebP',
      'image/gif': 'GIF',
      'image/bmp': 'BMP',
      'image/avif': 'AVIF',
      'image/svg+xml': 'SVG',
      'image/tiff': 'TIFF',
      'image/x-icon': 'ICO',
      'image/vnd.microsoft.icon': 'ICO'
    };
    var ext = '';
    var m = /\.([a-z0-9]+)$/i.exec(file.name || '');
    if (m) ext = m[1].toLowerCase();
    if (ext === 'jpg' || ext === 'jpeg') ext = 'JPEG';
    var label = labels[type] || (ext ? ext.toUpperCase() : '未知');
    return label + (type ? '（' + type + '）' : '');
  }

  function ratioText(w, h) {
    if (!w || !h) return '—';
    var g = gcd(w, h);
    var rw = w / g;
    var rh = h / g;
    var dec = String(round(w / h, 3));
    if (rw > 40 || rh > 40) return dec + ' : 1';
    return rw + ' : ' + rh + '（' + dec + '）';
  }

  function modifiedText(file) {
    if (!file.lastModified) return '—';
    var d = new Date(file.lastModified);
    if (isNaN(d.getTime())) return '—';
    return fullDate(d);
  }

  function colorLabel() {
    if (state.color && state.color.indexOf('RGBA') === 0) return state.color;
    if (state.exifColor === 1) return 'sRGB（EXIF）';
    if (state.exifColor === 2) return 'Adobe RGB（EXIF）';
    if (state.exifColor === 65535) return '未校准（EXIF）';
    return state.color;
  }

  function infoRows() {
    var file = state.file;
    var img = state.img;
    var rows = [];
    rows.push(['文件名', file.name || '未命名']);
    rows.push(['格式', fileFormat(file)]);
    rows.push(['文件大小', UI.fmtSize(file.size) + '（' + file.size + ' 字节）']);
    rows.push(['像素尺寸', img ? (img.naturalWidth + ' × ' + img.naturalHeight + ' px') : '读取中…']);
    rows.push(['宽高比', img ? ratioText(img.naturalWidth, img.naturalHeight) : '—']);
    rows.push(['色彩空间', colorLabel() || '检测中…']);
    rows.push(['修改时间', modifiedText(file)]);
    return rows;
  }

  function renderBasic() {
    if (!state.file) return;
    basic.innerHTML = infoRows().map(function (row) {
      return '<tr><th>' + UI.esc(row[0]) + '</th><td>' + UI.esc(row[1]) + '</td></tr>';
    }).join('');
  }

  /* ---------- 色彩空间推测 ---------- */
  function guessColor(img) {
    var w = img.naturalWidth;
    var h = img.naturalHeight;
    if (!w || !h) return '未知';
    var max = 160;
    var scale = Math.min(1, max / Math.max(w, h));
    var cw = Math.max(1, Math.round(w * scale));
    var ch = Math.max(1, Math.round(h * scale));
    var canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    var ctx = canvas.getContext('2d');
    var data;
    try {
      ctx.drawImage(img, 0, 0, cw, ch);
      data = ctx.getImageData(0, 0, cw, ch).data;
    } catch (err) {
      return '未知';
    }

    var total = data.length / 4;
    var opaque = 0;
    var gray = 0;
    var transparent = 0;
    for (var i = 0; i < data.length; i += 4) {
      var r = data[i];
      var g = data[i + 1];
      var b = data[i + 2];
      var a = data[i + 3];
      if (a < 250) transparent += 1;
      if (a < 8) continue;
      opaque += 1;
      var mx = Math.max(r, g, b);
      var mn = Math.min(r, g, b);
      if (mx - mn <= 10) gray += 1;
    }
    if (total && transparent / total > 0.01) return 'RGBA（含透明通道）';
    if (opaque && gray / opaque > 0.98) return '灰度（Gray）';
    return 'RGB / sRGB（推测）';
  }

  /* ---------- EXIF ---------- */
  function isJpeg(file) {
    return /^image\/jpe?g$/i.test(file.type || '') || /\.(jpe?g)$/i.test(file.name || '');
  }

  function clean(value) {
    return value == null ? '' : String(value).trim();
  }

  function pick() {
    for (var i = 0; i < arguments.length; i += 1) {
      if (arguments[i] !== undefined && arguments[i] !== null && arguments[i] !== '') {
        return arguments[i];
      }
    }
    return '';
  }

  function shutterText(v) {
    if (typeof v !== 'number' || !isFinite(v) || v <= 0) return '';
    if (v >= 1) return round(v, 1) + ' 秒';
    return '1/' + Math.round(1 / v) + ' 秒';
  }

  function exifDateText(v) {
    if (!v) return '';
    var d = v instanceof Date ? v : new Date(v);
    if (isNaN(d.getTime())) return typeof v === 'string' ? v : '';
    return fullDate(d);
  }

  function buildExifRows(d) {
    var rows = [];
    function add(label, value) {
      var text = clean(value);
      if (text) rows.push([label, text]);
    }

    var make = clean(d.Make);
    var model = clean(d.Model);
    var camera = model;
    if (make && model && model.toLowerCase().indexOf(make.toLowerCase()) !== 0) {
      camera = make + ' ' + model;
    } else if (!model) {
      camera = make;
    }
    add('相机', camera);

    var lens = pick(d.LensModel, d.Lens);
    if (!lens && Array.isArray(d.LensInfo) && d.LensInfo.length >= 2) {
      lens = d.LensInfo[0] + '-' + d.LensInfo[1] + ' mm';
    }
    add('镜头', lens);
    add('ISO', pick(d.ISO, d.ISOSpeedRatings, d.PhotographicSensitivity));
    if (typeof d.FNumber === 'number') add('光圈', 'f/' + round(d.FNumber, 1));
    add('快门', shutterText(d.ExposureTime));
    if (typeof d.FocalLength === 'number') add('焦距', round(d.FocalLength, 1) + ' mm');
    add('拍摄时间', exifDateText(pick(d.DateTimeOriginal, d.CreateDate, d.ModifyDate)));
    if (typeof d.latitude === 'number' && typeof d.longitude === 'number') {
      add('GPS', d.latitude.toFixed(6) + ', ' + d.longitude.toFixed(6));
    }
    if (typeof d.Altitude === 'number') add('海拔', round(d.Altitude, 1) + ' m');
    return rows;
  }

  function renderExif() {
    var st = state.exifState;
    exifTag.textContent = st === 'loading' ? '读取中…' :
      (st === 'ready' ? '已读取' : (st === 'empty' ? '未找到' : ''));

    if (st === 'ready' && state.exifRows.length) {
      exifBody.innerHTML = state.exifRows.map(function (row) {
        return '<tr><th>' + UI.esc(row[0]) + '</th><td>' + UI.esc(row[1]) + '</td></tr>';
      }).join('');
      exifEmpty.classList.add('hidden');
      return;
    }

    exifBody.innerHTML = '';
    exifEmpty.classList.remove('hidden');
    if (st === 'loading' || st === 'idle') {
      exifEmpty.textContent = '正在读取 EXIF…';
    } else if (st === 'unsupported') {
      exifEmpty.textContent = '该格式暂不支持读取 EXIF，仅 JPEG 可读取拍摄信息。';
    } else if (st === 'missing') {
      exifEmpty.textContent = 'EXIF 组件未加载，无法读取拍摄信息（基础信息不受影响）。';
    } else if (st === 'empty') {
      exifEmpty.textContent = '未检测到 EXIF 信息，可能是截图、已移除元数据或经过导出压缩。';
    } else if (st === 'error') {
      exifEmpty.textContent = 'EXIF 读取失败，文件可能已损坏或不包含有效数据。';
    }
  }

  function readExif(file) {
    if (!isJpeg(file)) {
      state.exifState = 'unsupported';
      renderExif();
      return;
    }
    if (!window.exifr) {
      state.exifState = 'missing';
      renderExif();
      return;
    }

    state.exifState = 'loading';
    renderExif();

    window.exifr.parse(file, {
      tiff: true,
      ifd0: true,
      exif: true,
      gps: true,
      translateKeys: true,
      translateValues: true,
      reviveValues: true
    }).then(function (data) {
      if (state.file !== file) return;
      if (!data) {
        state.exifState = 'empty';
        renderExif();
        return;
      }
      state.exif = data;
      if (typeof data.ColorSpace === 'number') state.exifColor = data.ColorSpace;
      state.exifRows = buildExifRows(data);
      state.exifState = state.exifRows.length ? 'ready' : 'empty';
      renderBasic();
      renderExif();
    }).catch(function () {
      if (state.file !== file) return;
      state.exifState = 'error';
      renderExif();
    });
  }

  /* ---------- 文件处理 ---------- */
  function handleFiles(files) {
    var file = files && files[0];
    if (!file) return;
    if (files.length > 1) UI.toast('一次只处理一张图片，已选择第一张');
    if (!isImage(file)) {
      UI.toast('请选择图片文件');
      return;
    }

    if (state.url) URL.revokeObjectURL(state.url);
    state.file = file;
    state.img = null;
    state.color = '';
    state.exif = null;
    state.exifRows = [];
    state.exifColor = 0;
    state.exifState = 'idle';
    state.url = URL.createObjectURL(file);

    drop.classList.add('hidden');
    work.classList.remove('hidden');
    thumb.src = state.url;
    renderBasic();
    renderExif();

    UI.loadImage(state.url).then(function (img) {
      if (state.file !== file) return;
      state.img = img;
      state.color = guessColor(img);
      renderBasic();
    }).catch(function () {
      if (state.file !== file) return;
      UI.toast('图片无法读取，请换一张试试');
    });

    readExif(file);
  }

  /* ---------- 复制 ---------- */
  function buildText() {
    var lines = ['图片信息'];
    infoRows().forEach(function (row) {
      lines.push(row[0] + '：' + row[1]);
    });
    lines.push('');
    lines.push('EXIF 拍摄信息');
    if (state.exifState === 'ready' && state.exifRows.length) {
      state.exifRows.forEach(function (row) {
        lines.push(row[0] + '：' + row[1]);
      });
    } else if (state.exifState === 'unsupported') {
      lines.push('该格式不支持读取 EXIF（仅 JPEG）');
    } else if (state.exifState === 'empty') {
      lines.push('未检测到 EXIF 信息');
    } else if (state.exifState === 'missing') {
      lines.push('EXIF 组件未加载');
    } else if (state.exifState === 'error') {
      lines.push('EXIF 读取失败');
    } else {
      lines.push('正在读取…');
    }
    return lines.join('\n');
  }

  function legacyCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.top = '0';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (err) {
      ok = false;
    }
    document.body.removeChild(area);
    return ok;
  }

  function copyText(text) {
    return new Promise(function (resolve, reject) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(resolve, function () {
          if (legacyCopy(text)) resolve();
          else reject(new Error('copy failed'));
        });
        return;
      }
      if (legacyCopy(text)) resolve();
      else reject(new Error('copy failed'));
    });
  }

  /* ---------- 事件 ---------- */
  UI.bindDropzone(drop, input, handleFiles);

  copyBtn.addEventListener('click', function () {
    if (!state.file) return;
    copyText(buildText()).then(function () {
      UI.toast('信息已复制');
    }).catch(function () {
      UI.toast('复制失败，请手动选择文本');
    });
  });

  resetBtn.addEventListener('click', function () {
    input.click();
  });
})();
