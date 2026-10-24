(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var S = {
    appeared: [],
    appearedClicks: {},
    delayedEnabled: false,
    delayedEnabledClicks: 0,
    removed: false,
    renders: 1,
    rerendering: false,
    likes: {},
    shuffles: 0,
    picks: [],
    loadState: 'idle',
    revealed: {},
    hiddenClicks: {},
    liveSeconds: 0,
    hovering: false
  };

  // ------------------------------------------------ delayed elements
  Array.prototype.forEach.call(document.querySelectorAll('[data-delay]'), function (btn) {
    btn.addEventListener('click', function () {
      var secs = Number(btn.getAttribute('data-delay'));
      var key = secs + 's';
      btn.disabled = true;
      btn.textContent = 'Waiting ' + secs + 's…';
      setTimeout(function () {
        btn.textContent = 'Shown after ' + secs + (secs === 1 ? ' second' : ' seconds');
        if ($('appeared-' + key)) return;
        var b = document.createElement('button');
        b.type = 'button';
        b.id = 'appeared-' + key;
        b.setAttribute('data-testid', 'appeared-' + key);
        b.textContent = 'Appeared after ' + secs + (secs === 1 ? ' second' : ' seconds');
        S.appearedClicks[key] = 0;
        b.addEventListener('click', function () {
          S.appearedClicks[key]++;
          b.textContent = 'Appeared after ' + secs + 's (clicked ' + S.appearedClicks[key] + ')';
        });
        $('appear-slot').appendChild(b);
        S.appeared.push(key);
        window.__testbed.log({ type: 'appeared', target: 'appeared-' + key });
      }, secs * 1000);
    });
  });

  $('start-enable-timer').addEventListener('click', function () {
    var b = $('delayed-enabled-btn');
    b.textContent = 'Enabling in 2s…';
    setTimeout(function () {
      b.disabled = false;
      b.textContent = 'Now enabled';
      S.delayedEnabled = true;
    }, 2000);
  });
  $('delayed-enabled-btn').addEventListener('click', function () {
    S.delayedEnabledClicks++;
    $('delayed-enabled-result').textContent = S.delayedEnabledClicks + (S.delayedEnabledClicks === 1 ? ' click' : ' clicks');
  });
  $('remove-self-btn').addEventListener('click', function () {
    $('remove-self-btn').remove();
    S.removed = true;
    $('remove-self-result').textContent = 'removed';
  });

  // ------------------------------------------------ re-rendering list
  var FRUITS = [
    { id: 1, name: 'Apples' }, { id: 2, name: 'Bananas' }, { id: 3, name: 'Cherries' },
    { id: 4, name: 'Dates' }, { id: 5, name: 'Elderberries' }
  ];
  FRUITS.forEach(function (f) { S.likes[f.id] = 0; });
  var rrList = $('rerender-list');
  function renderList() {
    var frag = document.createDocumentFragment();
    FRUITS.forEach(function (f) {
      var li = document.createElement('li');
      li.setAttribute('data-testid', 'rerender-item-' + f.id);
      var name = document.createElement('span');
      name.className = 'name';
      name.textContent = f.name;
      var count = document.createElement('span');
      count.className = 'output';
      count.setAttribute('data-testid', 'rerender-likes-' + f.id);
      count.textContent = S.likes[f.id] + ' likes';
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'secondary';
      b.setAttribute('data-testid', 'rerender-like-' + f.id);
      b.textContent = 'Like ' + f.name;
      b.addEventListener('click', function () {
        S.likes[f.id]++;
        count.textContent = S.likes[f.id] + ' likes';
      });
      li.appendChild(name);
      li.appendChild(count);
      li.appendChild(b);
      frag.appendChild(li);
    });
    rrList.replaceChildren(frag);
  }
  renderList();
  var rrTimer = null;
  $('rerender-toggle').addEventListener('change', function (e) {
    S.rerendering = e.target.checked;
    clearInterval(rrTimer);
    if (S.rerendering) {
      rrTimer = setInterval(function () {
        renderList();
        S.renders++;
        $('rerender-count').textContent = String(S.renders);
      }, 2000);
    }
  });

  // ------------------------------------------------ shuffling list (seeded)
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var rand = mulberry32(42);
  var COLORS = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Indigo', 'Violet'];
  var order = COLORS.slice();
  var shList = $('shuffle-list');
  function renderShuffle() {
    shList.textContent = '';
    order.forEach(function (c) {
      var li = document.createElement('li');
      li.setAttribute('data-testid', 'shuffle-item-' + c.toLowerCase());
      var name = document.createElement('span');
      name.className = 'name';
      name.textContent = c;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'secondary';
      b.setAttribute('data-testid', 'shuffle-pick-' + c.toLowerCase());
      b.textContent = 'Pick ' + c;
      b.addEventListener('click', function () { S.picks.push(c); });
      li.appendChild(name);
      li.appendChild(b);
      shList.appendChild(li);
    });
    $('shuffle-order').textContent = order.join(', ');
  }
  renderShuffle();
  $('shuffle-btn').addEventListener('click', function () {
    for (var i = order.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1));
      var t = order[i]; order[i] = order[j]; order[j] = t;
    }
    S.shuffles++;
    renderShuffle();
  });

  // ------------------------------------------------ loading spinner
  $('load-content-btn').addEventListener('click', function () {
    var slot = $('load-slot');
    S.loadState = 'loading';
    slot.innerHTML = '<span class="spinner" role="status" aria-label="Loading" data-testid="spinner"></span> <span>Loading…</span>';
    setTimeout(function () {
      S.loadState = 'loaded';
      slot.innerHTML = '';
      var div = document.createElement('div');
      div.setAttribute('data-testid', 'loaded-content');
      div.innerHTML = '<p><strong>Content loaded successfully.</strong> Your report for Q3 is ready.</p>';
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'Download report';
      b.setAttribute('data-testid', 'loaded-download');
      b.addEventListener('click', function () { S.loadState = 'downloaded'; b.textContent = 'Downloaded'; });
      div.appendChild(b);
      slot.appendChild(div);
    }, 2000);
  });

  // ------------------------------------------------ hidden elements
  var cases = Array.prototype.slice.call(document.querySelectorAll('[data-case]'));
  cases.forEach(function (el) {
    var c = el.getAttribute('data-case');
    S.revealed[c] = false;
    S.hiddenClicks[c] = 0;
    el.addEventListener('click', function () {
      S.hiddenClicks[c]++;
      $('hidden-clicks').textContent = Object.keys(S.hiddenClicks)
        .filter(function (k) { return S.hiddenClicks[k] > 0; })
        .map(function (k) { return k + '=' + S.hiddenClicks[k]; }).join(', ');
    });
  });
  var REVEAL = {
    'display-none': function (el) { el.classList.remove('is-display-none'); },
    'visibility-hidden': function (el) { el.classList.remove('is-visibility-hidden'); },
    'opacity-0': function (el) { el.classList.remove('is-opacity-0'); },
    'aria-hidden': function (el) { el.removeAttribute('aria-hidden'); el.removeAttribute('tabindex'); },
    'inert': function () { $('inert-stage').inert = false; $('inert-stage').removeAttribute('inert'); },
    'offscreen': function (el) { el.classList.remove('is-offscreen'); },
    'zero-size': function (el) { el.classList.remove('is-zero-size'); },
    'behind': function () { $('behind-cover').classList.add('lowered'); },
    'details': function () { $('hidden-details').open = true; }
  };
  Array.prototype.forEach.call(document.querySelectorAll('[data-reveal]'), function (btn) {
    btn.addEventListener('click', function () {
      var c = btn.getAttribute('data-reveal');
      var el = document.querySelector('[data-case="' + c + '"]');
      REVEAL[c](el);
      S.revealed[c] = true;
      btn.disabled = true;
      btn.textContent = 'Revealed';
    });
  });
  $('hidden-details').addEventListener('toggle', function () {
    if ($('hidden-details').open) S.revealed.details = true;
  });

  // ------------------------------------------------ live counter + hover text
  setInterval(function () {
    S.liveSeconds++;
    $('live-counter').textContent = String(S.liveSeconds);
  }, 1000);
  var hover = $('hover-text');
  hover.addEventListener('mouseenter', function () { S.hovering = true; hover.textContent = 'Thanks for hovering!'; });
  hover.addEventListener('mouseleave', function () { S.hovering = false; hover.textContent = 'Hover over this box'; });

  window.__testbed.registerState('dynamic', function () {
    return Object.assign({}, S, { shuffleOrder: order.slice() });
  });
})();
