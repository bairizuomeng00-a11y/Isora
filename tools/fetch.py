"""Acquire exactly the two Apple Silicon runtimes used by this build."""
from pathlib import Path
import gzip
import hashlib
import subprocess
import os
from urllib.parse import urlsplit

CACHE = Path(".runtime")
ELECTRON = "electron-v45.8.2-darwin-arm64.zip"
ZIP_SHA = "4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e"
MIHOMO = "mihomo-darwin-arm64-v1.19.36.gz"
GZ_SHA = "49ef7ee8877093f645c1c3b233af7846411591fca2c02c95e9626ae558536acb"
BIN_SHA = "ab7097e9c93227b6f60db8640b3a5057d87e6120ccaaced8f3a4f2381569618d"


def verify(p, expected):
    digest = hashlib.sha256()
    with p.open("rb") as file:
        for chunk in iter(lambda: file.read(1048576), b""):
            digest.update(chunk)
    if digest.hexdigest() != expected:
        raise RuntimeError("Checksum mismatch for " + str(p))
    return p


def build_proxy():
    value = os.environ.get("ISORA_BUILD_PROXY", "http://127.0.0.1:7897")
    proxy = urlsplit(value)
    if (proxy.scheme != "http" or proxy.hostname not in {"127.0.0.1", "localhost", "::1"}
            or not proxy.port or proxy.username is not None or proxy.password is not None
            or proxy.path not in ("", "/") or proxy.query or proxy.fragment):
        raise ValueError("ISORA_BUILD_PROXY must be a local HTTP proxy URL with a port")
    return value


def get(url, name, expected):
    dst = CACHE / name
    if not dst.exists():
        partial = dst.with_name(name + ".partial")
        subprocess.run(["curl", "--proxy", build_proxy(), "--noproxy", "",
                        "--proto", "=https", "--proto-redir", "=https",
                        "--retry", "2", "-fL", "-o", partial, url + name], check=True)
        verify(partial, expected).replace(dst)
    return verify(dst, expected)


def fetch():
    CACHE.mkdir(exist_ok=True)
    if os.environ.get("ELECTRON_ZIP"):
        archive = verify(Path(os.environ["ELECTRON_ZIP"]), ZIP_SHA)
    else:
        archive = get("https://github.com/electron/electron/releases/download/v45.8.2/",
                      ELECTRON, ZIP_SHA)
    kernel = Path("dist/mihomo")
    if not kernel.exists():
        gz = get("https://github.com/MetaCubeX/mihomo/releases/download/v1.19.36/",
                 MIHOMO, GZ_SHA)
        kernel.parent.mkdir(exist_ok=True)
        tmp = kernel.with_suffix(".partial")
        tmp.write_bytes(gzip.decompress(gz.read_bytes()))
        verify(tmp, BIN_SHA).replace(kernel)
    verify(kernel, BIN_SHA)
    kernel.chmod(0o755)
    return archive, kernel


if __name__ == "__main__":
    print(fetch())
