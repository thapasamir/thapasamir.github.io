/* Desktop: windows, icons, menus, boot screen, and the phone home screen.
   Wide screens get the desktop. Narrow screens get a phone-style home screen where each window opens full screen.
   Without JS, every window is a normal stacked section and none of this runs. */
(function () {
  'use strict';
  var root = document.documentElement;
  var desktop = document.getElementById('desktop');
  if (!desktop) return;
  var mq = window.matchMedia('(min-width: 821px)');
  var coarse = window.matchMedia('(pointer: coarse)');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var wins = Array.prototype.slice.call(desktop.querySelectorAll('.win'));
  var links = Array.prototype.slice.call(document.querySelectorAll('[data-win]'));
  var icons = Array.prototype.slice.call(document.querySelectorAll('.ico'));
  var byId = {};
  wins.forEach(function (w) { byId[w.id] = w; });
  var z = 10;

  /* keep receiving pointer events while dragging; ignore pointers that are already gone */
  function capture(el, e) { try { el.setPointerCapture(e.pointerId); } catch (err) {} }

  function isDesk() { return root.classList.contains('desk'); }
  function isPhone() { return root.classList.contains('phone'); }
  function visible() { return wins.filter(function (w) { return !w.hidden; }); }
  function byZ(a, b) { return (+a.style.zIndex || 0) - (+b.style.zIndex || 0); }
  function active() { return wins.filter(function (w) { return !w.hidden && w.classList.contains('active'); })[0]; }
  function titleOf(w) { return w.querySelector('h2').textContent; }
  function store(key, val) { try { if (val === null) localStorage.removeItem(key); else localStorage.setItem(key, val); } catch (e) {} }
  function fetchStore(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }

  /* ----- first-visit hint ----- */
  var hint = document.getElementById('hint');
  function showHint() {
    if (!hint || fetchStore('hintSeen') || !isDesk()) return;
    hint.hidden = false;
    setTimeout(hideHint, 14000);
  }
  function hideHint() {
    if (!hint || hint.hidden) return;
    hint.hidden = true;
    store('hintSeen', '1');
  }
  if (hint) hint.querySelector('button').addEventListener('click', hideHint);

  /* ----- windows ----- */
  function focusWin(w) {
    wins.forEach(function (o) { o.classList.toggle('active', o === w); });
    w.style.zIndex = ++z;
  }

  function fit(w) {
    if (!isDesk() || w.classList.contains('zoomed')) return;
    w.style.maxHeight = Math.max(160, desktop.clientHeight - w.offsetTop - 14) + 'px';
  }

  function place(w) {
    if (w.style.left) return;
    var ww = Math.min(+w.dataset.w, desktop.clientWidth - 160);
    var x = +w.dataset.x, y = Math.max(6, +w.dataset.y), tries = 0;
    function crowded() {
      return wins.some(function (o) {
        return o !== w && !o.hidden && o.style.left && Math.abs(o.offsetLeft - x) < 20 && Math.abs(o.offsetTop - y) < 20;
      });
    }
    while (crowded() && tries++ < 8) { x += 28; y += 28; }   /* cascade instead of stacking exactly */
    w.style.width = ww + 'px';
    w.style.left = Math.max(8, Math.min(x, desktop.clientWidth - 150 - ww)) + 'px';
    w.style.top = Math.max(6, Math.min(y, desktop.clientHeight - 200)) + 'px';
    fit(w);
  }

  /* A dashed rectangle that flies from one box to another, then fades. Smooth, ease-based. */
  function flyRect(a, b, dur, easing, done) {
    if (!document.body.animate) { if (done) done(); return; }
    var r = document.createElement('div');
    r.className = 'zoomrect';
    document.body.appendChild(r);
    function box(x, o, off) {
      var f = { left: x.left + 'px', top: x.top + 'px', width: x.width + 'px', height: x.height + 'px', opacity: o };
      if (off !== undefined) f.offset = off;
      return f;
    }
    var finished = false;
    function fin() {
      if (finished) return;
      finished = true;
      if (r.parentNode) r.parentNode.removeChild(r);
      if (done) done();
    }
    var anim = r.animate([box(a, 1, 0), box(b, 1, 0.82), box(b, 0, 1)], { duration: dur, easing: easing, fill: 'forwards' });
    anim.onfinish = fin;
    anim.oncancel = fin;
    setTimeout(fin, dur + 300);
  }

  function popIn(w) {
    w.classList.remove('opening');
    void w.offsetWidth;
    w.classList.add('opening');
    setTimeout(function () { w.classList.remove('opening'); }, 260);
  }

  function zoomFrom(origin, w) {
    var a = origin.getBoundingClientRect(), b = w.getBoundingClientRect();
    w.style.visibility = 'hidden';
    flyRect(a, b, 320, 'cubic-bezier(.2,.8,.2,1)', function () { w.style.visibility = ''; popIn(w); });
  }

  function iconFor(id) {
    var key = (id === 'job-a5' || id === 'job-varicon' || id === 'education') ? 'experience'
      : (['minesweeper', 'tetris', 'snake', 'g2048', 'memory', 'flappy', 'pong', 'tictactoe'].indexOf(id) >= 0) ? 'games' : id;
    var ic = document.querySelector('.ico[data-win="' + key + '"]');
    return ic && ic.querySelector('svg');
  }

  function open(id, origin, noPush) {
    var w = byId[id];
    if (!w) return;
    var wasHidden = w.hidden;
    w.hidden = false;
    if (wasHidden) w.dispatchEvent(new Event('winopen'));
    if (isDesk()) place(w);
    focusWin(w);
    hideHint();
    if (isPhone()) {
      root.classList.add('has-open');
      if (wasHidden && !noPush) { try { history.pushState({ w: id }, '', '#' + id); } catch (e) {} }
    } else if (wasHidden && !reduce.matches) {
      if (origin) zoomFrom(origin, w); else popIn(w);
    }
  }

  function restoreGeometry(w) {
    var sv = (w.dataset.saved || '').split('|');
    w.classList.remove('zoomed');
    w.style.left = sv[0]; w.style.top = sv[1]; w.style.width = sv[2]; w.style.height = sv[3];
    fit(w);
  }

  /* Hide a window. With animate, desktop windows shrink into their icon and phone sheets slide away. */
  function hide(w, animate, cb) {
    if (w.classList.contains('zoomed')) restoreGeometry(w);
    w.classList.remove('active');
    w.dispatchEvent(new Event('winclose'));
    var motion = animate && !reduce.matches;
    if (motion && isPhone()) {
      w.classList.add('closing');
      setTimeout(function () { w.hidden = true; w.classList.remove('closing'); if (cb) cb(); }, 190);
      return;
    }
    if (motion && isDesk()) {
      var from = w.getBoundingClientRect(), icon = iconFor(w.id);
      w.hidden = true;
      if (icon) flyRect(from, icon.getBoundingClientRect(), 220, 'cubic-bezier(.5,0,.9,.5)');
    } else {
      w.hidden = true;
    }
    if (cb) cb();
  }

  function afterHide() {
    var rest = visible().sort(byZ);
    if (rest.length) focusWin(rest[rest.length - 1]);
    else root.classList.remove('has-open');
  }

  function close(w) {
    if (isPhone() && location.hash.slice(1) === w.id && history.state && history.state.w === w.id) {
      history.back();            /* popstate hides it */
      return;
    }
    hide(w, true, afterHide);
  }

  function closeAll() { visible().forEach(function (w) { hide(w); }); afterHide(); }

  function zoom(w) {
    if (!isDesk()) return;
    if (!reduce.matches) {
      w.classList.add('anim');
      clearTimeout(w._animTimer);
      w._animTimer = setTimeout(function () { w.classList.remove('anim'); }, 320);
    }
    if (w.classList.contains('zoomed')) {
      restoreGeometry(w);
    } else {
      w.dataset.saved = [w.style.left, w.style.top, w.style.width, w.style.height].join('|');
      w.classList.add('zoomed');
      w.style.maxHeight = 'none';
      w.style.left = '6px'; w.style.top = '6px';
      w.style.width = (desktop.clientWidth - 150) + 'px';
      w.style.height = (desktop.clientHeight - 12) + 'px';
    }
    focusWin(w);
  }

  function resetStyles(w) {
    w.hidden = false;
    w.classList.remove('zoomed', 'active', 'drag', 'closing', 'anim', 'opening');
    ['left', 'top', 'width', 'height', 'maxHeight', 'zIndex', 'visibility'].forEach(function (k) { w.style[k] = ''; });
  }

  function startWindows() {
    var start = location.hash.slice(1);
    var startIds = isDesk() ? ['about'] : [];
    if (byId[start] && startIds.indexOf(start) < 0) startIds.push(start);
    wins.forEach(function (w) { w.hidden = startIds.indexOf(w.id) < 0; });
    startIds.forEach(function (id) { open(id, null, true); });
    if (!startIds.length) root.classList.remove('has-open');
  }

  /* ----- desktop icons: layout, drag, remember ----- */
  var ICON_KEY = 'iconPositions';
  function savedPositions() {
    try { return JSON.parse(fetchStore(ICON_KEY) || '{}') || {}; } catch (e) { return {}; }
  }

  function layoutIcons(reset) {
    if (reset) store(ICON_KEY, null);
    var saved = savedPositions();
    var W = desktop.clientWidth, H = desktop.clientHeight;
    function valid(p) { return p && p[0] >= 0 && p[1] >= 0 && p[0] <= W - 60 && p[1] <= H - 60; }
    var taken = [];
    icons.forEach(function (ic) { var p = saved[ic.dataset.win]; if (valid(p)) taken.push(p); });
    icons.forEach(function (ic) {
      var p = saved[ic.dataset.win], x, y;
      if (valid(p)) { x = p[0]; y = p[1]; }
      else if (ic.classList.contains('trash-ico')) { x = W - 24 - 92; y = H - 22 - 84; }
      else {
        /* first free slot in the right-hand column, so a new icon never lands on an old one */
        x = W - 24 - 92; y = 18;
        while (y < H - 110 && taken.some(function (q) { return Math.abs(q[0] - x) < 80 && Math.abs(q[1] - y) < 80; })) y += 92;
      }
      taken.push([x, y]);
      ic.style.left = x + 'px';
      ic.style.top = y + 'px';
    });
  }

  function clearIcons() { icons.forEach(function (ic) { ic.style.left = ic.style.top = ''; }); }

  function savePositions() {
    var map = {};
    icons.forEach(function (ic) { map[ic.dataset.win] = [ic.offsetLeft, ic.offsetTop]; });
    store(ICON_KEY, JSON.stringify(map));
  }

  icons.forEach(function (ic) {
    ic.setAttribute('draggable', 'false');
    var sx, sy, ox, oy, down = false;
    ic.addEventListener('pointerdown', function (e) {
      if (!isDesk() || e.button !== 0) return;
      down = true; ic._moved = false;
      sx = e.clientX; sy = e.clientY; ox = ic.offsetLeft; oy = ic.offsetTop;
      capture(ic, e);
    });
    ic.addEventListener('pointermove', function (e) {
      if (!down) return;
      var dx = e.clientX - sx, dy = e.clientY - sy;
      if (!ic._moved && Math.sqrt(dx * dx + dy * dy) < 5) return;
      ic._moved = true;
      ic.classList.add('dragging');
      var W = desktop.clientWidth, H = desktop.clientHeight;
      ic.style.left = Math.max(0, Math.min(W - ic.offsetWidth, ox + dx)) + 'px';
      ic.style.top = Math.max(0, Math.min(H - ic.offsetHeight, oy + dy)) + 'px';
    });
    function end() {
      if (!down) return;
      down = false;
      ic.classList.remove('dragging');
      if (ic._moved) {
        ic.style.left = Math.round(ic.offsetLeft / 8) * 8 + 'px';
        ic.style.top = Math.round(ic.offsetTop / 8) * 8 + 'px';
        savePositions();
      }
    }
    ic.addEventListener('pointerup', end);
    ic.addEventListener('pointercancel', end);
  });

  function select(el) { icons.forEach(function (i) { i.classList.toggle('sel', i === el); }); }

  links.forEach(function (a) {
    var isIcon = a.classList.contains('ico');
    a.addEventListener('click', function (e) {
      if (!isDesk() && !isPhone()) return;           /* no-JS style anchors */
      e.preventDefault();
      if (a._moved) { a._moved = false; return; }     /* that was a drag, not a click */
      var origin = isIcon ? a.querySelector('svg') : a;
      if (isDesk() && isIcon && !coarse.matches && e.detail !== 0) { select(a); return; }
      if (isIcon) select(a);
      open(a.dataset.win, origin);
      if (isDesk()) { try { history.replaceState(null, '', '#' + a.dataset.win); } catch (err) {} }
    });
    if (isIcon) {
      a.addEventListener('dblclick', function (e) {
        if (!isDesk()) return;
        e.preventDefault();
        open(a.dataset.win, a.querySelector('svg'));
      });
    }
  });
  desktop.addEventListener('pointerdown', function (e) { if (e.target === desktop) select(null); });
  document.addEventListener('pointerdown', function (e) {
    if (isDesk() && !e.target.closest('.ico, .win, .menu')) select(null);
  });

  /* ----- drag, resize, zoom windows ----- */
  wins.forEach(function (w) {
    var tb = w.querySelector('.tb'), grip = w.querySelector('.grip');
    var sx, sy, ox, oy, ow, oh, mode = '';
    w.addEventListener('pointerdown', function () { if (isDesk() && !w.classList.contains('active')) focusWin(w); });
    w.querySelector('.x').addEventListener('click', function () { close(w); });
    w.querySelector('.z').addEventListener('click', function () { zoom(w); });
    tb.addEventListener('dblclick', function (e) { if (isDesk() && !e.target.closest('.x,.z')) zoom(w); });

    tb.addEventListener('pointerdown', function (e) {
      if (!isDesk() || e.target.closest('.x,.z') || w.classList.contains('zoomed')) return;
      mode = 'move'; sx = e.clientX; sy = e.clientY; ox = w.offsetLeft; oy = w.offsetTop;
      w.classList.add('drag');
      capture(tb, e);
    });
    tb.addEventListener('pointermove', function (e) {
      if (mode !== 'move') return;
      w.style.left = Math.max(-w.offsetWidth + 80, Math.min(desktop.clientWidth - 60, ox + e.clientX - sx)) + 'px';
      w.style.top = Math.max(0, Math.min(desktop.clientHeight - 30, oy + e.clientY - sy)) + 'px';
      fit(w);
    });
    function endMove() { if (mode === 'move') { mode = ''; w.classList.remove('drag'); } }
    tb.addEventListener('pointerup', endMove);
    tb.addEventListener('pointercancel', endMove);

    grip.addEventListener('pointerdown', function (e) {
      if (!isDesk()) return;
      e.stopPropagation();
      mode = 'size'; sx = e.clientX; sy = e.clientY; ow = w.offsetWidth; oh = w.offsetHeight;
      focusWin(w);
      capture(grip, e);
    });
    grip.addEventListener('pointermove', function (e) {
      if (mode !== 'size') return;
      w.style.width = Math.max(300, Math.min(ow + e.clientX - sx, desktop.clientWidth - w.offsetLeft - 8)) + 'px';
      w.style.height = Math.max(150, Math.min(oh + e.clientY - sy, desktop.clientHeight - w.offsetTop - 8)) + 'px';
    });
    function endSize() { mode = ''; }
    grip.addEventListener('pointerup', endSize);
    grip.addEventListener('pointercancel', endSize);

    /* resize from the right, bottom and left edges too */
    ['e', 's', 'w'].forEach(function (side) {
      var h = document.createElement('span');
      h.className = 'rs rs-' + side;
      h.setAttribute('aria-hidden', 'true');
      w.appendChild(h);
      var on = false, hx, hy, hw, hh, hl;
      h.addEventListener('pointerdown', function (e) {
        if (!isDesk() || w.classList.contains('zoomed')) return;
        e.stopPropagation();
        on = true; hx = e.clientX; hy = e.clientY; hw = w.offsetWidth; hh = w.offsetHeight; hl = w.offsetLeft;
        focusWin(w);
        capture(h, e);
      });
      h.addEventListener('pointermove', function (e) {
        if (!on) return;
        var dx = e.clientX - hx, dy = e.clientY - hy;
        if (side === 'e') w.style.width = Math.max(300, Math.min(hw + dx, desktop.clientWidth - hl - 8)) + 'px';
        if (side === 's') w.style.height = Math.max(150, Math.min(hh + dy, desktop.clientHeight - w.offsetTop - 8)) + 'px';
        if (side === 'w') {
          var nw = Math.max(300, Math.min(hw - dx, hl + hw));
          w.style.width = nw + 'px';
          w.style.left = (hl + hw - nw) + 'px';
        }
      });
      function stop() { on = false; }
      h.addEventListener('pointerup', stop);
      h.addEventListener('pointercancel', stop);
    });
  });

  /* Escape closes the front window (unless a menu is open, which handles Escape itself). */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || openBtn || !isDesk()) return;
    var a = active();
    if (a) close(a);
  });

  /* Mark icons that were dragged so the click that follows does nothing. */
  icons.forEach(function (ic) {
    ic.addEventListener('pointerup', function () { if (ic._moved) { var el = ic; setTimeout(function () { el._moved = false; }, 0); } });
  });

  window.addEventListener('hashchange', function () {
    var id = location.hash.slice(1);
    if (isDesk() && byId[id]) open(id);
  });

  /* Phone: browser back closes the top window, forward reopens it. */
  window.addEventListener('popstate', function () {
    if (!isPhone()) return;
    var t = location.hash.slice(1);
    if (!t || !byId[t]) { visible().forEach(function (w) { hide(w, true, afterHide); }); return; }
    if (byId[t].hidden) { open(t, null, true); return; }
    var vis = visible().sort(byZ);
    while (vis.length && vis[vis.length - 1].id !== t) hide(vis.pop(), true, afterHide);
  });

  /* ----- menus ----- */
  var mbs = Array.prototype.slice.call(document.querySelectorAll('.mb'));
  var openBtn = null;

  function buildWindowMenu() {
    var end = document.getElementById('win-list-end');
    var parent = end.parentNode;
    Array.prototype.slice.call(parent.querySelectorAll('.win-item')).forEach(function (n) { parent.removeChild(n); });
    var list = visible();
    if (!list.length) {
      var none = document.createElement('li');
      none.className = 'win-item'; none.setAttribute('role', 'none');
      none.innerHTML = '<button role="menuitem" type="button" disabled>No open windows</button>';
      parent.insertBefore(none, end);
    }
    list.forEach(function (w) {
      var li = document.createElement('li');
      li.className = 'win-item'; li.setAttribute('role', 'none');
      var b = document.createElement('button');
      b.type = 'button'; b.setAttribute('role', 'menuitem');
      b.dataset.act = 'focus'; b.dataset.win = w.id;
      b.innerHTML = '<span class="chk">' + (w.classList.contains('active') ? '✓' : '') + '</span>';
      b.appendChild(document.createTextNode(titleOf(w)));
      li.appendChild(b);
      parent.insertBefore(li, end);
    });
  }

  function setMenu(btn) {
    mbs.forEach(function (b) {
      var on = b === btn;
      b.setAttribute('aria-expanded', on ? 'true' : 'false');
      document.getElementById(b.dataset.menu).hidden = !on;
    });
    openBtn = btn || null;
    if (btn && btn.dataset.menu === 'dd-window') buildWindowMenu();
  }

  mbs.forEach(function (b) {
    b.addEventListener('click', function () { setMenu(openBtn === b ? null : b); });
    b.addEventListener('mouseenter', function () { if (openBtn && openBtn !== b) setMenu(b); });
    b.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') {
        e.preventDefault(); setMenu(b);
        var f = document.getElementById(b.dataset.menu).querySelector('button:not(:disabled)'); if (f) f.focus();
      }
    });
  });
  document.addEventListener('pointerdown', function (e) { if (openBtn && !e.target.closest('.mwrap')) setMenu(null); });
  document.addEventListener('keydown', function (e) {
    if (!openBtn) return;
    var dd = document.getElementById(openBtn.dataset.menu);
    var items = Array.prototype.slice.call(dd.querySelectorAll('button:not(:disabled)'));
    var i = items.indexOf(document.activeElement);
    if (e.key === 'Escape') { var b = openBtn; setMenu(null); b.focus(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      var k = mbs.indexOf(openBtn), n = mbs[(k + (e.key === 'ArrowRight' ? 1 : -1) + mbs.length) % mbs.length];
      setMenu(n); var f = document.getElementById(n.dataset.menu).querySelector('button:not(:disabled)'); if (f) f.focus();
    }
  });
  Array.prototype.slice.call(document.querySelectorAll('.dd')).forEach(function (dd) {
    dd.addEventListener('click', function (e) {
      var item = e.target.closest('button[data-act]');
      if (!item) return;
      var act = item.dataset.act, a = active();
      setMenu(null);
      if (act === 'open' || act === 'focus') open(item.dataset.win);
      else if (act === 'close' && a) close(a);
      else if (act === 'zoom' && a) zoom(a);
      else if (act === 'closeall') closeAll();
      else if (act === 'cleanup') layoutIcons(true);
      else if (act === 'sound') document.dispatchEvent(new Event('togglesound'));
      else if (act === 'restart') restart();
    });
  });

  /* ----- boot screen ----- */
  function boot(done) {
    var el = document.getElementById('boot');
    if (!el || !mq.matches) { if (done) done(); return; }
    var fill = document.getElementById('boot-fill'), msg = document.getElementById('boot-msg');
    var steps = ['Checking memory…', 'Mounting Samir HD…', 'Loading extensions…', 'Starting desktop…'];
    var t0 = performance.now(), dur = 1000, finished = false;
    root.classList.add('booting');
    function finish() {
      if (finished) return;
      finished = true;
      root.classList.remove('booting');
      try { sessionStorage.setItem('booted', '1'); } catch (e) {}
      document.removeEventListener('keydown', finish);
      el.removeEventListener('click', finish);
      if (done) done();
      showHint();
    }
    function frame(now) {
      if (finished) return;
      var p = Math.min(1, (now - t0) / dur);
      fill.style.width = (p * 100) + '%';
      msg.textContent = steps[Math.min(steps.length - 1, Math.floor(p * steps.length))];
      if (p < 1) requestAnimationFrame(frame); else setTimeout(finish, 150);
    }
    requestAnimationFrame(frame);
    el.addEventListener('click', finish);
    document.addEventListener('keydown', finish);
  }

  function restart() {
    closeAll();
    wins.forEach(function (w) { ['left', 'top', 'width', 'height', 'maxHeight'].forEach(function (k) { w.style[k] = ''; }); w.classList.remove('zoomed'); });
    boot(function () { startWindows(); });
  }

  /* ----- modes ----- */
  function applyMode() {
    if (mq.matches) {
      root.classList.remove('phone', 'has-open');
      root.classList.add('desk');
      startWindows();
      layoutIcons(false);
    } else {
      root.classList.remove('desk', 'booting');
      root.classList.add('phone');
      clearIcons();
      wins.forEach(resetStyles);
      startWindows();
    }
  }

  applyMode();
  if (root.classList.contains('booting')) boot(function () {}); else showHint();
  if (mq.addEventListener) mq.addEventListener('change', applyMode);
  window.addEventListener('resize', function () { if (isDesk()) layoutIcons(false); });
})();
