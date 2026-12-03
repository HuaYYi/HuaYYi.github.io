/* ============================================================
   image-to-pdf.js —— 多张图片合成 PDF
   依赖：pdf-lib（PDFLib）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var A4 = { w: 595.28, h: 841.89 };
  var state = { items: [], busy: false };

  var drop = $('i2p-drop');
  var input = $('i2p-file');
  var work = $('i2p-work');
  var list = $('i2p-list');
  var startBtn = $('i2p-start');
  var progress = $('i2p-progress');
  var bar = $('i2p-bar');
  var pct = $('i2p-pct');
  var resultBox = $('i2p-result');
  var errorBox = $('i2p-error');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function renderList() {
    list.innerHTML = state.items.map(function (item, index) {
      return '<div class="file-item" data-index="' + index + '">' +
        '<img class="fi-thumb" src="' + item.url + '" alt="">' +
        '<div class="fi-body">' +
          '<div class="fi-name">' + UI.esc(item.file.name) + '</div>' +
          '<div class="fi-meta">' + item.width + ' × ' + item.height + ' · ' + UI.fmtSize(item.file.size) + '</div>' +
        '</div>' +
        '<div class="fi-actions">' +
          '<button type="button" class="icon-btn" data-move="up" title="上移"' + (index === 0 ? ' disabled' : '') + '>↑</button>' +
          '<button type="button" class="icon-btn" data-move="down" title="下移"' + (index === state.items.length - 1 ? ' disabled' : '') + '>↓</button>' +
          '<button type="button" class="icon-btn danger" data-remove title="移除">✕</button>' +
        '</div>' +
      '</div>';
    }).join('');

    work.classList.toggle('hidden', state.items.length === 0);
    drop.classList.toggle('hidden', state.items.length > 0);
    resultBox.classList.add('hidden');
  }

  function addFiles(files) {
    clearError();
    var chain = Promise.resolve();
    files.forEach(function (file) {
      chain = chain.then(function () {
        if (!/^image\//.test(file.type)) return null;
        var url = URL.createObjectURL(file);
        return UI.loadImage(url).then(function (img) {
          state.items.push({
            file: file,
            url: url,
            width: img.naturalWidth,
            height: img.naturalHeight
          });
        }).catch(function () {
          URL.revokeObjectURL(url);
        });
      });
    });
    chain.then(function () {
      renderList();
      if (!state.items.length) showError('没有可用的图片（支持 JPG / PNG / WebP）');
    });
  }

  function dataUrlToBytes(dataUrl) {
    var base64 = dataUrl.split(',')[1];
    var binary = atob(base64);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function normalizeJpeg(file) {
    return UI.readDataUrl(file).then(function (dataUrl) {
      return UI.loadImage(dataUrl);
    }).then(function (img) {
      var canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      return {
        bytes: dataUrlToBytes(canvas.toDataURL('image/jpeg', 0.92)),
        width: canvas.width,
        height: canvas.height
      };
    });
  }

  function start() {
    if (state.busy || !state.items.length) return;
    if (!window.PDFLib) {
      showError('PDF 组件加载失败，请刷新页面或检查网络');
      return;
    }

    var sizeMode = $('i2p-size').value;
    var orient = $('i2p-orient').value;
    var margin = Number($('i2p-margin').value) || 0;

    state.busy = true;
    UI.setBusy(startBtn, true, '正在生成…');
    clearError();
    resultBox.classList.add('hidden');
    progress.classList.remove('hidden');
    bar.style.width = '0%';
    pct.textContent = '0%';

    var pdfDoc = PDFLib.PDFDocument.create();
    var total = state.items.length;
    var chain = Promise.resolve();

    state.items.forEach(function (item, index) {
      chain = chain.then(function () {
        return normalizeJpeg(item.file).then(function (img) {
          return pdfDoc.embedJpg(img.bytes).then(function (embedded) {
            var pageW, pageH;
            if (sizeMode === 'a4') {
              var landscape = orient === 'landscape' ||
                (orient === 'auto' && img.width > img.height);
              pageW = landscape ? A4.h : A4.w;
              pageH = landscape ? A4.w : A4.h;
            } else {
              pageW = img.width + margin * 2;
              pageH = img.height + margin * 2;
            }

            var page = pdfDoc.addPage([pageW, pageH]);
            var boxW = Math.max(1, pageW - margin * 2);
            var boxH = Math.max(1, pageH - margin * 2);
            var scale = Math.min(boxW / img.width, boxH / img.height);
            var drawW = img.width * scale;
            var drawH = img.height * scale;
            page.drawImage(embedded, {
              x: (pageW - drawW) / 2,
              y: (pageH - drawH) / 2,
              width: drawW,
              height: drawH
            });

            var percent = Math.round((index + 1) / total * 100);
            bar.style.width = percent + '%';
            pct.textContent = percent + '%';
          });
        });
      });
    });

    chain.then(function () {
      return pdfDoc.save();
    }).then(function (bytes) {
      var blob = new Blob([bytes], { type: 'application/pdf' });
      var name = 'images-' + Date.now() + '.pdf';
      resultBox.innerHTML = 'PDF 已生成（共 ' + total + ' 页，' + UI.fmtSize(blob.size) +
        '）。 <button type="button" class="btn btn-primary btn-sm" id="i2p-download">下载 PDF</button>';
      resultBox.classList.remove('hidden');
      $('i2p-download').addEventListener('click', function () {
        UI.downloadBlob(blob, name);
      });
      UI.toast('PDF 已生成');
    }).catch(function (err) {
      showError('生成失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      state.busy = false;
      UI.setBusy(startBtn, false);
      progress.classList.add('hidden');
    });
  }

  UI.bindDropzone(drop, input, addFiles);

  list.addEventListener('click', function (e) {
    var itemEl = e.target.closest ? e.target.closest('.file-item') : null;
    if (!itemEl) return;
    var index = Number(itemEl.getAttribute('data-index'));
    if (e.target.hasAttribute('data-remove')) {
      URL.revokeObjectURL(state.items[index].url);
      state.items.splice(index, 1);
      renderList();
      return;
    }
    var move = e.target.getAttribute('data-move');
    if (move === 'up' && index > 0) {
      var up = state.items.splice(index, 1)[0];
      state.items.splice(index - 1, 0, up);
      renderList();
    } else if (move === 'down' && index < state.items.length - 1) {
      var down = state.items.splice(index, 1)[0];
      state.items.splice(index + 1, 0, down);
      renderList();
    }
  });

  $('i2p-add').addEventListener('click', function () { input.click(); });
  startBtn.addEventListener('click', start);

  if (!window.PDFLib) {
    showError('PDF 组件加载失败，请刷新页面或检查网络');
  }
})();
