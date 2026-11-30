# /// script
# requires-python = ">=3.12"
# dependencies = [
#     "sounddevice>=0.5",
#     "soundfile>=0.12",
#     "numpy>=2.0",
#     "loguru>=0.7.3",
# ]
# ///
"""Tests for record_vo_over_tab.py with no audio device: synthetic arrays and a fake mic stream.

Run: uv run scripts/test_record_vo_over_tab.py
"""

from contextlib import contextmanager
from os import getpid, kill
from pathlib import Path
from signal import SIGINT
from tempfile import TemporaryDirectory
from threading import Event, Thread
from time import sleep
from unittest.mock import patch

from loguru import logger
from numpy import arange, array_equal, full, float32, zeros
from soundfile import info, read

from record_vo_over_tab import align, main


@contextmanager
def fake_stream(device, channels, samplerate, dtype, callback):
    """Stands in for sounddevice.InputStream: 10 ms blocks of 0.5 in real time."""
    stop = Event()

    def feed() -> None:
        while not stop.is_set():
            callback(full((samplerate // 100, 1), 0.5, dtype=float32), samplerate // 100, None, None)
            sleep(0.01)

    thread = Thread(target=feed)
    thread.start()
    try:
        yield
    finally:
        stop.set()
        thread.join()


def drive(ready: Path, go: Path, send_go: bool, stop_after: float | None) -> None:
    """Plays the extension's part: wait for ready, create go, maybe Ctrl+C."""
    while not ready.exists():
        sleep(0.001)
    if send_go:
        sleep(0.1)
        go.touch()
    if stop_after is not None:
        sleep(stop_after)
        kill(getpid(), SIGINT)


def take(folder: Path, length: float, send_go: bool, stop_after: float | None) -> None:
    ready, go = folder / "r", folder / "g"
    ready.unlink(missing_ok=True)
    go.unlink(missing_ok=True)
    argv = ["x", "--device", "fake", "--out", str(folder / "media" / "audio"), "--name", "01_a", "--length", str(length), "--ready", str(ready), "--go", str(go)]
    driver = Thread(target=drive, args=(ready, go, send_go, stop_after))
    driver.start()
    with patch("record_vo_over_tab.InputStream", fake_stream), patch("sys.argv", argv):
        main()
    driver.join()


def test_align() -> None:
    ramp = arange(10, dtype=float32)
    assert array_equal(align(ramp, 3, 4), [3, 4, 5, 6])
    assert array_equal(align(ramp, 8, 4), [8, 9, 0, 0])
    assert array_equal(align(ramp, 12, 3), [0, 0, 0])
    assert array_equal(align(ramp, -5, 2), [0, 1])
    assert len(align(zeros(0, dtype=float32), 0, 5)) == 5


def test_protocol() -> None:
    with TemporaryDirectory() as tmp:
        folder = Path(tmp)
        (folder / "video_outline" / "01_a").mkdir(parents=True)
        audio = folder / "media" / "audio"

        take(folder, 0.5, send_go=True, stop_after=None)  # runs to the full length on its own
        first = audio / "01_a_vo_take_01.wav"
        meta = info(str(first))
        assert (meta.samplerate, meta.channels, meta.frames, meta.subtype) == (48000, 1, 24000, "PCM_24"), meta
        data, _ = read(str(first))
        assert abs(data[:23000] - 0.5).max() < 1e-4  # mic signal all the way (tail may be padding)
        link = folder / "video_outline" / "01_a" / first.name
        assert link.is_symlink() and not Path(link.readlink()).is_absolute() and link.resolve() == first.resolve()

        take(folder, 2.0, send_go=True, stop_after=0.3)  # early Stop: padded to the full length
        data, _ = read(str(audio / "01_a_vo_take_02.wav"))
        assert len(data) == 96000
        assert abs(data[:9600] - 0.5).max() < 1e-4 and not data[48000:].any()

        take(folder, 0.5, send_go=False, stop_after=0.1)  # Stop before go: nothing saved
        assert sorted(p.name for p in audio.iterdir()) == ["01_a_vo_take_01.wav", "01_a_vo_take_02.wav"]


if __name__ == "__main__":
    test_align()
    test_protocol()
    logger.info("record_vo_over_tab tests passed")
