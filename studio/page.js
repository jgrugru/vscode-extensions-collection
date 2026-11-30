/** Sidebar webview shell for the Record form; behaviour is media/view.js. */
function page(nonce, cspSource, scriptUri, styleUri) {
  const csp = ["default-src 'none'", 'style-src ' + cspSource, "script-src 'nonce-" + nonce + "'"].join('; ');
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<link rel="stylesheet" href="${styleUri}">
</head><body>
<label>Folder</label>
<div class="row"><input id="folder" type="text" readonly placeholder="Choose a save folder"><button id="browse" class="secondary">Browse</button></div>
<select id="folders"></select>

<label for="section">Section</label>
<input id="section" type="text" list="sections" placeholder="e.g. 01_design (optional)">
<datalist id="sections"></datalist>

<label for="mic">Mic</label>
<div class="row"><select id="mic"></select><button id="refreshMics" class="secondary" title="Refresh mic list">&#x21bb;</button></div>
<div id="micNote" class="note"></div>

<label>Screen source</label>
<div class="row"><label class="inline"><input type="radio" name="source" value="display"> Display</label><input id="display" type="number" min="1" step="1" class="short"></div>
<div class="row"><label class="inline"><input type="radio" name="source" value="window"> Window</label><input id="app" type="text" placeholder="App name"></div>
<input id="title" type="text" placeholder="Window title contains (optional)">

<label class="inline"><input id="youtube" type="checkbox"> YouTube crop (16:9)</label>
<div class="row">
  <div><label for="countdown">Countdown s</label><input id="countdown" type="number" min="0" step="1"></div>
  <div><label for="duration">Duration s</label><input id="duration" type="number" min="1" step="1" placeholder="until Stop"></div>
</div>

<div id="vo" class="section" hidden>
  <h3>Voiceover over video</h3>
  <label for="voVideo">Video</label>
  <input id="voVideo" type="text" readonly>
  <label for="voName">Name</label>
  <input id="voName" type="text">
  <div class="row">
    <div><label for="voStart">Start s</label><input id="voStart" type="text" placeholder="0"></div>
    <div><label for="voEnd">End s</label><input id="voEnd" type="text" placeholder="video end"></div>
    <div><label for="voOffset">Sync offset s</label><input id="voOffset" type="text" placeholder="0"></div>
  </div>
  <div class="note">Saves to <span id="voDest"></span></div>
  <div class="note">Uses Mic and Countdown above. The video plays muted in an editor tab; the take starts when it starts.</div>
  <div class="row"><button id="voGo">Start Voiceover</button><button id="voCancel" class="secondary">Cancel</button></div>
  <div id="voNote" class="note"></div>
</div>

<div id="dest" class="note">
  <div>Screen saves to: <span id="destScreen"></span></div>
  <div>Voiceover saves to: <span id="destVo"></span></div>
  <div>Practice saves to: <span id="destPractice"></span></div>
</div>
<div id="buttons">
  <button data-action="recordScreenMic" class="wide">Record Screen + Mic</button>
  <button data-action="recordScreen">Record Screen</button>
  <button data-action="recordVo">Record Voiceover</button>
  <button data-action="practice" class="secondary">Practice (5 s)</button>
  <button data-action="calibrate" class="secondary">Calibrate screen crop</button>
</div>
<div id="inputNote" class="note"></div>
<button id="stop" class="stop" hidden>Stop</button>
<div id="status" class="note"></div>
<script nonce="${nonce}" src="${scriptUri}"></script>
</body></html>`;
}

/** Editor tab that plays the video muted for a voiceover; behaviour is media/vo.js. */
function voPage(nonce, cspSource, scriptUri, videoUri, start, end) {
  const csp = ["default-src 'none'", 'media-src ' + cspSource, "style-src 'nonce-" + nonce + "'", "script-src 'nonce-" + nonce + "'"].join('; ');
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<style nonce="${nonce}">
html, body { margin: 0; height: 100%; background: #000; color: #fff; font-family: var(--vscode-font-family); }
body { display: flex; align-items: center; justify-content: center; position: relative; }
video { max-width: 100%; max-height: 100%; }
#count { position: absolute; font-size: 30vh; font-weight: 700; text-shadow: 0 0 30px #000; }
#msg { position: absolute; bottom: 16px; left: 16px; right: 16px; text-align: center; font-size: 1.2em; text-shadow: 0 0 6px #000; }
</style>
</head><body data-start="${start}" data-end="${end}">
<video id="video" src="${videoUri}" muted preload="auto"></video>
<div id="count"></div>
<div id="msg">Loading video...</div>
<script nonce="${nonce}" src="${scriptUri}"></script>
</body></html>`;
}

module.exports = { page, voPage };
