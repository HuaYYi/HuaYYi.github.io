/* ============================================================
   file-hash.js —— 计算文件 MD5 / SHA-1 / SHA-256 / SHA-512
   依赖：spark-md5（SparkMD5）、Web Crypto、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var drop = $('fh-drop');
  var input = $('fh-file');
  var work = $('fh-work');
  var progress = $('fh-progress');
  var bar = $('fh-bar');
  var pct = $('fh-pct');
  var errorBox = $('fh-error');
  var resetBtn = $('fh-reset');

  var state = { file: null, busy: false };

  var FIELDS = [
    { key: 'md5', id: 'fh-md5', copy: 'fh-copy-md5' },
    { key: 'sha1', id: 'fh-sha1', copy: 'fh-copy-sha1' },
    { key: 'sha256', id: 'fh-sha256', copy: 'fh-copy-sha256' },
    { key: 'sha512', id: 'fh-sha512', copy: 'fh-copy-sha512' }
  ];

  function copyText(text) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        UI.toast('已复制');
      }).catch(function () { legacyCopy(text); });
      return;
    }
    legacyCopy(text);
  }

  function legacyCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand('copy');
      UI.toast('已复制');
    } catch (err) {
      UI.toast('复制失败，请手动选择复制');
    }
    document.body.removeChild(area);
  }

  function setProgress(value, label) {
    var p = Math.max(0, Math.min(100, Math.round(value)));
    progress.classList.remove('hidden');
    bar.style.width = p + '%';
    pct.textContent = (label ? label + ' ' : '') + p + '%';
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function resetFields() {
    FIELDS.forEach(function (field) {
      var el = $(field.id);
      el.textContent = '等待计算';
      el.classList.add('fh-pending');
      $(field.copy).disabled = true;
    });
  }

  function setValue(key, hex) {
    var field = null;
    for (var i = 0; i < FIELDS.length; i += 1) {
      if (FIELDS[i].key === key) { field = FIELDS[i]; break; }
    }
    if (!field) return;
    var el = $(field.id);
    el.textContent = hex;
    el.classList.remove('fh-pending');
    $(field.copy).disabled = false;
  }

  function bufToHex(buffer) {
    var bytes = new Uint8Array(buffer);
    var out = '';
    for (var i = 0; i < bytes.length; i += 1) {
      out += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    }
    return out;
  }

  function readFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onprogress = function (e) {
        if (e.lengthComputable && e.total) {
          setProgress((e.loaded / e.total) * 40, '读取文件');
        }
      };
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('读取文件失败，请重试')); };
      reader.readAsArrayBuffer(file);
    });
  }

  function markUnavailable(key) {
    var field = null;
    for (var i = 0; i < FIELDS.length; i += 1) {
      if (FIELDS[i].key === key) { field = FIELDS[i]; break; }
    }
    if (!field) return;
    var el = $(field.id);
    el.textContent = '不可用';
    el.classList.remove('fh-pending');
    $(field.copy).disabled = true;
  }

  function digest(algo, buffer) {
    if (!(window.crypto && window.crypto.subtle && window.crypto.subtle.digest)) {
      return Promise.reject(new Error('当前浏览器不支持 Web Crypto，无法计算 SHA 系列'));
    }
    return window.crypto.subtle.digest(algo, buffer).then(bufToHex);
  }

  function compute(file) {
    var buffer = null;
    var failed = false;

    function fail(err) {
      if (failed) return;
      failed = true;
      showError(err && err.message ? err.message : String(err));
    }

    function stepDigest(algo, key) {
      return digest(algo, buffer).then(function (hex) {
        setValue(key, hex);
      }).catch(function (err) {
        markUnavailable(key);
        fail(err);
      });
    }

    readFile(file).then(function (buf) {
      buffer = buf;
      setProgress(45, '计算 MD5');
      if (window.SparkMD5) {
        try {
          setValue('md5', window.SparkMD5.ArrayBuffer.hash(buffer));
        } catch (err) {
          markUnavailable('md5');
          fail(new Error('MD5 计算失败：' + (err && err.message ? err.message : '未知错误')));
        }
      } else {
        markUnavailable('md5');
        fail(new Error('MD5 组件加载失败，请刷新页面或检查网络'));
      }

      setProgress(55, '计算 SHA-1');
      return stepDigest('SHA-1', 'sha1');
    }).then(function () {
      setProgress(70, '计算 SHA-256');
      return stepDigest('SHA-256', 'sha256');
    }).then(function () {
      setProgress(85, '计算 SHA-512');
      return stepDigest('SHA-512', 'sha512');
    }).then(function () {
      setProgress(100, '完成');
      UI.toast(failed ? '部分算法计算失败' : '计算完成');
    }).catch(function (err) {
      fail(err);
      UI.toast('计算失败');
    }).then(function () {
      state.busy = false;
      resetBtn.disabled = false;
      setTimeout(function () {
        progress.classList.add('hidden');
      }, 600);
    });
  }

  function loadFile(file) {
    if (state.busy || !file) return;

    state.file = file;
    state.busy = true;
    resetBtn.disabled = true;
    clearError();
    resetFields();
    setProgress(0, '准备');

    $('fh-name').textContent = file.name;
    $('fh-meta').textContent = UI.fmtSize(file.size) + ' · ' + (file.type || '未知类型');

    drop.classList.add('hidden');
    work.classList.remove('hidden');
    progress.classList.remove('hidden');

    compute(file);
  }

  function resetAll() {
    if (state.busy) return;
    state.file = null;
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    progress.classList.add('hidden');
    clearError();
    resetFields();
    $('fh-name').textContent = '';
    $('fh-meta').textContent = '';
  }

  FIELDS.forEach(function (field) {
    $(field.copy).addEventListener('click', function () {
      var el = $(field.id);
      if (el.classList.contains('fh-pending')) return;
      copyText(el.textContent);
    });
  });

  /* 先保存选中的 File 引用，避免输入框被清空后 FileList 同步失效 */
  input.addEventListener('change', function (e) {
    var files = e.target.files;
    if (files && files.length) loadFile(files[0]);
  });

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  resetBtn.addEventListener('click', resetAll);
})();
