(function () {
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  const fields = ['section', 'mic', 'display', 'app', 'title', 'youtube', 'countdown', 'duration'];
  let form = (vscode.getState() || {}).form || {};
  let mics = [];

  // Path relative to the save folder as text, the absolute path on hover; a hint when there is no folder.
  function dest(el, file) {
    const pre = form.folder ? form.folder.replace(/\/$/, '') + '/' : '';
    el.textContent = !file ? 'choose a save folder first' : pre && file.indexOf(pre) === 0 ? file.slice(pre.length) : file;
    el.title = file || '';
  }

  // record_vo_over_tab.py writes <folder>/media/audio/<name>_vo_take_NN.wav (NN = next free take).
  function voDest() {
    const name = $('voName').value.trim() || '<Name>';
    dest($('voDest'), form.folder && form.folder.replace(/\/$/, '') + '/media/audio/' + name + '_vo_take_NN.wav');
  }

  function option(value, label) {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = label;
    return o;
  }

  function show() {
    $('folder').value = form.folder || '';
    $('folder').title = form.folder || '';
    fields.forEach(function (k) {
      const el = $(k);
      if (el === document.activeElement) return; // state now arrives on every keystroke; never rewrite the field being typed in
      if (el.type === 'checkbox') el.checked = !!form[k];
      else if (el.tagName !== 'SELECT') el.value = form[k] === undefined ? '' : form[k];
    });
    document.querySelectorAll('input[name=source]').forEach(function (r) { r.checked = r.value === (form.source || 'display'); });
    showMics();
  }

  function showMics() {
    const sel = $('mic');
    sel.textContent = '';
    sel.appendChild(option('', mics.length ? 'Choose a mic' : 'No mics listed'));
    mics.forEach(function (m) { sel.appendChild(option(m.name, m.name + ' (' + m.channels + ' ch)')); });
    // Keep a saved mic that is unplugged right now, so the choice is not lost.
    if (form.mic && !mics.some(function (m) { return m.name === form.mic; })) sel.appendChild(option(form.mic, form.mic + ' (not found)'));
    sel.value = form.mic || '';
  }

  function read() {
    fields.forEach(function (k) {
      const el = $(k);
      form[k] = el.type === 'checkbox' ? el.checked : el.value;
    });
    const r = document.querySelector('input[name=source]:checked');
    form.source = r ? r.value : 'display';
    vscode.setState({ form: form });
    vscode.postMessage({ type: 'form', form: form });
  }

  const own = function (e) { return e.target.id !== 'folders' && !e.target.closest('#vo'); };
  document.body.addEventListener('input', function (e) { if (own(e)) read(); });
  document.body.addEventListener('change', function (e) { if (own(e)) read(); });
  $('voGo').addEventListener('click', function () {
    read();
    vscode.postMessage({ type: 'voStart', fields: { name: $('voName').value, start: $('voStart').value, end: $('voEnd').value, offset: $('voOffset').value } });
  });
  $('voName').addEventListener('input', voDest);
  $('voCancel').addEventListener('click', function () { vscode.postMessage({ type: 'voCancel' }); });
  $('folders').addEventListener('change', function () {
    if ($('folders').value) vscode.postMessage({ type: 'setFolder', folder: $('folders').value });
  });
  $('browse').addEventListener('click', function () { vscode.postMessage({ type: 'browse' }); });
  $('refreshMics').addEventListener('click', function () { vscode.postMessage({ type: 'refreshMics' }); });
  $('stop').addEventListener('click', function () { vscode.postMessage({ type: 'stop' }); });
  document.querySelectorAll('[data-action]').forEach(function (b) {
    b.addEventListener('click', function () {
      read();
      vscode.postMessage({ type: 'action', action: b.dataset.action });
    });
  });

  window.addEventListener('message', function (event) {
    const m = event.data;
    if (m.type !== 'state') return;
    if (m.form) form = m.form;
    vscode.setState({ form: form });
    mics = m.mics;
    const sections = $('sections');
    sections.textContent = '';
    m.sections.forEach(function (s) { sections.appendChild(option(s, s)); });
    const folders = $('folders');
    folders.textContent = '';
    folders.appendChild(option('', m.folders.length ? 'Video folders in workspace...' : 'No video_outline/ folders in workspace'));
    m.folders.forEach(function (f) { folders.appendChild(option(f, f)); });
    $('micNote').textContent = m.micNote;
    $('refreshMics').disabled = m.micsLoading;
    $('status').textContent = m.status;
    dest($('destScreen'), m.dest.screen);
    dest($('destVo'), m.dest.vo);
    dest($('destPractice'), m.dest.practice);
    $('inputNote').textContent = 'Screen + Mic records the macOS default input' + (m.defaultInput ? ': ' + m.defaultInput : '') + '. Change it in System Settings > Sound > Input.';
    $('stop').hidden = !m.running;
    document.querySelectorAll('[data-action]').forEach(function (b) { b.disabled = !!m.running; });
    $('voGo').disabled = !!m.running;
    $('vo').hidden = !m.vo;
    if (m.vo) {
      $('voVideo').value = m.vo.video.split('/').pop();
      $('voVideo').title = m.vo.video;
      $('voNote').textContent = m.vo.note;
      $('voNote').className = m.vo.error ? '' : 'ok';
      if (m.vo.fields) { // only when the section is (re)opened, so typing is never overwritten
        $('voName').value = m.vo.fields.name;
        $('voStart').value = m.vo.fields.start;
        $('voEnd').value = m.vo.fields.end;
        $('voOffset').value = m.vo.fields.offset;
        $('vo').scrollIntoView({ block: 'nearest' });
        $('voName').focus();
      }
      voDest();
    }
    show();
  });

  show();
  vscode.postMessage({ type: 'ready' });
})();
