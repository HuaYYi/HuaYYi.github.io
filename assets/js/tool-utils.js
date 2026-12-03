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
      var files = e.target.files;
      e.target.value = '';
      submit(files);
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

  initTheme();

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
    zipAndDownload: zipAndDownload
  };
})(window);
