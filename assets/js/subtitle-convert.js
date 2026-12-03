/* ============================================================
   subtitle-convert.js —— SRT / VTT / ASS 字幕互转
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var drop = $('sc-drop');
  var fileInput = $('sc-file');
  var pickBtn = $('sc-pick');
  var input = $('sc-input');
  var fileNameEl = $('sc-file-name');
  var formatSelect = $('sc-format-select');
  var formatLabel = $('sc-format-label');
  var convertBtn = $('sc-convert');
  var output = $('sc-output');
  var countEl = $('sc-count');
  var downloadBtn = $('sc-download');
  var errorBox = $('sc-error');
  var timer = null;

  var state = { fileName: '', cues: [] };

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function normalizeText(raw) {
    return String(raw == null ? '' : raw)
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n');
  }

  function decodeBuffer(buffer) {
    if (window.TextDecoder) {
      try {
        return new TextDecoder('utf-8').decode(buffer);
      } catch (err) {}
    }
    var bytes = new Uint8Array(buffer);
    var text = '';
    for (var i = 0; i < bytes.length; i += 1) {
      text += String.fromCharCode(bytes[i]);
    }
    try {
      return decodeURIComponent(escape(text));
    } catch (err2) {
      return text;
    }
  }

  function pad(value, width) {
    var text = String(value);
    while (text.length < width) text = '0' + text;
    return text;
  }

  function fractionMs(fraction) {
    if (!fraction) return 0;
    return Number((fraction + '000').slice(0, 3));
  }

  function parseTimestamp(raw) {
    var value = String(raw == null ? '' : raw).trim().replace(/,/g, '.');
    var match = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:\.(\d{1,3}))?$/.exec(value);
    if (match) {
      var hours = match[1] ? Number(match[1]) : 0;
      return ((hours * 3600) + (Number(match[2]) * 60) + Number(match[3])) * 1000 +
        fractionMs(match[4]);
    }
    match = /^(\d{1,2}):(\d{1,2})(?:\.(\d{1,3}))?$/.exec(value);
    if (match) {
      return ((Number(match[1]) * 60) + Number(match[2])) * 1000 + fractionMs(match[3]);
    }
    return null;
  }

  function parseAssTime(raw) {
    var match = /^(\d+):(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?$/.exec(String(raw == null ? '' : raw).trim());
    if (!match) return null;
    var fraction = match[4] ? Math.round(Number('0.' + match[4]) * 1000) : 0;
    return ((Number(match[1]) * 3600) + (Number(match[2]) * 60) + Number(match[3])) * 1000 + fraction;
  }

  function cleanCueText(raw) {
    var text = String(raw == null ? '' : raw);
    text = text.replace(/<\/?[A-Za-z][^>]*>/g, '');
    text = text.replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&');
    return text.replace(/^\s+|\s+$/g, '');
  }

  function cleanAssText(raw) {
    var text = String(raw == null ? '' : raw);
    text = text.replace(/\{[^}]*\}/g, '');
    text = text.replace(/\\[Nn]/g, '\n').replace(/\\h/g, ' ');
    return text.replace(/^\s+|\s+$/g, '');
  }

  function parseTimed(text, isVtt) {
    var blocks = text.split(/\n{2,}/);
    var cues = [];

    blocks.forEach(function (block) {
      var lines = block.split('\n').filter(function (line) {
        return line.trim() !== '';
      });
      if (!lines.length) return;

      if (isVtt && /^WEBVTT/i.test(lines[0])) lines.shift();
      if (!lines.length) return;
      if (/^(NOTE|STYLE|REGION)\b/i.test(lines[0])) return;

      var timeIndex = -1;
      for (var i = 0; i < lines.length; i += 1) {
        if (lines[i].indexOf('-->') !== -1) {
          timeIndex = i;
          break;
        }
      }
      if (timeIndex === -1) return;

      var halves = lines[timeIndex].split('-->');
      if (halves.length < 2) return;

      var start = parseTimestamp(halves[0]);
      var end = parseTimestamp(halves[1].trim().split(/\s+/)[0]);
      if (start === null || end === null) return;

      var content = cleanCueText(lines.slice(timeIndex + 1).join('\n'));
      if (!content) return;

      cues.push({ start: start, end: end, text: content });
    });

    return cues;
  }

  function parseAss(text) {
    var lines = text.split('\n');
    var cues = [];
    var inEvents = false;
    var keys = null;

    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i].replace(/\s+$/, '');
      var trimmed = line.trim();

      if (/^\[events\]$/i.test(trimmed)) {
        inEvents = true;
        continue;
      }
      if (/^\[.+\]$/.test(trimmed)) {
        inEvents = false;
        continue;
      }
      if (!inEvents) continue;

      if (/^format\s*:/i.test(trimmed)) {
        keys = trimmed.slice(trimmed.indexOf(':') + 1).split(',').map(function (item) {
          return item.trim().toLowerCase();
        });
        continue;
      }

      if (!/^dialogue\s*:/i.test(trimmed)) continue;

      var payload = line.slice(line.indexOf(':') + 1);
      var fields = payload.split(',');
      var layout = keys || ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text'];
      var startIndex = layout.indexOf('start');
      var endIndex = layout.indexOf('end');
      var textIndex = layout.indexOf('text');
      if (startIndex === -1 || endIndex === -1 || textIndex === -1) continue;
      if (fields.length <= textIndex) continue;

      var start = parseAssTime(fields[startIndex]);
      var end = parseAssTime(fields[endIndex]);
      if (start === null || end === null) continue;

      var content = cleanAssText(fields.slice(textIndex).join(','));
      if (!content) continue;

      cues.push({ start: start, end: end, text: content });
    }

    return cues;
  }

  function detectFormat(text, fileName) {
    var match = /\.([a-z0-9]+)$/i.exec(fileName || '');
    var ext = match ? match[1].toLowerCase() : '';
    if (/^\s*WEBVTT/i.test(text)) return 'vtt';
    if (/\[Script Info\]|\[Events\]|^\s*Dialogue\s*:/im.test(text)) return 'ass';
    if (ext === 'ass' || ext === 'ssa') return 'ass';
    if (ext === 'vtt') return 'vtt';
    if (/\d{1,2}:\d{2}:\d{2}\.\d{1,3}/.test(text)) return 'vtt';
    return 'srt';
  }

  function splitMs(ms) {
    var total = Math.max(0, Math.round(ms));
    var hours = Math.floor(total / 3600000);
    total -= hours * 3600000;
    var minutes = Math.floor(total / 60000);
    total -= minutes * 60000;
    var seconds = Math.floor(total / 1000);
    return { h: hours, m: minutes, s: seconds, ms: total % 1000 };
  }

  function srtTime(ms) {
    var parts = splitMs(ms);
    return pad(parts.h, 2) + ':' + pad(parts.m, 2) + ':' + pad(parts.s, 2) + ',' + pad(parts.ms, 3);
  }

  function vttTime(ms) {
    var parts = splitMs(ms);
    return pad(parts.h, 2) + ':' + pad(parts.m, 2) + ':' + pad(parts.s, 2) + '.' + pad(parts.ms, 3);
  }

  function assTime(ms) {
    var total = Math.max(0, Math.round(ms / 10));
    var hours = Math.floor(total / 360000);
    total -= hours * 360000;
    var minutes = Math.floor(total / 6000);
    total -= minutes * 6000;
    var seconds = Math.floor(total / 100);
    return hours + ':' + pad(minutes, 2) + ':' + pad(seconds, 2) + '.' + pad(total % 100, 2);
  }

  function buildSrt(cues) {
    return cues.map(function (cue, index) {
      return (index + 1) + '\n' + srtTime(cue.start) + ' --> ' + srtTime(cue.end) + '\n' + cue.text;
    }).join('\n\n') + '\n';
  }

  function buildVtt(cues) {
    return 'WEBVTT\n\n' + cues.map(function (cue) {
      return vttTime(cue.start) + ' --> ' + vttTime(cue.end) + '\n' + cue.text;
    }).join('\n\n') + '\n';
  }

  function buildAss(cues) {
    var header = [
      '[Script Info]',
      'ScriptType: v4.00+',
      'PlayResX: 1920',
      'PlayResY: 1080',
      'WrapStyle: 0',
      '',
      '[V4+ Styles]',
      'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
      'Style: Default,Microsoft YaHei,48,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,2,0,2,10,10,10,1',
      '',
      '[Events]',
      'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
    ];

    var body = cues.map(function (cue) {
      var text = String(cue.text || '').replace(/\n/g, '\\N');
      return 'Dialogue: 0,' + assTime(cue.start) + ',' + assTime(cue.end) + ',Default,,0,0,0,,' + text;
    });

    return header.concat(body).join('\n') + '\n';
  }

  function resetOutput() {
    output.value = '';
    countEl.textContent = '共 0 条字幕';
    downloadBtn.disabled = true;
    state.cues = [];
  }

  function convert(manual) {
    var text = normalizeText(input.value);
    var target = formatSelect.value;
    formatLabel.textContent = target.toUpperCase();

    if (!text.trim()) {
      resetOutput();
      clearError();
      return;
    }

    var sourceFormat = detectFormat(text, state.fileName);
    var cues;
    try {
      cues = sourceFormat === 'ass' ? parseAss(text) : parseTimed(text, sourceFormat === 'vtt');
    } catch (err) {
      showError('解析失败：' + (err && err.message ? err.message : '未知错误'));
      resetOutput();
      return;
    }

    if (!cues.length) {
      showError('未识别到字幕条目，请检查格式是否为 SRT / VTT / ASS。');
      resetOutput();
      return;
    }

    cues.sort(function (a, b) {
      return a.start - b.start || a.end - b.end;
    });

    clearError();
    state.cues = cues;
    output.value = target === 'vtt' ? buildVtt(cues) : (target === 'ass' ? buildAss(cues) : buildSrt(cues));
    countEl.textContent = '共 ' + cues.length + ' 条字幕';
    downloadBtn.disabled = false;

    if (manual) UI.toast('已转换 ' + cues.length + ' 条字幕');
  }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(function () { convert(false); }, 400);
  }

  function copyText(text, message) {
    if (!text) {
      UI.toast('结果为空');
      return;
    }

    function fallback() {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      document.body.appendChild(area);
      area.select();
      var ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (err) {
        ok = false;
      }
      document.body.removeChild(area);
      UI.toast(ok ? message : '复制失败，请手动选择复制');
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        UI.toast(message);
      }, fallback);
    } else {
      fallback();
    }
  }

  function loadFile(file) {
    if (!file) return;
    if (!/\.(srt|vtt|ass|ssa)$/i.test(file.name)) {
      showError('请选择 .srt / .vtt / .ass 字幕文件');
      return;
    }

    clearError();
    state.fileName = file.name;
    UI.setBusy(pickBtn, true, '读取中…');

    UI.readBuffer(file).then(function (buffer) {
      var text = decodeBuffer(buffer);
      if (!String(text).trim()) throw new Error('文件内容为空');
      input.value = normalizeText(text);
      fileNameEl.textContent = file.name + ' · ' + UI.fmtSize(file.size);
      convert(false);
      UI.toast('已读取 ' + file.name);
    }).catch(function (err) {
      showError('读取失败：' + (err && err.message ? err.message : '无法读取该文件'));
    }).then(function () {
      UI.setBusy(pickBtn, false);
    });
  }

  input.addEventListener('input', schedule);

  formatSelect.addEventListener('change', function () {
    convert(false);
  });

  convertBtn.addEventListener('click', function () {
    UI.setBusy(convertBtn, true, '转换中…');
    setTimeout(function () {
      convert(true);
      UI.setBusy(convertBtn, false);
    }, 0);
  });

  downloadBtn.addEventListener('click', function () {
    if (!state.cues.length || !output.value) {
      UI.toast('没有可下载的字幕');
      return;
    }
    var target = formatSelect.value;
    var stem = state.fileName ? UI.baseName(state.fileName) : 'subtitle';
    UI.downloadBlob(
      new Blob([output.value], { type: 'text/plain;charset=utf-8' }),
      stem + '-converted.' + target
    );
  });

  $('sc-copy').addEventListener('click', function () {
    copyText(output.value, '已复制转换结果');
  });

  $('sc-clear').addEventListener('click', function () {
    input.value = '';
    state.fileName = '';
    fileNameEl.textContent = '';
    resetOutput();
    clearError();
    input.focus();
    UI.toast('已清空');
  });

  UI.bindDropzone(drop, fileInput, function (files) {
    loadFile(files[0]);
  });
})();
