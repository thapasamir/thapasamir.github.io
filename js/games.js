/* Desktop games: Minesweeper, Tetris, Snake.
   Each game starts the first time its window opens and pauses whenever the window is closed or loses focus.
   Keyboard input only goes to the front game window. */
(function () {
  'use strict';
  var root = document.documentElement;
  function $(id) { return document.getElementById(id); }
  function store(key, val) { try { localStorage.setItem(key, String(val)); } catch (e) {} }
  function load(key, fallback) { try { var v = localStorage.getItem(key); return v === null ? fallback : v; } catch (e) { return fallback; } }
  function css(name, fallback) {
    var v = getComputedStyle(root).getPropertyValue(name).trim();
    return v || fallback;
  }
  function palette() {
    return { ink: css('--ink', '#1f2d24'), win: css('--win', '#f6f4ec'), acc: css('--acc', '#d9703f'), tint: css('--tint', '#e9efe3'), dots: css('--dots', '#2d4a35'), muted: css('--muted', '#4f6355') };
  }
  function pad(n, len) { n = String(Math.max(0, Math.min(Math.pow(10, len) - 1, n))); while (n.length < len) n = '0' + n; return n; }
  function setupCanvas(cv, w, h) {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    return ctx;
  }
  function bodyWidth(id) { var b = $(id).querySelector('.body'); return b ? b.clientWidth : 400; }

  var games = {};

  function register(id, game) {
    games[id] = game;
    var w = $(id);
    if (!w) return;
    var started = false;
    function begin() { if (!started) { started = true; game.init(); } if (game.onOpen) game.onOpen(); }
    w.addEventListener('winopen', begin);
    w.addEventListener('winclose', function () { if (game.pause) game.pause(); });
    new MutationObserver(function () {
      if (w.hidden || !w.classList.contains('active')) { if (game.pause) game.pause(); }
    }).observe(w, { attributes: true, attributeFilter: ['class', 'hidden'] });
    window.addEventListener('resize', function () { if (started && !w.hidden && game.onOpen) game.onOpen(); });
    if (!w.hidden) begin();     /* page loaded with this window already open */
  }

  /* A clicked button keeps keyboard focus, so Space or Enter would press it again while you play.
     Let go of focus after a mouse or touch click (keyboard users who Tab to a button are unaffected). */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.game button');
    if (b && e.detail > 0) setTimeout(function () { b.blur(); }, 0);
  }, true);
  document.addEventListener('change', function (e) {
    if (e.target.closest && e.target.closest('.game select')) e.target.blur();
  }, true);
  /* a button focused in another window must not catch the Space or Enter meant for the front game */
  document.addEventListener('keydown', function (e) {
    var ae = document.activeElement;
    if ((e.key === ' ' || e.key === 'Enter') && ae && ae.tagName === 'BUTTON' && ae.closest('.game') && !ae.closest('.win.active')) ae.blur();
  }, true);

  /* keyboard goes only to the front game window */
  document.addEventListener('keydown', function (e) {
    if (e.target.closest && e.target.closest('input, select, textarea')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector('.mb[aria-expanded="true"]')) return;
    var ids = Object.keys(games);
    for (var i = 0; i < ids.length; i++) {
      var w = $(ids[i]);
      if (w && !w.hidden && w.classList.contains('active') && games[ids[i]].key) {
        if (games[ids[i]].key(e)) e.preventDefault();
        return;
      }
    }
  });

  document.addEventListener('keyup', function (e) {
    var ids = Object.keys(games);
    for (var i = 0; i < ids.length; i++) {
      var w = $(ids[i]);
      if (w && !w.hidden && w.classList.contains('active') && games[ids[i]].keyup) { games[ids[i]].keyup(e); return; }
    }
  });

  /* on-screen buttons send the same keys */
  function bindPad(winId, game) {
    var w = $(winId);
    Array.prototype.forEach.call(w.querySelectorAll('.g-pad button'), function (b) {
      b.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        game.key({ key: b.dataset.k, preventDefault: function () {} });
      });
    });
  }

  function overlay(el, title, sub, button) {
    if (!el) return;
    if (title === null) { el.hidden = true; return; }
    el.querySelector('.g-title').textContent = title;
    el.querySelector('.g-sub').textContent = sub;
    el.querySelector('.g-start').textContent = button;
    el.hidden = false;
  }


  /* ================= Sound =================
     Small synthesized effects (Web Audio). Off by default; the choice is remembered. */
  var Sound = (function () {
    var ctx = null, on = load('sound', '0') === '1', lastAt = {};
    /* each effect is a list of notes: [frequency, delay, duration, wave, volume, endFrequency] or ['n', delay, duration, volume] for noise */
    var FX = {
      dig:    [[620, 0, .035, 'square', .05]],
      flag:   [[480, 0, .04, 'square', .05], [760, .05, .05, 'square', .05]],
      boom:   [['n', 0, .5, .16], [140, 0, .45, 'sawtooth', .08, 40]],
      win:    [[523, 0, .1, 'square', .06], [659, .1, .1, 'square', .06], [784, .2, .1, 'square', .06], [1047, .3, .3, 'square', .06]],
      over:   [[400, 0, .15, 'sawtooth', .06, 300], [300, .16, .15, 'sawtooth', .06, 200], [180, .32, .35, 'sawtooth', .06, 90]],
      move:   [[260, 0, .02, 'square', .03]],
      rotate: [[520, 0, .04, 'square', .04, 700]],
      lock:   [[110, 0, .07, 'triangle', .1, 70]],
      clear:  [[520, 0, .07, 'square', .05], [660, .07, .07, 'square', .05], [880, .14, .12, 'square', .05]],
      tetris: [[523, 0, .07, 'square', .06], [659, .07, .07, 'square', .06], [784, .14, .07, 'square', .06], [1047, .21, .07, 'square', .06], [1319, .28, .25, 'square', .06]],
      eat:    [[620, 0, .05, 'square', .05], [930, .05, .07, 'square', .05]],
      die:    [['n', 0, .3, .1], [200, 0, .35, 'sawtooth', .07, 60]],
      slide:  [[200, 0, .05, 'triangle', .04, 320]],
      merge:  [[440, 0, .05, 'square', .05], [660, .05, .08, 'square', .05]],
      flip:   [[700, 0, .03, 'triangle', .06, 520]],
      match:  [[660, 0, .08, 'square', .05], [990, .09, .14, 'square', .05]],
      miss:   [[220, 0, .12, 'triangle', .07, 160]],
      flap:   [[380, 0, .09, 'square', .045, 640]],
      point:  [[880, 0, .06, 'square', .05], [1320, .06, .12, 'square', .05]],
      hit:    [['n', 0, .18, .12], [150, 0, .2, 'sawtooth', .07, 60]],
      hit1:   [[480, 0, .05, 'square', .06]],
      wall:   [[260, 0, .04, 'square', .05]],
      score:  [[392, 0, .08, 'square', .05], [587, .09, .14, 'square', .05]],
      lose:   [[330, 0, .12, 'sawtooth', .05, 250], [200, .13, .22, 'sawtooth', .05, 120]],
      x:      [[520, 0, .06, 'square', .05]],
      o:      [[360, 0, .06, 'triangle', .07]],
      draw:   [[330, 0, .1, 'triangle', .06], [330, .12, .14, 'triangle', .06]]
    };
    function ensure() {
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { ctx = new AC(); } catch (e) { return null; }
      }
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
      return ctx;
    }
    function tone(c, t0, f, dur, wave, vol, f2) {
      var o = c.createOscillator(), g = c.createGain();
      o.type = wave || 'square';
      o.frequency.setValueAtTime(f, t0);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(c.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    }
    function noise(c, t0, dur, vol) {
      var len = Math.max(1, Math.floor(c.sampleRate * dur)), buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      var src = c.createBufferSource(), g = c.createGain();
      src.buffer = buf; g.gain.setValueAtTime(vol, t0);
      src.connect(g); g.connect(c.destination); src.start(t0);
    }
    function play(name) {
      if (!on || !FX[name]) return;
      var now = Date.now();
      if (lastAt[name] && now - lastAt[name] < 25) return;      /* never machine-gun the same effect */
      lastAt[name] = now;
      var c = ensure();
      if (!c) return;
      var t = c.currentTime;
      FX[name].forEach(function (n) {
        if (n[0] === 'n') noise(c, t + n[1], n[2], n[3]);
        else tone(c, t + n[1], n[0], n[2], n[3], n[4], n[5]);
      });
    }
    function paintButtons() {
      Array.prototype.forEach.call(document.querySelectorAll('.snd'), function (b) {
        b.textContent = 'Sound: ' + (on ? 'on' : 'off');
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    function set(v) {
      on = !!v; store('sound', on ? '1' : '0'); paintButtons();
      if (on) { ensure(); play('flag'); }
    }
    function addButtons() {
      Array.prototype.forEach.call(document.querySelectorAll('.game'), function (g) {
        if (g.querySelector('.snd')) return;
        var host = g.querySelector('.g-bar, .g-opts, .tt-side');
        if (!host) return;
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'g-btn snd';
        b.addEventListener('click', function () { set(!on); });
        host.appendChild(b);
      });
      paintButtons();
    }
    document.addEventListener('togglesound', function () { set(!on); });
    return { play: play, set: set, enabled: function () { return on; }, addButtons: addButtons, state: function () { return ctx ? ctx.state : 'none'; } };
  })();
  function sfx(name) { Sound.play(name); }

  /* ================= Minesweeper ================= */
  var ms = (function () {
    var LEVELS = { 9: { n: 9, mines: 10 }, 16: { n: 16, mines: 40 } };
    var rows = 9, cols = 9, mines = 10;
    var cells = [], nodes = [], state = 'ready', flags = 0, opened = 0, secs = 0, timer = null, flagMode = false;
    var board, face, minesEl, timeEl, levelEl, flagBtn, bestEl, lpTimer = null, lpFired = false;

    function idx(r, c) { return r * cols + c; }
    function neighbors(i) {
      var r = Math.floor(i / cols), c = i % cols, out = [];
      for (var dr = -1; dr <= 1; dr++) for (var dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        var rr = r + dr, cc = c + dc;
        if (rr >= 0 && rr < rows && cc >= 0 && cc < cols) out.push(idx(rr, cc));
      }
      return out;
    }
    function bestKey() { return 'ms-best-' + cols; }
    function showBest() {
      var b = load(bestKey(), '');
      bestEl.textContent = b ? 'Best: ' + b + 's' : '';
    }
    function counters() {
      minesEl.textContent = pad(mines - flags, 3);
      timeEl.textContent = pad(secs, 3);
    }
    function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
    function startTimer() {
      if (timer || state !== 'play') return;
      timer = setInterval(function () { secs++; counters(); }, 1000);
    }
    function paint(i) {
      var c = cells[i], n = nodes[i];
      var cls = 'ms-cell';
      var text = '';
      if (c.r) {
        cls += ' open';
        if (c.m) cls += c.boom ? ' mine boom' : ' mine';
        else if (c.n) { cls += ' n' + c.n; text = c.n; }
      } else if (c.f) {
        cls += c.wrong ? ' flag wrong' : ' flag';
      } else if (c.m && state === 'lost') {
        cls += ' open mine';
      }
      n.className = cls;
      n.textContent = text;
      n.setAttribute('aria-label', c.r ? (c.m ? 'mine' : (c.n ? c.n + ' nearby' : 'empty')) : (c.f ? 'flag' : 'hidden'));
    }
    function fit() {
      var avail = bodyWidth('minesweeper') - 12;
      var size = Math.max(18, Math.min(28, Math.floor(avail / cols)));
      board.style.setProperty('--cell', size + 'px');
    }
    function build() {
      board.innerHTML = '';
      board.style.gridTemplateColumns = 'repeat(' + cols + ', var(--cell))';
      nodes = [];
      for (var i = 0; i < rows * cols; i++) {
        var b = document.createElement('button');
        b.type = 'button'; b.dataset.i = i; b.setAttribute('role', 'gridcell');
        board.appendChild(b); nodes.push(b);
      }
    }
    function newGame() {
      stopTimer();
      var L = LEVELS[levelEl.value] || LEVELS[9];
      rows = cols = L.n; mines = L.mines;
      cells = [];
      for (var i = 0; i < rows * cols; i++) cells.push({ m: false, n: 0, r: false, f: false });
      state = 'ready'; flags = 0; opened = 0; secs = 0;
      face.textContent = ':)';
      build(); fit();
      for (var j = 0; j < cells.length; j++) paint(j);
      counters(); showBest();
    }
    function placeMines(safe) {
      var banned = {}; banned[safe] = true;
      neighbors(safe).forEach(function (k) { banned[k] = true; });
      var placed = 0;
      while (placed < mines) {
        var k = Math.floor(Math.random() * cells.length);
        if (banned[k] || cells[k].m) continue;
        cells[k].m = true; placed++;
      }
      for (var i = 0; i < cells.length; i++) {
        if (cells[i].m) continue;
        cells[i].n = neighbors(i).filter(function (q) { return cells[q].m; }).length;
      }
    }
    function flood(start) {
      var stack = [start];
      while (stack.length) {
        var i = stack.pop(), c = cells[i];
        if (c.r || c.f) continue;
        c.r = true; opened++; paint(i);
        if (c.n === 0) neighbors(i).forEach(function (q) { if (!cells[q].r) stack.push(q); });
      }
    }
    function lose(i) {
      state = 'lost'; stopTimer(); sfx('boom');
      cells[i].boom = true;
      for (var k = 0; k < cells.length; k++) {
        var c = cells[k];
        if (c.m && !c.f) c.r = true;
        if (c.f && !c.m) c.wrong = true;
        paint(k);
      }
      face.textContent = ':(';
    }
    function win() {
      state = 'won'; stopTimer(); sfx('win');
      for (var k = 0; k < cells.length; k++) if (cells[k].m && !cells[k].f) { cells[k].f = true; paint(k); }
      flags = mines; counters();
      face.textContent = 'B)';
      var best = parseInt(load(bestKey(), ''), 10);
      if (!best || secs < best) { store(bestKey(), secs); }
      showBest();
    }
    function reveal(i) {
      if (state === 'won' || state === 'lost') return;
      var c = cells[i];
      if (c.r || c.f) return;
      if (state === 'ready') { placeMines(i); state = 'play'; }
      startTimer();
      if (c.m) { lose(i); return; }
      flood(i); sfx('dig');
      if (opened === rows * cols - mines) win();
    }
    function flag(i) {
      if (state === 'won' || state === 'lost') return;
      var c = cells[i];
      if (c.r) return;
      c.f = !c.f; flags += c.f ? 1 : -1;
      paint(i); counters(); sfx('flag');
    }
    function chord(i) {
      var c = cells[i];
      if (!c.r || !c.n || state !== 'play') return;
      var ns = neighbors(i);
      var fl = ns.filter(function (q) { return cells[q].f; }).length;
      if (fl !== c.n) return;
      ns.forEach(function (q) { if (state === 'play') reveal(q); });
    }
    function act(i) {
      if (flagMode) { flag(i); return; }
      if (cells[i].r) chord(i); else reveal(i);
    }
    return {
      init: function () {
        board = $('ms-board'); face = $('ms-face'); minesEl = $('ms-mines'); timeEl = $('ms-time');
        levelEl = $('ms-level'); flagBtn = $('ms-flag'); bestEl = $('ms-best');
        levelEl.addEventListener('change', newGame);
        face.addEventListener('click', newGame);
        flagBtn.addEventListener('click', function () {
          flagMode = !flagMode;
          flagBtn.setAttribute('aria-pressed', flagMode ? 'true' : 'false');
        });
        board.addEventListener('click', function (e) {
          var b = e.target.closest('.ms-cell'); if (!b) return;
          if (lpFired) { lpFired = false; return; }
          act(+b.dataset.i);
        });
        board.addEventListener('contextmenu', function (e) {
          e.preventDefault();
          var b = e.target.closest('.ms-cell'); if (b) flag(+b.dataset.i);
        });
        board.addEventListener('pointerdown', function (e) {
          if (e.pointerType === 'mouse') return;
          var b = e.target.closest('.ms-cell'); if (!b) return;
          lpFired = false;
          lpTimer = setTimeout(function () { lpFired = true; flag(+b.dataset.i); if (navigator.vibrate) navigator.vibrate(15); }, 450);
        });
        ['pointerup', 'pointerleave', 'pointercancel', 'pointermove'].forEach(function (t) {
          board.addEventListener(t, function () { clearTimeout(lpTimer); });
        });
        newGame();
      },
      onOpen: function () { if (board) fit(); },
      pause: function () { stopTimer(); },
      state: function () { return { state: state, rows: rows, cols: cols, mines: mines, flags: flags, opened: opened, secs: secs }; },
      cells: function () { return cells; },
      reveal: function (i) { reveal(i); }, flag: function (i) { flag(i); }, newGame: function () { newGame(); }
    };
  })();

  /* ================= Tetris ================= */
  var tt = (function () {
    var W = 10, H = 20, cell = 24;
    var SHAPES = {
      I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
      O: [[1, 1], [1, 1]],
      T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
      S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
      Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
      J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
      L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]]
    };
    var COLORS = { I: '#5aa0b8', O: '#e0b84a', T: '#8b5fb0', S: '#4f9d5d', Z: '#c9503c', J: '#3f6fb5', L: '#d9703f' };
    var cv, ctx, nextCv, nextCtx, ov, P;
    var board, cur, nextType, bag, score, lines, level, state, acc, last, raf, overAt = 0;

    function emptyBoard() { var b = []; for (var y = 0; y < H; y++) { b.push(new Array(W).fill(null)); } return b; }
    function pull() {
      if (!bag.length) {
        bag = Object.keys(SHAPES);
        for (var i = bag.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = bag[i]; bag[i] = bag[j]; bag[j] = t; }
      }
      return bag.pop();
    }
    function rotateM(m, dir) {
      var n = m.length, r = [];
      for (var y = 0; y < n; y++) { r.push(new Array(n).fill(0)); }
      for (y = 0; y < n; y++) for (var x = 0; x < n; x++) {
        if (dir > 0) r[y][x] = m[n - 1 - x][y]; else r[y][x] = m[x][n - 1 - y];
      }
      return r;
    }
    function collide(shape, px, py) {
      for (var y = 0; y < shape.length; y++) for (var x = 0; x < shape.length; x++) {
        if (!shape[y][x]) continue;
        var bx = px + x, by = py + y;
        if (bx < 0 || bx >= W || by >= H) return true;
        if (by >= 0 && board[by][bx]) return true;
      }
      return false;
    }
    function speed() { return Math.max(90, 800 - (level - 1) * 65); }
    function spawn() {
      var type = nextType || pull();
      nextType = pull();
      var shape = SHAPES[type].map(function (r) { return r.slice(); });
      cur = { type: type, shape: shape, x: Math.floor((W - shape.length) / 2), y: type === 'I' ? -1 : 0 };
      if (collide(cur.shape, cur.x, cur.y)) { over(); return false; }
      drawNext();
      return true;
    }
    function move(dx, dy) {
      if (!cur || collide(cur.shape, cur.x + dx, cur.y + dy)) return false;
      cur.x += dx; cur.y += dy; return true;
    }
    function rotate(dir) {
      if (!cur || cur.type === 'O') return;
      var r = rotateM(cur.shape, dir);
      var kicks = [0, -1, 1, -2, 2];
      for (var i = 0; i < kicks.length; i++) {
        if (!collide(r, cur.x + kicks[i], cur.y)) { cur.shape = r; cur.x += kicks[i]; return; }
        if (!collide(r, cur.x + kicks[i], cur.y - 1)) { cur.shape = r; cur.x += kicks[i]; cur.y -= 1; return; }
      }
    }
    function lock() {
      sfx('lock');
      for (var y = 0; y < cur.shape.length; y++) for (var x = 0; x < cur.shape.length; x++) {
        if (cur.shape[y][x] && cur.y + y >= 0) board[cur.y + y][cur.x + x] = cur.type;
      }
      var cleared = 0;
      for (y = H - 1; y >= 0; y--) {
        if (board[y].every(function (c) { return c; })) {
          board.splice(y, 1); board.unshift(new Array(W).fill(null)); cleared++; y++;
        }
      }
      if (cleared) {
        sfx(cleared >= 4 ? 'tetris' : 'clear');
        score += [0, 100, 300, 500, 800][cleared] * level;
        lines += cleared;
        level = Math.floor(lines / 10) + 1;
      }
      stats();
      spawn();
    }
    function hardDrop() { var d = 0; while (move(0, 1)) d++; score += d * 2; lock(); }
    function ghostY() { var y = cur.y; while (!collide(cur.shape, cur.x, y + 1)) y++; return y; }
    function stats() {
      $('tt-score').textContent = score; $('tt-lines').textContent = lines; $('tt-level').textContent = level;
    }
    function showBest() { $('tt-best').textContent = load('tt-best', '0'); }

    function block(c, x, y, size, color, alpha) {
      c.globalAlpha = alpha === undefined ? 1 : alpha;
      c.fillStyle = color; c.fillRect(x, y, size, size);
      c.globalAlpha = 1;
      c.strokeStyle = P.ink; c.lineWidth = 2; c.strokeRect(x + 1, y + 1, size - 2, size - 2);
      if (alpha === undefined) { c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(x + 3, y + 3, size - 8, 3); }
    }
    function draw() {
      ctx.fillStyle = P.tint; ctx.fillRect(0, 0, W * cell, H * cell);
      ctx.strokeStyle = 'rgba(31,45,36,.08)'; ctx.lineWidth = 1;
      for (var x = 1; x < W; x++) { ctx.beginPath(); ctx.moveTo(x * cell + .5, 0); ctx.lineTo(x * cell + .5, H * cell); ctx.stroke(); }
      for (var y = 1; y < H; y++) { ctx.beginPath(); ctx.moveTo(0, y * cell + .5); ctx.lineTo(W * cell, y * cell + .5); ctx.stroke(); }
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) if (board[y][x]) block(ctx, x * cell, y * cell, cell, COLORS[board[y][x]]);
      if (cur && state !== 'over') {
        var gy = ghostY();
        for (y = 0; y < cur.shape.length; y++) for (x = 0; x < cur.shape.length; x++) {
          if (!cur.shape[y][x]) continue;
          if (gy + y >= 0) { ctx.globalAlpha = .35; ctx.fillStyle = COLORS[cur.type]; ctx.fillRect((cur.x + x) * cell + 2, (gy + y) * cell + 2, cell - 4, cell - 4); ctx.globalAlpha = 1; }
        }
        for (y = 0; y < cur.shape.length; y++) for (x = 0; x < cur.shape.length; x++) {
          if (cur.shape[y][x] && cur.y + y >= 0) block(ctx, (cur.x + x) * cell, (cur.y + y) * cell, cell, COLORS[cur.type]);
        }
      }
    }
    function drawNext() {
      nextCtx.fillStyle = P.tint; nextCtx.fillRect(0, 0, 96, 96);
      if (!nextType) return;
      var s = SHAPES[nextType], n = s.length, size = 20;
      var minX = 9, maxX = 0, minY = 9, maxY = 0;
      for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (s[y][x]) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
      var w = (maxX - minX + 1) * size, h = (maxY - minY + 1) * size;
      var ox = (96 - w) / 2, oy = (96 - h) / 2;
      for (y = minY; y <= maxY; y++) for (x = minX; x <= maxX; x++) if (s[y][x]) block(nextCtx, ox + (x - minX) * size, oy + (y - minY) * size, size, COLORS[nextType]);
    }
    function loop(ts) {
      if (state !== 'play') { raf = 0; return; }
      acc += ts - last; last = ts;
      var iv = speed();
      while (acc >= iv && state === 'play') {
        acc -= iv;
        if (!move(0, 1)) lock();
      }
      draw();
      raf = requestAnimationFrame(loop);
    }
    function run() {
      if (state === 'play') return;
      state = 'play'; overlay(ov, null);
      last = performance.now(); acc = 0;
      if (!raf) raf = requestAnimationFrame(loop);
      $('tt-pause').textContent = 'Pause';
    }
    function pause() {
      if (state !== 'play') return;
      state = 'paused';
      overlay(ov, 'Paused', 'Press P or tap Resume', 'Resume');
      $('tt-pause').textContent = 'Resume';
      draw();
    }
    function over() {
      state = 'over'; overAt = Date.now(); sfx('over');
      var best = parseInt(load('tt-best', '0'), 10) || 0;
      if (score > best) { store('tt-best', score); showBest(); }
      overlay(ov, 'Game over', 'Score ' + score + ' · ' + lines + ' lines', 'Play again');
      draw();
    }
    function newGame() {
      board = emptyBoard(); bag = []; nextType = null; score = 0; lines = 0; level = 1; state = 'ready';
      stats(); showBest(); spawn(); draw();
      overlay(ov, 'Tetris', 'Press Space or tap Start', 'Start');
      $('tt-pause').textContent = 'Pause';
    }
    function layout() {
      var availH = Math.floor((window.innerHeight - 330) / H);
      var bw = bodyWidth('tetris');
      var narrow = bw < 340;
      var availW = Math.floor((narrow ? bw - 24 : bw - 150) / W);
      cell = Math.max(14, Math.min(26, availH, availW));
      ctx = setupCanvas(cv, W * cell, H * cell);
      nextCtx = setupCanvas(nextCv, 96, 96);
      P = palette();
      if (board) { draw(); drawNext(); }
    }
    function startOrResume() {
      if (state === 'over') newGame();
      if (state === 'ready' || state === 'paused') run();
    }
    return {
      init: function () {
        cv = $('tt-canvas'); nextCv = $('tt-next'); ov = $('tt-overlay');
        P = palette(); layout();
        ov.querySelector('.g-start').addEventListener('click', startOrResume);
        $('tt-pause').addEventListener('click', function () { if (state === 'play') pause(); else startOrResume(); });
        $('tt-new').addEventListener('click', function () { newGame(); });
        newGame();
        bindPad('tetris', tt);
      },
      onOpen: function () { if (cv) layout(); },
      pause: pause,
      key: function (e) {
        var k = e.key;
        if (k === 'p' || k === 'P') { if (state === 'play') pause(); else if (state !== 'over' || Date.now() - overAt > 700) startOrResume(); return true; }
        if (state === 'over') { if (k === ' ' || k === 'Enter') { if (Date.now() - overAt > 700) startOrResume(); return true; } return false; }
        if (state === 'ready' || state === 'paused') {
          if (k === ' ' || k === 'Enter') { startOrResume(); return true; }
          return false;
        }
        if (state !== 'play') return false;
        if (k === 'ArrowLeft') { if (move(-1, 0)) sfx('move'); }
        else if (k === 'ArrowRight') { if (move(1, 0)) sfx('move'); }
        else if (k === 'ArrowDown') { if (move(0, 1)) score += 1; else lock(); acc = 0; stats(); }
        else if (k === 'ArrowUp' || k === 'x' || k === 'X') { rotate(1); sfx('rotate'); }
        else if (k === 'z' || k === 'Z') { rotate(-1); sfx('rotate'); }
        else if (k === ' ') { hardDrop(); }
        else return false;
        draw();
        return true;
      },
      state: function () { return { state: state, score: score, lines: lines, level: level, cell: cell, cur: cur && { type: cur.type, x: cur.x, y: cur.y } }; },
      /* test hook: rows is 20 strings of 10 chars ('.' = empty, a piece letter = filled) */
      testSetup: function (rows, type, x, y, rot) {
        board = rows.map(function (r) { return r.split('').map(function (ch) { return ch === '.' ? null : ch; }); });
        var shape = SHAPES[type].map(function (r) { return r.slice(); });
        for (var i = 0; i < (rot || 0); i++) shape = rotateM(shape, 1);
        cur = { type: type, shape: shape, x: x, y: y };
        draw();
      }
    };
  })();

  /* ================= Snake ================= */
  var sn = (function () {
    var N = 20, cell = 20;
    var cv, ctx, ov, P;
    var snake, dir, queue, food, score, state, timer, overAt = 0;

    function interval() { return Math.max(55, 130 - score * 3); }
    function place() {
      var free = [];
      for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
        if (!snake.some(function (s) { return s.x === x && s.y === y; })) free.push({ x: x, y: y });
      }
      food = free.length ? free[Math.floor(Math.random() * free.length)] : null;
    }
    function showScore() {
      $('sn-score').textContent = score;
      $('sn-best').textContent = load('sn-best', '0');
    }
    function draw() {
      ctx.fillStyle = P.tint; ctx.fillRect(0, 0, N * cell, N * cell);
      ctx.fillStyle = 'rgba(31,45,36,.05)';
      for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) if ((x + y) % 2) ctx.fillRect(x * cell, y * cell, cell, cell);
      if (food) {
        ctx.fillStyle = P.acc; ctx.fillRect(food.x * cell + 3, food.y * cell + 4, cell - 6, cell - 7);
        ctx.fillStyle = P.ink; ctx.fillRect(food.x * cell + Math.floor(cell / 2) - 1, food.y * cell + 1, 2, 4);
        ctx.strokeStyle = P.ink; ctx.lineWidth = 2; ctx.strokeRect(food.x * cell + 4, food.y * cell + 5, cell - 8, cell - 9);
      }
      for (var i = snake.length - 1; i >= 0; i--) {
        var s = snake[i];
        ctx.fillStyle = i === 0 ? P.acc : P.ink;
        ctx.fillRect(s.x * cell + 1, s.y * cell + 1, cell - 2, cell - 2);
        if (i === 0) {
          ctx.strokeStyle = P.ink; ctx.lineWidth = 2; ctx.strokeRect(s.x * cell + 2, s.y * cell + 2, cell - 4, cell - 4);
          ctx.fillStyle = P.win;
          var ex = dir.x === 0 ? 5 : (dir.x > 0 ? cell - 8 : 4), ey = dir.y === 0 ? 5 : (dir.y > 0 ? cell - 8 : 4);
          ctx.fillRect(s.x * cell + ex, s.y * cell + ey, 3, 3);
        }
      }
    }
    function schedule() { clearTimeout(timer); timer = setTimeout(tick, interval()); }
    function tick() {
      if (state !== 'play') return;
      if (queue.length) dir = queue.shift();
      var head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
      var eating = food && head.x === food.x && head.y === food.y;
      var body = eating ? snake : snake.slice(0, -1);
      if (head.x < 0 || head.y < 0 || head.x >= N || head.y >= N || body.some(function (s) { return s.x === head.x && s.y === head.y; })) { over(); return; }
      snake.unshift(head);
      if (eating) { score++; showScore(); place(); sfx('eat'); } else snake.pop();
      draw();
      schedule();
    }
    function run() {
      if (state === 'play') return;
      state = 'play'; overlay(ov, null);
      $('sn-pause').textContent = 'Pause';
      schedule();
    }
    function pause() {
      if (state !== 'play') return;
      state = 'paused'; clearTimeout(timer);
      overlay(ov, 'Paused', 'Press P or tap Resume', 'Resume');
      $('sn-pause').textContent = 'Resume';
    }
    function over() {
      state = 'over'; clearTimeout(timer); overAt = Date.now(); sfx('die');
      var best = parseInt(load('sn-best', '0'), 10) || 0;
      if (score > best) store('sn-best', score);
      showScore(); draw();
      overlay(ov, 'Game over', 'Score ' + score, 'Play again');
    }
    function newGame() {
      clearTimeout(timer);
      var m = Math.floor(N / 2);
      snake = [{ x: m, y: m }, { x: m - 1, y: m }, { x: m - 2, y: m }];
      dir = { x: 1, y: 0 }; queue = []; score = 0; state = 'ready';
      place(); showScore(); draw();
      overlay(ov, 'Snake', 'Press an arrow key or tap Start', 'Start');
      $('sn-pause').textContent = 'Pause';
    }
    function layout() {
      var bw = bodyWidth('snake') - 8;
      var availH = window.innerHeight - 330;
      cell = Math.max(12, Math.min(24, Math.floor(Math.min(bw, availH) / N)));
      ctx = setupCanvas(cv, N * cell, N * cell);
      P = palette();
      if (snake) draw();
    }
    function turn(nx, ny) {
      var last = queue.length ? queue[queue.length - 1] : dir;
      if (nx === -last.x && ny === -last.y) return;       /* no U-turns */
      if (nx === last.x && ny === last.y) return;
      if (queue.length < 3) queue.push({ x: nx, y: ny });
    }
    function startOrResume() {
      if (state === 'over') newGame();
      if (state === 'ready' || state === 'paused') run();
    }
    return {
      init: function () {
        cv = $('sn-canvas'); ov = $('sn-overlay'); P = palette(); layout();
        ov.querySelector('.g-start').addEventListener('click', startOrResume);
        $('sn-pause').addEventListener('click', function () { if (state === 'play') pause(); else startOrResume(); });
        $('sn-new').addEventListener('click', function () { newGame(); });
        var sx, sy;
        cv.addEventListener('pointerdown', function (e) { sx = e.clientX; sy = e.clientY; });
        cv.addEventListener('pointerup', function (e) {
          if (sx === undefined) return;
          var dx = e.clientX - sx, dy = e.clientY - sy;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
          sn.key({ key: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : (dy > 0 ? 'ArrowDown' : 'ArrowUp') });
          sx = undefined;
        });
        newGame();
        bindPad('snake', sn);
      },
      onOpen: function () { if (cv) layout(); },
      pause: pause,
      key: function (e) {
        var k = e.key, map = {
          ArrowUp: [0, -1], w: [0, -1], W: [0, -1], ArrowDown: [0, 1], s: [0, 1], S: [0, 1],
          ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0], ArrowRight: [1, 0], d: [1, 0], D: [1, 0]
        };
        if (k === 'p' || k === 'P') { if (state === 'play') pause(); else startOrResume(); return true; }
        if (map[k]) {
          if (state === 'over') return true;
          if (state === 'paused') run();
          if (state === 'ready') {
            if (map[k][0] === -1) return true;          /* the snake starts moving right */
            run();
          }
          turn(map[k][0], map[k][1]);
          return true;
        }
        if (k === ' ' || k === 'Enter') {
          if (state === 'over' && Date.now() - overAt < 700) return true;
          if (state === 'play') pause(); else startOrResume();
          return true;
        }
        return false;
      },
      state: function () { return { state: state, score: score, len: snake && snake.length, head: snake && snake[0], dir: dir }; },
      setFood: function (x, y) { food = { x: x, y: y }; },
      /* test hook */
      setSnake: function (cells, d) {
        snake = cells.map(function (c) { return { x: c[0], y: c[1] }; });
        dir = { x: d[0], y: d[1] }; queue = []; draw();
      }
    };
  })();

  /* ================= 2048 ================= */
  var g2 = (function () {
    var N = 4, gap = 8, size = 320, tile = 72;
    var boardEl, scoreEl, bestEl, ov, tiles = [], grid, score = 0, over = false, won = false, cont = false, busy = false;

    function emptyGrid() { var g = []; for (var r = 0; r < N; r++) g.push([null, null, null, null]); return g; }
    function pos(r, c) { return { x: gap + c * (tile + gap), y: gap + r * (tile + gap) }; }
    function place(t) {
      var p = pos(t.r, t.c);
      t.el.style.width = t.el.style.height = tile + 'px';
      t.el.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px)';
    }
    function layout() {
      size = Math.max(240, Math.min(380, bodyWidth('g2048') - 24));
      gap = Math.max(6, Math.round(size / 36));
      tile = (size - gap * 5) / 4;
      boardEl.style.width = boardEl.style.height = size + 'px';
      boardEl.style.setProperty('--tile', tile + 'px');
      Array.prototype.forEach.call(boardEl.querySelectorAll('.c2'), function (el, i) {
        var p = pos(Math.floor(i / 4), i % 4);
        el.style.width = el.style.height = tile + 'px';
        el.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px)';
      });
      tiles.forEach(place);
    }
    function cls(v, pop) { return 't2 v' + (v > 2048 ? 'big' : v) + (pop ? ' pop' : ''); }
    function mk(v, r, c, pop) {
      var el = document.createElement('div');
      el.className = cls(v, pop); el.textContent = v;
      boardEl.appendChild(el);
      var t = { v: v, r: r, c: c, el: el, merged: false };
      tiles.push(t); grid[r][c] = t; place(t);
      return t;
    }
    function spawn() {
      var free = [];
      for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) if (!grid[r][c]) free.push([r, c]);
      if (!free.length) return;
      var f = free[Math.floor(Math.random() * free.length)];
      mk(Math.random() < 0.9 ? 2 : 4, f[0], f[1], true);
    }
    function canMove() {
      for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) {
        var t = grid[r][c];
        if (!t) return true;
        if (c + 1 < N && grid[r][c + 1] && grid[r][c + 1].v === t.v) return true;
        if (r + 1 < N && grid[r + 1][c] && grid[r + 1][c].v === t.v) return true;
      }
      return false;
    }
    function showScore() {
      scoreEl.textContent = score;
      var best = parseInt(load('g2048-best', '0'), 10) || 0;
      if (score > best) { best = score; store('g2048-best', best); }
      bestEl.textContent = best;
    }
    function clear() { tiles.forEach(function (t) { if (t.el.parentNode) t.el.parentNode.removeChild(t.el); }); tiles = []; grid = emptyGrid(); }
    function newGame() {
      clear(); score = 0; over = false; won = false; cont = false; busy = false;
      spawn(); spawn(); showScore(); overlay(ov, null);
    }
    function settle(removed) {
      if (removed.length) sfx('merge');
      removed.forEach(function (t) { if (t.el.parentNode) t.el.parentNode.removeChild(t.el); });
      tiles = tiles.filter(function (t) { return removed.indexOf(t) < 0; });
      tiles.forEach(function (t) {
        if (t.merged) { t.merged = false; t.el.textContent = t.v; t.el.className = cls(t.v, true); }
      });
      spawn(); showScore(); busy = false;
      if (won && !cont) { sfx('win'); ov.querySelector('.g-title').textContent = '2048!'; ov.querySelector('.g-sub').textContent = 'You made it. Keep going?'; ov.querySelector('.g-start').textContent = 'Keep going'; ov.hidden = false; }
      else if (!canMove()) {
        over = true; sfx('over');
        overlay(ov, 'Game over', 'Score ' + score, 'Play again');
      }
    }
    function move(dir) {          /* 0 up, 1 right, 2 down, 3 left */
      if (over || busy || (won && !cont && !ov.hidden)) return false;
      var vec = [[-1, 0], [0, 1], [1, 0], [0, -1]][dir];
      var rs = [0, 1, 2, 3], cs = [0, 1, 2, 3];
      if (dir === 2) rs.reverse();
      if (dir === 1) cs.reverse();
      var moved = false, removed = [];
      rs.forEach(function (r) {
        cs.forEach(function (c) {
          var t = grid[r][c];
          if (!t) return;
          var nr = r, nc = c, absorbed = false;
          for (;;) {
            var tr = nr + vec[0], tc = nc + vec[1];
            if (tr < 0 || tr >= N || tc < 0 || tc >= N) break;
            var o = grid[tr][tc];
            if (!o) { nr = tr; nc = tc; continue; }
            if (o.v === t.v && !o.merged) {
              grid[r][c] = null; t.r = tr; t.c = tc; place(t);
              o.v *= 2; o.merged = true; removed.push(t); score += o.v; absorbed = true; moved = true;
              if (o.v === 2048 && !won) won = true;
            }
            break;
          }
          if (!absorbed && (nr !== r || nc !== c)) {
            grid[r][c] = null; grid[nr][nc] = t; t.r = nr; t.c = nc; place(t); moved = true;
          }
        });
      });
      if (!moved) return false;
      busy = true; sfx('slide');
      setTimeout(function () { settle(removed); }, 140);
      return true;
    }
    return {
      init: function () {
        boardEl = $('g2-board'); scoreEl = $('g2-score'); bestEl = $('g2-best'); ov = $('g2-overlay');
        grid = emptyGrid(); layout();
        $('g2-new').addEventListener('click', newGame);
        ov.querySelector('.g-start').addEventListener('click', function () {
          if (won && !cont && !over) { cont = true; ov.hidden = true; } else newGame();
        });
        var sx, sy;
        boardEl.addEventListener('pointerdown', function (e) { sx = e.clientX; sy = e.clientY; });
        boardEl.addEventListener('pointerup', function (e) {
          if (sx === undefined) return;
          var dx = e.clientX - sx, dy = e.clientY - sy;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
          move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0));
          sx = undefined;
        });
        newGame();
      },
      onOpen: function () { if (boardEl) layout(); },
      pause: function () {},
      key: function (e) {
        var m = { ArrowUp: 0, w: 0, W: 0, ArrowRight: 1, d: 1, D: 1, ArrowDown: 2, s: 2, S: 2, ArrowLeft: 3, a: 3, A: 3 };
        if (m[e.key] === undefined) return false;
        move(m[e.key]);
        return true;
      },
      state: function () {
        return { score: score, over: over, won: won, busy: busy, tiles: tiles.map(function (t) { return t.v + '@' + t.r + ',' + t.c; }) };
      },
      setBoard: function (m) {
        clear();
        for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) if (m[r][c]) mk(m[r][c], r, c, false);
        over = false; won = false; cont = false; busy = false; overlay(ov, null);
      },
      move: move
    };
  })();

  /* ================= Memory match ================= */
  var mem = (function () {
    var ICONS = ['disk', 'folder', 'chip', 'doc', 'mail', 'term', 'bomb', 'snake'];
    var boardEl, movesEl, timeEl, bestEl, msgEl;
    var cards = [], nodes = [], first = null, lock = false, moves = 0, pairs = 0, secs = 0, timer = null, over = false;

    function shuffle(a) {
      for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
      return a;
    }
    function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
    function startTimer() { if (!timer && !over) timer = setInterval(function () { secs++; timeEl.textContent = secs; }, 1000); }
    function showBest() { var b = load('mem-best', ''); bestEl.textContent = b ? b : '-'; }
    function paint(i) {
      var c = cards[i], n = nodes[i];
      n.classList.toggle('up', c.up || c.done);
      n.classList.toggle('done', c.done);
      n.setAttribute('aria-label', c.up || c.done ? 'card: ' + c.k : 'hidden card');
    }
    function fit() {
      var avail = bodyWidth('memory') - 24;
      var size = Math.max(56, Math.min(92, Math.floor((avail - 24) / 4)));
      boardEl.style.setProperty('--card', size + 'px');
    }
    function build() {
      boardEl.innerHTML = ''; nodes = [];
      cards.forEach(function (c, i) {
        var b = document.createElement('button');
        b.type = 'button'; b.dataset.i = i; b.className = 'mem-card'; b.setAttribute('role', 'gridcell');
        b.innerHTML = '<span class="mem-in"><span class="mem-front"></span><span class="mem-back"><svg aria-hidden="true"><use href="#i-' + c.k + '"/></svg></span></span>';
        boardEl.appendChild(b); nodes.push(b); paint(i);
      });
    }
    function newGame() {
      stopTimer();
      cards = shuffle(ICONS.concat(ICONS)).map(function (k) { return { k: k, up: false, done: false }; });
      first = null; lock = false; moves = 0; pairs = 0; secs = 0; over = false;
      movesEl.textContent = 0; timeEl.textContent = 0; msgEl.textContent = 'Find all 8 pairs.';
      build(); fit(); showBest();
    }
    function flip(i) {
      var c = cards[i];
      if (lock || over || c.up || c.done) return;
      c.up = true; paint(i); startTimer(); sfx('flip');
      if (first === null) { first = i; return; }
      moves++; movesEl.textContent = moves;
      var a = first; first = null;
      if (cards[a].k === c.k) {
        cards[a].done = c.done = true; paint(a); paint(i); pairs++; sfx('match');
        if (pairs === ICONS.length) {
          over = true; stopTimer(); setTimeout(function () { sfx('win'); }, 250);
          var best = parseInt(load('mem-best', ''), 10);
          var improved = !best || moves < best;
          if (improved) store('mem-best', moves);
          showBest();
          msgEl.textContent = 'All pairs found in ' + moves + ' moves and ' + secs + 's.' + (improved ? ' New best!' : '');
        }
      } else {
        lock = true; sfx('miss');
        setTimeout(function () { cards[a].up = false; c.up = false; paint(a); paint(i); lock = false; }, 750);
      }
    }
    return {
      init: function () {
        boardEl = $('mem-board'); movesEl = $('mem-moves'); timeEl = $('mem-time'); bestEl = $('mem-best'); msgEl = $('mem-msg');
        boardEl.addEventListener('click', function (e) { var b = e.target.closest('.mem-card'); if (b) flip(+b.dataset.i); });
        $('mem-new').addEventListener('click', newGame);
        newGame();
      },
      onOpen: function () { if (boardEl) fit(); },
      pause: function () { stopTimer(); },
      state: function () { return { moves: moves, pairs: pairs, over: over, secs: secs, lock: lock }; },
      cards: function () { return cards; },
      flip: flip
    };
  })();

  /* ================= Flappy Packet ================= */
  var fp = (function () {
    var W = 320, H = 480, GROUND = 56, PW = 46, GAP0 = 140;
    var cv, ctx, ov, P, scale = 1;
    var state = 'ready', bird, pipes, score, speed, raf = 0, last = 0, t = 0, parts, shake, groundX, overAt = 0;
    var RANKS = [[0, 'Intern'], [3, 'Junior'], [8, 'Mid-level'], [15, 'Senior'], [25, 'Principal']];

    function rank(s) { var r = RANKS[0][1]; RANKS.forEach(function (x) { if (s >= x[0]) r = x[1]; }); return r; }
    function newPipe(x) {
      var gap = Math.max(112, GAP0 - score * 1.5), min = 70, max = H - GROUND - 70 - gap;
      return { x: x, gapY: min + Math.random() * (max - min), gap: gap, passed: false };
    }
    function reset() {
      bird = { x: 92, y: (H - GROUND) / 2, vy: 0, rot: 0 };
      pipes = [newPipe(W + 80)]; score = 0; speed = 120; parts = []; shake = 0; groundX = 0; t = 0;
      $('fp-score').textContent = 0; $('fp-best').textContent = load('fp-best', '0');
    }
    function flap() {
      if (state === 'ready') start();
      if (state !== 'play') return;
      bird.vy = -345; sfx('flap');
      for (var i = 0; i < 3; i++) parts.push({ x: bird.x - 10, y: bird.y + 4, vx: -40 - Math.random() * 50, vy: 20 + Math.random() * 50, life: .35 });
    }
    function start() {
      if (state !== 'ready' && state !== 'paused') return;
      state = 'play'; overlay(ov, null); last = performance.now();
      if (!raf) raf = requestAnimationFrame(loop);
      $('fp-pause').textContent = 'Pause';
    }
    function pause() {
      if (state !== 'play') return;
      state = 'paused'; overlay(ov, 'Paused', 'Press P or tap Resume', 'Resume'); $('fp-pause').textContent = 'Resume';
    }
    function die() {
      state = 'dead'; shake = .3; overAt = Date.now(); sfx('hit');
      var best = parseInt(load('fp-best', '0'), 10) || 0;
      if (score > best) { store('fp-best', score); $('fp-best').textContent = score; }
    }
    function hits() {
      if (bird.y + 9 >= H - GROUND) return true;
      for (var i = 0; i < pipes.length; i++) {
        var p = pipes[i];
        if (bird.x + 11 > p.x && bird.x - 11 < p.x + PW && (bird.y - 8 < p.gapY || bird.y + 8 > p.gapY + p.gap)) return true;
      }
      return false;
    }
    function update(dt) {
      t += dt;
      if (state === 'ready') { bird.y = (H - GROUND) / 2 + Math.sin(t * 4) * 6; groundX = (groundX + 60 * dt) % 24; return; }
      if (state === 'play') {
        bird.vy += 1250 * dt; bird.y += bird.vy * dt;
        if (bird.y < 10) { bird.y = 10; bird.vy = 0; }
        groundX = (groundX + speed * dt) % 24;
        pipes.forEach(function (p) { p.x -= speed * dt; });
        var lastP = pipes[pipes.length - 1];
        if (lastP.x < W - 190) pipes.push(newPipe(W + 20));
        if (pipes[0].x + PW < -10) pipes.shift();
        pipes.forEach(function (p) {
          if (!p.passed && p.x + PW < bird.x - 11) {
            p.passed = true; score++; sfx('point'); speed = Math.min(190, 120 + score * 3);
            $('fp-score').textContent = score;
          }
        });
        if (hits()) die();
      } else if (state === 'dead') {
        bird.vy += 1250 * dt; bird.y += bird.vy * dt;
        if (bird.y >= H - GROUND - 9) {
          bird.y = H - GROUND - 9; state = 'over';
          setTimeout(function () { overlay(ov, 'Packet dropped', 'Score ' + score + ' · ' + rank(score) + ' engineer', 'Play again'); }, 250);
        }
      }
      bird.rot = Math.max(-0.5, Math.min(1.2, bird.vy / 520));
      parts.forEach(function (q) { q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt; });
      parts = parts.filter(function (q) { return q.life > 0; });
      if (shake > 0) shake -= dt;
    }
    function drawPipe(p) {
      function col(x, y, w, h) {
        ctx.fillStyle = P.ink; ctx.fillRect(x, y, w, h);
        ctx.fillStyle = P.dots; ctx.fillRect(x + 6, y, 6, h);
        ctx.fillStyle = 'rgba(246,244,236,.25)'; ctx.fillRect(x + 4, y, 2, h);
      }
      var capH = 18;
      col(p.x, 0, PW, p.gapY - capH); col(p.x, p.gapY + p.gap + capH, PW, H - GROUND - (p.gapY + p.gap + capH));
      [p.gapY - capH, p.gapY + p.gap].forEach(function (y) {
        ctx.fillStyle = P.acc; ctx.fillRect(p.x - 4, y, PW + 8, capH);
        ctx.strokeStyle = P.ink; ctx.lineWidth = 2; ctx.strokeRect(p.x - 3, y + 1, PW + 6, capH - 2);
      });
    }
    function drawBird() {
      ctx.save(); ctx.translate(bird.x, bird.y); ctx.rotate(bird.rot);
      var flapUp = state === 'play' && Math.sin(t * 22) > 0;
      ctx.fillStyle = P.acc; ctx.fillRect(-9, flapUp ? -16 : -12, 12, flapUp ? 9 : 6);           /* wing */
      ctx.fillStyle = P.win; ctx.fillRect(-12, -8, 24, 16);
      ctx.strokeStyle = P.ink; ctx.lineWidth = 2; ctx.strokeRect(-11, -7, 22, 14);
      ctx.beginPath(); ctx.moveTo(-11, -7); ctx.lineTo(0, 1); ctx.lineTo(11, -7); ctx.stroke();      /* envelope flap */
      ctx.fillStyle = P.ink; ctx.fillRect(5, -3, 3, 3);                                                /* eye */
      ctx.restore();
    }
    function draw() {
      var sx = shake > 0 ? (Math.random() - .5) * 6 : 0, sy = shake > 0 ? (Math.random() - .5) * 6 : 0;
      ctx.save(); ctx.translate(sx, sy);
      ctx.fillStyle = P.tint; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(31,45,36,.06)';
      for (var y = 0; y < H - GROUND; y += 16) for (var x = ((y / 16) % 2) * 8; x < W; x += 16) ctx.fillRect(x, y, 4, 4);
      pipes.forEach(drawPipe);
      ctx.fillStyle = P.ink; ctx.fillRect(0, H - GROUND, W, GROUND);
      ctx.fillStyle = P.dots;
      for (x = -groundX; x < W; x += 24) ctx.fillRect(x, H - GROUND + 8, 12, 6);
      ctx.fillStyle = P.acc; ctx.fillRect(0, H - GROUND, W, 4);
      parts.forEach(function (q) { ctx.fillStyle = P.win; ctx.globalAlpha = Math.max(0, q.life * 2.5); ctx.fillRect(q.x, q.y, 4, 4); ctx.globalAlpha = 1; });
      drawBird();
      ctx.font = '700 30px Silkscreen, monospace'; ctx.textAlign = 'center'; ctx.lineWidth = 5; ctx.strokeStyle = P.ink; ctx.fillStyle = P.win;
      ctx.strokeText(String(score), W / 2, 56); ctx.fillText(String(score), W / 2, 56);
      ctx.restore();
    }
    function loop(ts) {
      if (state === 'paused' || state === 'over' || $('flappy').hidden) { raf = 0; draw(); return; }
      var dt = Math.min(0.033, (ts - last) / 1000); last = ts;
      update(dt); draw();
      raf = requestAnimationFrame(loop);
    }
    function newGame() {
      reset(); state = 'ready'; draw();
      overlay(ov, 'Flappy Packet', 'Space, click or tap to flap', 'Start');
      $('fp-pause').textContent = 'Pause';
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
    }
    function layout() {
      var bw = bodyWidth('flappy') - 12;
      scale = Math.max(.6, Math.min(1.25, bw / W, (window.innerHeight - 310) / H));
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(W * scale * dpr); cv.height = Math.round(H * scale * dpr);
      cv.style.width = Math.round(W * scale) + 'px'; cv.style.height = Math.round(H * scale) + 'px';
      ctx = cv.getContext('2d'); ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0); ctx.imageSmoothingEnabled = false;
      P = palette(); if (bird) draw();
    }
    return {
      init: function () {
        cv = $('fp-canvas'); ov = $('fp-overlay'); P = palette(); layout();
        cv.addEventListener('pointerdown', function (e) { e.preventDefault(); fp.key({ key: ' ' }); });
        ov.querySelector('.g-start').addEventListener('click', function () {
          if (state === 'over') newGame();
          start(); flap();
        });
        /* tapping anywhere on the panel counts, not just the button */
        ov.addEventListener('pointerdown', function (e) {
          if (e.target.closest('.g-start')) return;
          e.preventDefault(); fp.key({ key: ' ' });
        });
        $('fp-pause').addEventListener('click', function () { if (state === 'play') pause(); else if (state === 'paused') start(); });
        newGame(); bindPad('flappy', fp);
      },
      onOpen: function () { if (cv) { layout(); if (!raf && state !== 'paused' && state !== 'over') { last = performance.now(); raf = requestAnimationFrame(loop); } } },
      pause: pause,
      key: function (e) {
        var k = e.key;
        if (k === 'p' || k === 'P') { if (state === 'play') pause(); else if (state === 'paused') start(); return true; }
        if (k === ' ' || k === 'ArrowUp' || k === 'w' || k === 'W' || k === 'Enter') {
          if (state === 'over') { if (Date.now() - overAt > 800) { newGame(); } return true; }
          if (state === 'paused') { start(); return true; }
          if (state === 'dead') return true;
          flap(); return true;
        }
        return false;
      },
      state: function () { return { state: state, score: score, y: bird && Math.round(bird.y), vy: bird && Math.round(bird.vy), pipes: pipes && pipes.length }; },
      peek: function () { return { pipes: pipes, bird: bird }; },
      teleport: function (x) { pipes[0].x = x; }
    };
  })();

  /* ================= Pong ================= */
  var pg = (function () {
    var W = 480, H = 320, PAD_W = 8, PAD_H = 58, WIN = 7;
    var cv, ctx, ov, P, scale = 1;
    var state = 'ready', p1, p2, target = null, ball, s1, s2, raf = 0, last = 0, aiErr = 0, held = { up: false, down: false }, serveIn = 0, overAt = 0, flash = 0;

    function serve(dir) {
      var ang = Math.random() * 0.7 - 0.35;
      ball = { x: W / 2, y: H / 2, vx: Math.cos(ang) * 250 * dir, vy: Math.sin(ang) * 250, sp: 250 };
      serveIn = 0.7;
    }
    function reset() { p1 = p2 = H / 2; s1 = s2 = 0; target = null; aiErr = 0; flash = 0; serve(Math.random() < .5 ? 1 : -1); }
    function bounce(side) {
      var py = side < 0 ? p1 : p2;
      var rel = Math.max(-1, Math.min(1, (ball.y - py) / (PAD_H / 2)));
      var ang = rel * 0.9, sp = Math.min(640, ball.sp * 1.07);
      ball.sp = sp; ball.vx = Math.cos(ang) * sp * (side < 0 ? 1 : -1); ball.vy = Math.sin(ang) * sp;
      ball.x = side < 0 ? 18 + PAD_W + 5 : W - 18 - PAD_W - 5;
      aiErr = (Math.random() - .5) * 46; flash = .08; sfx('hit1');
    }
    function point(toPlayer) {
      if (toPlayer) s1++; else s2++;
      if (s1 >= WIN || s2 >= WIN) {
        sfx(s1 >= WIN ? 'win' : 'over');
        state = 'over'; overAt = Date.now();
        overlay(ov, s1 >= WIN ? 'You win!' : 'Computer wins', s1 + ' : ' + s2, 'Play again');
        return;
      }
      sfx(toPlayer ? 'score' : 'lose');
      serve(toPlayer ? -1 : 1);
    }
    function update(dt) {
      if (held.up) p1 -= 380 * dt; if (held.down) p1 += 380 * dt;
      if (target !== null) p1 += (target - p1) * Math.min(1, dt * 16);
      p1 = Math.max(PAD_H / 2, Math.min(H - PAD_H / 2, p1));
      if (ball.vx > 0) { var want = ball.y + aiErr, d = want - p2, m = 205 * dt; p2 += Math.max(-m, Math.min(m, d)); }
      else p2 += (H / 2 - p2) * Math.min(1, dt * 1.5);
      p2 = Math.max(PAD_H / 2, Math.min(H - PAD_H / 2, p2));
      if (flash > 0) flash -= dt;
      if (serveIn > 0) { serveIn -= dt; return; }
      ball.x += ball.vx * dt; ball.y += ball.vy * dt;
      if (ball.y < 5) { ball.y = 5; ball.vy = Math.abs(ball.vy); sfx('wall'); }
      if (ball.y > H - 5) { ball.y = H - 5; ball.vy = -Math.abs(ball.vy); sfx('wall'); }
      if (ball.vx < 0 && ball.x - 5 <= 18 + PAD_W && ball.x > 12 && Math.abs(ball.y - p1) <= PAD_H / 2 + 5) bounce(-1);
      else if (ball.vx > 0 && ball.x + 5 >= W - 18 - PAD_W && ball.x < W - 12 && Math.abs(ball.y - p2) <= PAD_H / 2 + 5) bounce(1);
      if (ball.x < -12) point(false);
      else if (ball.x > W + 12) point(true);
    }
    function draw() {
      ctx.fillStyle = P.tint; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(31,45,36,.35)';
      for (var y = 6; y < H; y += 20) ctx.fillRect(W / 2 - 2, y, 4, 10);
      ctx.font = '700 40px Silkscreen, monospace'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(31,45,36,.22)';
      ctx.fillText(String(s1), W / 2 - 60, 56); ctx.fillText(String(s2), W / 2 + 60, 56);
      ctx.fillStyle = P.ink; ctx.fillRect(18, p1 - PAD_H / 2, PAD_W, PAD_H); ctx.fillRect(W - 18 - PAD_W, p2 - PAD_H / 2, PAD_W, PAD_H);
      ctx.fillStyle = P.acc; ctx.fillRect(18, p1 - PAD_H / 2, 3, PAD_H);
      if (ball) {
        ctx.fillStyle = flash > 0 ? P.win : P.acc; ctx.fillRect(ball.x - 5, ball.y - 5, 10, 10);
        ctx.strokeStyle = P.ink; ctx.lineWidth = 2; ctx.strokeRect(ball.x - 4, ball.y - 4, 8, 8);
      }
      ctx.strokeStyle = P.ink; ctx.lineWidth = 2; ctx.strokeRect(1, 1, W - 2, H - 2);
    }
    function loop(ts) {
      if (state !== 'play') { raf = 0; draw(); return; }
      var dt = Math.min(0.033, (ts - last) / 1000); last = ts;
      update(dt); draw();
      raf = requestAnimationFrame(loop);
    }
    function run() {
      if (state === 'over') newGame();
      if (state !== 'ready' && state !== 'paused') return;
      state = 'play'; overlay(ov, null); last = performance.now();
      if (!raf) raf = requestAnimationFrame(loop);
      $('pg-pause').textContent = 'Pause';
    }
    function pause() {
      if (state !== 'play') return;
      state = 'paused'; overlay(ov, 'Paused', 'Press P or tap Resume', 'Resume'); $('pg-pause').textContent = 'Resume';
    }
    function newGame() {
      reset(); state = 'ready'; draw();
      overlay(ov, 'Pong', 'Move with the mouse, your finger, or W and S', 'Start');
      $('pg-pause').textContent = 'Pause';
    }
    function layout() {
      var bw = bodyWidth('pong') - 12;
      scale = Math.max(.5, Math.min(1.4, bw / W, (window.innerHeight - 300) / H * 1.2));
      ctx = setupCanvas(cv, Math.round(W * scale), Math.round(H * scale));
      ctx.scale(scale, scale);
      P = palette(); if (ball) draw();
    }
    function moveTo(e) {
      var r = cv.getBoundingClientRect();
      target = (e.clientY - r.top) / r.height * H;
    }
    return {
      init: function () {
        cv = $('pg-canvas'); ov = $('pg-overlay'); P = palette(); layout();
        cv.addEventListener('pointermove', moveTo);
        cv.addEventListener('pointerdown', function (e) { moveTo(e); });
        ov.querySelector('.g-start').addEventListener('click', run);
        $('pg-pause').addEventListener('click', function () { if (state === 'play') pause(); else run(); });
        $('pg-new').addEventListener('click', function () { newGame(); });
        newGame();
      },
      onOpen: function () { if (cv) layout(); },
      pause: function () { pause(); held.up = held.down = false; },
      key: function (e) {
        var k = e.key;
        if (k === 'ArrowUp' || k === 'w' || k === 'W') { held.up = true; target = null; return true; }
        if (k === 'ArrowDown' || k === 's' || k === 'S') { held.down = true; target = null; return true; }
        if (k === 'p' || k === 'P') { if (state === 'play') pause(); else if (state !== 'over' || Date.now() - overAt > 700) run(); return true; }
        if (k === ' ' || k === 'Enter') { if (state === 'over' && Date.now() - overAt < 700) return true; if (state === 'play') pause(); else run(); return true; }
        return false;
      },
      keyup: function (e) {
        var k = e.key;
        if (k === 'ArrowUp' || k === 'w' || k === 'W') held.up = false;
        if (k === 'ArrowDown' || k === 's' || k === 'S') held.down = false;
      },
      state: function () { return { state: state, s1: s1, s2: s2, p1: Math.round(p1), p2: Math.round(p2), ball: ball && { x: Math.round(ball.x), y: Math.round(ball.y), vx: Math.round(ball.vx) } }; },
      setBall: function (x, y, vx, vy) { ball.x = x; ball.y = y; ball.vx = vx; ball.vy = vy; serveIn = 0; },
      setScore: function (a, b) { s1 = a; s2 = b; }
    };
  })();

  /* ================= Tic-tac-toe ================= */
  var ttt = (function () {
    var LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
    var board, over, cells = [], boardEl, statusEl, levelEl, firstEl, thinking = false, wins = 0, draws = 0, losses = 0;

    function result(b) {
      for (var i = 0; i < LINES.length; i++) {
        var l = LINES[i];
        if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[1]] === b[l[2]]) return { w: b[l[0]], line: l };
      }
      return b.every(function (c) { return c; }) ? { w: 'D' } : null;
    }
    function minimax(b, player, depth) {
      var r = result(b);
      if (r) return r.w === 'O' ? 10 - depth : r.w === 'X' ? depth - 10 : 0;
      var best = player === 'O' ? -99 : 99;
      for (var i = 0; i < 9; i++) {
        if (b[i]) continue;
        b[i] = player;
        var s = minimax(b, player === 'O' ? 'X' : 'O', depth + 1);
        b[i] = '';
        best = player === 'O' ? Math.max(best, s) : Math.min(best, s);
      }
      return best;
    }
    function bestMove() {
      var bestS = -99, moves = [];
      for (var i = 0; i < 9; i++) {
        if (board[i]) continue;
        board[i] = 'O'; var s = minimax(board, 'X', 1); board[i] = '';
        if (s > bestS) { bestS = s; moves = [i]; } else if (s === bestS) moves.push(i);
      }
      return moves[Math.floor(Math.random() * moves.length)];
    }
    function randomMove() {
      var free = []; board.forEach(function (c, i) { if (!c) free.push(i); });
      return free[Math.floor(Math.random() * free.length)];
    }
    function showStats() {
      $('ttt-w').textContent = wins; $('ttt-d').textContent = draws; $('ttt-l').textContent = losses;
    }
    function render() {
      var r = result(board);
      cells.forEach(function (b, i) {
        b.innerHTML = board[i] ? '<span class="mk-' + board[i].toLowerCase() + '"></span>' : '';
        b.disabled = over || !!board[i] || thinking;
        b.classList.toggle('win', !!(r && r.line && r.line.indexOf(i) >= 0));
        b.setAttribute('aria-label', board[i] ? board[i] : 'empty');
      });
    }
    function finish() {
      var r = result(board);
      if (!r) return false;
      over = true;
      if (r.w === 'X') { wins++; statusEl.textContent = 'You win!'; sfx('win'); }
      else if (r.w === 'O') { losses++; statusEl.textContent = 'Computer wins.'; sfx('over'); }
      else { draws++; statusEl.textContent = "It's a draw."; sfx('draw'); }
      store('ttt-w', wins); store('ttt-d', draws); store('ttt-l', losses); showStats();
      render();
      return true;
    }
    function cpu() {
      if (over) return;
      var i = levelEl.value === 'hard' ? bestMove() : randomMove();
      board[i] = 'O'; thinking = false; sfx('o');
      if (!finish()) { statusEl.textContent = 'Your turn.'; render(); }
    }
    function play(i) {
      if (over || thinking || board[i]) return;
      board[i] = 'X'; sfx('x');
      if (finish()) return;
      thinking = true; statusEl.textContent = 'Computer is thinking…'; render();
      setTimeout(cpu, 380);
    }
    function newGame() {
      board = ['', '', '', '', '', '', '', '', '']; over = false; thinking = false;
      statusEl.textContent = 'Your turn.';
      render();
      if (firstEl.value === 'cpu') { thinking = true; statusEl.textContent = 'Computer is thinking…'; render(); setTimeout(cpu, 380); }
    }
    return {
      init: function () {
        boardEl = $('ttt-board'); statusEl = $('ttt-status'); levelEl = $('ttt-level'); firstEl = $('ttt-first');
        for (var i = 0; i < 9; i++) {
          var b = document.createElement('button');
          b.type = 'button'; b.className = 'ttt-cell'; b.dataset.i = i; b.setAttribute('role', 'gridcell');
          boardEl.appendChild(b); cells.push(b);
        }
        boardEl.addEventListener('click', function (e) { var b = e.target.closest('.ttt-cell'); if (b) play(+b.dataset.i); });
        $('ttt-new').addEventListener('click', newGame);
        levelEl.addEventListener('change', newGame); firstEl.addEventListener('change', newGame);
        wins = parseInt(load('ttt-w', '0'), 10) || 0; draws = parseInt(load('ttt-d', '0'), 10) || 0; losses = parseInt(load('ttt-l', '0'), 10) || 0;
        showStats(); newGame();
      },
      pause: function () {},
      state: function () { return { board: board.join('|'), over: over, thinking: thinking, wins: wins, draws: draws, losses: losses, status: statusEl.textContent }; },
      play: play, setLevel: function (v) { levelEl.value = v; }
    };
  })();

  register('minesweeper', ms);
  register('tetris', tt);
  register('snake', sn);
  register('g2048', g2);
  register('memory', mem);
  register('flappy', fp);
  register('pong', pg);
  register('tictactoe', ttt);
  window.__games = { ms: ms, tt: tt, sn: sn, g2: g2, mem: mem, fp: fp, pg: pg, ttt: ttt, sound: Sound };
  Sound.addButtons();   /* handy for testing in the console */
})();
