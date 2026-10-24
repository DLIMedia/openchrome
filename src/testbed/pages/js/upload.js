(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var single = $('upload-single');
  var multiple = $('upload-multiple');
  var zone = $('drop-zone');
  var zoneInput = $('drop-zone-input');
  var dropped = [];
  var S = { response: null, status: null, error: null, uploads: 0, dropEvents: 0 };
  var urls = [];

  function info(f, source) { return { name: f.name, size: f.size, type: f.type, source: source }; }
  function allFiles() {
    var out = [];
    Array.prototype.forEach.call(single.files || [], function (f) { out.push({ file: f, source: 'single' }); });
    Array.prototype.forEach.call(multiple.files || [], function (f) { out.push({ file: f, source: 'multiple' }); });
    dropped.forEach(function (d) { out.push(d); });
    return out;
  }

  function render() {
    urls.forEach(function (u) { URL.revokeObjectURL(u); });
    urls = [];
    var list = $('file-list');
    var previews = $('previews');
    list.textContent = '';
    previews.textContent = '';
    var files = allFiles();
    files.forEach(function (d, i) {
      var li = document.createElement('li');
      li.setAttribute('data-testid', 'file-item-' + i);
      li.textContent = d.file.name + ' — ' + d.file.size + ' bytes — ' + (d.file.type || 'unknown type') + ' (' + d.source + ')';
      list.appendChild(li);
      if (/^image\//.test(d.file.type)) {
        var u = URL.createObjectURL(d.file);
        urls.push(u);
        var fig = document.createElement('figure');
        var img = document.createElement('img');
        img.src = u;
        img.alt = 'Preview of ' + d.file.name;
        img.setAttribute('data-testid', 'preview-' + i);
        var cap = document.createElement('figcaption');
        cap.textContent = d.file.name;
        fig.appendChild(img);
        fig.appendChild(cap);
        previews.appendChild(fig);
      }
    });
    if (!files.length) {
      var li = document.createElement('li');
      li.textContent = 'No files selected.';
      list.appendChild(li);
    }
  }

  single.addEventListener('change', render);
  multiple.addEventListener('change', render);

  function addDropped(fileList, source) {
    Array.prototype.forEach.call(fileList || [], function (f) { dropped.push({ file: f, source: source }); });
    render();
  }
  zone.addEventListener('dragenter', function (e) { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragover', function (e) {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  });
  zone.addEventListener('dragleave', function (e) {
    if (!e.relatedTarget || !zone.contains(e.relatedTarget)) zone.classList.remove('over');
  });
  zone.addEventListener('drop', function (e) {
    e.preventDefault();
    zone.classList.remove('over');
    S.dropEvents++;
    addDropped(e.dataTransfer && e.dataTransfer.files, 'dropped');
  });
  zone.addEventListener('click', function () { zoneInput.click(); });
  zone.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); zoneInput.click(); }
  });
  zoneInput.addEventListener('change', function () {
    addDropped(zoneInput.files, 'dropzone-browse');
    zoneInput.value = '';
  });
  // Prevent accidental navigation when a file is dropped outside the zone.
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });

  $('upload-submit').addEventListener('click', function () {
    var files = allFiles();
    var status = $('upload-status');
    if (!files.length) {
      status.textContent = 'Select at least one file first.';
      return;
    }
    var fd = new FormData();
    files.forEach(function (d) { fd.append('files', d.file, d.file.name); });
    status.textContent = 'Uploading ' + files.length + ' file(s)…';
    S.error = null;
    fetch('/api/upload', { method: 'POST', body: fd })
      .then(function (r) {
        S.status = r.status;
        return r.text().then(function (t) {
          var data;
          try { data = JSON.parse(t); } catch (_) { data = { raw: t }; }
          return data;
        });
      })
      .then(function (data) {
        S.response = data;
        S.uploads++;
        $('upload-response').textContent = JSON.stringify(data, null, 2);
        status.textContent = S.status === 200 ? 'Upload complete.' : 'Upload failed (HTTP ' + S.status + ').';
        window.__testbed.log({ type: 'upload-complete', target: 'upload-submit', status: S.status });
      })
      .catch(function (err) {
        S.error = String(err && err.message || err);
        status.textContent = 'Upload failed: ' + S.error;
      });
  });

  $('upload-clear').addEventListener('click', function () {
    single.value = '';
    multiple.value = '';
    dropped = [];
    S.response = null;
    S.status = null;
    $('upload-response').textContent = '';
    $('upload-status').textContent = '';
    render();
  });

  render();

  window.__testbed.registerState('upload', function () {
    return {
      single: Array.prototype.map.call(single.files || [], function (f) { return info(f, 'single'); }),
      multiple: Array.prototype.map.call(multiple.files || [], function (f) { return info(f, 'multiple'); }),
      dropped: dropped.map(function (d) { return info(d.file, d.source); }),
      all: allFiles().map(function (d) { return info(d.file, d.source); }),
      dropEvents: S.dropEvents,
      uploads: S.uploads,
      status: S.status,
      response: S.response,
      error: S.error
    };
  });
})();
