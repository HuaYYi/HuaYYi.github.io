/* ============================================================
   pdf-to-image.js —— PDF 每页导出为 JPG / PNG
   · pdf.js 主源 jsDelivr，失败自动切 cdnjs
   · CJK CMap 支持
   · 逐页预览、单页下载、ZIP 打包、可取消
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var CDN = {
    pdfjs: [
      'https://fastly.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'
    ],
    worker: {
      primary: 'https://fastly.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js',
      fallback: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
    },
    cmaps: {
      primary: 'https://fastly.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/',
      fallback: 'https://unpkg.com/pdfjs-dist@3.11.174/cmaps/'
    },
    jszip: [
      'https://fastly.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js',
      'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js'
    ]
  };

  var state = {
    doc: null,
    file: null,
    pageCount: 0,
    stem: '',
    busy: false,
    cancelled: false,
    results: [],
    libsReady: false,
    loading: false,
    pdfSource: 'primary',
    cmapBase: CDN.cmaps.primary,
    loadPromise: null
  };

  var drop = $('p2i-drop');
  var input = $('p2i-file');
  var work = $('p2i-work');
  var dzSub = $('p2i-dz-sub');
  var startBtn = $('p2i-start');
  var cancelBtn = $('p2i-cancel');
  var progress = $('p2i-progress');
  var bar = $('p2i-bar');
  var pct = $('p2i-pct');
  var estimate = $('p2i-estimate');
  var noticeBox = $('p2i-error');
  var resultsBox = $('p2i-results');
  var summary = $('p2i-summary');
  var grid = $('p2i-grid');
  var countEl = $('p2i-count');
  var sizeEl = $('p2i-size');
  var zipBtn = $('p2i-zip');
  var cdnError = $('p2i-cdn-error');
  var cdnMsg = $('p2i-cdn-msg');
  var cdnRetry = $('p2i-cdn-retry');

  /* ---------- 提示 ---------- */
  function showNotice(message, type) {
    noticeBox.className = 'alert' + (type === 'warn' ? ' warn' : '');
    noticeBox.textContent = message;
    noticeBox.classList.remove('hidden');
  }

  function clearNotice() {
    noticeBox.classList.add('hidden');
    noticeBox.textContent = '';
  }

  function setCdnState(kind, message) {
    if (kind === 'loading') {
      dzSub.textContent = '正在加载转换组件，请稍候…';
      startBtn.disabled = true;
      cdnError.classList.add('hidden');
    } else if (kind === 'ready') {
      dzSub.textContent = '单个 PDF 文件，页数较多时转换时间会相应变长';
      cdnError.classList.add('hidden');
      startBtn.disabled = !state.doc;
    } else {
      dzSub.textContent = '转换组件加载失败，请检查网络后重试';
      cdnMsg.textContent = '组件加载失败：' + message;
      cdnError.classList.remove('hidden');
      startBtn.disabled = true;
    }
  }

  /* ---------- 动态加载依赖（主源失败自动切换） ---------- */
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = function () { resolve(src); };
      script.onerror = function () {
        script.remove();
        reject(new Error('无法加载 ' + src));
      };
      document.head.appendChild(script);
    });
  }

  function loadFirst(urls, check) {
    var chain = Promise.reject(new Error('no source'));
    urls.forEach(function (url) {
      chain = chain.catch(function () {
        return loadScript(url).then(function (src) {
          if (check && !check()) throw new Error('组件未就绪');
          return src;
        });
      });
    });
    return chain;
  }

  function ensureLibs(force) {
    if (state.loading) return state.loadPromise;
    if (!force && state.libsReady) return Promise.resolve();

    state.loading = true;
    setCdnState('loading');

    var pdfPromise = window.pdfjsLib
      ? Promise.resolve('existing')
      : loadFirst(CDN.pdfjs, function () { return !!window.pdfjsLib; });

    state.loadPromise = pdfPromise.then(function (src) {
      state.pdfSource = src === 'existing' || src.indexOf('cdnjs') === -1
        ? 'primary' : 'fallback';
      pdfjsLib.GlobalWorkerOptions.workerSrc = CDN.worker[state.pdfSource];
      state.cmapBase = CDN.cmaps[state.pdfSource];

      if (window.JSZip) return null;
      return loadFirst(CDN.jszip, function () { return !!window.JSZip; });
    }).then(function () {
      state.libsReady = true;
      state.loading = false;
      setCdnState('ready');
    }).catch(function (err) {
      state.libsReady = false;
      state.loading = false;
      setCdnState('error', err && err.message ? err.message : '网络异常');
      throw err;
    });

    return state.loadPromise;
  }

  /* ---------- 文件加载 ---------- */
  function resetResults() {
    state.results = [];
    grid.innerHTML = '';
    resultsBox.classList.add('hidden');
    summary.textContent = '';
    countEl.textContent = '';
    sizeEl.textContent = '';
    estimate.classList.add('hidden');
    estimate.textContent = '';
  }

  function resetAll() {
    if (state.busy) return;
    if (state.doc && state.doc.destroy) state.doc.destroy();
    state.doc = null;
    state.file = null;
    state.pageCount = 0;
    state.stem = '';
    state.cancelled = false;

    resetResults();
    clearNotice();
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    progress.classList.add('hidden');
    cancelBtn.classList.add('hidden');
    startBtn.classList.remove('hidden');
    if (state.libsReady) startBtn.disabled = true;
  }

  function loadFile(file) {
    if (state.busy || !file) return;
    if (!state.libsReady) {
      showNotice('转换组件还在加载，请稍候再选择文件；若一直失败，点上方「重试加载组件」。', 'warn');
      return;
    }
    if (!/pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      showNotice('请选择 PDF 文件', 'error');
      return;
    }

    clearNotice();
    resetResults();

    UI.readBuffer(file).then(function (buffer) {
      return pdfjsLib.getDocument({
        data: new Uint8Array(buffer),
        cMapUrl: state.cmapBase,
        cMapPacked: true
      }).promise;
    }).then(function (doc) {
      state.doc = doc;
      state.file = file;
      state.pageCount = doc.numPages;
      state.stem = UI.baseName(file.name);

      $('p2i-name').textContent = file.name;
      $('p2i-meta').textContent = '共 ' + doc.numPages + ' 页 · ' + UI.fmtSize(file.size);

      drop.classList.add('hidden');
      work.classList.remove('hidden');
      progress.classList.add('hidden');
      startBtn.disabled = false;
    }).catch(function (err) {
      if (err && err.name === 'PasswordException') {
        showNotice('该 PDF 已加密或设置了打开密码，请先用其他软件解密后再试', 'error');
        return;
      }
      showNotice('PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密或损坏'), 'error');
    });
  }

  /* ---------- 渲染 ---------- */
  function canvasToBlob(canvas, type, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error('图片生成失败'));
      }, type, quality);
    });
  }

  function makeThumb(canvas, rec) {
    var maxW = 240;
    var maxH = 180;
    var ratio = Math.min(maxW / canvas.width, maxH / canvas.height, 1);
    var thumb = document.createElement('canvas');
    thumb.width = Math.max(1, Math.round(canvas.width * ratio));
    thumb.height = Math.max(1, Math.round(canvas.height * ratio));
    var ctx = thumb.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, thumb.width, thumb.height);
    ctx.drawImage(canvas, 0, 0, thumb.width, thumb.height);
    rec.thumbUrl = thumb.toDataURL('image/jpeg', 0.72);
  }

  function pad(n, width) {
    var text = String(n);
    while (text.length < width) text = '0' + text;
    return text;
  }

  function fileName(pageNo, ext) {
    var width = state.pageCount > 99 ? 3 : 2;
    return state.stem + '-p' + pad(pageNo, width) + '.' + ext;
  }

  function addPageCard(rec, pageNo) {
    resultsBox.classList.remove('hidden');
    var card = document.createElement('div');
    card.className = 'page-card';
    card.innerHTML =
      '<div class="pc-thumb"><img alt="第 ' + pageNo + ' 页预览"></div>' +
      '<div class="pc-body">' +
        '<div class="pc-title">第 ' + pageNo + ' 页</div>' +
        '<div class="pc-meta">' + rec.width + ' × ' + rec.height + ' · ' +
          rec.ext.toUpperCase() + '</div>' +
        '<button type="button" class="btn btn-sm pc-download">下载本页</button>' +
      '</div>';
    card.querySelector('img').src = rec.thumbUrl;
    card.querySelector('.pc-download').addEventListener('click', function () {
      UI.downloadBlob(rec.blob, fileName(pageNo, rec.ext));
    });
    grid.appendChild(card);
  }

  function addFailedCard(pageNo) {
    resultsBox.classList.remove('hidden');
    var card = document.createElement('div');
    card.className = 'page-card failed';
    card.innerHTML =
      '<div class="pc-thumb"><span class="pc-fail">第 ' + pageNo + ' 页渲染失败</span></div>' +
      '<div class="pc-body"><div class="pc-title">第 ' + pageNo + ' 页</div>' +
        '<div class="pc-meta">可重新转换或换一个文件</div></div>';
    grid.appendChild(card);
  }

  function updateProgress(done, total) {
    var percent = total ? Math.round(done / total * 100) : 0;
    bar.style.width = percent + '%';
    pct.textContent = done + '/' + total + ' · ' + percent + '%';
  }

  function refreshBatch() {
    var ok = state.results.filter(function (r) { return r.status === 'ok'; });
    if (!ok.length) {
      countEl.textContent = '';
      sizeEl.textContent = '';
      zipBtn.disabled = true;
      return;
    }
    var total = ok.reduce(function (sum, r) { return sum + r.blob.size; }, 0);
    countEl.textContent = '共 ' + ok.length + ' 张';
    sizeEl.textContent = '合计约 ' + UI.fmtSize(total);
    zipBtn.disabled = !window.JSZip;
  }

  function start() {
    if (state.busy || !state.doc) return;
    if (!window.pdfjsLib) {
      showNotice('PDF 组件还未加载完成，请稍候或点「重试加载组件」', 'warn');
      return;
    }

    var format = $('p2i-format').value;
    var mime = format === 'png' ? 'image/png' : 'image/jpeg';
    var ext = format === 'png' ? 'png' : 'jpg';
    var quality = Number($('p2i-quality').value) || 0.92;
    var scale = (Number($('p2i-dpi').value) || 150) / 72;

    state.busy = true;
    state.cancelled = false;
    resetResults();
    clearNotice();
    UI.setBusy(startBtn, true, '正在转换…');
    cancelBtn.classList.remove('hidden');
    cancelBtn.disabled = false;
    progress.classList.remove('hidden');
    updateProgress(0, state.pageCount);

    var done = 0;
    var failed = 0;
    var lastError = '';

    function nextPage(pageNo) {
      if (pageNo > state.pageCount || state.cancelled) return Promise.resolve();

      return state.doc.getPage(pageNo).then(function (page) {
        var viewport = page.getViewport({ scale: scale });
        var canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        var ctx = canvas.getContext('2d');
        if (format === 'jpeg') {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        return page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function () {
          return canvasToBlob(canvas, mime, quality).then(function (blob) {
            var rec = {
              pageNo: pageNo,
              blob: blob,
              width: canvas.width,
              height: canvas.height,
              ext: ext,
              status: 'ok'
            };
            makeThumb(canvas, rec);
            state.results.push(rec);
            addPageCard(rec, pageNo);
            done += 1;

            if (done === 1) {
              estimate.textContent = '预计输出 ' + state.pageCount + ' 张，总大小约 ' +
                UI.fmtSize(blob.size * state.pageCount) + '（按第 1 页估算，实际以内容为准）';
              estimate.classList.remove('hidden');
            }
          });
        });
      }).catch(function (err) {
        failed += 1;
        lastError = err && err.message ? err.message : String(err);
        addFailedCard(pageNo);
      }).then(function () {
        updateProgress(done + failed, state.pageCount);
        return nextPage(pageNo + 1);
      });
    }

    nextPage(1).then(function () {
      state.busy = false;
      UI.setBusy(startBtn, false);
      cancelBtn.classList.add('hidden');
      progress.classList.add('hidden');
      startBtn.disabled = false;

      if (state.cancelled) {
        showNotice('已取消转换，已完成的 ' + done + ' 页仍可单独下载或打包。', 'warn');
      } else if (done > 0) {
        summary.textContent = '转换完成：成功 ' + done + ' 张' +
          (failed ? '，失败 ' + failed + ' 张' : '') + '。';
      } else {
        showNotice('没有生成任何图片' + (lastError ? '：' + lastError : '，请换一个文件重试'), 'error');
      }
      refreshBatch();
    }).catch(function (err) {
      state.busy = false;
      UI.setBusy(startBtn, false);
      cancelBtn.classList.add('hidden');
      progress.classList.add('hidden');
      startBtn.disabled = false;
      showNotice('转换失败：' + (err && err.message ? err.message : String(err)), 'error');
    });
  }

  function downloadZip() {
    var ok = state.results.filter(function (r) { return r.status === 'ok'; });
    if (!ok.length || !window.JSZip) return;

    var zip = new window.JSZip();
    ok.forEach(function (rec) {
      zip.file(fileName(rec.pageNo, rec.ext), rec.blob);
    });

    UI.setBusy(zipBtn, true, '正在打包…');
    zip.generateAsync({ type: 'blob' }).then(function (blob) {
      UI.downloadBlob(blob, state.stem + '-images.zip');
      UI.toast('ZIP 已生成');
    }).catch(function (err) {
      showNotice('打包失败：' + (err && err.message ? err.message : String(err)), 'error');
    }).then(function () {
      UI.setBusy(zipBtn, false);
    });
  }

  function updateFormatFields() {
    var isJpeg = $('p2i-format').value === 'jpeg';
    $('p2i-quality-field').classList.toggle('hidden', !isJpeg);
  }

  /* ---------- 事件 ---------- */
  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  $('p2i-reset').addEventListener('click', resetAll);
  $('p2i-format').addEventListener('change', updateFormatFields);
  startBtn.addEventListener('click', start);
  cancelBtn.addEventListener('click', function () {
    state.cancelled = true;
    cancelBtn.disabled = true;
  });
  zipBtn.addEventListener('click', downloadZip);
  cdnRetry.addEventListener('click', function () {
    state.libsReady = false;
    state.loadPromise = null;
    ensureLibs(true).catch(function () {});
  });

  updateFormatFields();
  ensureLibs().catch(function () {});
})();
