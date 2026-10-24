(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(location.search);
  var name = params.get('name') || (params.get('nested') === '1' ? 'outer' : 'child');
  var S = { name: name, origin: location.origin, clicks: 0, saved: null, children: {} };

  $('child-origin').textContent = location.origin;
  $('child-title').textContent = 'Child frame "' + name + '"';
  document.title = 'Child frame ' + name + ' — OpenChrome Testbed';

  function state() {
    return {
      name: S.name,
      origin: S.origin,
      url: location.href,
      clicks: S.clicks,
      saved: S.saved,
      inputValue: $('child-input').value,
      checked: $('child-check').checked,
      children: S.children
    };
  }

  function post() {
    var msg = { source: 'tb-frame', name: S.name, state: state() };
    try { if (window.parent !== window) window.parent.postMessage(msg, '*'); } catch (_) { /* ignore */ }
    try { if (window.top !== window.parent) window.top.postMessage(msg, '*'); } catch (_) { /* ignore */ }
  }

  $('child-btn').addEventListener('click', function () {
    S.clicks++;
    $('child-count').textContent = String(S.clicks);
    post();
  });
  $('child-form').addEventListener('submit', function (e) {
    e.preventDefault();
    S.saved = { childName: $('child-input').value, remember: $('child-check').checked };
    $('child-result').textContent = S.saved.childName || '(empty)';
    post();
  });
  $('child-input').addEventListener('input', post);
  $('child-check').addEventListener('change', post);

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.source !== 'tb-frame' || d.name === S.name) return;
    S.children[d.name] = d.state;
    post();
  });

  if (params.get('nested') === '1') {
    var f = document.createElement('iframe');
    f.src = '/frame-child.html?name=inner';
    f.title = 'Inner nested child frame';
    f.className = 'nested-frame';
    f.setAttribute('data-testid', 'frame-inner');
    $('nested-slot').appendChild(f);
  }

  window.__testbed.registerState('frameChild', state);
  post();
})();
