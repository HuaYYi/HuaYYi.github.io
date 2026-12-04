/* PDF 转 PPT：每页渲染为图片，使用 PptxGenJS 生成真实 PPTX */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;
  var PDF_WORKER = 'https://fastly.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  var PDF_CMAPS = 'https://fastly.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/';
  var state = { doc: null, file: null, stem: '', busy: false, loadId: 0 };

  function showError(message) {
    $('p2p-error').textContent = message;
    $('p2p-error').classList.remove('hidden');
  }

  function clearError() {
    $('p2p-error').classList.add('hidden');
    $('p2p-error').textContent = '';
  }

  function pdfError(err) {
    if (err && err.name === 'PasswordException') return '该 PDF 已加密，请先解除打开密码后再试';
    return 'PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密或损坏');
  }

  function setProgress(value, text) {
    var percent = Math.max(0, Math.min(100, Math.round(value)));
    $('p2p-bar').style.width = percent + '%';
    $('p2p-pct').textContent = text || percent + '%';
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
      $('p2p-name').textContent = file.name;
      $('p2p-meta').textContent = '共 ' + doc.numPages + ' 页 · ' + UI.fmtSize(file.size);
      $('p2p-drop').classList.add('hidden');
      $('p2p-work').classList.remove('hidden');
      $('p2p-result').classList.add('hidden');
      $('p2p-progress').classList.add('hidden');
    }).catch(function (err) {
      if (loadId === state.loadId) showError(pdfError(err));
    });
  }

  function finish() {
    state.busy = false;
    UI.setBusy($('p2p-start'), false);
    $('p2p-reset').disabled = false;
    $('p2p-progress').classList.add('hidden');
  }

  function start() {
    if (state.busy || !state.doc) return;
    if (typeof window.PptxGenJS !== 'function') {
      showError('PPT 生成组件加载失败，请检查网络后刷新页面重试');
      return;
    }

    state.busy = true;
    clearError();
    $('p2p-result').classList.add('hidden');
    $('p2p-progress').classList.remove('hidden');
    $('p2p-reset').disabled = true;
    UI.setBusy($('p2p-start'), true, '正在转换…');
    setProgress(0, '准备渲染页面…');

    var pptx = new window.PptxGenJS();
    pptx.author = 'HuaYYi 工具箱';
    pptx.company = 'HuaYYi';
    pptx.subject = '由 PDF 页面生成的图片幻灯片';
    pptx.title = state.stem;
    pptx.lang = 'zh-CN';
    pptx.theme = {
      headFontFace: 'Microsoft YaHei',
      bodyFontFace: 'Microsoft YaHei',
      lang: 'zh-CN'
    };

    var mode = $('p2p-layout').value;
    var dpi = Number($('p2p-dpi').value) || 144;
    var format = $('p2p-format').value;
    var mime = format === 'png' ? 'image/png' : 'image/jpeg';
    var quality = Number($('p2p-quality').value) || 0.92;
    var slideSize = null;
    var totalPages = state.doc.numPages;

    function prepareLayout() {
      return state.doc.getPage(1).then(function (page) {
        var viewport = page.getViewport({ scale: 1 });
        if (mode === 'wide') {
          pptx.layout = 'LAYOUT_WIDE';
          slideSize = { width: 13.333, height: 7.5 };
        } else {
          var width;
          var height;
          if (viewport.width >= viewport.height) {
            width = 10;
            height = 10 * viewport.height / viewport.width;
          } else {
            height = 10;
            width = 10 * viewport.width / viewport.height;
          }
          pptx.defineLayout({ name: 'PDF_SOURCE', width: width, height: height });
          pptx.layout = 'PDF_SOURCE';
          slideSize = { width: width, height: height };
        }
        if (page.cleanup) page.cleanup();
      });
    }

    function addPage(pageNo) {
      if (pageNo > totalPages) return Promise.resolve();
      setProgress((pageNo - 1) / totalPages * 90, '渲染第 ' + pageNo + ' / ' + totalPages + ' 页');
      return state.doc.getPage(pageNo).then(function (page) {
        var base = page.getViewport({ scale: 1 });
        var viewport = page.getViewport({ scale: dpi / 72 });
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        var ctx = canvas.getContext('2d', { alpha: false });
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        return page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function () {
          var data = canvas.toDataURL(mime, quality);
          var fit = Math.min(slideSize.width / base.width, slideSize.height / base.height);
          var width = base.width * fit;
          var height = base.height * fit;
          var slide = pptx.addSlide();
          slide.background = { color: 'FFFFFF' };
          slide.addImage({
            data: data,
            x: (slideSize.width - width) / 2,
            y: (slideSize.height - height) / 2,
            w: width,
            h: height
          });
          if (page.cleanup) page.cleanup();
          canvas.width = 1;
          canvas.height = 1;
        });
      }).then(function () {
        setProgress(pageNo / totalPages * 90, '已生成第 ' + pageNo + ' / ' + totalPages + ' 张幻灯片');
        return addPage(pageNo + 1);
      });
    }

    var filename = state.stem + '.pptx';
    prepareLayout().then(function () {
      return addPage(1);
    }).then(function () {
      setProgress(95, '正在打包 PPTX 文件…');
      return pptx.writeFile({ fileName: filename });
    }).then(function () {
      setProgress(100, '转换完成');
      $('p2p-result').textContent = 'PPTX 已生成并开始下载：' + filename + '，共 ' + totalPages + ' 张幻灯片。';
      $('p2p-result').classList.remove('hidden');
      UI.toast('PPT 演示文稿已生成');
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
    $('p2p-work').classList.add('hidden');
    $('p2p-drop').classList.remove('hidden');
    $('p2p-result').classList.add('hidden');
    $('p2p-progress').classList.add('hidden');
    clearError();
  }

  function updateFormat() {
    $('p2p-quality-field').classList.toggle('hidden', $('p2p-format').value !== 'jpeg');
  }

  UI.bindDropzone($('p2p-drop'), $('p2p-file'), function (files) { loadFile(files[0]); });
  $('p2p-start').addEventListener('click', start);
  $('p2p-reset').addEventListener('click', reset);
  $('p2p-format').addEventListener('change', updateFormat);

  if (window.pdfjsLib) window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER;
  else showError('PDF 组件加载失败，请检查网络后刷新页面重试');
  updateFormat();
})();
