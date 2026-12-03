/* ============================================================
   font-preview.js —— 多种字体同屏对比，复制 CSS font-family
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var state = { timer: null };

  var textEl = $('fp-text');
  var fontBox = $('fp-fonts');
  var sizeEl = $('fp-size');
  var sizeVal = $('fp-size-val');
  var boldEl = $('fp-bold');
  var italicEl = $('fp-italic');
  var spacingEl = $('fp-spacing');
  var fgEl = $('fp-fg');
  var bgEl = $('fp-bg');
  var cardsEl = $('fp-cards');

  function clampNumber(value, min, max, fallback) {
    var number = Number(value);
    if (!isFinite(number)) number = fallback;
    return Math.min(max, Math.max(min, number));
  }

  function selectedFonts() {
    var inputs = fontBox.querySelectorAll('input[type="checkbox"]');
    var list = [];
    for (var i = 0; i < inputs.length; i += 1) {
      if (!inputs[i].checked) continue;
      list.push({
        label: inputs[i].getAttribute('data-label') || inputs[i].value,
        family: inputs[i].getAttribute('data-family') || inputs[i].value
      });
    }
    return list;
  }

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

  function buildCard(font, styles, text) {
    var card = document.createElement('div');
    card.className = 'fp-card';

    var head = document.createElement('div');
    head.className = 'fp-card-head';

    var name = document.createElement('span');
    name.className = 'fp-card-name';
    name.textContent = font.label;

    var snippet = 'font-family: ' + font.family + ';';

    var copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn-sm fp-copy';
    copyBtn.textContent = '复制 CSS';
    copyBtn.addEventListener('click', function () {
      copyText(snippet).then(function () {
        UI.toast('已复制 ' + font.label + ' 的 CSS');
      }).catch(function () {
        UI.toast('复制失败，请手动选择');
      });
    });

    head.appendChild(name);
    head.appendChild(copyBtn);

    var body = document.createElement('div');
    body.className = 'fp-card-text';
    body.textContent = text;
    body.style.fontFamily = font.family;
    body.style.fontSize = styles.size + 'px';
    body.style.fontWeight = styles.bold ? '700' : '400';
    body.style.fontStyle = styles.italic ? 'italic' : 'normal';
    body.style.letterSpacing = styles.spacing + 'px';
    body.style.color = styles.fg;
    body.style.backgroundColor = styles.bg;

    var code = document.createElement('div');
    code.className = 'fp-card-css';
    code.textContent = snippet;

    card.appendChild(head);
    card.appendChild(body);
    card.appendChild(code);
    return card;
  }

  function render() {
    var fonts = selectedFonts();
    var text = textEl.value || '中英文示例';

    cardsEl.innerHTML = '';

    if (!fonts.length) {
      var empty = document.createElement('p');
      empty.className = 'fp-empty';
      empty.textContent = '请至少选择一种字体';
      cardsEl.appendChild(empty);
      return;
    }

    var styles = {
      size: clampNumber(sizeEl.value, 12, 96, 32),
      bold: boldEl.checked,
      italic: italicEl.checked,
      spacing: clampNumber(spacingEl.value, 0, 12, 0),
      fg: fgEl.value || '#1f2937',
      bg: bgEl.value || '#ffffff'
    };

    var fragment = document.createDocumentFragment();
    fonts.forEach(function (font) {
      fragment.appendChild(buildCard(font, styles, text));
    });
    cardsEl.appendChild(fragment);
  }

  function scheduleRender() {
    clearTimeout(state.timer);
    state.timer = setTimeout(render, 120);
  }

  textEl.addEventListener('input', scheduleRender);
  fontBox.addEventListener('change', render);
  sizeEl.addEventListener('input', function () {
    sizeVal.textContent = sizeEl.value + 'px';
    render();
  });
  boldEl.addEventListener('change', render);
  italicEl.addEventListener('change', render);
  spacingEl.addEventListener('input', scheduleRender);
  fgEl.addEventListener('input', scheduleRender);
  bgEl.addEventListener('input', scheduleRender);

  sizeVal.textContent = sizeEl.value + 'px';
  render();
})();
