/* ============================================================
   image-base64.js —— 批量图片转 Base64 / Data URL
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var state = {
    items: [],
    seq: 0,
    busy: false
  };

  var drop = $('ib-drop');
  var input = $('ib-file');
  var work = $('ib-work');
  var list = $('ib-list');
  var summaryEl = $('ib-summary');
  var addBtn = $('ib-add');
  var clearBtn = $('ib-clear');
  var progress = $('ib-progress');
  var bar = $('ib-bar');
  var pct = $('ib-pct');
  var errorBox = $('ib-error');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function setProgress(percent) {
    bar.style.width = percent + '%';
    pct.textContent = percent + '%';
  }

  function dataUrlBytes(dataUrl) {
    var comma = dataUrl.indexOf(',');
    if (comma < 0) return 0;
    var body = dataUrl.length - comma - 1;
    var padding = 0;
    if (dataUrl.charAt(dataUrl.length - 1) === '=') padding += 1;
    if (dataUrl.charAt(dataUrl.length - 2) === '=') padding += 1;
    return Math.max(0, Math.floor(body * 3 / 4) - padding);
  }

  /* ---------- 复制 ---------- */
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () {
        return true;
      }, function () {
        legacyCopy(text);
        return true;
      });
    }
    return new Promise(function (resolve, reject) {
      try {
        legacyCopy(text);
        resolve(true);
      } catch (err) {
        reject(err);
      }
    });
  }

  function legacyCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, area.value.length);
    var ok = document.execCommand('copy');
    document.body.removeChild(area);
    if (!ok) throw new Error('复制失败');
  }

  /* ---------- 卡片 ---------- */
  function makeBlock(labelText, value) {
    var block = document.createElement('div');
    block.className = 'b64-block';

    var row = document.createElement('div');
    row.className = 'b64-row';

    var label = document.createElement('span');
    label.className = 'b64-label';
    label.textContent = labelText;

    var copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'btn btn-sm';
    copy.textContent = '复制';
    copy.addEventListener('click', function () {
      copyText(value).then(function () {
        UI.toast(labelText + ' 已复制');
      }).catch(function () {
        UI.toast('复制失败，请手动选择');
      });
    });

    row.appendChild(label);
    row.appendChild(copy);

    var area = document.createElement('textarea');
    area.className = 'b64-out';
    area.readOnly = true;
    area.spellcheck = false;
    area.value = value;

    block.appendChild(row);
    block.appendChild(area);
    return block;
  }

  function buildCard(item) {
    var card = document.createElement('div');
    card.className = 'b64-card';

    var head = document.createElement('div');
    head.className = 'b64-head';

    var thumb = document.createElement('img');
    thumb.className = 'b64-thumb';
    thumb.src = item.dataUrl;
    thumb.alt = '';

    var info = document.createElement('div');
    info.className = 'b64-info';

    var name = document.createElement('div');
    name.className = 'b64-name';
    name.textContent = item.name;

    var sub = document.createElement('div');
    sub.className = 'b64-sub';
    sub.textContent = item.width + ' × ' + item.height +
      ' · 原图 ' + UI.fmtSize(item.size) +
      ' · Data URL ' + UI.fmtSize(item.b64Size);

    info.appendChild(name);
    info.appendChild(sub);

    var remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'icon-btn danger';
    remove.title = '移除';
    remove.textContent = '×';
    remove.addEventListener('click', function () {
      state.items = state.items.filter(function (entry) { return entry.id !== item.id; });
      render();
    });

    head.appendChild(thumb);
    head.appendChild(info);
    head.appendChild(remove);

    card.appendChild(head);
    card.appendChild(makeBlock('Data URL', item.dataUrl));
    card.appendChild(makeBlock('CSS 背景', item.css));
    card.appendChild(makeBlock('HTML 图片', item.html));
    return card;
  }

  function render() {
    list.innerHTML = '';
    var fragment = document.createDocumentFragment();
    state.items.forEach(function (item) {
      fragment.appendChild(buildCard(item));
    });
    list.appendChild(fragment);

    var hasItems = state.items.length > 0;
    work.classList.toggle('hidden', !hasItems);
    drop.classList.toggle('hidden', hasItems);

    var totalOriginal = 0;
    var totalBase64 = 0;
    state.items.forEach(function (item) {
      totalOriginal += item.size;
      totalBase64 += item.b64Size;
    });
    summaryEl.textContent = hasItems
      ? '共 ' + state.items.length + ' 张图片 · 原图合计 ' + UI.fmtSize(totalOriginal) +
        ' · Data URL 合计 ' + UI.fmtSize(totalBase64)
      : '';
  }

  /* ---------- 读取文件 ---------- */
  function addFiles(files) {
    if (state.busy) return;
    var queue = Array.prototype.slice.call(files || []).filter(Boolean);
    if (!queue.length) return;

    state.busy = true;
    clearError();
    work.classList.remove('hidden');
    drop.classList.add('hidden');
    progress.classList.remove('hidden');
    setProgress(0);
    UI.setBusy(addBtn, true, '读取中…');

    var failed = [];
    var processed = 0;
    var chain = Promise.resolve();

    queue.forEach(function (file) {
      chain = chain.then(function () {
        if (!/^image\//.test(file.type)) {
          failed.push(file.name);
          return null;
        }
        return UI.readDataUrl(file).then(function (dataUrl) {
          return UI.loadImage(dataUrl).then(function (img) {
            var alt = UI.esc(UI.baseName(file.name));
            state.items.push({
              id: ++state.seq,
              name: file.name,
              dataUrl: dataUrl,
              css: 'background-image: url("' + dataUrl + '");',
              html: '<img src="' + dataUrl + '" alt="' + alt + '">',
              width: img.naturalWidth || img.width,
              height: img.naturalHeight || img.height,
              size: file.size,
              b64Size: dataUrlBytes(dataUrl)
            });
          });
        }).catch(function () {
          failed.push(file.name);
        });
      }).then(function () {
        processed += 1;
        setProgress(Math.round(processed / queue.length * 100));
      });
    });

    chain.then(function () {
      render();
      if (!state.items.length) {
        work.classList.add('hidden');
        drop.classList.remove('hidden');
      }
      if (failed.length) {
        showError(failed.length + ' 个文件无法读取或不是图片：' + failed.join('、'));
        UI.toast('部分文件处理失败');
      }
    }).then(function () {
      state.busy = false;
      progress.classList.add('hidden');
      setProgress(0);
      UI.setBusy(addBtn, false);
    });
  }

  function clearAll() {
    if (state.busy || !state.items.length) return;
    state.items = [];
    clearError();
    render();
    UI.toast('已清空');
  }

  UI.bindDropzone(drop, input, addFiles);
  addBtn.addEventListener('click', function () { input.click(); });
  clearBtn.addEventListener('click', clearAll);
})();
