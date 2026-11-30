const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const s = require('./studio');

const T = '/tools';
const F = '/v/my video';
const W = (script) => ['uv', 'run', '/tools/' + script];

// Quoting: plain words untouched, everything else single-quoted and round-trips through a real shell.
assert.strictEqual(s.quote('abc/d.py'), 'abc/d.py');
assert.strictEqual(s.quote('a b'), "'a b'");
assert.strictEqual(s.quote(''), "''");
const nasty = ["it's", 'a b', '$HOME', '`x`', '"q"', 'semi;colon', 'back\\slash', 'new\nline', '*'];
const echoed = execFileSync('/bin/zsh', ['-fc', 'print -rl -- ' + nasty.map(s.quote).join(' ')]).toString();
assert.strictEqual(echoed, nasty.join('\n') + '\n');
assert.strictEqual(s.commandLine(['uv', 'run', 'x y.py']), "uv run 'x y.py'");
assert.strictEqual(
  s.terminalLine(['uv', 'run', 'a.py'], '/tmp/e x'),
  "uv run a.py; c=$?; print -r -- $c > '/tmp/e x'; if (( c )); then print -r -- \"Studio: failed with exit code $c. Press Enter to close.\"; read -r; fi; exit $c"
);

// The terminal line really writes the exit code and passes it on (failure path answers the `read` from stdin).
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-test-'));
const exitFile = path.join(tmp, 'exit code');
let code = 0;
try {
  execFileSync('/bin/zsh', ['-fc', s.terminalLine(['sh', '-c', 'exit 3'], exitFile)], { input: '\n', stdio: ['pipe', 'ignore', 'ignore'] });
} catch (e) {
  code = e.status;
}
assert.strictEqual(code, 3);
assert.strictEqual(fs.readFileSync(exitFile, 'utf8').trim(), '3');
execFileSync('/bin/zsh', ['-fc', s.terminalLine(['true'], exitFile)]);
assert.strictEqual(fs.readFileSync(exitFile, 'utf8').trim(), '0');

const form = { section: '01_design', mic: 'Blue Snowball', source: 'display', display: '2', app: 'VSCodium', title: '', youtube: true, countdown: '3', duration: '' };

// Record Screen
assert.deepStrictEqual(s.recordScreenArgs(T, form), [...W('record_window.py'), '--display', '2', '--section', '01_design', '--youtube', '--count', '3']);
assert.deepStrictEqual(
  s.recordScreenArgs(T, { ...form, source: 'window', title: 'main.scad', section: '', youtube: false, countdown: '0', duration: '30' }),
  [...W('record_window.py'), 'VSCodium', '--title', 'main.scad', '--count', '0', '-d', '30']
);
assert.deepStrictEqual(s.recordScreenArgs(T, { ...form, source: 'window', app: '', section: '', youtube: false, countdown: '' }), [...W('record_window.py'), 'VSCodium', '--count', '3']);
assert.ok(!s.recordScreenArgs(T, form).includes('--audio'));
assert.deepStrictEqual(s.recordScreenArgs(T, form, true), [...W('record_window.py'), '--display', '2', '--section', '01_design', '--youtube', '--audio', '--count', '3']);
assert.deepStrictEqual(s.recordScreenArgs(T, form, false), s.recordScreenArgs(T, form));

// Record Voiceover
assert.deepStrictEqual(s.recordVoArgs(T, F, form), [...W('record_vo.py'), '--device', 'Blue Snowball', '--out', '/v/my video/media/audio', '--name', '01_design', '--countdown', '3']);
assert.deepStrictEqual(
  s.recordVoArgs(T, F, { ...form, section: '', duration: '20' }),
  [...W('record_vo.py'), '--device', 'Blue Snowball', '--out', '/v/my video/media/audio', '--name', 'vo', '--countdown', '3', '--seconds', '20']
);

// Practice
assert.deepStrictEqual(s.practiceArgs(T, F, form), [...W('record_vo.py'), '--device', 'Blue Snowball', '--seconds', '5', '--countdown', '3', '--name', 'practice', '--out', '/v/my video/media/audio/practice']);

// Voiceover over video: field checks, take length, recorder argv
const vo = { name: '01_design', start: '', end: '', offset: '' };
const ff = { ...form, folder: F };
assert.strictEqual(s.voCheck(vo, ff), '');
assert.strictEqual(s.voCheck({ ...vo, start: '45', end: ' 90.5 ', offset: '-0.1' }, ff), '');
assert.strictEqual(s.voCheck(vo, { ...ff, folder: '' }), 'Choose a save folder first.');
assert.strictEqual(s.voCheck(vo, { ...ff, mic: '' }), 'Choose a mic above first.');
assert.strictEqual(s.voCheck({ ...vo, name: ' ' }, ff), 'Name: letters, digits, _ - . only.');
assert.strictEqual(s.voCheck({ ...vo, name: 'a/b' }, ff), 'Name: letters, digits, _ - . only.');
assert.strictEqual(s.voCheck({ ...vo, start: 'abc' }, ff), 'Start s must be a number of seconds.');
assert.strictEqual(s.voCheck({ ...vo, offset: '1s' }, ff), 'Sync offset s must be a number of seconds.');
assert.strictEqual(s.voCheck({ ...vo, start: '-1' }, ff), 'Start s cannot be negative.');
assert.strictEqual(s.voCheck({ ...vo, start: '10', end: '10' }, ff), 'End s must be after Start s.');
assert.strictEqual(s.voCheck({ ...vo, end: '5' }, ff), '');
assert.strictEqual(s.voLength(vo, 120.5), 120.5);
assert.strictEqual(s.voLength({ ...vo, start: '20', end: '50' }, 120), 30);
assert.strictEqual(s.voLength({ ...vo, start: '100', end: '500' }, 120), 20);
assert.ok(s.voLength({ ...vo, start: '130' }, 120) <= 0);
assert.deepStrictEqual(
  s.voOverTabArgs('/ext/scripts/r.py', F, form, { ...vo, name: ' 01_design ' }, 30, '/t/r', '/t/g'),
  ['uv', 'run', '/ext/scripts/r.py', '--device', 'Blue Snowball', '--out', '/v/my video/media/audio', '--name', '01_design', '--length', '30', '--offset', '0', '--ready', '/t/r', '--go', '/t/g']
);
assert.deepStrictEqual(s.voOverTabArgs('/r.py', F, form, { ...vo, offset: '0.25' }, 1, 'r', 'g').slice(-6, -4), ['--offset', '0.25']);
assert.strictEqual(s.count({ countdown: '' }), '3');
assert.strictEqual(s.count({ countdown: '0' }), '0');

// Calibrate, Recrop, Denoise, Transcribe
assert.deepStrictEqual(s.calibrateArgs(T, { display: '1' }), [...W('record_window.py'), '--calibrate', '--display', '1']);
assert.deepStrictEqual(s.recropArgs(T, '/m/01_a_take_01_raw.mov'), [...W('record_window.py'), '--recrop', '/m/01_a_take_01_raw.mov', '-o', '/m/01_a_take_01.mov']);
assert.deepStrictEqual(s.denoiseArgs(T, '/m/a.wav'), [...W('enhance_vo.py'), '/m/a.wav']);
assert.deepStrictEqual(s.transcribeArgs(T, F, '/m/a.wav'), [...W('transcribe_vo.py'), '/m/a.wav', '--out', '/v/my video/media/audio/transcripts']);

// Mic list parsing (real loguru output format, with and without colour codes)
const listing = [
  'Installed 7 packages in 22ms',
  '2026-11-30 09:55:02.342 -06:00 | INFO     | __main__:list_inputs:34 - [0] MacBook Pro Microphone (1 ch, 48000 Hz)',
  '\x1b[32m2026-11-30\x1b[0m | \x1b[1mINFO\x1b[0m | x - \x1b[1m[3] Blue Snowball (1 ch, 44100 Hz)\x1b[0m',
  '[5] Mic (USB) [left] (2 ch, 48000 Hz)',
].join('\n');
assert.deepStrictEqual(s.parseMics(listing), [
  { index: 0, name: 'MacBook Pro Microphone', channels: 1 },
  { index: 3, name: 'Blue Snowball', channels: 1 },
  { index: 5, name: 'Mic (USB) [left]', channels: 2 },
]);
assert.deepStrictEqual(s.parseMics('nothing here'), []);

// Take names
assert.strictEqual(s.takeSection('01_design_take_02.mov'), '01_design');
assert.strictEqual(s.takeSection('01_design_take_02_raw.mov'), '01_design');
assert.strictEqual(s.takeSection('11_kinggrinder_v2_take_02_laser.mp4'), '11_kinggrinder_v2');
assert.strictEqual(s.takeSection('01_design_vo_take_01.wav'), '01_design');
assert.strictEqual(s.takeSection('01_design_20261115_130638.wav'), '01_design');
assert.strictEqual(s.takeSection('01_design_20261115_130638_denoised.wav'), '01_design');
assert.strictEqual(s.takeSection('01_design_20261115_130638.md'), '01_design');
assert.strictEqual(s.takeSection('practice_20261115_130638.wav'), 'practice');
assert.strictEqual(s.takeSection('calibration_raw.mov'), '');
assert.strictEqual(s.kindOf('a.MOV'), 'video');
assert.strictEqual(s.kindOf('a.wav'), 'audio');
assert.strictEqual(s.kindOf('a.png'), 'other');

// Grouping: by section, else by kind; newest first inside and across groups.
const groups = s.groupTakes([
  { name: '01_a_take_01.mov', mtime: 1 },
  { name: 'calibration_raw.mov', mtime: 5 },
  { name: '02_b_take_01.mov', mtime: 3 },
  { name: '01_a_vo_take_01.wav', mtime: 4 },
  { name: 'calibration_raw_calibration.png', mtime: 2 },
]);
assert.deepStrictEqual(groups.map((g) => [g.label, g.files.map((f) => f.name)]), [
  ['Screen recordings', ['calibration_raw.mov']],
  ['01_a', ['01_a_vo_take_01.wav', '01_a_take_01.mov']],
  ['02_b', ['02_b_take_01.mov']],
  ['Other files', ['calibration_raw_calibration.png']],
]);

// Files on disk: takes, sections, video folders, newest file.
const video = path.join(tmp, 'videos', 'long_form', 'case');
for (const d of ['video_outline/01_a', 'video_outline/02_b', 'media/screen_recordings', 'media/audio/denoised', 'media/audio/transcripts', 'node_modules/x/video_outline']) {
  fs.mkdirSync(path.join(video, d), { recursive: true });
}
for (const f of ['media/screen_recordings/01_a_take_01.mov', 'media/screen_recordings/.DS_Store', 'media/audio/01_a_vo_take_01.wav', 'media/audio/denoised/x_denoised.wav', 'media/audio/transcripts/x.md', 'media/other.txt']) {
  fs.writeFileSync(path.join(video, f), 'x');
}
assert.deepStrictEqual(
  s.listTakes(video).map((t) => path.join(t.rel, t.name)).sort(),
  ['audio/01_a_vo_take_01.wav', 'audio/denoised/x_denoised.wav', 'audio/transcripts/x.md', 'screen_recordings/01_a_take_01.mov']
);
assert.deepStrictEqual(s.listTakes(path.join(tmp, 'nope')), []);
assert.deepStrictEqual(s.listSections(video), ['01_a', '02_b']);
assert.deepStrictEqual(s.listSections(tmp), []);
assert.deepStrictEqual(s.findVideoFolders(tmp, 4), [video]);
assert.deepStrictEqual(s.findVideoFolders(tmp, 2), []);
const audio = path.join(video, 'media', 'audio');
fs.utimesSync(path.join(audio, '01_a_vo_take_01.wav'), new Date(5000), new Date(5000));
assert.strictEqual(s.newestFile(audio, '.wav', 0), path.join(audio, '01_a_vo_take_01.wav'));
assert.strictEqual(s.newestFile(audio, '.wav', 10000), undefined);
assert.strictEqual(s.newestFile(path.join(tmp, 'nope'), '.wav', 0), undefined);

assert.strictEqual(s.countDisplays('{"SPDisplaysDataType":[{"spdisplays_ndrvs":[{}]},{"spdisplays_ndrvs":[{}]},{}]}'), 2);
assert.strictEqual(s.countDisplays('not json'), 0);

// Destinations: next take number from real files (raw and other sections ignored, gaps keep the max), else <timestamp> names.
const shots = path.join(video, 'media', 'screen_recordings');
for (const f of ['01_a_take_03.mov', '01_a_take_07_raw.mov', '01_ab_take_09.mov', '02_b_take_05.mov', '01_a_take_04.wav']) fs.writeFileSync(path.join(shots, f), 'x');
const d = s.destinations({ ...form, folder: video, section: '01_a' });
assert.strictEqual(d.screen, path.join(shots, '01_a_take_04.mov'));
assert.strictEqual(d.vo, path.join(audio, '01_a_<timestamp>.wav'));
assert.strictEqual(d.practice, path.join(audio, 'practice', 'practice_<timestamp>.wav'));
assert.strictEqual(s.destinations({ ...form, folder: video, section: '03_c' }).screen, path.join(shots, '03_c_take_01.mov'));
assert.strictEqual(s.destinations({ ...form, folder: path.join(tmp, 'nope'), section: '01_a' }).screen, path.join(tmp, 'nope/media/screen_recordings/01_a_take_01.mov'));
assert.strictEqual(s.destinations({ ...form, folder: F, section: '' }).screen, '/v/my video/media/screen_recordings/VSCodium_<timestamp>.mov');
assert.strictEqual(s.destinations({ ...form, folder: F, section: '', app: 'Google Chrome' }).screen, '/v/my video/media/screen_recordings/VSCodium_<timestamp>.mov');
assert.strictEqual(s.destinations({ ...form, folder: F, section: '', source: 'window', app: 'Google Chrome' }).screen, '/v/my video/media/screen_recordings/Google_Chrome_<timestamp>.mov');
assert.strictEqual(s.destinations({ ...form, folder: F, section: '' }).vo, '/v/my video/media/audio/vo_<timestamp>.wav');
assert.deepStrictEqual(s.destinations({ ...form, folder: '' }), { screen: '', vo: '', practice: '' });

// Default input device (real system_profiler layout: devices under _items).
assert.strictEqual(s.defaultInput(JSON.stringify({ SPAudioDataType: [{ _name: 'coreaudio_device', _items: [
  { _name: 'External Headphones', coreaudio_default_audio_output_device: 'spaudio_yes' },
  { _name: 'Blue Snowball', coreaudio_default_audio_input_device: 'spaudio_yes' },
  { _name: 'MacBook Pro Microphone', coreaudio_device_input: 1 },
] }] })), 'Blue Snowball');
assert.strictEqual(s.defaultInput('{"SPAudioDataType":[{"_items":[{"_name":"x"}]},{}]}'), '');
assert.strictEqual(s.defaultInput('not json'), '');

fs.rmSync(tmp, { recursive: true, force: true });
console.log('studio tests passed');
