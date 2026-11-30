// Pure logic: no `vscode` import, so studio.test.js runs it with plain node.
const fs = require('fs');
const path = require('path');

function quote(s) {
  s = String(s);
  return /^[A-Za-z0-9_\/.,:=@%+-]+$/.test(s) ? s : "'" + s.replace(/'/g, "'\\''") + "'";
}

function commandLine(argv) {
  return argv.map(quote).join(' ');
}

// No `exec`: the shell outlives the script so it can write the exit code and, on failure, keep the output on screen.
function terminalLine(argv, exitFile) {
  return commandLine(argv) + '; c=$?; print -r -- $c > ' + quote(exitFile) +
    "; if (( c )); then print -r -- \"Studio: failed with exit code $c. Press Enter to close.\"; read -r; fi; exit $c";
}

function int(v, fallback) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

const uv = (tools, script, args) => ['uv', 'run', path.join(tools, script), ...args];
const count = (f) => String(int(f.countdown, 3));
const audioDir = (folder) => path.join(folder, 'media', 'audio');

function recordScreenArgs(tools, f, audio) {
  const a = f.source === 'window'
    ? [f.app || 'VSCodium', ...(f.title ? ['--title', f.title] : [])]
    : ['--display', String(int(f.display, 2) || 2)];
  if (f.section) a.push('--section', f.section);
  if (f.youtube) a.push('--youtube');
  if (audio) a.push('--audio');
  a.push('--count', count(f));
  if (int(f.duration, 0)) a.push('-d', String(int(f.duration, 0)));
  return uv(tools, 'record_window.py', a);
}

function recordVoArgs(tools, folder, f) {
  const a = ['--device', f.mic, '--out', audioDir(folder), '--name', f.section || 'vo', '--countdown', count(f)];
  if (int(f.duration, 0)) a.push('--seconds', String(int(f.duration, 0)));
  return uv(tools, 'record_vo.py', a);
}

function practiceArgs(tools, folder, f) {
  return uv(tools, 'record_vo.py', ['--device', f.mic, '--seconds', '5', '--countdown', count(f), '--name', 'practice', '--out', path.join(audioDir(folder), 'practice')]);
}

// Voiceover over video fields v: { name, start, end, offset } strings from the Record form; blank = default.
// Returns the first problem as a sentence, or '' when Start Voiceover can go ahead.
function voCheck(v, f) {
  if (!f.folder) return 'Choose a save folder first.';
  if (!f.mic) return 'Choose a mic above first.';
  if (!/^[\w.-]+$/.test(v.name.trim())) return 'Name: letters, digits, _ - . only.';
  for (const [k, label] of [['start', 'Start s'], ['end', 'End s'], ['offset', 'Sync offset s']]) {
    if (v[k].trim() && !Number.isFinite(Number(v[k]))) return label + ' must be a number of seconds.';
  }
  if (Number(v.start) < 0) return 'Start s cannot be negative.';
  if (v.end.trim() && Number(v.end) <= Number(v.start)) return 'End s must be after Start s.';
  return '';
}

// Take length in seconds once the video duration is known; <= 0 means Start is past the end.
function voLength(v, duration) {
  return Math.min(v.end.trim() ? Number(v.end) : duration, duration) - Number(v.start);
}

function voOverTabArgs(script, folder, f, v, length, ready, go) {
  return ['uv', 'run', script, '--device', f.mic, '--out', audioDir(folder), '--name', v.name.trim(),
    '--length', String(length), '--offset', String(Number(v.offset) || 0), '--ready', ready, '--go', go];
}

function calibrateArgs(tools, f) {
  return uv(tools, 'record_window.py', ['--calibrate', '--display', String(int(f.display, 2) || 2)]);
}

function recropArgs(tools, raw) {
  return uv(tools, 'record_window.py', ['--recrop', raw, '-o', raw.replace(/_raw\.mov$/, '.mov')]);
}

function denoiseArgs(tools, file) {
  return uv(tools, 'enhance_vo.py', [file]);
}

function transcribeArgs(tools, folder, file) {
  return uv(tools, 'transcribe_vo.py', [file, '--out', path.join(audioDir(folder), 'transcripts')]);
}

// record_vo.py --list logs (loguru, stderr) lines like "... - [3] Blue Snowball (1 ch, 48000 Hz)".
function parseMics(text) {
  const mics = [];
  for (const line of text.replace(/\x1b\[[0-9;]*m/g, '').split('\n')) {
    const m = line.match(/\[(\d+)\]\s+(.+?)\s+\((\d+) ch, (\d+) Hz\)\s*$/);
    if (m) mics.push({ index: Number(m[1]), name: m[2], channels: Number(m[3]) });
  }
  return mics;
}

// "01_design_take_02_raw.mov", "01_design_vo_take_01.wav" -> "01_design"; "01_design_20261115_130638_denoised.wav" -> "01_design".
function takeSection(name) {
  const m = name.match(/^(.+?)_(?:vo_)?take_\d+/) || name.match(/^(.+?)_\d{8}_\d{6}/);
  return m ? m[1] : '';
}

function kindOf(name) {
  const ext = path.extname(name).toLowerCase();
  if (['.mov', '.mp4', '.m4v'].includes(ext)) return 'video';
  if (ext === '.wav') return 'audio';
  return 'other';
}

const kindLabels = { video: 'Screen recordings', audio: 'Audio', other: 'Other files' };

// files: [{ name, path, mtime, rel }] -> [{ label, files }], newest first (groups by their newest file).
function groupTakes(files) {
  const groups = new Map();
  for (const f of [...files].sort((a, b) => b.mtime - a.mtime)) {
    const label = takeSection(f.name) || kindLabels[kindOf(f.name)];
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(f);
  }
  return [...groups].map(([label, list]) => ({ label, files: list }));
}

// Files under <folder>/media/screen_recordings and <folder>/media/audio (and their subfolders: denoised, transcripts, ...).
function listTakes(folder) {
  const media = path.join(folder, 'media');
  const out = [];
  const walk = (dir, depth) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith('.')) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory() && depth > 0) walk(p, depth - 1);
      else if (e.isFile()) out.push({ name: e.name, path: p, mtime: fs.statSync(p).mtimeMs, rel: path.relative(media, dir) });
    }
  };
  walk(path.join(media, 'screen_recordings'), 1);
  walk(path.join(media, 'audio'), 2);
  return out;
}

function listSections(folder) {
  try {
    return fs.readdirSync(path.join(folder, 'video_outline'), { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
  } catch {
    return [];
  }
}

// Folders up to `depth` levels below root that contain video_outline/.
function findVideoFolders(root, depth) {
  const found = [];
  const walk = (dir, d) => {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    if (entries.some((e) => e.isDirectory() && e.name === 'video_outline')) found.push(dir);
    if (d === 0) return;
    for (const e of entries) {
      if (e.isDirectory() && !e.name.startsWith('.') && !['node_modules', 'media', 'video_outline', '__pycache__'].includes(e.name)) {
        walk(path.join(dir, e.name), d - 1);
      }
    }
  };
  walk(root, depth);
  return found.sort();
}

// Newest file in dir with this extension written since `since` (ms), or undefined.
function newestFile(dir, ext, since) {
  let best;
  try {
    for (const name of fs.readdirSync(dir)) {
      if (path.extname(name).toLowerCase() !== ext) continue;
      const p = path.join(dir, name);
      const t = fs.statSync(p).mtimeMs;
      if (t >= since && (!best || t > best.t)) best = { p, t };
    }
  } catch {
    return undefined;
  }
  return best && best.p;
}

// Where each record button will write; mirrors record_window.py main() and record_vo.py record() (scripts run with cwd = folder).
function destinations(f) {
  if (!f.folder) return { screen: '', vo: '', practice: '' };
  const screens = path.join(f.folder, 'media', 'screen_recordings');
  let screen;
  if (f.section) {
    // Same as the script: glob <section>_take_*.mov, then _take_(\d+)\.mov$ on the name.
    let names = [];
    try {
      names = fs.readdirSync(screens);
    } catch {}
    const taken = names.filter((n) => n.startsWith(f.section + '_take_') && n.endsWith('.mov'))
      .map((n) => n.match(/_take_(\d+)\.mov$/)).filter(Boolean).map((m) => Number(m[1]));
    screen = path.join(screens, f.section + '_take_' + String(Math.max(0, ...taken) + 1).padStart(2, '0') + '.mov');
  } else {
    screen = path.join(screens, (f.source === 'window' ? f.app || 'VSCodium' : 'VSCodium').replace(/ /g, '_') + '_<timestamp>.mov');
  }
  return {
    screen,
    vo: path.join(audioDir(f.folder), (f.section || 'vo') + '_<timestamp>.wav'),
    practice: path.join(audioDir(f.folder), 'practice', 'practice_<timestamp>.wav'),
  };
}

/** Name of the default input device in `system_profiler SPAudioDataType -json` output; '' when it cannot be read. */
function defaultInput(json) {
  try {
    const d = JSON.parse(json).SPAudioDataType.flatMap((g) => g._items || [])
      .find((i) => i.coreaudio_default_audio_input_device === 'spaudio_yes');
    return d ? d._name : '';
  } catch {
    return '';
  }
}

/** Connected displays in `system_profiler SPDisplaysDataType -json` output; 0 when it cannot be read. */
function countDisplays(json) {
  try {
    return JSON.parse(json).SPDisplaysDataType.reduce((n, gpu) => n + (gpu.spdisplays_ndrvs || []).length, 0);
  } catch {
    return 0;
  }
}

module.exports = {
  countDisplays, defaultInput, destinations,
  quote, commandLine, terminalLine, count,
  recordScreenArgs, recordVoArgs, practiceArgs, voCheck, voLength, voOverTabArgs, calibrateArgs, recropArgs, denoiseArgs, transcribeArgs,
  parseMics, takeSection, kindOf, groupTakes, listTakes, listSections, findVideoFolders, newestFile,
};
