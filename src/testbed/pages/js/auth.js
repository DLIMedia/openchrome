(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var S = { checked: false, loggedIn: false, user: null, error: null };

  if (new URLSearchParams(location.search).get('error') === 'missing') $('login-error').hidden = false;

  function showLoggedOut() {
    $('auth-status').textContent = 'You are not signed in.';
    $('login-section').hidden = false;
    $('welcome-section').hidden = true;
  }
  function showLoggedIn(user) {
    $('auth-status').textContent = 'Signed in as ' + user + '.';
    $('welcome').textContent = 'Welcome, ' + user;
    $('login-section').hidden = true;
    $('welcome-section').hidden = false;
  }

  fetch('/api/me', { credentials: 'same-origin', cache: 'no-store' })
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (data) {
      S.checked = true;
      S.loggedIn = !!data.loggedIn;
      S.user = data.user || null;
      if (S.loggedIn) showLoggedIn(S.user); else showLoggedOut();
    })
    .catch(function (err) {
      S.checked = true;
      S.error = String(err && err.message || err);
      showLoggedOut();
      $('auth-status').textContent = 'Could not check your session (' + S.error + ').';
    });

  $('logout-btn').addEventListener('click', function () {
    fetch('/api/logout', { method: 'POST', headers: { Accept: 'application/json' }, credentials: 'same-origin' })
      .catch(function () { /* reload regardless */ })
      .then(function () { location.href = '/auth.html'; });
  });

  window.__testbed.registerState('auth', function () { return S; });
})();
