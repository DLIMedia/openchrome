(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var t0 = performance.now();
  var root = $('stress-root');
  var S = { needleClicks: 0, lastClicked: null, clicks: 0, genMs: 0 };
  var VERBS = ['Open', 'Save', 'Share', 'Archive', 'Copy', 'Move', 'Rename', 'Tag', 'Flag', 'Export'];
  var NOUNS = ['report', 'invoice', 'ticket', 'draft', 'photo', 'order', 'note', 'contact', 'file', 'task'];

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function section(id, title, inner) {
    return '<section class="card" aria-labelledby="' + id + '-h"><h2 id="' + id + '-h">' + esc(title) + '</h2>' + inner + '</section>';
  }

  var html = [];

  // 1000 buttons in 20 groups
  var b = [];
  for (var g = 0; g < 20; g++) {
    b.push('<h3 id="grp-' + g + '">Button group ' + (g + 1) + '</h3><div class="btn-group" role="group" aria-labelledby="grp-' + g + '">');
    for (var i = g * 50; i < (g + 1) * 50; i++) {
      var label = VERBS[i % 10] + ' ' + NOUNS[Math.floor(i / 10) % 10] + ' ' + i;
      b.push('<button type="button" class="secondary" data-testid="stress-btn-' + i + '">' + label + '</button>');
    }
    b.push('</div>');
  }
  html.push(section('stress-buttons', 'Buttons (1000)', b.join('')));

  // 500 labeled inputs
  var inp = ['<div class="inputs">'];
  for (i = 0; i < 500; i++) {
    inp.push('<label>Field ' + i + ' <input name="field' + i + '" data-testid="stress-input-' + i + '"></label>');
  }
  inp.push('</div>');
  html.push(section('stress-inputs', 'Inputs (500)', inp.join('')));

  // deep chain with the needle
  var deep = [];
  for (i = 1; i <= 40; i++) deep.push('<div class="deep" data-depth="' + i + '">');
  deep.push('<p>Depth 40 reached.</p><button type="button" id="needle" data-testid="needle">Find the needle</button> ');
  deep.push('<button type="button" class="secondary" data-testid="noodle">Find the noodle</button>');
  for (i = 1; i <= 40; i++) deep.push('</div>');
  html.push(section('stress-deep', 'Deep nesting (40 levels)', deep.join('')));

  // 300 links
  var ln = ['<ul class="links">'];
  for (i = 0; i < 300; i++) {
    ln.push('<li><a href="#link-' + i + '" data-testid="stress-link-' + i + '">Link ' + i + ' to ' + NOUNS[i % 10] + '</a></li>');
  }
  ln.push('</ul>');
  html.push(section('stress-links', 'Links (300)', ln.join('')));

  // 300 cards
  var cards = ['<div class="cards">'];
  for (i = 0; i < 300; i++) {
    cards.push('<div class="mini-card"><h4>Card ' + i + '</h4><p>' + VERBS[(i * 3) % 10] + ' the ' + NOUNS[(i * 7) % 10] + '</p><span class="badge">#' + ((i * 7919) % 1000) + '</span></div>');
  }
  cards.push('</div>');
  html.push(section('stress-cards', 'Cards (300)', cards.join('')));

  // long list
  var list = ['<ol class="long-list">'];
  for (i = 1; i <= 2000; i++) list.push('<li>List entry ' + i + '</li>');
  list.push('</ol>');
  html.push(section('stress-list', 'Long list (2000)', list.join('')));

  root.innerHTML = html.join('');

  root.addEventListener('click', function (e) {
    var btn = e.target.closest('button');
    if (!btn) return;
    S.clicks++;
    S.lastClicked = btn.getAttribute('data-testid');
    $('last-clicked').textContent = btn.textContent;
    if (btn.id === 'needle') {
      S.needleClicks++;
      $('needle-result').textContent = 'You found the needle! (clicked ' + S.needleClicks + (S.needleClicks === 1 ? ' time)' : ' times)');
    }
  });

  S.genMs = Math.round(performance.now() - t0);
  $('element-count').textContent = String(document.getElementsByTagName('*').length);

  window.__testbed.registerState('stress', function () {
    return {
      elementCount: document.getElementsByTagName('*').length,
      buttons: root.querySelectorAll('button').length,
      inputs: root.querySelectorAll('input').length,
      links: root.querySelectorAll('a').length,
      needleClicks: S.needleClicks,
      lastClicked: S.lastClicked,
      clicks: S.clicks,
      genMs: S.genMs
    };
  });
})();
