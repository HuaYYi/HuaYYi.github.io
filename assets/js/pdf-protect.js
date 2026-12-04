/* ============================================================
   pdf-protect.js —— qpdf AES 加密 / 解密
   qpdf WASM 仅在实际处理时从 jsDelivr 加载；不记录密码
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;
  var QPDF_BASE = 'https://fastly.jsdelivr.net/npm/@jspawn/qpdf-wasm@0.0.2/';

  var state = {
    file: null,
    bytes: null,
    mode: 'encrypt',
    busy: false,
    output: null,
    outputName: ''
  };

  var qpdfFactoryPromise = null;
  var drop = $('pp-drop');
  var input = $('pp-file');
  var work = $('pp-work');
  var resetBtn = $('pp-reset');
  var errorBox = $('pp-error');
  var progress = $('pp-progress');
  var status = $('pp-status');
  var resultBox = $('pp-result');
  var tabs = $('pp-tabs');
  var encryptBtn = $('pp-encrypt-start');
  var decryptBtn = $('pp-decrypt-start');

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
    resultBox.classList.add('hidden');
  }

  function setControlsDisabled(disabled) {
    var controls = work.querySelectorAll('input, select');
    for (var i = 0; i < controls.length; i += 1) controls[i].disabled = disabled;
    var tabButtons = tabs.querySelectorAll('button');
    for (var j = 0; j < tabButtons.length; j += 1) tabButtons[j].disabled = disabled;
    resetBtn.disabled = disabled;
    encryptBtn.disabled = disabled;
    decryptBtn.disabled = disabled;
  }

  function showProgress(message) {
    progress.classList.remove('hidden');
    progress.classList.add('pp-indeterminate');
    status.classList.remove('hidden');
    status.textContent = message;
  }

  function hideProgress() {
    progress.classList.add('hidden');
    progress.classList.remove('pp-indeterminate');
    status.classList.add('hidden');
    status.textContent = '';
  }

  function yieldToUI() {
    return new Promise(function (resolve) { setTimeout(resolve, 40); });
  }

  function switchTab(mode) {
    if (state.busy || (mode !== 'encrypt' && mode !== 'decrypt')) return;
    state.mode = mode;
    var buttons = tabs.querySelectorAll('[data-tab]');
    for (var i = 0; i < buttons.length; i += 1) {
      var active = buttons[i].getAttribute('data-tab') === mode;
      buttons[i].classList.toggle('active', active);
      buttons[i].setAttribute('aria-selected', active ? 'true' : 'false');
    }
    $('pp-encrypt-panel').classList.toggle('hidden', mode !== 'encrypt');
    $('pp-decrypt-panel').classList.toggle('hidden', mode !== 'decrypt');
    clearError();
    clearResult();
  }

  function clearPasswords() {
    $('pp-user').value = '';
    $('pp-owner').value = '';
    $('pp-decrypt-password').value = '';
  }

  function resetAll() {
    if (state.busy) return;
    state.file = null;
    state.bytes = null;
    input.value = '';
    clearPasswords();
    clearResult();
    clearError();
    hideProgress();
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
      $('pp-name').textContent = file.name;
      $('pp-meta').textContent = UI.fmtSize(file.size);
      clearPasswords();
      drop.classList.add('hidden');
      work.classList.remove('hidden');
      hideProgress();
    }).catch(function () {
      showError('读取文件失败，请重新选择');
    });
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

  function friendlyQpdfError(err, messages, phase, mode) {
    if (err && err.pdfToolError) return err;
    var detail = messages.join(' ') + ' ' + (err && err.message ? err.message : '');
    if (/invalid password|incorrect password|password is required|password.*not.*supplied|encrypted.*password/i.test(detail)) {
      if (mode === 'decrypt') return new Error('解密失败：密码不正确，或该 PDF 需要打开密码');
      return new Error('源 PDF 已加密且需要打开密码，请先切换到「解密」标签解除原密码');
    }
    if (phase !== 'run') {
      return new Error('qpdf 处理组件加载失败，请检查网络后重试（需要访问 jsDelivr）');
    }
    if (/not a pdf|damaged|corrupt|trailer|xref|parse/i.test(detail)) {
      return new Error('处理失败：PDF 文件损坏或格式不受支持');
    }
    return new Error(mode === 'decrypt'
      ? '解密失败：请检查密码，并确认文件是未损坏的加密 PDF'
      : '加密失败：请确认 PDF 可正常打开；已加密的源文件请先解密');
  }

  function clearArguments(args) {
    for (var i = 0; i < args.length; i += 1) args[i] = '';
  }

  function runQpdf(inputBytes, args, mode) {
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
          if (code !== 0 && code !== 3) throw new Error('qpdf exit ' + code);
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
      var friendly = friendlyQpdfError(err, messages, phase, mode);
      messages.length = 0;
      throw friendly;
    });
  }

  function encryptPdf(options) {
    var args = ['--encrypt', options.user, options.owner, options.bits];
    if (options.bits === '128') args.push('--use-aes=y');
    args.push(
      '--print=' + (options.print ? 'full' : 'none'),
      '--extract=' + (options.copy ? 'y' : 'n'),
      '--modify=' + (options.modify ? 'all' : 'none'),
      '--',
      '/input.pdf',
      '/output.pdf'
    );
    showProgress('正在加载 qpdf 并执行 AES-' + options.bits + ' 加密…');
    return yieldToUI().then(function () {
      return runQpdf(state.bytes, args, 'encrypt');
    });
  }

  function decryptPdf(password) {
    var args = [];
    if (password) args.push('--password=' + password);
    args.push('--decrypt', '/input.pdf', '/output.pdf');
    showProgress('正在加载 qpdf 并验证密码、移除加密…');
    return yieldToUI().then(function () {
      return runQpdf(state.bytes, args, 'decrypt');
    });
  }

  function appendResultLine(text, className) {
    var line = document.createElement('div');
    line.className = className;
    line.textContent = text;
    resultBox.appendChild(line);
  }

  function showResult(bytes, mode, options) {
    var blob = new Blob([bytes], { type: 'application/pdf' });
    var suffix = mode === 'encrypt' ? '-encrypted.pdf' : '-decrypted.pdf';
    var filename = UI.baseName(state.file.name) + suffix;
    state.output = blob;
    state.outputName = filename;
    resultBox.innerHTML = '';

    if (mode === 'encrypt') {
      appendResultLine('AES-' + options.bits + ' 加密已完成并通过输出检查（' + UI.fmtSize(blob.size) + '）', 'pp-result-title');
      appendResultLine(options.user
        ? '打开密码已设置，请妥善保管；忘记密码将无法通过本工具恢复。'
        : '打开密码为空：输出仍已加密并设置权限，但打开文件时无需输入密码。', 'pp-result-note');
      appendResultLine('权限：打印' + (options.print ? '允许' : '禁止') + '；复制' +
        (options.copy ? '允许' : '禁止') + '；修改' + (options.modify ? '允许' : '禁止') + '。', 'pp-result-note');
    } else {
      appendResultLine('解密已完成并通过输出检查（' + UI.fmtSize(blob.size) + '）', 'pp-result-title');
      appendResultLine('下载的文件为未加密副本，原文件不会被修改。', 'pp-result-note');
    }

    var action = document.createElement('div');
    action.className = 'pp-result-action';
    var download = document.createElement('button');
    download.type = 'button';
    download.className = 'btn btn-primary btn-sm';
    download.textContent = mode === 'encrypt' ? '下载加密 PDF' : '下载未加密 PDF';
    download.addEventListener('click', function () {
      UI.downloadBlob(blob, filename);
    });
    action.appendChild(download);
    resultBox.appendChild(action);
    resultBox.classList.remove('hidden');
    UI.toast(mode === 'encrypt' ? '加密完成' : '解密完成');
  }

  function startEncrypt() {
    if (state.busy || !state.bytes) return;
    var options = {
      user: $('pp-user').value,
      owner: $('pp-owner').value,
      bits: $('pp-bits').value,
      print: $('pp-print').checked,
      copy: $('pp-copy').checked,
      modify: $('pp-modify').checked
    };
    if (!options.owner) {
      showError('请输入所有者密码。所有者密码不能留空；打开密码可按提示留空');
      return;
    }

    state.busy = true;
    clearError();
    clearResult();
    UI.setBusy(encryptBtn, true, '正在加密…');
    setControlsDisabled(true);
    encryptPdf(options).then(function (bytes) {
      showResult(bytes, 'encrypt', options);
      $('pp-user').value = '';
      $('pp-owner').value = '';
    }).catch(function (err) {
      showError(err && err.message ? err.message : '加密失败，请重试');
    }).then(function () {
      state.busy = false;
      setControlsDisabled(false);
      UI.setBusy(encryptBtn, false);
      hideProgress();
    });
  }

  function startDecrypt() {
    if (state.busy || !state.bytes) return;
    var password = $('pp-decrypt-password').value;
    state.busy = true;
    clearError();
    clearResult();
    UI.setBusy(decryptBtn, true, '正在解密…');
    setControlsDisabled(true);
    decryptPdf(password).then(function (bytes) {
      showResult(bytes, 'decrypt');
      $('pp-decrypt-password').value = '';
    }).catch(function (err) {
      showError(err && err.message ? err.message : '解密失败，请重试');
    }).then(function () {
      state.busy = false;
      setControlsDisabled(false);
      UI.setBusy(decryptBtn, false);
      hideProgress();
    });
  }

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  resetBtn.addEventListener('click', resetAll);
  tabs.addEventListener('click', function (event) {
    var button = event.target.closest('[data-tab]');
    if (button) switchTab(button.getAttribute('data-tab'));
  });
  encryptBtn.addEventListener('click', startEncrypt);
  decryptBtn.addEventListener('click', startDecrypt);
})();
