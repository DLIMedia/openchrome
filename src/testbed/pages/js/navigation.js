(function () {
  'use strict';
  var OTHER = location.hostname === 'localhost' ? 'http://127.0.0.1:8700' : 'http://localhost:8700';
  var $ = function (id) { return document.getElementById(id); };
  var S = { popstateCount: 0, hashchangeCount: 0, routeChanges: 0 };

  $('other-origin-link').href = OTHER + '/navigation.html';
  $('other-origin-link').textContent = 'This page on the other origin (' + OTHER + ')';

  var ROUTES = {
    home: { title: 'Home', body: 'Welcome to the router demo. Pick a route above.' },
    about: { title: 'About', body: 'The about view: this content was rendered client-side after history.pushState.' },
    contact: { title: 'Contact', body: 'Contact view: email support@example.test or call 555-0100.' },
    pricing: { title: 'Pricing', body: 'Pricing view: Starter $0, Team $12, Enterprise on request.' }
  };
  function currentRoute() {
    var r = new URLSearchParams(location.search).get('route');
    return ROUTES[r] ? r : 'home';
  }
  function renderRoute() {
    var r = currentRoute();
    var view = $('route-view');
    view.innerHTML = '';
    var h = document.createElement('h3');
    h.textContent = ROUTES[r].title + ' route';
    h.setAttribute('data-testid', 'route-title');
    var p = document.createElement('p');
    p.textContent = ROUTES[r].body;
    view.appendChild(h);
    view.appendChild(p);
    Array.prototype.forEach.call(document.querySelectorAll('[data-route]'), function (b) {
      if (b.getAttribute('data-route') === r) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    updateInfo();
  }
  function go(route) {
    var url = route === 'home' ? '/navigation.html' : '/navigation.html?route=' + route;
    history.pushState({ route: route }, '', url);
    S.routeChanges++;
    renderRoute();
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-route]'), function (el) {
    el.addEventListener('click', function (e) {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      go(el.getAttribute('data-route'));
    });
  });
  window.addEventListener('popstate', function () {
    S.popstateCount++;
    renderRoute();
  });

  var MAILBOX = {
    inbox: '3 unread messages in your inbox.',
    sent: 'You sent 12 messages this week.',
    drafts: '1 draft: "Quarterly planning notes".'
  };
  function renderHash() {
    var m = /^#\/(\w+)/.exec(location.hash);
    var box = m && MAILBOX[m[1]] ? m[1] : null;
    $('hash-view').textContent = box ? box.charAt(0).toUpperCase() + box.slice(1) + ': ' + MAILBOX[box] : 'No mailbox selected (use the links above).';
    updateInfo();
  }
  window.addEventListener('hashchange', function () {
    S.hashchangeCount++;
    renderHash();
  });

  function updateInfo() {
    $('history-length').textContent = String(history.length);
    $('current-url').textContent = location.pathname + location.search + location.hash;
  }
  $('history-back').addEventListener('click', function () { history.back(); });
  $('history-forward').addEventListener('click', function () { history.forward(); });

  renderRoute();
  renderHash();

  window.__testbed.registerState('navigation', function () {
    var m = /^#\/(\w+)/.exec(location.hash);
    return {
      route: currentRoute(),
      hashRoute: m ? m[1] : null,
      hash: location.hash,
      path: location.pathname + location.search,
      historyLength: history.length,
      popstateCount: S.popstateCount,
      hashchangeCount: S.hashchangeCount,
      routeChanges: S.routeChanges
    };
  });
})();
