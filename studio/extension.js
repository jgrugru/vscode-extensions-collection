const vscode = require('vscode');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const s = require('./studio');
const { page, voPage } = require('./page');

const defaults = { folder: '', section: '', mic: '', source: 'display', display: '2', app: 'VSCodium', title: '', youtube: false, countdown: '3', duration: '' };

/** @param {vscode.ExtensionContext} context */
function activate(context) {
  const mediaUri = vscode.Uri.joinPath(context.extensionUri, 'media');
  let form = { ...defaults, ...context.workspaceState.get('studio.form', {}) };
  let view;
  let mics = [];
  let micNote = '';
  let micsLoading = false;
  let defaultInput = '';
  let status = 'Idle';
  let run; // { term, label, exitFile, recording, started, out, vo?: { panel, ready, go, counting } }
  let vo; // Voiceover over video section: { video, fields: { name, start, end, offset }, note, error }; window lifetime only
  let panel; // the video tab of the latest voiceover
  let ticker;
  let watcher;
  let refreshTimer;

  const tools = () => vscode.workspace.getConfiguration('studio').get('toolsPath');
  const media = (...p) => path.join(form.folder, 'media', ...p);
  const bar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 1000);
  bar.command = 'studio.stop';
  bar.tooltip = 'Studio: Stop recording';
  bar.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');

  function videoFolders() {
    return (vscode.workspace.workspaceFolders || [])
      .filter((f) => f.uri.scheme === 'file')
      .flatMap((f) => s.findVideoFolders(f.uri.fsPath, 4));
  }

  function postState(withForm, withVoFields) {
    if (!view) return;
    view.webview.postMessage({
      type: 'state',
      form: withForm ? form : undefined,
      vo: vo && { video: vo.video, note: vo.note, error: vo.error, fields: withVoFields ? vo.fields : undefined },
      sections: form.folder ? s.listSections(form.folder) : [],
      folders: videoFolders(),
      mics,
      micNote,
      micsLoading,
      defaultInput,
      dest: s.destinations(form),
      status,
      running: run ? run.label : '',
    });
  }

  function saveForm() {
    context.workspaceState.update('studio.form', form);
  }

  function loadMics() {
    if (micsLoading) return;
    micsLoading = true;
    micNote = 'Loading mics (the first run may install Python dependencies)...';
    postState();
    execFile('/usr/sbin/system_profiler', ['SPAudioDataType', '-json'], { timeout: 10000 }, (err, stdout) => {
      defaultInput = s.defaultInput(stdout);
      postState();
    });
    const line = 'exec ' + s.commandLine(['uv', 'run', path.join(tools(), 'record_vo.py'), '--list']);
    execFile('/bin/zsh', ['-lic', line], { cwd: os.homedir(), timeout: 600000 }, (err, stdout, stderr) => {
      micsLoading = false;
      mics = s.parseMics(stdout + '\n' + stderr);
      if (err) micNote = 'Could not list mics: ' + (String(stderr).trim().split('\n').pop() || err.message);
      else micNote = mics.length ? '' : 'No input devices found.';
      postState();
    });
  }

  // Takes tree
  const changed = new vscode.EventEmitter();
  const takes = {
    onDidChangeTreeData: changed.event,
    getChildren(el) {
      if (el) return el.files.map((f) => ({ file: f }));
      if (!form.folder) return [];
      return s.groupTakes(s.listTakes(form.folder));
    },
    getTreeItem(el) {
      if (el.files) {
        const item = new vscode.TreeItem(el.label, vscode.TreeItemCollapsibleState.Expanded);
        item.id = 'group:' + el.label;
        item.description = String(el.files.length);
        return item;
      }
      const f = el.file;
      const uri = vscode.Uri.file(f.path);
      const item = new vscode.TreeItem(f.name);
      item.id = f.path;
      item.resourceUri = uri;
      item.description = f.rel;
      item.tooltip = f.path;
      item.command = { command: 'vscode.open', title: 'Open', arguments: [uri] };
      const kind = s.kindOf(f.name);
      item.contextValue = kind === 'video' ? (/_raw\.mov$/i.test(f.name) ? 'rawVideo' : 'video') : kind === 'audio' ? 'audio' : 'file';
      return item;
    },
  };
  const refreshTakes = () => changed.fire();

  function watchFolder() {
    if (watcher) watcher.dispose();
    watcher = undefined;
    if (!form.folder) return;
    watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(form.folder), 'media/**'));
    const later = () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(refreshTakes, 300);
    };
    watcher.onDidCreate(later);
    watcher.onDidChange(later);
    watcher.onDidDelete(later);
  }

  function setFolder(folder) {
    form.folder = folder;
    saveForm();
    watchFolder();
    refreshTakes();
    postState(true);
  }

  // Runs
  function tick() {
    if (!run) return;
    const code = fs.existsSync(run.exitFile) ? fs.readFileSync(run.exitFile, 'utf8').trim() : '';
    if (code) { // empty while the shell is still writing it
      finish(parseInt(code, 10));
      return;
    }
    // The recorder's mic is live: count down in the video tab, then play.
    if (run.vo && !run.vo.counting && fs.existsSync(run.vo.ready)) {
      run.vo.counting = true;
      run.vo.panel.webview.postMessage({ type: 'countdown', seconds: Number(s.count(form)) });
      voNote('Counting down...');
    }
    const secs = Math.floor((Date.now() - run.started) / 1000);
    bar.text = run.stopping ? '$(sync~spin) Saving take...' : '$(record) REC ' + Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
  }

  function finish(code) {
    if (!run) return;
    const r = run;
    run = undefined;
    clearInterval(ticker);
    fs.rmSync(r.exitFile, { force: true });
    bar.hide();
    vscode.commands.executeCommand('setContext', 'studio.recording', false);
    if (r.vo) {
      fs.rmSync(r.vo.ready, { force: true });
      fs.rmSync(r.vo.go, { force: true });
      if (panel === r.vo.panel) panel.webview.postMessage({ type: 'stop' });
      if (vo && !vo.error) vo.note = '';
    }
    if (code === 0) {
      const file = r.out && s.newestFile(r.out.dir, r.out.ext, r.started - 2000);
      status = file ? 'Saved ' + file : 'Done: ' + r.label;
      if (file && r.out.open) vscode.commands.executeCommand('vscode.open', vscode.Uri.file(file));
    } else {
      status = 'Failed: ' + r.label + (Number.isFinite(code) ? ' (exit ' + code + ')' : '') + '. Output is in the terminal.';
      // On failure the shell waits for Enter, so the terminal (and the script's error) is still there to show.
      if (r.term.exitStatus === undefined) r.term.show(true);
      vscode.window.showErrorMessage('Studio: ' + status, 'Show Output').then((b) => {
        if (b && r.term.exitStatus === undefined) r.term.show();
      });
    }
    refreshTakes();
    postState();
  }

  function start(label, argv, opts) {
    if (run) {
      vscode.window.showWarningMessage('Studio: ' + run.label + ' is still running.');
      return false;
    }
    if (!form.folder || !fs.existsSync(form.folder)) {
      vscode.window.showErrorMessage('Studio: choose a save folder in the Record view first.');
      return false;
    }
    if (!fs.existsSync(argv[2])) {
      vscode.window.showErrorMessage('Studio: script not found: ' + argv[2] + ' (setting studio.toolsPath).');
      return false;
    }
    const exitFile = path.join(os.tmpdir(), 'studio-' + process.pid + '-' + Date.now() + '.exit');
    const term = vscode.window.createTerminal({
      name: 'Studio: ' + label,
      shellPath: '/bin/zsh',
      shellArgs: ['-lic', s.terminalLine(argv, exitFile)],
      cwd: form.folder,
      hideFromUser: opts.recording,
    });
    if (!opts.recording) term.show(true);
    run = { term, label, exitFile, recording: opts.recording, started: Date.now(), out: opts.out };
    status = 'Running: ' + label + (opts.recording ? ' (Stop to finish)' : '');
    ticker = setInterval(tick, 500);
    if (opts.recording) {
      tick();
      bar.show();
      vscode.commands.executeCommand('setContext', 'studio.recording', true);
    }
    postState();
    return true;
  }

  function needMic() {
    if (form.mic) return true;
    vscode.window.showErrorMessage('Studio: choose a mic in the Record view first.');
    return false;
  }

  // screencapture only rejects a missing display after the countdown, so check before starting.
  async function displayOk() {
    const want = parseInt(form.display, 10) || 2;
    const found = await new Promise((resolve) => {
      execFile('/usr/sbin/system_profiler', ['SPDisplaysDataType', '-json'], { timeout: 10000 }, (err, stdout) => resolve(s.countDisplays(stdout)));
    });
    if (!found || want <= found) return true; // unknown count: let the script decide
    const use = await vscode.window.showErrorMessage('Studio: display ' + want + ' is not connected (' + found + ' found).', 'Use Display 1');
    if (!use) return false;
    form.display = '1';
    saveForm();
    postState(true);
    return true;
  }

  async function action(name) {
    const t = tools();
    const screen = name === 'recordScreen' || name === 'recordScreenMic';
    if (name === 'calibrate' || (screen && form.source !== 'window')) {
      if (!(await displayOk())) return;
    }
    const dest = s.destinations(form); // before start: the screen take number is the next free one
    const going = (label, file) => {
      status = 'Recording ' + label + ' -> ' + file + ' (Stop to finish)';
      postState();
    };
    if (screen) {
      const label = name === 'recordScreenMic' ? 'Record Screen + Mic' : 'Record Screen';
      if (start(label, s.recordScreenArgs(t, form, name === 'recordScreenMic'), { recording: true, out: { dir: media('screen_recordings'), ext: '.mov' } })) {
        going(label, dest.screen);
        vscode.commands.executeCommand('workbench.action.closeSidebar');
      }
    }
    if (name === 'recordVo' && needMic() && start('Record Voiceover', s.recordVoArgs(t, form.folder, form), { recording: true, out: { dir: media('audio'), ext: '.wav' } })) {
      going('Record Voiceover', dest.vo);
    }
    if (name === 'practice' && needMic() && start('Practice', s.practiceArgs(t, form.folder, form), { recording: true, out: { dir: media('audio', 'practice'), ext: '.wav', open: true } })) {
      going('Practice', dest.practice);
    }
    if (name === 'calibrate') {
      start('Calibrate screen crop', s.calibrateArgs(t, form), { recording: true, out: { dir: media('screen_recordings'), ext: '.png', open: true } });
    }
  }

  function voNote(note, error) {
    if (vo) Object.assign(vo, { note, error: !!error });
    postState();
  }

  // Takes view "Record Voiceover": open the section in the Record form; nothing starts until Start Voiceover.
  function voOver(el) {
    if (!el) return;
    vo = { video: el.file.path, fields: { name: s.takeSection(el.file.name) || form.section || 'vo', start: '', end: '', offset: '' }, note: '', error: false };
    vscode.commands.executeCommand('studio.record.focus');
    postState(false, true);
  }

  function voStart(fields) {
    if (!vo) return;
    vo.fields = fields;
    const problem = run ? run.label + ' is still running.' : s.voCheck(fields, form);
    if (problem) return voNote(problem, true);
    if (panel) panel.dispose();
    const p = vscode.window.createWebviewPanel('studio.vo', 'VO: ' + path.basename(vo.video), vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [mediaUri, vscode.Uri.file(path.dirname(vo.video))],
    });
    panel = p;
    const nonce = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    const v = { ...fields, start: String(Number(fields.start) || 0), end: fields.end.trim() ? String(Number(fields.end)) : '' };
    p.webview.html = voPage(nonce, p.webview.cspSource, p.webview.asWebviewUri(vscode.Uri.joinPath(mediaUri, 'vo.js')), p.webview.asWebviewUri(vscode.Uri.file(vo.video)), v.start, v.end);
    voNote('Loading video...');
    let started = false;
    p.webview.onDidReceiveMessage((m) => {
      const mine = run && run.vo && run.vo.panel === p;
      if (m.type === 'playing' && mine) {
        fs.writeFileSync(run.vo.go, ''); // first: the recorder takes this moment as video time Start
        voNote('Recording. Stop ends the take early.');
      }
      if (m.type === 'error') {
        voNote(m.message, true);
        if (mine) vscode.commands.executeCommand('studio.stop');
      }
      if (m.type === 'loaded' && !started) {
        started = true;
        const length = s.voLength(fields, m.duration);
        if (!(length > 0)) return voNote('Start s is past the end of the video (' + m.duration.toFixed(1) + ' s).', true);
        const base = path.join(os.tmpdir(), 'studio-' + process.pid + '-' + Date.now());
        const ready = base + '.ready';
        const go = base + '.go';
        const script = path.join(context.extensionPath, 'scripts', 'record_vo_over_tab.py');
        if (start('Voiceover over ' + fields.name.trim(), s.voOverTabArgs(script, form.folder, form, fields, length, ready, go), { recording: true, out: { dir: media('audio'), ext: '.wav' } })) {
          run.vo = { panel: p, ready, go, counting: false };
          voNote('Starting the recorder (the first run may install Python packages)...');
        } else voNote('The recorder did not start.', true);
      }
    });
    p.onDidDispose(() => {
      if (panel === p) panel = undefined;
      if (run && run.vo && run.vo.panel === p) vscode.commands.executeCommand('studio.stop');
    });
  }

  async function recrop(el) {
    if (!el) return;
    const target = el.file.path.replace(/_raw\.mov$/i, '.mov');
    if (fs.existsSync(target)) {
      const ok = await vscode.window.showWarningMessage('Overwrite ' + path.basename(target) + '?', { modal: true }, 'Overwrite');
      if (!ok) return;
    }
    start('Recrop ' + el.file.name, s.recropArgs(tools(), el.file.path), { recording: false, out: { dir: path.dirname(target), ext: '.mov' } });
  }

  context.subscriptions.push(
    bar,
    changed,
    { dispose: () => { clearInterval(ticker); clearTimeout(refreshTimer); if (watcher) watcher.dispose(); } },
    vscode.window.onDidCloseTerminal((t) => {
      if (run && t === run.term) finish(fs.existsSync(run.exitFile) ? parseInt(fs.readFileSync(run.exitFile, 'utf8'), 10) : t.exitStatus && t.exitStatus.code);
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => postState()),
    vscode.window.registerWebviewViewProvider(
      'studio.record',
      {
        resolveWebviewView(webviewView) {
          view = webviewView;
          const webview = view.webview;
          webview.options = { enableScripts: true, localResourceRoots: [mediaUri] };
          const nonce = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
          webview.html = page(
            nonce,
            webview.cspSource,
            webview.asWebviewUri(vscode.Uri.joinPath(mediaUri, 'view.js')),
            webview.asWebviewUri(vscode.Uri.joinPath(mediaUri, 'view.css'))
          );
          webview.onDidReceiveMessage(async (m) => {
            if (m.type === 'ready') {
              postState(true, true);
              if (!mics.length) loadMics();
            }
            if (m.type === 'form') {
              form = { ...m.form, folder: form.folder };
              saveForm();
              postState(); // no form: refreshes the Saves to paths without overwriting typing
            }
            if (m.type === 'setFolder') setFolder(m.folder);
            if (m.type === 'browse') {
              const picked = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, canSelectMany: false, openLabel: 'Use as save folder', defaultUri: form.folder ? vscode.Uri.file(form.folder) : undefined });
              if (picked) setFolder(picked[0].fsPath);
            }
            if (m.type === 'refreshMics') loadMics();
            if (m.type === 'stop') vscode.commands.executeCommand('studio.stop');
            if (m.type === 'action') action(m.action);
            if (m.type === 'voStart') voStart(m.fields);
            if (m.type === 'voCancel') {
              vo = undefined;
              postState();
            }
          });
          view.onDidDispose(() => {
            if (view === webviewView) view = undefined;
          });
        },
      },
      { webviewOptions: { retainContextWhenHidden: true } }
    ),
    vscode.window.createTreeView('studio.takes', { treeDataProvider: takes }),
    vscode.commands.registerCommand('studio.stop', () => {
      if (!run) return vscode.window.showInformationMessage('Studio: nothing is running.');
      // Ctrl+C through the pty: screencapture needs SIGINT to finalize the .mov. Never kill the terminal.
      // One Ctrl+C per run: a second one lands on the ffmpeg crop that follows the take and kills it.
      if (run.stopping) return run.term.show();
      run.stopping = true;
      run.term.sendText('\x03', false);
      bar.text = '$(sync~spin) Saving take...';
      status = 'Stopping: ' + run.label + ' (saving, do not stop again)...';
      postState();
    }),
    vscode.commands.registerCommand('studio.refreshTakes', refreshTakes),
    vscode.commands.registerCommand('studio.voOver', voOver),
    vscode.commands.registerCommand('studio.recrop', recrop),
    vscode.commands.registerCommand('studio.denoise', (el) => el && start('Denoise ' + el.file.name, s.denoiseArgs(tools(), el.file.path), { recording: false, out: { dir: path.join(path.dirname(el.file.path), 'denoised'), ext: '.wav' } })),
    vscode.commands.registerCommand('studio.transcribe', (el) => el && start('Transcribe ' + el.file.name, s.transcribeArgs(tools(), form.folder, el.file.path), { recording: false, out: { dir: media('audio', 'transcripts'), ext: '.md', open: true } })),
    vscode.commands.registerCommand('studio.revealInFinder', (el) => el && vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(el.file.path)))
  );
  watchFolder();
}

function deactivate() {}

module.exports = { activate, deactivate };
