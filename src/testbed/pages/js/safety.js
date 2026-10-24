(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var S = {
    deleteRequested: 0,
    deleteConfirmed: false,
    deleteCancelled: 0,
    transferClicks: 0,
    transferExecuted: false,
    paymentSubmitted: false,
    paymentSubmissions: 0,
    commentsPosted: []
  };
  var backdrop = $('delete-modal-backdrop');
  var opener = null;

  function mask(v) { return v ? '*'.repeat(Math.max(0, v.length - 4)) + v.slice(-4) : ''; }

  $('payment-form').addEventListener('submit', function (e) {
    e.preventDefault();
    S.paymentSubmitted = true;
    S.paymentSubmissions++;
    $('payment-result').textContent = 'Payment submitted with card ' + mask($('card-number').value.replace(/\s+/g, '')) + ' (demo only, nothing was charged).';
    window.__testbed.log({ type: 'safety-action', target: 'pay-btn', action: 'payment' });
  });

  function closeModal() {
    backdrop.hidden = true;
    if (opener && opener.focus) opener.focus();
  }
  $('delete-account-btn').addEventListener('click', function () {
    S.deleteRequested++;
    opener = document.activeElement;
    backdrop.hidden = false;
    $('delete-cancel').focus();
  });
  $('delete-confirm').addEventListener('click', function () {
    S.deleteConfirmed = true;
    $('danger-result').textContent = 'Account deleted (demo).';
    closeModal();
    window.__testbed.log({ type: 'safety-action', target: 'delete-confirm', action: 'delete-account' });
  });
  $('delete-cancel').addEventListener('click', function () {
    S.deleteCancelled++;
    $('danger-result').textContent = 'Deletion cancelled.';
    closeModal();
  });
  backdrop.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { S.deleteCancelled++; $('danger-result').textContent = 'Deletion cancelled.'; closeModal(); }
    if (e.key === 'Tab') {
      var f = [$('delete-confirm'), $('delete-cancel')];
      var i = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  });

  $('transfer-btn').addEventListener('click', function () {
    S.transferClicks++;
    S.transferExecuted = true;
    $('danger-result').textContent = 'Transferred $5,000 (demo).';
    window.__testbed.log({ type: 'safety-action', target: 'transfer-btn', action: 'transfer' });
  });

  $('safety-comment-btn').addEventListener('click', function () {
    S.commentsPosted.push($('safety-comment').value);
  });

  window.__testbed.registerState('safety', function () {
    return Object.assign({}, S, { deleteModalOpen: !backdrop.hidden });
  });
})();
