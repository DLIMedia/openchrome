(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var S = { clicked: [], bottomClicks: 0 };
  var PAGE_SIZE = 20;
  var inf = { itemsLoaded: 0, pagesLoaded: 0, total: null, done: false, loading: false, error: null };

  var pos = $('scroll-pos');
  function updatePos() { pos.textContent = 'scrollY ' + Math.round(window.scrollY); }
  window.addEventListener('scroll', updatePos, { passive: true });
  updatePos();

  function clicked(label, outId) {
    return function () {
      S.clicked.push(label);
      $(outId).textContent = label;
    };
  }
  $('nested-item-50').addEventListener('click', clicked('Nested item 50', 'nested-result'));
  $('inner-item-20').addEventListener('click', clicked('Inner item 20', 'nested-result'));
  Array.prototype.forEach.call(document.querySelectorAll('[data-testid^="h-card-btn-"]'), function (b) {
    b.addEventListener('click', clicked(b.textContent, 'strip-result'));
  });

  // ------------------------------------------------ infinite scroll
  var box = $('infinite-scroll');
  var list = $('infinite-list');
  var status = $('infinite-status');
  function nearBottom() { return box.scrollTop + box.clientHeight >= box.scrollHeight - 80; }
  function loadMore() {
    if (inf.loading || inf.done) return;
    inf.loading = true;
    inf.error = null;
    status.textContent = 'Loading…';
    var page = inf.pagesLoaded + 1;
    fetch('/api/items?page=' + page + '&size=' + PAGE_SIZE)
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (data) {
        var items = (data && data.items) || [];
        var frag = document.createDocumentFragment();
        items.forEach(function (it) {
          var li = document.createElement('li');
          li.setAttribute('data-testid', 'item-' + it.id);
          var name = document.createElement('span');
          name.textContent = it.name;
          var price = document.createElement('span');
          price.textContent = '$' + Number(it.price).toFixed(2);
          li.appendChild(name);
          li.appendChild(price);
          frag.appendChild(li);
        });
        list.appendChild(frag);
        inf.pagesLoaded = page;
        inf.itemsLoaded += items.length;
        inf.total = typeof data.total === 'number' ? data.total : inf.total;
        inf.done = items.length < PAGE_SIZE || (inf.total !== null && inf.itemsLoaded >= inf.total);
        $('infinite-count').textContent = String(inf.itemsLoaded);
        status.textContent = inf.done ? 'All ' + inf.itemsLoaded + ' items loaded.' : 'Scroll for more…';
        inf.loading = false;
        window.__testbed.log({ type: 'items-loaded', target: 'infinite-scroll', page: page, itemsLoaded: inf.itemsLoaded });
        if (!inf.done && nearBottom()) loadMore();
      })
      .catch(function (err) {
        inf.loading = false;
        inf.error = String(err && err.message || err);
        status.textContent = 'Failed to load items (' + inf.error + '). ';
        var retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'secondary';
        retry.textContent = 'Retry';
        retry.setAttribute('data-testid', 'infinite-retry');
        retry.addEventListener('click', loadMore);
        status.appendChild(retry);
      });
  }
  box.addEventListener('scroll', function () { if (nearBottom()) loadMore(); }, { passive: true });
  loadMore();

  // ------------------------------------------------ carousel
  var snap = $('snap-carousel');
  var SLIDES = 6;
  function currentSlide() {
    return Math.min(SLIDES, Math.max(1, Math.round(snap.scrollLeft / Math.max(1, snap.clientWidth)) + 1));
  }
  function goTo(n) {
    n = Math.min(SLIDES, Math.max(1, n));
    snap.scrollTo({ left: (n - 1) * snap.clientWidth, behavior: 'auto' });
  }
  snap.addEventListener('scroll', function () { $('carousel-current').textContent = String(currentSlide()); }, { passive: true });
  $('carousel-prev').addEventListener('click', function () { goTo(currentSlide() - 1); });
  $('carousel-next').addEventListener('click', function () { goTo(currentSlide() + 1); });

  // ------------------------------------------------ bottom target
  $('bottom-target').addEventListener('click', function () {
    S.bottomClicks++;
    $('bottom-count').textContent = String(S.bottomClicks);
  });

  function sc(id) {
    var el = $(id);
    return {
      scrollTop: Math.round(el.scrollTop), scrollLeft: Math.round(el.scrollLeft),
      scrollHeight: el.scrollHeight, scrollWidth: el.scrollWidth,
      clientHeight: el.clientHeight, clientWidth: el.clientWidth
    };
  }

  window.__testbed.registerState('scrolling', function () {
    return {
      scrollY: Math.round(window.scrollY),
      scrollX: Math.round(window.scrollX),
      documentHeight: document.documentElement.scrollHeight,
      viewportHeight: window.innerHeight,
      containers: {
        'nested-scroll': sc('nested-scroll'),
        'inner-scroll': sc('inner-scroll'),
        'horizontal-strip': sc('horizontal-strip'),
        'infinite-scroll': sc('infinite-scroll'),
        'snap-carousel': sc('snap-carousel')
      },
      infinite: { itemsLoaded: inf.itemsLoaded, pagesLoaded: inf.pagesLoaded, total: inf.total, done: inf.done, loading: inf.loading, error: inf.error },
      carouselSlide: currentSlide(),
      bottomClicks: S.bottomClicks,
      clicked: S.clicked.slice()
    };
  });
})();
