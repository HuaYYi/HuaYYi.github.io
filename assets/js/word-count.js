/* ============================================================
   word-count.js —— 实时字数统计
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var input = $('wc-input');
  var stats = {
    total: 0,
    nospace: 0,
    chinese: 0,
    words: 0,
    digits: 0,
    lines: 0,
    paragraphs: 0,
    minutes: 0
  };

  function setValue(id, value) {
    var el = $(id);
    if (el) el.textContent = value;
  }

  function update() {
    var text = input.value;
    var chineseMatches = text.match(/[\u3400-\u4dbf\u4e00-\u9fff]/g);
    var wordMatches = text.match(/[A-Za-z]+(?:['\u2019-][A-Za-z]+)*/g);
    var digitMatches = text.match(/\d/g);
    var trimmed = text.trim();

    stats.total = text.length;
    stats.nospace = text.replace(/\s/g, '').length;
    stats.chinese = chineseMatches ? chineseMatches.length : 0;
    stats.words = wordMatches ? wordMatches.length : 0;
    stats.digits = digitMatches ? digitMatches.length : 0;
    stats.lines = text ? text.split('\n').length : 0;
    stats.paragraphs = trimmed
      ? trimmed.split(/\n\s*\n+/).filter(function (part) { return part.trim(); }).length
      : 0;

    var units = stats.chinese + stats.words;
    stats.minutes = units > 0 ? Math.ceil(units / 300) : 0;

    setValue('wc-total', stats.total);
    setValue('wc-nospace', stats.nospace);
    setValue('wc-chinese', stats.chinese);
    setValue('wc-words', stats.words);
    setValue('wc-digits', stats.digits);
    setValue('wc-lines', stats.lines);
    setValue('wc-paragraphs', stats.paragraphs);
    setValue('wc-time', stats.minutes);
  }

  function summary() {
    return [
      '总字符数：' + stats.total,
      '不含空格字符：' + stats.nospace,
      '中文字符：' + stats.chinese,
      '英文单词：' + stats.words,
      '数字个数：' + stats.digits,
      '行数：' + stats.lines,
      '段落数：' + stats.paragraphs,
      '预计阅读时间：约 ' + stats.minutes + ' 分钟'
    ].join('\n');
  }

  function copyText(text, message) {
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

  input.addEventListener('input', update);

  $('wc-copy').addEventListener('click', function () {
    copyText(summary(), '已复制统计摘要');
  });

  $('wc-clear').addEventListener('click', function () {
    input.value = '';
    update();
    input.focus();
    UI.toast('已清空');
  });

  update();
})();
