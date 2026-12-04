/* ============================================================
   game-typing.js —— 打字练习
   限时英文单词输入，统计 WPM、准确率与正确/错误字符数。
   桌面监听 document keydown，移动端通过透明 input 唤起键盘。
   ============================================================ */
(function () {
  'use strict';

  var STORAGE_KEY = 'hy-game-typing-best';

  var WORDS = [
    'about', 'above', 'after', 'again', 'air', 'all', 'almost', 'along', 'also', 'always',
    'among', 'and', 'animal', 'answer', 'any', 'around', 'back', 'bad', 'bag', 'ball',
    'base', 'be', 'because', 'become', 'before', 'begin', 'behind', 'best', 'better', 'between',
    'big', 'body', 'book', 'both', 'box', 'boy', 'bring', 'build', 'busy', 'but',
    'buy', 'call', 'can', 'car', 'care', 'carry', 'case', 'cat', 'change', 'child',
    'city', 'class', 'clean', 'close', 'cold', 'come', 'could', 'country', 'course', 'cut',
    'day', 'deep', 'did', 'different', 'do', 'dog', 'door', 'down', 'draw', 'drive',
    'each', 'early', 'earth', 'easy', 'eat', 'end', 'even', 'every', 'eye', 'face',
    'fact', 'family', 'far', 'fast', 'feel', 'few', 'find', 'fire', 'first', 'fish',
    'fly', 'food', 'foot', 'for', 'form', 'four', 'free', 'friend', 'from', 'front',
    'full', 'game', 'get', 'girl', 'give', 'go', 'good', 'great', 'green', 'group',
    'grow', 'hand', 'happy', 'hard', 'have', 'he', 'head', 'hear', 'help', 'here',
    'high', 'home', 'hope', 'hot', 'hour', 'house', 'how', 'idea', 'if', 'in',
    'inside', 'into', 'it', 'job', 'join', 'just', 'keep', 'key', 'kind', 'know',
    'land', 'large', 'last', 'late', 'learn', 'leave', 'left', 'less', 'let', 'life',
    'light', 'like', 'line', 'little', 'live', 'long', 'look', 'lot', 'love', 'low',
    'make', 'man', 'many', 'may', 'mean', 'meet', 'more', 'most', 'move', 'much',
    'must', 'name', 'near', 'need', 'never', 'new', 'next', 'night', 'no', 'not',
    'now', 'of', 'off', 'often', 'old', 'on', 'once', 'one', 'only', 'open',
    'or', 'other', 'our', 'out', 'over', 'own', 'page', 'part', 'people', 'play',
    'point', 'put', 'read', 'real', 'right', 'river', 'road', 'room', 'run', 'said',
    'same', 'say', 'school', 'sea', 'see', 'seem', 'set', 'she', 'should', 'show',
    'side', 'small', 'so', 'some', 'start', 'still', 'stop', 'such', 'sun', 'take',
    'talk', 'tell', 'than', 'that', 'the', 'their', 'them', 'then', 'there', 'these',
    'they', 'thing', 'think', 'this', 'those', 'three', 'time', 'to', 'today', 'together',
    'too', 'top', 'tree', 'try', 'turn', 'two', 'under', 'up', 'us', 'use',
    'very', 'walk', 'want', 'water', 'way', 'we', 'week', 'well', 'what', 'when',
    'where', 'which', 'while', 'white', 'who', 'why', 'will', 'with', 'word', 'work',
    'world', 'would', 'write', 'year', 'you', 'young'
  ];

  var textEl = document.getElementById('tt-text');
  var inputEl = document.getElementById('tt-input');
  var leftEl = document.getElementById('tt-left');
  var wpmEl = document.getElementById('tt-wpm');
  var accEl = document.getElementById('tt-acc');
  var countEl = document.getElementById('tt-count');
  var bestEl = document.getElementById('tt-best');
  var seg30 = document.getElementById('tt-sec-30');
  var seg60 = document.getElementById('tt-sec-60');
  var startBtn = document.getElementById('tt-start');
  var restartBtn = document.getElementById('tt-restart');
  var resultEl = document.getElementById('tt-result');
  var resultTextEl = document.getElementById('tt-result-text');
  var againBtn = document.getElementById('tt-again');

  var duration = 30;
  var state = 'idle';
  var text = '';
  var spanEls = [];
  var current = 0;
  var correct = 0;
  var errors = 0;
  var startedAt = 0;
  var endAt = 0;
  var tickId = null;
  var best = loadBest();

  /* ---------- 最佳成绩 ---------- */
  function loadBest() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw === null) return 0;
      var n = parseFloat(raw);
      if (isFinite(n) && n > 0) return Math.round(n);
    } catch (e) {}
    return 0;
  }

  function renderBest() {
    bestEl.textContent = best > 0 ? best + ' WPM' : '—';
  }

  /* ---------- 文本 ---------- */
  function buildText() {
    var target = duration * 12 + 60;
    var parts = [];
    var len = 0;
    var last = '';
    while (len < target) {
      var word = WORDS[Math.floor(Math.random() * WORDS.length)];
      if (word === last) continue;
      parts.push(word);
      len += word.length + (parts.length > 1 ? 1 : 0);
      last = word;
    }
    text = parts.join(' ');
    renderText();
  }

  function renderText() {
    textEl.innerHTML = '';
    spanEls = [];
    for (var i = 0; i < text.length; i += 1) {
      var span = document.createElement('span');
      span.className = 'tt-char' + (text.charAt(i) === ' ' ? ' tt-space' : '');
      span.textContent = text.charAt(i);
      textEl.appendChild(span);
      spanEls.push(span);
    }
    if (spanEls.length) spanEls[0].classList.add('is-current');
    textEl.scrollTop = 0;
  }

  function scrollToCurrent(span) {
    var top = span.offsetTop - (textEl.clientHeight / 2) + (span.offsetHeight / 2);
    if (top < 0) top = 0;
    textEl.scrollTop = top;
  }

  /* ---------- 状态刷新 ---------- */
  function setLocked(locked) {
    seg30.disabled = locked;
    seg60.disabled = locked;
  }

  function updateStats(now) {
    var n = now || Date.now();
    var typed = correct + errors;
    var elapsed = (state === 'running' && startedAt) ? (n - startedAt) / 1000 : 0;
    var wpm = elapsed > 0 ? Math.round((correct / 5) / (elapsed / 60)) : 0;
    var acc = typed > 0 ? Math.round((correct / typed) * 100) : 100;

    wpmEl.textContent = String(wpm);
    accEl.textContent = acc + '%';
    countEl.textContent = correct + ' / ' + errors;
    if (state !== 'running') leftEl.textContent = duration + 's';
  }

  /* ---------- 游戏流程 ---------- */
  function startGame() {
    if (state === 'running') return;
    if (state === 'done') restart();

    state = 'running';
    startedAt = Date.now();
    endAt = startedAt + duration * 1000;
    resultEl.hidden = true;
    resultTextEl.textContent = '';
    setLocked(true);
    startBtn.disabled = true;
    startBtn.textContent = '进行中';
    leftEl.textContent = duration + 's';
    tickId = setInterval(tick, 100);
    updateStats();
    try { inputEl.focus(); } catch (e) {}
  }

  function tick() {
    var now = Date.now();
    var left = endAt - now;
    if (left <= 0) {
      finishGame();
      return;
    }
    leftEl.textContent = Math.ceil(left / 1000) + 's';
    updateStats(now);
  }

  function finishGame() {
    if (state !== 'running') return;
    if (tickId) {
      clearInterval(tickId);
      tickId = null;
    }
    state = 'done';

    var typed = correct + errors;
    var wpm = Math.round((correct / 5) / (duration / 60));
    var acc = typed > 0 ? Math.round((correct / typed) * 100) : 100;

    leftEl.textContent = '0s';
    wpmEl.textContent = String(wpm);
    accEl.textContent = acc + '%';
    countEl.textContent = correct + ' / ' + errors;

    resultTextEl.textContent = '时间到：WPM ' + wpm + '，准确率 ' + acc +
      '%，正确 ' + correct + ' 个字符，错误 ' + errors + ' 个字符。';
    resultEl.hidden = false;

    if (wpm > 0 && (!best || wpm > best)) {
      best = wpm;
      try { localStorage.setItem(STORAGE_KEY, String(best)); } catch (e) {}
    }
    renderBest();

    setLocked(false);
    startBtn.disabled = false;
    startBtn.textContent = '开始';
    try { inputEl.blur(); } catch (e) {}
  }

  function restart() {
    if (tickId) {
      clearInterval(tickId);
      tickId = null;
    }
    state = 'idle';
    current = 0;
    correct = 0;
    errors = 0;
    startedAt = 0;
    endAt = 0;
    resultEl.hidden = true;
    resultTextEl.textContent = '';
    setLocked(false);
    startBtn.disabled = false;
    startBtn.textContent = '开始';
    buildText();
    leftEl.textContent = duration + 's';
    updateStats();
  }

  /* ---------- 输入处理 ---------- */
  function processKey(ch) {
    if (state === 'done') return;
    if (state === 'idle') startGame();
    if (state !== 'running') return;
    if (current >= spanEls.length) return;

    var expected = text.charAt(current);
    var ok = ch === expected;
    var span = spanEls[current];

    span.classList.remove('is-current');
    span.classList.add(ok ? 'is-ok' : 'is-bad');
    if (ok) {
      correct += 1;
    } else {
      errors += 1;
    }

    current += 1;
    updateStats();

    if (current < spanEls.length) {
      var next = spanEls[current];
      next.classList.add('is-current');
      scrollToCurrent(next);
    }
  }

  function chooseDuration(sec) {
    if (state === 'running') return;
    duration = sec;
    seg30.classList.toggle('is-active', sec === 30);
    seg60.classList.toggle('is-active', sec === 60);
    restart();
  }

  /* ---------- 事件 ---------- */
  seg30.addEventListener('click', function () { chooseDuration(30); });
  seg60.addEventListener('click', function () { chooseDuration(60); });
  startBtn.addEventListener('click', startGame);
  restartBtn.addEventListener('click', restart);
  againBtn.addEventListener('click', function () {
    restart();
    startGame();
  });

  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'Backspace') {
      e.preventDefault();
      return;
    }
    if (!e.key || e.key.length !== 1) return;
    if (e.target === inputEl) return;
    var tag = e.target && e.target.tagName ? e.target.tagName : '';
    if (tag === 'BUTTON' && e.key === ' ') return;
    e.preventDefault();
    processKey(e.key);
  });

  inputEl.addEventListener('input', function () {
    var value = inputEl.value;
    inputEl.value = '';
    if (!value) return;
    for (var i = 0; i < value.length; i += 1) {
      processKey(value.charAt(i));
    }
  });

  /* 手机上聚焦后把文本区滚到可视区域中部，避免被软键盘遮挡 */
  inputEl.addEventListener('focus', function () {
    if (!window.matchMedia || !window.matchMedia('(max-width: 768px)').matches) return;
    setTimeout(function () {
      try { textEl.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
    }, 120);
  });

  /* ---------- 初始化 ---------- */
  renderBest();
  restart();
})();
