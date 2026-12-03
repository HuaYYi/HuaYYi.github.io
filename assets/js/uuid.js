/* ============================================================
   uuid.js —— 批量生成 UUID v4
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var list = [];

  var countInput = $('uu-count');
  var upperInput = $('uu-upper');
  var noHyphenInput = $('uu-nohyphen');
  var genBtn = $('uu-gen');
  var copyAllBtn = $('uu-copy-all');
  var downloadBtn = $('uu-download');
  var listBox = $('uu-list');
  var emptyBox = $('uu-empty');
  var errorBox = $('uu-error');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function cryptoReady() {
    return !!(window.crypto && typeof window.crypto.getRandomValues === 'function');
  }

  function randomBytes(size) {
    var bytes = new Uint8Array(size);
    window.crypto.getRandomValues(bytes);
    return bytes;
  }

  function uuidV4() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    var bytes = randomBytes(16);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;

    var hex = [];
    for (var i = 0; i < 16; i += 1) {
      hex.push((bytes[i] + 0x100).toString(16).slice(1));
    }
    var s = hex.join('');
    return s.slice(0, 8) + '-' + s.slice(8, 12) + '-' + s.slice(12, 16) + '-' +
      s.slice(16, 20) + '-' + s.slice(20, 32);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', 'readonly');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        var ok = document.execCommand('copy');
        document.body.removeChild(area);
        if (ok) resolve();
        else reject(new Error('复制失败'));
      } catch (err) {
        document.body.removeChild(area);
        reject(err);
      }
    });
  }

  function copyOne(value) {
    copyText(value).then(function () {
      UI.toast('已复制');
    }).catch(function () {
      UI.toast('复制失败，请手动选择文本');
    });
  }

  function render() {
    listBox.innerHTML = '';
    list.forEach(function (id, index) {
      var row = document.createElement('div');
      row.className = 'uuid-row';

      var idx = document.createElement('span');
      idx.className = 'uuid-index';
      idx.textContent = String(index + 1);

      var code = document.createElement('code');
      code.textContent = id;

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-sm';
      btn.textContent = '复制';
      btn.addEventListener('click', function () { copyOne(id); });

      row.appendChild(idx);
      row.appendChild(code);
      row.appendChild(btn);
      listBox.appendChild(row);
    });

    var empty = list.length === 0;
    emptyBox.classList.toggle('hidden', !empty);
    copyAllBtn.disabled = empty;
    downloadBtn.disabled = empty;
  }

  function generate() {
    clearError();

    if (!cryptoReady()) {
      showError('当前浏览器不支持安全随机数，无法生成 UUID。请更换现代浏览器后重试。');
      return;
    }

    var count = Math.floor(Number(countInput.value));
    if (!isFinite(count) || count < 1 || count > 100) {
      showError('生成数量需要是 1 到 100 之间的整数。');
      return;
    }

    var upper = upperInput.checked;
    var noHyphen = noHyphenInput.checked;

    list = [];
    for (var i = 0; i < count; i += 1) {
      var id = uuidV4();
      if (upper) id = id.toUpperCase();
      if (noHyphen) id = id.replace(/-/g, '');
      list.push(id);
    }

    render();
    UI.toast('已生成 ' + count + ' 个 UUID');
  }

  function regenerateIfAny() {
    if (list.length) generate();
  }

  genBtn.addEventListener('click', function () {
    UI.setBusy(genBtn, true, '生成中…');
    generate();
    UI.setBusy(genBtn, false);
  });

  copyAllBtn.addEventListener('click', function () {
    if (!list.length) return;
    copyOne(list.join('\n'));
  });

  downloadBtn.addEventListener('click', function () {
    if (!list.length) return;
    var blob = new Blob([list.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
    var stamp = new Date().toISOString().slice(0, 10);
    UI.downloadBlob(blob, 'uuid-' + stamp + '.txt');
    UI.toast('已开始下载');
  });

  upperInput.addEventListener('change', regenerateIfAny);
  noHyphenInput.addEventListener('change', regenerateIfAny);

  countInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') generate();
  });

  render();
  generate();
})();
