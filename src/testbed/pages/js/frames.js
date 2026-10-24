(function () {
  'use strict';
  var OTHER = location.hostname === 'localhost' ? 'http://127.0.0.1:8700' : 'http://localhost:8700';
  var $ = function (id) { return document.getElementById(id); };
  var S = {
    children: {},
    shadow: { openValue: '', openSubmits: 0, deepClicks: 0, closedValue: '', closedSubmits: 0, slottedClicks: 0 }
  };

  $('other-origin').textContent = OTHER;
  $('frame-cross').src = OTHER + '/frame-child.html?name=cross';

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.source !== 'tb-frame' || typeof d.name !== 'string') return;
    S.children[d.name] = Object.assign({ messageOrigin: e.origin }, d.state);
    $('frame-reports').textContent = JSON.stringify(S.children, null, 2);
  });

  var SHADOW_CSS = ':host{display:block}.box{border:2px solid #0ea5e9;border-radius:8px;padding:12px 14px;background:#f0f9ff}' +
    'h3{margin:0 0 8px;font-size:1rem}label{font-weight:500;margin-right:6px}' +
    'input{font:inherit;padding:5px 8px;border:1px solid #94a3b8;border-radius:6px}' +
    'button{font:inherit;font-size:14px;padding:6px 12px;border-radius:6px;border:1px solid #0369a1;background:#0369a1;color:#fff;cursor:pointer;margin-left:6px}' +
    '.out{font-family:ui-monospace,monospace;font-size:13px;background:#e0f2fe;padding:1px 6px;border-radius:4px}';

  customElements.define('tb-deep-shadow', class extends HTMLElement {
    constructor() {
      super();
      var root = this.attachShadow({ mode: 'open' });
      root.innerHTML = '<style>' + SHADOW_CSS + '</style>' +
        '<div class="box" style="border-color:#6366f1;background:#eef2ff;margin-top:10px">' +
        '<h3>Nested shadow root</h3>' +
        '<button type="button" data-testid="shadow-deep-btn">Deep shadow button</button> ' +
        'clicks: <span class="out" data-testid="shadow-deep-count">0</span></div>';
      var count = root.querySelector('[data-testid="shadow-deep-count"]');
      root.querySelector('button').addEventListener('click', function () {
        S.shadow.deepClicks++;
        count.textContent = String(S.shadow.deepClicks);
      });
    }
  });

  customElements.define('tb-open-card', class extends HTMLElement {
    constructor() {
      super();
      var root = this.attachShadow({ mode: 'open' });
      root.innerHTML = '<style>' + SHADOW_CSS + '</style>' +
        '<div class="box"><h3>Open shadow root</h3>' +
        '<label for="shadow-email">Shadow email</label>' +
        '<input id="shadow-email" type="email" data-testid="shadow-open-input">' +
        '<button type="button" data-testid="shadow-open-btn">Shadow submit</button>' +
        '<p>Submitted: <span class="out" data-testid="shadow-open-result">nothing</span></p>' +
        '<tb-deep-shadow data-testid="deep-shadow-host"></tb-deep-shadow></div>';
      var input = root.querySelector('input');
      var out = root.querySelector('[data-testid="shadow-open-result"]');
      input.addEventListener('input', function () { S.shadow.openValue = input.value; });
      root.querySelector('button').addEventListener('click', function () {
        S.shadow.openSubmits++;
        S.shadow.openValue = input.value;
        out.textContent = input.value || '(empty)';
      });
    }
  });

  customElements.define('tb-closed-card', class extends HTMLElement {
    constructor() {
      super();
      var root = this.attachShadow({ mode: 'closed' });
      root.innerHTML = '<style>' + SHADOW_CSS + '.box{border-color:#f43f5e;background:#fff1f2}button{background:#be123c;border-color:#be123c}</style>' +
        '<div class="box"><h3>Closed shadow root</h3>' +
        '<label for="closed-code">Closed secret code</label>' +
        '<input id="closed-code" data-testid="shadow-closed-input">' +
        '<button type="button" data-testid="shadow-closed-btn">Closed submit</button>' +
        '<p>Submitted: <span class="out" data-testid="shadow-closed-result">nothing</span></p></div>';
      var input = root.querySelector('input');
      var out = root.querySelector('[data-testid="shadow-closed-result"]');
      input.addEventListener('input', function () { S.shadow.closedValue = input.value; });
      root.querySelector('button').addEventListener('click', function () {
        S.shadow.closedSubmits++;
        S.shadow.closedValue = input.value;
        out.textContent = input.value || '(empty)';
      });
    }
  });

  customElements.define('tb-slot-panel', class extends HTMLElement {
    constructor() {
      super();
      var root = this.attachShadow({ mode: 'open' });
      root.innerHTML = '<style>' + SHADOW_CSS + '.box{border-color:#22c55e;background:#f0fdf4}header{font-weight:600;margin-bottom:6px}</style>' +
        '<div class="box"><header><slot name="title">Default title</slot></header><slot></slot></div>';
    }
  });

  $('slotted-btn').addEventListener('click', function () {
    S.shadow.slottedClicks++;
    $('slotted-count').textContent = String(S.shadow.slottedClicks);
  });

  window.__testbed.registerState('frames', function () {
    return { otherOrigin: OTHER, children: S.children, shadow: S.shadow };
  });
})();
