# /// script
# requires-python = ">=3.12"
# dependencies = [
#     "sounddevice>=0.5",
#     "soundfile>=0.12",
#     "numpy>=2.0",
#     "loguru>=0.7.3",
# ]
# ///
"""Record a voiceover over a video that the Studio extension plays in a VS Code tab.

Protocol with the extension: open the mic and keep everything from stream start, write --ready, wait for --go
(created the moment the video starts playing), record --length seconds from go, then save.
Sample 0 of the saved wav = the moment go appeared (+ --offset). Ctrl+C after go saves what was recorded,
padded to --length; Ctrl+C before go saves nothing.

Output contract matches tools/record_vo_over_video.py: <out>/<name>_vo_take_NN.wav (PCM_24 mono) and a relative
symlink in <out>/../../video_outline/<name>/.
"""

from argparse import ArgumentParser
from os.path import relpath
from pathlib import Path
from time import monotonic, sleep

from loguru import logger
from numpy import concatenate, float32, zeros
from sounddevice import InputStream
from soundfile import write


def align(audio, cut: int, want: int):
    """Drop the first `cut` samples, then pad with silence or trim to exactly `want` samples."""
    audio = audio[max(cut, 0):]
    if len(audio) < want:
        audio = concatenate([audio, zeros(want - len(audio), dtype=audio.dtype)])
    return audio[:want]


def next_take(out: Path, name: str) -> Path:
    take = 1
    while (out / f"{name}_vo_take_{take:02d}.wav").exists():
        take += 1
    return out / f"{name}_vo_take_{take:02d}.wav"


def record(device: str, rate: int, length: float, ready: Path, go: Path) -> tuple[list, float | None]:
    """Return (mic blocks from stream start, seconds from stream start to go; None when stopped before go)."""
    blocks: list = []
    lead = None

    def on_audio(data, frame_count, time_info, status) -> None:
        blocks.append(data.copy())

    with InputStream(device=device, channels=1, samplerate=rate, dtype="float32", callback=on_audio):
        try:
            mic_start = monotonic()
            ready.touch()
            logger.info("Mic is live. Waiting for the video to start...")
            while not go.exists():
                sleep(0.002)
            lead = monotonic() - mic_start
            logger.info(f"Video started. Recording {length:.1f}s (Stop ends early).")
            sleep(length + 0.2)  # +0.2 s: let the last audio blocks arrive
        except KeyboardInterrupt:
            logger.info("Stopped early.")
    return blocks, lead


def main() -> None:
    parser = ArgumentParser()
    parser.add_argument("--device", required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--name", default="vo")
    parser.add_argument("--rate", type=int, default=48000)
    parser.add_argument("--length", type=float, required=True, help="take length in seconds (video end - start)")
    parser.add_argument("--offset", type=float, default=0.0, help="extra player start lag in seconds to cut")
    parser.add_argument("--ready", type=Path, required=True, help="file written once the mic stream is live")
    parser.add_argument("--go", type=Path, required=True, help="file the extension creates when the video starts")
    args = parser.parse_args()

    blocks, lead = record(args.device, args.rate, args.length, args.ready, args.go)
    if lead is None:
        logger.info("Stopped before the video started. Nothing saved.")
        return
    audio = concatenate(blocks).reshape(-1) if blocks else zeros(0, dtype=float32)
    audio = align(audio, round((lead + args.offset) * args.rate), round(args.length * args.rate))

    args.out.mkdir(parents=True, exist_ok=True)
    path = next_take(args.out, args.name)
    write(path, audio, args.rate, subtype="PCM_24")
    logger.info(f"Saved {path} ({len(audio) / args.rate:.2f}s, sample 0 = video start)")

    section_dir = args.out.parent.parent / "video_outline" / args.name
    if section_dir.is_dir():
        link = section_dir / path.name
        link.symlink_to(relpath(path, section_dir))
        logger.info(f"Linked {link}")
    else:
        logger.warning(f"No outline folder {section_dir}; --name must match a video_outline section. Not linked.")


if __name__ == "__main__":
    main()
