"""Build a separate, ad-hoc signed macOS application. Never install over a user copy."""
import hashlib
import json
from pathlib import Path
import plistlib
import shutil
import struct
import subprocess
import tempfile

from fetch import fetch, verify, BIN_SHA

META = json.loads(Path("package.json").read_text())
BRAND = json.loads(Path("src/shared/brand.json").read_text())
COMPAT = json.loads(Path("src/shared/compatibility.json").read_text())
NAME = COMPAT["electronName"]
IDENT = COMPAT["bundleId"]
if META["productName"] != BRAND["english"] or not NAME or Path(NAME).name != NAME or NAME in {".", ".."}:
    raise ValueError("Invalid application metadata")
VERSION = META["version"]
# Keep filenames and data identifiers stable. macOS reads a comma-delimited
# keyword string from both the base plist and localized InfoPlist.strings.
SEARCH_TERMS = ", ".join(dict.fromkeys((
    BRAND["name"], BRAND["english"], BRAND["name"][0], "Yujian", BRAND["name"] + "浏览器"
)))
OUT = Path("release")
APP = OUT / (NAME + ".app")

# macOS reads these strings before displaying a system permission prompt.
# Localize the keys already shipped by the runtime without changing permissions.
DESCRIPTIONS = {
    "en": {
        "NSCameraUsageDescription": "Share your camera with sites you approve in the current container.",
        "NSMicrophoneUsageDescription": "Share your microphone with sites you approve in the current container.",
        "NSLocationUsageDescription": "Share your location with sites you approve in the current container.",
        "NSAudioCaptureUsageDescription": "Capture system audio when you choose to share it.",
        "NSBluetoothAlwaysUsageDescription": "Connect to Bluetooth devices you choose.",
        "NSBluetoothPeripheralUsageDescription": "Connect to Bluetooth devices you choose.",
    },
    "zh": {
        "NSCameraUsageDescription": "仅向当前容器中经你同意的网站提供摄像头。",
        "NSMicrophoneUsageDescription": "仅向当前容器中经你同意的网站提供麦克风。",
        "NSLocationUsageDescription": "仅向当前容器中经你同意的网站提供位置。",
        "NSAudioCaptureUsageDescription": "在你选择共享系统音频时采集音频。",
        "NSBluetoothAlwaysUsageDescription": "连接你选择的蓝牙设备。",
        "NSBluetoothPeripheralUsageDescription": "连接你选择的蓝牙设备。",
    },
}


def run(*args):
    subprocess.run(args, check=True)


def icon(dst):
    # The PNG iconset also works on build machines without a graphical login.
    data = bytearray()
    for icon_type, size, retina in [
            ("icp4", 16, False), ("icp5", 32, False), ("ic07", 128, False),
            ("ic08", 256, False), ("ic09", 512, False), ("ic10", 512, True),
            ("ic11", 16, True), ("ic12", 32, True), ("ic13", 128, True),
            ("ic14", 256, True)]:
        suffix = "@2x" if retina else ""
        png = (Path("art/Isora.iconset") / f"icon_{size}x{size}{suffix}.png").read_bytes()
        dim = size * (2 if retina else 1)
        if struct.unpack(">II", png[16:24]) != (dim, dim):
            raise ValueError("Bad icon dimensions")
        data.extend(icon_type.encode() + struct.pack(">I", len(png)+8) + png)
    dst.write_bytes(b"icns" + struct.pack(">I", len(data)+8) + data)


def rename_app(app, name, bundle_id, **more):
    contents = app / "Contents"
    plist = contents / "Info.plist"
    info = plistlib.loads(plist.read_bytes())
    old = info.get("CFBundleExecutable", app.stem)
    (contents / "MacOS" / old).rename(contents / "MacOS" / name)
    info.update(CFBundleDisplayName=name, CFBundleName=name, CFBundleExecutable=name,
                CFBundleIdentifier=bundle_id, CFBundleShortVersionString=VERSION,
                CFBundleVersion=VERSION, **more)
    plist.write_bytes(plistlib.dumps(info))
    return app.rename(app.with_name(name + ".app"))


def licenses(base, dst):
    shutil.copytree("notices", dst)
    shutil.copyfile("LICENSE", dst / "LICENSE")
    shutil.copyfile("NOTICE.md", dst / "NOTICE.md")
    shutil.copyfile(base / "LICENSE", dst / "Electron-LICENSE.txt")
    shutil.copyfile(base / "LICENSES.chromium.html", dst / "LICENSES.chromium.html")
    lock = json.loads(Path("package-lock.json").read_text())
    with (dst / "Dependencies.txt").open("w") as bundle:
        for dep, meta in lock["packages"].items():
            if not dep or meta.get("dev"):
                continue
            name = dep.removeprefix("node_modules/")
            lic = next(p for p in Path(dep).iterdir() if p.name.lower().startswith("license"))
            bundle.write(name + " " + meta["version"] + " · " + meta["license"] + "\n\n")
            bundle.write(lic.read_text() + "\n\n" + "-" * 72 + "\n\n")


def asar(tmp, resources):
    staging = tmp / "stage"
    staging.mkdir()
    for name in ["LICENSE", "NOTICE.md", "main.cjs", "preload.cjs", "ui.css", "ui.js",
                 "index.html", "package.json"]:
        shutil.copyfile(Path("dist") / name, staging / name)
    shutil.copytree("dist/assets", staging / "assets")
    dest = resources / "app.asar"
    run("node_modules/.bin/asar", "pack", staging, dest)
    src = ("const {getRawHeader}=require('@electron/asar');"
           "const raw=getRawHeader(process.argv[1]);"
           "process.stdout.write(require('crypto').createHash('sha256')"
           ".update(raw.headerString).digest('hex'))")
    digest = subprocess.check_output(["node", "-e", src, dest]).decode()
    return {"Resources/app.asar": {"algorithm": "SHA256", "hash": digest}}


def package():
    archive, core = fetch()
    OUT.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=OUT) as temp:
        tmp = Path(temp)
        run("ditto", "-x", "-k", archive, tmp)
        app = tmp / "Electron.app"
        resources = app / "Contents/Resources"
        # Reserve two anonymous pipes before Electron starts. All helper
        # executables remain exactly as distributed by Electron.
        run("xcrun", "clang", "-std=c11", "-D_DARWIN_C_SOURCE", "-Wall", "-Wextra", "-Werror",
            "-arch", "arm64", "-mmacosx-version-min=13.0", "-O2", "tools/worker-pipes.c",
            "-F", app / "Contents/Frameworks", "-framework", "Electron Framework",
            "-Wl,-rpath,@executable_path/../Frameworks", "-o", app / "Contents/MacOS/Electron")
        (resources / "default_app.asar").unlink()
        (resources / "electron.icns").unlink()
        icon(resources / "Isora.icns")
        shutil.copy2(core, resources / "mihomo")
        licenses(tmp, resources / "Licenses")
        integrity = asar(tmp, resources)
        for label, suffix in [("", ""), (" (Renderer)", ".renderer"),
                              (" (Plugin)", ".plugin"), (" (GPU)", ".gpu")]:
            helper = app / "Contents/Frameworks" / f"Electron Helper{label}.app"
            (helper / "Contents/Resources").mkdir(exist_ok=True)
            rename_app(helper, NAME + " Helper" + label, IDENT + ".helper" + suffix)
        app = rename_app(
            app, NAME, IDENT, CFBundleIconFile="Isora.icns",
            CFBundleDevelopmentRegion="en", ElectronAsarIntegrity=integrity,
            LSHasLocalizedDisplayName=True, MDItemKeywords=SEARCH_TERMS,
            LSApplicationCategoryType="public.app-category.productivity",
            **DESCRIPTIONS["en"],
            NSHumanReadableCopyright=f"{BRAND['name']} · {BRAND['english']} © 2026 Isora contributors · MITNC-1.0 · Upstream © 2026 taills (MIT)")
        # macOS localizes an unrenamed bundle by matching the base display name to its filename.
        resources = app / "Contents/Resources"
        # Electron supplies region folders. macOS may choose a script or a
        # language without a region for the application name.
        for locale in ("zh", "zh-Hans", "zh-Hant"):
            (resources / (locale + ".lproj")).mkdir(exist_ok=True)
        languages = list(resources.glob("*.lproj"))
        if not {"zh_CN", "en"}.issubset({folder.stem for folder in languages}):
            raise ValueError("Missing locale resources")
        for lang in languages:
            display = BRAND["name"] if lang.stem.startswith("zh") else BRAND["english"]
            localized = DESCRIPTIONS["zh" if lang.stem.startswith("zh") else "en"]
            labels = {"CFBundleDisplayName": display, "CFBundleName": display,
                      "MDItemKeywords": SEARCH_TERMS, **localized}
            (lang / "InfoPlist.strings").write_bytes(plistlib.dumps(labels, fmt=plistlib.FMT_BINARY))
        run("codesign", "--force", "--deep", "--sign", "-", "--timestamp=none", app)
        run("codesign", "--verify", "--deep", "--strict", "--verbose=1", app)
        verify(app / "Contents/Resources/mihomo", BIN_SHA)
        # Preserve the current release until the replacement passes verification.
        if APP.exists():
            if APP.is_symlink() or not APP.is_dir():
                raise ValueError("Unexpected output path")
            info = plistlib.loads((APP / "Contents/Info.plist").read_bytes())
            if info.get("CFBundleIdentifier") != IDENT:
                raise ValueError("Unrelated bundle in release folder")
            APP.rename(tmp / "previous.app")
        app.rename(APP)
    print(APP.resolve())


if __name__ == "__main__":
    package()
