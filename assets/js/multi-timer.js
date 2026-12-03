/* ============================================================
   multi-timer.js —— 多通道计时器
   支持多个独立倒计时、开始/暂停/重置/删除，
   进度环、WebAudio 到点提示、标题闪烁与 localStorage 持久化。
   依赖：tool-utils.js
   ============================================================ */
(function () {
  'use strict';

  var UI = window.ToolUI;
  var $ = UI.$;

  var STORAGE_KEY = 'portal.multi-timer.items';
  var RING_LEN = 175.93;
  var TICK_MS = 200;
  var SAVE_EVERY = 2000;

  var listEl = $('mt-list');
  var emptyEl = $('mt-empty');
  var countEl = $('mt-count');
  var nameInput = $('mt-name');
  var minInput = $('mt-min');
  var secInput = $('mt-sec');
  var addBtn = $('mt-add');
  var pauseAllBtn = $('mt-pause-all');
  var resetAllBtn = $('mt-reset-all');
  var errorBox = $('mt-error');

  var timers = [];
  var refs = {};
  var audioCtx = null;
  var lastSave = 0;

  var originalTitle = document.title;
  var flashTimer = null;
  var flashState = false;

  /* ---------- 工具函数 ---------- */
  function pad(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function formatTime(ms) {
    var sec = Math.max(0, Math.ceil(ms / 1000));
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    return h > 0 ? h + ':' + pad(m) + ':' + pad(s) : pad(m) + ':' + pad(s);
  }

  function makeId() {
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function findTimer(id) {
    for (var i = 0; i < timers.length; i += 1) {
      if (timers[i].id === id) return timers[i];
    }
    return null;
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  /* ---------- 持久化 ---------- */
  function save() {
    var now = Date.now();
    var rows = timers.map(function (t) {
      var remaining = t.running ? Math.max(0, t.endAt - now) : t.remaining;
      return {
        id: t.id,
        name: t.name,
        total: Math.round(t.total),
        remaining: Math.round(remaining)
      };
    });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
    } catch (err) {}
    lastSave = Date.now();
  }

  function load() {
    var raw = null;
    try { raw = localStorage.getItem(STORAGE_KEY); } catch (err) {}
    if (!raw) return;

    var rows;
    try { rows = JSON.parse(raw); } catch (err) { return; }
    if (!Array.isArray(rows)) return;

    rows.forEach(function (row) {
      if (!row || typeof row !== 'object') return;
      var total = Math.floor(Number(row.total));
      if (!isFinite(total) || total <= 0) return;
      var remaining = Math.floor(Number(row.remaining));
      if (!isFinite(remaining)) remaining = total;
      remaining = Math.max(0, Math.min(total, remaining));
      timers.push({
        id: row.id ? String(row.id) : makeId(),
        name: String(row.name || '计时器').slice(0, 30),
        total: total,
        remaining: remaining,
        running: false,
        endAt: 0,
        done: remaining <= 0
      });
    });
  }

  /* ---------- 渲染 ---------- */
  function itemHtml(t) {
    return '<div class="mt-item" data-id="' + UI.esc(t.id) + '">' +
        '<div class="mt-ring" aria-hidden="true">' +
          '<svg viewBox="0 0 64 64">' +
            '<circle class="track" cx="32" cy="32" r="28"></circle>' +
            '<circle class="fill" cx="32" cy="32" r="28"></circle>' +
          '</svg>' +
        '</div>' +
        '<div class="mt-body">' +
          '<div class="mt-name" title="' + UI.esc(t.name) + '">' + UI.esc(t.name) + '</div>' +
          '<div class="mt-time">' + formatTime(t.remaining) + '</div>' +
          '<div class="mt-meta"></div>' +
        '</div>' +
        '<div class="mt-actions">' +
          '<button type="button" class="btn btn-primary" data-act="toggle">开始</button>' +
          '<button type="button" class="btn" data-act="reset">重置</button>' +
          '<button type="button" class="btn btn-danger" data-act="remove">删除</button>' +
        '</div>' +
      '</div>';
  }

  function renderList() {
    if (!timers.length) {
      listEl.innerHTML = '';
      refs = {};
      emptyEl.classList.remove('hidden');
      countEl.textContent = '0 个计时器';
      return;
    }

    emptyEl.classList.add('hidden');
    listEl.innerHTML = timers.map(itemHtml).join('');
    refs = {};

    var nodes = listEl.querySelectorAll('.mt-item');
    for (var i = 0; i < nodes.length; i += 1) {
      var node = nodes[i];
      var id = node.getAttribute('data-id');
      refs[id] = {
        root: node,
        time: node.querySelector('.mt-time'),
        meta: node.querySelector('.mt-meta'),
        fill: node.querySelector('.fill'),
        toggle: node.querySelector('[data-act="toggle"]')
      };
    }

    timers.forEach(paintTimer);
    countEl.textContent = '共 ' + timers.length + ' 个计时器';
  }

  function paintTimer(t) {
    var ref = refs[t.id];
    if (!ref) return;

    var ratio = t.total > 0 ? Math.max(0, Math.min(1, t.remaining / t.total)) : 0;
    ref.time.textContent = formatTime(t.remaining);
    ref.fill.style.strokeDashoffset = String(RING_LEN * (1 - ratio));
    ref.root.classList.toggle('done', !!t.done);

    if (t.done) {
      ref.toggle.textContent = '重新开始';
      ref.meta.textContent = '时间到';
    } else if (t.running) {
      ref.toggle.textContent = '暂停';
      ref.meta.textContent = '进行中';
    } else if (t.remaining < t.total) {
      ref.toggle.textContent = '继续';
      ref.meta.textContent = '已暂停';
    } else {
      ref.toggle.textContent = '开始';
      ref.meta.textContent = '未开始';
    }
  }

  /* ---------- 声音与标题提醒 ---------- */
  function ensureAudio() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) {
      try { audioCtx = new AC(); } catch (err) { audioCtx = null; return; }
    }
    if (audioCtx.state === 'suspended') {
      try { audioCtx.resume(); } catch (err) {}
    }
  }

  function beep() {
    if (!audioCtx) return;
    try {
      var start = audioCtx.currentTime;
      for (var i = 0; i < 3; i += 1) {
        var osc = audioCtx.createOscillator();
        var gain = audioCtx.createGain();
        var t0 = start + i * 0.32;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(i === 2 ? 1046 : 880, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.26);
      }
    } catch (err) {}
  }

  function flashTitle() {
    if (flashTimer) return;
    originalTitle = document.title;
    flashTimer = window.setInterval(function () {
      flashState = !flashState;
      document.title = flashState ? '计时结束 · HuaYYi 工具箱' : originalTitle;
    }, 600);
    document.addEventListener('pointerdown', stopFlash, true);
    document.addEventListener('keydown', stopFlash, true);
  }

  function stopFlash() {
    if (!flashTimer) return;
    window.clearInterval(flashTimer);
    flashTimer = null;
    flashState = false;
    document.title = originalTitle;
    document.removeEventListener('pointerdown', stopFlash, true);
    document.removeEventListener('keydown', stopFlash, true);
  }

  function onFinish(t) {
    beep();
    flashTitle();
    UI.toast('「' + t.name + '」时间到');
    save();
  }

  /* ---------- 计时控制 ---------- */
  function toggleTimer(t) {
    if (t.running) {
      t.remaining = Math.max(0, t.endAt - Date.now());
      t.running = false;
      t.endAt = 0;
      if (t.remaining <= 0) {
        t.remaining = 0;
        t.done = true;
      }
      paintTimer(t);
      save();
      return;
    }

    ensureAudio();
    if (t.done || t.remaining <= 0) {
      t.remaining = t.total;
      t.done = false;
    }
    t.running = true;
    t.endAt = Date.now() + t.remaining;
    paintTimer(t);
    save();
  }

  function resetTimer(t) {
    t.running = false;
    t.endAt = 0;
    t.remaining = t.total;
    t.done = false;
    paintTimer(t);
  }

  function removeTimer(t) {
    var next = [];
    for (var i = 0; i < timers.length; i += 1) {
      if (timers[i].id !== t.id) next.push(timers[i]);
    }
    timers = next;
    renderList();
    save();
    UI.toast('已删除「' + t.name + '」');
  }

  function tick() {
    var now = Date.now();
    var running = 0;

    for (var i = 0; i < timers.length; i += 1) {
      var t = timers[i];
      if (!t.running) continue;

      var remaining = t.endAt - now;
      if (remaining <= 0) {
        t.remaining = 0;
        t.running = false;
        t.endAt = 0;
        t.done = true;
        paintTimer(t);
        onFinish(t);
      } else {
        t.remaining = remaining;
        paintTimer(t);
        running += 1;
      }
    }

    if (running > 0 && now - lastSave > SAVE_EVERY) save();
  }

  /* ---------- 添加 ---------- */
  function addTimer() {
    clearError();

    var minutes = Number(minInput.value);
    var seconds = Number(secInput.value);

    if (!isFinite(minutes) || !isFinite(seconds) ||
        minutes < 0 || seconds < 0 ||
        Math.floor(minutes) !== minutes || Math.floor(seconds) !== seconds) {
      showError('请输入整数分钟和秒数');
      return;
    }
    if (minutes > 9999) {
      showError('分钟不能超过 9999');
      return;
    }
    if (seconds > 59) {
      showError('秒数应在 0 到 59 之间');
      return;
    }

    var totalMs = (minutes * 60 + seconds) * 1000;
    if (totalMs <= 0) {
      showError('时长需要大于 0 秒');
      return;
    }

    var name = String(nameInput.value || '').trim();
    if (!name) name = '计时器 ' + (timers.length + 1);
    if (name.length > 30) name = name.slice(0, 30);

    timers.push({
      id: makeId(),
      name: name,
      total: totalMs,
      remaining: totalMs,
      running: false,
      endAt: 0,
      done: false
    });

    nameInput.value = '';
    renderList();
    save();
    UI.toast('已添加「' + name + '」');
  }

  /* ---------- 批量操作 ---------- */
  function pauseAll() {
    var changed = 0;
    for (var i = 0; i < timers.length; i += 1) {
      var t = timers[i];
      if (!t.running) continue;
      t.remaining = Math.max(0, t.endAt - Date.now());
      t.running = false;
      t.endAt = 0;
      if (t.remaining <= 0) {
        t.remaining = 0;
        t.done = true;
      }
      paintTimer(t);
      changed += 1;
    }
    if (!changed) {
      UI.toast('当前没有正在运行的计时器');
      return;
    }
    stopFlash();
    save();
    UI.toast('已暂停全部计时器');
  }

  function resetAll() {
    if (!timers.length) {
      UI.toast('还没有计时器');
      return;
    }
    stopFlash();
    for (var i = 0; i < timers.length; i += 1) resetTimer(timers[i]);
    save();
    UI.toast('已重置全部计时器');
  }

  /* ---------- 事件绑定 ---------- */
  listEl.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('button[data-act]') : null;
    if (!btn) return;
    var item = btn.closest ? btn.closest('.mt-item') : null;
    if (!item) return;
    var t = findTimer(item.getAttribute('data-id'));
    if (!t) return;

    var act = btn.getAttribute('data-act');
    if (act === 'toggle') toggleTimer(t);
    else if (act === 'reset') { resetTimer(t); save(); }
    else if (act === 'remove') removeTimer(t);
  });

  addBtn.addEventListener('click', addTimer);
  pauseAllBtn.addEventListener('click', pauseAll);
  resetAllBtn.addEventListener('click', resetAll);

  [nameInput, minInput, secInput].forEach(function (input) {
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        addTimer();
      }
    });
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) tick();
  });

  window.addEventListener('beforeunload', save);

  load();
  renderList();
  window.setInterval(tick, TICK_MS);
})();
