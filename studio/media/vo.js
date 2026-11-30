(function () {
  // Plays the video muted for a voiceover. The extension is the clock master:
  // loaded -> (recorder starts, mic live) -> countdown -> play() -> 'playing' -> extension creates the go file.
  const vscode = acquireVsCodeApi();
  const video = document.getElementById('video');
  const count = document.getElementById('count');
  const msg = document.getElementById('msg');
  const start = Number(document.body.dataset.start) || 0;
  const end = Number(document.body.dataset.end) || Infinity;
  let loaded = false;
  let timer;
  let stopped = false;
  let failed = false;

  function fail(text) {
    if (failed || stopped) return;
    failed = true;
    msg.textContent = text;
    vscode.postMessage({ type: 'error', message: text });
  }

  function ready() {
    if (loaded) return;
    loaded = true;
    msg.textContent = 'Starting the recorder...';
    vscode.postMessage({ type: 'loaded', duration: video.duration });
  }

  video.addEventListener('error', function () {
    const e = video.error;
    fail('This video cannot play in VS Code (' + (e && e.message ? e.message : 'unsupported format or codec') + ').');
  });
  video.addEventListener('loadeddata', function () {
    if (!video.videoWidth) return fail('This video cannot play in VS Code (no decodable video track).');
    if (start > 0 && start < video.duration) video.currentTime = start;
    else ready();
  });
  video.addEventListener('seeked', ready);
  video.addEventListener('playing', function () {
    msg.textContent = '';
    vscode.postMessage({ type: 'playing' });
    requestAnimationFrame(function check() {
      if (video.currentTime >= end) video.pause();
      else if (!video.paused) requestAnimationFrame(check);
    });
  }, { once: true });

  function play() {
    count.textContent = '';
    if (stopped) return;
    video.play().catch(function (e) { fail('The video would not play: ' + e.message); });
  }

  window.addEventListener('message', function (event) {
    const m = event.data;
    if (m.type === 'countdown' && !stopped) {
      msg.textContent = '';
      let n = m.seconds;
      if (n <= 0) return play();
      count.textContent = n;
      timer = setInterval(function () {
        n -= 1;
        if (n > 0) count.textContent = n;
        else { clearInterval(timer); play(); }
      }, 1000);
    }
    if (m.type === 'stop') {
      stopped = true;
      clearInterval(timer);
      count.textContent = '';
      video.pause();
      if (!failed) msg.textContent = 'Take finished. Close this tab or start another take from the Record view.';
    }
  });
})();
