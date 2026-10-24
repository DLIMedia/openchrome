(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var S = { alerts: 0, delayedAlerts: 0, confirms: [], prompts: [], beforeunloadEnabled: false, beforeunloadFired: 0, popups: [], history: [] };
  var popup = null;

  function note(entry) {
    S.history.push(entry);
    $('dialog-log').textContent = S.history.map(function (h) { return JSON.stringify(h); }).join('\n');
    window.__testbed.log(Object.assign({ type: 'dialog-result' }, entry));
  }

  $('alert-btn').addEventListener('click', function () {
    alert('Hello from the OpenChrome testbed! (TB_ALERT)');
    S.alerts++;
    $('alert-result').textContent = 'dismissed ' + S.alerts + (S.alerts === 1 ? ' time' : ' times');
    note({ kind: 'alert' });
  });

  $('alert-delayed-btn').addEventListener('click', function () {
    $('alert-delayed-result').textContent = 'waiting…';
    setTimeout(function () {
      alert('Delayed alert after 2 seconds (TB_ALERT_DELAYED)');
      S.delayedAlerts++;
      $('alert-delayed-result').textContent = 'dismissed';
      note({ kind: 'alert-delayed' });
    }, 2000);
  });

  $('confirm-btn').addEventListener('click', function () {
    var ok = confirm('Do you want to apply the changes? (TB_CONFIRM)');
    S.confirms.push(ok);
    $('confirm-result').textContent = ok ? 'confirmed' : 'cancelled';
    note({ kind: 'confirm', result: ok });
  });

  $('prompt-btn').addEventListener('click', function () {
    var v = prompt('What is your name? (TB_PROMPT)', 'Ada');
    S.prompts.push(v);
    $('prompt-result').textContent = v === null ? 'cancelled' : 'answered: ' + v;
    note({ kind: 'prompt', result: v });
  });

  function onBeforeUnload(e) {
    S.beforeunloadFired++;
    e.preventDefault();
    e.returnValue = '';
    return '';
  }
  $('beforeunload-toggle').addEventListener('change', function (e) {
    S.beforeunloadEnabled = e.target.checked;
    if (S.beforeunloadEnabled) window.addEventListener('beforeunload', onBeforeUnload);
    else window.removeEventListener('beforeunload', onBeforeUnload);
  });
  $('reload-btn').addEventListener('click', function () { location.reload(); });

  $('popup-btn').addEventListener('click', function () {
    popup = window.open('/frame-child.html?name=popup', 'tb_popup', 'width=520,height=420');
    var entry = { kind: 'popup', blocked: !popup };
    S.popups.push(entry);
    $('popup-result').textContent = popup ? 'popup opened' : 'popup blocked';
    note(entry);
  });
  $('new-tab-btn').addEventListener('click', function () {
    var w = window.open('/forms.html', '_blank');
    var entry = { kind: 'new-tab', blocked: !w };
    S.popups.push(entry);
    $('popup-result').textContent = w ? 'new tab opened' : 'new tab blocked';
    note(entry);
  });
  $('close-popup-btn').addEventListener('click', function () {
    if (popup && !popup.closed) {
      popup.close();
      $('popup-result').textContent = 'popup closed';
    } else {
      $('popup-result').textContent = 'no open popup';
    }
  });

  window.__testbed.registerState('dialogs', function () {
    return Object.assign({}, S, { popupOpen: !!(popup && !popup.closed) });
  });
})();
