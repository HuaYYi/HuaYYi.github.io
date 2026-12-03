/* ============================================================
   morse.js —— 文字与摩斯电码互转 + WebAudio 播放
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var MORSE = {
    A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.',
    H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.',
    O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-',
    V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
    0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-',
    5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
    '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.',
    '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-',
    '&': '.-...', ':': '---...', ';': '-.-.-.', '=': '-...-',
    '+': '.-.-.', '-': '-....-', '_': '..--.-', '"': '.-..-.',
    '$': '...-..-', '@': '.--.-.'
  };

  var REVERSE = {};
  Object.keys(MORSE).forEach(function (key) {
    REVERSE[MORSE[key]] = key;
  });

  var dirSelect = $('mo-direction');
  var sepSelect = $('mo-separator');
  var speedSelect = $('mo-speed');
  var inputBox = $('mo-input');
  var inputLabel = $('mo-input-label');
  var outBox = $('mo-out');
  var outLabel = $('mo-out-label');
  var noticeBox = $('mo-notice');
  var playBtn = $('mo-play');
  var stopBtn = $('mo-stop');
  var copyBtn = $('mo-copy');
  var clearBtn = $('mo-clear');

  var currentMorse = '';
  var audioCtx = null;
  var audioStop = null;

  function unique(list) {
    var seen = {};
    var out = [];
    list.forEach(function (item) {
      if (!seen[item]) {
        seen[item] = true;
        out.push(item);
      }
    });
    return out;
  }

  function wordSeparator() {
    return sepSelect.value === 'space' ? '   ' : ' / ';
  }

  function showNotice(message) {
    if (!message) {
      noticeBox.classList.add('hidden');
      noticeBox.textContent = '';
      return;
    }
    noticeBox.textContent = message;
    noticeBox.classList.remove('hidden');
  }

  function encode(text) {
    var invalid = [];
    var words = String(text).trim().split(/\s+/).filter(Boolean);
    var encodedWords = [];

    words.forEach(function (word) {
      var codes = [];
      for (var i = 0; i < word.length; i += 1) {
        var ch = word.charAt(i);
        var code = MORSE[ch.toUpperCase()];
        if (code) codes.push(code);
        else invalid.push(ch);
      }
      if (codes.length) encodedWords.push(codes.join(' '));
    });

    return { text: encodedWords.join(wordSeparator()), invalid: unique(invalid) };
  }

  function splitWords(text) {
    return String(text).replace(/\r\n?/g, '\n').split(/\s*\/\s*|\s{3,}|\n+/);
  }

  function decode(text) {
    var unknown = [];
    var outWords = [];

    splitWords(text).forEach(function (segment) {
      var codes = segment.trim().split(/\s+/).filter(Boolean);
      if (!codes.length) return;

      var letters = codes.map(function (code) {
        var ch = REVERSE[code];
        if (ch) return ch;
        unknown.push(code);
        return '?';
      });
      outWords.push(letters.join(''));
    });

    return { text: outWords.join(' '), unknown: unique(unknown) };
  }

  function setOutput(text) {
    if (text) {
      outBox.textContent = text;
      outBox.classList.remove('empty');
    } else {
      outBox.textContent = '转换结果会显示在这里。';
      outBox.classList.add('empty');
    }
  }

  function convert() {
    var raw = inputBox.value;
    var encodeMode = dirSelect.value === 'encode';

    if (!raw.trim()) {
      setOutput('');
      currentMorse = '';
      showNotice('');
      return;
    }

    if (encodeMode) {
      var result = encode(raw);
      setOutput(result.text);
      currentMorse = result.text;
      showNotice(result.invalid.length
        ? '以下字符没有对应的摩斯电码，已忽略：' + result.invalid.join(' ')
        : '');
    } else {
      var decoded = decode(raw);
      setOutput(decoded.text);
      currentMorse = raw.trim();
      showNotice(decoded.unknown.length
        ? '以下电码无法识别，已用「?」代替：' + decoded.unknown.join(' ')
        : '');
    }
  }

  function stopAudio(silent) {
    if (audioStop) {
      var fn = audioStop;
      audioStop = null;
      try { fn(); } catch (err) { /* 忽略关闭异常 */ }
    }
    audioCtx = null;
    if (!silent) UI.toast('已停止播放');
  }

  function play() {
    if (!currentMorse || !/[.-]/.test(currentMorse)) {
      UI.toast('没有可播放的摩斯电码');
      return;
    }

    var AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) {
      UI.toast('当前浏览器不支持音频播放');
      return;
    }

    stopAudio(true);

    var wpm = Number(speedSelect.value) || 12;
    var unit = 1.2 / wpm;
    var ctx;
    try {
      ctx = new AudioCtor();
    } catch (err) {
      UI.toast('音频初始化失败，请检查浏览器设置');
      return;
    }
    audioCtx = ctx;

    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 650;
    gain.gain.value = 0;
    osc.connect(gain);
    gain.connect(ctx.destination);

    var start = ctx.currentTime + 0.1;
    var t = start;
    var ramp = 0.006;

    splitWords(currentMorse).forEach(function (segment, wordIndex) {
      if (wordIndex > 0) t += 7 * unit;

      var codes = segment.trim().split(/\s+/).filter(Boolean);
      codes.forEach(function (code, letterIndex) {
        if (letterIndex > 0) t += 3 * unit;

        for (var i = 0; i < code.length; i += 1) {
          var symbol = code.charAt(i);
          if (symbol !== '.' && symbol !== '-') continue;

          var duration = (symbol === '-' ? 3 : 1) * unit;
          var attack = Math.min(ramp, duration / 4);
          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.linearRampToValueAtTime(0.22, t + attack);
          gain.gain.setValueAtTime(0.22, t + duration - attack);
          gain.gain.linearRampToValueAtTime(0.0001, t + duration);
          t += duration;

          if (i < code.length - 1) t += unit;
        }
      });
    });

    var endAt = t + 0.08;

    audioStop = function () {
      try {
        gain.gain.cancelScheduledValues(ctx.currentTime);
        gain.gain.setValueAtTime(0, ctx.currentTime);
        osc.stop();
      } catch (err) { /* 已结束 */ }
      try { ctx.close(); } catch (err) { /* 已关闭 */ }
    };

    osc.onended = function () {
      stopAudio(true);
    };

    try {
      osc.start(start);
      osc.stop(endAt);
    } catch (err) {
      stopAudio(true);
      UI.toast('播放失败，请重试');
      return;
    }

    UI.toast('正在播放（' + wpm + ' WPM）');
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

  function updateMode() {
    var encodeMode = dirSelect.value === 'encode';
    inputLabel.textContent = encodeMode ? '文字' : '摩斯电码';
    outLabel.textContent = encodeMode ? '摩斯电码' : '文字';
    inputBox.placeholder = encodeMode
      ? '输入要转换的文字，例如：hello world'
      : '输入摩斯电码，字母之间用空格分隔，单词之间用 / 或三个空格分隔';
    convert();
  }

  dirSelect.addEventListener('change', updateMode);
  sepSelect.addEventListener('change', convert);
  inputBox.addEventListener('input', convert);

  playBtn.addEventListener('click', play);
  stopBtn.addEventListener('click', function () {
    if (!audioCtx && !audioStop) {
      UI.toast('当前没有在播放');
      return;
    }
    stopAudio(false);
  });

  copyBtn.addEventListener('click', function () {
    if (!currentMorse) {
      UI.toast('暂无可复制的结果');
      return;
    }
    var text = dirSelect.value === 'encode' ? currentMorse : outBox.textContent;
    if (!text) {
      UI.toast('暂无可复制的结果');
      return;
    }
    copyText(text).then(function () {
      UI.toast('已复制');
    }).catch(function () {
      UI.toast('复制失败，请手动选择文本');
    });
  });

  clearBtn.addEventListener('click', function () {
    stopAudio(true);
    inputBox.value = '';
    convert();
    inputBox.focus();
  });

  updateMode();
})();
