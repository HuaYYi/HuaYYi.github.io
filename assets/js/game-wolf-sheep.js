/* ============================================================
   game-wolf-sheep.js —— 狼吃羊
   5×5 交叉点，3 只狼对 15 只羊；羊先走，四方向移动；
   狼走一步或跳吃一只羊（每回合最多吃一只）。
   狼吃光全部羊获胜，狼全部无路可走时羊获胜。
   ============================================================ */
(function () {
  'use strict';

  var SIZE = 5;
  var EMPTY = 0;
  var SHEEP = 1;
  var WOLF = 2;
  var DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  var turnEl = document.getElementById('ws-turn');
  var sheepEl = document.getElementById('ws-sheep');
  var movesEl = document.getElementById('ws-moves');
  var modeEl = document.getElementById('ws-mode');
  var sideEl = document.getElementById('ws-side');
  var sideWrap = document.getElementById('ws-side-wrap');
  var messageEl = document.getElementById('ws-message');
  var pointsEl = document.getElementById('ws-points');
  var restartBtn = document.getElementById('ws-restart');
  var resignBtn = document.getElementById('ws-resign');

  var board = [];
  var turn = SHEEP;
  var moves = 0;
  var sheepCount = 15;
  var selected = null;
  var legalTargets = {};
  var lastMove = null;
  var over = false;
  var winner = EMPTY;
  var mode = 'ai';
  var humanSide = WOLF;
  var aiThinking = false;
  var aiTimer = null;
  var resignArmed = false;
  var resignTimer = null;

  /* ---------- 基础工具 ---------- */
  function inside(row, col) {
    return row >= 0 && row < SIZE && col >= 0 && col < SIZE;
  }

  function indexOf(row, col) {
    return row * SIZE + col;
  }

  function otherSide(side) {
    return side === SHEEP ? WOLF : SHEEP;
  }

  function sideName(side) {
    return side === SHEEP ? '羊' : '狼';
  }

  function countPieces(source, side) {
    var count = 0;
    for (var i = 0; i < source.length; i += 1) {
      if (source[i] === side) count += 1;
    }
    return count;
  }

  function createInitialBoard() {
    var cells = [];
    var i;
    var row;
    var col;
    for (i = 0; i < SIZE * SIZE; i += 1) cells.push(EMPTY);
    cells[0] = WOLF;
    cells[2] = WOLF;
    cells[4] = WOLF;
    for (row = 2; row < SIZE; row += 1) {
      for (col = 0; col < SIZE; col += 1) cells[indexOf(row, col)] = SHEEP;
    }
    return cells;
  }

  /* ---------- 走法生成 ---------- */
  function generateMoves(source, side) {
    var result = [];
    var row;
    var col;
    var i;
    var d;
    for (row = 0; row < SIZE; row += 1) {
      for (col = 0; col < SIZE; col += 1) {
        i = indexOf(row, col);
        if (source[i] !== side) continue;
        for (d = 0; d < DIRS.length; d += 1) {
          var nr = row + DIRS[d][0];
          var nc = col + DIRS[d][1];
          if (!inside(nr, nc)) continue;
          var target = indexOf(nr, nc);
          if (source[target] === EMPTY) {
            result.push({ from: i, to: target, eaten: -1 });
          } else if (side === WOLF && source[target] === SHEEP) {
            var lr = nr + DIRS[d][0];
            var lc = nc + DIRS[d][1];
            if (!inside(lr, lc)) continue;
            var landing = indexOf(lr, lc);
            if (source[landing] === EMPTY) {
              result.push({ from: i, to: landing, eaten: target });
            }
          }
        }
      }
    }
    return result;
  }

  function simulate(source, move, side) {
    var next = source.slice(0);
    next[move.from] = EMPTY;
    next[move.to] = side;
    if (move.eaten >= 0) next[move.eaten] = EMPTY;
    return next;
  }

  function countCaptures(list) {
    var count = 0;
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].eaten >= 0) count += 1;
    }
    return count;
  }

  /* 所有狼到最近一只羊的曼哈顿距离之和，越小说明狼越贴近羊群 */
  function nearestSheepDistance(source) {
    var sheep = [];
    var wolves = [];
    var i;
    for (i = 0; i < source.length; i += 1) {
      if (source[i] === SHEEP) sheep.push(i);
      else if (source[i] === WOLF) wolves.push(i);
    }
    if (!sheep.length || !wolves.length) return 0;
    var total = 0;
    for (i = 0; i < wolves.length; i += 1) {
      var wr = Math.floor(wolves[i] / SIZE);
      var wc = wolves[i] % SIZE;
      var best = Infinity;
      for (var j = 0; j < sheep.length; j += 1) {
        var sr = Math.floor(sheep[j] / SIZE);
        var sc = sheep[j] % SIZE;
        var distance = Math.abs(wr - sr) + Math.abs(wc - sc);
        if (distance < best) best = distance;
      }
      total += best;
    }
    return total;
  }

  /* ---------- AI ---------- */
  function scoreForSheep(source) {
    var wolfMoves = generateMoves(source, WOLF);
    if (!wolfMoves.length) return 100000;
    var jumps = countCaptures(wolfMoves);
    var blocked = 0;
    var i;
    var d;
    for (i = 0; i < source.length; i += 1) {
      if (source[i] !== WOLF) continue;
      var row = Math.floor(i / SIZE);
      var col = i % SIZE;
      for (d = 0; d < DIRS.length; d += 1) {
        var nr = row + DIRS[d][0];
        var nc = col + DIRS[d][1];
        if (inside(nr, nc) && source[indexOf(nr, nc)] === SHEEP) blocked += 1;
      }
    }
    return -140 * jumps - 7 * wolfMoves.length + 3 * blocked -
      1.2 * nearestSheepDistance(source) + Math.random() * 0.8;
  }

  function chooseSheepMove() {
    var candidates = generateMoves(board, SHEEP);
    if (!candidates.length) return null;
    /* 偶尔随机走一步，避免防守过于完美导致玩家执狼时难以推进 */
    if (Math.random() < 0.3) {
      return candidates[Math.floor(Math.random() * candidates.length)];
    }
    var best = null;
    var bestScore = -Infinity;
    for (var i = 0; i < candidates.length; i += 1) {
      var next = simulate(board, candidates[i], SHEEP);
      var score = scoreForSheep(next) + Math.random() * 1.5;
      if (score > bestScore) {
        bestScore = score;
        best = candidates[i];
      }
    }
    return best;
  }

  /* 狼走完后，考虑羊最好的一步防守，取最差结果 */
  function worstAfterSheepReply(source) {
    var replies = generateMoves(source, SHEEP);
    if (!replies.length) return 50000;
    var worst = Infinity;
    for (var i = 0; i < replies.length; i += 1) {
      var next = simulate(source, replies[i], SHEEP);
      var wolfMoves = generateMoves(next, WOLF);
      if (!wolfMoves.length) {
        worst = -100000;
        break;
      }
      var score = countCaptures(wolfMoves) * 320 + wolfMoves.length * 8 -
        1.5 * nearestSheepDistance(next);
      if (score < worst) worst = score;
    }
    return worst === Infinity ? 0 : worst;
  }

  function chooseWolfMove() {
    var candidates = generateMoves(board, WOLF);
    if (!candidates.length) return null;
    var best = null;
    var bestScore = -Infinity;
    for (var i = 0; i < candidates.length; i += 1) {
      var move = candidates[i];
      var next = simulate(board, move, WOLF);
      if (countPieces(next, SHEEP) === 0) return move;
      var score = (move.eaten >= 0 ? 2000 : 0) + worstAfterSheepReply(next) + Math.random() * 2;
      if (score > bestScore) {
        bestScore = score;
        best = move;
      }
    }
    return best;
  }

  /* ---------- 渲染 ---------- */
  function computeTargets() {
    legalTargets = {};
    if (selected === null) return;
    var list = generateMoves(board, turn);
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].from === selected) legalTargets[list[i].to] = list[i];
    }
  }

  function canInteract() {
    if (over || aiThinking) return false;
    return mode === 'pvp' || turn === humanSide;
  }

  function positionName(i) {
    return '第 ' + (Math.floor(i / SIZE) + 1) + ' 行第 ' + (i % SIZE + 1) + ' 列';
  }

  function render() {
    var html = '';
    var interactive = canInteract();
    var row;
    var col;
    for (row = 0; row < SIZE; row += 1) {
      for (col = 0; col < SIZE; col += 1) {
        var i = indexOf(row, col);
        var value = board[i];
        var classes = 'ws-point';
        if (value === SHEEP) classes += ' sheep';
        else if (value === WOLF) classes += ' wolf';
        if (selected === i) classes += ' selected';
        if (legalTargets[i]) classes += legalTargets[i].eaten >= 0 ? ' target capture' : ' target';
        if (lastMove && (lastMove.from === i || lastMove.to === i)) classes += ' last';
        if (interactive && (value === turn || legalTargets[i])) classes += ' can-move';
        var label = positionName(i);
        if (value === SHEEP) label += ' 羊';
        else if (value === WOLF) label += ' 狼';
        html += '<button type="button" class="' + classes + '"' +
          ' style="left:' + (col * 25) + '%;top:' + (row * 25) + '%"' +
          ' data-index="' + i + '" aria-label="' + label + '">' +
          '<span class="ws-stone"></span></button>';
      }
    }
    pointsEl.innerHTML = html;

    sheepEl.textContent = String(sheepCount);
    movesEl.textContent = String(moves);
    if (over) {
      turnEl.textContent = '游戏结束';
    } else if (aiThinking) {
      turnEl.textContent = sideName(turn) + '思考中';
    } else {
      turnEl.textContent = '轮到' + sideName(turn);
    }
  }

  function setMessage(text, cls) {
    messageEl.textContent = text;
    messageEl.className = 'ws-message' + (cls ? ' ' + cls : '');
  }

  /* ---------- 游戏流程 ---------- */
  function endGame(side, reason) {
    over = true;
    winner = side;
    aiThinking = false;
    if (aiTimer) {
      clearTimeout(aiTimer);
      aiTimer = null;
    }
    selected = null;
    legalTargets = {};
    var cls = '';
    if (mode === 'ai') cls = side === humanSide ? 'win' : 'lose';
    setMessage(sideName(side) + '获胜：' + reason + '。', cls);
    render();
  }

  function evaluateEnd() {
    if (sheepCount === 0) {
      endGame(WOLF, '全部 15 只羊都被吃光');
      return;
    }
    if (turn === WOLF) {
      if (!generateMoves(board, WOLF).length) {
        endGame(SHEEP, '三只狼都被困住，无路可走');
        return;
      }
    } else if (!generateMoves(board, SHEEP).length) {
      endGame(WOLF, '羊已无路可走');
      return;
    }
    maybeAI();
  }

  function playMove(move) {
    var side = turn;
    board[move.from] = EMPTY;
    board[move.to] = side;
    if (move.eaten >= 0) {
      board[move.eaten] = EMPTY;
      sheepCount -= 1;
    }
    lastMove = { from: move.from, to: move.to };
    moves += 1;
    selected = null;
    legalTargets = {};
    turn = otherSide(side);
    render();
    if (move.eaten >= 0) {
      setMessage('狼吃掉一只羊，还剩 ' + sheepCount + ' 只。', '');
    }
    evaluateEnd();
  }

  function maybeAI() {
    if (over || mode !== 'ai' || turn === humanSide) return;
    aiThinking = true;
    render();
    var expectedMoves = moves;
    var expectedTurn = turn;
    aiTimer = setTimeout(function () {
      aiTimer = null;
      if (over || moves !== expectedMoves || turn !== expectedTurn) {
        aiThinking = false;
        render();
        return;
      }
      var move = turn === WOLF ? chooseWolfMove() : chooseSheepMove();
      aiThinking = false;
      if (!move) {
        render();
        return;
      }
      playMove(move);
    }, 340);
  }

  function handlePoint(index) {
    if (over || aiThinking) return;
    if (mode === 'ai' && turn !== humanSide) return;

    var value = board[index];
    if (value === turn) {
      selected = selected === index ? null : index;
      computeTargets();
      render();
      return;
    }

    if (selected === null) return;
    var move = legalTargets[index];
    if (move) {
      playMove(move);
      return;
    }
    selected = null;
    computeTargets();
    render();
  }

  function resetResign() {
    resignArmed = false;
    if (resignTimer) {
      clearTimeout(resignTimer);
      resignTimer = null;
    }
    resignBtn.textContent = '认输';
  }

  function restart() {
    if (aiTimer) {
      clearTimeout(aiTimer);
      aiTimer = null;
    }
    aiThinking = false;
    over = false;
    winner = EMPTY;
    board = createInitialBoard();
    turn = SHEEP;
    moves = 0;
    sheepCount = 15;
    selected = null;
    legalTargets = {};
    lastMove = null;
    resetResign();
    var text;
    if (mode === 'pvp') {
      text = '羊先走：点击一只羊，再点击相邻空点移动。';
    } else if (humanSide === WOLF) {
      text = '你执狼，电脑执羊并先走。等电脑落子后，点击狼选择走法。';
    } else {
      text = '你执羊并先走：点击一只羊，再点击相邻空点移动。';
    }
    setMessage(text, '');
    render();
    maybeAI();
  }

  /* ---------- 事件 ---------- */
  pointsEl.addEventListener('click', function (e) {
    var target = e.target;
    while (target && target !== pointsEl && !target.classList.contains('ws-point')) {
      target = target.parentNode;
    }
    if (!target || target === pointsEl) return;
    var index = parseInt(target.getAttribute('data-index'), 10);
    if (isNaN(index)) return;
    handlePoint(index);
  });

  modeEl.addEventListener('change', function () {
    mode = modeEl.value;
    sideWrap.style.display = mode === 'ai' ? '' : 'none';
    restart();
  });

  sideEl.addEventListener('change', function () {
    humanSide = sideEl.value === 'sheep' ? SHEEP : WOLF;
    restart();
  });

  resignBtn.addEventListener('click', function () {
    if (over) return;
    if (!resignArmed) {
      resignArmed = true;
      resignBtn.textContent = '确认认输';
      resignTimer = setTimeout(resetResign, 3000);
      return;
    }
    resetResign();
    var loser = mode === 'ai' ? humanSide : turn;
    endGame(otherSide(loser), sideName(loser) + '认输');
  });

  restartBtn.addEventListener('click', restart);

  mode = modeEl.value;
  humanSide = sideEl.value === 'sheep' ? SHEEP : WOLF;
  restart();
})();
