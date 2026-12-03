/* ============================================================
   calculator.js —— 科学计算器
   自写递归下降解析器，不使用 eval。
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var FUNCTIONS = ['sin', 'cos', 'tan', 'ln', 'log', 'sqrt'];
  var MAX_LEN = 300;

  var state = {
    expr: '',
    mode: 'DEG',
    history: []
  };

  var exprEl = $('calc-expression');
  var resultEl = $('calc-result');
  var historyLine = $('calc-history-line');
  var historyList = $('calc-history-list');
  var historyClear = $('calc-history-clear');
  var modeBtn = $('calc-mode');
  var keys = $('calc-keys');

  /* ---------- 词法分析 ---------- */
  function tokenize(input) {
    var s = String(input)
      .replace(/×/g, '*')
      .replace(/÷/g, '/')
      .replace(/−/g, '-')
      .replace(/π/g, 'pi')
      .replace(/√/g, 'sqrt');

    var tokens = [];
    var i = 0;

    while (i < s.length) {
      var c = s.charAt(i);

      if (c === ' ' || c === '\t' || c === '\n') { i += 1; continue; }

      if ((c >= '0' && c <= '9') || c === '.') {
        var start = i;
        var dot = false;
        while (i < s.length) {
          var ch = s.charAt(i);
          if (ch >= '0' && ch <= '9') { i += 1; continue; }
          if (ch === '.') {
            if (dot) throw new Error('数字格式不正确');
            dot = true;
            i += 1;
            continue;
          }
          break;
        }
        var raw = s.slice(start, i);
        if (raw === '.') throw new Error('表达式不完整');
        tokens.push({ type: 'num', value: Number(raw) });
        continue;
      }

      if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')) {
        var idStart = i;
        while (i < s.length && /[a-zA-Z]/.test(s.charAt(i))) i += 1;
        var name = s.slice(idStart, i).toLowerCase();
        if (name !== 'pi' && name !== 'e' && FUNCTIONS.indexOf(name) === -1) {
          throw new Error('无法识别「' + name + '」');
        }
        tokens.push({ type: 'id', value: name });
        continue;
      }

      if (c === '(' || c === ')') {
        tokens.push({ type: 'paren', value: c });
        i += 1;
        continue;
      }

      if ('+-*/^%'.indexOf(c) !== -1) {
        tokens.push({ type: 'op', value: c });
        i += 1;
        continue;
      }

      throw new Error('无法识别的字符「' + c + '」');
    }

    return tokens;
  }

  /* ---------- 语法分析与求值 ---------- */
  function evaluate(expression) {
    var tokens = tokenize(expression);
    if (!tokens.length) throw new Error('表达式为空');

    var pos = 0;

    function peek() { return tokens[pos] || null; }
    function next() { return tokens[pos++]; }

    function startsPrimary(t) {
      return !!t && (t.type === 'num' || t.type === 'id' ||
        (t.type === 'paren' && t.value === '('));
    }

    function toRad(value) {
      return state.mode === 'DEG' ? value * Math.PI / 180 : value;
    }

    function applyFunction(name, arg) {
      switch (name) {
        case 'sin': return Math.sin(toRad(arg));
        case 'cos': return Math.cos(toRad(arg));
        case 'tan': return Math.tan(toRad(arg));
        case 'ln':
          if (arg <= 0) throw new Error('ln 的真数必须大于 0');
          return Math.log(arg);
        case 'log':
          if (arg <= 0) throw new Error('log 的真数必须大于 0');
          return Math.log(arg) / Math.LN10;
        case 'sqrt':
          if (arg < 0) throw new Error('负数不能开平方');
          return Math.sqrt(arg);
        default:
          throw new Error('无法识别「' + name + '」');
      }
    }

    function parsePrimary() {
      var t = peek();
      if (!t) throw new Error('表达式不完整');

      if (t.type === 'num') {
        next();
        return t.value;
      }

      if (t.type === 'id') {
        next();
        if (t.value === 'pi') return Math.PI;
        if (t.value === 'e') return Math.E;

        var open = peek();
        if (!open || open.type !== 'paren' || open.value !== '(') {
          throw new Error('函数 ' + t.value + ' 后需要括号');
        }
        next();
        var arg = parseExpression();
        var close = peek();
        if (!close || close.type !== 'paren' || close.value !== ')') {
          throw new Error('括号不匹配');
        }
        next();
        return applyFunction(t.value, arg);
      }

      if (t.type === 'paren' && t.value === '(') {
        next();
        var value = parseExpression();
        var end = peek();
        if (!end || end.type !== 'paren' || end.value !== ')') {
          throw new Error('括号不匹配');
        }
        next();
        return value;
      }

      throw new Error('表达式不完整');
    }

    function parsePostfix() {
      var value = parsePrimary();
      while (true) {
        var t = peek();
        if (t && t.type === 'op' && t.value === '%') {
          next();
          value = value / 100;
        } else {
          break;
        }
      }
      return value;
    }

    function parsePower() {
      var base = parsePostfix();
      var t = peek();
      if (t && t.type === 'op' && t.value === '^') {
        next();
        var exp = parseUnary();
        return Math.pow(base, exp);
      }
      return base;
    }

    function parseUnary() {
      var t = peek();
      if (t && t.type === 'op' && (t.value === '+' || t.value === '-')) {
        next();
        var value = parseUnary();
        return t.value === '-' ? -value : value;
      }
      return parsePower();
    }

    function parseTerm() {
      var value = parseUnary();
      while (true) {
        var t = peek();
        if (t && t.type === 'op' && (t.value === '*' || t.value === '/')) {
          next();
          var rhs = parseUnary();
          if (t.value === '/') {
            if (rhs === 0) throw new Error('除以零');
            value = value / rhs;
          } else {
            value = value * rhs;
          }
        } else if (startsPrimary(t)) {
          var implicit = parseUnary();
          value = value * implicit;
        } else {
          break;
        }
      }
      return value;
    }

    function parseExpression() {
      var value = parseTerm();
      while (true) {
        var t = peek();
        if (t && t.type === 'op' && (t.value === '+' || t.value === '-')) {
          next();
          var rhs = parseTerm();
          value = t.value === '+' ? value + rhs : value - rhs;
        } else {
          break;
        }
      }
      return value;
    }

    var result = parseExpression();

    if (pos < tokens.length) {
      var extra = tokens[pos];
      if (extra.type === 'paren' && extra.value === ')') {
        throw new Error('括号不匹配');
      }
      throw new Error('表达式不完整');
    }

    if (typeof result !== 'number' || !isFinite(result)) {
      throw new Error('结果超出可表示范围');
    }
    return result;
  }

  function formatNumber(value) {
    if (!isFinite(value)) throw new Error('结果超出可表示范围');
    var rounded = parseFloat(value.toPrecision(12));
    if (rounded === 0) rounded = 0;
    return String(rounded);
  }

  /* ---------- 显示 ---------- */
  function renderExpression() {
    if (!state.expr) {
      exprEl.textContent = '0';
      exprEl.classList.add('placeholder');
    } else {
      exprEl.textContent = state.expr;
      exprEl.classList.remove('placeholder');
    }
    exprEl.scrollLeft = exprEl.scrollWidth;
  }

  function setResult(text, isError) {
    resultEl.textContent = text;
    resultEl.classList.toggle('error', !!isError);
    resultEl.classList.toggle('empty', !isError && !text);
    resultEl.scrollLeft = resultEl.scrollWidth;
  }

  function livePreview() {
    renderExpression();
    if (!state.expr) {
      setResult('输入表达式开始计算', false);
      resultEl.classList.add('empty');
      return;
    }
    try {
      setResult(formatNumber(evaluate(state.expr)), false);
    } catch (err) {
      /* 输入过程中不打断，清空预览结果；按 = 时再显示具体错误 */
      setResult('', false);
      resultEl.classList.add('empty');
    }
  }

  function insert(text) {
    if (state.expr.length + text.length > MAX_LEN) {
      UI.toast('表达式过长');
      return;
    }
    state.expr += text;
    livePreview();
  }

  function backspace() {
    state.expr = state.expr.slice(0, -1);
    livePreview();
  }

  function clearAll() {
    state.expr = '';
    historyLine.textContent = '';
    livePreview();
  }

  function findOperandStart(expr) {
    var end = expr.length - 1;
    if (end < 0) return -1;
    var ch = expr.charAt(end);

    if (ch === ')') {
      var depth = 0;
      for (var i = end; i >= 0; i -= 1) {
        var c = expr.charAt(i);
        if (c === ')') depth += 1;
        else if (c === '(') {
          depth -= 1;
          if (depth === 0) {
            var start = i;
            while (start > 0 && /[a-zA-Z]/.test(expr.charAt(start - 1))) start -= 1;
            return start;
          }
        }
      }
      return -1;
    }

    if ((ch >= '0' && ch <= '9') || ch === '.') {
      var j = end;
      while (j > 0 && /[0-9.]/.test(expr.charAt(j - 1))) j -= 1;
      return j;
    }

    if (ch === 'π' || ch === 'e') return end;
    return -1;
  }

  function negate() {
    if (!state.expr) {
      state.expr = '-';
      livePreview();
      return;
    }

    var start = findOperandStart(state.expr);
    if (start < 0) {
      insert('-');
      return;
    }

    var before = start > 0 ? state.expr.charAt(start - 1) : '';
    if (before === '-') {
      var before2 = start > 1 ? state.expr.charAt(start - 2) : '';
      var unary = start - 1 === 0 || /[+\-×÷^(]/.test(before2);
      if (unary) {
        state.expr = state.expr.slice(0, start - 1) + state.expr.slice(start);
      } else {
        state.expr = state.expr.slice(0, start) + '-' + state.expr.slice(start);
      }
    } else {
      state.expr = state.expr.slice(0, start) + '-' + state.expr.slice(start);
    }
    livePreview();
  }

  function square() {
    insert('^2');
  }

  function sqrtWrap() {
    if (!state.expr) {
      insert('√(');
      return;
    }
    state.expr = '√(' + state.expr + ')';
    livePreview();
  }

  function recipWrap() {
    if (!state.expr) {
      insert('1/(');
      return;
    }
    state.expr = '1/(' + state.expr + ')';
    livePreview();
  }

  function renderHistory() {
    if (!state.history.length) {
      historyList.innerHTML = '<div class="calc-history-empty">还没有计算记录</div>';
      return;
    }
    historyList.innerHTML = state.history.map(function (item, idx) {
      return '<button type="button" class="calc-history-item" data-idx="' + idx + '">' +
        '<span class="hi-expr">' + UI.esc(item.expr) + ' =</span>' +
        '<span class="hi-result">' + UI.esc(item.result) + '</span>' +
        '</button>';
    }).join('');
  }

  function calculate() {
    if (!state.expr) {
      setResult('表达式为空', true);
      return;
    }
    var text;
    try {
      text = formatNumber(evaluate(state.expr));
    } catch (err) {
      setResult(err && err.message ? err.message : '表达式无效', true);
      return;
    }

    historyLine.textContent = state.expr + ' =';
    historyLine.title = state.expr + ' =';
    setResult(text, false);

    state.history.unshift({ expr: state.expr, result: text });
    if (state.history.length > 20) state.history.length = 20;
    renderHistory();
  }

  function reuseHistory(item) {
    state.expr = item.expr;
    historyLine.textContent = item.expr + ' =';
    historyLine.title = item.expr + ' =';
    renderExpression();
    setResult(item.result, false);
  }

  function setMode(mode) {
    state.mode = mode;
    modeBtn.textContent = mode;
    modeBtn.setAttribute('data-mode', mode);
    modeBtn.title = '当前为' + (mode === 'DEG' ? '角度制' : '弧度制') + '，点击切换';
    livePreview();
  }

  /* ---------- 事件 ---------- */
  keys.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.calc-key') : null;
    if (!btn) return;

    if (btn.hasAttribute('data-ins')) {
      insert(btn.getAttribute('data-ins'));
      return;
    }

    var action = btn.getAttribute('data-action');
    if (action === 'clear') clearAll();
    else if (action === 'back') backspace();
    else if (action === 'equals') calculate();
    else if (action === 'negate') negate();
    else if (action === 'square') square();
    else if (action === 'sqrt') sqrtWrap();
    else if (action === 'recip') recipWrap();
  });

  historyList.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.calc-history-item') : null;
    if (!btn) return;
    var idx = Number(btn.getAttribute('data-idx'));
    if (state.history[idx]) reuseHistory(state.history[idx]);
  });

  historyClear.addEventListener('click', function () {
    if (!state.history.length) {
      UI.toast('历史记录已经是空的');
      return;
    }
    state.history = [];
    renderHistory();
    UI.toast('已清空历史记录');
  });

  modeBtn.addEventListener('click', function () {
    var nextMode = state.mode === 'DEG' ? 'RAD' : 'DEG';
    setMode(nextMode);
    UI.toast('已切换为' + (nextMode === 'DEG' ? '角度制 DEG' : '弧度制 RAD'));
  });

  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var key = e.key;

    if (key >= '0' && key <= '9') {
      e.preventDefault();
      insert(key);
    } else if (key === '.') {
      e.preventDefault();
      insert('.');
    } else if (key === '+') {
      e.preventDefault();
      insert('+');
    } else if (key === '-') {
      e.preventDefault();
      insert('−');
    } else if (key === '*') {
      e.preventDefault();
      insert('×');
    } else if (key === '/') {
      e.preventDefault();
      insert('÷');
    } else if (key === '^' || key === '%' || key === '(' || key === ')') {
      e.preventDefault();
      insert(key);
    } else if (key === 'Enter' || key === '=') {
      e.preventDefault();
      calculate();
    } else if (key === 'Backspace') {
      e.preventDefault();
      backspace();
    } else if (key === 'Escape') {
      e.preventDefault();
      clearAll();
    }
  });

  /* ---------- 初始化 ---------- */
  setMode('DEG');
  renderHistory();
  livePreview();
})();
