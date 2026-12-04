/* ============================================================
   pdf-form.js —— 读取、填写并导出 AcroForm 表单
   依赖：pdf-lib（PDFLib）、@pdf-lib/fontkit、tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var state = {
    file: null,
    buffer: null,
    doc: null,
    fields: [],
    controls: [],
    initialAppearanceText: '',
    fontBuffer: null,
    fontMeta: null,
    fontName: '',
    busy: false,
    loading: false
  };

  var drop = $('pff-drop');
  var input = $('pff-file');
  var work = $('pff-work');
  var errorBox = $('pff-error');
  var resultBox = $('pff-result');
  var fieldsBox = $('pff-fields');
  var emptyBox = $('pff-empty');
  var editBtn = $('pff-save-edit');
  var flatBtn = $('pff-save-flat');
  var resetFieldsBtn = $('pff-reset-fields');
  var progress = $('pff-progress');
  var bar = $('pff-bar');
  var pct = $('pff-pct');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
    resultBox.classList.add('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function setProgress(percent, text) {
    bar.style.width = percent + '%';
    pct.textContent = text || percent + '%';
  }

  function fieldKind(field) {
    var P = window.PDFLib;
    if (P.PDFTextField && field instanceof P.PDFTextField) return 'text';
    if (P.PDFCheckBox && field instanceof P.PDFCheckBox) return 'checkbox';
    if (P.PDFDropdown && field instanceof P.PDFDropdown) return 'dropdown';
    if (P.PDFRadioGroup && field instanceof P.PDFRadioGroup) return 'radio';
    if (P.PDFOptionList && field instanceof P.PDFOptionList) return 'optionlist';
    if ((P.PDFSignature && field instanceof P.PDFSignature) || field.constructor.name === 'PDFSignature') return 'signature';
    return 'unsupported';
  }

  var TYPE_NAMES = {
    text: '文本字段',
    checkbox: '勾选框',
    dropdown: '下拉框',
    radio: '单选组',
    optionlist: '选项列表',
    signature: '签名字段（不支持）',
    unsupported: '未知字段（不支持）'
  };

  function currentValue(field, kind) {
    if (kind === 'text') return field.getText() || '';
    if (kind === 'checkbox') return field.isChecked();
    if (kind === 'dropdown') {
      var selected = field.getSelected();
      return selected.length ? selected[0] : '';
    }
    if (kind === 'radio') return field.getSelected() || '';
    if (kind === 'optionlist') return field.getSelected();
    return '';
  }

  function valueLabel(value, kind) {
    if (kind === 'checkbox') return value ? '已勾选' : '未勾选';
    if (Object.prototype.toString.call(value) === '[object Array]') {
      return value.length ? value.join('、') : '（空）';
    }
    return value ? String(value) : '（空）';
  }

  function appearanceValue(value, kind) {
    if (kind === 'checkbox' || kind === 'signature' || kind === 'unsupported') return '';
    if (Object.prototype.toString.call(value) === '[object Array]') return value.join('\n');
    return String(value || '');
  }

  function makeControl(field, kind, value, index) {
    var wrap = document.createElement('div');
    wrap.className = 'pff-editor';
    var editor;
    var readOnly = false;
    try { readOnly = field.isReadOnly(); } catch (_) {}

    if (kind === 'text') {
      var multiline = false;
      try { multiline = field.isMultiline(); } catch (_) {}
      editor = document.createElement(multiline ? 'textarea' : 'input');
      if (!multiline) editor.type = 'text';
      editor.value = value;
      editor.disabled = readOnly;
      wrap.appendChild(editor);
      return {
        kind: kind,
        initial: value,
        get: function () { return editor.value; },
        set: function (next) { editor.value = next; },
        text: function () { return editor.value; },
        element: wrap
      };
    }

    if (kind === 'checkbox') {
      var checkLabel = document.createElement('label');
      checkLabel.className = 'pff-check';
      editor = document.createElement('input');
      editor.type = 'checkbox';
      editor.checked = value;
      editor.disabled = readOnly;
      checkLabel.appendChild(editor);
      checkLabel.appendChild(document.createTextNode('勾选此字段'));
      wrap.appendChild(checkLabel);
      return {
        kind: kind,
        initial: value,
        get: function () { return editor.checked; },
        set: function (next) { editor.checked = next; },
        text: function () { return ''; },
        element: wrap
      };
    }

    if (kind === 'dropdown' || kind === 'optionlist') {
      var options = field.getOptions();
      editor = document.createElement('select');
      if (kind === 'optionlist') {
        editor.multiple = true;
        editor.size = Math.min(6, Math.max(3, options.length));
      } else {
        var blank = document.createElement('option');
        blank.value = '';
        blank.textContent = '（不选择）';
        editor.appendChild(blank);
      }
      options.forEach(function (option) {
        var item = document.createElement('option');
        item.value = option;
        item.textContent = option;
        if (kind === 'dropdown') item.selected = option === value;
        else item.selected = value.indexOf(option) !== -1;
        editor.appendChild(item);
      });
      editor.disabled = readOnly;
      wrap.appendChild(editor);
      if (kind === 'optionlist') {
        var listHint = document.createElement('div');
        listHint.className = 'pff-list-hint';
        listHint.textContent = '可多选；桌面端按住 Ctrl 或 Shift 选择，移动端使用系统选择器。';
        wrap.appendChild(listHint);
      }
      return {
        kind: kind,
        initial: kind === 'optionlist' ? value.slice() : value,
        get: function () {
          if (kind === 'dropdown') return editor.value;
          return Array.prototype.filter.call(editor.options, function (option) {
            return option.selected;
          }).map(function (option) { return option.value; });
        },
        set: function (next) {
          Array.prototype.forEach.call(editor.options, function (option) {
            if (kind === 'dropdown') option.selected = option.value === next;
            else option.selected = next.indexOf(option.value) !== -1;
          });
        },
        text: function () {
          var selected = this.get();
          return kind === 'optionlist' ? selected.join('\n') : selected;
        },
        element: wrap
      };
    }

    if (kind === 'radio') {
      var radioWrap = document.createElement('div');
      radioWrap.className = 'pff-radio-group';
      var radios = [];
      var radioOptions = field.getOptions();
      var items = [{ value: '', label: '不选择', clear: true }];
      radioOptions.forEach(function (option) {
        items.push({ value: option, label: option, clear: false });
      });
      items.forEach(function (item, itemIndex) {
        var label = document.createElement('label');
        label.className = 'pff-radio';
        var radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'pff-radio-' + index;
        radio.value = item.value;
        radio.checked = item.clear ? !value : item.value === value;
        radio.disabled = readOnly;
        radio._clear = item.clear;
        radios.push(radio);
        label.appendChild(radio);
        label.appendChild(document.createTextNode(item.label));
        radioWrap.appendChild(label);
      });
      wrap.appendChild(radioWrap);
      return {
        kind: kind,
        initial: value,
        get: function () {
          var selected = '';
          radios.forEach(function (radio) {
            if (radio.checked) selected = radio._clear ? '' : radio.value;
          });
          return selected;
        },
        set: function (next) {
          radios.forEach(function (radio) {
            radio.checked = radio._clear ? !next : radio.value === next;
          });
        },
        text: function () { return this.get(); },
        element: wrap
      };
    }

    var unsupported = document.createElement('div');
    unsupported.className = 'pff-unsupported';
    unsupported.textContent = kind === 'signature'
      ? '浏览器本地填写不支持数字签名，导出时将保留原签名对象。'
      : '此字段类型暂不支持编辑，导出时保持不变。';
    wrap.appendChild(unsupported);
    return {
      kind: kind,
      initial: value,
      get: function () { return value; },
      set: function () {},
      text: function () { return ''; },
      element: wrap
    };
  }

  function addFieldRow(field, index) {
    var kind = fieldKind(field);
    var name = field.getName();
    var value = currentValue(field, kind);
    var row = document.createElement('div');
    row.className = 'pff-field';

    var head = document.createElement('div');
    head.className = 'pff-field-head';
    var nameEl = document.createElement('div');
    nameEl.className = 'pff-name';
    nameEl.textContent = name;
    nameEl.title = name;
    var typeEl = document.createElement('span');
    typeEl.className = 'pff-type';
    typeEl.textContent = TYPE_NAMES[kind];
    head.appendChild(nameEl);
    head.appendChild(typeEl);

    var current = document.createElement('div');
    current.className = 'pff-current';
    current.textContent = '当前值：' + (kind === 'signature' ? '不支持读取或编辑' : valueLabel(value, kind));

    var control = makeControl(field, kind, value, index);
    control.name = name;
    row.appendChild(head);
    row.appendChild(current);
    row.appendChild(control.element);
    fieldsBox.appendChild(row);
    state.controls.push(control);
    state.initialAppearanceText += '\n' + appearanceValue(value, kind);
  }

  function hasEditableFields() {
    return state.controls.some(function (control) {
      return ['text', 'checkbox', 'dropdown', 'radio', 'optionlist'].indexOf(control.kind) !== -1;
    });
  }

  function updateSaveState() {
    var disabled = !hasEditableFields();
    editBtn.disabled = disabled;
    flatBtn.disabled = disabled;
    resetFieldsBtn.disabled = disabled;
  }

  function resetAll() {
    if (state.busy || state.loading) return;
    state.file = null;
    state.buffer = null;
    state.doc = null;
    state.fields = [];
    state.controls = [];
    state.initialAppearanceText = '';
    state.fontBuffer = null;
    state.fontMeta = null;
    state.fontName = '';
    $('pff-font').value = '';
    $('pff-font-info').textContent = '若字段含中文等非 WinAnsi 字符，必须上传包含相应字形的字体，否则不会生成文件，以避免乱码。';
    fieldsBox.innerHTML = '';
    work.classList.add('hidden');
    drop.classList.remove('hidden');
    progress.classList.add('hidden');
    resultBox.classList.add('hidden');
    clearError();
  }

  function loadFile(file) {
    if (state.busy || state.loading || !file) return;
    if (!window.PDFLib) {
      showError('PDF 组件加载失败，请刷新页面或检查网络');
      return;
    }
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      showError('请选择 PDF 文件');
      return;
    }

    state.loading = true;
    clearError();
    resultBox.classList.add('hidden');
    UI.readBuffer(file).then(function (buffer) {
      state.buffer = buffer;
      return PDFLib.PDFDocument.load(new Uint8Array(buffer.slice(0)));
    }).then(function (doc) {
      var form = doc.getForm();
      state.file = file;
      state.doc = doc;
      state.fields = form.getFields();
      state.controls = [];
      state.initialAppearanceText = '';
      fieldsBox.innerHTML = '';
      state.fields.forEach(addFieldRow);

      var supportedCount = state.controls.filter(function (control) {
        return control.kind !== 'signature' && control.kind !== 'unsupported';
      }).length;
      var signatureCount = state.controls.filter(function (control) { return control.kind === 'signature'; }).length;
      $('pff-name').textContent = file.name;
      $('pff-meta').textContent = '共 ' + doc.getPageCount() + ' 页 · ' + state.fields.length + ' 个字段 · ' + UI.fmtSize(file.size);
      $('pff-field-summary').textContent = state.fields.length
        ? '表单字段（可编辑 ' + supportedCount + ' 个' + (signatureCount ? '，签名 ' + signatureCount + ' 个不支持' : '') + '）'
        : '';
      emptyBox.classList.toggle('hidden', state.fields.length > 0);
      drop.classList.add('hidden');
      work.classList.remove('hidden');
      progress.classList.add('hidden');
      updateSaveState();
    }).catch(function (err) {
      state.buffer = null;
      showError('PDF 打开失败：' + (err && err.message ? err.message : '文件可能已加密、损坏或不包含 AcroForm'));
    }).then(function () {
      state.loading = false;
    });
  }

  function loadFont(file) {
    if (state.busy || !file) return;
    if (!/\.(ttf|otf)$/i.test(file.name)) {
      showError('请选择 TTF 或 OTF 字体文件');
      $('pff-font').value = '';
      return;
    }
    if (!window.fontkit) {
      showError('中文字体组件未加载，请刷新页面或检查网络后重试');
      return;
    }
    clearError();
    UI.readBuffer(file).then(function (buffer) {
      var meta = window.fontkit.create(new Uint8Array(buffer.slice(0)));
      if (!meta || typeof meta.hasGlyphForCodePoint !== 'function') {
        throw new Error('不是受支持的单一 TTF/OTF 字体');
      }
      state.fontBuffer = buffer;
      state.fontMeta = meta;
      state.fontName = file.name;
      $('pff-font-info').textContent = '已选择字体：' + file.name + ' · ' + UI.fmtSize(file.size) + '，保存时将嵌入所需字形。';
      UI.toast('字体已就绪');
    }).catch(function (err) {
      state.fontBuffer = null;
      state.fontMeta = null;
      state.fontName = '';
      $('pff-font').value = '';
      $('pff-font-info').textContent = '字体读取失败，请换用有效的 TTF 或 OTF 字体。';
      showError('字体无法使用：' + (err && err.message ? err.message : '格式不受支持'));
    });
  }

  function hasNonWinAnsi(text) {
    return /[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/.test(text);
  }

  function currentAppearanceText() {
    return state.controls.map(function (control) { return control.text(); }).join('\n');
  }

  function validateCustomFont(text) {
    if (!state.fontBuffer || !state.fontMeta) {
      throw new Error('检测到中文等非 WinAnsi 字符。PDF 标准字体无法正确编码这些文字，请先上传包含相应字形的 TTF/OTF 字体；本次未生成文件，以避免乱码。');
    }
    for (var i = 0; i < text.length; i += 1) {
      var code = text.charCodeAt(i);
      var char = text.charAt(i);
      if (code >= 0xD800 && code <= 0xDBFF && i + 1 < text.length) {
        var low = text.charCodeAt(i + 1);
        if (low >= 0xDC00 && low <= 0xDFFF) {
          code = (code - 0xD800) * 0x400 + low - 0xDC00 + 0x10000;
          char += text.charAt(i + 1);
          i += 1;
        }
      }
      if (char === '\n' || char === '\r' || char === '\t') continue;
      if (!state.fontMeta.hasGlyphForCodePoint(code)) {
        throw new Error('上传的字体缺少字符「' + char + '」的字形，请换用覆盖全部填写内容的字体；本次未生成文件。');
      }
    }
  }

  function applyValue(field, control) {
    var value = control.get();
    if (control.kind === 'text') field.setText(value);
    else if (control.kind === 'checkbox') {
      if (value) field.check();
      else field.uncheck();
    } else if (control.kind === 'dropdown' || control.kind === 'radio') {
      if (value) field.select(value);
      else field.clear();
    } else if (control.kind === 'optionlist') {
      if (value.length) field.select(value);
      else field.clear();
    }
  }

  function setSaving(busy, activeButton) {
    state.busy = busy;
    UI.setBusy(editBtn, busy, activeButton === editBtn ? '正在生成…' : null);
    UI.setBusy(flatBtn, busy, activeButton === flatBtn ? '正在生成…' : null);
    resetFieldsBtn.disabled = busy || !hasEditableFields();
    $('pff-reset-file').disabled = busy;
    $('pff-font').disabled = busy;
    if (!busy) updateSaveState();
  }

  function savePdf(flatten) {
    if (state.busy || !state.doc || !state.file) return;
    var activeButton = flatten ? flatBtn : editBtn;
    clearError();
    resultBox.classList.add('hidden');

    var proposedText = currentAppearanceText();
    var allText = state.initialAppearanceText + '\n' + proposedText;
    var needsCustomFont = hasNonWinAnsi(allText);
    try {
      if (needsCustomFont) validateCustomFont(allText);
      if (needsCustomFont && !window.fontkit) {
        throw new Error('中文字体组件未加载，请刷新页面或检查网络后重试');
      }
    } catch (err) {
      showError(err.message);
      return;
    }

    setSaving(true, activeButton);
    progress.classList.remove('hidden');
    setProgress(8, '正在载入原始 PDF');
    var outputName = UI.baseName(state.file.name) + (flatten ? '-filled-flat.pdf' : '-filled.pdf');
    var outputDoc;

    PDFLib.PDFDocument.load(new Uint8Array(state.buffer.slice(0))).then(function (doc) {
      outputDoc = doc;
      setProgress(25, '正在应用字段值');
      var form = doc.getForm();
      var fields = form.getFields();
      state.controls.forEach(function (control, index) {
        if (fields[index]) applyValue(fields[index], control);
      });

      if (!needsCustomFont) {
        form.updateFieldAppearances();
        return null;
      }
      doc.registerFontkit(window.fontkit);
      setProgress(48, '正在嵌入自定义字体');
      return doc.embedFont(new Uint8Array(state.fontBuffer.slice(0)), { subset: true }).then(function (font) {
        form.updateFieldAppearances(font);
      });
    }).then(function () {
      if (flatten) outputDoc.getForm().flatten();
      setProgress(78, flatten ? '正在扁平化并保存' : '正在保存');
      return outputDoc.save();
    }).then(function (bytes) {
      setProgress(100, '100%');
      var blob = new Blob([bytes], { type: 'application/pdf' });
      UI.downloadBlob(blob, outputName);
      resultBox.textContent = (flatten ? '扁平化 PDF' : '可编辑 PDF') + '已生成并开始下载（' + UI.fmtSize(blob.size) + '）。';
      resultBox.classList.remove('hidden');
      UI.toast('PDF 已生成');
    }).catch(function (err) {
      showError('保存失败：' + (err && err.message ? err.message : String(err)) + '。若字段含特殊字符，请确认上传字体覆盖这些字形。');
    }).then(function () {
      setSaving(false, activeButton);
      progress.classList.add('hidden');
    });
  }

  UI.bindDropzone(drop, input, function (files) { loadFile(files[0]); });
  $('pff-reset-file').addEventListener('click', resetAll);
  $('pff-font').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    if (file) loadFont(file);
  });
  resetFieldsBtn.addEventListener('click', function () {
    if (state.busy) return;
    state.controls.forEach(function (control) { control.set(control.initial); });
    clearError();
    resultBox.classList.add('hidden');
    UI.toast('已恢复原始字段值');
  });
  editBtn.addEventListener('click', function () { savePdf(false); });
  flatBtn.addEventListener('click', function () { savePdf(true); });

  if (!window.PDFLib) showError('PDF 组件加载失败，请刷新页面或检查网络');
})();
