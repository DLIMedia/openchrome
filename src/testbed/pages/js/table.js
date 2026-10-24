(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var PAGE_SIZE = 10;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var rand = mulberry32(20261024);
  var FIRST = ['Ada', 'Grace', 'Alan', 'Linus', 'Margaret', 'Dennis', 'Barbara', 'Ken', 'Frances', 'Edsger',
    'Radia', 'Tim', 'Hedy', 'Vint', 'Katherine', 'Donald', 'Annie', 'John', 'Sophie', 'Niklaus'];
  var LAST = ['Lovelace', 'Hopper', 'Turing', 'Torvalds', 'Hamilton', 'Ritchie', 'Liskov', 'Thompson', 'Allen',
    'Dijkstra', 'Perlman', 'Berners-Lee', 'Lamarr', 'Cerf', 'Johnson', 'Knuth', 'Easley', 'McCarthy', 'Wilson', 'Wirth'];
  var DEPTS = ['Engineering', 'Sales', 'Support', 'Finance', 'Operations', 'Marketing'];
  var pick = function (arr) { return arr[Math.floor(rand() * arr.length)]; };
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };

  var DATA = [];
  for (var i = 1; i <= 120; i++) {
    var y = 2012 + Math.floor(rand() * 14);
    var m = 1 + Math.floor(rand() * 12);
    var d = 1 + Math.floor(rand() * 28);
    DATA.push({
      id: i,
      name: pick(FIRST) + ' ' + pick(LAST),
      department: pick(DEPTS),
      salary: 45000 + Math.floor(rand() * 271) * 500,
      startDate: y + '-' + pad(m) + '-' + pad(d)
    });
  }

  var S = { sortKey: 'id', sortDir: 'asc', filter: '', page: 1, selected: new Set() };
  var body = $('employee-body');
  var selectAll = $('select-all');
  var money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

  function filtered() {
    var q = S.filter.trim().toLowerCase();
    var rows = DATA.filter(function (r) {
      return !q || r.name.toLowerCase().indexOf(q) !== -1 || r.department.toLowerCase().indexOf(q) !== -1;
    });
    var k = S.sortKey;
    var dir = S.sortDir === 'asc' ? 1 : -1;
    rows.sort(function (a, b) {
      var av = a[k], bv = b[k];
      var c = typeof av === 'number' ? av - bv : String(av).localeCompare(String(bv));
      return c !== 0 ? c * dir : a.id - b.id;
    });
    return rows;
  }
  function pageCount(n) { return Math.max(1, Math.ceil(n / PAGE_SIZE)); }
  function visible() {
    var rows = filtered();
    var pages = pageCount(rows.length);
    if (S.page > pages) S.page = pages;
    return { all: rows, pages: pages, rows: rows.slice((S.page - 1) * PAGE_SIZE, S.page * PAGE_SIZE) };
  }

  function render() {
    var v = visible();
    body.textContent = '';
    v.rows.forEach(function (r) {
      var tr = document.createElement('tr');
      tr.setAttribute('data-testid', 'row-' + r.id);
      if (S.selected.has(r.id)) tr.className = 'selected';
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = S.selected.has(r.id);
      cb.setAttribute('aria-label', 'Select ' + r.name + ' (ID ' + r.id + ')');
      cb.setAttribute('data-testid', 'row-check-' + r.id);
      cb.addEventListener('change', function () {
        if (cb.checked) S.selected.add(r.id); else S.selected.delete(r.id);
        refreshSelection();
      });
      var cells = [cb, String(r.id), r.name, r.department, money.format(r.salary), r.startDate];
      cells.forEach(function (c, idx) {
        var td = document.createElement(idx === 2 ? 'th' : 'td');
        if (idx === 2) td.setAttribute('scope', 'row');
        if (idx === 1 || idx === 4) td.className = 'num';
        if (typeof c === 'string') td.textContent = c; else td.appendChild(c);
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    if (!v.rows.length) {
      var tr = document.createElement('tr');
      var td = document.createElement('td');
      td.colSpan = 6;
      td.textContent = 'No employees match the filter.';
      tr.appendChild(td);
      body.appendChild(tr);
    }

    Array.prototype.forEach.call(document.querySelectorAll('#employee-table th[data-key]'), function (th) {
      var k = th.getAttribute('data-key');
      th.setAttribute('aria-sort', k === S.sortKey ? (S.sortDir === 'asc' ? 'ascending' : 'descending') : 'none');
    });

    var pager = $('pager');
    pager.textContent = '';
    function pbtn(label, page, testid, disabled, aria) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = page === S.page && /^page-\d/.test(testid) ? '' : 'secondary';
      b.textContent = label;
      b.setAttribute('data-testid', testid);
      if (aria) b.setAttribute('aria-label', aria);
      if (page === S.page && /^page-\d/.test(testid)) b.setAttribute('aria-current', 'page');
      b.disabled = !!disabled;
      b.addEventListener('click', function () { S.page = page; render(); });
      pager.appendChild(b);
    }
    pbtn('‹ Previous', S.page - 1, 'page-prev', S.page <= 1, 'Previous page');
    for (var p = 1; p <= v.pages; p++) pbtn(String(p), p, 'page-' + p, false, 'Page ' + p);
    pbtn('Next ›', S.page + 1, 'page-next', S.page >= v.pages, 'Next page');

    $('page-info').textContent = 'Page ' + S.page + ' of ' + v.pages;
    $('match-count').textContent = v.all.length + ' of ' + DATA.length + ' employees';
    refreshSelection();
  }

  function refreshSelection() {
    var v = visible();
    var onPage = v.rows.filter(function (r) { return S.selected.has(r.id); }).length;
    selectAll.checked = v.rows.length > 0 && onPage === v.rows.length;
    selectAll.indeterminate = onPage > 0 && onPage < v.rows.length;
    v.rows.forEach(function (r) {
      var tr = body.querySelector('[data-testid="row-' + r.id + '"]');
      if (!tr) return;
      var on = S.selected.has(r.id);
      tr.classList.toggle('selected', on);
      tr.querySelector('input[type=checkbox]').checked = on;
    });
    var sel = DATA.filter(function (r) { return S.selected.has(r.id); });
    $('selected-summary').textContent = sel.length ? sel.length + ': ' + sel.map(function (r) { return r.name; }).join(', ') : 'none';
  }

  Array.prototype.forEach.call(document.querySelectorAll('#employee-table th[data-key] button'), function (b) {
    b.addEventListener('click', function () {
      var k = b.parentElement.getAttribute('data-key');
      if (S.sortKey === k) S.sortDir = S.sortDir === 'asc' ? 'desc' : 'asc';
      else { S.sortKey = k; S.sortDir = 'asc'; }
      S.page = 1;
      render();
    });
  });
  $('table-filter').addEventListener('input', function (e) {
    S.filter = e.target.value;
    S.page = 1;
    render();
  });
  selectAll.addEventListener('change', function () {
    visible().rows.forEach(function (r) {
      if (selectAll.checked) S.selected.add(r.id); else S.selected.delete(r.id);
    });
    refreshSelection();
  });

  render();

  window.__testbed.registerState('table', function () {
    var v = visible();
    return {
      sortKey: S.sortKey,
      sortDir: S.sortDir,
      filter: S.filter,
      page: S.page,
      pageCount: v.pages,
      pageSize: PAGE_SIZE,
      matchCount: v.all.length,
      visibleIds: v.rows.map(function (r) { return r.id; }),
      visibleNames: v.rows.map(function (r) { return r.name; }),
      selectedIds: Array.from(S.selected).sort(function (a, b) { return a - b; }),
      data: DATA
    };
  });
})();
