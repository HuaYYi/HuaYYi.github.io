/* ============================================================
   color.js —— HEX / RGB / HSL 颜色转换与梯度
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var preview = $('cl-preview');
  var previewHex = $('cl-preview-hex');
  var picker = $('cl-picker');
  var hexInput = $('cl-hex');
  var rInput = $('cl-r');
  var gInput = $('cl-g');
  var bInput = $('cl-b');
  var hInput = $('cl-h');
  var sInput = $('cl-s');
  var lInput = $('cl-l');
  var noteDot = $('cl-note-dot');
  var noteText = $('cl-note-text');
  var tintsBox = $('cl-tints');
  var shadesBox = $('cl-shades');

  var state = { r: 29, g: 111, b: 242 };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function pad2(value) {
    var s = value.toString(16);
    return s.length === 1 ? '0' + s : s;
  }

  function rgbToHex(r, g, b) {
    return '#' + pad2(r) + pad2(g) + pad2(b);
  }

  function hexToRgb(hex) {
    var text = String(hex).trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(text)) {
      text = text.charAt(0) + text.charAt(0) +
        text.charAt(1) + text.charAt(1) +
        text.charAt(2) + text.charAt(2);
    }
    if (!/^[0-9a-f]{6}$/i.test(text)) return null;
    return {
      r: parseInt(text.slice(0, 2), 16),
      g: parseInt(text.slice(2, 4), 16),
      b: parseInt(text.slice(4, 6), 16)
    };
  }

  function rgbToHsl(r, g, b) {
    var rr = r / 255;
    var gg = g / 255;
    var bb = b / 255;
    var max = Math.max(rr, gg, bb);
    var min = Math.min(rr, gg, bb);
    var delta = max - min;
    var h = 0;
    var s = 0;
    var l = (max + min) / 2;

    if (delta !== 0) {
      s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
      if (max === rr) h = (gg - bb) / delta + (gg < bb ? 6 : 0);
      else if (max === gg) h = (bb - rr) / delta + 2;
      else h = (rr - gg) / delta + 4;
      h *= 60;
    }

    return { h: Math.round(h) % 360, s: Math.round(s * 100), l: Math.round(l * 100) };
  }

  function hslToRgb(h, s, l) {
    var hh = ((h % 360) + 360) % 360 / 360;
    var ss = clamp(s, 0, 100) / 100;
    var ll = clamp(l, 0, 100) / 100;

    if (ss === 0) {
      var gray = Math.round(ll * 255);
      return { r: gray, g: gray, b: gray };
    }

    var q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss;
    var p = 2 * ll - q;

    function hue2rgb(t) {
      var tt = t;
      if (tt < 0) tt += 1;
      if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return p + (q - p) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
      return p;
    }

    return {
      r: Math.round(hue2rgb(hh + 1 / 3) * 255),
      g: Math.round(hue2rgb(hh) * 255),
      b: Math.round(hue2rgb(hh - 1 / 3) * 255)
    };
  }

  function luminance(r, g, b) {
    var channels = [r, g, b].map(function (value) {
      var c = value / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  }

  function contrastRatio(l1, l2) {
    var light = Math.max(l1, l2);
    var dark = Math.min(l1, l2);
    return (light + 0.05) / (dark + 0.05);
  }

  function mixChannel(from, to, ratio) {
    return Math.round(from + (to - from) * ratio);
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

  function copyValue(text) {
    copyText(text).then(function () {
      UI.toast('已复制 ' + text);
    }).catch(function () {
      UI.toast('复制失败，请手动选择文本');
    });
  }

  function buildSwatches(box, target) {
    box.innerHTML = '';
    for (var i = 1; i <= 10; i += 1) {
      (function (step) {
        var ratio = step / 11;
        var r = mixChannel(state.r, target, ratio);
        var g = mixChannel(state.g, target, ratio);
        var b = mixChannel(state.b, target, ratio);
        var hex = rgbToHex(r, g, b).toUpperCase();

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'swatch';
        btn.style.background = hex;
        btn.title = hex + '（点击复制）';
        btn.setAttribute('aria-label', hex);

        var label = document.createElement('span');
        label.textContent = hex.slice(1);
        btn.appendChild(label);

        btn.addEventListener('click', function () { copyValue(hex); });
        box.appendChild(btn);
      })(i);
    }
  }

  function paint() {
    var hex = rgbToHex(state.r, state.g, state.b);
    var upper = hex.toUpperCase();

    preview.style.background = hex;
    previewHex.textContent = upper;

    var lum = luminance(state.r, state.g, state.b);
    var onWhite = contrastRatio(lum, 1);
    var onBlack = contrastRatio(lum, 0);
    var useWhite = onWhite >= onBlack;
    var textColor = useWhite ? '#ffffff' : '#111111';

    preview.style.color = textColor;
    noteDot.style.background = textColor;
    noteDot.style.borderColor = useWhite ? 'rgba(255,255,255,.45)' : 'rgba(0,0,0,.15)';
    noteText.textContent = '相对亮度 ' + lum.toFixed(3) +
      ' · 白字对比度 ' + onWhite.toFixed(2) + ':1，黑字对比度 ' + onBlack.toFixed(2) + ':1。' +
      (useWhite ? '建议在背景上使用白色文字。' : '建议在背景上使用黑色文字。');

    buildSwatches(tintsBox, 255);
    buildSwatches(shadesBox, 0);
  }

  function applyColor(r, g, b, source) {
    state.r = clamp(Math.round(r), 0, 255);
    state.g = clamp(Math.round(g), 0, 255);
    state.b = clamp(Math.round(b), 0, 255);

    var hex = rgbToHex(state.r, state.g, state.b);
    if (source !== 'hex') hexInput.value = hex.toUpperCase();
    if (source !== 'picker') picker.value = hex;
    if (source !== 'rgb') {
      rInput.value = state.r;
      gInput.value = state.g;
      bInput.value = state.b;
    }

    var hsl = rgbToHsl(state.r, state.g, state.b);
    if (source !== 'hsl') {
      hInput.value = hsl.h;
      sInput.value = hsl.s;
      lInput.value = hsl.l;
    }

    paint();
  }

  function readHexInput() {
    var rgb = hexToRgb(hexInput.value);
    if (rgb) {
      applyColor(rgb.r, rgb.g, rgb.b, 'hex');
      return true;
    }
    return false;
  }

  function readRgbInputs() {
    var r = Number(rInput.value);
    var g = Number(gInput.value);
    var b = Number(bInput.value);
    if (!isFinite(r) || !isFinite(g) || !isFinite(b)) return;
    if (rInput.value === '' || gInput.value === '' || bInput.value === '') return;
    applyColor(r, g, b, 'rgb');
  }

  function readHslInputs() {
    var h = Number(hInput.value);
    var s = Number(sInput.value);
    var l = Number(lInput.value);
    if (!isFinite(h) || !isFinite(s) || !isFinite(l)) return;
    if (hInput.value === '' || sInput.value === '' || lInput.value === '') return;
    h = clamp(h, 0, 360);
    s = clamp(s, 0, 100);
    l = clamp(l, 0, 100);
    var rgb = hslToRgb(h, s, l);
    applyColor(rgb.r, rgb.g, rgb.b, 'hsl');
  }

  picker.addEventListener('input', function () {
    var rgb = hexToRgb(picker.value);
    if (rgb) applyColor(rgb.r, rgb.g, rgb.b, 'picker');
  });

  hexInput.addEventListener('input', readHexInput);
  hexInput.addEventListener('blur', function () {
    if (!readHexInput()) {
      hexInput.value = rgbToHex(state.r, state.g, state.b).toUpperCase();
      UI.toast('HEX 格式不正确，已恢复当前颜色');
    } else {
      hexInput.value = rgbToHex(state.r, state.g, state.b).toUpperCase();
    }
  });

  [rInput, gInput, bInput].forEach(function (input) {
    input.addEventListener('input', readRgbInputs);
    input.addEventListener('change', function () {
      if (input.value !== '' && isFinite(Number(input.value))) {
        input.value = clamp(Math.round(Number(input.value)), 0, 255);
        readRgbInputs();
      }
    });
  });

  [hInput, sInput, lInput].forEach(function (input) {
    input.addEventListener('input', readHslInputs);
    input.addEventListener('change', function () {
      if (input.value !== '' && isFinite(Number(input.value))) {
        var max = input === hInput ? 360 : 100;
        input.value = clamp(Math.round(Number(input.value)), 0, max);
        readHslInputs();
      }
    });
  });

  $('cl-copy').addEventListener('click', function () {
    copyValue(rgbToHex(state.r, state.g, state.b).toUpperCase());
  });

  $('cl-random').addEventListener('click', function () {
    var values;
    if (window.crypto && window.crypto.getRandomValues) {
      values = new Uint8Array(3);
      window.crypto.getRandomValues(values);
    } else {
      values = [Math.floor(Math.random() * 256), Math.floor(Math.random() * 256), Math.floor(Math.random() * 256)];
    }
    applyColor(values[0], values[1], values[2], 'random');
    UI.toast('已随机生成颜色');
  });

  applyColor(state.r, state.g, state.b, 'init');
})();
