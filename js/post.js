/* Blog post extras: heading links, outline with scroll-spy, reading progress, copy buttons.
   The page reads fine without any of this. */
(function () {
  'use strict';
  var prose = document.getElementById('prose');
  if (!prose) return;

  /* heading anchors */
  var heads = Array.prototype.slice.call(prose.querySelectorAll('h2[id], h3[id]'));
  heads.forEach(function (h) {
    var a = document.createElement('a');
    a.className = 'anchor';
    a.href = '#' + h.id;
    a.textContent = '#';
    a.setAttribute('aria-label', 'Link to this section');
    h.appendChild(a);
  });

  /* outline (h2 only) */
  var h2s = heads.filter(function (h) { return h.tagName === 'H2'; });
  var outline = document.getElementById('outline');
  var list = document.getElementById('outline-list');
  var links = [];
  if (h2s.length > 1 && outline && list) {
    h2s.forEach(function (h) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = '#' + h.id;
      a.textContent = h.firstChild.textContent;
      li.appendChild(a);
      list.appendChild(li);
      links.push(a);
    });
    outline.hidden = false;
  }

  /* progress and current section */
  var fill = document.getElementById('meter-fill');
  var pct = document.getElementById('docbar-pct');
  var sec = document.getElementById('docbar-sec');
  var title = sec ? sec.textContent : '';
  var ticking = false;

  function update() {
    ticking = false;
    var r = prose.getBoundingClientRect();
    var total = r.height - window.innerHeight * 0.5;
    var done = Math.max(0, Math.min(1, (-r.top + window.innerHeight * 0.3) / Math.max(1, total)));
    var p = Math.round(done * 100);
    if (fill) fill.style.width = (Math.floor(done * 20) / 20 * 100) + '%';
    if (pct) pct.textContent = p + '%';

    var current = null;
    h2s.forEach(function (h) { if (h.getBoundingClientRect().top < window.innerHeight * 0.35) current = h; });
    links.forEach(function (a, i) { a.classList.toggle('on', h2s[i] === current); });
    if (sec) sec.textContent = current ? current.firstChild.textContent : title;
  }
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(update); } }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  update();

  /* copy buttons on code blocks */
  Array.prototype.slice.call(prose.querySelectorAll('div.highlighter-rouge')).forEach(function (block) {
    var code = block.querySelector('code');
    if (!code) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'copy';
    btn.textContent = 'Copy';
    btn.setAttribute('aria-label', 'Copy code');
    btn.addEventListener('click', function () {
      var text = code.textContent;
      if (code.querySelector('.gp')) {
        /* shell session: copy only the commands, not the prompt or the output */
        text = text.split('\n').filter(function (l) { return /^\$ /.test(l); })
          .map(function (l) { return l.replace(/^\$ /, ''); }).join('\n');
      }
      function done(ok) {
        btn.textContent = ok ? 'Copied' : 'Press Ctrl+C';
        setTimeout(function () { btn.textContent = 'Copy'; }, 1600);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
      } else {
        var range = document.createRange();
        range.selectNodeContents(code);
        var sel = window.getSelection();
        sel.removeAllRanges(); sel.addRange(range);
        done(false);
      }
    });
    block.appendChild(btn);
  });
})();
