/* ============================================================
   text-crypt.js —— AES-GCM 文字加密 / 解密
   依赖：tool-utils.js、Web Crypto（crypto.subtle）
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var ITERATIONS = 100000;
  var SALT_SIZE = 16;
  var IV_SIZE = 12;

  var passInput = $('tc-pass');
  var inputBox = $('tc-input');
  var inputLabel = $('tc-input-label');
  var runBtn = $('tc-run');
  var clearBtn = $('tc-clear');
  var tabEncrypt = $('tc-tab-encrypt');
  var tabDecrypt = $('tc-tab-decrypt');
  var errorBox = $('tc-error');
  var resultBox = $('tc-result');
  var outputBox = $('tc-output');
  var outLabel = $('tc-out-label');
  var copyBtn = $('tc-copy');

  var mode = 'encrypt';
  var busy = false;

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function unicodeReady() {
    return typeof TextEncoder !== 'undefined' && typeof TextDecoder !== 'undefined';
  }

  function subtleReady() {
    return !!(window.crypto && window.crypto.subtle && window.crypto.getRandomValues);
  }

  function bytesToBase64(bytes) {
    var binary = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function base64ToBytes(text) {
    var clean = String(text).replace(/\s+/g, '');
    if (!clean) throw new Error('请输入密文');
    var binary;
    try {
      binary = atob(clean);
    } catch (err) {
      throw new Error('密文格式不正确，需要是 Base64 文本');
    }
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function deriveKey(password, salt) {
    var encoder = new TextEncoder();
    return window.crypto.subtle.importKey(
      'raw',
      encoder.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    ).then(function (baseKey) {
      return window.crypto.subtle.deriveKey(
        {
          name: 'PBKDF2',
          salt: salt,
          iterations: ITERATIONS,
          hash: 'SHA-256'
        },
        baseKey,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
    });
  }

  function encrypt(text, password) {
    var encoder = new TextEncoder();
    var salt = window.crypto.getRandomValues(new Uint8Array(SALT_SIZE));
    var iv = window.crypto.getRandomValues(new Uint8Array(IV_SIZE));

    return deriveKey(password, salt).then(function (key) {
      return window.crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: iv },
        key,
        encoder.encode(text)
      );
    }).then(function (buffer) {
      var cipher = new Uint8Array(buffer);
      var packed = new Uint8Array(SALT_SIZE + IV_SIZE + cipher.length);
      packed.set(salt, 0);
      packed.set(iv, SALT_SIZE);
      packed.set(cipher, SALT_SIZE + IV_SIZE);
      return bytesToBase64(packed);
    });
  }

  function decrypt(payload, password) {
    var packed;
    try {
      packed = base64ToBytes(payload);
    } catch (err) {
      return Promise.reject(err);
    }

    if (packed.length <= SALT_SIZE + IV_SIZE) {
      return Promise.reject(new Error('密文长度不足，可能已损坏'));
    }

    var salt = packed.slice(0, SALT_SIZE);
    var iv = packed.slice(SALT_SIZE, SALT_SIZE + IV_SIZE);
    var data = packed.slice(SALT_SIZE + IV_SIZE);
    var decoder = new TextDecoder();

    return deriveKey(password, salt).then(function (key) {
      return window.crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, data);
    }).then(function (buffer) {
      return decoder.decode(buffer);
    }).catch(function () {
      throw new Error('解密失败：密码不正确，或密文已被修改');
    });
  }

  function showResult(text, label) {
    outputBox.value = text;
    outLabel.textContent = label;
    resultBox.classList.remove('hidden');
    outputBox.scrollTop = 0;
  }

  function hideResult() {
    resultBox.classList.add('hidden');
    outputBox.value = '';
  }

  function setMode(next) {
    if (busy || next === mode) return;
    mode = next;
    var encryptMode = mode === 'encrypt';

    tabEncrypt.classList.toggle('active', encryptMode);
    tabDecrypt.classList.toggle('active', !encryptMode);
    tabEncrypt.setAttribute('aria-selected', encryptMode ? 'true' : 'false');
    tabDecrypt.setAttribute('aria-selected', encryptMode ? 'false' : 'true');

    runBtn.textContent = encryptMode ? '加密' : '解密';
    inputLabel.textContent = encryptMode ? '明文' : '密文';
    inputBox.placeholder = encryptMode
      ? '输入要加密的文字…'
      : '粘贴此前生成的 Base64 密文…';
    clearError();
    hideResult();
  }

  function run() {
    if (busy) return;
    clearError();
    hideResult();

    if (!unicodeReady()) {
      showError('当前浏览器不支持 TextEncoder，无法处理中文，请更换现代浏览器。');
      return;
    }
    if (!subtleReady()) {
      showError('当前环境未启用 Web Crypto。请通过 HTTPS 或 localhost 访问本页后重试。');
      return;
    }

    var password = passInput.value;
    var text = inputBox.value;

    if (!password) {
      showError('请输入密码');
      passInput.focus();
      return;
    }
    if (!text) {
      showError(mode === 'encrypt' ? '请输入要加密的文字' : '请粘贴需要解密的密文');
      inputBox.focus();
      return;
    }

    busy = true;
    UI.setBusy(runBtn, true, mode === 'encrypt' ? '加密中…' : '解密中…');

    var task = mode === 'encrypt'
      ? encrypt(text, password).then(function (result) { showResult(result, '密文（Base64）'); })
      : decrypt(text.trim(), password).then(function (result) { showResult(result, '解密结果'); });

    task.then(function () {
      UI.toast(mode === 'encrypt' ? '加密完成' : '解密完成');
    }).catch(function (err) {
      showError(err && err.message ? err.message : '操作失败，请重试');
    }).then(function () {
      busy = false;
      UI.setBusy(runBtn, false);
    });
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

  function clearAll() {
    if (busy) return;
    passInput.value = '';
    inputBox.value = '';
    hideResult();
    clearError();
    passInput.focus();
  }

  tabEncrypt.addEventListener('click', function () { setMode('encrypt'); });
  tabDecrypt.addEventListener('click', function () { setMode('decrypt'); });
  runBtn.addEventListener('click', run);
  clearBtn.addEventListener('click', clearAll);

  copyBtn.addEventListener('click', function () {
    var value = outputBox.value;
    if (!value) {
      UI.toast('暂无可复制的内容');
      return;
    }
    copyText(value).then(function () {
      UI.toast('已复制');
    }).catch(function () {
      UI.toast('复制失败，请手动选择文本');
    });
  });

  if (!subtleReady()) {
    showError('当前环境未启用 Web Crypto。请通过 HTTPS 或 localhost 访问本页后重试。');
  }
})();
