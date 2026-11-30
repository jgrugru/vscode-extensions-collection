# Extensions

Monorepo layout: one folder per extension, each self-contained (own `package.json`, `LICENSE`, `README.md`, `.vscodeignore`). Except `openscad-preview/` (see below), there is no build step, no bundler, no TypeScript: plain CommonJS JavaScript, `main` points straight at `extension.js`. Only dev dependency is `@types/vscode`. Publisher for all is `jgrugru`, version `0.1.0`, engine `vscode ^1.84.0`, `activationEvents: []` (VS Code activates on contributed views and commands).

| Folder | Package name | Display name | Sidebar |
|---|---|---|---|
| `dlt/` | `vscode-extension-dlt` | dlt Pipelines | own activity bar icon, label "dlt" |
| `motherduck/` | `vscode-extension-motherduck` | MotherDuck Explorer | own activity bar icon, duck |
| `duckdb/` | `vscode-extension-duckdb` | DuckDB Terminal | no activity bar icon; adds a "MotherDuck" view to the Explorer sidebar |
| `size/` | `vscode-extension-size` | Measure Size | none; adds "Measure Size" to the Explorer right-click menu |
| `assets/` | `vscode-extension-assets` | Asset Finder | own activity bar icon, stacked frames with a play triangle |
| `openscad-preview/` | `vscode-extension-openscad-preview` | OpenSCAD Preview (jgrugru) | none; editor title button opens a 3D preview panel for `.scad` files |
| `studio/` | `vscode-extension-studio` | Studio | own activity bar icon, video camera with a record dot |

Tests: `npm test` in each folder runs plain `node <file>.test.js` (no test framework). Package: `npm run package` (`npx @vscode/vsce package`). Test files are excluded from the vsix via `.vscodeignore`.

## dlt

Finds Python files that call `dlt.pipeline()` and runs them with one click.

- `extension.js` - tree view, scan, run/stop commands, run status per file. Runs through a VS Code task of type `dltPipeline` (`file` property).
- `pipelines.js` - pure logic: `findPipeline(text)` detects a pipeline and its name, `buildCommand` builds the shell command. Tested by `pipelines.test.js`.
- Ids: view container `dltPipelines`, view `dltPipelines.pipelines`, commands `dltPipelines.run|stop|refresh`.
- Tree item `contextValue` is `dltPipeline.idle` or `dltPipeline.running`; the inline run/stop buttons key off it in `menus.view/item/context`.
- Setting `dltPipelines.runCommand` overrides the command (`${file}`, `${module}`). Default is `python <file>` or `python -m <module>` for `__main__.py`, with `uv run` when the workspace has `uv.lock`.
- Scan excludes `.venv`, `venv`, `node_modules`, `site-packages`.

## motherduck

Native tree of MotherDuck databases, schemas, tables and snapshots; row preview; open dives; download a database, table or snapshot as a local `.duckdb` file.

- `extension.js` is a 9 line shim that calls `registerMotherDuck(context)` from `motherduck.js`.
- `motherduck.js` - all UI and commands. Talks to MotherDuck by shelling out to the `duckdb` CLI (`duckdb md: -json -c <sql>`), token passed in the `motherduck_token` env var. Requires `duckdb` on PATH.
- Tree loads lazily, one small query per expand: databases (root) > Schemas / Backups groups (no query) > schemas (`schemasSql`) > tables (`tablesSql`, per schema) > columns (`columnsSql`, per table). Backups (`listSnapshotsSql`) only load when the Backups node is expanded. Never fetch a whole database's columns in one query.
- `cache.js` - `createTtlCache`: in-memory TTL cache (shares in-flight loads, skips failures). Wraps tree reads only (`cachedQuery`); previews and downloads bypass it. Setting `motherduckExplorer.cacheTtlSeconds` (default 300, 0 = off). Refresh button and sign in/out clear it. Not persisted across window reloads.
- Every query spawns a fresh `duckdb md:` process, so each expand pays connection cost. Untried speedups: one long-lived duckdb process, `attach_mode=single` connection string for `md_information_schema` queries. Both need a real token to benchmark.
- `sql.js` - SQL builders and quoting (`ident`, `sqlString`). `format.js` - byte and duration formatting. `download.js` - download target safety (no overwrite corruption, default save path). Each has a `.test.js`.
- Token: stored in `context.secrets` under `motherduck_token`; falls back to env `motherduck_token` / `MOTHERDUCK_TOKEN`. Context key `motherduckExplorer.signedIn` toggles the welcome views.
- Ids: container `motherduckExplorer`, view `motherduckExplorer.databases`, commands `motherduckExplorer.*`.
- Tree item `contextValue` values: `database`, `table`, `snapshot`; menus key off them.

## duckdb

Right-click a data file (`.duckdb .ddb .db .csv .tsv .parquet .json .jsonl .ndjson .xlsx`) in the Explorer to open it in the DuckDB UI, a terminal shell, or a schema webview, or upload it to MotherDuck.

- `extension.js` - commands, terminal launch, `DATA_READERS` map (extension to reader function).
- `proxy.js` - small framing proxy in front of the DuckDB UI port (`duckdbTerminal.uiPort`, default 4213; DuckDB itself uses the next port).
- `schema.js` - reads schema and renders the webview HTML. `sql.js` - quoting helpers.
- `motherduck.js` - its own copy of a MotherDuck browser (view `duckdbTerminal.motherduck` in the Explorer, with shares). This overlaps the `motherduck/` extension; it is a separate implementation, not shared code.
- Settings: `duckdbTerminal.uiPort`, `duckdbTerminal.executablePath`.
- `.superpowers/` and `.vscode/` are local tooling folders.

## size

Right-click any file or folder in the Explorer, **Measure Size** shows the total size in a notification (with file and folder counts, and a Copy button). Works on a multi-selection.

- `extension.js` - the `measureSize.measure` command: progress notification (cancellable), then the result message.
- `size.js` - pure logic: `measure(path, isCancelled, totals)` walks the tree with `lstat` (symlinks not followed, unreadable items counted as skipped), `formatBytes` (decimal units like Finder), `describe` builds the message. Tested by `size.test.js`.
- Ids: command `measureSize.measure`, hidden from the palette. Menu `explorer/context`, `when: resourceScheme == file`, group `7_modification@9`.
- Size is the sum of logical file sizes, not blocks on disk, so it can differ from `du`.

## assets

Sidebar gallery (webview view) of every image and video in the workspace: thumbnails, type chips (PNG, MP4, ...), name filter, click to open, right-click file actions.

- `extension.js` - webview view provider, scan, file watcher (debounced rescan), commands. Opens with the built-in `media-preview` editors (`imagePreview.previewEditor`, `vscode.videoPreview`) through `vscode.openWith`, so `.mov` and `.m4v` play too.
- `assets.js` - pure logic: `kindMap`, `walk` (own `readdir` walk, case-insensitive extensions, skips `excludeFolders`, no symlinks, capped at `maxFiles`), `thumbName`, `ffmpegArgs`, `ffmpegCandidates`.
- `thumbs.js` - `createThumbnailer`: one jpg frame per video via `ffmpeg` (keyframe near 1s with `-skip_frame nokey -noaccurate_seek`, falls back to 0s), 4 at a time and newest request first, cached in `globalStorage/thumbs` keyed by path, mtime and size. The host sends the jpg to the webview as a data URI (loading it by webview URI from globalStorage did not render). Failures go to the "Asset Finder" output channel. Tries the configured path, then `/opt/homebrew/bin` and `/usr/local/bin`, because the editor's PATH often lacks Homebrew.
- `page.js` - HTML shell and CSP. `media/view.js` and `media/view.css` - the gallery. Video thumbnails are requested lazily (IntersectionObserver); with no ffmpeg the tile falls back to a `<video preload="metadata">`.
- Tiles are grouped by folder (collapsible headers; toggle chip switches to one flat grid). With more than 24 assets in several folders, folders start closed, so only an opened folder asks for thumbnails. A search opens every match. Open/closed state and mode live in webview state.
- Thumbnail size: `assetFinder.smaller|bigger` title buttons post `zoom` to the webview, which steps a `--tile` CSS variable (kept in webview state).- Right-click menu is `menus.webview/context`; each tile carries `data-vscode-context` with `webviewSection: "asset"` and `assetPath`. Commands look the path up in the current scan (`known`), never trust it blindly.
- Ids: container `assetFinder`, view `assetFinder.assets`, commands `assetFinder.refresh|open|openExternal|revealInFinder|revealInExplorer|copyPath|copyRelativePath`.
- Settings: `assetFinder.imageExtensions`, `videoExtensions`, `excludeFolders`, `maxFiles`, `ffmpegPath`.
- Tests (`assets.test.js`) make real clips with ffmpeg when it is installed; skipped otherwise.

## studio

Remote control for the recording scripts in `youtube-videos/tools` (`record_window.py`, `record_vo.py`, `enhance_vo.py`, `transcribe_vo.py`). Re-implements nothing for those: builds the same `uv run <script> <flags>` command and runs it in a terminal whose cwd is the chosen save folder. The one bundled script is `scripts/record_vo_over_tab.py` (voiceover over video, below).

- `extension.js` - Record webview view, Takes tree, runs, status bar, commands, voiceover video panel.
- `studio.js` - pure logic: shell `quote`, `commandLine`, `terminalLine`, one argv builder per script action, `voCheck` (voiceover field validation), `voLength`, `parseMics` (loguru lines `[3] Name (1 ch, 48000 Hz)`), `takeSection`, `groupTakes`, `listTakes`, `listSections`, `findVideoFolders`, `newestFile`. Tested by `studio.test.js`.
- `page.js` - HTML shells and CSP: `page` (Record form) and `voPage` (video tab). `media/view.js`, `media/view.css` - the form. `media/vo.js` - the video tab.
- Voiceover over video (Takes: `studio.voOver` "Record Voiceover" on `video`/`rawVideo`): reveals a hidden "Voiceover over video" section in the Record form (Video, Name, Start s, End s, Sync offset s; uses the form's Mic and Countdown; validation inline via `voCheck`; section state lives only for the window). Start Voiceover opens a `studio.vo` webview panel with `<video muted>` (`localResourceRoots` = media + the video's folder, CSP `media-src`). Protocol, extension as clock master: panel posts `loaded` (duration, after seeking to Start) -> extension runs `record_vo_over_tab.py --length --offset --ready <tmp> --go <tmp>` through the normal `start()` -> recorder opens the mic, writes ready -> `tick()` sees it and posts `countdown` -> panel counts down, `play()`, posts `playing` -> extension writes the go file at once -> recorder (polling every 2 ms) takes that as sample 0, records `length` s and exits. Ctrl+C after go saves (padded), before go saves nothing. `finish()` posts `stop` (pause) to the panel; closing the panel sends Stop. Recorder tests: `uv run scripts/test_record_vo_over_tab.py` (synthetic arrays, fake `InputStream`, real SIGINT).
- Runs: `createTerminal({ shellPath: '/bin/zsh', shellArgs: ['-lic', terminalLine(argv, exitFile)], cwd: folder })`, `hideFromUser` for recordings. The line is `<cmd>; c=$?; print $c > exitFile; if (( c )); then ...; read; fi; exit $c`, not `exec`: the shell writes the exit code to a temp file (polled every 500 ms) and on failure waits for Enter, so the failed terminal is revealed with the script's output still on screen. One run at a time.
- Stop is `terminal.sendText('\x03', false)`: SIGINT through the pty, which `screencapture` needs to finalize the .mov. Never kill or dispose a recording terminal. Verified in a VSCodium test instance with stand-in scripts (hidden terminal, uv, child process finalizing on SIGINT).
- Mic list: `uv run record_vo.py --list` through `zsh -lic` with `child_process`, loaded when the Record view opens (first run can install dependencies).
- Save folder, section, mic and the other fields are kept in workspaceState (`studio.form`) and webview state. Folder quick picks: workspace folders up to 4 levels deep that contain `video_outline/`.
- Record modes: `recordScreenMic` (`recordScreenArgs(t, form, true)` adds `--audio`: `screencapture -g`, the macOS default input, not the form's Mic), `recordScreen` (silent), `recordVo`. Both screen modes close the sidebar. `defaultInput` (from `system_profiler SPAudioDataType -json`, loaded with the mics) names that device in `#inputNote`.
- Saves to: `destinations(form)` -> `{ screen, vo, practice }` mirrors the scripts' naming (next `<section>_take_NN.mov`; literal `<timestamp>` otherwise) and is sent in every state message as `dest`; the `form` message replies with `postState()` so it updates per keystroke (`show()` skips the focused field). Screen paths rely on the terminal cwd being the save folder. Voiceover over video shows `<name>_vo_take_NN.wav` with a literal `NN`.
- While recording: status bar `$(record) REC m:ss` (click = stop), context key `studio.recording`, keybinding `cmd+shift+escape` for `studio.stop`.
- Ids: container `studio`, views `studio.record` (webview), `studio.takes`, panel `studio.vo`, commands `studio.stop|refreshTakes|voOver|recrop|denoise|transcribe|revealInFinder`. Tree `contextValue`: `video`, `rawVideo`, `audio`, `file`.
- Setting: `studio.toolsPath`.

## openscad-preview

Fork of [thijsdaniels/vscode-openscad-preview](https://github.com/thijsdaniels/vscode-openscad-preview) v0.7.0 (MIT): interactive Three.js preview of `.scad` files, rendered by the `openscad` CLI. The only extension here that is TypeScript with a build step; it keeps its upstream layout and its own `CLAUDE.md`.

- Build: `npm install`, `npm run types` (tsc check), `npm run package` (esbuild to `dist/extension.cjs` and `dist/webview.js`, not a vsix). Make the vsix with `npx @vscode/vsce package` (runs the build via `vscode:prepublish`). Version stays `0.7.0`.
- `src/extension/` - host side: `commands/showPanel.ts` opens the webview panel, `views/ScadWebviewPanel.ts`, `services/` (OpenSCAD CLI, parser, renderer). `src/webview/` - Lit + Three.js UI.
- Fork changes: camera persisted per file in workspaceState (`openscad.scene.<uri>`), panel opens to the side, `retainContextWhenHidden`, laser cursor CSS.
- The upstream `thijsdaniels.vscode-openscad-preview` stays installed side by side, so every contributed id is renamed with the `jgrugruOpenscad` prefix: command `jgrugruOpenscad.showPanel`, webview type `jgrugruOpenscadPreview`, settings `jgrugruOpenscad.previewFormat|slicerExecutable|executablePath|enableLazyUnion`. Upstream `openscad.*` settings are not read.
- Language id `scad`, grammar `source.scad` and snippets are kept identical to upstream on purpose so `.scad` association and the `Leathong.openscad-language-support` pack keep working.
- Both forks bind `cmd+shift+v` on `.scad` editors and both add an editor title button; disable one extension if that bothers you.
