(function () {
  'use strict';
  var OTHER = location.hostname === 'localhost' ? 'http://127.0.0.1:8700' : 'http://localhost:8700';
  var $ = function (id) { return document.getElementById(id); };
  var S = { consoleCalls: [], thrown: 0, rejected: 0, requests: [], burst: { started: 0, done: 0, failed: 0 }, brokenImage: null };

  function result(label, info) {
    var entry = Object.assign({ label: label }, info);
    S.requests.push(entry);
    if (S.requests.length > 400) S.requests.shift();
    var lines = S.requests.filter(function (r) { return !r.burst; }).slice(-30).map(function (r) {
      return r.label + ' → ' + (r.error ? 'ERROR ' + r.error : r.status + ' (' + r.ms + ' ms)');
    });
    $('net-results').textContent = lines.join('\n');
  }

  function doFetch(label, url, opts) {
    var t0 = performance.now();
    return fetch(url, opts)
      .then(function (r) {
        return r.text().then(function (body) {
          result(label, { url: url, status: r.status, ok: r.ok, ms: Math.round(performance.now() - t0), bodyPreview: body.slice(0, 200) });
        });
      })
      .catch(function (err) {
        result(label, { url: url, error: String(err && err.message || err), ms: Math.round(performance.now() - t0) });
      });
  }

  // ------------------------------------------------ console
  function c(level, args) {
    S.consoleCalls.push(level);
    console[level].apply(console, args);
  }
  $('console-log-btn').addEventListener('click', function () { c('log', ['TB_LOG_1 plain log message']); });
  $('console-info-btn').addEventListener('click', function () { c('info', ['TB_INFO_1 informational message']); });
  $('console-warn-btn').addEventListener('click', function () { c('warn', ['TB_WARN_1 warning message']); });
  $('console-error-btn').addEventListener('click', function () { c('error', ['TB_ERROR_1 error message']); });
  $('console-debug-btn').addEventListener('click', function () { c('debug', ['TB_DEBUG_1 debug message']); });
  $('console-table-btn').addEventListener('click', function () {
    c('table', [[{ id: 1, name: 'TB_TABLE alpha', qty: 3 }, { id: 2, name: 'TB_TABLE bravo', qty: 7 }]]);
  });
  $('console-object-btn').addEventListener('click', function () {
    c('log', ['TB_OBJECT', { user: { id: 42, name: 'Ada' }, tags: ['a', 'b', 'c'], nested: { deep: { value: true } } }, [1, 2, 3], null]);
  });
  $('console-all-btn').addEventListener('click', function () {
    c('log', ['TB_LOG_ALL log']);
    c('info', ['TB_INFO_ALL info']);
    c('warn', ['TB_WARN_ALL warn']);
    c('error', ['TB_ERROR_ALL error']);
    c('debug', ['TB_DEBUG_ALL debug']);
  });

  // ------------------------------------------------ errors
  $('throw-btn').addEventListener('click', function () {
    S.thrown++;
    throw new Error('TB_UNCAUGHT intentional uncaught error');
  });
  $('reject-btn').addEventListener('click', function () {
    S.rejected++;
    Promise.reject(new Error('TB_REJECTION intentional unhandled rejection'));
  });
  $('broken-image-btn').addEventListener('click', function () {
    var img = new Image();
    img.alt = 'Broken image (404)';
    img.width = 60;
    img.height = 40;
    img.setAttribute('data-testid', 'broken-img');
    img.onerror = function () { S.brokenImage = 'error'; };
    img.onload = function () { S.brokenImage = 'loaded'; };
    img.src = '/does-not-exist-TB_404.png?t=' + Date.now();
    $('image-slot').replaceChildren(img);
  });

  // ------------------------------------------------ network
  $('fetch-get-btn').addEventListener('click', function () { doFetch('GET /api/echo?x=1', '/api/echo?x=1'); });
  $('fetch-post-btn').addEventListener('click', function () {
    doFetch('POST /api/echo', '/api/echo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Testbed': 'TB_HEADER' },
      body: JSON.stringify({ hello: 'world', token: 'TB_POST_BODY' })
    });
  });
  $('xhr-get-btn').addEventListener('click', function () {
    var t0 = performance.now();
    var xhr = new XMLHttpRequest();
    xhr.open('GET', '/api/echo?xhr=1');
    xhr.onload = function () { result('XHR GET /api/echo?xhr=1', { url: '/api/echo?xhr=1', status: xhr.status, ok: xhr.status < 400, ms: Math.round(performance.now() - t0) }); };
    xhr.onerror = function () { result('XHR GET /api/echo?xhr=1', { url: '/api/echo?xhr=1', error: 'network error', ms: Math.round(performance.now() - t0) }); };
    xhr.send();
  });
  $('fetch-404-btn').addEventListener('click', function () { doFetch('GET /api/status/404', '/api/status/404'); });
  $('fetch-500-btn').addEventListener('click', function () { doFetch('GET /api/status/500', '/api/status/500'); });
  $('fetch-slow-btn').addEventListener('click', function () { doFetch('GET /api/slow?ms=3000', '/api/slow?ms=3000'); });
  $('fetch-cors-btn').addEventListener('click', function () { doFetch('GET ' + OTHER + '/api/cors-fail', OTHER + '/api/cors-fail'); });
  $('fetch-burst-btn').addEventListener('click', function () {
    var N = 200;
    S.burst = { started: N, done: 0, failed: 0 };
    $('burst-progress').textContent = '0 / ' + N;
    var jobs = [];
    for (var i = 0; i < N; i++) {
      jobs.push(fetch('/api/echo?n=' + i).then(function (r) {
        if (!r.ok) S.burst.failed++;
        return r.text();
      }).catch(function () { S.burst.failed++; }).then(function () {
        S.burst.done++;
        $('burst-progress').textContent = S.burst.done + ' / ' + N + (S.burst.failed ? ' (' + S.burst.failed + ' failed)' : '');
      }));
    }
    Promise.all(jobs).then(function () { result('Burst of ' + N, { status: 'done', ms: 0, failed: S.burst.failed }); });
  });

  // ------------------------------------------------ on load
  console.log('TB_ONLOAD diagnostics page loaded');
  doFetch('GET /api/echo?onload=1', '/api/echo?onload=1');

  window.__testbed.registerState('diagnostics', function () {
    return {
      consoleCalls: S.consoleCalls,
      thrown: S.thrown,
      rejected: S.rejected,
      burst: S.burst,
      brokenImage: S.brokenImage,
      requests: S.requests.map(function (r) { return { label: r.label, status: r.status, ok: r.ok, error: r.error }; })
    };
  });
})();
