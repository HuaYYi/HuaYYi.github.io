/* ============================================================
   batch-rename.js —— 批量重命名
   依赖：JSZip（可选，用于打包下载）、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var MAX_FILES = 200;
  var RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

  var state = {
    items: [],
    seq: 0,
    busy: false
  };

  var drop = $('br-drop');
  var input = $('br-file');
  var work = $('br-work');
  var rows = $('br-rows');
  var countEl = $('br-count');
  var addBtn = $('br-add');
  var clearBtn = $('br-clear');
  var startBtn = $('br-start');
  var fsaBtn = $('br-fsa');
  var fsaNote = $('br-fsa-note');
  var warnBox = $('br-warn');
  var errorBox = $('br-error');
  var resultBox = $('br-result');
  var progress = $('br-progress');
  var bar = $('br-bar');
  var pctEl = $('br-pct');

  var patternEl = $('br-pattern');
  var prefixEl = $('br-prefix');
  var suffixEl = $('br-suffix');
  var padEl = $('br-pad');
  var startNumEl = $('br-startnum');
  var extCaseEl = $('br-extcase');
  var findEl = $('br-find');
  var replaceEl = $('br-repl');
  var regexEl = $('br-regex');

  var fsaOK = typeof window.showDirectoryPicker === 'function';

  /* ---------- 基础工具 ---------- */
  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function today() {
    var d = new Date();
    return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate());
  }

  function splitName(name) {
    var text = String(name || 'file');
    var dot = text.lastIndexOf('.');
    if (dot > 0) return { base: text.slice(0, dot), ext: text.slice(dot + 1) };
    return { base: text, ext: '' };
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  function setProgress(value) {
    var p = Math.max(0, Math.min(100, Number(value) || 0));
    bar.style.width = p + '%';
    pctEl.textContent = Math.round(p) + '%';
  }

  function hideOutput() {
    if (state.busy) return;
    resultBox.classList.add('hidden');
    progress.classList.add('hidden');
    clearError();
  }

  /* ---------- 文件 ---------- */
  function addFiles(files) {
    if (state.busy) return;
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return;

    var room = MAX_FILES - state.items.length;
    if (room <= 0) {
      UI.toast('最多 ' + MAX_FILES + ' 个文件');
      return;
    }
    if (list.length > room) {
      UI.toast('最多 ' + MAX_FILES + ' 个文件，已截取前 ' + room + ' 个');
      list = list.slice(0, room);
    }

    list.forEach(function (file) {
      state.seq += 1;
      state.items.push({
        id: 'br-' + state.seq + '-' + Date.now(),
        file: file,
        name: file.name || ('file-' + state.seq),
        newName: '',
        issue: '',
        duplicate: false
      });
    });

    hideOutput();
    render();
  }

  function clearAll() {
    if (state.busy) return;
    state.items = [];
    hideOutput();
    render();
  }

  /* ---------- 命名规则 ---------- */
  function readOptions() {
    var pad = parseInt(padEl.value, 10);
    if (!isFinite(pad) || pad < 1) pad = 1;
    if (pad > 8) pad = 8;

    var start = parseInt(startNumEl.value, 10);
    if (!isFinite(start) || start < 0) start = 0;

    var opts = {
      pattern: patternEl.value || '{name}',
      prefix: prefixEl.value || '',
      suffix: suffixEl.value || '',
      pad: pad,
      start: start,
      extCase: extCaseEl.value,
      find: findEl.value || '',
      replace: replaceEl.value || '',
      useRegex: regexEl.checked,
      date: today(),
      re: null,
      regexError: ''
    };

    if (opts.useRegex && opts.find) {
      try {
        opts.re = new RegExp(opts.find, 'g');
      } catch (err) {
        opts.regexError = err && err.message ? err.message : '语法错误';
      }
    }
    return opts;
  }

  function applyPattern(pattern, data) {
    return String(pattern)
      .split('{name}').join(data.name)
      .split('{ext}').join(data.ext)
      .split('{n}').join(data.n)
      .split('{date}').join(data.date);
  }

  function buildName(item, index, opts) {
    var parts = splitName(item.name);
    var seq = String(opts.start + index);
    while (seq.length < opts.pad) seq = '0' + seq;

    var raw = applyPattern(opts.pattern, {
      name: parts.base,
      ext: parts.ext,
      n: seq,
      date: opts.date
    });

    var extLower = parts.ext.toLowerCase();
    var rawLower = raw.toLowerCase();
    var hasExt = !!parts.ext &&
      rawLower.length >= extLower.length + 1 &&
      rawLower.slice(-(extLower.length + 1)) === '.' + extLower;

    var stem = raw;
    var ext = parts.ext;
    if (hasExt) {
      stem = raw.slice(0, raw.length - parts.ext.length - 1);
      ext = raw.slice(raw.length - parts.ext.length);
    }

    if (opts.re) {
      stem = stem.replace(opts.re, opts.replace);
    } else if (opts.find) {
      stem = stem.split(opts.find).join(opts.replace);
    }

    stem = opts.prefix + stem + opts.suffix;

    if (opts.extCase === 'lower') ext = ext.toLowerCase();
    else if (opts.extCase === 'upper') ext = ext.toUpperCase();

    return ext ? stem + '.' + ext : stem;
  }

  function nameIssue(name) {
    if (!name) return '文件名为空';
    if (name.length > 200) return '文件名过长';
    if (/[<>:"\/\\|?*\x00-\x1f]/.test(name)) return '包含非法字符';
    if (/[. ]$/.test(name)) return '不能以点或空格结尾';

    var dot = name.lastIndexOf('.');
    var stem = dot > 0 ? name.slice(0, dot) : name;
    if (!stem) return '文件名为空';
    if (RESERVED.test(stem)) return '系统保留名';
    return '';
  }

  function calculate() {
    var opts = readOptions();
    state.items.forEach(function (item, index) {
      item.newName = buildName(item, index, opts);
      item.issue = nameIssue(item.newName);
    });

    var counts = {};
    state.items.forEach(function (item) {
      var key = item.newName.toLowerCase();
      counts[key] = (counts[key] || 0) + 1;
    });
    state.items.forEach(function (item) {
      item.duplicate = !item.issue && counts[item.newName.toLowerCase()] > 1;
    });

    return { opts: opts };
  }

  /* ---------- 预览 ---------- */
  function render() {
    if (!state.items.length) {
      work.classList.add('hidden');
      drop.classList.remove('hidden');
      warnBox.classList.add('hidden');
      startBtn.disabled = true;
      return;
    }

    drop.classList.add('hidden');
    work.classList.remove('hidden');

    var calc = calculate();
    var html = '';
    var issueCount = 0;
    var dupCount = 0;

    state.items.forEach(function (item) {
      if (item.issue) issueCount += 1;
      else if (item.duplicate) dupCount += 1;

      var bad = !!(item.issue || item.duplicate);
      var status = item.issue || (item.duplicate ? '重名' : '正常');
      html += '<tr' + (bad ? ' class="bad"' : '') + '>' +
        '<td class="br-old">' + UI.esc(item.name) + '</td>' +
        '<td class="br-new">' + UI.esc(item.newName || '（空）') + '</td>' +
        '<td class="br-status ' + (bad ? 'bad' : 'ok') + '">' + UI.esc(status) + '</td>' +
      '</tr>';
    });
    rows.innerHTML = html;

    var messages = [];
    if (calc.opts.regexError) messages.push('正则表达式无效：' + calc.opts.regexError);
    if (dupCount) messages.push('有 ' + dupCount + ' 个新文件名重复，请调整模板或序号');
    if (issueCount) messages.push('有 ' + issueCount + ' 个新文件名不合法，请检查');

    if (messages.length) {
      warnBox.textContent = messages.join('；') + '。';
      warnBox.classList.remove('hidden');
    } else {
      warnBox.classList.add('hidden');
    }

    var countText = '共 ' + state.items.length + ' 个文件';
    if (issueCount || dupCount) countText += '，' + (issueCount + dupCount) + ' 个待处理';
    countEl.textContent = countText;

    var bad = !!(issueCount || dupCount || calc.opts.regexError);
    startBtn.disabled = state.busy || bad;
    fsaBtn.disabled = state.busy || !fsaOK || bad;
  }

  function onOptionsChanged() {
    if (state.busy) return;
    hideOutput();
    render();
  }

  function validateReady() {
    var calc = calculate();
    if (!state.items.length) {
      showError('请先选择文件');
      return false;
    }
    if (calc.opts.regexError) {
      showError('正则表达式无效：' + calc.opts.regexError);
      return false;
    }
    var bad = state.items.filter(function (item) {
      return item.issue || item.duplicate;
    });
    if (bad.length) {
      showError('还有 ' + bad.length + ' 个文件名需要处理，请调整模板');
      return false;
    }
    return true;
  }

  /* ---------- 打包下载 ---------- */
  function downloadZip() {
    if (state.busy) return;
    if (!window.JSZip) {
      showError('打包组件未加载，请刷新页面或检查网络');
      return;
    }
    if (!validateReady()) return;

    clearError();
    state.busy = true;
    UI.setBusy(startBtn, true, '正在打包…');
    addBtn.disabled = true;
    clearBtn.disabled = true;
    fsaBtn.disabled = true;
    resultBox.classList.add('hidden');
    progress.classList.remove('hidden');
    setProgress(0);

    var zip = new window.JSZip();
    state.items.forEach(function (item) {
      zip.file(item.newName, item.file);
    });

    zip.generateAsync({ type: 'blob', compression: 'STORE' }, function (meta) {
      setProgress(meta.percent || 0);
    }).then(function (blob) {
      UI.downloadBlob(blob, 'renamed-files.zip');
      resultBox.textContent = '已生成 ZIP，包含 ' + state.items.length + ' 个文件。';
      resultBox.classList.remove('hidden');
      UI.toast('ZIP 已生成');
    }).catch(function (err) {
      showError('打包失败：' + (err && err.message ? err.message : String(err)));
    }).then(function () {
      state.busy = false;
      UI.setBusy(startBtn, false);
      addBtn.disabled = false;
      clearBtn.disabled = false;
      progress.classList.add('hidden');
      render();
    });
  }

  /* ---------- 就地重命名 ---------- */
  function copyThenRemove(dir, oldHandle, oldName, newName) {
    return dir.getFileHandle(newName, { create: true }).then(function (handle) {
      return oldHandle.getFile().then(function (file) {
        return handle.createWritable().then(function (writable) {
          return writable.write(file).then(function () {
            return writable.close();
          });
        });
      }).then(function () {
        return dir.removeEntry(oldName);
      }).then(function () {
        return true;
      }).catch(function (err) {
        return dir.removeEntry(newName).catch(function () {}).then(function () {
          throw err;
        });
      });
    });
  }

  function renameOne(dir, item) {
    var oldName = item.name;
    var newName = item.newName;
    if (!newName || newName === oldName) return Promise.resolve(false);

    return dir.getFileHandle(oldName).then(function (handle) {
      return dir.getFileHandle(newName).then(function () {
        throw new Error('目标文件已存在');
      }, function () {
        if (typeof handle.move === 'function') {
          try {
            return handle.move(newName).catch(function () {
              return copyThenRemove(dir, handle, oldName, newName);
            });
          } catch (err) {
            return copyThenRemove(dir, handle, oldName, newName);
          }
        }
        return copyThenRemove(dir, handle, oldName, newName);
      }).then(function () {
        return true;
      });
    });
  }

  function renameInPlace() {
    if (!fsaOK || state.busy) return;
    if (!validateReady()) return;

    clearError();
    window.showDirectoryPicker({ mode: 'readwrite' }).then(function (dir) {
      state.busy = true;
      UI.setBusy(fsaBtn, true, '正在重命名…');
      startBtn.disabled = true;
      addBtn.disabled = true;
      clearBtn.disabled = true;
      resultBox.classList.add('hidden');
      progress.classList.remove('hidden');
      setProgress(0);

      var total = state.items.length;
      var index = 0;
      var doneCount = 0;
      var skipped = [];

      function next() {
        if (index >= total) return Promise.resolve();
        var item = state.items[index];
        index += 1;
        setProgress((index - 1) / total * 100);

        return renameOne(dir, item).then(function (renamed) {
          if (renamed) {
            item.name = item.newName;
            doneCount += 1;
          } else {
            skipped.push(item.name);
          }
        }).catch(function (err) {
          skipped.push(item.name + '（' + (err && err.message ? err.message : '失败') + '）');
        }).then(function () {
          setProgress(index / total * 100);
          return next();
        });
      }

      return next().then(function () {
        var msg = '就地重命名完成：成功 ' + doneCount + ' 个';
        if (skipped.length) {
          msg += '，跳过 ' + skipped.length + ' 个（' +
            skipped.slice(0, 3).join('、') +
            (skipped.length > 3 ? ' 等' : '') + '）';
        }
        resultBox.textContent = msg;
        resultBox.classList.remove('hidden');
        UI.toast('重命名完成');
      }).catch(function (err) {
        showError('重命名失败：' + (err && err.message ? err.message : String(err)));
      }).then(function () {
        state.busy = false;
        UI.setBusy(fsaBtn, false);
        addBtn.disabled = false;
        clearBtn.disabled = false;
        progress.classList.add('hidden');
        render();
      });
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      showError('无法访问文件夹：' + (err && err.message ? err.message : String(err)));
    });
  }

  /* ---------- 事件 ---------- */
  UI.bindDropzone(drop, input, addFiles);

  addBtn.addEventListener('click', function () {
    if (!state.busy) input.click();
  });

  clearBtn.addEventListener('click', clearAll);

  [patternEl, prefixEl, suffixEl, findEl, replaceEl].forEach(function (el) {
    el.addEventListener('input', onOptionsChanged);
  });
  [padEl, startNumEl, extCaseEl].forEach(function (el) {
    el.addEventListener('input', onOptionsChanged);
    el.addEventListener('change', onOptionsChanged);
  });
  regexEl.addEventListener('change', onOptionsChanged);

  startBtn.addEventListener('click', downloadZip);
  fsaBtn.addEventListener('click', renameInPlace);

  if (fsaOK) {
    fsaNote.textContent = '就地重命名会直接修改所选文件夹里的文件名，需要浏览器授权；不支持原生移动的环境会用「读取内容后写入新文件、再删除原文件」的方式实现，移动端通常不支持。';
  } else {
    fsaBtn.disabled = true;
    fsaNote.textContent = '当前浏览器不支持就地重命名（需要 Chrome / Edge 等支持文件系统访问的桌面浏览器），请使用「下载全部 ZIP」。';
  }

  render();
})();
