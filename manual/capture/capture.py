#!/usr/bin/env python3
"""Takes the screenshots of the user manual (manual/images) with the Linux build of OBS.

Runs OBS with the freshly built plugin on a virtual display, operates it with xdotool and crops the shots
with ImageMagick. Nothing touches the regular OBS configuration: OBS uses a temporary XDG_CONFIG_HOME.

Requirements (Ubuntu/WSL): obs-studio, xvfb, xdotool, imagemagick, ffmpeg, fonts-noto-cjk, and the plugin built
with the ubuntu-x86_64 preset (build_x86_64/rundir/RelWithDebInfo).

    python3 manual/capture/capture.py [--plugin-dir DIR] [--keep]

Coordinates below match OBS 32.1 on a 1920x1080 display with the Japanese UI; when OBS or the dock layout
changes, run with --keep, look at the files in the work folder and adjust them.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
IMAGES = ROOT / "manual" / "images"
DISPLAY = ":97"
RED = "#E0302A"

# Dock window (floating) placed at this position and size.
DOCK_X, DOCK_Y, DOCK_W, DOCK_H = 1400, 0, 400, 1080
# Positions inside the dock, before scrolling (y from the top of the dock window).
DOCK_RESERVE = (190, 170)
DOCK_NEXT = (193, 611)
DOCK_TIMESTAMP_TOGGLE = (24, 684)
DOCK_TEMPLATE_COMBO = (180, 833)
DOCK_ADD_SOURCE = (193, 966)
# Positions in the main window (relative to its top-left corner).
MAIN_DOCK_MENU = (231, 13)
MAIN_DOCK_MENU_SETOLIA = (251, 333)
MAIN_SETTINGS_BUTTON = (1175, 866)
MAIN_STREAM_BUTTON = (1175, 758)
MAIN_SOURCES_ADD = (16, 910)
MAIN_FOCUS = (600, 400)  # an empty spot in the preview; clicking it gives OBS the input focus
MAIN_NO_SOURCE_YES = (728, 490)  # "はい" of "no video source" when streaming an empty scene
# The template list opened from the dock combo box: first item and item height.
DOCK_TEMPLATE_LIST_FIRST = (100, 720)
DOCK_TEMPLATE_LIST_STEP = 26
# Positions in the settings dialog.
SETTINGS_HOTKEYS_TAB = (76, 222)
SETTINGS_SETOLIA_HOTKEY = (675, 76)
SETTINGS_OK = (722, 700)


def run(*args: str, check: bool = True, env: dict | None = None) -> str:
    result = subprocess.run(args, capture_output=True, text=True, env=env or ENV)
    if check and result.returncode != 0:
        raise RuntimeError(f"{args[0]} failed ({result.returncode}):\n{result.stdout}{result.stderr}")
    return result.stdout.strip()


def xdo(*args: str) -> str:
    return run("xdotool", *args, check=False)


def wait(seconds: float) -> None:
    time.sleep(seconds)


def find_window(name: str, timeout: float = 40) -> str:
    deadline = time.time() + timeout
    while time.time() < deadline:
        ids = xdo("search", "--name", name).split()
        if ids:
            return ids[0]
        wait(0.5)
    raise RuntimeError(f"window not found: {name}")


def geometry(window: str) -> tuple[int, int, int, int]:
    out = xdo("getwindowgeometry", "--shell", window)
    values = dict(line.split("=", 1) for line in out.splitlines() if "=" in line)
    return int(values["X"]), int(values["Y"]), int(values["WIDTH"]), int(values["HEIGHT"])


def click(x: int, y: int, delay: float = 0.8) -> None:
    xdo("mousemove", str(x), str(y), "click", "1")
    wait(delay)


def key(*keys: str, delay: float = 0.5) -> None:
    xdo("key", *keys)
    wait(delay)


def type_text(text: str) -> None:
    xdo("type", "--delay", "40", text)


def park_mouse() -> None:
    xdo("mousemove", "1300", "1050")
    wait(0.3)


def screenshot(path: Path) -> None:
    run("import", "-window", "root", str(path))


def crop(src: Path, dest: Path, x: int, y: int, w: int, h: int, scale: int = 200, boxes=(), trim: bool = False) -> None:
    """Crops src to x,y,w,h, scales it and draws red boxes (in output pixels)."""
    args = ["convert", str(src), "+repage", "-crop", f"{w}x{h}+{x}+{y}", "+repage"]
    if trim:
        args += ["-fuzz", "8%", "-trim", "+repage"]
    args += ["-resize", f"{scale}%"]
    for bx, by, bw, bh in boxes:
        args += ["-fill", "none", "-stroke", RED, "-strokewidth", "5", "-draw", f"rectangle {bx},{by} {bx + bw},{by + bh}"]
    args.append(str(dest))
    run(*args)
    print(f"  wrote {dest.relative_to(ROOT)}")


class Session:
    def __init__(self, plugin_dir: Path, work: Path):
        self.work = work
        self.xdg = work / "xdg"
        self.procs: list[subprocess.Popen] = []
        self._prepare_profile(plugin_dir)

    def _prepare_profile(self, plugin_dir: Path) -> None:
        obs = self.xdg / "obs-studio"
        plugin = obs / "plugins" / "setolia"
        (plugin / "bin" / "64bit").mkdir(parents=True)
        shutil.copy2(plugin_dir / "setolia.so", plugin / "bin" / "64bit" / "setolia.so")
        shutil.copytree(plugin_dir / "setolia", plugin / "data")
        # BrowserHWAccel=false: the browser source (templates) cannot use a GPU on Xvfb; with acceleration on,
        # CEF's GPU process fails and takes OBS down.
        # [Basic] selects the profile prepared below (with the local RTMP service); without it OBS creates a new one.
        for ini in ("user.ini", "global.ini"):
            (obs / ini).write_text(
                "[General]\nLanguage=ja-JP\nFirstRun=false\nBrowserHWAccel=false\n\n"
                "[Basic]\nProfile=無題\nProfileDir=無題\nSceneCollection=無題\nSceneCollectionFile=無題\n"
            )
        profile = obs / "basic" / "profiles" / "無題"
        profile.mkdir(parents=True)
        (profile / "basic.ini").write_text("[General]\nName=無題\n")  # OBS only lists profiles with a basic.ini
        (profile / "service.json").write_text(
            json.dumps({"type": "rtmp_custom", "settings": {"server": "rtmp://127.0.0.1:19350/live", "key": "manual"}})
        )

    def start(self) -> None:
        self.procs.append(subprocess.Popen(["Xvfb", DISPLAY, "-screen", "0", "1920x1080x24", "-nolisten", "tcp"],
                                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        wait(1.5)
        env = dict(ENV, XDG_CONFIG_HOME=str(self.xdg))
        log = open(self.work / "obs.log", "w")
        self.obs = subprocess.Popen(["obs", "--disable-shutdown-check", "--disable-updater"], env=env, stdout=log,
                                    stderr=subprocess.STDOUT)
        self.procs.append(self.obs)
        self.main = find_window("OBS 3")
        wait(5)
        # The auto-configuration wizard opens on a fresh profile; close it.
        for wizard in xdo("search", "--name", "自動構成ウィザード").split():
            xdo("key", "--window", wizard, "Escape")
        wait(1.5)
        key("Escape")
        click(*self.main_xy(MAIN_FOCUS))

    def main_xy(self, point: tuple[int, int]) -> tuple[int, int]:
        mx, my, _, _ = geometry(self.main)
        return mx + point[0], my + point[1]

    def stop(self) -> None:
        for proc in reversed(self.procs):
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=20)
                except subprocess.TimeoutExpired:
                    proc.kill()


def rtmp_receiver() -> subprocess.Popen:
    return subprocess.Popen(["ffmpeg", "-nostdin", "-loglevel", "error", "-listen", "1", "-f", "flv", "-i",
                             "rtmp://127.0.0.1:19350/live/manual", "-f", "null", "-"],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def template_names() -> list[str]:
    return sorted(p.name for p in (ROOT / "data" / "templates").iterdir() if p.is_dir())


def capture(plugin_dir: Path, work: Path) -> None:
    IMAGES.mkdir(parents=True, exist_ok=True)
    session = Session(plugin_dir, work)
    shots = work / "shots"
    shots.mkdir()
    try:
        session.start()

        # Show the SETOLIA dock (Dock menu > SETOLIA) and park it on the right of the screen. Right after
        # start-up a menu click is sometimes swallowed, so retry until the dock is visible.
        dock = find_window("^SETOLIA$")
        for _ in range(5):
            if dock in xdo("search", "--onlyvisible", "--name", "^SETOLIA$").split():
                break
            key("Escape")
            click(*session.main_xy(MAIN_FOCUS))
            click(*session.main_xy(MAIN_DOCK_MENU))
            click(*session.main_xy(MAIN_DOCK_MENU_SETOLIA), delay=1.5)
        else:
            raise RuntimeError("the SETOLIA dock did not open")
        xdo("windowmove", dock, str(DOCK_X), str(DOCK_Y))
        xdo("windowsize", dock, str(DOCK_W), str(DOCK_H))
        wait(1)

        def dock_click(point: tuple[int, int], delay: float = 0.8) -> None:
            click(DOCK_X + point[0], DOCK_Y + point[1], delay)

        # Sample data: seven songs, timestamp on, two songs moved on.
        dock_click(DOCK_RESERVE)
        for i in range(1, 8):
            type_text(f"{i}曲目")
            if i < 7:
                key("Return", delay=0.1)
        dock_click(DOCK_TIMESTAMP_TOGGLE)
        for _ in range(3):
            dock_click(DOCK_NEXT)
        # Select "light" in the template list, so the dock shows a bundled template.
        dock_click(DOCK_TEMPLATE_COMBO, delay=1)
        index = template_names().index("light")
        dock_click((DOCK_TEMPLATE_LIST_FIRST[0], DOCK_TEMPLATE_LIST_FIRST[1] + index * DOCK_TEMPLATE_LIST_STEP))
        park_mouse()

        print("dock")
        screenshot(shots / "dock-top.png")
        crop(shots / "dock-top.png", IMAGES / "dock-top.png", DOCK_X, DOCK_Y + 30, DOCK_W - 20, 690, scale=150)

        # Templates, rendered by Chrome from the plugin's HTTP server with the sample data above.
        print("templates")
        # Headless Chrome runs with the regular environment (not on the Xvfb display), and with the default
        # temporary folder: a long TMPDIR makes Chrome's socket path too long and it fails to start.
        chrome_env = {k: v for k, v in os.environ.items() if k != "TMPDIR"}
        run("node", str(Path(__file__).with_name("templates.mjs")), "8080", str(IMAGES), "light", "dark", "simple",
            env=chrome_env)

        # Text sources: the "+" menu of the Sources dock, SETOLIA entries boxed.
        print("add source menu")
        click(*session.main_xy(MAIN_SOURCES_ADD), delay=1.2)
        screenshot(shots / "add-source-menu.png")
        key("Escape")
        mx, my = session.main_xy((0, 0))
        crop(shots / "add-source-menu.png", IMAGES / "add-source-menu.png", mx + 8, my + 390, 352, 514, scale=150,
             boxes=[(6, 58, 504, 120)])

        # Hotkey settings: assign F9 to "SETOLIA: 次の曲".
        print("hotkey")
        click(*session.main_xy(MAIN_SETTINGS_BUTTON), delay=2.5)
        settings = find_window("^設定$")
        sx, sy, _, _ = geometry(settings)
        click(sx + SETTINGS_HOTKEYS_TAB[0], sy + SETTINGS_HOTKEYS_TAB[1], delay=1.5)
        click(sx + SETTINGS_SETOLIA_HOTKEY[0], sy + SETTINGS_SETOLIA_HOTKEY[1], delay=0.5)
        key("F9", delay=0.8)
        park_mouse()
        screenshot(shots / "hotkey.png")
        crop(shots / "hotkey.png", IMAGES / "hotkey.png", sx, sy, 981, 236, scale=150, boxes=[(594, 87, 651, 57)])
        click(sx + SETTINGS_OK[0], sy + SETTINGS_OK[1], delay=1.5)

        # Lower half of the dock, and the server settings at its bottom.
        print("server")
        xdo("mousemove", str(DOCK_X + 200), "900")
        for _ in range(15):
            xdo("click", "5")
        park_mouse()
        screenshot(shots / "dock-bottom.png")
        crop(shots / "dock-bottom.png", IMAGES / "dock-bottom.png", DOCK_X, 520, DOCK_W - 20, 560, scale=150)
        crop(shots / "dock-bottom.png", IMAGES / "server.png", DOCK_X, 952, DOCK_W, 125,
             boxes=[(16, 58, 756, 74), (14, 190, 666, 48)])
        xdo("mousemove", str(DOCK_X + 200), "500")
        for _ in range(15):
            xdo("click", "4")

        # Resume: stream, stop, stream again within a minute -> "前回の続きから数える".
        print("resume")

        def start_stream(step: str) -> None:
            click(*session.main_xy(MAIN_FOCUS))  # after the dock, the first click only focuses OBS
            click(*session.main_xy(MAIN_STREAM_BUTTON), delay=1.5)
            screenshot(shots / f"stream-{step}.png")
            # Twice: the first click may only focus the dialog. A second click after it closed hits the empty
            # preview, which does nothing.
            click(*session.main_xy(MAIN_NO_SOURCE_YES), delay=0.5)
            click(*session.main_xy(MAIN_NO_SOURCE_YES), delay=5)

        receiver = rtmp_receiver()
        start_stream("first")
        click(*session.main_xy(MAIN_STREAM_BUTTON), delay=3)  # stop
        receiver.wait(timeout=20)
        receiver = rtmp_receiver()
        wait(1)
        start_stream("second")
        park_mouse()
        screenshot(shots / "resume-button.png")
        crop(shots / "resume-button.png", IMAGES / "resume-button.png", DOCK_X, 590, DOCK_W, 122,
             boxes=[(22, 166, 732, 68)])
        dock_click((193, 690), delay=1.5)
        park_mouse()
        screenshot(shots / "resume-after.png")
        crop(shots / "resume-after.png", IMAGES / "resume-after.png", DOCK_X, 590, DOCK_W, 82,
             boxes=[(22, 94, 732, 64)])
        click(*session.main_xy(MAIN_STREAM_BUTTON), delay=3)  # stop
        receiver.wait(timeout=20)
    finally:
        session.stop()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--plugin-dir", type=Path, default=ROOT / "build_x86_64" / "rundir" / "RelWithDebInfo",
                        help="folder with setolia.so and setolia/ (default: build_x86_64/rundir/RelWithDebInfo)")
    parser.add_argument("--keep", action="store_true", help="keep the work folder (full screenshots, OBS log)")
    args = parser.parse_args()

    for tool in ("obs", "Xvfb", "xdotool", "import", "convert", "ffmpeg"):
        if not shutil.which(tool):
            print(f"missing tool: {tool}", file=sys.stderr)
            return 1
    if not (args.plugin_dir / "setolia.so").exists():
        print(f"plugin not built: {args.plugin_dir}", file=sys.stderr)
        return 1

    work = Path(tempfile.mkdtemp(prefix="setolia-manual-"))
    try:
        capture(args.plugin_dir, work)
    finally:
        if args.keep:
            print(f"work folder: {work}")
        else:
            shutil.rmtree(work, ignore_errors=True)
    return 0


ENV = dict(os.environ, DISPLAY=DISPLAY, LANG="C.UTF-8", LIBGL_ALWAYS_SOFTWARE="1")

if __name__ == "__main__":
    sys.exit(main())
