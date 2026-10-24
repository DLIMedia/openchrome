(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var r2 = function (n) { return Math.round(n * 100) / 100; };
  var S = {
    clicks: 0,
    dblclicks: 0,
    tripleClickSelection: null,
    modifierClicks: [],
    hold: null,
    contextAction: null,
    contextOpenedAt: null,
    hoverMenuChoice: null,
    sortableMoves: 0,
    drawing: { strokes: 0, events: [] },
    gridClicks: [],
    keys: [],
    keyRepeats: 0,
    obscured: { coveredBtn: 0, overlay: 0, partialBtn: 0, partialOverlay: 0, last: null },
    tinyClicks: 0,
    edgeClicks: 0,
    moving: { moves: 0, clicks: 0 },
    selection: ''
  };

  // ------------------------------------------------ clicks
  $('click-counter').addEventListener('click', function () {
    S.clicks++;
    $('click-count').textContent = String(S.clicks);
    $('click-counter').textContent = 'Clicked ' + S.clicks + (S.clicks === 1 ? ' time' : ' times');
  });
  $('dblclick-target').addEventListener('dblclick', function () {
    S.dblclicks++;
    $('dblclick-count').textContent = String(S.dblclicks);
  });
  $('triple-click-para').addEventListener('click', function (e) {
    if (e.detail !== 3) return;
    setTimeout(function () {
      S.tripleClickSelection = String(window.getSelection()).trim();
      $('triple-click-selection').textContent = S.tripleClickSelection || '(empty)';
    }, 0);
  });

  var BUTTONS = ['left', 'middle', 'right', 'back', 'forward'];
  function modClick(e) {
    if (e.type === 'auxclick' && e.button === 2) return;
    var parts = [];
    if (e.ctrlKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    if (e.metaKey) parts.push('Meta');
    var desc = (parts.length ? parts.join('+') + '+' : '') + (BUTTONS[e.button] || 'button' + e.button) + ' click';
    S.modifierClicks.push({ button: e.button, ctrlKey: e.ctrlKey, altKey: e.altKey, shiftKey: e.shiftKey, metaKey: e.metaKey, desc: desc });
    $('modifier-result').textContent = desc;
  }
  var modTarget = $('modifier-target');
  modTarget.addEventListener('click', modClick);
  modTarget.addEventListener('auxclick', modClick);
  modTarget.addEventListener('mousedown', function (e) { if (e.button === 1) e.preventDefault(); });

  var holdBtn = $('hold-btn');
  var holdStart = null;
  var holdTimer = null;
  holdBtn.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    holdStart = performance.now();
    $('hold-result').textContent = 'holding…';
    holdTimer = setTimeout(function () {
      S.hold = 'held';
      $('hold-result').textContent = 'held for 1 second';
    }, 1000);
  });
  function endHold() {
    if (holdStart === null) return;
    var ms = Math.round(performance.now() - holdStart);
    clearTimeout(holdTimer);
    holdStart = null;
    if (ms < 1000) {
      S.hold = 'released early';
      $('hold-result').textContent = 'released too early (' + ms + ' ms)';
    } else {
      S.hold = 'held';
      $('hold-result').textContent = 'held for ' + ms + ' ms';
    }
  }
  holdBtn.addEventListener('pointerup', endHold);
  holdBtn.addEventListener('pointerleave', endHold);

  // ------------------------------------------------ context menu
  var area = $('context-area');
  var cmenu = $('context-menu');
  function closeContext() { cmenu.hidden = true; }
  area.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    var rect = area.getBoundingClientRect();
    S.contextOpenedAt = { x: r2(e.clientX - rect.left), y: r2(e.clientY - rect.top) };
    cmenu.style.left = e.pageX + 'px';
    cmenu.style.top = e.pageY + 'px';
    cmenu.hidden = false;
    var first = cmenu.querySelector('button');
    if (first) first.focus({ preventScroll: true });
  });
  cmenu.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    S.contextAction = b.getAttribute('data-action');
    $('context-result').textContent = b.textContent;
    closeContext();
  });
  cmenu.addEventListener('keydown', function (e) {
    var items = Array.prototype.slice.call(cmenu.querySelectorAll('button'));
    var i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
  });
  document.addEventListener('mousedown', function (e) {
    if (!cmenu.hidden && !cmenu.contains(e.target)) closeContext();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeContext(); });

  // ------------------------------------------------ hover menu
  document.querySelector('.hover-menu').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-item]');
    if (!b) return;
    S.hoverMenuChoice = b.getAttribute('data-item');
    $('hover-menu-result').textContent = b.textContent;
  });

  // ------------------------------------------------ HTML5 drag and drop
  var zones = Array.prototype.slice.call(document.querySelectorAll('.zone[data-zone]'));
  var cards = Array.prototype.slice.call(document.querySelectorAll('.dnd-card'));
  function placement() {
    var out = {};
    cards.forEach(function (c) { out[c.id] = c.parentElement.getAttribute('data-zone'); });
    return out;
  }
  function showPlacement() {
    var p = placement();
    $('dnd-result').textContent = Object.keys(p).map(function (k) { return k + '→' + p[k]; }).join(', ');
  }
  cards.forEach(function (c) {
    c.addEventListener('dragstart', function (e) {
      e.dataTransfer.setData('text/plain', c.id);
      e.dataTransfer.effectAllowed = 'move';
      c.classList.add('dragging');
    });
    c.addEventListener('dragend', function () { c.classList.remove('dragging'); });
  });
  zones.forEach(function (z) {
    z.addEventListener('dragover', function (e) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    });
    z.addEventListener('dragenter', function (e) { e.preventDefault(); z.classList.add('over'); });
    z.addEventListener('dragleave', function (e) {
      if (!e.relatedTarget || !z.contains(e.relatedTarget)) z.classList.remove('over');
    });
    z.addEventListener('drop', function (e) {
      e.preventDefault();
      z.classList.remove('over');
      var id = e.dataTransfer.getData('text/plain');
      var card = id && document.getElementById(id);
      if (!card || cards.indexOf(card) === -1) return;
      var before = null;
      var siblings = Array.prototype.slice.call(z.querySelectorAll('.dnd-card')).filter(function (s) { return s !== card; });
      for (var i = 0; i < siblings.length; i++) {
        var r = siblings[i].getBoundingClientRect();
        if (e.clientY < r.top + r.height / 2) { before = siblings[i]; break; }
      }
      z.insertBefore(card, before);
      showPlacement();
      window.__testbed.log({ type: 'dnd-moved', target: id, zone: z.getAttribute('data-zone') });
    });
  });
  showPlacement();

  // ------------------------------------------------ pointer-based sortable
  var list = $('sortable-list');
  var dragItem = null;
  function order() {
    return Array.prototype.map.call(list.children, function (li) { return li.getAttribute('data-id'); });
  }
  function showOrder() { $('sortable-order').textContent = order().join(', '); }
  list.addEventListener('pointerdown', function (e) {
    var li = e.target.closest('li');
    if (!li || e.button !== 0) return;
    e.preventDefault();
    dragItem = li;
    li.classList.add('lifted');
    try { list.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  });
  list.addEventListener('pointermove', function (e) {
    if (!dragItem) return;
    var others = Array.prototype.filter.call(list.children, function (li) { return li !== dragItem; });
    var before = null;
    for (var i = 0; i < others.length; i++) {
      var r = others[i].getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) { before = others[i]; break; }
    }
    if (dragItem.nextElementSibling !== before || (before === null && list.lastElementChild !== dragItem)) {
      list.insertBefore(dragItem, before);
    }
  });
  function drop(e) {
    if (!dragItem) return;
    dragItem.classList.remove('lifted');
    dragItem = null;
    try { list.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    S.sortableMoves++;
    showOrder();
    window.__testbed.log({ type: 'sortable-drop', target: 'sortable-list', order: order() });
  }
  list.addEventListener('pointerup', drop);
  list.addEventListener('pointercancel', drop);
  showOrder();

  // ------------------------------------------------ canvases
  function canvasPoint(canvas, e) {
    var rect = canvas.getBoundingClientRect();
    var x = (e.clientX - rect.left - canvas.clientLeft) * (canvas.width / canvas.clientWidth);
    var y = (e.clientY - rect.top - canvas.clientTop) * (canvas.height / canvas.clientHeight);
    return { x: r2(x), y: r2(y) };
  }
  var pad = $('drawing-pad');
  var ctx = pad.getContext('2d');
  var drawing = false;
  var strokePoints = 0;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#1d4ed8';
  pad.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    e.preventDefault();
    drawing = true;
    strokePoints = 1;
    try { pad.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    var p = canvasPoint(pad, e);
    S.drawing.events.push({ type: 'down', x: p.x, y: p.y });
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 0.01, p.y + 0.01);
    ctx.stroke();
  });
  pad.addEventListener('pointermove', function (e) {
    if (!drawing) return;
    var p = canvasPoint(pad, e);
    strokePoints++;
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  });
  function endStroke(e) {
    if (!drawing) return;
    drawing = false;
    var p = canvasPoint(pad, e);
    S.drawing.events.push({ type: 'up', x: p.x, y: p.y, points: strokePoints });
    S.drawing.strokes++;
    if (S.drawing.events.length > 500) S.drawing.events.splice(0, S.drawing.events.length - 500);
    $('drawing-strokes').textContent = String(S.drawing.strokes);
    var down = S.drawing.events[S.drawing.events.length - 2];
    $('drawing-last').textContent = 'Last stroke: (' + down.x + ', ' + down.y + ') → (' + p.x + ', ' + p.y + '), ' + strokePoints + ' points';
  }
  pad.addEventListener('pointerup', endStroke);
  pad.addEventListener('pointercancel', endStroke);
  $('drawing-clear').addEventListener('click', function () {
    ctx.clearRect(0, 0, pad.width, pad.height);
    S.drawing = { strokes: 0, events: [] };
    $('drawing-strokes').textContent = '0';
    $('drawing-last').textContent = 'No strokes yet';
  });

  var grid = $('grid-canvas');
  var g = grid.getContext('2d');
  function drawGrid() {
    g.clearRect(0, 0, grid.width, grid.height);
    g.strokeStyle = '#e2e8f0';
    g.fillStyle = '#64748b';
    g.font = '10px sans-serif';
    g.lineWidth = 1;
    for (var x = 0; x <= grid.width; x += 50) {
      g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, grid.height); g.stroke();
    }
    for (var y = 0; y <= grid.height; y += 50) {
      g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(grid.width, y + 0.5); g.stroke();
    }
    for (x = 0; x < grid.width; x += 50) {
      for (y = 0; y < grid.height; y += 50) g.fillText(x + ',' + y, x + 3, y + 12);
    }
  }
  drawGrid();
  grid.addEventListener('click', function (e) {
    var p = canvasPoint(grid, e);
    S.gridClicks.push(p);
    if (S.gridClicks.length > 100) S.gridClicks.shift();
    drawGrid();
    g.strokeStyle = '#dc2626';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(p.x - 8, p.y); g.lineTo(p.x + 8, p.y); g.moveTo(p.x, p.y - 8); g.lineTo(p.x, p.y + 8); g.stroke();
    $('grid-result').textContent = '(' + Math.round(p.x) + ', ' + Math.round(p.y) + ') exact (' + p.x + ', ' + p.y + ')';
  });

  // ------------------------------------------------ keyboard capture pad
  var keypad = $('keypad');
  var keylog = $('keypad-log');
  function comboOf(e) {
    var parts = [];
    if (e.ctrlKey) parts.push('Ctrl');
    if (e.altKey) parts.push('Alt');
    if (e.shiftKey) parts.push('Shift');
    if (e.metaKey) parts.push('Meta');
    var k = e.key;
    var modNames = { Control: 'Ctrl', Alt: 'Alt', Shift: 'Shift', Meta: 'Meta' };
    if (modNames[k]) {
      if (parts.indexOf(modNames[k]) === -1) parts.push(modNames[k]);
      return parts.join('+');
    }
    if (!k || k === 'Unidentified') k = e.code;
    if (k === ' ') k = 'Space';
    else if (k.length === 1) k = k.toUpperCase();
    parts.push(k);
    return parts.join('+');
  }
  keypad.addEventListener('keydown', function (e) {
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) return;
    e.preventDefault();
    var combo = comboOf(e);
    if (e.repeat) S.keyRepeats++;
    S.keys.push({ combo: combo, key: e.key, code: e.code, repeat: e.repeat });
    if (S.keys.length > 300) S.keys.shift();
    $('keypad-last').textContent = combo;
    $('keypad-repeats').textContent = String(S.keyRepeats);
    var li = document.createElement('li');
    li.textContent = combo + (e.repeat ? ' (repeat)' : '') + '  [key=' + JSON.stringify(e.key) + ' code=' + e.code + ']';
    keylog.appendChild(li);
    while (keylog.children.length > 100) keylog.removeChild(keylog.firstChild);
    keylog.scrollTop = keylog.scrollHeight;
  });
  $('keypad-clear').addEventListener('click', function () {
    S.keys = [];
    S.keyRepeats = 0;
    keylog.textContent = '';
    $('keypad-last').textContent = 'none';
    $('keypad-repeats').textContent = '0';
  });

  // ------------------------------------------------ obscured
  function hit(key, label) {
    return function () {
      S.obscured[key]++;
      S.obscured.last = key;
      $('obscured-result').textContent = label + ' received the click';
    };
  }
  $('covered-btn').addEventListener('click', hit('coveredBtn', 'Covered button'));
  $('overlay').addEventListener('click', hit('overlay', 'Overlay'));
  $('partial-covered-btn').addEventListener('click', hit('partialBtn', 'Partially covered button'));
  $('partial-overlay').addEventListener('click', hit('partialOverlay', 'Partial overlay'));

  // ------------------------------------------------ awkward targets
  $('tiny-btn').addEventListener('click', function () {
    S.tinyClicks++;
    $('tiny-count').textContent = String(S.tinyClicks);
  });
  $('edge-btn').addEventListener('click', function () {
    S.edgeClicks++;
    $('edge-count').textContent = String(S.edgeClicks);
  });
  var mover = $('moving-btn');
  var movingArea = $('moving-area');
  mover.addEventListener('mouseenter', function () {
    if (S.moving.moves > 0) return;
    S.moving.moves++;
    var left = movingArea.clientWidth - mover.offsetWidth - 30;
    mover.style.left = Math.max(200, left) + 'px';
    mover.style.top = '80px';
    $('moving-moves').textContent = String(S.moving.moves);
  });
  mover.addEventListener('click', function () {
    S.moving.clicks++;
    $('moving-clicks').textContent = String(S.moving.clicks);
  });

  // ------------------------------------------------ selection
  document.addEventListener('selectionchange', function () {
    var s = String(window.getSelection() || '');
    S.selection = s;
    $('selection-output').textContent = s ? s : 'none';
  });

  window.__testbed.registerState('interactions', function () {
    return Object.assign({}, S, {
      contextMenuOpen: !$('context-menu').hidden,
      dnd: placement(),
      sortableOrder: order(),
      moving: Object.assign({}, S.moving, { left: mover.style.left, top: mover.style.top })
    });
  });
})();
