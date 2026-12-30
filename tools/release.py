"""Prepare local distribution artifacts. No network, signing or publishing here."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
import os
import plistlib
import re
import shutil
import stat
import subprocess
import tempfile
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

from fetch import BIN_SHA, verify

ROOT = Path(__file__).resolve().parents[1]
BASE = ("LICENSE", "NOTICE.md", "GUIDE.md", "GUIDE.en.md", "README.md", "README.en.md", "RELEASING.md", ".gitignore",
        "package.json", "package-lock.json", "tsconfig.json")
INCLUDE = {
    "art/Isora.iconset": {".png"},
    "src": {".ts", ".tsx", ".json", ".css", ".gz", ".html"},
    "assets": {".jpg", ".png", ".svg", ".gz"},
    "notices": {".txt"},
    "tests": {".js", ".cjs", ".html", ".mjs", ".json", ".png"},
    "tools": {".mjs", ".swift", ".py", ".sh", ".c"},
}
IGNORE = {".DS_Store", "__pycache__"}
VERSION = json.loads((ROOT / "package.json").read_text())["version"]
if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", VERSION):
    raise ValueError("Use a stable release version")
NAME = "Isora-" + VERSION
APP = ROOT / "release/Isora.app"
OUT = ROOT / "release" / NAME


def check(condition, reason):
    if not condition:
        raise ValueError(reason)


def checksum(file):
    h = hashlib.sha256()
    with file.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def source_files():
    for name in BASE:
        yield ROOT / name
    # Only the reviewed README images. QA captures and profiles are never included.
    for screen in ("activity", "browser", "editor-network", "network", "overview"):
        for theme in ("light", "dark"):
            yield ROOT / "docs/images" / f"{screen}-{theme}.png"
    for folder, allowed in INCLUDE.items():
        start = ROOT / folder
        check(start.is_dir() and not start.is_symlink(), "Missing source directory: " + folder)
        for f in sorted(start.rglob("*")):
            rel = f.relative_to(start)
            if any(part in IGNORE for part in rel.parts):
                continue
            check(not f.is_symlink(), "Symlink in source: " + str(rel))
            if f.is_dir():
                continue
            if folder == "assets":
                check(len(rel.parts) == 1 or rel.parts[:-1] == ("flags",), "Unexpected asset folder")
            if folder == "tests" and f.suffix == ".png":
                check(rel.as_posix() == "sample/icon.png", "Unexpected test image")
            check(f.is_file() and f.suffix in allowed, "Unexpected source file: " + str(rel))
            yield f


def write_source(dest):
    with ZipFile(dest, "x", compression=ZIP_DEFLATED, compresslevel=7) as out:
        for f in sorted(source_files()):
            rel = f.relative_to(ROOT)
            check(f.is_file() and not f.is_symlink() and f.resolve() == f, "Invalid path: " + str(rel))
            check(not any(x.startswith(".") and x != ".gitignore" for x in rel.parts), "Hidden file")
            data = f.read_bytes()
            if ((str(Path.home()) + "/").encode() in data or
                    re.search(rb"-----BEGIN (?:[A-Z0-9-]+ )*PRIVATE KEY-----", data)):
                raise ValueError("Review sensitive data in " + str(rel))
            item = ZipInfo("Isora/" + rel.as_posix(), date_time=(2026, 1, 1, 0, 0, 0))
            item.create_system = 3
            mode = 0o755 if f.suffix == ".sh" else 0o644
            item.external_attr = (stat.S_IFREG | mode) << 16
            item.compress_type = ZIP_DEFLATED
            out.writestr(item, data)
    with ZipFile(dest) as archive:
        check(archive.testzip() is None, "Source archive integrity check failed")
        print("Source files:", len(archive.namelist()))


def check_app(app):
    contents = app / "Contents"
    resources = contents / "Resources"
    info = plistlib.loads((contents / "Info.plist").read_bytes())
    check(info["CFBundleIdentifier"] == "local.isora.browser", "Unexpected bundle identifier")
    check(info["CFBundleExecutable"] == "Isora", "Unexpected executable")
    check(info["CFBundleShortVersionString"] == VERSION, "Build the current version first")
    subprocess.run(["codesign", "--verify", "--deep", "--strict", str(app)], check=True)
    verify(resources / "mihomo", BIN_SHA)
    for local, shipped in (("LICENSE", "LICENSE"), ("NOTICE.md", "NOTICE.md"),
                           ("notices/Upstream-MIT.txt", "Upstream-MIT.txt"),
                           ("notices/Mihomo-LICENSE.txt", "Mihomo-LICENSE.txt"),
                           ("notices/Regional-Data.txt", "Regional-Data.txt")):
        check((ROOT / local).read_bytes() == (resources / "Licenses" / shipped).read_bytes(),
              "Packaged notice does not match: " + local)
    check(b"LicenseRef-MITNC-1.0" in (ROOT / "LICENSE").read_bytes(), "Check license version")
    check(b"SEE LICENSE IN LICENSE" in (ROOT / "package.json").read_bytes(), "Check npm license")
    check(info["CFBundleDisplayName"] == app.stem, "Bundle filename and base display name must match")
    check(info.get("LSHasLocalizedDisplayName") is True, "Missing localized name declaration")
    terms = {term.strip() for term in info.get("MDItemKeywords", "").split(",")}
    check({"屿", "屿间", "Isora", "Yujian"}.issubset(terms), "Missing Spotlight search terms")
    for language in ("en", "zh_CN", "zh", "zh-Hans", "zh-Hant"):
        expected = "Isora" if language == "en" else "屿间"
        labels = plistlib.loads((resources / (language + ".lproj/InfoPlist.strings")).read_bytes())
        check(labels["CFBundleDisplayName"] == labels["CFBundleName"] == expected,
              "Localized app name mismatch")
        check(labels.get("MDItemKeywords") == info["MDItemKeywords"], "Localized search terms mismatch")
        for key in ("NSCameraUsageDescription", "NSMicrophoneUsageDescription", "NSLocationUsageDescription",
                    "NSAudioCaptureUsageDescription", "NSBluetoothAlwaysUsageDescription",
                    "NSBluetoothPeripheralUsageDescription"):
            text = labels.get(key, "")
            check(text and text.isascii() == (language == "en"), "Incorrect localized prompt: " + key)


def release():
    check_app(APP)
    # Package the same static resources that were reviewed for this release.
    assets = {f.relative_to(ROOT / "assets").as_posix() for f in (ROOT / "assets").rglob("*") if f.is_file()}
    names = subprocess.check_output(["node_modules/.bin/asar", "list", APP / "Contents/Resources/app.asar"], text=True).splitlines()
    expected = {"/assets", "/assets/flags", "/assets/region-worker.js",
                "/LICENSE", "/NOTICE.md", "/index.html", "/main.cjs", "/package.json",
                "/preload.cjs", "/ui.css", "/ui.js"} | {"/assets/" + f for f in assets}
    check(set(names) == expected, "Unexpected resources in application archive")
    check(not OUT.exists() and not OUT.is_symlink(), "An existing release is preserved. Move it before rebuilding.")
    with tempfile.TemporaryDirectory(prefix=".isora-", dir=OUT.parent) as folder:
        stage = Path(folder)
        public = stage / NAME
        public.mkdir()
        write_source(public / (NAME + "-source.zip"))
        archive = public / (NAME + "-mac-arm64.zip")
        subprocess.run(["/usr/bin/ditto", "-c", "-k", "--keepParent", "--norsrc", "--noextattr",
                        "--noacl", str(APP), str(archive)], check=True,
                       env={**os.environ, "COPYFILE_DISABLE": "1"})
        with ZipFile(archive) as package:
            check(all(s.startswith("Isora.app/") and "/../" not in s and not s.endswith(".DS_Store")
                      for s in package.namelist()), "Unexpected path in binary archive")
        unpack = stage / "unpacked"
        subprocess.run(["/usr/bin/ditto", "-x", "-k", str(archive), str(unpack)], check=True)
        check_app(unpack / "Isora.app")
        for f in ["LICENSE", "NOTICE.md", "GUIDE.md", "GUIDE.en.md"]:
            shutil.copyfile(ROOT / f, public / f)
        shutil.copytree(ROOT / "notices", public / "notices")
        (public / "RELEASE.md").write_text(
            "# 屿间 Isora " + VERSION + "\n\n"
            "适用于 Apple Silicon Mac。下载 [应用包](" + NAME + "-mac-arm64.zip) 或 [完整源码]("
            + NAME + "-source.zip)。[使用指南](GUIDE.md) · [User guide](GUIDE.en.md) · [校验清单](SHA256SUMS.txt)\n\n"
            "在「设置 → 通用 → 界面语言」选择跟随系统、简体中文或 English。\n\n"
            "修复共享线程首次读取和平台信息不一致的问题。保留自定义 User-Agent。\n\n"
            "在 macOS 聚焦中可搜索「屿间」、Isora 或 Yujian。\n\n"
            "Search for 屿间, Isora, or Yujian in Spotlight.\n\n"
            "Shared workers now load preferences before their first script runs. Built-in user agents follow the selected platform. Custom strings are preserved.\n\n"
            "In Settings → General → App language, choose Follow System, 简体中文 or English.\n\n"
            "随附独立的 Mihomo v1.19.36 程序。[对应源码](https://github.com/MetaCubeX/mihomo/archive/refs/tags/v1.19.36.tar.gz)"
            " · [GPL v3](notices/Mihomo-LICENSE.txt)\n\n"
            "屿间基于 taills 的原项目 v0.0.5 二次开发。新增部分采用 [MITNC-1.0](LICENSE)，"
            "原代码及第三方组件的许可见 [来源与许可](NOTICE.md)。\n\n"
            "此构建为本机临时签名，未通过 Apple 公证。使用独立的数据目录。扩展库初始为空，可自行导入 ZIP 或已解压的扩展目录。\n",
            encoding="utf-8")
        manifest = "".join(checksum(f) + "  " + f.relative_to(public).as_posix() + "\n"
                           for f in sorted(public.rglob("*")) if f.is_file())
        (public / "SHA256SUMS.txt").write_text(manifest, encoding="utf-8")
        public.rename(OUT)
    print("Local release:", OUT)


if __name__ == "__main__":
    release()
