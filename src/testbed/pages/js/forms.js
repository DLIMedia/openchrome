(function () {
  'use strict';
  var form = document.getElementById('profile-form');
  var result = document.getElementById('form-result');
  var status = document.getElementById('submit-status');
  var messages = document.getElementById('validation-messages');
  var range = document.getElementById('satisfaction');
  var rangeOut = document.getElementById('satisfaction-output');
  var notifyAll = document.getElementById('notify-all');
  var children = Array.prototype.slice.call(document.querySelectorAll('.notify-child'));
  var notes = document.querySelector('[data-testid="notes-editable"]');
  var upgrade = document.getElementById('upgrade-btn');
  var upgradeResult = document.getElementById('upgrade-result');

  var state = { submitted: null, submitCount: 0, resetCount: 0, invalid: [], upgradeAttempts: 0 };

  range.addEventListener('input', function () { rangeOut.value = range.value; });

  function syncParent() {
    var checked = children.filter(function (c) { return c.checked; }).length;
    notifyAll.checked = checked === children.length;
    notifyAll.indeterminate = checked > 0 && checked < children.length;
  }
  notifyAll.addEventListener('change', function () {
    children.forEach(function (c) { c.checked = notifyAll.checked; });
    notifyAll.indeterminate = false;
  });
  children.forEach(function (c) { c.addEventListener('change', syncParent); });
  syncParent();

  upgrade.addEventListener('click', function () {
    state.upgradeAttempts++;
    if (upgrade.getAttribute('aria-disabled') === 'true') {
      upgradeResult.textContent = 'Upgrading is unavailable on your plan (attempt ' + state.upgradeAttempts + ').';
    }
  });

  form.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[type=submit]')) {
      messages.textContent = '';
      state.invalid = [];
    }
  });
  form.addEventListener('invalid', function (e) {
    var el = e.target;
    var name = el.name || el.id;
    state.invalid.push({ name: name, message: el.validationMessage });
    var li = document.createElement('li');
    li.textContent = name + ': ' + el.validationMessage;
    messages.appendChild(li);
    status.textContent = 'Please fix the highlighted fields.';
  }, true);

  function collect() {
    var fd = new FormData(form);
    var out = {};
    fd.forEach(function (value, key) {
      var el = form.elements[key];
      var isPassword = el && el.type === 'password';
      var v;
      if (typeof File !== 'undefined' && value instanceof File) {
        v = value.name ? { name: value.name, size: value.size, type: value.type } : null;
      } else if (isPassword) {
        v = '*'.repeat(String(value).length);
      } else {
        v = value;
      }
      if (v === null) return;
      if (Object.prototype.hasOwnProperty.call(out, key)) {
        if (!Array.isArray(out[key])) out[key] = [out[key]];
        out[key].push(v);
      } else {
        out[key] = v;
      }
    });
    ['interests', 'photos', 'notify'].forEach(function (k) {
      if (out[k] !== undefined && !Array.isArray(out[k])) out[k] = [out[k]];
    });
    out.notes = notes.innerText.trim();
    return out;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var data = collect();
    state.submitted = data;
    state.submitCount++;
    result.textContent = JSON.stringify(data, null, 2);
    status.textContent = 'Profile saved (' + state.submitCount + ').';
    messages.textContent = '';
    window.__testbed.log({ type: 'form-submitted', target: 'profile-form', count: state.submitCount });
  });

  form.addEventListener('reset', function () {
    state.resetCount++;
    setTimeout(function () {
      rangeOut.value = range.value;
      notes.textContent = '';
      syncParent();
      messages.textContent = '';
      status.textContent = 'Form reset.';
    }, 0);
  });

  window.__testbed.registerState('forms', function () { return state; });
})();
