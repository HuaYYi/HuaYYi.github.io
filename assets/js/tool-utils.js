/* ============================================================
   tool-utils.js —— 工具页共用小函数
   ============================================================ */
(function (global) {
  'use strict';

  function $(id) {
    return typeof id === 'string' ? document.getElementById(id) : id;
  }

  function fmtSize(bytes) {
    if (!bytes && bytes !== 0) return '—';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function baseName(name) {
    var dot = String(name || '').lastIndexOf('.');
    return dot > 0 ? String(name).slice(0, dot) : String(name || 'file');
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function toast(message) {
    var box = document.getElementById('toast');
    if (!box) {
      box = document.createElement('div');
      box.id = 'toast';
      box.className = 'toast';
      document.body.appendChild(box);
    }
    box.textContent = message;
    box.classList.add('show');
    clearTimeout(box._timer);
    box._timer = setTimeout(function () { box.classList.remove('show'); }, 2200);
  }

  function readBuffer(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('读取文件失败')); };
      reader.readAsArrayBuffer(file);
    });
  }

  function readDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('读取文件失败')); };
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('图片无法读取')); };
      img.src = src;
    });
  }

  function setBusy(button, busy, busyText) {
    if (!button) return;
    if (busy) {
      button._text = button.textContent;
      button.disabled = true;
      if (busyText) button.textContent = busyText;
    } else {
      button.disabled = false;
      if (button._text) button.textContent = button._text;
    }
  }

  function bindDropzone(zone, input, onFiles) {
    if (!zone || !input) return;

    function submit(files) {
      var list = Array.prototype.slice.call(files || []).filter(Boolean);
      if (list.length) onFiles(list);
    }

    zone.addEventListener('click', function (e) {
      if (e.target && e.target.tagName === 'BUTTON') return;
      input.click();
    });

    var pick = zone.querySelector('[data-pick]');
    if (pick) {
      pick.addEventListener('click', function (e) {
        e.stopPropagation();
        input.click();
      });
    }

    input.addEventListener('change', function (e) {
      /* 先拷贝成数组再清空 input：直接清空会让 FileList 失效，
         导致部分浏览器里后续拿不到文件、上传无反应 */
      var list = Array.prototype.slice.call(e.target.files || []);
      e.target.value = '';
      submit(list);
    });

    ['dragenter', 'dragover'].forEach(function (type) {
      zone.addEventListener(type, function (e) {
        e.preventDefault();
        zone.classList.add('dragging');
      });
    });
    ['dragleave', 'dragend'].forEach(function (type) {
      zone.addEventListener(type, function () {
        zone.classList.remove('dragging');
      });
    });
    zone.addEventListener('drop', function (e) {
      e.preventDefault();
      zone.classList.remove('dragging');
      submit(e.dataTransfer && e.dataTransfer.files);
    });
  }

  /* 全屏切换：优先用原生 Fullscreen API，不支持或调用失败时
     退化为给 target 加上 .tool-fs-fallback（fixed 覆盖层）。
     按钮文案与 aria-pressed 随状态同步，Esc 可退出退化模式。 */
  function bindFullscreen(button, target) {
    if (!button || !target) return;

    var doc = document;
    var canNative = typeof target.requestFullscreen === 'function';

    function setLabel(text) {
      var label = button.querySelector('[data-fs-label]');
      if (label) label.textContent = text;
      else button.textContent = text;
    }

    function isFullscreen() {
      return doc.fullscreenElement === target ||
        target.classList.contains('tool-fs-fallback');
    }

    function sync() {
      var full = isFullscreen();
      setLabel(full ? '退出全屏' : '进入全屏');
      button.setAttribute('aria-pressed', full ? 'true' : 'false');
    }

    function toggleFallback() {
      target.classList.toggle('tool-fs-fallback');
      sync();
    }

    if (canNative) {
      doc.addEventListener('fullscreenchange', sync);
      button.addEventListener('click', function () {
        if (doc.fullscreenElement === target) {
          try {
            var exit = doc.exitFullscreen();
            if (exit && typeof exit.catch === 'function') exit.catch(function () {});
          } catch (err) {}
          return;
        }
        try {
          var request = target.requestFullscreen();
          if (request && typeof request.catch === 'function') {
            request.catch(toggleFallback);
          }
        } catch (err) {
          toggleFallback();
        }
      });
    } else {
      button.addEventListener('click', toggleFallback);
    }

    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && target.classList.contains('tool-fs-fallback')) {
        target.classList.remove('tool-fs-fallback');
        sync();
      }
    });

    sync();
  }

  function zipAndDownload(entries, zipName) {
    if (!global.JSZip) {
      return Promise.reject(new Error('打包组件未加载，请刷新重试'));
    }
    var zip = new global.JSZip();
    entries.forEach(function (entry) {
      zip.file(entry.name, entry.blob);
    });
    return zip.generateAsync({ type: 'blob' }).then(function (blob) {
      downloadBlob(blob, zipName);
      return blob;
    });
  }

  function initTheme() {
    try {
      var saved = localStorage.getItem('portal.theme');
      if (saved === 'dark' || saved === 'light') {
        document.documentElement.setAttribute('data-theme', saved);
      }
    } catch (_) {}
  }

  /* 外部组件（pdf-lib、JSZip 等）加载较慢时给出可见反馈：
     延迟 180ms 出现加载提示，window.load 后显示「组件已就绪」并淡出；
     任一外链脚本加载失败时显示失败提示和重试按钮。 */
  function initBootStatus() {
    var banner = null;
    var timer = null;
    var errorMode = false;

    function ensure() {
      if (banner) return banner;
      banner = document.createElement('div');
      banner.className = 'boot-status';
      banner.setAttribute('role', 'status');
      banner.setAttribute('aria-live', 'polite');
      banner.innerHTML = '<span class="boot-spinner"></span><span class="boot-text">正在加载工具组件…</span>';
      document.body.appendChild(banner);
      return banner;
    }

    function markReady() {
      clearTimeout(timer);
      if (!banner || errorMode) return;
      banner.classList.add('ready');
      var text = banner.querySelector('.boot-text');
      if (text) text.textContent = '组件已就绪';
      var spinner = banner.querySelector('.boot-spinner');
      if (spinner) spinner.className = 'boot-check';
      setTimeout(function () { banner.classList.add('done'); }, 700);
      setTimeout(function () {
        if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
        banner = null;
      }, 1100);
    }

    function markError() {
      errorMode = true;
      clearTimeout(timer);
      ensure();
      banner.className = 'boot-status error';
      banner.innerHTML = '<span class="boot-text">组件加载失败，请检查网络后重试</span>' +
        '<button type="button" class="boot-retry">重试</button>';
      var retry = banner.querySelector('.boot-retry');
      if (retry) {
        retry.addEventListener('click', function () { location.reload(); });
      }
    }

    timer = setTimeout(ensure, 180);
    window.addEventListener('load', function () {
      if (errorMode) return;
      markReady();
    });
    window.addEventListener('error', function (e) {
      var target = e.target;
      if (target && target.tagName === 'SCRIPT' && target.src &&
          target.src.indexOf(location.origin) !== 0) {
        markError();
      }
    }, true);
  }

  initTheme();
  initBootStatus();

  global.ToolUI = {
    $: $,
    fmtSize: fmtSize,
    esc: esc,
    baseName: baseName,
    downloadBlob: downloadBlob,
    toast: toast,
    readBuffer: readBuffer,
    readDataUrl: readDataUrl,
    loadImage: loadImage,
    setBusy: setBusy,
    bindDropzone: bindDropzone,
    bindFullscreen: bindFullscreen,
    zipAndDownload: zipAndDownload
  };
})(window);
