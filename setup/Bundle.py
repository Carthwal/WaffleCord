"""Add verified portable Node and pnpm to a Git archive for the Windows launcher."""

import hashlib
import io
import json
import re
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
    runtime = cache / PHOENIX
    if runtime.stat().st_size != 231400509:
        raise ValueError("Unexpected Phoenix package size")
    with runtime.open("rb") as data:
        if hashlib.file_digest(data, "sha256").hexdigest() != PHOENIX_HASH:
            raise ValueError("Unexpected Phoenix package SHA-256")
    zip_file.write(runtime, f"setup/tools/{PHOENIX}", compress_type=zipfile.ZIP_STORED)
    add_modules(zip_file, modules)


def add_modules(zip_file, modules):
    if not (modules / "tar-stream" / "package.json").is_file():
        raise ValueError("Expected hoisted node_modules with tar-stream")
    for package in sorted(modules.iterdir()):
        if package.name.startswith("."):
            continue
        for file in sorted(package.rglob("*")):
            if file.is_symlink() or getattr(file, "is_junction", lambda: False)():
                raise ValueError(f"Expected hoisted dependencies with regular files: {file}")
            if file.is_file():
                zip_file.write(file, "WaffleCord-Native/node_modules/" + file.relative_to(modules).as_posix())


def add_legacy(zip_file, project):
    dist = project / "dist"
    state = json.loads((dist / "current.json").read_text(encoding="utf-8"))
    name = state["name"]
    if not re.fullmatch(r"wc-\d+\.\d+\.\d+-[0-9a-f]{12}", name) or state.get("vencord") != "6955774":
        raise ValueError("Expected an activated Legacy build with the pinned Vencord release")
    runtime = dist / name
    for file in ("WaffleCord.exe", "resources/app.asar", "resources/_app.asar"):
        if not (runtime / file).is_file():
            raise ValueError(f"Missing Legacy build output: {file}")
    for file in sorted(runtime.rglob("*")):
        if file.is_symlink() or file.is_junction():
            raise ValueError(f"Unexpected link in runtime: {file}")
        if file.is_file() and file != runtime / "resources/waffle-tools.json":
            zip_file.write(file, f"WaffleCord-Native/dist/{name}/" + file.relative_to(runtime).as_posix())
    zip_file.writestr("WaffleCord-Native/dist/current.json", json.dumps(state))
    add_modules(zip_file, project / "node_modules")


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


def main(source, target, cache, phoenix_modules=None, legacy=None):
    cache.mkdir(parents=True, exist_ok=True)
    node = verified_file(
        cache, NODE, f"https://nodejs.org/dist/v26.15.1/{NODE}",
        "sha256", NODE_HASH, 80 * 1024**2,
    )
    if target.exists():
        raise FileExistsError(target)
    if legacy:
        # The README links to the final EXE's digest, so keep it in the repository only.
        with zipfile.ZipFile(source) as original, zipfile.ZipFile(target, "x") as release:
            for entry in original.infolist():
                if entry.filename != "README.md":
                    release.writestr(entry, original.read(entry))
    else:
        shutil.copyfile(source, target)
    with zipfile.ZipFile(target, "a", compression=zipfile.ZIP_DEFLATED) as zip_file:
        zip_file.writestr(f"setup/tools/{NODE}", node, compress_type=zipfile.ZIP_STORED)
        if legacy:
            add_legacy(zip_file, legacy)
        elif phoenix_modules:
            add_phoenix(zip_file, cache, phoenix_modules)
        else:
            add_pnpm(zip_file, cache)
    with zipfile.ZipFile(target) as zip_file:
        if legacy:
            required = "WaffleCord-Native/dist/current.json"
        else:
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
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("target", type=Path)
    parser.add_argument("cache", type=Path)
    edition = parser.add_mutually_exclusive_group()
    edition.add_argument("phoenix_modules", type=Path, nargs="?")
    edition.add_argument("--legacy", type=Path)
    args = parser.parse_args()
    main(args.source, args.target, args.cache, args.phoenix_modules, args.legacy)
