"""Add verified portable Node and pnpm to a Git archive for the Windows launcher."""

import hashlib
import io
import shutil
import sys
import tarfile
import urllib.request
import zipfile
from base64 import b64decode
from pathlib import Path

NODE = "node-v26.15.1-win-x64.zip"
NODE_HASH = "d2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e"
PNPM = "pnpm-win32-x64-12.21.0.tgz"
PNPM_HASH = b64decode(
    "9TpkJemVApxJ1Z1w0ZFGN+AuSx4nJOqXSJUqMqDvaXTYwGOzvBiiWdFP9GN0ketiWCQS1Q0/pza2E7I3pP0OBQ=="
).hex()
PHOENIX = "phoenix-2.0.101989.full.distro"
PHOENIX_HASH = "4872f0c8317f39320c6374387dd04417b77ea5ba38b9755d575bc2268393d9cb"


def add_phoenix(zip_file, cache, modules):
    if not (modules / "tar-stream" / "package.json").is_file():
        raise ValueError("Expected production node_modules with tar-stream")
    runtime = cache / PHOENIX
    if runtime.stat().st_size != 231400509:
        raise ValueError("Unexpected Phoenix package size")
    with runtime.open("rb") as data:
        if hashlib.file_digest(data, "sha256").hexdigest() != PHOENIX_HASH:
            raise ValueError("Unexpected Phoenix package SHA-256")
    zip_file.write(runtime, f"setup/tools/{PHOENIX}", compress_type=zipfile.ZIP_STORED)
    for package in sorted(modules.iterdir()):
        if package.name.startswith("."):
            continue
        for file in sorted(package.rglob("*")):
            if file.is_symlink() or getattr(file, "is_junction", lambda: False)():
                raise ValueError(f"Expected hoisted dependencies with regular files: {file}")
            if file.is_file():
                zip_file.write(file, "WaffleCord-Native/node_modules/" + file.relative_to(modules).as_posix())


def verified_file(cache, name, url, algorithm, digest, max_bytes):
    path = cache / name
    if path.is_file():
        data = path.read_bytes()
    else:
        with urllib.request.urlopen(url, timeout=60) as response:
            data = response.read(max_bytes + 1)
    if len(data) > max_bytes or hashlib.new(algorithm, data).hexdigest() != digest:
        raise ValueError(f"Unexpected bytes for {name}")
    if not path.exists():
        path.write_bytes(data)
    return data


def main(source, target, cache, phoenix_modules=None):
    cache.mkdir(parents=True, exist_ok=True)
    node = verified_file(
        cache, NODE, f"https://nodejs.org/dist/v26.15.1/{NODE}",
        "sha256", NODE_HASH, 80 * 1024**2,
    )
    if target.exists():
        raise FileExistsError(target)
    shutil.copyfile(source, target)
    with zipfile.ZipFile(target, "a", compression=zipfile.ZIP_DEFLATED) as zip_file:
        zip_file.writestr(f"setup/tools/{NODE}", node, compress_type=zipfile.ZIP_STORED)
        if phoenix_modules:
            add_phoenix(zip_file, cache, phoenix_modules)
        else:
            add_pnpm(zip_file, cache)
    with zipfile.ZipFile(target) as zip_file:
        required = f"setup/tools/{PHOENIX}" if phoenix_modules else "setup/tools/pnpm/pnpm.exe"
        if zip_file.testzip() or required not in zip_file.namelist():
            raise ValueError("Invalid portable release payload")


def add_pnpm(zip_file, cache):
    pnpm = verified_file(
        cache, PNPM, "https://registry.npmjs.org/@pnpm/exe.win32-x64/-/exe.win32-x64-12.21.0.tgz",
        "sha512", PNPM_HASH, 45 * 1024**2,
    )
    with tarfile.open(fileobj=io.BytesIO(pnpm), mode="r:gz") as archive:
        for member in archive:
            if member.isdir():
                continue
            parts = member.name.split("/")
            if not member.isfile() or parts[0] != "package" or any(
                part in ("", ".", "..") or "\\" in part or ":" in part for part in parts
            ):
                raise ValueError(f"Unexpected pnpm entry {member.name}")
            with archive.extractfile(member) as entry:
                zip_file.writestr("setup/tools/pnpm/" + "/".join(parts[1:]), entry.read())


if __name__ == "__main__":
    if len(sys.argv) not in (4, 5):
        raise SystemExit("Usage: py -3 setup/Bundle.py SOURCE_ZIP PORTABLE_ZIP CACHE_DIR [PHOENIX_NODE_MODULES]")
    main(*map(Path, sys.argv[1:]))
