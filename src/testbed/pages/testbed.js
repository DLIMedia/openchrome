/*
 * OpenChrome testbed verification API.
 *
 * Load as a classic script in <head> (no defer/module) so the capture-phase
 * listeners are installed before any page script runs. Exposes
 * window.__testbed (see README contract) and renders a small fixed event-log
 * panel. Must never throw and must not depend on page markup.
 */
(function () {
  'use strict';
  if (window.__testbed) return;

  var MAX_EVENTS = 2000;
  var PANEL_LINES = 12;
  var WHEEL_THROTTLE_MS = 50;

  var events = [];
  var providers = Object.create(null);
  var display = new WeakMap();
  var wheelLast = new Map();
  var dragEntered = new Set();
  var lastDragT = -Infinity;

  function now() {
    return Math.round(performance.now());
  }

  function isElement(n) {
    return !!n && n.nodeType === 1;
  }

  function eventPath(e) {
    try {
      var p = e.composedPath();
      if (p && p.length) return p;
    } catch (_) { /* ignore */ }
    var out = [];
    var n = e.target;
    while (n) {
      out.push(n);
      n = n.parentNode || n.host || null;
    }
    return out;
  }

  function inTestbedUI(path) {
    for (var i = 0; i < path.length; i++) {
      var n = path[i];
      if (isElement(n) && n.hasAttribute('data-testbed-ui')) return true;
    }
    return false;
  }

  // target = nearest ancestor-or-self data-testid, else nearest #id, else tag.
  function describe(path) {
    var first = null;
    var i, n;
    for (i = 0; i < path.length; i++) {
      n = path[i];
      if (!isElement(n)) continue;
      if (!first) first = n;
      var tid = n.getAttribute('data-testid');
      if (tid) return { target: tid, disp: '#' + tid, el: first };
    }
    for (i = 0; i < path.length; i++) {
      n = path[i];
      if (isElement(n) && n.id) return { target: '#' + n.id, disp: '#' + n.id, el: first };
    }
    if (first) {
      var tag = first.tagName.toLowerCase();
      return { target: tag, disp: tag, el: first };
    }
    var t = path[0];
    if (t === document) return { target: 'document', disp: 'document', el: null };
    if (t === window) return { target: 'window', disp: 'window', el: null };
    return { target: 'unknown', disp: 'unknown', el: null };
  }

  function readValue(el) {
    if (!el) return undefined;
    try {
      var tag = el.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        if (tag === 'INPUT' && (el.type || '').toLowerCase() === 'password') {
          return '***' + String(el.value.length);
        }
        return el.value;
      }
      if (el.isContentEditable) {
        var host = el;
        while (host.parentElement && host.parentElement.isContentEditable) host = host.parentElement;
        return host.innerText;
      }
      if (typeof el.value === 'string') return el.value;
    } catch (_) { /* ignore */ }
    return undefined;
  }

  function modsOf(e) {
    return { ctrlKey: !!e.ctrlKey, shiftKey: !!e.shiftKey, altKey: !!e.altKey, metaKey: !!e.metaKey };
  }

  function push(entry, disp) {
    events.push(entry);
    if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
    display.set(entry, disp || entry.target);
    scheduleRender();
  }

  function record(e) {
    try {
      var path = eventPath(e);
      if (inTestbedUI(path)) return;
      var d = describe(path);
      var type = e.type;
      var t = now();

      if (type === 'wheel') {
        var last = wheelLast.get(d.target);
        if (last !== undefined && t - last < WHEEL_THROTTLE_MS) return;
        wheelLast.set(d.target, t);
      }
      if (type === 'dragstart') {
        dragEntered.clear();
        lastDragT = t;
      } else if (type === 'dragenter') {
        if (t - lastDragT > 1000) dragEntered.clear();
        lastDragT = t;
        if (dragEntered.has(d.target)) return;
        dragEntered.add(d.target);
      }

      var entry = { type: type, target: d.target, isTrusted: !!e.isTrusted, t: t };

      if (typeof MouseEvent !== 'undefined' && e instanceof MouseEvent) {
        entry.button = e.button;
        entry.buttons = e.buttons;
        entry.detail = e.detail;
        entry.clientX = Math.round(e.clientX * 100) / 100;
        entry.clientY = Math.round(e.clientY * 100) / 100;
        Object.assign(entry, modsOf(e));
        if (typeof PointerEvent !== 'undefined' && e instanceof PointerEvent) {
          entry.pointerType = e.pointerType;
          entry.pointerId = e.pointerId;
        }
        if (typeof WheelEvent !== 'undefined' && e instanceof WheelEvent) {
          entry.deltaX = e.deltaX;
          entry.deltaY = e.deltaY;
          entry.deltaMode = e.deltaMode;
        }
      } else if (typeof KeyboardEvent !== 'undefined' && e instanceof KeyboardEvent) {
        entry.key = e.key;
        entry.code = e.code;
        entry.repeat = !!e.repeat;
        Object.assign(entry, modsOf(e));
      }

      if (type === 'input' || type === 'beforeinput') {
        if (e.inputType !== undefined) entry.inputType = e.inputType;
        if (e.data !== undefined) entry.data = e.data;
        var v = readValue(d.el);
        if (v !== undefined) entry.value = v;
      } else if (type === 'change') {
        var cv = readValue(d.el);
        if (cv !== undefined) entry.value = cv;
        if (d.el && d.el.tagName === 'INPUT' && (d.el.type === 'checkbox' || d.el.type === 'radio')) {
          entry.checked = d.el.checked;
        }
      }

      if (type === 'drop' || type === 'dragend') {
        dragEntered.clear();
        lastDragT = -Infinity;
      }

      push(entry, d.disp);
    } catch (_) { /* never throw */ }
  }

  var RECORDED = [
    'click', 'dblclick', 'contextmenu', 'auxclick', 'mousedown', 'mouseup',
    'keydown', 'keyup', 'beforeinput', 'input', 'change', 'focusin',
    'submit', 'reset', 'wheel', 'dragstart', 'dragenter', 'drop', 'dragend',
    'pointerdown', 'pointerup'
  ];
  RECORDED.forEach(function (type) {
    var opts = type === 'wheel' ? { capture: true, passive: true } : true;
    document.addEventListener(type, record, opts);
  });

  document.addEventListener('dragover', function () { lastDragT = now(); }, true);

  // Hover: one entry each time the pointer enters an element with data-testid.
  document.addEventListener('mouseover', function (e) {
    try {
      var path = eventPath(e);
      if (inTestbedUI(path)) return;
      var el = null;
      for (var i = 0; i < path.length; i++) {
        if (isElement(path[i]) && path[i].hasAttribute('data-testid')) { el = path[i]; break; }
      }
      if (!el) return;
      var rel = e.relatedTarget;
      if (rel && isElement(rel)) {
        if (el.contains(rel)) return;
        // relatedTarget may be retargeted at a shadow host; check composed containment
        var r = rel;
        while (r) {
          if (r === el) return;
          r = r.parentNode || r.host || null;
        }
      }
      var tid = el.getAttribute('data-testid');
      var entry = {
        type: 'hover', target: tid, isTrusted: !!e.isTrusted, t: now(),
        clientX: Math.round(e.clientX * 100) / 100, clientY: Math.round(e.clientY * 100) / 100
      };
      push(entry, '#' + tid);
    } catch (_) { /* ignore */ }
  }, true);

  // ---------------------------------------------------------------- state

  function ariaBool(v) {
    if (v === 'true') return true;
    if (v === 'false') return false;
    if (v === 'mixed') return 'mixed';
    return v;
  }

  var VALUE_ROLES = { slider: 1, spinbutton: 1, progressbar: 1, scrollbar: 1, meter: 1 };

  function controlState(el) {
    var tag = el.tagName;
    var s = null;
    if (tag === 'INPUT') {
      var type = (el.type || 'text').toLowerCase();
      if (type === 'checkbox' || type === 'radio') {
        s = { checked: el.checked };
        if (el.indeterminate) s.indeterminate = true;
      } else if (type === 'file') {
        s = {
          files: Array.prototype.map.call(el.files || [], function (f) {
            return { name: f.name, size: f.size, type: f.type };
          })
        };
      } else if (type !== 'button' && type !== 'submit' && type !== 'reset' && type !== 'image') {
        s = { value: el.value };
      }
    } else if (tag === 'TEXTAREA') {
      s = { value: el.value };
    } else if (tag === 'SELECT') {
      s = {
        value: el.value,
        selected: Array.prototype.map.call(el.selectedOptions || [], function (o) { return o.value; })
      };
    } else if (tag === 'DETAILS' || tag === 'DIALOG') {
      s = { open: !!el.open };
    } else if (el.hasAttribute('contenteditable') && el.isContentEditable) {
      s = { text: el.innerText };
    }

    var role = (el.getAttribute('role') || '').trim().toLowerCase();
    var aria = null;
    function set(k, v) { aria = aria || {}; aria[k] = v; }
    if (el.hasAttribute('aria-checked')) set('checked', ariaBool(el.getAttribute('aria-checked')));
    if (VALUE_ROLES[role] && el.hasAttribute('aria-valuenow')) {
      var n = Number(el.getAttribute('aria-valuenow'));
      set('valuenow', isNaN(n) ? el.getAttribute('aria-valuenow') : n);
      if (el.hasAttribute('aria-valuetext')) set('valuetext', el.getAttribute('aria-valuetext'));
    }
    if (el.hasAttribute('aria-selected')) set('selected', ariaBool(el.getAttribute('aria-selected')));
    else if (role === 'option') set('selected', false);
    if (el.hasAttribute('aria-expanded')) set('expanded', ariaBool(el.getAttribute('aria-expanded')));
    if (el.hasAttribute('aria-pressed')) set('pressed', ariaBool(el.getAttribute('aria-pressed')));

    if (aria) {
      if (s && aria.checked !== undefined && s.checked !== undefined) delete aria.checked;
      s = Object.assign(s || {}, aria);
    }
    return s;
  }

  function collectControls(root, out) {
    var nodes = root.querySelectorAll('[data-testid]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.closest && el.closest('[data-testbed-ui]')) continue;
      var s;
      try { s = controlState(el); } catch (_) { s = null; }
      if (!s) continue;
      var key = el.getAttribute('data-testid');
      if (Object.prototype.hasOwnProperty.call(out, key)) {
        var k = 2;
        while (Object.prototype.hasOwnProperty.call(out, key + '#' + k)) k++;
        key = key + '#' + k;
      }
      out[key] = s;
    }
    var all = root.querySelectorAll('*');
    for (var j = 0; j < all.length; j++) {
      if (all[j].shadowRoot) collectControls(all[j].shadowRoot, out);
    }
  }

  function getState() {
    var controls = {};
    try { collectControls(document, controls); } catch (_) { /* ignore */ }
    var custom = {};
    Object.keys(providers).forEach(function (name) {
      try {
        var v = providers[name]();
        custom[name] = v === undefined ? null : JSON.parse(JSON.stringify(v));
      } catch (err) {
        custom[name] = { error: String(err && err.message || err) };
      }
    });
    return { controls: controls, custom: custom, url: location.href, title: document.title };
  }

  // ---------------------------------------------------------------- panel

  var panel = null;
  var envEl = null;
  var listEl = null;
  var countEl = null;
  var renderPending = false;
  var collapsed = false;

  var CSS = [
    '.tb-log{position:fixed;right:8px;bottom:8px;width:420px;max-width:calc(100vw - 16px);height:220px;',
    'z-index:2147483000;background:rgba(17,24,39,.88);color:#e5e7eb;border-radius:8px;',
    'font:11px/1.35 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;box-shadow:0 4px 18px rgba(0,0,0,.3);',
    'display:flex;flex-direction:column;pointer-events:none;overflow:hidden;box-sizing:border-box}',
    '.tb-log.tb-collapsed{height:auto}',
    '.tb-log-head{display:flex;align-items:center;gap:6px;padding:4px 8px;background:rgba(0,0,0,.35);}',
    '.tb-log-env{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#93c5fd}',
    '.tb-log-count{color:#9ca3af}',
    '.tb-log-toggle{pointer-events:auto;font:inherit;color:#e5e7eb;background:#374151;border:1px solid #4b5563;',
    'border-radius:4px;padding:0 6px;cursor:pointer}',
    '.tb-log-list{list-style:none;margin:0;padding:4px 8px;overflow:hidden;flex:1}',
    '.tb-log.tb-collapsed .tb-log-list{display:none}',
    '.tb-log-list li{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.tb-log-trusted{color:#86efac}',
    '.tb-log-untrusted{color:#fff;background:#dc2626;padding:0 3px;border-radius:2px;font-weight:bold}'
  ].join('');

  function envText() {
    var dpr = Math.round((window.devicePixelRatio || 1) * 100) / 100;
    return location.origin + '  ' + window.innerWidth + '\u00d7' + window.innerHeight + '  dpr ' + dpr;
  }

  function comboOf(e) {
    var parts = [];
    if (e.ctrlKey) parts.push('ctrl');
    if (e.altKey) parts.push('alt');
    if (e.shiftKey) parts.push('shift');
    if (e.metaKey) parts.push('meta');
    var k = e.key;
    if (k === ' ') k = 'space';
    if (k && ['Control', 'Alt', 'Shift', 'Meta'].indexOf(k) === -1) {
      parts.push(k.length === 1 ? k.toLowerCase() : k);
    } else if (k) {
      parts.push(k.toLowerCase());
    }
    return parts.join('+');
  }

  function lineFor(e) {
    var disp = display.get(e) || e.target;
    var head = e.type;
    if (e.key !== undefined && (e.type === 'keydown' || e.type === 'keyup')) {
      head += ' ' + comboOf(e) + (e.repeat ? ' (repeat)' : '');
    }
    head += ' ' + disp;
    var tail = '';
    if (e.clientX !== undefined && e.type !== 'hover') {
      tail = ' (x=' + Math.round(e.clientX) + ',y=' + Math.round(e.clientY) + ')';
    }
    if (e.type === 'wheel') tail += ' dy=' + Math.round(e.deltaY || 0) + ' dx=' + Math.round(e.deltaX || 0);
    if (e.type === 'input' || e.type === 'change') {
      if (e.value !== undefined) tail += ' "' + String(e.value).slice(0, 40) + '"';
      if (e.checked !== undefined) tail += ' checked=' + e.checked;
    }
    if (e.type === 'beforeinput' && e.inputType) tail += ' ' + e.inputType;
    return { head: head, tail: tail, trusted: e.isTrusted };
  }

  function render() {
    renderPending = false;
    if (!panel) return;
    envEl.textContent = envText();
    countEl.textContent = events.length + ' ev';
    if (collapsed) return;
    var start = Math.max(0, events.length - PANEL_LINES);
    var frag = document.createDocumentFragment();
    for (var i = start; i < events.length; i++) {
      var l = lineFor(events[i]);
      var li = document.createElement('li');
      li.appendChild(document.createTextNode(l.head + ' '));
      var tr = document.createElement('span');
      if (l.trusted === false) {
        tr.className = 'tb-log-untrusted';
        tr.textContent = 'UNTRUSTED';
      } else {
        tr.className = 'tb-log-trusted';
        tr.textContent = l.trusted === true ? 'trusted' : 'custom';
      }
      li.appendChild(tr);
      if (l.tail) li.appendChild(document.createTextNode(l.tail));
      frag.appendChild(li);
    }
    listEl.textContent = '';
    listEl.appendChild(frag);
  }

  function scheduleRender() {
    if (renderPending || !panel) return;
    renderPending = true;
    (window.requestAnimationFrame || setTimeout)(render);
  }

  function buildPanel() {
    try {
      if (panel || !document.body) return;
      // Child frames record events but do not draw their own panel.
      if (window.top !== window) return;
      var style = document.createElement('style');
      style.setAttribute('data-testbed-ui', 'style');
      style.textContent = CSS;
      (document.head || document.documentElement).appendChild(style);

      panel = document.createElement('aside');
      panel.className = 'tb-log';
      panel.setAttribute('data-testbed-ui', 'log');
      panel.setAttribute('aria-label', 'Testbed event log');

      var head = document.createElement('div');
      head.className = 'tb-log-head';
      envEl = document.createElement('span');
      envEl.className = 'tb-log-env';
      countEl = document.createElement('span');
      countEl.className = 'tb-log-count';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tb-log-toggle';
      btn.textContent = 'hide';
      btn.setAttribute('aria-label', 'Hide testbed event log');
      btn.addEventListener('click', function () {
        collapsed = !collapsed;
        panel.classList.toggle('tb-collapsed', collapsed);
        btn.textContent = collapsed ? 'show' : 'hide';
        btn.setAttribute('aria-label', (collapsed ? 'Show' : 'Hide') + ' testbed event log');
        render();
      });
      head.appendChild(envEl);
      head.appendChild(countEl);
      head.appendChild(btn);

      listEl = document.createElement('ol');
      listEl.className = 'tb-log-list';

      panel.appendChild(head);
      panel.appendChild(listEl);
      document.body.appendChild(panel);
      window.addEventListener('resize', scheduleRender);
      render();
    } catch (_) { /* ignore */ }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', buildPanel);
  } else {
    buildPanel();
  }

  // ---------------------------------------------------------------- API

  window.__testbed = {
    version: 1,
    events: events,
    log: function (entry) {
      try {
        var e = Object.assign({ type: 'custom' }, entry || {});
        e.t = now();
        if (e.target === undefined) e.target = 'custom';
        push(e, e.target);
        return e;
      } catch (_) { return null; }
    },
    clearEvents: function () {
      events.length = 0;
      wheelLast.clear();
      dragEntered.clear();
      scheduleRender();
    },
    registerState: function (name, fn) {
      if (typeof name === 'string' && typeof fn === 'function') providers[name] = fn;
    },
    getState: getState,
    reset: function () {
      location.reload();
    },
    find: function (type, testid) {
      return events.filter(function (e) {
        if (type != null && e.type !== type) return false;
        if (testid != null && e.target !== testid && e.target !== '#' + testid) return false;
        return true;
      });
    }
  };
})();
