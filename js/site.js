// Shared behaviour for every page: the dark/light theme toggle, the CrewCast video,
// and the jump back to a project when returning from a case study.
(function () {
  var root = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Theme toggle, remembered between visits. The saved theme is applied in each page's
  // <head> before it paints; this only handles the button.
  var btn = document.querySelector('.h-theme');
  if (btn) {
    var other = function () { return root.dataset.theme === 'light' ? 'dark' : 'light'; };
    var label = function () { btn.setAttribute('aria-label', 'Switch to ' + other() + ' theme'); };
    btn.addEventListener('click', function () {
      var next = other();
      // Fade the colours only while switching
      root.classList.add('theme-switching');
      root.dataset.theme = next;
      try {
        localStorage.setItem('theme', next);
      } catch (e) {}
      label();
      setTimeout(function () { root.classList.remove('theme-switching'); }, 250);
    });
    label();
  }

  // Work-in-progress notice: closing it hides it for the rest of the visit
  var noticeClose = document.querySelector('.h-notice-close');
  if (noticeClose) {
    noticeClose.addEventListener('click', function () {
      root.classList.add('notice-closed');
      try {
        sessionStorage.setItem('notice-closed', '1');
      } catch (e) {}
    });
  }

  // Autoplaying videos stay still for visitors who prefer reduced motion.
  document.querySelectorAll('video.autovid').forEach(function (v) {
    v.muted = true;
    if (reduce) {
      v.pause();
      v.controls = true;
    } else {
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
    }
  });

  // Home page work list. With a hover pointer on a wide screen, hovering or focusing a project
  // shows its quick view on the right and clicking opens the case study. On phones and touch
  // screens the list is an accordion: tapping a project opens its quick view underneath.
  var list = document.querySelector('.h-list');
  if (list) {
    var accordion = window.matchMedia('(max-width: 900px), (hover: none)');
    var triggers = list.querySelectorAll('.h-trigger');
    var setActive = function (trigger, on) {
      var panel = document.getElementById(trigger.getAttribute('aria-controls'));
      trigger.classList.toggle('is-active', on);
      panel.classList.toggle('is-active', on);
      if (accordion.matches) trigger.setAttribute('aria-expanded', on ? 'true' : 'false');
    };
    var show = function (trigger) {
      triggers.forEach(function (t) { setActive(t, t === trigger); });
    };
    var mode = function () {
      triggers.forEach(function (t) {
        setActive(t, false);
        if (accordion.matches) t.setAttribute('aria-expanded', 'false');
        else t.removeAttribute('aria-expanded');
      });
    };
    triggers.forEach(function (t) {
      t.addEventListener('mouseenter', function () { if (!accordion.matches) show(t); });
      t.addEventListener('focus', function () { if (!accordion.matches) show(t); });
      t.addEventListener('click', function (e) {
        if (!accordion.matches) return; // a link opens its case study
        e.preventDefault();
        setActive(t, !t.classList.contains('is-active'));
      });
    });
    // Leaving the work, by pointer or keyboard, puts the skeleton back
    var clear = function () { if (!accordion.matches) show(null); };
    var section = list.closest('.h-work');
    section.addEventListener('mouseleave', function () {
      if (!list.querySelector(':focus-visible')) clear(); // keep it while the keyboard is in the list
    });
    list.addEventListener('focusout', function (e) {
      if (!list.contains(e.relatedTarget) && !section.matches(':hover')) clear();
    });
    // Desktop wheel and trackpad scrolling moves between three stops: the top of the page, the
    // work centred on the screen, and the end of the page. Each separate scroll glides to the
    // next stop with an ease in and out; the fading rest of that flick is ignored, so a hard
    // scroll can't carry the page past the work, but a new push moves on at once. Keyboard and scrollbar scrolling still use the
    // browser's own snapping (home.css), which is paused while a glide runs.
    var work = list.closest('.h-work');
    var gliding = 0;
    var maxScroll = function () { return document.documentElement.scrollHeight - window.innerHeight; };
    var stops = function () {
      var box = work.getBoundingClientRect();
      var centre = window.scrollY + box.top - (window.innerHeight - box.height) / 2;
      return [0, Math.max(0, Math.min(maxScroll(), centre)), maxScroll()];
    };
    // Ease in and out: a short, soft start so the page answers the flick straight away, then a
    // long, gentle landing
    var easeInOut = function (t) { return 1 - Math.pow(1 - Math.pow(t, 1.6), 4); };
    var queued = 0; // a flick made while gliding: -1 up, 1 down
    var nextStop = function (dir) {
      var y = window.scrollY;
      var all = stops();
      return dir > 0
        ? all.filter(function (s) { return s > y + 2; })[0]
        : all.filter(function (s) { return s < y - 2; }).pop();
    };
    var glideTo = function (to) {
      var from = window.scrollY;
      if (to === undefined || Math.abs(to - from) < 1) return;
      if (reduce) { window.scrollTo({ top: to, behavior: 'instant' }); return; }
      var start = performance.now();
      var duration = Math.min(1200, 700 + Math.abs(to - from) * 0.9); /* 0.7–1.2s */
      root.style.scrollSnapType = 'none';
      cancelAnimationFrame(gliding);
      var step = function (now) {
        var t = Math.min(1, (now - start) / duration);
        window.scrollTo({ top: from + (to - from) * easeInOut(t), behavior: 'instant' });
        if (t < 1) { gliding = requestAnimationFrame(step); return; }
        gliding = 0;
        root.style.scrollSnapType = '';
        // A flick made during the glide carries on to the following stop
        if (queued) { var dir = queued; queued = 0; glideTo(nextStop(dir)); }
      };
      gliding = requestAnimationFrame(step);
    };
    // Every flick moves exactly one stop, however hard. A flick is recognised when scrolling
    // starts after a pause, or when the input suddenly rises again on top of the fading tail
    // of the previous flick; the rest of a flick (its build-up and its long fade) is ignored.
    var lastWheel = 0;
    var lastFlick = 0;
    var stream = 0; // smoothed size of the scroll input still arriving
    window.addEventListener('wheel', function (e) {
      if (accordion.matches || e.ctrlKey || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
      e.preventDefault();
      var now = performance.now();
      var size = Math.abs(e.deltaY) * (e.deltaMode === 1 ? 16 : 1);
      var paused = now - lastWheel > 150;
      // A hard flick builds up and lifts off over half a second or so; only a rise after that
      // counts as a new flick
      var rising = !paused && now - lastFlick > 600 && size > stream * 2 + 8;
      stream = paused ? size : stream * 0.7 + size * 0.3;
      lastWheel = now;
      if (!paused && !rising) return;
      lastFlick = now;
      var dir = e.deltaY > 0 ? 1 : -1;
      if (gliding) { queued = dir; return; }
      glideTo(nextStop(dir));
    }, { passive: false });
    mode();
    // Coming back from a case study shows that project again
    var back = location.hash.length > 1 && list.querySelector('#' + CSS.escape(decodeURIComponent(location.hash.slice(1))) + ' .h-trigger');
    if (back && !accordion.matches) show(back);
    if (accordion.addEventListener) accordion.addEventListener('change', mode);
  }

  // "Back to case studies" links to index.html#<case study>. Browsers jump there themselves,
  // but not when the password page swaps the page in, so jump again once fonts have settled.
  var target = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (target) {
    var jump = function () { target.scrollIntoView({ behavior: 'instant', block: 'center' }); };
    jump();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(jump);
  }
  // Once the page has used the #project, take it off the address so the bar stays clean
  if (location.hash && history.replaceState) {
    history.replaceState(null, '', location.pathname + location.search);
  }

  // On the home page the name in the header scrolls back to the top without adding #top
  var brand = document.querySelector('.h-brand[href="index.html"]');
  if (brand && document.querySelector('.h-hero')) {
    brand.addEventListener('click', function (e) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: reduce ? 'instant' : 'smooth' });
    });
  }
})();
