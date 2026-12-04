/* ============================================================
   pdf-compress.js —— qpdf 无损优化 / pdf.js 图片化压缩
   qpdf、pdf.js、pdf-lib 均在实际需要时从 jsDelivr 加载
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;
  var QPDF_BASE = 'https://fastly.jsdelivr.net/npm/@jspawn/qpdf-wasm@0.0.2/';
  var PDFJS_BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/';
  var PDFLIB_URL = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';

  var state = {
    file: null,
    bytes: null,
    busy: false,
    output: null,
    outputName: ''
  };

  var qpdfFactoryPromise = null;
  var pdfjsPromise = null;
  var pdfLibPromise = null;

  var drop = $('pc-drop');
  var input = $('pc-file');
  var work = $('pc-work');
  var startBtn = $('pc-start');
  var resetBtn = $('pc-reset');
  var errorBox = $('pc-error');
  var progress = $('pc-progress');
  var bar = $('pc-bar');
  var pct = $('pc-pct');
  var status = $('pc-status');
  var resultBox = $('pc-result');
  var settings = work.querySelector('.settings');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function clearResult() {
    state.output = null;
    state.outputName = '';
    resultBox.innerHTML = '';
    resultBox.className = 'result hidden';
  }

  function setControlsDisabled(disabled) {
    var controls = settings.querySelectorAll('input, select');
    for (var i = 0; i < controls.length; i += 1) controls[i].disabled = disabled;
    resetBtn.disabled = disabled;
  }

  function setProgress(percent, message) {
    progress.classList.remove('hidden');
    status.classList.remove('hidden');
    status.textContent = message || '';
    if (percent === null) {
      progress.classList.add('pc-indeterminate');
      pct.textContent = '处理中';
      bar.style.width = '35%';
    } else {
      progress.classList.remove('pc-indeterminate');
      pct.textContent = percent + '%';
      bar.style.width = percent + '%';
    }
  }

  function hideProgress() {
    progress.classList.add('hidden');
    progress.classList.remove('pc-indeterminate');
    status.classList.add('hidden');
    status.textContent = '';
  }

  function yieldToUI() {
    return new Promise(function (resolve) { setTimeout(resolve, 40); });
  }

  function resetAll() {
    if (state.busy) return;
    state.file = null;
    state.bytes = null;
    clearResult();
    clearError();
    hideProgress();
    $('pc-password').value = '';
    input.value = '';
    work.classList.add('hidden');
    drop.classList.remove('hidden');
  }

  function loadFile(file) {
    if (state.busy || !file) return;
    if (!/pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      showError('请选择 PDF 文件');
      return;
    }
    if (!file.size) {
      showError('文件为空，请选择有效的 PDF 文件');
      return;
    }

    clearError();
    clearResult();
    UI.readBuffer(file).then(function (buffer) {
      state.file = file;
      state.bytes = new Uint8Array(buffer);
      $('pc-name').textContent = file.name;
      $('pc-meta').textContent = UI.fmtSize(file.size);
      $('pc-password').value = '';
      drop.classList.add('hidden');
      work.classList.remove('hidden');
      hideProgress();
    }).catch(function () {
      showError('读取文件失败，请重新选择');
    });
  }

  function updateMode() {
    var raster = $('pc-mode').value === 'raster';
    $('pc-lossless-info').classList.toggle('hidden', raster);
    $('pc-raster-info').classList.toggle('hidden', !raster);
    startBtn.textContent = raster ? '开始图片化压缩' : '开始无损优化';
    clearError();
    clearResult();
  }

  function loadScript(url, check) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = url;
      script.async = true;
      script.onload = function () {
        if (!check || check()) resolve();
        else reject(new Error('组件未就绪'));
      };
      script.onerror = function () {
        script.remove();
        reject(new Error('组件下载失败'));
      };
      document.head.appendChild(script);
    });
  }

  function ensurePdfjs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (!pdfjsPromise) {
      pdfjsPromise = loadScript(PDFJS_BASE + 'build/pdf.min.js', function () {
        return !!window.pdfjsLib;
      }).then(function () {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_BASE + 'build/pdf.worker.min.js';
        return window.pdfjsLib;
      }).catch(function (err) {
        pdfjsPromise = null;
        throw err;
      });
    }
    return pdfjsPromise;
  }

  function ensurePdfLib() {
    if (window.PDFLib) return Promise.resolve(window.PDFLib);
    if (!pdfLibPromise) {
      pdfLibPromise = loadScript(PDFLIB_URL, function () {
        return !!window.PDFLib;
      }).then(function () { return window.PDFLib; }).catch(function (err) {
        pdfLibPromise = null;
        throw err;
      });
    }
    return pdfLibPromise;
  }

  function getQpdfFactory() {
    if (!qpdfFactoryPromise) {
      qpdfFactoryPromise = import(QPDF_BASE + 'qpdf.mjs').then(function (mod) {
        if (!mod || typeof mod.default !== 'function') throw new Error('qpdf 模块无效');
        return mod.default;
      }).catch(function (err) {
        qpdfFactoryPromise = null;
        throw err;
      });
    }
    return qpdfFactoryPromise;
  }

  function isValidPdf(bytes) {
    if (!bytes || bytes.length < 16) return false;
    var header = false;
    var eof = false;
    var i;
    var headEnd = Math.min(bytes.length - 5, 1024);
    for (i = 0; i <= headEnd; i += 1) {
      if (bytes[i] === 37 && bytes[i + 1] === 80 && bytes[i + 2] === 68 &&
          bytes[i + 3] === 70 && bytes[i + 4] === 45) {
        header = true;
        break;
      }
    }
    var tailStart = Math.max(0, bytes.length - 4096);
    for (i = bytes.length - 5; i >= tailStart; i -= 1) {
      if (bytes[i] === 37 && bytes[i + 1] === 37 && bytes[i + 2] === 69 &&
          bytes[i + 3] === 79 && bytes[i + 4] === 70) {
        eof = true;
        break;
      }
    }
    return header && eof;
  }

  function qpdfError(err, messages, phase) {
    var detail = messages.join(' ') + ' ' + (err && err.message ? err.message : '');
    if (/invalid password|incorrect password|password is required|password.*not.*supplied|encrypted.*password/i.test(detail)) {
      return new Error('无法打开源 PDF：文件已加密、尚未填写密码，或源文件密码不正确');
    }
    if (phase !== 'run') {
      return new Error('qpdf 处理组件加载失败，请检查网络后重试（需要访问 jsDelivr）');
    }
    if (/not a pdf|damaged|corrupt|trailer|xref|parse/i.test(detail)) {
      return new Error('无损优化失败：PDF 文件损坏或格式不受支持');
    }
    if (err && err.pdfToolError) return err;
    return new Error('无损优化失败：请确认 PDF 可正常打开，加密文件需填写正确的源文件密码');
  }

  function clearArguments(args) {
    for (var i = 0; i < args.length; i += 1) args[i] = '';
  }

  function runQpdf(inputBytes, args) {
    var messages = [];
    var phase = 'module';
    var originalLog = console.log;
    var originalWarn = console.warn;
    var restored = false;

    function restoreConsole() {
      if (restored) return;
      console.log = originalLog;
      console.warn = originalWarn;
      restored = true;
    }

    function capture() {
      var parts = [];
      for (var i = 0; i < arguments.length; i += 1) {
        try { parts.push(String(arguments[i])); } catch (_) { parts.push(''); }
      }
      messages.push(parts.join(' '));
    }

    return getQpdfFactory().then(function (init) {
      phase = 'wasm';
      console.log = capture;
      console.warn = capture;
      restored = false;
      var pending;
      try {
        pending = init({
          noInitialRun: true,
          locateFile: function (name) { return QPDF_BASE + name; }
        });
      } catch (err) {
        restoreConsole();
        throw err;
      }
      return Promise.resolve(pending).then(function (module) {
        restoreConsole();
        phase = 'run';
        var output;
        try {
          module.FS.writeFile('/input.pdf', inputBytes);
          var code = module.callMain(args);
          if (code !== 0 && code !== 3) {
            var failed = new Error('qpdf exit ' + code);
            failed.pdfToolError = false;
            throw failed;
          }
          output = new Uint8Array(module.FS.readFile('/output.pdf'));
        } finally {
          clearArguments(args);
        }
        if (!isValidPdf(output)) {
          var invalid = new Error('qpdf 未生成有效的 PDF 输出，未提供下载');
          invalid.pdfToolError = true;
          throw invalid;
        }
        return output;
      });
    }).catch(function (err) {
      restoreConsole();
      clearArguments(args);
      var friendly = qpdfError(err, messages, phase);
      messages.length = 0;
      throw friendly;
    });
  }

  function optimizeLossless(password) {
    var args = [];
    if (password) args.push('--password=' + password);
    args.push(
      '--compress-streams=y',
      '--decode-level=generalized',
      '--recompress-flate',
      '--compression-level=9',
      '--object-streams=generate',
      '--remove-unreferenced-resources=auto',
      '/input.pdf',
      '/output.pdf'
    );
    setProgress(null, '正在加载 qpdf 并无损优化，大文件可能需要一些时间…');
    return yieldToUI().then(function () {
      return runQpdf(state.bytes, args);
    });
  }

  function canvasToJpeg(canvas, quality) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob);
        else reject(new Error('浏览器无法生成 JPEG 图片'));
      }, 'image/jpeg', quality);
    });
  }

  function rasterError(err) {
    if (err && err.name === 'PasswordException') {
      if (err.code === 1) return new Error('该 PDF 已加密，请填写源文件密码后重试');
      return new Error('源文件密码不正确，请重新输入');
    }
    if (err && (err.name === 'InvalidPDFException' || err.name === 'MissingPDFException')) {
      return new Error('PDF 文件损坏或格式不受支持');
    }
    if (err && err.message && /组件|网络|fetch|load/i.test(err.message)) {
      return new Error('图片化组件加载失败，请检查网络后重试（需要访问 jsDelivr）');
    }
    return new Error('图片化压缩失败：' + (err && err.message ? err.message : '请降低 DPI 或减少文档页数后重试'));
  }

  function optimizeRaster(password, dpi, quality) {
    var pdf = null;
    var outputDoc = null;
    var total = 0;

    setProgress(null, '正在按需加载 pdf.js 和 pdf-lib…');
    return Promise.all([ensurePdfjs(), ensurePdfLib()]).then(function (libs) {
      var pdfjsLib = libs[0];
      var options = {
        data: state.bytes.slice(),
        cMapUrl: PDFJS_BASE + 'cmaps/',
        cMapPacked: true
      };
      if (password) options.password = password;
      setProgress(null, '正在打开 PDF…');
      return pdfjsLib.getDocument(options).promise.then(function (doc) {
        pdf = doc;
        total = doc.numPages;
        return libs[1].PDFDocument.create();
      });
    }).then(function (created) {
      outputDoc = created;

      function renderPage(pageNo) {
        if (pageNo > total) {
          setProgress(95, '正在重建并校验 PDF…');
          return outputDoc.save({ useObjectStreams: true });
        }

        setProgress(Math.round((pageNo - 1) / total * 90), '正在渲染第 ' + pageNo + ' / ' + total + ' 页…');
        return yieldToUI().then(function () {
          return pdf.getPage(pageNo);
        }).then(function (page) {
          var baseViewport = page.getViewport({ scale: 1 });
          var viewport = page.getViewport({ scale: dpi / 72 });
          var canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.ceil(viewport.width));
          canvas.height = Math.max(1, Math.ceil(viewport.height));
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          return page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function () {
            return canvasToJpeg(canvas, quality);
          }).then(function (blob) {
            return UI.readBuffer(blob);
          }).then(function (jpegBytes) {
            return outputDoc.embedJpg(jpegBytes).then(function (image) {
              var outPage = outputDoc.addPage([baseViewport.width, baseViewport.height]);
              outPage.drawImage(image, {
                x: 0,
                y: 0,
                width: baseViewport.width,
                height: baseViewport.height
              });
              if (page.cleanup) page.cleanup();
              canvas.width = 1;
              canvas.height = 1;
              setProgress(Math.round(pageNo / total * 90), '已完成第 ' + pageNo + ' / ' + total + ' 页');
              return renderPage(pageNo + 1);
            });
          });
        });
      }

      return renderPage(1);
    }).then(function (bytes) {
      return PDFLib.PDFDocument.load(bytes).then(function () {
        if (!isValidPdf(bytes)) throw new Error('输出校验失败，未提供下载');
        return bytes;
      });
    }).then(function (bytes) {
      if (pdf) pdf.destroy();
      return bytes;
    }, function (err) {
      if (pdf) pdf.destroy();
      throw rasterError(err);
    });
  }

  function showResult(bytes, mode) {
    var originalSize = state.bytes.length;
    var outputSize = bytes.length;
    var larger = outputSize > originalSize;
    var difference = originalSize ? Math.abs((originalSize - outputSize) / originalSize * 100).toFixed(1) : '0.0';
    var blob = new Blob([bytes], { type: 'application/pdf' });
    var suffix = mode === 'raster' ? '-raster.pdf' : '-optimized.pdf';
    var filename = UI.baseName(state.file.name) + suffix;

    state.output = blob;
    state.outputName = filename;
    resultBox.innerHTML = '';
    resultBox.classList.toggle('larger', larger);

    var title = document.createElement('div');
    title.className = 'pc-result-title';
    title.textContent = mode === 'raster' ? '图片化 PDF 已生成并通过校验' : '无损优化已完成并通过输出检查';
    resultBox.appendChild(title);

    var stats = document.createElement('div');
    stats.className = 'pc-result-stats';
    stats.textContent = '原文件：' + UI.fmtSize(originalSize) + '；处理后：' + UI.fmtSize(outputSize) +
      '；' + (larger ? '增大 ' : outputSize < originalSize ? '减少 ' : '大小变化 ') + difference + '%';
    resultBox.appendChild(stats);

    var note = document.createElement('div');
    note.className = 'pc-result-note';
    if (larger) {
      note.textContent = mode === 'raster'
        ? '本次结果比原文件更大，未宣称压缩成功。可尝试降低 DPI 或 JPEG 质量，也可以不下载此结果。'
        : '无损优化不保证减小体积，本次结果比原文件更大；内容仍保持无损，可自行决定是否下载。';
    } else {
      note.textContent = mode === 'raster'
        ? '请确认可接受文字、链接、矢量内容和表单已丢失，再下载使用。'
        : '体积变化以实际结果为准；qpdf 已尽量重压缩流并整理对象。';
    }
    resultBox.appendChild(note);

    var action = document.createElement('div');
    action.className = 'pc-result-action';
    var download = document.createElement('button');
    download.type = 'button';
    download.className = 'btn btn-primary btn-sm';
    download.textContent = '下载处理后 PDF';
    download.addEventListener('click', function () {
      UI.downloadBlob(blob, filename);
    });
    action.appendChild(download);
    resultBox.appendChild(action);
    resultBox.classList.remove('hidden');
    UI.toast('处理完成，可下载结果');
  }

  function start() {
    if (state.busy || !state.bytes) return;
    var mode = $('pc-mode').value;
    var password = $('pc-password').value;
    var dpi = Number($('pc-dpi').value) || 150;
    var quality = Number($('pc-quality').value) || 0.82;
    var operation;

    state.busy = true;
    UI.setBusy(startBtn, true, '正在处理…');
    setControlsDisabled(true);
    clearError();
    clearResult();

    if (mode === 'raster') operation = optimizeRaster(password, dpi, quality);
    else operation = optimizeLossless(password);

    operation.then(function (bytes) {
      showResult(bytes, mode);
    }).catch(function (err) {
      showError(err && err.message ? err.message : '处理失败，请重试');
    }).then(function () {
      state.busy = false;
      UI.setBusy(startBtn, false);
      setControlsDisabled(false);
      hideProgress();
    });
  }

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  resetBtn.addEventListener('click', resetAll);
  $('pc-mode').addEventListener('change', updateMode);
  startBtn.addEventListener('click', start);
})();
