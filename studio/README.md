# Studio

Clickable remote control for the recording scripts in `youtube-videos/tools`. Every button builds the same `uv run <script> <flags>` command you would type and runs it in a terminal, with the save folder as the working directory. Nothing is re-implemented.

## Record view

- **Folder**: the video folder takes are saved under (`media/screen_recordings`, `media/audio`, `video_outline/<section>`). Browse, or pick a workspace folder that has `video_outline/`.
- **Section** (optional, suggestions from `video_outline/`), **Mic** (from `record_vo.py --list`), **Screen source** (display N or app window), **YouTube crop**, **Countdown**, **Duration** (blank = until Stop).
- **Saves to** lines above the buttons show the exact file each button will write (next take number included); the status line repeats it while recording.
- **Record Screen + Mic** (`record_window.py --audio`: screen plus the macOS default input, not the Mic dropdown, in one `.mov`; the form shows which device that is), **Record Screen** (`record_window.py`, silent; both close the sidebar), **Record Voiceover** (`record_vo.py`), **Practice (5 s)** (records 5 s to `media/audio/practice` and opens it), **Calibrate screen crop** (opens the preview png).
- **Stop** sends Ctrl+C to the script, the same as pressing it in a terminal, so the file is finalized. Also: the red `REC m:ss` status bar item, `Studio: Stop Recording` in the palette, or `Cmd+Shift+Esc` while recording.

Recordings run in a hidden terminal. If a run fails, its terminal is shown with the script's output; press Enter there to close it.

## Takes view

Files in `media/screen_recordings` and `media/audio` (with `denoised/`, `enhanced/`, `transcripts/`, `practice/`), grouped by section, newest first. Click to open (`.mov` and `.wav` play in the editor).

- Videos (.mov, .mp4): Record Voiceover, Reveal in Finder. `*_raw.mov` also: Recrop.
- Audio: Denoise (`enhance_vo.py`), Transcribe (`transcribe_vo.py`, opens the .md), Reveal in Finder.

## Voiceover over a video

Record Voiceover on a video (right-click or the mic button) opens a **Voiceover over video** section in the Record view:

- **Video** (read-only), **Name** (from the take name, else Section, else `vo`; used for `<name>_vo_take_NN.wav` and the `video_outline/<name>/` link), **Start s** / **End s** (blank = whole video), **Sync offset s** (extra constant player lag to cut, default 0). Mic and Countdown come from the form above.
- **Start Voiceover** opens the video muted in an editor tab. When the video is loaded, the extension starts `scripts/record_vo_over_tab.py` (bundled, run with `uv run`), which opens the mic. Once the mic is live the tab counts down over the paused frame and plays; the moment the video is playing the recorder marks that as sample 0 and records End - Start seconds, then stops by itself.
- Output is the same as `record_vo_over_video.py`: `media/audio/<name>_vo_take_NN.wav` (PCM_24 mono 48 kHz, next free take number), linked into `video_outline/<name>/` when that folder exists.
- Stop (button, status bar, `Cmd+Shift+Esc`, or closing the video tab) ends early and saves from the video start, padded to the full length. Stopping before the video plays saves nothing.
- The section stays open for retakes; Cancel hides it. If the video cannot play in VS Code, the tab and the section say so and nothing records.

## Setting

`studio.toolsPath` - folder with the scripts (default `/Users/jeff/projects/youtube-videos/tools`).

Commands run through `/bin/zsh -lic` so `uv` and `ffmpeg` from your shell PATH are found.

## Develop

`npm test` (plain `node studio.test.js`), `npm run package`. Recorder tests (synthetic arrays and a fake mic stream, no audio device): `uv run scripts/test_record_vo_over_tab.py`.
