(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var S = {
    divButtonCount: 0,
    selectedState: null,
    fruit: null,
    activeTab: 'profile',
    lastMenuAction: null,
    menuActions: [],
    darkMode: false,
    wifi: true,
    volume: 50,
    treeSelected: null,
    nativeDialogResult: null,
    customModalResult: null,
    tooltipShows: 0,
    toastCount: 0,
    rating: null
  };

  // ------------------------------------------------ div role=button
  var divBtn = $('div-button');
  function activateDiv() {
    S.divButtonCount++;
    $('div-button-count').textContent = String(S.divButtonCount);
  }
  divBtn.addEventListener('click', activateDiv);
  divBtn.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); activateDiv(); }
    if (e.key === ' ') e.preventDefault();
  });
  divBtn.addEventListener('keyup', function (e) {
    if (e.key === ' ') { e.preventDefault(); activateDiv(); }
  });

  // ------------------------------------------------ combobox
  var STATES = ['Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut',
    'Delaware', 'Florida', 'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas',
    'Kentucky', 'Louisiana', 'Maine', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota',
    'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey',
    'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon',
    'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah',
    'Vermont', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming'];
  var slug = function (s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-'); };
  var combo = $('state-combobox');
  var lb = $('state-listbox');
  var matches = [];
  var active = -1;

  function renderOptions() {
    lb.textContent = '';
    matches.forEach(function (name, i) {
      var li = document.createElement('li');
      li.setAttribute('role', 'option');
      li.id = 'state-opt-' + slug(name);
      li.setAttribute('data-testid', 'state-option-' + slug(name));
      li.setAttribute('aria-selected', String(name === S.selectedState));
      if (i === active) li.classList.add('active');
      li.textContent = name;
      lb.appendChild(li);
    });
    if (active >= 0 && matches[active]) {
      combo.setAttribute('aria-activedescendant', 'state-opt-' + slug(matches[active]));
      var el = $('state-opt-' + slug(matches[active]));
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    } else {
      combo.removeAttribute('aria-activedescendant');
    }
  }
  function openList() {
    lb.hidden = matches.length === 0;
    combo.setAttribute('aria-expanded', String(!lb.hidden));
  }
  function closeList() {
    lb.hidden = true;
    active = -1;
    combo.setAttribute('aria-expanded', 'false');
    combo.removeAttribute('aria-activedescendant');
  }
  function filter() {
    var q = combo.value.trim().toLowerCase();
    var starts = STATES.filter(function (s) { return s.toLowerCase().indexOf(q) === 0; });
    var contains = STATES.filter(function (s) { return s.toLowerCase().indexOf(q) > 0; });
    matches = starts.concat(contains);
    active = -1;
    renderOptions();
  }
  function choose(name) {
    S.selectedState = name;
    combo.value = name;
    $('state-selected').textContent = name;
    closeList();
    window.__testbed.log({ type: 'widget', target: 'state-combobox', value: name });
  }
  combo.addEventListener('input', function () {
    filter();
    if (combo.value.trim() === '') closeList(); else openList();
  });
  combo.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (lb.hidden) {
        filter();
        openList();
      }
      if (!matches.length) return;
      if (e.key === 'ArrowDown') active = (active + 1) % matches.length;
      else active = active <= 0 ? matches.length - 1 : active - 1;
      renderOptions();
    } else if (e.key === 'Enter') {
      if (!lb.hidden) {
        e.preventDefault();
        if (active >= 0) choose(matches[active]);
        else if (matches.length === 1) choose(matches[0]);
      }
    } else if (e.key === 'Escape') {
      if (!lb.hidden) { e.preventDefault(); closeList(); } else { combo.value = ''; }
    } else if (e.key === 'Tab') {
      closeList();
    }
  });
  lb.addEventListener('mousedown', function (e) { e.preventDefault(); });
  lb.addEventListener('click', function (e) {
    var opt = e.target.closest('[role=option]');
    if (opt) choose(opt.textContent);
  });
  combo.addEventListener('blur', function () { setTimeout(closeList, 150); });

  // ------------------------------------------------ listbox
  var fruitLb = $('fruit-listbox');
  var fruitOpts = Array.prototype.slice.call(fruitLb.querySelectorAll('[role=option]'));
  function selectFruit(idx) {
    fruitOpts.forEach(function (o, i) {
      o.setAttribute('aria-selected', String(i === idx));
      o.classList.toggle('active', i === idx);
    });
    var o = fruitOpts[idx];
    fruitLb.setAttribute('aria-activedescendant', o.id);
    S.fruit = o.textContent;
    $('fruit-selected').textContent = o.textContent;
    if (o.scrollIntoView) o.scrollIntoView({ block: 'nearest' });
  }
  function fruitIndex() {
    return fruitOpts.findIndex(function (o) { return o.getAttribute('aria-selected') === 'true'; });
  }
  fruitLb.addEventListener('click', function (e) {
    var o = e.target.closest('[role=option]');
    if (!o) return;
    fruitLb.focus();
    selectFruit(fruitOpts.indexOf(o));
  });
  fruitLb.addEventListener('keydown', function (e) {
    var i = fruitIndex();
    var n = fruitOpts.length;
    if (e.key === 'ArrowDown') { e.preventDefault(); selectFruit(i < 0 ? 0 : Math.min(n - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); selectFruit(i < 0 ? 0 : Math.max(0, i - 1)); }
    else if (e.key === 'Home') { e.preventDefault(); selectFruit(0); }
    else if (e.key === 'End') { e.preventDefault(); selectFruit(n - 1); }
    else if (e.key.length === 1 && /[a-z]/i.test(e.key)) {
      var k = e.key.toLowerCase();
      for (var j = 1; j <= n; j++) {
        var idx = (i + j) % n;
        if (fruitOpts[idx].textContent.toLowerCase().indexOf(k) === 0) { selectFruit(idx); break; }
      }
    }
  });

  // ------------------------------------------------ tabs
  var tabs = Array.prototype.slice.call(document.querySelectorAll('#tablist [role=tab]'));
  function selectTab(tab, focus) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute('aria-controls')).hidden = !on;
    });
    S.activeTab = tab.id.replace('tab-', '');
    if (focus) tab.focus();
  }
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { selectTab(t, false); });
    t.addEventListener('keydown', function (e) {
      var n = tabs.length;
      var to = null;
      if (e.key === 'ArrowRight') to = tabs[(i + 1) % n];
      else if (e.key === 'ArrowLeft') to = tabs[(i - 1 + n) % n];
      else if (e.key === 'Home') to = tabs[0];
      else if (e.key === 'End') to = tabs[n - 1];
      if (to) { e.preventDefault(); selectTab(to, true); }
    });
  });

  // ------------------------------------------------ menu button
  var menuBtn = $('menu-button');
  var menu = $('file-menu');
  var items = Array.prototype.slice.call(menu.querySelectorAll('[role=menuitem]'));
  function openMenu(focusIdx) {
    menu.hidden = false;
    menuBtn.setAttribute('aria-expanded', 'true');
    if (focusIdx !== undefined) items[focusIdx].focus();
  }
  function closeMenu(focusButton) {
    menu.hidden = true;
    menuBtn.setAttribute('aria-expanded', 'false');
    if (focusButton) menuBtn.focus();
  }
  function activateItem(item) {
    S.lastMenuAction = item.getAttribute('data-action');
    S.menuActions.push(S.lastMenuAction);
    $('menu-result').textContent = item.textContent;
    closeMenu(true);
  }
  menuBtn.addEventListener('click', function () {
    if (menu.hidden) openMenu(0); else closeMenu(false);
  });
  menuBtn.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); openMenu(0); }
    if (e.key === 'ArrowUp') { e.preventDefault(); openMenu(items.length - 1); }
  });
  menu.addEventListener('click', function (e) {
    var it = e.target.closest('[role=menuitem]');
    if (it) activateItem(it);
  });
  menu.addEventListener('keydown', function (e) {
    var i = items.indexOf(document.activeElement);
    var n = items.length;
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % n].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + n) % n].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); items[n - 1].focus(); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (i >= 0) activateItem(items[i]); }
    else if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); }
    else if (e.key === 'Tab') { closeMenu(false); }
  });
  document.addEventListener('click', function (e) {
    if (!menu.hidden && !e.target.closest('.menu-wrap')) closeMenu(false);
  });

  // ------------------------------------------------ switches
  var dark = $('dark-mode-switch');
  dark.addEventListener('click', function () {
    S.darkMode = dark.getAttribute('aria-checked') !== 'true';
    dark.setAttribute('aria-checked', String(S.darkMode));
  });
  var wifi = $('wifi-switch');
  function toggleWifi() {
    S.wifi = wifi.getAttribute('aria-checked') !== 'true';
    wifi.setAttribute('aria-checked', String(S.wifi));
  }
  wifi.addEventListener('click', toggleWifi);
  wifi.addEventListener('keydown', function (e) {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggleWifi(); }
  });

  // ------------------------------------------------ slider
  var slider = $('volume-slider');
  var track = $('volume-track');
  function setVolume(v) {
    v = Math.max(0, Math.min(100, Math.round(v)));
    S.volume = v;
    slider.setAttribute('aria-valuenow', String(v));
    slider.setAttribute('aria-valuetext', v + '%');
    slider.style.left = v + '%';
    $('volume-fill').style.width = v + '%';
    $('volume-value').textContent = String(v);
  }
  setVolume(50);
  slider.addEventListener('keydown', function (e) {
    var v = S.volume;
    var map = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 };
    if (map[e.key] !== undefined) { e.preventDefault(); setVolume(v + map[e.key]); }
    else if (e.key === 'Home') { e.preventDefault(); setVolume(0); }
    else if (e.key === 'End') { e.preventDefault(); setVolume(100); }
  });
  var dragging = false;
  function fromPointer(e) {
    var r = track.getBoundingClientRect();
    setVolume(((e.clientX - r.left) / r.width) * 100);
  }
  track.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    dragging = true;
    try { track.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    slider.focus();
    fromPointer(e);
    e.preventDefault();
  });
  track.addEventListener('pointermove', function (e) { if (dragging) fromPointer(e); });
  function endDrag(e) {
    if (!dragging) return;
    dragging = false;
    try { track.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  }
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);

  // ------------------------------------------------ tree
  var tree = $('tree');
  var treeItems = Array.prototype.slice.call(tree.querySelectorAll('[role=treeitem]'));
  function isVisible(item) {
    var p = item.parentElement.closest('[role=treeitem]');
    while (p) {
      if (p.getAttribute('aria-expanded') === 'false') return false;
      p = p.parentElement.closest('[role=treeitem]');
    }
    return true;
  }
  function visibleItems() { return treeItems.filter(isVisible); }
  function labelOf(item) { return item.querySelector('.tree-label').textContent; }
  function focusItem(item) {
    treeItems.forEach(function (t) { t.tabIndex = t === item ? 0 : -1; });
    item.focus();
  }
  function selectItem(item) {
    treeItems.forEach(function (t) { t.setAttribute('aria-selected', String(t === item)); });
    S.treeSelected = labelOf(item);
    $('tree-selected').textContent = S.treeSelected;
  }
  function toggleItem(item, open) {
    if (!item.hasAttribute('aria-expanded')) return;
    var next = open === undefined ? item.getAttribute('aria-expanded') !== 'true' : open;
    item.setAttribute('aria-expanded', String(next));
  }
  tree.addEventListener('click', function (e) {
    var label = e.target.closest('.tree-label');
    if (!label) return;
    var item = label.parentElement;
    focusItem(item);
    selectItem(item);
    toggleItem(item);
  });
  tree.addEventListener('keydown', function (e) {
    var item = e.target.closest('[role=treeitem]');
    if (!item) return;
    var vis = visibleItems();
    var i = vis.indexOf(item);
    var handled = true;
    if (e.key === 'ArrowDown') { if (i < vis.length - 1) focusItem(vis[i + 1]); }
    else if (e.key === 'ArrowUp') { if (i > 0) focusItem(vis[i - 1]); }
    else if (e.key === 'Home') focusItem(vis[0]);
    else if (e.key === 'End') focusItem(vis[vis.length - 1]);
    else if (e.key === 'ArrowRight') {
      if (item.getAttribute('aria-expanded') === 'false') toggleItem(item, true);
      else if (item.getAttribute('aria-expanded') === 'true') {
        var child = item.querySelector('[role=group] > [role=treeitem]');
        if (child) focusItem(child);
      }
    } else if (e.key === 'ArrowLeft') {
      if (item.getAttribute('aria-expanded') === 'true') toggleItem(item, false);
      else {
        var parent = item.parentElement.closest('[role=treeitem]');
        if (parent) focusItem(parent);
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      selectItem(item);
      if (e.key === 'Enter') toggleItem(item);
    } else handled = false;
    if (handled) e.preventDefault();
  });

  // ------------------------------------------------ accordion
  var accButtons = Array.prototype.slice.call(document.querySelectorAll('#accordion h3 button'));
  accButtons.forEach(function (b) {
    b.addEventListener('click', function () {
      var open = b.getAttribute('aria-expanded') !== 'true';
      b.setAttribute('aria-expanded', String(open));
      $(b.getAttribute('aria-controls')).hidden = !open;
    });
  });

  // ------------------------------------------------ native dialog
  var dlg = $('native-dialog');
  $('open-native-dialog').addEventListener('click', function () {
    dlg.returnValue = '';
    $('native-dialog-name').value = '';
    dlg.showModal();
  });
  dlg.addEventListener('close', function () {
    var name = $('native-dialog-name').value;
    S.nativeDialogResult = dlg.returnValue === 'confirm' ? 'confirmed: ' + name : 'cancelled';
    $('native-dialog-result').textContent = S.nativeDialogResult;
  });

  // ------------------------------------------------ custom modal with focus trap
  var backdrop = $('custom-modal-backdrop');
  var modal = $('custom-modal');
  var opener = null;
  function focusables() {
    return Array.prototype.slice.call(modal.querySelectorAll('button, input, [href], select, textarea, [tabindex]:not([tabindex="-1"])'))
      .filter(function (el) { return !el.disabled; });
  }
  function openModal() {
    opener = document.activeElement;
    backdrop.hidden = false;
    $('custom-modal-email').focus();
  }
  function closeModal(result) {
    backdrop.hidden = true;
    S.customModalResult = result;
    $('custom-modal-result').textContent = result;
    if (opener && opener.focus) opener.focus();
  }
  $('open-custom-modal').addEventListener('click', openModal);
  $('custom-modal-subscribe').addEventListener('click', function () {
    closeModal('subscribed: ' + $('custom-modal-email').value);
  });
  $('custom-modal-close').addEventListener('click', function () { closeModal('closed'); });
  backdrop.addEventListener('click', function (e) { if (e.target === backdrop) closeModal('dismissed (backdrop)'); });
  modal.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.preventDefault(); closeModal('dismissed (Escape)'); return; }
    if (e.key !== 'Tab') return;
    var f = focusables();
    if (!f.length) return;
    var first = f[0];
    var last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  document.addEventListener('focusin', function (e) {
    if (!backdrop.hidden && !modal.contains(e.target) && !(e.target.closest && e.target.closest('[data-testbed-ui]'))) {
      var f = focusables();
      if (f.length) f[0].focus();
    }
  });

  // ------------------------------------------------ tooltip
  var tipTrigger = $('tooltip-trigger');
  var tip = $('tooltip');
  var wrap = tipTrigger.parentElement;
  function showTip() { if (tip.hidden) { tip.hidden = false; S.tooltipShows++; } }
  function hideTip() { tip.hidden = true; }
  wrap.addEventListener('mouseenter', showTip);
  wrap.addEventListener('mouseleave', function () { if (document.activeElement !== tipTrigger) hideTip(); });
  tipTrigger.addEventListener('focus', showTip);
  tipTrigger.addEventListener('blur', hideTip);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hideTip(); });

  // ------------------------------------------------ toast
  var toastTimer = null;
  $('toast-trigger').addEventListener('click', function () {
    var region = $('toast-region');
    var t = region.querySelector('.toast');
    if (!t) {
      t = document.createElement('div');
      t.className = 'toast';
      t.setAttribute('role', 'status');
      t.setAttribute('data-testid', 'toast');
      region.appendChild(t);
    }
    S.toastCount++;
    t.textContent = 'Settings saved (' + S.toastCount + ')';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.remove(); }, 4000);
  });

  // ------------------------------------------------ rating
  $('rating').addEventListener('change', function (e) {
    S.rating = Number(e.target.value);
    $('rating-value').textContent = S.rating + (S.rating === 1 ? ' star' : ' stars');
  });

  window.__testbed.registerState('widgets', function () {
    var acc = {};
    accButtons.forEach(function (b) { acc[b.textContent.trim().toLowerCase()] = b.getAttribute('aria-expanded') === 'true'; });
    var expanded = {};
    treeItems.forEach(function (t) {
      if (t.hasAttribute('aria-expanded')) expanded[t.getAttribute('data-testid')] = t.getAttribute('aria-expanded') === 'true';
    });
    return Object.assign({}, S, {
      comboboxValue: combo.value,
      comboboxExpanded: combo.getAttribute('aria-expanded') === 'true',
      comboboxOptions: lb.hidden ? [] : matches.slice(),
      menuOpen: !menu.hidden,
      treeExpanded: expanded,
      accordion: acc,
      detailsOpen: $('details-faq').open,
      nativeDialogOpen: dlg.open,
      customModalOpen: !backdrop.hidden,
      tooltipVisible: !tip.hidden,
      toastVisible: !!document.querySelector('#toast-region .toast')
    });
  });
})();
